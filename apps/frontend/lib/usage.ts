// Server-only processing-usage ledger. Every balance mutation is performed by
// a single conditional SQL statement (or data-modifying CTE), so an allowance
// check can never be separated from the reservation/transition it protects.

import "server-only";
import getDbConnection from "@/lib/db";
import { getEffectivePlanForUser } from "@/lib/entitlements";
import { userPlanAdvisoryLockQuery } from "@/lib/plan-lock-core";
import { PLAN_CATALOG, type PlanDefinition, type PlanId } from "@/lib/plans";
import { utcMonthPeriodFor, type UtcMonthPeriod } from "@/lib/usage-period";
import {
  resolveLifecycleDisplayPlan,
  resolveProcessingBalance,
  type ProcessingLedgerBalance,
} from "@/lib/usage-ledger-core";
import {
  DEFAULT_PROCESSING_RESERVATION_TTL_SECONDS,
  MAX_PROCESSING_IDEMPOTENCY_KEY_LENGTH,
  MS_PER_MINUTE,
  isProcessingFailureCode,
  isProcessingOperationKind,
  isValidUsageUuid,
  processingAllowanceMsForPlan,
  processingReservationMsForDuration,
  selectProcessingReplay,
  validateDurationMs,
  validateProcessingIdempotencyKey,
  validateProcessingReferenceIds,
  type ProcessingFailureCode,
  type ProcessingOperationKind,
  type ProcessingReferenceReason,
  type ProcessingReservationStatus,
} from "@/lib/usage-policy";

type DbClient = Awaited<ReturnType<typeof getDbConnection>>;

type NumericValue = number | string;

type UsagePeriodDbRow = {
  period_start: string;
  period_end: string;
  period_reserved_ms: NumericValue;
  period_consumed_ms: NumericValue;
};

type ProcessingReservationDbRow = UsagePeriodDbRow & {
  reservation_id: string;
  usage_period_id: string;
  user_id: string;
  operation_kind: string;
  idempotency_key: string;
  workspace_item_id: string | null;
  reservation_reserved_ms: NumericValue;
  reservation_finalized_ms: NumericValue | null;
  reservation_status: string;
  reservation_failure_code: string | null;
};

export type UsageBalance = ProcessingLedgerBalance;

export type ProcessingReservation = {
  readonly id: string;
  readonly usagePeriodId: string;
  readonly userId: string;
  readonly operationKind: ProcessingOperationKind;
  readonly idempotencyKey: string;
  /** Completed workspace item linked to this attempt, when one exists. */
  readonly workspaceItemId: string | null;
  readonly reservedMs: number;
  readonly finalizedMs: number | null;
  readonly status: ProcessingReservationStatus;
  readonly failureCode: ProcessingFailureCode | null;
  /** UTC usage period this reservation belongs to; on replay this may be historical. */
  readonly periodStart: string;
  readonly periodEnd: string;
};

export type ReserveProcessingParams = {
  /** Must come from the server-authenticated user, never from client input. */
  readonly userId: string;
  readonly operationKind: ProcessingOperationKind;
  /** Bounded to 1..128 characters; rejects oversized keys before DB access. */
  readonly idempotencyKey: string;
  /** Trusted source-media duration in milliseconds. */
  readonly durationMs: number;
  readonly uploadIntentId?: string | null;
  readonly workspaceItemId?: string | null;
};

export type ReserveProcessingResult =
  | {
      readonly status: "reserved";
      readonly reservation: ProcessingReservation;
      /** Balance of the current-period ledger after reserving. */
      readonly currentBalance: UsageBalance;
    }
  | {
      readonly status: "replay";
      readonly reservation: ProcessingReservation;
      /**
       * Balance of the current UTC usage period, loaded independently from the
       * reservation's (possibly historical) period.
       */
      readonly currentBalance: UsageBalance;
    }
  | {
      readonly status: "denied";
      readonly reason:
        | "local_video_too_long"
        | "youtube_video_too_long"
        | "insufficient_allowance";
      readonly currentBalance: UsageBalance;
    }
  | {
      readonly status: "invalid_reference";
      readonly reason: ProcessingReferenceReason;
    };

export type ProcessingReservationMutationResult =
  | {
      readonly updated: true;
      readonly reservation: ProcessingReservation;
      /** Balance of the reservation's period after the transition. */
      readonly balance: UsageBalance;
    }
  | { readonly updated: false };

export type FinalizeProcessingReservationWithWorkspaceItemParams = {
  /** Must come from the server-authenticated user, never from client input. */
  readonly userId: string;
  readonly reservationId: string;
  readonly fileName: string;
  readonly fileUrl: string;
  readonly transcript: string;
  readonly youtubeVideoId: string;
  readonly youtubeChannelName: string | null;
  /** Serialized JSON cue/topic arrays, or null when unavailable. */
  readonly youtubeTranscriptCuesJson: string | null;
  readonly youtubeTimestampsJson: string | null;
  /** Trusted server-derived media duration in milliseconds. */
  readonly durationMs: number;
  /** Application-owned duration source identifier. */
  readonly durationSource: string;
};

export type FinalizeProcessingReservationWithWorkspaceItemResult =
  | {
      readonly status: "finalized";
      readonly workspaceItemId: string;
      readonly reservation: ProcessingReservation;
      /** Balance of the reservation's period after finalization. */
      readonly balance: UsageBalance;
    }
  | { readonly status: "not_eligible" };

export type ExpireProcessingReservationsResult = {
  readonly expiredCount: number;
  readonly releasedMs: number;
};

type ReserveProcessingDbRow = {
  reference_status: string;
  duration_status: string;
  active_plan_id: string | null;
  reservation_id: string | null;
  usage_period_id: string | null;
  user_id: string | null;
  operation_kind: string | null;
  idempotency_key: string | null;
  workspace_item_id: string | null;
  reservation_reserved_ms: NumericValue | null;
  reservation_finalized_ms: NumericValue | null;
  reservation_status: string | null;
  reservation_failure_code: string | null;
  period_start: string | null;
  period_end: string | null;
  period_reserved_ms: NumericValue | null;
  period_consumed_ms: NumericValue | null;
};

function assertUserId(userId: string): void {
  if (typeof userId !== "string" || userId.trim().length === 0) {
    throw new TypeError("A non-empty server-authenticated user ID is required");
  }
}

function assertIdempotencyKey(idempotencyKey: string): void {
  const validation = validateProcessingIdempotencyKey(idempotencyKey);
  if (validation.ok) {
    return;
  }
  if (validation.reason === "too_long") {
    throw new RangeError(
      `Processing idempotency key must be at most ${MAX_PROCESSING_IDEMPOTENCY_KEY_LENGTH} characters`,
    );
  }
  throw new TypeError("A non-empty processing idempotency key is required");
}

function toReferenceReason(value: string): ProcessingReferenceReason {
  if (
    value === "workspace_item" ||
    value === "upload_intent" ||
    value === "reference_mismatch"
  ) {
    return value;
  }
  throw new Error(
    "Database returned an unsupported processing reference status",
  );
}

function assertOperationKind(
  value: unknown,
): asserts value is ProcessingOperationKind {
  if (!isProcessingOperationKind(value)) {
    throw new TypeError("Unsupported processing operation kind");
  }
}

function assertFailureCode(
  value: unknown,
): asserts value is ProcessingFailureCode {
  if (!isProcessingFailureCode(value)) {
    throw new TypeError("Unsupported processing failure code");
  }
}

function toSafeInteger(value: NumericValue, label: string): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isSafeInteger(parsed)) {
    throw new Error(`Database returned an invalid ${label}`);
  }
  return parsed;
}

function toPlanId(value: string): PlanId {
  if (value !== "free" && value !== "pro") {
    throw new Error("Database returned an unsupported plan ID");
  }
  return value;
}

function toReservationStatus(value: string): ProcessingReservationStatus {
  if (
    value !== "reserved" &&
    value !== "finalized" &&
    value !== "released" &&
    value !== "expired"
  ) {
    throw new Error("Database returned an unsupported reservation status");
  }
  return value;
}

function toOperationKind(value: string): ProcessingOperationKind {
  if (!isProcessingOperationKind(value)) {
    throw new Error("Database returned an unsupported operation kind");
  }
  return value;
}

function toFailureCode(value: string | null): ProcessingFailureCode | null {
  if (value === null) {
    return null;
  }
  if (!isProcessingFailureCode(value)) {
    throw new Error("Database returned an unsupported failure code");
  }
  return value;
}

function rowToReservation(
  row: ProcessingReservationDbRow,
): ProcessingReservation {
  return {
    id: row.reservation_id,
    usagePeriodId: row.usage_period_id,
    userId: row.user_id,
    operationKind: toOperationKind(row.operation_kind),
    idempotencyKey: row.idempotency_key,
    workspaceItemId: row.workspace_item_id,
    reservedMs: toSafeInteger(
      row.reservation_reserved_ms,
      "reservation reserved_ms",
    ),
    finalizedMs:
      row.reservation_finalized_ms === null
        ? null
        : toSafeInteger(
            row.reservation_finalized_ms,
            "reservation finalized_ms",
          ),
    status: toReservationStatus(row.reservation_status),
    failureCode: toFailureCode(row.reservation_failure_code),
    periodStart: row.period_start,
    periodEnd: row.period_end,
  };
}

function rowToBalance(
  row: UsagePeriodDbRow,
  userId: string,
  plan: PlanDefinition,
): UsageBalance {
  return resolveProcessingBalance(
    userId,
    {
      periodStart: row.period_start,
      periodEnd: row.period_end,
      reservedMs: toSafeInteger(row.period_reserved_ms, "period reserved_ms"),
      consumedMs: toSafeInteger(row.period_consumed_ms, "period consumed_ms"),
    },
    plan,
  );
}

function rowToReservationAndBalance(
  row: ProcessingReservationDbRow,
  plan: PlanDefinition,
): {
  reservation: ProcessingReservation;
  balance: UsageBalance;
} {
  return {
    reservation: rowToReservation(row),
    balance: rowToBalance(row, row.user_id, plan),
  };
}

function reserveRowToResult(row: ReserveProcessingDbRow): {
  reservation: ProcessingReservation;
  balance: UsageBalance;
} | null {
  if (
    row.reservation_id === null ||
    row.usage_period_id === null ||
    row.user_id === null ||
    row.operation_kind === null ||
    row.idempotency_key === null ||
    row.reservation_reserved_ms === null ||
    row.reservation_status === null ||
    row.period_start === null ||
    row.period_end === null ||
    row.active_plan_id === null ||
    row.period_reserved_ms === null ||
    row.period_consumed_ms === null
  ) {
    return null;
  }

  const plan = PLAN_CATALOG[toPlanId(row.active_plan_id)];

  return {
    reservation: {
      id: row.reservation_id,
      usagePeriodId: row.usage_period_id,
      userId: row.user_id,
      operationKind: toOperationKind(row.operation_kind),
      idempotencyKey: row.idempotency_key,
      workspaceItemId: row.workspace_item_id,
      reservedMs: toSafeInteger(
        row.reservation_reserved_ms,
        "reservation reserved_ms",
      ),
      finalizedMs:
        row.reservation_finalized_ms === null
          ? null
          : toSafeInteger(
              row.reservation_finalized_ms,
              "reservation finalized_ms",
            ),
      status: toReservationStatus(row.reservation_status),
      failureCode: toFailureCode(row.reservation_failure_code),
      periodStart: row.period_start,
      periodEnd: row.period_end,
    },
    balance: rowToBalance(
      {
        period_start: row.period_start,
        period_end: row.period_end,
        period_reserved_ms: row.period_reserved_ms,
        period_consumed_ms: row.period_consumed_ms,
      },
      row.user_id,
      plan,
    ),
  };
}

function emptyBalance(
  userId: string,
  period: UtcMonthPeriod,
  planId: PlanId,
  includedMs: number,
): UsageBalance {
  return {
    userId,
    periodStart: period.startDate,
    periodEnd: period.endDate,
    planId,
    includedMs,
    reservedMs: 0,
    consumedMs: 0,
    remainingMs: includedMs,
  };
}

type DbErrorShape = Error & {
  code?: string;
  constraint?: string;
};

function isDbError(error: unknown): error is DbErrorShape {
  return error instanceof Error;
}

const BALANCE_CHECK_CONSTRAINT = "usage_periods_balance_check";

async function loadUsageBalanceForPeriod(
  sql: DbClient,
  userId: string,
  periodStart: string,
  plan: PlanDefinition,
): Promise<UsageBalance | null> {
  const rows = (await sql`
    SELECT
      to_char(period_start, 'YYYY-MM-DD') AS period_start,
      to_char(period_end, 'YYYY-MM-DD') AS period_end,
      reserved_ms AS period_reserved_ms,
      consumed_ms AS period_consumed_ms
    FROM public.usage_periods
    WHERE user_id = ${userId}
      AND period_start = ${periodStart}::date
    LIMIT 1
  `) as UsagePeriodDbRow[];

  const row = rows[0];
  return row ? rowToBalance(row, userId, plan) : null;
}

async function loadCurrentOrEmptyBalance(
  sql: DbClient,
  userId: string,
): Promise<UsageBalance> {
  const period = utcMonthPeriodFor(Date.now());
  const plan = await getEffectivePlanForUser(userId);
  const includedMs = processingAllowanceMsForPlan(plan);
  return (
    (await loadUsageBalanceForPeriod(sql, userId, period.startDate, plan)) ??
    emptyBalance(userId, period, plan.id, includedMs)
  );
}

async function expireReservationsWithDb(
  sql: DbClient,
  userId: string,
): Promise<ExpireProcessingReservationsResult> {
  const rows = (await sql`
    WITH expired AS (
      UPDATE public.usage_reservations
      SET
        status = 'expired',
        released_at = (now() AT TIME ZONE 'utc'),
        failure_code = 'abandoned'
      WHERE user_id = ${userId}
        AND status = 'reserved'
        AND expires_at <= (now() AT TIME ZONE 'utc')
      RETURNING usage_period_id, reserved_ms
    ),
    per_period AS (
      SELECT usage_period_id, SUM(reserved_ms)::bigint AS released_ms
      FROM expired
      GROUP BY usage_period_id
    ),
    updated_periods AS (
      UPDATE public.usage_periods p
      SET
        reserved_ms = p.reserved_ms - pp.released_ms,
        updated_at = (now() AT TIME ZONE 'utc')
      FROM per_period pp
      WHERE p.id = pp.usage_period_id
      RETURNING pp.released_ms
    )
    SELECT
      (SELECT COUNT(*)::int FROM expired) AS expired_count,
      COALESCE((SELECT SUM(released_ms)::bigint FROM updated_periods), 0) AS released_ms
  `) as Array<{
    expired_count: NumericValue;
    released_ms: NumericValue;
  }>;

  const row = rows[0];
  return {
    expiredCount: toSafeInteger(row?.expired_count ?? 0, "expired count"),
    releasedMs: toSafeInteger(row?.released_ms ?? 0, "released_ms"),
  };
}

async function loadActiveOrFinalizedReservation(
  sql: DbClient,
  userId: string,
  operationKind: ProcessingOperationKind,
  idempotencyKey: string,
): Promise<ProcessingReservation | null> {
  const rows = (await sql`
    SELECT
      r.id AS reservation_id,
      r.usage_period_id,
      r.user_id,
      r.operation_kind,
      r.idempotency_key,
      r.workspace_item_id,
      r.reserved_ms AS reservation_reserved_ms,
      r.finalized_ms AS reservation_finalized_ms,
      r.status AS reservation_status,
      r.failure_code AS reservation_failure_code,
      to_char(p.period_start, 'YYYY-MM-DD') AS period_start,
      to_char(p.period_end, 'YYYY-MM-DD') AS period_end,
      p.reserved_ms AS period_reserved_ms,
      p.consumed_ms AS period_consumed_ms
    FROM public.usage_reservations r
    JOIN public.usage_periods p ON p.id = r.usage_period_id
    WHERE r.user_id = ${userId}
      AND r.operation_kind = ${operationKind}
      AND r.idempotency_key = ${idempotencyKey}
      AND r.status IN ('reserved', 'finalized')
    ORDER BY r.created_at DESC
    LIMIT 1
  `) as ProcessingReservationDbRow[];

  const row = rows[0];
  if (!row) {
    return null;
  }
  const reservation = rowToReservation(row);
  const match = selectProcessingReplay(reservation, {
    userId,
    operationKind,
    idempotencyKey,
  });
  return match ? reservation : null;
}

/**
 * Lazy expiry: releases every reserved processing attempt whose expiry has
 * passed, restoring its reserved allowance exactly once through a conditional
 * status transition.
 */
export async function expireProcessingReservationsForUser(
  userId: string,
): Promise<ExpireProcessingReservationsResult> {
  assertUserId(userId);
  const sql = await getDbConnection();
  return expireReservationsWithDb(sql, userId);
}

/**
 * Atomically checks the current UTC-month allowance and creates a processing
 * reservation. Concurrent new reservations serialize on the usage_periods row.
 *
 * Idempotent replay is checked first for an existing active/finalized key and
 * again after a denied/empty write, so replay works even when the current
 * allowance is full or exhausted. The replay lookup is read-only and never
 * bypasses the atomic write path for a new reservation.
 */
export async function reserveProcessingAllowance(
  params: ReserveProcessingParams,
): Promise<ReserveProcessingResult> {
  assertUserId(params.userId);
  assertOperationKind(params.operationKind);
  assertIdempotencyKey(params.idempotencyKey);

  const durationValidation = validateDurationMs(params.durationMs);
  if (!durationValidation.ok) {
    throw new RangeError(
      `Trusted duration is invalid: ${durationValidation.reason}`,
    );
  }

  const referenceIds = validateProcessingReferenceIds(
    params.workspaceItemId,
    params.uploadIntentId,
  );
  if (!referenceIds.ok) {
    return { status: "invalid_reference", reason: referenceIds.reason };
  }

  const sql = await getDbConnection();

  // Lazy expiry must run before replay lookup so an expired-but-unswept
  // attempt is released and can be retried under the same idempotency key.
  await expireReservationsWithDb(sql, params.userId);

  // Replay fast path. If no matching active/finalized reservation exists, the
  // locked transaction below remains the sole gate for new reservations: it
  // acquires the shared per-user plan lock, then resolves the active plan and
  // applies duration/allowance checks to the single shared monthly ledger.
  const existingBeforeWrite = await loadActiveOrFinalizedReservation(
    sql,
    params.userId,
    params.operationKind,
    params.idempotencyKey,
  );
  if (existingBeforeWrite) {
    return {
      status: "replay",
      reservation: existingBeforeWrite,
      currentBalance: await loadCurrentOrEmptyBalance(sql, params.userId),
    };
  }

  const reservationMs = processingReservationMsForDuration(
    durationValidation.durationMs,
  );
  const period = utcMonthPeriodFor(Date.now());
  const freePlan = PLAN_CATALOG.free;
  const proPlan = PLAN_CATALOG.pro;
  const freeAllowanceMs = processingAllowanceMsForPlan(freePlan);
  const proAllowanceMs = processingAllowanceMsForPlan(proPlan);
  const freeMaxLocalMs = freePlan.limits.maxLocalVideoMinutes * MS_PER_MINUTE;
  const proMaxLocalMs = proPlan.limits.maxLocalVideoMinutes * MS_PER_MINUTE;
  const freeMaxYoutubeMs =
    freePlan.limits.maxYouTubeVideoMinutes * MS_PER_MINUTE;
  const proMaxYoutubeMs = proPlan.limits.maxYouTubeVideoMinutes * MS_PER_MINUTE;

  const uploadIntentId = referenceIds.uploadIntentId;
  const workspaceItemId = referenceIds.workspaceItemId;

  try {
    const [, reserveRows] = await sql.transaction((txn) => [
      userPlanAdvisoryLockQuery(txn, params.userId),
      txn`
      WITH active_plan_row AS (
        SELECT plan_id
        FROM public.user_plans
        WHERE user_id = ${params.userId}
        LIMIT 1
      ),
      resolved_plan AS (
        SELECT COALESCE((SELECT plan_id FROM active_plan_row), 'free') AS plan_id
      ),
      plan_limits AS (
        SELECT
          plan_id,
          (plan_id IN ('free', 'pro')) AS plan_valid,
          CASE
            WHEN plan_id = 'free' THEN ${freeAllowanceMs}::bigint
            WHEN plan_id = 'pro' THEN ${proAllowanceMs}::bigint
            ELSE NULL
          END AS included_ms,
          CASE
            WHEN plan_id = 'free' THEN ${freeMaxLocalMs}::bigint
            WHEN plan_id = 'pro' THEN ${proMaxLocalMs}::bigint
            ELSE NULL
          END AS max_local_ms,
          CASE
            WHEN plan_id = 'free' THEN ${freeMaxYoutubeMs}::bigint
            WHEN plan_id = 'pro' THEN ${proMaxYoutubeMs}::bigint
            ELSE NULL
          END AS max_youtube_ms
        FROM resolved_plan
      ),
      duration_check AS (
        SELECT
          CASE
            WHEN NOT plan_valid THEN 'invalid_plan'
            WHEN ${params.operationKind} = 'local_transcription'
              AND ${durationValidation.durationMs}::bigint > max_local_ms
              THEN 'local_video_too_long'
            WHEN ${params.operationKind} = 'youtube_import'
              AND ${durationValidation.durationMs}::bigint > max_youtube_ms
              THEN 'youtube_video_too_long'
            ELSE 'ok'
          END AS duration_status,
          CASE WHEN plan_valid THEN plan_id ELSE NULL END AS plan_id,
          CASE WHEN plan_valid THEN included_ms ELSE NULL END AS included_ms
        FROM plan_limits
      ),
      locked_workspace AS (
        SELECT w.id, w.upload_intent_id
        FROM public.workspace_items w
        WHERE ${workspaceItemId}::uuid IS NOT NULL
          AND w.id = ${workspaceItemId}::uuid
          AND w.user_id = ${params.userId}
        FOR SHARE
      ),
      locked_upload_intent AS (
        SELECT u.id, u.status
        FROM public.upload_intents u
        WHERE ${uploadIntentId}::uuid IS NOT NULL
          AND u.id = ${uploadIntentId}::uuid
          AND u.user_id = ${params.userId}
        FOR SHARE
      ),
      reference_check AS (
        SELECT
          CASE
            WHEN ${workspaceItemId}::uuid IS NOT NULL
              AND NOT EXISTS (SELECT 1 FROM locked_workspace)
              THEN 'workspace_item'
            WHEN ${uploadIntentId}::uuid IS NOT NULL
              AND NOT EXISTS (
                SELECT 1
                FROM locked_upload_intent
                WHERE status = 'completed'
              )
              THEN 'upload_intent'
            WHEN ${workspaceItemId}::uuid IS NOT NULL
              AND ${uploadIntentId}::uuid IS NOT NULL
              AND NOT EXISTS (
                SELECT 1
                FROM locked_workspace
                WHERE upload_intent_id = ${uploadIntentId}::uuid
              )
              THEN 'reference_mismatch'
            ELSE 'ok'
          END AS reference_status
      ),
      period AS (
        INSERT INTO public.usage_periods (
          user_id,
          period_start,
          period_end,
          plan_id,
          included_ms,
          reserved_ms,
          consumed_ms,
          created_at,
          updated_at
        )
        SELECT
          ${params.userId},
          ${period.startDate}::date,
          ${period.endDate}::date,
          duration_check.plan_id,
          duration_check.included_ms,
          ${reservationMs},
          0,
          (now() AT TIME ZONE 'utc'),
          (now() AT TIME ZONE 'utc')
        FROM reference_check
        CROSS JOIN duration_check
        WHERE reference_check.reference_status = 'ok'
          AND duration_check.duration_status = 'ok'
        ON CONFLICT (user_id, period_start) DO UPDATE
        SET
          included_ms = GREATEST(
            usage_periods.included_ms,
            EXCLUDED.included_ms
          ),
          reserved_ms = usage_periods.reserved_ms + EXCLUDED.reserved_ms,
          updated_at = (now() AT TIME ZONE 'utc')
        WHERE usage_periods.reserved_ms
            + usage_periods.consumed_ms
            + EXCLUDED.reserved_ms <= EXCLUDED.included_ms
        RETURNING
          id,
          user_id,
          to_char(period_start, 'YYYY-MM-DD') AS period_start,
          to_char(period_end, 'YYYY-MM-DD') AS period_end,
          reserved_ms,
          consumed_ms
      ),
      inserted AS (
        INSERT INTO public.usage_reservations (
          usage_period_id,
          user_id,
          operation_kind,
          idempotency_key,
          workspace_item_id,
          upload_intent_id,
          reserved_ms,
          status,
          created_at,
          expires_at
        )
        SELECT
          period.id,
          ${params.userId},
          ${params.operationKind},
          ${params.idempotencyKey},
          ${workspaceItemId}::uuid,
          ${uploadIntentId}::uuid,
          ${reservationMs},
          'reserved',
          (now() AT TIME ZONE 'utc'),
          (now() AT TIME ZONE 'utc')
            + (${DEFAULT_PROCESSING_RESERVATION_TTL_SECONDS}::int * interval '1 second')
        FROM period
        RETURNING
          id,
          usage_period_id,
          user_id,
          operation_kind,
          idempotency_key,
          workspace_item_id,
          reserved_ms,
          finalized_ms,
          status,
          failure_code
      )
      SELECT
        reference_check.reference_status,
        duration_check.duration_status,
        duration_check.plan_id AS active_plan_id,
        inserted.id AS reservation_id,
        inserted.usage_period_id,
        inserted.user_id,
        inserted.operation_kind,
        inserted.idempotency_key,
        inserted.workspace_item_id,
        inserted.reserved_ms AS reservation_reserved_ms,
        inserted.finalized_ms AS reservation_finalized_ms,
        inserted.status AS reservation_status,
        inserted.failure_code AS reservation_failure_code,
        period.period_start,
        period.period_end,
        period.reserved_ms AS period_reserved_ms,
        period.consumed_ms AS period_consumed_ms
      FROM reference_check
      CROSS JOIN duration_check
      LEFT JOIN inserted ON true
      LEFT JOIN period ON period.id = inserted.usage_period_id
      `,
    ]);

    const rows = reserveRows as ReserveProcessingDbRow[];
    const row = rows[0];
    if (!row) {
      throw new Error("Processing reservation statement returned no outcome");
    }

    if (row.duration_status === "invalid_plan") {
      throw new Error("Database returned an unsupported plan ID");
    }

    if (
      row.duration_status === "local_video_too_long" ||
      row.duration_status === "youtube_video_too_long"
    ) {
      const currentBalance = await loadCurrentOrEmptyBalance(
        sql,
        params.userId,
      );
      const concurrentReplay = await loadActiveOrFinalizedReservation(
        sql,
        params.userId,
        params.operationKind,
        params.idempotencyKey,
      );
      if (concurrentReplay) {
        return {
          status: "replay",
          reservation: concurrentReplay,
          currentBalance,
        };
      }
      return {
        status: "denied",
        reason: row.duration_status,
        currentBalance,
      };
    }

    if (row.duration_status !== "ok") {
      throw new Error("Database returned an unsupported duration status");
    }

    if (row.reference_status !== "ok") {
      return {
        status: "invalid_reference",
        reason: toReferenceReason(row.reference_status),
      };
    }

    const reserved = reserveRowToResult(row);
    if (reserved) {
      return {
        status: "reserved",
        reservation: reserved.reservation,
        currentBalance: reserved.balance,
      };
    }

    // No balance was reserved. A concurrent transaction with the same key may
    // have committed while this statement waited on the period row; replay it
    // before reporting an allowance denial.
    const currentBalance = await loadCurrentOrEmptyBalance(sql, params.userId);
    const concurrentReplay = await loadActiveOrFinalizedReservation(
      sql,
      params.userId,
      params.operationKind,
      params.idempotencyKey,
    );
    if (concurrentReplay) {
      return {
        status: "replay",
        reservation: concurrentReplay,
        currentBalance,
      };
    }

    return {
      status: "denied",
      reason: "insufficient_allowance",
      currentBalance,
    };
  } catch (error) {
    if (isDbError(error) && error.code === "23505") {
      const currentBalance = await loadCurrentOrEmptyBalance(
        sql,
        params.userId,
      );
      const existing = await loadActiveOrFinalizedReservation(
        sql,
        params.userId,
        params.operationKind,
        params.idempotencyKey,
      );
      if (existing) {
        return {
          status: "replay",
          reservation: existing,
          currentBalance,
        };
      }
      throw error;
    }

    // The insert path for a brand-new period can hit the balance check when
    // the requested reservation exceeds the included allowance. It is a
    // denial, not a server failure, and the whole statement has rolled back.
    if (
      isDbError(error) &&
      error.code === "23514" &&
      error.constraint === BALANCE_CHECK_CONSTRAINT
    ) {
      const currentBalance = await loadCurrentOrEmptyBalance(
        sql,
        params.userId,
      );
      const existing = await loadActiveOrFinalizedReservation(
        sql,
        params.userId,
        params.operationKind,
        params.idempotencyKey,
      );
      if (existing) {
        return {
          status: "replay",
          reservation: existing,
          currentBalance,
        };
      }
      return {
        status: "denied",
        reason: "insufficient_allowance",
        currentBalance,
      };
    }

    // A reference locked during validation being removed before FK enforcement
    // rolls back the entire statement, so no allowance debit remains.
    if (isDbError(error) && error.code === "23503") {
      return {
        status: "invalid_reference",
        reason: "reference_unavailable",
      };
    }

    throw error;
  }
}

/**
 * Converts the exact reserved amount to consumed allowance. Only a still
 * reserved, unexpired reservation owned by the user can finalize; duplicate
 * calls match no row and never adjust balances twice.
 */
export async function finalizeProcessingReservation(params: {
  userId: string;
  reservationId: string;
}): Promise<ProcessingReservationMutationResult> {
  assertUserId(params.userId);
  if (!isValidUsageUuid(params.reservationId)) {
    throw new TypeError("reservationId must be a valid UUID");
  }

  const sql = await getDbConnection();
  const rows = (await sql`
    WITH finalized AS (
      UPDATE public.usage_reservations
      SET
        status = 'finalized',
        finalized_ms = reserved_ms,
        finalized_at = (now() AT TIME ZONE 'utc')
      WHERE id = ${params.reservationId}::uuid
        AND user_id = ${params.userId}
        AND status = 'reserved'
        AND expires_at > (now() AT TIME ZONE 'utc')
      RETURNING
        id,
        usage_period_id,
        user_id,
        operation_kind,
        idempotency_key,
        workspace_item_id,
        reserved_ms,
        finalized_ms,
        status,
        failure_code
    ),
    updated_period AS (
      UPDATE public.usage_periods p
      SET
        reserved_ms = p.reserved_ms - f.reserved_ms,
        consumed_ms = p.consumed_ms + f.reserved_ms,
        updated_at = (now() AT TIME ZONE 'utc')
      FROM finalized f
      WHERE p.id = f.usage_period_id
        AND p.user_id = f.user_id
      RETURNING
        p.id,
        p.user_id,
        to_char(p.period_start, 'YYYY-MM-DD') AS period_start,
        to_char(p.period_end, 'YYYY-MM-DD') AS period_end,
        p.reserved_ms AS period_reserved_ms,
        p.consumed_ms AS period_consumed_ms
    )
    SELECT
      f.id AS reservation_id,
      f.usage_period_id,
      f.user_id,
      f.operation_kind,
      f.idempotency_key,
      f.workspace_item_id,
      f.reserved_ms AS reservation_reserved_ms,
      f.finalized_ms AS reservation_finalized_ms,
      f.status AS reservation_status,
      f.failure_code AS reservation_failure_code,
      u.period_start,
      u.period_end,
      u.period_reserved_ms,
      u.period_consumed_ms
    FROM updated_period u
    JOIN finalized f ON f.usage_period_id = u.id
  `) as ProcessingReservationDbRow[];

  const row = rows[0];
  if (!row) {
    return { updated: false };
  }

  const plan = await resolveLifecycleDisplayPlan(() =>
    getEffectivePlanForUser(params.userId),
  );
  const mapped = rowToReservationAndBalance(row, plan);
  return {
    updated: true,
    reservation: mapped.reservation,
    balance: mapped.balance,
  };
}

/**
 * Atomically completes a YouTube import attempt: inserts the completed
 * workspace item with its trusted duration, finalizes the owned unexpired
 * reservation, links the reservation to the new item, and transfers the full
 * reserved allowance into consumed allowance.
 *
 * The single guarded data-modifying CTE statement is all-or-nothing. A
 * workspace uniqueness conflict (or any other database error) aborts the whole
 * statement, leaving the reservation reserved and no item inserted; callers
 * must not treat every unique violation as a duplicate YouTube import.
 */
export async function finalizeProcessingReservationWithWorkspaceItem(
  params: FinalizeProcessingReservationWithWorkspaceItemParams,
): Promise<FinalizeProcessingReservationWithWorkspaceItemResult> {
  assertUserId(params.userId);
  if (!isValidUsageUuid(params.reservationId)) {
    throw new TypeError("reservationId must be a valid UUID");
  }

  const durationValidation = validateDurationMs(params.durationMs);
  if (!durationValidation.ok) {
    throw new RangeError(
      `Trusted duration is invalid: ${durationValidation.reason}`,
    );
  }

  if (
    typeof params.durationSource !== "string" ||
    params.durationSource.trim().length === 0
  ) {
    throw new TypeError("A non-empty trusted duration source is required");
  }

  const sql = await getDbConnection();
  const rows = (await sql`
    WITH target AS (
      SELECT
        r.id,
        r.usage_period_id,
        r.user_id,
        r.reserved_ms
      FROM public.usage_reservations r
      WHERE r.id = ${params.reservationId}::uuid
        AND r.user_id = ${params.userId}
        AND r.operation_kind = 'youtube_import'
        AND r.status = 'reserved'
        AND r.expires_at > (now() AT TIME ZONE 'utc')
      FOR UPDATE
    ),
    inserted_workspace AS (
      INSERT INTO public.workspace_items (
        user_id,
        file_name,
        file_url,
        file_type,
        transcript,
        status,
        youtube_video_id,
        youtube_channel_name,
        youtube_transcript_cues,
        youtube_timestamps,
        duration_ms,
        duration_source
      )
      SELECT
        target.user_id,
        ${params.fileName},
        ${params.fileUrl},
        'video/youtube',
        ${params.transcript},
        'transcribed',
        ${params.youtubeVideoId},
        ${params.youtubeChannelName},
        ${params.youtubeTranscriptCuesJson}::jsonb,
        ${params.youtubeTimestampsJson}::jsonb,
        ${durationValidation.durationMs},
        ${params.durationSource}
      FROM target
      RETURNING id
    ),
    finalized AS (
      UPDATE public.usage_reservations r
      SET
        status = 'finalized',
        finalized_ms = r.reserved_ms,
        finalized_at = (now() AT TIME ZONE 'utc'),
        workspace_item_id = inserted_workspace.id
      FROM target
      JOIN inserted_workspace ON true
      WHERE r.id = target.id
        AND r.user_id = target.user_id
        AND r.usage_period_id = target.usage_period_id
      RETURNING
        r.id,
        r.usage_period_id,
        r.user_id,
        r.operation_kind,
        r.idempotency_key,
        r.workspace_item_id,
        r.reserved_ms,
        r.finalized_ms,
        r.status,
        r.failure_code
    ),
    updated_period AS (
      UPDATE public.usage_periods p
      SET
        reserved_ms = p.reserved_ms - f.reserved_ms,
        consumed_ms = p.consumed_ms + f.reserved_ms,
        updated_at = (now() AT TIME ZONE 'utc')
      FROM finalized f
      WHERE p.id = f.usage_period_id
        AND p.user_id = f.user_id
      RETURNING
        p.id,
        p.user_id,
        to_char(p.period_start, 'YYYY-MM-DD') AS period_start,
        to_char(p.period_end, 'YYYY-MM-DD') AS period_end,
        p.reserved_ms AS period_reserved_ms,
        p.consumed_ms AS period_consumed_ms
    )
    SELECT
      f.id AS reservation_id,
      f.usage_period_id,
      f.user_id,
      f.operation_kind,
      f.idempotency_key,
      f.workspace_item_id,
      f.reserved_ms AS reservation_reserved_ms,
      f.finalized_ms AS reservation_finalized_ms,
      f.status AS reservation_status,
      f.failure_code AS reservation_failure_code,
      u.period_start,
      u.period_end,
      u.period_reserved_ms,
      u.period_consumed_ms
    FROM finalized f
    JOIN updated_period u ON u.id = f.usage_period_id
  `) as ProcessingReservationDbRow[];

  const row = rows[0];
  if (!row) {
    return { status: "not_eligible" };
  }

  const plan = await resolveLifecycleDisplayPlan(() =>
    getEffectivePlanForUser(params.userId),
  );
  const mapped = rowToReservationAndBalance(row, plan);
  if (!mapped.reservation.workspaceItemId) {
    throw new Error("Finalized reservation is missing its workspace item");
  }

  return {
    status: "finalized",
    workspaceItemId: mapped.reservation.workspaceItemId,
    reservation: mapped.reservation,
    balance: mapped.balance,
  };
}

/**
 * Releases the full reservation without charging consumed allowance. Only a
 * still reserved reservation owned by the user can release.
 */
export async function releaseProcessingReservation(params: {
  userId: string;
  reservationId: string;
  failureCode: ProcessingFailureCode;
}): Promise<ProcessingReservationMutationResult> {
  assertUserId(params.userId);
  if (!isValidUsageUuid(params.reservationId)) {
    throw new TypeError("reservationId must be a valid UUID");
  }
  assertFailureCode(params.failureCode);

  const sql = await getDbConnection();
  const rows = (await sql`
    WITH released AS (
      UPDATE public.usage_reservations
      SET
        status = 'released',
        released_at = (now() AT TIME ZONE 'utc'),
        failure_code = ${params.failureCode}
      WHERE id = ${params.reservationId}::uuid
        AND user_id = ${params.userId}
        AND status = 'reserved'
      RETURNING
        id,
        usage_period_id,
        user_id,
        operation_kind,
        idempotency_key,
        workspace_item_id,
        reserved_ms,
        finalized_ms,
        status,
        failure_code
    ),
    updated_period AS (
      UPDATE public.usage_periods p
      SET
        reserved_ms = p.reserved_ms - r.reserved_ms,
        updated_at = (now() AT TIME ZONE 'utc')
      FROM released r
      WHERE p.id = r.usage_period_id
        AND p.user_id = r.user_id
      RETURNING
        p.id,
        p.user_id,
        to_char(p.period_start, 'YYYY-MM-DD') AS period_start,
        to_char(p.period_end, 'YYYY-MM-DD') AS period_end,
        p.reserved_ms AS period_reserved_ms,
        p.consumed_ms AS period_consumed_ms
    )
    SELECT
      r.id AS reservation_id,
      r.usage_period_id,
      r.user_id,
      r.operation_kind,
      r.idempotency_key,
      r.workspace_item_id,
      r.reserved_ms AS reservation_reserved_ms,
      r.finalized_ms AS reservation_finalized_ms,
      r.status AS reservation_status,
      r.failure_code AS reservation_failure_code,
      u.period_start,
      u.period_end,
      u.period_reserved_ms,
      u.period_consumed_ms
    FROM updated_period u
    JOIN released r ON r.usage_period_id = u.id
  `) as ProcessingReservationDbRow[];

  const row = rows[0];
  if (!row) {
    return { updated: false };
  }

  const plan = await resolveLifecycleDisplayPlan(() =>
    getEffectivePlanForUser(params.userId),
  );
  const mapped = rowToReservationAndBalance(row, plan);
  return {
    updated: true,
    reservation: mapped.reservation,
    balance: mapped.balance,
  };
}

/**
 * Returns the authenticated user's current UTC-month balance, lazily expiring
 * overdue reservations first. A user without a period row gets a zero-usage
 * Free snapshot without creating database state.
 */
export async function getCurrentUsage(userId: string): Promise<UsageBalance> {
  assertUserId(userId);
  const sql = await getDbConnection();
  await expireReservationsWithDb(sql, userId);
  return loadCurrentOrEmptyBalance(sql, userId);
}

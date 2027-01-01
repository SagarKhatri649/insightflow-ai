// Server-only per-video chat allowance ledger. Pending and completed rows hold
// a slot; only completed rows count against the allowance. Historical
// chat_messages rows are never counted because they have no allowance row.

import "server-only";
import getDbConnection from "@/lib/db";
import { userPlanAdvisoryLockQuery } from "@/lib/plan-lock-core";
import { PLAN_CATALOG } from "@/lib/plans";
import {
  completeSuggestedAllowanceQuery,
  resolveChatAllowancePlanSummary,
  resolveReservedChatAllowanceSummary,
  type ChatAllowanceSummary,
} from "@/lib/chat-allowance-pure";
import {
  DEFAULT_CHAT_ALLOWANCE_PENDING_TTL_SECONDS,
  decideChatAllowanceAction,
  isChatAllowanceKind,
  isChatMessageReferenceValid,
  isValidUsageUuid,
  selectEffectivePlan,
  type ChatAllowanceKind,
  type ChatAllowanceStatus,
} from "@/lib/usage-policy";

export {
  completeChatTurnAllowanceQuery,
  completeSuggestedAllowanceQuery,
  type ChatAllowanceQuery,
  type CompleteChatTurnAllowanceParams,
  type CompleteSuggestedAllowanceParams,
} from "@/lib/chat-allowance-pure";

type DbClient = Awaited<ReturnType<typeof getDbConnection>>;

type ChatAllowanceDbRow = {
  id: string;
  workspace_item_id: string;
  user_id: string;
  request_id: string;
  kind: string;
  chat_message_id: string | null;
  status: string;
  plan_id?: unknown;
  suggested_answer?: string | null;
  suggested_question?: string | null;
};

type ChatAllowanceSummaryDbRow = {
  plan_id: unknown;
  pending_count: number | string;
  completed_count: number | string;
};

export type ChatAllowanceReplayMetadata = {
  readonly answer: string | null;
  readonly question: string | null;
};

export type ChatAllowanceReservation = {
  readonly id: string;
  readonly workspaceItemId: string;
  readonly userId: string;
  readonly requestId: string;
  readonly kind: ChatAllowanceKind;
  readonly chatMessageId: string | null;
  readonly status: ChatAllowanceStatus;
};

export type ReserveChatAllowanceParams = {
  /** Must come from the server-authenticated user, never from client input. */
  readonly userId: string;
  readonly workspaceItemId: string;
  /** Client request idempotency key; must be a valid repository UUID. */
  readonly requestId: string;
  readonly kind: ChatAllowanceKind;
  readonly chatMessageId?: string | null;
};

export type ReserveChatAllowanceResult =
  | {
      readonly status: "reserved";
      readonly reservation: ChatAllowanceReservation;
      readonly summary: ChatAllowanceSummary;
    }
  | {
      readonly status: "replay";
      readonly reservation: ChatAllowanceReservation;
      readonly suggestedReplay: ChatAllowanceReplayMetadata;
      readonly summary: ChatAllowanceSummary;
    }
  | {
      readonly status: "request_conflict";
      readonly reason: "kind_mismatch";
      readonly summary: ChatAllowanceSummary;
    }
  | {
      readonly status: "invalid_reference";
      readonly reason: "chat_message";
      readonly summary: ChatAllowanceSummary | null;
    }
  | {
      readonly status: "denied";
      readonly reason: "not_found" | "limit_reached";
      readonly summary: ChatAllowanceSummary | null;
    };

export type ChatAllowanceMutationResult =
  | { readonly updated: true; readonly reservation: ChatAllowanceReservation }
  | { readonly updated: false };

type DbErrorShape = Error & {
  code?: string;
};

function isDbError(error: unknown): error is DbErrorShape {
  return error instanceof Error;
}

function assertUserId(userId: string): void {
  if (typeof userId !== "string" || userId.trim().length === 0) {
    throw new TypeError("A non-empty server-authenticated user ID is required");
  }
}

function assertWorkspaceItemId(workspaceItemId: string): void {
  if (!isValidUsageUuid(workspaceItemId)) {
    throw new TypeError("workspaceItemId must be a valid UUID");
  }
}

function assertRequestId(requestId: string): void {
  if (!isValidUsageUuid(requestId)) {
    throw new TypeError("requestId must be a valid UUID");
  }
}

function assertKind(kind: unknown): asserts kind is ChatAllowanceKind {
  if (!isChatAllowanceKind(kind)) {
    throw new TypeError("Unsupported chat allowance kind");
  }
}

function toChatAllowanceStatus(value: string): ChatAllowanceStatus {
  if (value !== "pending" && value !== "complete" && value !== "released") {
    throw new Error("Database returned an unsupported chat allowance status");
  }
  return value;
}

function toChatAllowanceKind(value: string): ChatAllowanceKind {
  if (!isChatAllowanceKind(value)) {
    throw new Error("Database returned an unsupported chat allowance kind");
  }
  return value;
}

function rowToChatReservation(
  row: ChatAllowanceDbRow,
): ChatAllowanceReservation {
  return {
    id: row.id,
    workspaceItemId: row.workspace_item_id,
    userId: row.user_id,
    requestId: row.request_id,
    kind: toChatAllowanceKind(row.kind),
    chatMessageId: row.chat_message_id,
    status: toChatAllowanceStatus(row.status),
  };
}

function rowToSuggestedReplay(
  row: ChatAllowanceDbRow,
): ChatAllowanceReplayMetadata {
  return {
    answer:
      typeof row.suggested_answer === "string" ? row.suggested_answer : null,
    question:
      typeof row.suggested_question === "string"
        ? row.suggested_question
        : null,
  };
}

async function releaseStalePendingWithDb(
  sql: DbClient,
  userId: string,
  workspaceItemId: string,
): Promise<number> {
  const rows = (await sql`
    UPDATE public.chat_allowance_reservations
    SET
      status = 'released',
      released_at = (now() AT TIME ZONE 'utc')
    WHERE workspace_item_id = ${workspaceItemId}::uuid
      AND user_id = ${userId}
      AND status = 'pending'
      AND created_at
        < (now() AT TIME ZONE 'utc')
          - (${DEFAULT_CHAT_ALLOWANCE_PENDING_TTL_SECONDS}::int * interval '1 second')
    RETURNING id
  `) as Array<{ id: string }>;
  return rows.length;
}

async function loadActiveChatReservation(
  sql: DbClient,
  params: {
    userId: string;
    workspaceItemId: string;
    requestId: string;
  },
): Promise<{
  reservation: ChatAllowanceReservation;
  suggestedReplay: ChatAllowanceReplayMetadata;
} | null> {
  const rows = (await sql`
    SELECT
      id,
      workspace_item_id,
      user_id,
      request_id,
      kind,
      chat_message_id,
      status,
      suggested_answer,
      suggested_question
    FROM public.chat_allowance_reservations
    WHERE workspace_item_id = ${params.workspaceItemId}::uuid
      AND user_id = ${params.userId}
      AND request_id = ${params.requestId}::uuid
      AND status IN ('pending', 'complete')
    ORDER BY created_at DESC
    LIMIT 1
  `) as ChatAllowanceDbRow[];

  const row = rows[0];
  return row
    ? {
        reservation: rowToChatReservation(row),
        suggestedReplay: rowToSuggestedReplay(row),
      }
    : null;
}

async function loadSummary(
  sql: DbClient,
  userId: string,
  workspaceItemId: string,
): Promise<ChatAllowanceSummary | null> {
  const rows = (await sql`
    WITH active_plan AS (
      SELECT COALESCE(
        (SELECT plan_id FROM public.user_plans WHERE user_id = ${userId} LIMIT 1),
        'free'
      ) AS plan_id
    )
    SELECT
      ap.plan_id AS plan_id,
      COUNT(r.id) FILTER (WHERE r.status = 'pending')::int AS pending_count,
      COUNT(r.id) FILTER (WHERE r.status = 'complete')::int AS completed_count
    FROM public.workspace_items w
    CROSS JOIN active_plan ap
    LEFT JOIN public.chat_allowance_reservations r
      ON r.workspace_item_id = w.id
      AND r.user_id = w.user_id
      AND (r.plan_id = ap.plan_id OR r.plan_id IS NULL)
    WHERE w.id = ${workspaceItemId}::uuid
      AND w.user_id = ${userId}
    GROUP BY ap.plan_id
  `) as ChatAllowanceSummaryDbRow[];

  const row = rows[0];
  return row ? resolveChatAllowancePlanSummary(row) : null;
}

async function requireOwnedSummary(
  sql: DbClient,
  userId: string,
  workspaceItemId: string,
): Promise<ChatAllowanceSummary> {
  const summary = await loadSummary(sql, userId, workspaceItemId);
  if (!summary) {
    throw new Error("Owned workspace item was not found for chat allowance");
  }
  return summary;
}

/**
 * Releases pending chat allowance rows older than the stale-turn window so an
 * abandoned request cannot consume a slot forever. Finalization/release remain
 * conditional, so a stale cleanup cannot race a live transition into a double
 * adjustment.
 */
export async function releaseStaleChatAllowanceReservations(params: {
  userId: string;
  workspaceItemId: string;
}): Promise<number> {
  assertUserId(params.userId);
  assertWorkspaceItemId(params.workspaceItemId);
  const sql = await getDbConnection();
  return releaseStalePendingWithDb(sql, params.userId, params.workspaceItemId);
}

/**
 * Atomically reserves one per-video chat/suggested-answer slot. The workspace
 * item row is locked first so concurrent chat and suggested-answer requests
 * serialize. After the lock is acquired, an existing active/completed request
 * identity is classified before capacity is considered, so replay and
 * kind-mismatch results work even when the allowance is full.
 */
export async function reserveChatAllowance(
  params: ReserveChatAllowanceParams,
): Promise<ReserveChatAllowanceResult> {
  assertUserId(params.userId);
  assertWorkspaceItemId(params.workspaceItemId);
  assertRequestId(params.requestId);
  assertKind(params.kind);

  const chatMessageProvided =
    params.chatMessageId !== null && params.chatMessageId !== undefined;
  const chatMessageUsable =
    !chatMessageProvided || isValidUsageUuid(params.chatMessageId);
  const chatMessageParameter =
    chatMessageProvided && chatMessageUsable
      ? (params.chatMessageId as string)
      : null;
  const freeChatLimit = PLAN_CATALOG.free.limits.chatMessagesPerVideo;
  const proChatLimit = PLAN_CATALOG.pro.limits.chatMessagesPerVideo;
  const sql = await getDbConnection();

  await releaseStalePendingWithDb(sql, params.userId, params.workspaceItemId);

  const requestDescriptor = {
    workspaceItemId: params.workspaceItemId,
    userId: params.userId,
    requestId: params.requestId,
    kind: params.kind,
  };

  try {
    const [, lockRows, existingRows, messageRows, insertRows, summaryRows] =
      await sql.transaction((txn) => [
        userPlanAdvisoryLockQuery(txn, params.userId),
        txn`
        SELECT id
        FROM public.workspace_items
        WHERE id = ${params.workspaceItemId}::uuid
          AND user_id = ${params.userId}
        FOR UPDATE
      `,
        txn`
        SELECT
          id,
          workspace_item_id,
          user_id,
          request_id,
          kind,
          chat_message_id,
          status,
          suggested_answer,
          suggested_question
        FROM public.chat_allowance_reservations
        WHERE workspace_item_id = ${params.workspaceItemId}::uuid
          AND user_id = ${params.userId}
          AND request_id = ${params.requestId}::uuid
          AND status IN ('pending', 'complete')
        ORDER BY created_at DESC
        LIMIT 1
      `,
        txn`
        SELECT id, workspace_item_id, user_id
        FROM public.chat_messages
        WHERE ${chatMessageParameter}::uuid IS NOT NULL
          AND id = ${chatMessageParameter}::uuid
          AND workspace_item_id = ${params.workspaceItemId}::uuid
          AND user_id = ${params.userId}
        FOR SHARE
      `,
        txn`
        WITH active_plan AS (
          SELECT COALESCE(
            (SELECT plan_id FROM public.user_plans WHERE user_id = ${params.userId} LIMIT 1),
            'free'
          ) AS plan_id
        )
        INSERT INTO public.chat_allowance_reservations (
          workspace_item_id,
          user_id,
          plan_id,
          request_id,
          kind,
          chat_message_id,
          status,
          created_at
        )
        SELECT
          ${params.workspaceItemId}::uuid,
          ${params.userId},
          ap.plan_id,
          ${params.requestId}::uuid,
          ${params.kind},
          ${chatMessageParameter}::uuid,
          'pending',
          (now() AT TIME ZONE 'utc')
        FROM active_plan ap
        WHERE ap.plan_id IN ('free', 'pro')
          AND EXISTS (
            SELECT 1
            FROM public.workspace_items
            WHERE id = ${params.workspaceItemId}::uuid
              AND user_id = ${params.userId}
          )
          AND ${chatMessageUsable}::boolean
          AND (
            ${chatMessageParameter}::uuid IS NULL
            OR EXISTS (
              SELECT 1
              FROM public.chat_messages m
              WHERE m.id = ${chatMessageParameter}::uuid
                AND m.workspace_item_id = ${params.workspaceItemId}::uuid
                AND m.user_id = ${params.userId}
            )
          )
          AND NOT EXISTS (
            SELECT 1
            FROM public.chat_allowance_reservations existing
            WHERE existing.workspace_item_id = ${params.workspaceItemId}::uuid
              AND existing.user_id = ${params.userId}
              AND existing.request_id = ${params.requestId}::uuid
              AND existing.status IN ('pending', 'complete')
          )
          AND (
            SELECT COUNT(*)
            FROM public.chat_allowance_reservations counted
            WHERE counted.workspace_item_id = ${params.workspaceItemId}::uuid
              AND counted.user_id = ${params.userId}
              AND counted.status IN ('pending', 'complete')
              AND (counted.plan_id = ap.plan_id OR counted.plan_id IS NULL)
          ) < CASE
                WHEN ap.plan_id = 'free' THEN ${freeChatLimit}::int
                ELSE ${proChatLimit}::int
              END
        RETURNING
          id,
          workspace_item_id,
          user_id,
          request_id,
          kind,
          chat_message_id,
          status,
          plan_id
      `,
        txn`
        WITH active_plan AS (
          SELECT COALESCE(
            (SELECT plan_id FROM public.user_plans WHERE user_id = ${params.userId} LIMIT 1),
            'free'
          ) AS plan_id
        )
        SELECT
          ap.plan_id AS plan_id,
          COUNT(r.id) FILTER (WHERE r.status = 'pending')::int AS pending_count,
          COUNT(r.id) FILTER (WHERE r.status = 'complete')::int AS completed_count
        FROM public.workspace_items w
        CROSS JOIN active_plan ap
        LEFT JOIN public.chat_allowance_reservations r
          ON r.workspace_item_id = w.id
          AND r.user_id = w.user_id
          AND (r.plan_id = ap.plan_id OR r.plan_id IS NULL)
        WHERE w.id = ${params.workspaceItemId}::uuid
          AND w.user_id = ${params.userId}
        GROUP BY ap.plan_id
      `,
      ]);

    const lockedItem = (lockRows as Array<{ id: string }>)[0];
    if (!lockedItem) {
      return {
        status: "denied",
        reason: "not_found",
        summary: null,
      };
    }

    const existingRow = (existingRows as ChatAllowanceDbRow[])[0];
    if (existingRow) {
      const existing = rowToChatReservation(existingRow);
      const summary = await requireOwnedSummary(
        sql,
        params.userId,
        params.workspaceItemId,
      );
      const action = decideChatAllowanceAction(
        existing,
        requestDescriptor,
        summary.pendingCount + summary.completedCount,
        summary.limit,
      );
      if (action === "replay") {
        return {
          status: "replay",
          reservation: existing,
          suggestedReplay: rowToSuggestedReplay(existingRow),
          summary,
        };
      }
      if (action === "kind_mismatch") {
        return {
          status: "request_conflict",
          reason: "kind_mismatch",
          summary,
        };
      }
      throw new Error(
        "Existing chat allowance reservation could not be classified",
      );
    }

    if (chatMessageProvided) {
      const messageRow = (
        messageRows as Array<{
          id: string;
          workspace_item_id: string;
          user_id: string;
        }>
      )[0];
      const messageReference = messageRow
        ? {
            workspaceItemId: messageRow.workspace_item_id,
            userId: messageRow.user_id,
          }
        : null;
      const messageValid =
        chatMessageUsable &&
        isChatMessageReferenceValid(messageReference, {
          workspaceItemId: params.workspaceItemId,
          userId: params.userId,
        });
      if (!messageValid) {
        return {
          status: "invalid_reference",
          reason: "chat_message",
          summary: await loadSummary(
            sql,
            params.userId,
            params.workspaceItemId,
          ),
        };
      }
    }

    const inserted = (insertRows as ChatAllowanceDbRow[])[0];
    if (inserted) {
      // The summary was read inside the same committed transaction as the
      // insert. Building it must never throw here: a post-commit failure would
      // hide the reservation ID and strand a pending row that still holds a
      // slot until stale cleanup. The insert only succeeds for a validated
      // active plan, so the returned plan ID determines the same limit.
      const summaryRow = (summaryRows as ChatAllowanceSummaryDbRow[])[0];
      const limit = selectEffectivePlan(inserted.plan_id).limits
        .chatMessagesPerVideo;
      return {
        status: "reserved",
        reservation: rowToChatReservation(inserted),
        summary: resolveReservedChatAllowanceSummary(limit, summaryRow),
      };
    }

    return {
      status: "denied",
      reason: "limit_reached",
      summary: await requireOwnedSummary(
        sql,
        params.userId,
        params.workspaceItemId,
      ),
    };
  } catch (error) {
    if (isDbError(error) && error.code === "23505") {
      const existing = await loadActiveChatReservation(sql, {
        userId: params.userId,
        workspaceItemId: params.workspaceItemId,
        requestId: params.requestId,
      });
      if (existing) {
        const summary = await requireOwnedSummary(
          sql,
          params.userId,
          params.workspaceItemId,
        );
        const action = decideChatAllowanceAction(
          existing.reservation,
          requestDescriptor,
          summary.pendingCount + summary.completedCount,
          summary.limit,
        );
        if (action === "replay") {
          return {
            status: "replay",
            reservation: existing.reservation,
            suggestedReplay: existing.suggestedReplay,
            summary,
          };
        }
        if (action === "kind_mismatch") {
          return {
            status: "request_conflict",
            reason: "kind_mismatch",
            summary,
          };
        }
      }
      throw error;
    }

    if (isDbError(error) && error.code === "23503") {
      return {
        status: "invalid_reference",
        reason: "chat_message",
        summary: await loadSummary(sql, params.userId, params.workspaceItemId),
      };
    }

    throw error;
  }
}

/**
 * Marks the exact pending reservation complete. Only one call can transition a
 * row from pending, so duplicate completion/release never double-counts.
 */
export async function completeChatAllowance(params: {
  userId: string;
  reservationId: string;
}): Promise<ChatAllowanceMutationResult> {
  assertUserId(params.userId);
  if (!isValidUsageUuid(params.reservationId)) {
    throw new TypeError("reservationId must be a valid UUID");
  }

  const sql = await getDbConnection();
  const rows = (await sql`
    UPDATE public.chat_allowance_reservations
    SET
      status = 'complete',
      completed_at = (now() AT TIME ZONE 'utc')
    WHERE id = ${params.reservationId}::uuid
      AND user_id = ${params.userId}
      AND status = 'pending'
    RETURNING
      id,
      workspace_item_id,
      user_id,
      request_id,
      kind,
      chat_message_id,
      status
  `) as ChatAllowanceDbRow[];

  const row = rows[0];
  if (!row) {
    return { updated: false };
  }
  return { updated: true, reservation: rowToChatReservation(row) };
}

/**
 * Marks the exact pending suggested-answer reservation complete. Only one call
 * can transition a row from pending, so duplicate completion/release never
 * double-counts. The update is fenced by owner, video, request and kind.
 */
export async function completeSuggestedChatAllowance(params: {
  userId: string;
  workspaceItemId: string;
  reservationId: string;
  requestId: string;
  answer: string;
  question: string;
}): Promise<ChatAllowanceMutationResult> {
  assertUserId(params.userId);
  const sql = await getDbConnection();
  const rows = (await completeSuggestedAllowanceQuery(sql, {
    userId: params.userId,
    workspaceItemId: params.workspaceItemId,
    reservationId: params.reservationId,
    requestId: params.requestId,
    answer: params.answer,
    question: params.question,
  })) as ChatAllowanceDbRow[];

  const row = rows[0];
  if (!row) {
    return { updated: false };
  }
  return { updated: true, reservation: rowToChatReservation(row) };
}

/**
 * Releases the exact pending reservation without counting it. Completed
 * reservations cannot be released, preserving the counted result.
 */
export async function releaseChatAllowance(params: {
  userId: string;
  reservationId: string;
}): Promise<ChatAllowanceMutationResult> {
  assertUserId(params.userId);
  if (!isValidUsageUuid(params.reservationId)) {
    throw new TypeError("reservationId must be a valid UUID");
  }

  const sql = await getDbConnection();
  const rows = (await sql`
    UPDATE public.chat_allowance_reservations
    SET
      status = 'released',
      released_at = (now() AT TIME ZONE 'utc')
    WHERE id = ${params.reservationId}::uuid
      AND user_id = ${params.userId}
      AND status = 'pending'
    RETURNING
      id,
      workspace_item_id,
      user_id,
      request_id,
      kind,
      chat_message_id,
      status
  `) as ChatAllowanceDbRow[];

  const row = rows[0];
  if (!row) {
    return { updated: false };
  }
  return { updated: true, reservation: rowToChatReservation(row) };
}

/** Owner-scoped allowance summary for one video, or null when not owned. */
export async function getChatAllowanceSummary(params: {
  userId: string;
  workspaceItemId: string;
}): Promise<ChatAllowanceSummary | null> {
  assertUserId(params.userId);
  assertWorkspaceItemId(params.workspaceItemId);
  const sql = await getDbConnection();
  return loadSummary(sql, params.userId, params.workspaceItemId);
}

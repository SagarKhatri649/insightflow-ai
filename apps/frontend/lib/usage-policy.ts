// Pure usage-policy helpers shared by server services and deterministic tests.
// This module must stay free of database, Clerk, Next.js and provider imports.

import {
  PLAN_CATALOG,
  PLAN_IDS,
  type PlanDefinition,
  type PlanId,
} from "./plans";

export const MS_PER_SECOND = 1_000;
export const MS_PER_MINUTE = 60 * MS_PER_SECOND;

/** Processing reservations last long enough for a bounded provider attempt. */
export const DEFAULT_PROCESSING_RESERVATION_TTL_SECONDS = 15 * 60;
export const DEFAULT_PROCESSING_RESERVATION_TTL_MS =
  DEFAULT_PROCESSING_RESERVATION_TTL_SECONDS * MS_PER_SECOND;

/** Chat/suggested-answer reservations use the same stale-turn window as chat. */
export const DEFAULT_CHAT_ALLOWANCE_PENDING_TTL_SECONDS = 180;
export const DEFAULT_CHAT_ALLOWANCE_PENDING_TTL_MS =
  DEFAULT_CHAT_ALLOWANCE_PENDING_TTL_SECONDS * MS_PER_SECOND;

/**
 * Conservative bound for processing idempotency keys. It comfortably covers
 * UUIDs and typical client request keys while keeping the active-idempotency
 * B-tree index entry well below PostgreSQL's index row-size limit.
 */
export const MAX_PROCESSING_IDEMPOTENCY_KEY_LENGTH = 128;

/**
 * Upload intents may only be attached to a new processing reservation while
 * they are completed and not yet consumed. Processing consumes the completed
 * intent; consumed/failed/expired/pending intents are rejected for new work.
 */
export const PERMITTED_UPLOAD_INTENT_STATUSES_FOR_PROCESSING = [
  "completed",
] as const;

export const PROCESSING_OPERATION_KINDS = [
  "local_transcription",
  "youtube_import",
] as const;

export type ProcessingOperationKind =
  (typeof PROCESSING_OPERATION_KINDS)[number];

export const PROCESSING_RESERVATION_STATUSES = [
  "reserved",
  "finalized",
  "released",
  "expired",
] as const;

export type ProcessingReservationStatus =
  (typeof PROCESSING_RESERVATION_STATUSES)[number];

export const PROCESSING_FAILURE_CODES = [
  "provider_error",
  "provider_timeout",
  "invalid_output",
  "cancelled",
  "abandoned",
  "internal_error",
] as const;

export type ProcessingFailureCode = (typeof PROCESSING_FAILURE_CODES)[number];

export const CHAT_ALLOWANCE_KINDS = ["chat", "suggested"] as const;
export type ChatAllowanceKind = (typeof CHAT_ALLOWANCE_KINDS)[number];

export const CHAT_ALLOWANCE_STATUSES = [
  "pending",
  "complete",
  "released",
] as const;
export type ChatAllowanceStatus = (typeof CHAT_ALLOWANCE_STATUSES)[number];

export type ChatAllowanceCountRecord = {
  readonly kind: ChatAllowanceKind;
  readonly status: ChatAllowanceStatus;
};

export function isProcessingOperationKind(
  value: unknown,
): value is ProcessingOperationKind {
  return (
    typeof value === "string" &&
    (PROCESSING_OPERATION_KINDS as readonly string[]).includes(value)
  );
}

export function isProcessingFailureCode(
  value: unknown,
): value is ProcessingFailureCode {
  return (
    typeof value === "string" &&
    (PROCESSING_FAILURE_CODES as readonly string[]).includes(value)
  );
}

export function isChatAllowanceKind(
  value: unknown,
): value is ChatAllowanceKind {
  return (
    typeof value === "string" &&
    (CHAT_ALLOWANCE_KINDS as readonly string[]).includes(value)
  );
}

export type DurationValidationFailureReason =
  "missing" | "invalid" | "non_positive" | "too_large";

export type DurationValidation =
  | { readonly ok: true; readonly durationMs: number }
  | {
      readonly ok: false;
      readonly reason: DurationValidationFailureReason;
    };

/**
 * Validates a trusted source duration in milliseconds. Only positive safe
 * integers whose whole-minute reservation also stays in the safe integer
 * range are accepted. Strings and other client-friendly coercions are rejected.
 */
export function validateDurationMs(value: unknown): DurationValidation {
  if (value === null || value === undefined) {
    return { ok: false, reason: "missing" };
  }
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    !Number.isInteger(value)
  ) {
    return { ok: false, reason: "invalid" };
  }
  if (value <= 0) {
    return { ok: false, reason: "non_positive" };
  }
  if (!Number.isSafeInteger(value)) {
    return { ok: false, reason: "too_large" };
  }

  const roundedMs = Math.ceil(value / MS_PER_MINUTE) * MS_PER_MINUTE;
  if (!Number.isSafeInteger(roundedMs)) {
    return { ok: false, reason: "too_large" };
  }

  return { ok: true, durationMs: value };
}

function assertValidDurationMs(durationMs: number): number {
  const validation = validateDurationMs(durationMs);
  if (!validation.ok) {
    throw new RangeError(`Invalid duration: ${validation.reason}`);
  }
  return validation.durationMs;
}

/** Whole billable minutes: round up, with at least one minute for any positive duration. */
export function billableMinutesForDuration(durationMs: number): number {
  const validMs = assertValidDurationMs(durationMs);
  return Math.max(1, Math.ceil(validMs / MS_PER_MINUTE));
}

/** Milliseconds reserved/charged for a trusted duration. */
export function processingReservationMsForDuration(durationMs: number): number {
  return billableMinutesForDuration(durationMs) * MS_PER_MINUTE;
}

/**
 * Compares the exact trusted duration against the plan's local-video maximum
 * before any rounding. A duration exactly equal to the maximum is allowed.
 */
export function isLocalVideoDurationAllowed(
  plan: PlanDefinition,
  durationMs: number,
): boolean {
  const validation = validateDurationMs(durationMs);
  if (!validation.ok) {
    return false;
  }
  const limitMs = plan.limits.maxLocalVideoMinutes * MS_PER_MINUTE;
  return validation.durationMs <= limitMs;
}

/**
 * Compares the exact trusted duration against the plan's YouTube-video maximum
 * before any rounding. A duration exactly equal to the maximum is allowed.
 */
export function isYouTubeVideoDurationAllowed(
  plan: PlanDefinition,
  durationMs: number,
): boolean {
  const validation = validateDurationMs(durationMs);
  if (!validation.ok) {
    return false;
  }
  const limitMs = plan.limits.maxYouTubeVideoMinutes * MS_PER_MINUTE;
  return validation.durationMs <= limitMs;
}

/** Converts the plan's included processing minutes to milliseconds. */
export function processingAllowanceMsForPlan(plan: PlanDefinition): number {
  const allowanceMs = plan.limits.processingMinutesPerMonth * MS_PER_MINUTE;
  if (!Number.isSafeInteger(allowanceMs) || allowanceMs <= 0) {
    throw new RangeError("Plan processing allowance is not a valid duration");
  }
  return allowanceMs;
}

/**
 * Resolves a valid stored plan identifier to its catalog definition. The
 * `available` flag controls public presentation only; trusted persisted plans
 * resolve independently. Invalid identifiers throw rather than fall back so
 * malformed stored data is never silently downgraded.
 */
export function selectEffectivePlan(trustedPlanId: unknown): PlanDefinition {
  if (
    typeof trustedPlanId !== "string" ||
    !(PLAN_IDS as readonly string[]).includes(trustedPlanId)
  ) {
    throw new TypeError("Unsupported effective plan ID");
  }

  return PLAN_CATALOG[trustedPlanId as PlanId];
}

export type ProcessingIdempotencyKeyValidation =
  | { readonly ok: true; readonly idempotencyKey: string }
  | { readonly ok: false; readonly reason: "missing" | "invalid" | "too_long" };

/** Validates a processing idempotency key, including the documented max length. */
export function validateProcessingIdempotencyKey(
  value: unknown,
): ProcessingIdempotencyKeyValidation {
  if (typeof value !== "string") {
    return { ok: false, reason: "invalid" };
  }
  if (value.trim().length === 0) {
    return { ok: false, reason: "missing" };
  }
  if (value.length > MAX_PROCESSING_IDEMPOTENCY_KEY_LENGTH) {
    return { ok: false, reason: "too_long" };
  }
  return { ok: true, idempotencyKey: value };
}

export type ProcessingReplayCandidate = {
  readonly id: string;
  readonly userId: string;
  readonly operationKind: ProcessingOperationKind;
  readonly idempotencyKey: string;
  readonly status: ProcessingReservationStatus;
  readonly periodStart: string;
  readonly periodEnd: string;
};

export type ProcessingReplayRequest = {
  readonly userId: string;
  readonly operationKind: ProcessingOperationKind;
  readonly idempotencyKey: string;
};

/**
 * Selects the existing active/finalized reservation that should satisfy an
 * idempotent processing retry. Deliberately independent of allowance balance:
 * replay eligibility is determined only by identity, status and original
 * reservation period.
 */
export function selectProcessingReplay(
  candidate: ProcessingReplayCandidate | null,
  request: ProcessingReplayRequest,
): ProcessingReplayCandidate | null {
  if (!candidate) {
    return null;
  }
  if (!blocksIdempotencyReplay(candidate.status)) {
    return null;
  }
  if (
    candidate.userId !== request.userId ||
    candidate.operationKind !== request.operationKind ||
    candidate.idempotencyKey !== request.idempotencyKey
  ) {
    return null;
  }
  return candidate;
}

export type ProcessingReferenceReason =
  | "workspace_item"
  | "upload_intent"
  | "reference_mismatch"
  | "reference_unavailable";

export type ProcessingReferenceIdsValidation =
  | {
      readonly ok: true;
      readonly workspaceItemId: string | null;
      readonly uploadIntentId: string | null;
    }
  | {
      readonly ok: false;
      readonly reason: "workspace_item" | "upload_intent";
    };

/** Validates optional processing reference UUID syntax without database access. */
export function validateProcessingReferenceIds(
  workspaceItemId: unknown,
  uploadIntentId: unknown,
): ProcessingReferenceIdsValidation {
  const workspaceValue =
    workspaceItemId === null || workspaceItemId === undefined
      ? null
      : workspaceItemId;
  const uploadValue =
    uploadIntentId === null || uploadIntentId === undefined
      ? null
      : uploadIntentId;

  if (workspaceValue !== null && !isValidUsageUuid(workspaceValue)) {
    return { ok: false, reason: "workspace_item" };
  }
  if (uploadValue !== null && !isValidUsageUuid(uploadValue)) {
    return { ok: false, reason: "upload_intent" };
  }
  return {
    ok: true,
    workspaceItemId: workspaceValue,
    uploadIntentId: uploadValue,
  };
}

export function isPermittedUploadIntentStatusForProcessing(
  status: unknown,
): boolean {
  return (
    typeof status === "string" &&
    (
      PERMITTED_UPLOAD_INTENT_STATUSES_FOR_PROCESSING as readonly string[]
    ).includes(status)
  );
}

export type ProcessingWorkspaceReference = {
  readonly id: string;
  readonly userId: string;
  readonly uploadIntentId: string | null;
};

export type ProcessingUploadIntentReference = {
  readonly id: string;
  readonly userId: string;
  readonly status: string;
};

/**
 * Pure ownership/state/relationship validation mirrored by the reservation
 * SQL. A workspace reference must belong to the user; an upload-intent
 * reference must belong to the user and be completed; and when both are given
 * the workspace item must link to that exact upload intent.
 */
export function validateProcessingReferences(params: {
  readonly userId: string;
  readonly workspaceItemId: string | null;
  readonly uploadIntentId: string | null;
  readonly workspaceItem: ProcessingWorkspaceReference | null;
  readonly uploadIntent: ProcessingUploadIntentReference | null;
}):
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly reason: Exclude<
        ProcessingReferenceReason,
        "reference_unavailable"
      >;
    } {
  const {
    userId,
    workspaceItemId,
    uploadIntentId,
    workspaceItem,
    uploadIntent,
  } = params;

  if (workspaceItemId !== null) {
    if (
      !workspaceItem ||
      workspaceItem.id !== workspaceItemId ||
      workspaceItem.userId !== userId
    ) {
      return { ok: false, reason: "workspace_item" };
    }
  }

  if (uploadIntentId !== null) {
    if (
      !uploadIntent ||
      uploadIntent.id !== uploadIntentId ||
      uploadIntent.userId !== userId ||
      !isPermittedUploadIntentStatusForProcessing(uploadIntent.status)
    ) {
      return { ok: false, reason: "upload_intent" };
    }
  }

  if (workspaceItemId !== null && uploadIntentId !== null) {
    if (!workspaceItem || workspaceItem.uploadIntentId !== uploadIntentId) {
      return { ok: false, reason: "reference_mismatch" };
    }
  }

  return { ok: true };
}

export function canTransitionProcessingReservation(
  from: ProcessingReservationStatus,
  to: ProcessingReservationStatus,
): boolean {
  return (
    from === "reserved" &&
    (to === "finalized" || to === "released" || to === "expired")
  );
}

/** Statuses covered by the active/finalized idempotency unique index. */
export function blocksIdempotencyReplay(
  status: ProcessingReservationStatus,
): boolean {
  return status === "reserved" || status === "finalized";
}

export function canTransitionChatAllowance(
  from: ChatAllowanceStatus,
  to: ChatAllowanceStatus,
): boolean {
  return from === "pending" && (to === "complete" || to === "released");
}

/** Completed chat and suggested-answer reservations both consume the allowance. */
export function doesChatAllowanceCount(status: ChatAllowanceStatus): boolean {
  return status === "complete";
}

/**
 * Pending attempts hold a slot while in flight so concurrent requests cannot
 * exceed the limit; released attempts free the slot without being counted.
 */
export function doesChatAllowanceOccupySlot(
  status: ChatAllowanceStatus,
): boolean {
  return status === "pending" || status === "complete";
}

/** Counts completed new allowance reservations only; historical chat rows are absent. */
export function countCompletedChatAllowance(
  records: readonly ChatAllowanceCountRecord[],
): number {
  return records.filter(
    (record) =>
      isChatAllowanceKind(record.kind) && doesChatAllowanceCount(record.status),
  ).length;
}

/** Occupied slots include pending in-flight attempts and completed reservations. */
export function countOccupiedChatAllowance(
  records: readonly ChatAllowanceCountRecord[],
): number {
  return records.filter(
    (record) =>
      isChatAllowanceKind(record.kind) &&
      doesChatAllowanceOccupySlot(record.status),
  ).length;
}

export type ChatReplayCandidate = {
  readonly id: string;
  readonly workspaceItemId: string;
  readonly userId: string;
  readonly requestId: string;
  readonly kind: ChatAllowanceKind;
  readonly status: ChatAllowanceStatus;
};

export type ChatReservationRequest = {
  readonly workspaceItemId: string;
  readonly userId: string;
  readonly requestId: string;
  readonly kind: ChatAllowanceKind;
};

export type ChatRequestReplayDecision = "none" | "replay" | "kind_mismatch";

/**
 * Classifies an existing allowance row for the same request identity. Released
 * rows and rows outside pending/complete do not block a legitimate retry.
 */
export function decideChatRequestReplay(
  existing: ChatReplayCandidate | null,
  request: ChatReservationRequest,
): ChatRequestReplayDecision {
  if (!existing || !doesChatAllowanceOccupySlot(existing.status)) {
    return "none";
  }
  if (
    existing.workspaceItemId !== request.workspaceItemId ||
    existing.userId !== request.userId ||
    existing.requestId !== request.requestId
  ) {
    return "none";
  }
  return existing.kind === request.kind ? "replay" : "kind_mismatch";
}

export type ChatAllowanceAction =
  "replay" | "kind_mismatch" | "reserve" | "limit_reached";

/**
 * Replay/mismatch detection takes precedence over the capacity check. Capacity
 * is only consulted when no active request identity already exists.
 */
export function decideChatAllowanceAction(
  existing: ChatReplayCandidate | null,
  request: ChatReservationRequest,
  occupiedCount: number,
  limit: number,
): ChatAllowanceAction {
  const replayDecision = decideChatRequestReplay(existing, request);
  if (replayDecision !== "none") {
    return replayDecision;
  }
  return occupiedCount >= limit ? "limit_reached" : "reserve";
}

export type ChatMessageReference = {
  readonly workspaceItemId: string;
  readonly userId: string;
};

export function isChatMessageReferenceValid(
  message: ChatMessageReference | null,
  expected: ChatMessageReference,
): boolean {
  return (
    message !== null &&
    message.workspaceItemId === expected.workspaceItemId &&
    message.userId === expected.userId
  );
}

// Same UUID format convention used by the workspace and chat actions.
const USAGE_UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUsageUuid(value: unknown): value is string {
  return typeof value === "string" && USAGE_UUID_PATTERN.test(value);
}

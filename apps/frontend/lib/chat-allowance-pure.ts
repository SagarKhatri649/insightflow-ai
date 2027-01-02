// Pure SQL-builders and summary helpers for the per-video chat allowance.
// Kept free of `server-only`, database and Next.js imports so the completion
// fencing and reservation-summary fallbacks can be unit tested directly.

import { isValidUsageUuid, selectEffectivePlan } from "./usage-policy";

export type ChatAllowanceSummary = {
  readonly limit: number;
  readonly pendingCount: number;
  readonly completedCount: number;
  /** Slots not held by a pending or completed reservation. */
  readonly remainingSlots: number;
};

/**
 * Minimal tagged-query shape shared by the normal Neon client and a query
 * function already bound to an open transaction.
 */
export type ChatAllowanceQuery<Result> = (
  strings: TemplateStringsArray,
  ...params: unknown[]
) => Result;

export type CompleteChatTurnAllowanceParams = {
  readonly userId: string;
  readonly workspaceItemId: string;
  readonly reservationId: string;
  /** The exact pending user chat message this allowance reservation paid for. */
  readonly chatMessageId: string;
  readonly requestId: string;
};

export type CompleteSuggestedAllowanceParams = {
  readonly userId: string;
  readonly workspaceItemId: string;
  readonly reservationId: string;
  readonly requestId: string;
  /** Generated suggested answer persisted with the completion transition. */
  readonly answer: string;
  /** Normalized question bound to this request for replay verification. */
  readonly question: string;
};

export type ReservedChatAllowanceSummaryRow = {
  readonly pending_count: number | string;
  readonly completed_count: number | string;
};

export type ChatAllowancePlanSummaryRow = ReservedChatAllowanceSummaryRow & {
  readonly plan_id: unknown;
};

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

function assertChatMessageId(chatMessageId: string): void {
  if (!isValidUsageUuid(chatMessageId)) {
    throw new TypeError("chatMessageId must be a valid UUID");
  }
}

function assertSuggestedAnswer(answer: string): void {
  if (typeof answer !== "string" || answer.trim().length === 0) {
    throw new TypeError("A non-empty suggested answer is required");
  }
}

function assertSuggestedQuestion(question: string): void {
  if (
    typeof question !== "string" ||
    question.length === 0 ||
    question !== question.trim()
  ) {
    throw new TypeError(
      "A non-empty normalized suggested question is required",
    );
  }
}

function buildSummary(
  limit: number,
  pendingCount: number,
  completedCount: number,
): ChatAllowanceSummary {
  return {
    limit,
    pendingCount,
    completedCount,
    remainingSlots: Math.max(0, limit - pendingCount - completedCount),
  };
}

/**
 * Builds a summary for the active plan from counts read in the same statement
 * or transaction. Invalid stored plan IDs and malformed counts throw rather
 * than silently falling back to Free or a zeroed allowance.
 */
export function resolveChatAllowancePlanSummary(
  row: ChatAllowancePlanSummaryRow,
): ChatAllowanceSummary {
  const pendingCount = Number(row.pending_count);
  const completedCount = Number(row.completed_count);
  if (
    !Number.isSafeInteger(pendingCount) ||
    !Number.isSafeInteger(completedCount)
  ) {
    throw new Error("Database returned invalid chat allowance counts");
  }

  // Pending and completed reservations count toward one per-video total
  // regardless of their stored plan attribution, including legacy plan_id IS
  // NULL rows. The active plan determines only the applicable limit, so a
  // switch never resets or splits chat capacity.
  const limit = selectEffectivePlan(row.plan_id).limits.chatMessagesPerVideo;
  return buildSummary(limit, pendingCount, completedCount);
}

/**
 * Builds the summary for a freshly inserted reservation from the counts read
 * inside the same transaction that inserted it. Summary data is advisory: a
 * missing or malformed row falls back to a safe shape instead of throwing,
 * because the caller must still receive the committed reservation ID.
 */
export function resolveReservedChatAllowanceSummary(
  limit: number,
  row: ReservedChatAllowanceSummaryRow | null | undefined,
): ChatAllowanceSummary {
  const safeLimit =
    typeof limit === "number" && Number.isSafeInteger(limit) && limit >= 0
      ? limit
      : 0;

  if (row) {
    const pendingCount = Number(row.pending_count);
    const completedCount = Number(row.completed_count);
    if (
      Number.isSafeInteger(pendingCount) &&
      pendingCount >= 0 &&
      Number.isSafeInteger(completedCount) &&
      completedCount >= 0
    ) {
      return buildSummary(safeLimit, pendingCount, completedCount);
    }
  }

  return buildSummary(safeLimit, 0, 0);
}

/**
 * Builds the completion query for a chat turn inside a caller-owned database
 * transaction. It locks the pending allowance row and its pending user message
 * together, then marks the allowance complete only while both still match the
 * exact reservation and chat-message IDs.
 *
 * The surrounding transaction completes the user message and inserts the
 * answer only after this query has completed the allowance, so a missing,
 * released, or mismatched allowance row leaves the whole turn unrecorded.
 */
export function completeChatTurnAllowanceQuery<Result>(
  query: ChatAllowanceQuery<Result>,
  params: CompleteChatTurnAllowanceParams,
): Result {
  assertUserId(params.userId);
  assertWorkspaceItemId(params.workspaceItemId);
  if (!isValidUsageUuid(params.reservationId)) {
    throw new TypeError("reservationId must be a valid UUID");
  }
  assertChatMessageId(params.chatMessageId);
  assertRequestId(params.requestId);

  return query`
    WITH locked_turn AS (
      SELECT a.id, m.id AS message_id
      FROM public.chat_allowance_reservations AS a
      JOIN public.chat_messages AS m
        ON m.id = a.chat_message_id
       AND m.workspace_item_id = a.workspace_item_id
       AND m.user_id = a.user_id
       AND m.request_id = a.request_id
      WHERE a.id = ${params.reservationId}::uuid
        AND a.user_id = ${params.userId}
        AND a.workspace_item_id = ${params.workspaceItemId}::uuid
        AND a.request_id = ${params.requestId}::uuid
        AND a.kind = 'chat'
        AND a.status = 'pending'
        AND a.chat_message_id = ${params.chatMessageId}::uuid
        AND m.role = 'user'
        AND m.status = 'pending'
      FOR UPDATE OF a, m
    )
    UPDATE public.chat_allowance_reservations AS a
    SET
      status = 'complete',
      completed_at = (now() AT TIME ZONE 'utc')
    WHERE a.id = ${params.reservationId}::uuid
      AND a.user_id = ${params.userId}
      AND a.workspace_item_id = ${params.workspaceItemId}::uuid
      AND a.request_id = ${params.requestId}::uuid
      AND a.kind = 'chat'
      AND a.status = 'pending'
      AND a.chat_message_id = ${params.chatMessageId}::uuid
      AND EXISTS (SELECT 1 FROM locked_turn)
    RETURNING
      a.id,
      a.workspace_item_id,
      a.user_id,
      a.request_id,
      a.kind,
      a.chat_message_id,
      a.status
  `;
}

/**
 * Builds the completion query for a suggested-answer reservation. Suggested
 * answers do not persist chat messages, so completion is a single fenced
 * update of the exact pending reservation. It verifies ownership, request
 * identity, kind and the absence of a chat-message reference, and stores the
 * answer plus its normalized question in the same atomic transition.
 */
export function completeSuggestedAllowanceQuery<Result>(
  query: ChatAllowanceQuery<Result>,
  params: CompleteSuggestedAllowanceParams,
): Result {
  assertUserId(params.userId);
  assertWorkspaceItemId(params.workspaceItemId);
  if (!isValidUsageUuid(params.reservationId)) {
    throw new TypeError("reservationId must be a valid UUID");
  }
  assertRequestId(params.requestId);
  assertSuggestedAnswer(params.answer);
  assertSuggestedQuestion(params.question);

  return query`
    UPDATE public.chat_allowance_reservations AS a
    SET
      status = 'complete',
      completed_at = (now() AT TIME ZONE 'utc'),
      suggested_answer = ${params.answer},
      suggested_question = ${params.question}
    WHERE a.id = ${params.reservationId}::uuid
      AND a.user_id = ${params.userId}
      AND a.workspace_item_id = ${params.workspaceItemId}::uuid
      AND a.request_id = ${params.requestId}::uuid
      AND a.kind = 'suggested'
      AND a.chat_message_id IS NULL
      AND a.status = 'pending'
    RETURNING
      a.id,
      a.workspace_item_id,
      a.user_id,
      a.request_id,
      a.kind,
      a.chat_message_id,
      a.status
  `;
}

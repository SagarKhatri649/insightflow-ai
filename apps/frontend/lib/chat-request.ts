// chat-request.ts
// Pure request-idempotency helpers for chat. Kept database-free so request
// binding, conflict classification and completion decisions can be tested
// without Clerk, Neon or provider configuration.

/** Same UUID format convention used by the workspace and upload actions. */
const REQUEST_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Trims surrounding whitespace only. Request IDs are bound to this exact
 * string, so questions are never lowercased or otherwise rewritten.
 */
export function normalizeChatQuestion(question: string): string {
  return question.trim();
}

/**
 * Validates request-ID format only. It does not prove ownership, authorization
 * or that the ID belongs to the current user or workspace.
 */
export function isValidChatRequestId(value: unknown): boolean {
  return typeof value === "string" && REQUEST_ID_PATTERN.test(value);
}

export type ChatRequestRole = "user" | "assistant";

export type ChatRequestRowStatus = "pending" | "complete";

/** Minimal projection of one chat_messages row used for classification. */
export type ChatRequestRow = {
  requestId: string | null;
  role: ChatRequestRole;
  content: string;
  status: ChatRequestRowStatus;
};

/** The most recent pending user turn in one conversation, if any. */
export type PendingChatRequest = {
  requestId: string;
  content: string;
  createdAtMs: number;
};

export type ClassifyChatRequestInput = {
  requestId: string;
  question: string;
  /**
   * Rows read for the authenticated user and workspace. Other request IDs may
   * be present; classification only considers the matching request ID.
   */
  rows: ChatRequestRow[];
  /** Scoped pending user turn for the conversation, when one exists. */
  pending: PendingChatRequest | null;
  nowMs: number;
  /** How long a pending reservation may remain before it is stale. */
  staleAfterMs: number;
};

/**
 * Explicit reservation outcomes:
 * - reserve: no matching turn and no live pending turn
 * - replay: matching request ID and exact question with a completed pair
 * - in-progress: a fresh pending reservation blocks another turn
 * - request-conflict: the request ID is bound to different question text
 * - stale-retry: the pending reservation is old enough to be replaced
 * - incomplete-turn: persisted rows do not form a valid completed pair
 */
export type ChatRequestOutcome =
  | "reserve"
  | "replay"
  | "in-progress"
  | "request-conflict"
  | "stale-retry"
  | "incomplete-turn";

/**
 * Classifies what the server should do before calling the model. Only rows
 * matching the supplied request ID can produce replay or request-conflict; a
 * different request ID can never be mistaken for a completed turn.
 */
export function classifyChatRequest(
  input: ClassifyChatRequestInput,
): ChatRequestOutcome {
  const question = normalizeChatQuestion(input.question);
  const matchingRows = input.rows.filter(
    (row) => row.requestId === input.requestId,
  );
  const userRows = matchingRows.filter((row) => row.role === "user");
  const assistantRows = matchingRows.filter((row) => row.role === "assistant");

  if (userRows.length > 0) {
    // This writer should persist exactly one user row per request. Multiple
    // user rows or multiple assistant rows indicate a corrupt/incomplete turn.
    if (userRows.length !== 1 || assistantRows.length > 1) {
      return "incomplete-turn";
    }

    const userRow = userRows[0];
    if (userRow.content !== question) {
      return "request-conflict";
    }

    if (userRow.status === "pending") {
      // A crash can leave this request's reservation pending indefinitely. When
      // the caller also reports the conversation's matching pending turn, its
      // age decides whether the row is reclaimable; the caller performs the
      // fenced delete. Without age information, stay conservative.
      if (
        input.pending &&
        input.pending.requestId === input.requestId &&
        input.nowMs - input.pending.createdAtMs >= input.staleAfterMs
      ) {
        return "stale-retry";
      }

      return "in-progress";
    }

    const assistantRow = assistantRows[0];
    if (!assistantRow || assistantRow.status !== "complete") {
      return "incomplete-turn";
    }

    return "replay";
  }

  // An assistant row without its user row is not a replayable turn.
  if (assistantRows.length > 0) {
    return "incomplete-turn";
  }

  if (input.pending) {
    if (
      input.pending.requestId === input.requestId &&
      input.pending.content !== question
    ) {
      return "request-conflict";
    }

    const ageMs = input.nowMs - input.pending.createdAtMs;
    return ageMs >= input.staleAfterMs ? "stale-retry" : "in-progress";
  }

  return "reserve";
}

export type ChatCompletionOutcome =
  "complete" | "expired" | "persistence-failed";

export type ClassifyChatCompletionInput = {
  /** True when the completion transaction itself threw. */
  persistenceFailed: boolean;
  /** True when the conditional user-row update completed the reservation. */
  reservationCompleted: boolean;
  /** True when the guarded assistant insert persisted a row. */
  assistantPersisted: boolean;
  /** True when the same transaction also completed the allowance row. */
  allowanceCompleted: boolean;
};

/**
 * Classifies the result of the completion transaction. Persistence failures
 * take precedence over an expired reservation because no final row state can
 * be trusted after the transaction fails. An answer is complete only when the
 * message pair and its allowance completion all succeeded.
 */
export function classifyChatCompletion(
  input: ClassifyChatCompletionInput,
): ChatCompletionOutcome {
  if (input.persistenceFailed) {
    return "persistence-failed";
  }

  if (!input.reservationCompleted) {
    return "expired";
  }

  if (!input.assistantPersisted || !input.allowanceCompleted) {
    return "persistence-failed";
  }

  return "complete";
}

export type ChatRequestIdState = {
  workspaceItemId: string;
  /** The normalized question this request ID is bound to. */
  question: string;
  requestId: string;
};

export type ResolveChatRequestIdInput = {
  /** The previous logical submission, if one is still retryable. */
  previous: ChatRequestIdState | null;
  workspaceItemId: string;
  question: string;
  /** Newly generated ID used when this is not a retry. */
  newRequestId: string;
};

/**
 * Reuses the previous request ID only for the same workspace and exact trimmed
 * question. Every other submission gets the newly supplied ID. The helper has
 * no time-based or global mutable state.
 */
export function resolveChatRequestId(
  input: ResolveChatRequestIdInput,
): ChatRequestIdState {
  const question = normalizeChatQuestion(input.question);
  const previous = input.previous;

  if (
    previous &&
    previous.workspaceItemId === input.workspaceItemId &&
    previous.question === question &&
    isValidChatRequestId(previous.requestId)
  ) {
    return {
      workspaceItemId: input.workspaceItemId,
      question,
      requestId: previous.requestId,
    };
  }

  return {
    workspaceItemId: input.workspaceItemId,
    question,
    requestId: input.newRequestId,
  };
}

/** Exact client-facing copy when the shared per-video chat allowance is full. */
export const CHAT_LIMIT_REACHED_MESSAGE = "Free question limit has reached";

/**
 * Maps a failed chat/suggested-answer result to display copy. Only the stable
 * limit reason is rewritten; every other failure keeps its server message.
 */
export function resolveChatFailureMessage(result: {
  readonly message: string;
  readonly reason?: string;
}): string {
  return result.reason === "limit-reached"
    ? CHAT_LIMIT_REACHED_MESSAGE
    : result.message;
}

/**
 * Only a terminal server conflict clears the retained suggested-answer request
 * ID. Transient failures, limits, and in-progress responses must keep it so a
 * retry stays idempotent.
 */
export function shouldClearSuggestedRequestId(result: {
  readonly success: boolean;
  readonly reason?: string;
}): boolean {
  return !result.success && result.reason === "request-conflict";
}

export type PendingSuggestedRequestMap = Readonly<
  Record<string, ChatRequestIdState>
>;

/**
 * Resolves the request ID for one suggested-answer card. Pending requests are
 * tracked per normalized suggestion text, so retrying the same suggestion
 * reuses its ID while a different suggestion always gets the new one.
 */
export function resolveSuggestedRequestId(input: {
  pendingByQuestion: PendingSuggestedRequestMap;
  workspaceItemId: string;
  question: string;
  newRequestId: string;
}): ChatRequestIdState {
  const question = normalizeChatQuestion(input.question);
  return resolveChatRequestId({
    previous: input.pendingByQuestion[question] ?? null,
    workspaceItemId: input.workspaceItemId,
    question,
    newRequestId: input.newRequestId,
  });
}

/**
 * Synchronous per-question in-flight guard used before React state has
 * rendered. Returns false when the same suggestion is already running.
 */
export function tryBeginSuggestedRequest(
  inFlightQuestions: Set<string>,
  question: string,
): boolean {
  const key = normalizeChatQuestion(question);
  if (inFlightQuestions.has(key)) {
    return false;
  }
  inFlightQuestions.add(key);
  return true;
}

/** Clears a running suggestion once its request settles. */
export function finishSuggestedRequest(
  inFlightQuestions: Set<string>,
  question: string,
): void {
  inFlightQuestions.delete(normalizeChatQuestion(question));
}

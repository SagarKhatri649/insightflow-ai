// Database-free orchestration for one allowance-controlled chat answer. The
// server action supplies the concrete ledger, provider and transaction calls,
// which keeps the reserve/generate/complete/release order deterministic and
// testable without Clerk, Neon or the AI provider.

import { normalizeChatQuestion } from "./chat-request";

export type ChatAllowanceReserveOutcome =
  | { readonly status: "reserved" }
  | { readonly status: "limit-reached" }
  | { readonly status: "in-progress" }
  | { readonly status: "request-conflict" }
  | { readonly status: "incomplete-turn" }
  | { readonly status: "unavailable" };

export type ChatAllowanceStopOutcome = Exclude<
  ChatAllowanceReserveOutcome,
  { readonly status: "reserved" }
>;

export type ChatAllowanceCompletionOutcome = {
  /** True only when both the answer and the completed allowance committed. */
  readonly counted: boolean;
};

export type ChatAllowanceAnswerOutcome<T> =
  | { readonly status: "answered"; readonly answer: T }
  | ChatAllowanceStopOutcome
  | { readonly status: "generation-failed"; readonly error: unknown }
  | { readonly status: "completion-failed"; readonly error?: unknown };

export type ChatAllowanceAnswerDeps<T> = {
  reserveAllowance: () => Promise<ChatAllowanceReserveOutcome>;
  generateAnswer: () => Promise<T | null>;
  completeAnswer: (answer: T) => Promise<ChatAllowanceCompletionOutcome>;
  /**
   * Releases only this attempt's pending allowance and pending chat turn.
   * Implementations are expected to make cleanup best-effort and never throw.
   */
  releaseAttempt: () => Promise<void>;
};

export type SuggestedAllowanceReplayMetadata = {
  readonly answer: string | null;
  readonly question: string | null;
};

export type SuggestedAllowanceReservationResult =
  | {
      readonly status: "reserved";
      readonly reservation: { readonly id: string };
    }
  | {
      readonly status: "replay";
      readonly reservation: {
        readonly status: string;
        readonly kind: string;
        readonly chatMessageId: string | null;
      };
      readonly suggestedReplay?: SuggestedAllowanceReplayMetadata | null;
    }
  | { readonly status: "request_conflict"; readonly reason?: string }
  | { readonly status: "invalid_reference" }
  | {
      readonly status: "denied";
      readonly reason: "not_found" | "limit_reached";
    };

export type SuggestedAllowanceStopOutcome =
  | { readonly status: "in-progress" }
  | {
      readonly status: "request-conflict";
      readonly reason: "legacy" | "question_mismatch" | "kind_mismatch";
    }
  | { readonly status: "incomplete-turn" }
  | { readonly status: "limit-reached" }
  | { readonly status: "unavailable" };

export type SuggestedAllowanceReserveDecision =
  | { readonly status: "reserved"; readonly reservationId: string }
  | { readonly status: "replayed"; readonly answer: string }
  | SuggestedAllowanceStopOutcome;

/**
 * Maps a suggested-answer ledger reservation to the server action's flow
 * outcome. A pending replay is still in flight. A completed replay returns
 * the stored original answer only when kind, owner/workspace/request-scoped
 * reservation metadata, null chat reference, and normalized question match.
 * Legacy completed rows without stored content return a terminal conflict.
 */
export function classifySuggestedAllowanceReservation(
  result: SuggestedAllowanceReservationResult,
  expectedQuestion: string,
): SuggestedAllowanceReserveDecision {
  if (result.status === "reserved") {
    return { status: "reserved", reservationId: result.reservation.id };
  }
  if (result.status === "replay") {
    const { reservation, suggestedReplay } = result;
    if (reservation.kind !== "suggested") {
      return { status: "request-conflict", reason: "kind_mismatch" };
    }
    if (reservation.status === "pending") {
      return reservation.chatMessageId === null
        ? { status: "in-progress" }
        : { status: "request-conflict", reason: "kind_mismatch" };
    }
    if (reservation.status !== "complete") {
      return { status: "request-conflict", reason: "legacy" };
    }
    if (reservation.chatMessageId !== null) {
      return { status: "request-conflict", reason: "kind_mismatch" };
    }

    const storedAnswer = suggestedReplay?.answer;
    const storedQuestion = suggestedReplay?.question;
    if (
      typeof storedAnswer !== "string" ||
      storedAnswer.trim().length === 0 ||
      typeof storedQuestion !== "string" ||
      storedQuestion.trim().length === 0
    ) {
      return { status: "request-conflict", reason: "legacy" };
    }
    if (storedQuestion !== normalizeChatQuestion(expectedQuestion)) {
      return { status: "request-conflict", reason: "question_mismatch" };
    }
    return { status: "replayed", answer: storedAnswer };
  }
  if (result.status === "request_conflict") {
    return { status: "request-conflict", reason: "kind_mismatch" };
  }
  if (result.status === "invalid_reference") {
    return { status: "unavailable" };
  }
  return {
    status: result.reason === "limit_reached" ? "limit-reached" : "unavailable",
  };
}

/**
 * Runs one fresh chat attempt under a reservation.
 *
 * - A denied or replayed reservation never calls the provider.
 * - Failed, empty, or uncounted generation always releases the attempt.
 * - Success is returned only after the completion callback confirms the answer
 *   and allowance were recorded together.
 */
export async function runChatAllowanceAnswer<T>(
  deps: ChatAllowanceAnswerDeps<T>,
): Promise<ChatAllowanceAnswerOutcome<T>> {
  const reservation = await deps.reserveAllowance();
  if (reservation.status !== "reserved") {
    await deps.releaseAttempt();
    return reservation;
  }

  let answer: T | null;
  try {
    answer = await deps.generateAnswer();
  } catch (error) {
    await deps.releaseAttempt();
    return { status: "generation-failed", error };
  }

  if (answer === null) {
    await deps.releaseAttempt();
    return { status: "generation-failed", error: null };
  }

  try {
    const completion = await deps.completeAnswer(answer);
    if (!completion.counted) {
      await deps.releaseAttempt();
      return { status: "completion-failed" };
    }
    return { status: "answered", answer };
  } catch (error) {
    await deps.releaseAttempt();
    return { status: "completion-failed", error };
  }
}

export type SuggestedAllowanceAnswerOutcome =
  | { readonly status: "replayed"; readonly answer: string }
  | { readonly status: "answered"; readonly answer: string }
  | SuggestedAllowanceStopOutcome
  | { readonly status: "generation-failed"; readonly error: unknown }
  | { readonly status: "completion-failed"; readonly error?: unknown };

export type SuggestedAllowanceAnswerDeps = {
  reserveAllowance: () => Promise<SuggestedAllowanceReservationResult>;
  question: string;
  generateAnswer: () => Promise<string | null>;
  completeAnswer: (answer: string) => Promise<ChatAllowanceCompletionOutcome>;
  /**
   * Releases only a pending reservation owned by this attempt. Implementations
   * are expected to make cleanup best-effort and never throw.
   */
  releaseAttempt: () => Promise<void>;
};

/**
 * Runs one fresh suggested-answer attempt under a reservation.
 *
 * - A completed replay returns its stored answer without generating,
 *   completing, charging, or releasing anything.
 * - Failed, empty, or uncounted generation always releases the attempt.
 * - Success persists the answer atomically with the allowance completion.
 */
export async function runSuggestedAllowanceAnswer(
  deps: SuggestedAllowanceAnswerDeps,
): Promise<SuggestedAllowanceAnswerOutcome> {
  const reservationResult = await deps.reserveAllowance();
  const decision = classifySuggestedAllowanceReservation(
    reservationResult,
    deps.question,
  );

  if (decision.status === "replayed") {
    return decision;
  }
  if (decision.status !== "reserved") {
    // No pending reservation is owned by this attempt on a stop outcome.
    return decision;
  }

  let answer: string | null;
  try {
    answer = await deps.generateAnswer();
  } catch (error) {
    await deps.releaseAttempt();
    return { status: "generation-failed", error };
  }

  if (answer === null) {
    await deps.releaseAttempt();
    return { status: "generation-failed", error: null };
  }

  try {
    const completion = await deps.completeAnswer(answer);
    if (!completion.counted) {
      await deps.releaseAttempt();
      return { status: "completion-failed" };
    }
    return { status: "answered", answer };
  } catch (error) {
    await deps.releaseAttempt();
    return { status: "completion-failed", error };
  }
}

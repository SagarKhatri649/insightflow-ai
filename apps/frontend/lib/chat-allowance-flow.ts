// Database-free orchestration for one allowance-controlled chat answer. The
// server action supplies the concrete ledger, provider and transaction calls,
// which keeps the reserve/generate/complete/release order deterministic and
// testable without Clerk, Neon or the AI provider.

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

export type SuggestedAllowanceReservationResult =
  | {
      readonly status: "reserved";
      readonly reservation: { readonly id: string };
    }
  | {
      readonly status: "replay";
      readonly reservation: { readonly status: string };
    }
  | { readonly status: "request_conflict" }
  | { readonly status: "invalid_reference" }
  | {
      readonly status: "denied";
      readonly reason: "not_found" | "limit_reached";
    };

export type SuggestedAllowanceReserveDecision =
  | { readonly status: "reserved"; readonly reservationId: string }
  | ChatAllowanceStopOutcome;

/**
 * Maps a suggested-answer ledger reservation to the server action's flow
 * outcome. A pending replay is still in flight; a completed replay must never
 * generate another answer or consume another slot, so it is rejected as a
 * request conflict.
 */
export function classifySuggestedAllowanceReservation(
  result: SuggestedAllowanceReservationResult,
): SuggestedAllowanceReserveDecision {
  if (result.status === "reserved") {
    return { status: "reserved", reservationId: result.reservation.id };
  }
  if (result.status === "replay") {
    return {
      status:
        result.reservation.status === "pending"
          ? "in-progress"
          : "request-conflict",
    };
  }
  if (result.status === "request_conflict") {
    return { status: "request-conflict" };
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

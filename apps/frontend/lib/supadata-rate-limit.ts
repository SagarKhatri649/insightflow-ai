// supadata-rate-limit.ts
// Pure, dependency-free request spacing for Supadata calls. Supadata's Free
// plan allows one request per second, so every request start has to be at least
// one second apart. The clock and sleep function are injected so the behaviour
// is deterministic and testable without timers or network access.
//
// A spacer is stateful: it remembers the next free start time. Slot reservation
// happens synchronously before any wait, which is what makes concurrent callers
// safe in a single-threaded runtime: a caller either commits the next slot
// immediately or is handed a later one, never the same instant as another.

export type RequestSpacerOptions = {
  /** Minimum gap between consecutive reserved request starts, in ms. */
  minIntervalMs: number;
  /** Monotonic-enough clock used for scheduling decisions. */
  now: () => number;
  /** Awaited when a reserved slot is still in the future. */
  sleep: (ms: number) => Promise<void>;
};

export type RequestSpacer = {
  /**
   * Reserves the next request-start slot. The slot is committed before this
   * function awaits, so callers that run concurrently always receive distinct
   * start times. Resolves `true` once the slot has been reached and `false`
   * without reserving anything when the next slot cannot start strictly before
   * `deadline` (the caller must not issue the request in that case).
   */
  reserve(deadline: number): Promise<boolean>;
};

/** Creates an independent spacer. Each instance keeps its own slot state. */
export function createRequestSpacer(
  options: RequestSpacerOptions,
): RequestSpacer {
  const minIntervalMs =
    typeof options.minIntervalMs === "number" &&
    Number.isFinite(options.minIntervalMs) &&
    options.minIntervalMs > 0
      ? options.minIntervalMs
      : 0;
  const now = options.now;
  const sleep = options.sleep;

  // Idle until the first reservation, so a fresh process never waits.
  let nextSlotAt = 0;

  return {
    async reserve(deadline: number): Promise<boolean> {
      const currentTime = now();
      const slotStart = Math.max(currentTime, nextSlotAt);

      if (slotStart >= deadline) {
        // Do not consume a slot that can never be used.
        return false;
      }

      // Commit synchronously, before any await, so concurrent callers cannot
      // be handed the same start time.
      nextSlotAt = slotStart + minIntervalMs;

      const waitMs = slotStart - currentTime;

      if (waitMs > 0) {
        await sleep(waitMs);
      }

      return true;
    },
  };
}

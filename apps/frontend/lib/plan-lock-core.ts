// Pure SQL primitive for the per-user plan synchronization point. Plan
// switches and new processing/chat reservations all acquire the same
// transaction-scoped advisory lock so the active plan is read and applied in
// one serialized order. This module stays free of database and server imports
// so its parameter binding can be unit tested deterministically.

export type PlanLockQuery<Result> = (
  strings: TemplateStringsArray,
  ...values: unknown[]
) => Result;

export const USER_PLAN_ADVISORY_LOCK_NAMESPACE = "insightflow:user-plan";

function assertPlanLockUserId(userId: string): void {
  if (typeof userId !== "string" || userId.trim().length === 0) {
    throw new TypeError("A non-empty user ID is required for the plan lock");
  }
}

/**
 * Builds the first statement of a plan-sensitive transaction. Both keys are
 * bound parameters, never interpolated, and the lock auto-releases at
 * transaction end. The two-int form is used so the namespace and user ID are
 * hashed separately by PostgreSQL's built-in `hashtext`.
 */
export function userPlanAdvisoryLockQuery<Result>(
  query: PlanLockQuery<Result>,
  userId: string,
): Result {
  assertPlanLockUserId(userId);
  return query`
    SELECT pg_advisory_xact_lock(
      hashtext(${USER_PLAN_ADVISORY_LOCK_NAMESPACE}),
      hashtext(${userId})
    )
  `;
}

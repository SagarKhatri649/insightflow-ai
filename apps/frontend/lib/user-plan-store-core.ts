// Parameterized persistence primitives for a user's current plan. This module
// is independent of the database connection and entitlement resolution so its
// validation and query shape can be tested deterministically.

import { PLAN_IDS, type PlanId } from "./plans";

/** Minimal synchronous shape of one tagged-template statement. */
export type UserPlanStatement<Result> = (
  strings: TemplateStringsArray,
  ...values: unknown[]
) => Result;

/** Minimal structural contract satisfied by a Neon tagged-template client. */
export type UserPlanQuery = UserPlanStatement<Promise<unknown>>;

export type StoredUserPlan = Readonly<{
  planId: PlanId;
}>;

type UserPlanRow = {
  plan_id: unknown;
};

export function assertUserId(userId: string): void {
  if (typeof userId !== "string" || userId.trim().length === 0) {
    throw new TypeError("A non-empty user ID is required");
  }
}

/** Maps one raw plan row to a validated stored plan, or null when absent. */
export function parseStoredUserPlanRow(
  row: UserPlanRow | null | undefined,
): StoredUserPlan | null {
  if (!row) {
    return null;
  }
  return { planId: assertStoredPlanId(row.plan_id) };
}

export function isStoredPlanId(value: unknown): value is PlanId {
  return (
    typeof value === "string" && (PLAN_IDS as readonly string[]).includes(value)
  );
}

export function assertStoredPlanId(value: unknown): PlanId {
  if (!isStoredPlanId(value)) {
    throw new TypeError("Unsupported user plan ID");
  }
  return value;
}

export type PublicPlanSwitchDecision =
  | { readonly allowed: true; readonly planId: PlanId }
  | {
      readonly allowed: false;
      readonly reason: "invalid_plan";
    };

/**
 * Public self-service plan switching allows signed-in users to move freely
 * between Free and Pro. No payment or billing is collected; only canonical
 * catalog plan IDs are accepted.
 */
export function decidePublicPlanSwitch(
  planId: unknown,
): PublicPlanSwitchDecision {
  if (!isStoredPlanId(planId)) {
    return { allowed: false, reason: "invalid_plan" };
  }
  return { allowed: true, planId };
}

/** Returns null when the user has no stored plan; the caller interprets Free. */
export async function readUserPlanWithDb(
  db: UserPlanQuery,
  userId: string,
): Promise<StoredUserPlan | null> {
  assertUserId(userId);

  const rows = (await db`
    SELECT plan_id
    FROM public.user_plans
    WHERE user_id = ${userId}
    LIMIT 1
  `) as Array<{ plan_id: unknown }>;

  return parseStoredUserPlanRow(rows[0]);
}

/**
 * Builds the validated upsert statement without executing it, so a
 * transaction can submit it after the shared plan advisory lock. Validation
 * happens before the query is built.
 */
export function setUserPlanQuery<Result>(
  query: UserPlanStatement<Result>,
  userId: string,
  planId: PlanId,
): Result {
  assertUserId(userId);
  const trustedPlanId = assertStoredPlanId(planId);

  return query`
    INSERT INTO public.user_plans (
      user_id,
      plan_id,
      created_at,
      updated_at
    )
    VALUES (
      ${userId},
      ${trustedPlanId},
      (now() AT TIME ZONE 'utc'),
      (now() AT TIME ZONE 'utc')
    )
    ON CONFLICT (user_id) DO UPDATE
    SET
      plan_id = EXCLUDED.plan_id,
      updated_at = (now() AT TIME ZONE 'utc')
    RETURNING plan_id
  `;
}

/** Validates and upserts the user's current plan without changing created_at. */
export async function setUserPlanWithDb(
  db: UserPlanQuery,
  userId: string,
  planId: PlanId,
): Promise<StoredUserPlan> {
  const rows = (await setUserPlanQuery(db, userId, planId)) as Array<{
    plan_id: unknown;
  }>;

  const stored = parseStoredUserPlanRow(rows[0]);
  if (!stored) {
    throw new Error("User plan upsert returned no row");
  }
  return stored;
}

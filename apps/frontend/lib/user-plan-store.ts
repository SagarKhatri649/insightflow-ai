// Server-only application boundary for persisted user plans. No caller should
// derive the user ID passed here from client input.

import "server-only";
import getDbConnection from "@/lib/db";
import { userPlanAdvisoryLockQuery } from "@/lib/plan-lock-core";
import type { PlanId } from "@/lib/plans";
import {
  assertStoredPlanId,
  assertUserId,
  parseStoredUserPlanRow,
  readUserPlanWithDb,
  setUserPlanQuery,
  type StoredUserPlan,
} from "@/lib/user-plan-store-core";

export type { StoredUserPlan };

/** Reads a stored plan without choosing an effective plan. Null means no row. */
export async function getStoredUserPlan(
  userId: string,
): Promise<StoredUserPlan | null> {
  const sql = await getDbConnection();
  return readUserPlanWithDb(sql, userId);
}

/**
 * Switches the server-authenticated user's active plan inside the shared
 * per-user advisory lock. New processing/chat reservations acquire the same
 * lock and resolve the active plan after it, so a switch is ordered against
 * every new reservation. Existing processing usage stays on the single shared
 * monthly ledger, where the active plan controls capacity and accumulated usage
 * counts across Free and Pro changes. Existing reservations and chat plan
 * attribution remain untouched.
 */
export async function switchStoredUserPlan(
  userId: string,
  planId: PlanId,
): Promise<StoredUserPlan> {
  assertUserId(userId);
  const trustedPlanId = assertStoredPlanId(planId);
  const sql = await getDbConnection();

  const [, planRows] = await sql.transaction((txn) => [
    userPlanAdvisoryLockQuery(txn, userId),
    setUserPlanQuery(txn, userId, trustedPlanId),
  ]);

  const stored = parseStoredUserPlanRow(
    (planRows as Array<{ plan_id: unknown }>)[0],
  );
  if (!stored) {
    throw new Error("User plan upsert returned no row");
  }
  return stored;
}

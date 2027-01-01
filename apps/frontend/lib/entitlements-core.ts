// Pure asynchronous effective-plan resolution. The stored-plan reader is
// injected so missing rows, valid plans, malformed values and read failures
// can be tested without a database or server-only imports.

import { FREE_PLAN, type PlanDefinition } from "./plans";
import type { StoredUserPlan } from "./user-plan-store-core";
import { selectEffectivePlan } from "./usage-policy";

export type StoredUserPlanReader = (
  userId: string,
) => Promise<StoredUserPlan | null>;

/**
 * Resolves the effective plan for a server-authenticated user. An absent row
 * means Free. Malformed stored values and reader failures propagate rather
 * than silently downgrading the user.
 */
export async function resolveEffectivePlanWithReader(
  reader: StoredUserPlanReader,
  userId: string,
): Promise<PlanDefinition> {
  const storedPlan = await reader(userId);
  if (storedPlan === null) {
    return FREE_PLAN;
  }
  return selectEffectivePlan(storedPlan.planId);
}

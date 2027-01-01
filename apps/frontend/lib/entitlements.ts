// Server-only plan resolution boundary backed by the persisted user-plan
// store. No caller-supplied plan or user ID is trusted; callers must pass a
// server-authenticated user ID.

import "server-only";
import { resolveEffectivePlanWithReader } from "@/lib/entitlements-core";
import { FREE_PLAN, type PlanDefinition } from "@/lib/plans";
import { getStoredUserPlan } from "@/lib/user-plan-store";
import { processingAllowanceMsForPlan } from "@/lib/usage-policy";

export const DEFAULT_USER_PLAN = FREE_PLAN;

/**
 * Resolves the effective plan for a server-authenticated user from the
 * persisted plan store. Missing rows resolve to Free; invalid stored values
 * and database failures propagate instead of silently granting Free.
 */
export async function getEffectivePlanForUser(
  userId: string,
): Promise<PlanDefinition> {
  return resolveEffectivePlanWithReader(getStoredUserPlan, userId);
}

/** Processing allowance in milliseconds for the user's effective plan. */
export async function getEffectiveProcessingAllowanceMs(
  userId: string,
): Promise<number> {
  return processingAllowanceMsForPlan(await getEffectivePlanForUser(userId));
}

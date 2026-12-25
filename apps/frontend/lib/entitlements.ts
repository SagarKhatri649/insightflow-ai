// Server-only plan resolution boundary. Until a trusted entitlement source
// exists, every authenticated user resolves to Free and no caller-supplied
// value can select Pro.

import "server-only";
import { FREE_PLAN, type PlanDefinition } from "@/lib/plans";
import {
  processingAllowanceMsForPlan,
  selectEffectivePlan,
} from "@/lib/usage-policy";

export const DEFAULT_USER_PLAN = FREE_PLAN;

/**
 * Resolves the effective plan for a server-authenticated user. There is no
 * subscription or entitlement table yet, so the trusted plan identifier is
 * always null and the result is always Free. A user ID is required by the
 * signature but is never treated as a plan grant.
 */
export function getEffectivePlanForUser(userId: string): PlanDefinition {
  if (typeof userId !== "string" || userId.length === 0) {
    return FREE_PLAN;
  }

  const trustedPlanId: unknown = null;
  return selectEffectivePlan(trustedPlanId);
}

/** Processing allowance in milliseconds for the user's effective plan. */
export function getEffectiveProcessingAllowanceMs(userId: string): number {
  return processingAllowanceMsForPlan(getEffectivePlanForUser(userId));
}

// Server-only boundary for first-time plan initialization after verified
// account creation. Existing accounts are never changed through this path.

import "server-only";
import { clerkClient } from "@clerk/nextjs/server";

import { getEffectivePlanForUser } from "@/lib/entitlements";
import {
  initializeNewAccountPlanWithDeps,
  PLAN_INITIALIZATION_METADATA_KEY,
  type NewAccountPlanInitializationInput,
  type PlanInitializationResult,
} from "@/lib/plan-initialization-core";
import { switchStoredUserPlan } from "@/lib/user-plan-store";

export async function initializeNewAccountPlan(
  input: NewAccountPlanInitializationInput,
): Promise<PlanInitializationResult> {
  return initializeNewAccountPlanWithDeps(input, {
    markInitialized: async () => {
      const client = await clerkClient();
      await client.users.updateUserMetadata(input.userId, {
        privateMetadata: {
          ...input.privateMetadata,
          [PLAN_INITIALIZATION_METADATA_KEY]: true,
        },
      });
    },
    getEffectivePlanId: async (userId) =>
      (await getEffectivePlanForUser(userId)).id,
    setPlan: async (userId, planId) => {
      await switchStoredUserPlan(userId, planId);
    },
  });
}

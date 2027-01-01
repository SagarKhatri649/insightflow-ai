"use server";

import { currentUser } from "@clerk/nextjs/server";
import type { PlanId } from "@/lib/plans";
import { decidePublicPlanSwitch } from "@/lib/user-plan-store-core";
import { switchStoredUserPlan } from "@/lib/user-plan-store";

export type SwitchCurrentUserPlanResult =
  | { readonly ok: true; readonly planId: PlanId }
  | {
      readonly ok: false;
      readonly reason:
        "invalid_plan" | "unauthenticated" | "plan_update_failed";
    };

/**
 * Switches the signed-in user's plan within the public self-service policy.
 * Identity comes exclusively from the server-side Clerk session. Signed-in
 * users may switch freely between Free and Pro because no payment or billing
 * is collected. Storage failures propagate to a generic failure instead of
 * silently falling back to Free.
 */
export async function switchCurrentUserPlan(
  planId: unknown,
): Promise<SwitchCurrentUserPlanResult> {
  const decision = decidePublicPlanSwitch(planId);
  if (!decision.allowed) {
    return { ok: false, reason: decision.reason };
  }

  try {
    const user = await currentUser();
    if (!user) {
      return { ok: false, reason: "unauthenticated" };
    }

    const stored = await switchStoredUserPlan(user.id, decision.planId);
    return { ok: true, planId: stored.planId };
  } catch {
    return { ok: false, reason: "plan_update_failed" };
  }
}

import { PLAN_IDS, type PlanId } from "./plans";

export type AuthFlow = "sign-in" | "sign-up";

export function parsePlanId(value: unknown): PlanId | null {
  return typeof value === "string" &&
    (PLAN_IDS as readonly string[]).includes(value)
    ? (value as PlanId)
    : null;
}

export function buildAuthPath(flow: AuthFlow, planId?: PlanId | null) {
  const path = flow === "sign-up" ? "/sign-up" : "/sign-in";
  return planId ? `${path}?plan=${planId}` : path;
}

export function buildAuthCompletionUrl(
  flow: AuthFlow,
  handoff: string,
  planId?: PlanId | null,
) {
  const params = new URLSearchParams({ flow, handoff });
  if (planId) params.set("plan", planId);
  return `/auth/complete?${params.toString()}`;
}

export function buildSettingsPlanPath(planId: PlanId, setupFailed = false) {
  const params = new URLSearchParams({ plan: planId });
  if (setupFailed) params.set("planSetup", "failed");
  return `/settings?${params.toString()}`;
}

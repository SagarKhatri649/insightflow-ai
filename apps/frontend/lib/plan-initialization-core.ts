import type { PlanId } from "./plans";

import type { AuthFlow } from "./plan-selection";

export const PLAN_INITIALIZATION_METADATA_KEY = "insightflowPlanInitialized";
export const NEW_ACCOUNT_SESSION_MAX_SKEW_MS = 2 * 60 * 1000;
export const NEW_ACCOUNT_COMPLETION_MAX_AGE_MS = 10 * 60 * 1000;
export const NEW_ACCOUNT_CLOCK_SKEW_MS = 60 * 1000;

export type PlanInitializationStatus = "applied" | "review" | "failed";

export type PlanInitializationResult = {
  readonly status: PlanInitializationStatus;
  readonly planId: PlanId;
};

export type NewAccountPlanInitializationInput = {
  readonly userId: string;
  readonly planId: PlanId;
  readonly flow: AuthFlow;
  readonly userCreatedAt: number;
  readonly sessionCreatedAt: number;
  readonly now: number;
  readonly privateMetadata: Record<string, unknown>;
};

export type NewAccountPlanInitializationDependencies = {
  readonly markInitialized: () => Promise<void>;
  readonly getEffectivePlanId: (userId: string) => Promise<PlanId>;
  readonly setPlan: (userId: string, planId: PlanId) => Promise<void>;
};

export function shouldInitializeNewAccountPlan(input: {
  readonly flow: AuthFlow;
  readonly userCreatedAt: number;
  readonly sessionCreatedAt: number;
  readonly now: number;
  readonly privateMetadata: Record<string, unknown>;
}) {
  if (input.flow !== "sign-up") return false;
  if (input.privateMetadata[PLAN_INITIALIZATION_METADATA_KEY] === true) {
    return false;
  }

  const { userCreatedAt, sessionCreatedAt, now } = input;
  if (
    !Number.isFinite(userCreatedAt) ||
    !Number.isFinite(sessionCreatedAt) ||
    !Number.isFinite(now)
  ) {
    return false;
  }

  if (
    userCreatedAt > now + NEW_ACCOUNT_CLOCK_SKEW_MS ||
    sessionCreatedAt > now + NEW_ACCOUNT_CLOCK_SKEW_MS ||
    sessionCreatedAt < userCreatedAt - NEW_ACCOUNT_CLOCK_SKEW_MS ||
    sessionCreatedAt - userCreatedAt > NEW_ACCOUNT_SESSION_MAX_SKEW_MS ||
    now - sessionCreatedAt > NEW_ACCOUNT_COMPLETION_MAX_AGE_MS
  ) {
    return false;
  }

  return true;
}

export async function initializeNewAccountPlanWithDeps(
  input: NewAccountPlanInitializationInput,
  dependencies: NewAccountPlanInitializationDependencies,
): Promise<PlanInitializationResult> {
  if (!shouldInitializeNewAccountPlan(input)) {
    return { status: "review", planId: input.planId };
  }

  // Persist the one-time marker before changing the plan. This prevents a
  // repeated completion from later overwriting a plan the user changed.
  try {
    await dependencies.markInitialized();
  } catch {
    return { status: "failed", planId: input.planId };
  }

  if (input.planId === "free") {
    return { status: "applied", planId: input.planId };
  }

  try {
    const currentPlanId = await dependencies.getEffectivePlanId(input.userId);
    if (currentPlanId !== input.planId) {
      await dependencies.setPlan(input.userId, input.planId);
    }
    return { status: "applied", planId: input.planId };
  } catch {
    return { status: "failed", planId: input.planId };
  }
}

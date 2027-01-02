"use client";

import { Check, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { switchCurrentUserPlan } from "@/actions/plan-actions";
import { Button } from "@/components/ui/button";
import { notifyPlanChange } from "@/lib/plan-sync";
import { PLAN_CATALOG, PLANS, type PlanId } from "@/lib/plans";
import { USAGE_REFRESH_EVENT } from "@/lib/usage-display";
import { cn } from "@/lib/utils";

type SwitchFeedback = {
  readonly kind: "success" | "error";
  readonly text: string;
  readonly planId?: PlanId;
};

function switchErrorMessage(reason: string): string {
  if (reason === "unauthenticated") {
    return "Your session has expired. Sign in again to switch plans.";
  }
  if (reason === "invalid_plan") {
    return "That plan is not available.";
  }
  return "We couldn't update your plan. Please try again.";
}

export default function PlanSwitcher({
  initialPlanId,
  suggestedPlanId,
  initialPlanSetupFailed = false,
}: Readonly<{
  initialPlanId: PlanId;
  suggestedPlanId?: PlanId;
  initialPlanSetupFailed?: boolean;
}>) {
  const router = useRouter();
  const [currentPlanId, setCurrentPlanId] = useState<PlanId>(initialPlanId);
  const [pendingPlanId, setPendingPlanId] = useState<PlanId | null>(null);
  const [feedback, setFeedback] = useState<SwitchFeedback | null>(null);
  const lastInitialPlanIdRef = useRef(initialPlanId);
  const isPending = pendingPlanId !== null;

  useEffect(() => {
    if (lastInitialPlanIdRef.current === initialPlanId) return;
    lastInitialPlanIdRef.current = initialPlanId;
    setCurrentPlanId(initialPlanId);
    setFeedback((current) =>
      current?.kind === "success" && current.planId === initialPlanId
        ? current
        : null,
    );
  }, [initialPlanId]);

  async function handleSwitch(planId: PlanId) {
    if (planId === currentPlanId || isPending) return;

    setPendingPlanId(planId);
    setFeedback(null);

    try {
      const result = await switchCurrentUserPlan(planId);
      if (!result.ok) {
        setFeedback({ kind: "error", text: switchErrorMessage(result.reason) });
        return;
      }

      setCurrentPlanId(result.planId);
      setFeedback({
        kind: "success",
        planId: result.planId,
        text: `You're now on the ${PLAN_CATALOG[result.planId].name} plan. Your existing usage history is preserved.`,
      });
      window.dispatchEvent(new Event(USAGE_REFRESH_EVENT));
      notifyPlanChange();
      router.refresh();
    } catch {
      setFeedback({
        kind: "error",
        text: "We couldn't update your plan. Please try again.",
      });
    } finally {
      setPendingPlanId(null);
    }
  }

  return (
    <div aria-busy={isPending} className="space-y-gutter-md">
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <p className="text-body-md text-text">
          Current plan:{" "}
          <span className="font-semibold">
            {PLAN_CATALOG[currentPlanId].name}
          </span>
        </p>
        <span className="rounded-chip border border-border bg-surface-2 px-gutter-sm py-gutter-xs text-label-sm text-text-secondary">
          Free to switch - billing not integrated, no payment collected
        </span>
      </div>

      {suggestedPlanId ? (
        <p
          role={
            initialPlanSetupFailed && suggestedPlanId !== currentPlanId
              ? "alert"
              : "status"
          }
          className={cn(
            "rounded-control border p-gutter-sm text-body-sm",
            initialPlanSetupFailed && suggestedPlanId !== currentPlanId
              ? "border-error bg-error-container text-on-error-container"
              : "border-accent-subtle bg-accent-subtle text-on-accent-subtle",
          )}
        >
          {suggestedPlanId === currentPlanId
            ? `You selected ${PLAN_CATALOG[suggestedPlanId].name} on the pricing page. It is already your active plan, so no switch is necessary.`
            : initialPlanSetupFailed
              ? `We couldn't apply the ${PLAN_CATALOG[suggestedPlanId].name} plan automatically. Review the plan below if you want to switch.`
              : `You selected ${PLAN_CATALOG[suggestedPlanId].name} on the pricing page. Review the plan below if you want to switch.`}
        </p>
      ) : null}

      <div className="grid grid-cols-1 gap-gutter-md md:grid-cols-2">
        {PLANS.map((plan) => {
          const isCurrent = plan.id === currentPlanId;
          const isSuggested = plan.id === suggestedPlanId;
          const isThisPending = pendingPlanId === plan.id;

          return (
            <article
              key={plan.id}
              className={cn(
                "flex min-w-0 flex-col justify-between rounded-control border p-gutter-md",
                isCurrent || isSuggested
                  ? "border-accent bg-surface-2"
                  : "border-border bg-surface-1",
              )}
            >
              <div>
                <div className="flex items-start justify-between gap-gutter-sm">
                  <div>
                    <h3 className="font-heading text-title-md text-text">
                      {plan.name}
                    </h3>
                    <p className="mt-gutter-xs text-body-sm text-text-secondary">
                      {plan.description}
                    </p>
                  </div>
                  {isCurrent ? (
                    <span className="inline-flex shrink-0 items-center gap-gutter-xs rounded-chip border border-accent-subtle bg-accent-subtle px-gutter-sm py-gutter-2xs text-label-sm text-on-accent-subtle">
                      <Check aria-hidden="true" className="h-3.5 w-3.5" />
                      Current
                    </span>
                  ) : isSuggested ? (
                    <span className="inline-flex shrink-0 items-center rounded-chip border border-accent bg-accent-subtle px-gutter-sm py-gutter-2xs text-label-sm text-on-accent-subtle">
                      Selected
                    </span>
                  ) : null}
                </div>

                <ul className="mt-gutter-md space-y-gutter-xs text-body-sm text-text-secondary">
                  <li>
                    {plan.limits.processingMinutesPerMonth} processing minutes
                    per month
                  </li>
                  <li>
                    Up to {plan.limits.maxLocalVideoMinutes} minutes per local
                    video
                  </li>
                  <li>
                    Up to {plan.limits.maxYouTubeVideoMinutes} minutes per
                    YouTube video
                  </li>
                  <li>
                    {plan.limits.chatMessagesPerVideo} chat messages per video
                  </li>
                </ul>
              </div>

              <div className="mt-gutter-lg">
                {isCurrent ? (
                  <Button
                    type="button"
                    variant="secondary"
                    disabled
                    className="min-h-touch-target w-full"
                  >
                    Current plan
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant={plan.highlighted ? "default" : "secondary"}
                    disabled={isPending}
                    onClick={() => void handleSwitch(plan.id)}
                    className="min-h-touch-target w-full"
                    aria-label={`Switch to ${plan.name}`}
                  >
                    {isThisPending ? (
                      <>
                        <Loader2
                          aria-hidden="true"
                          className="h-4 w-4 motion-reduce:animate-none motion-safe:animate-spin"
                        />
                        Switching...
                      </>
                    ) : (
                      `Switch to ${plan.name}`
                    )}
                  </Button>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {feedback ? (
        <p
          role={feedback.kind === "error" ? "alert" : "status"}
          className={cn(
            "text-body-sm",
            feedback.kind === "error" ? "text-error" : "text-success",
          )}
        >
          {feedback.text}
        </p>
      ) : null}
    </div>
  );
}

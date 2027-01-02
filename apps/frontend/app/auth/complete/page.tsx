import { auth, clerkClient, currentUser } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";

import AuthCompletion from "@/components/auth/auth-completion";
import type { AuthFlow } from "@/components/auth/auth-handoff";
import { initializeNewAccountPlan } from "@/lib/plan-initialization";
import { parsePlanId } from "@/lib/plan-selection";

type CompletionPageProps = {
  searchParams: Promise<{
    flow?: string | string[];
    handoff?: string | string[];
    plan?: string | string[];
  }>;
};

export default async function Page({ searchParams }: CompletionPageProps) {
  const { userId, sessionId, isAuthenticated } = await auth();

  if (!isAuthenticated || !userId || !sessionId) {
    redirect("/sign-in");
  }

  let sessionStatus: string | null = null;
  let sessionUserId: string | null = null;
  let sessionCreatedAt: number | null = null;

  try {
    const client = await clerkClient();
    const session = await client.sessions.getSession(sessionId);
    sessionStatus = session.status;
    sessionUserId = session.userId;
    sessionCreatedAt = session.createdAt;
  } catch {
    sessionStatus = null;
  }

  const isExpectedSession = sessionUserId === userId;

  if (sessionStatus === "pending" && isExpectedSession) {
    redirect("/sign-in");
  }

  if (sessionStatus !== "active" || !isExpectedSession) {
    // The browser can still appear signed in when backend validation fails.
    // Avoid bouncing back to Clerk's auto-redirecting sign-in page.
    redirect("/");
  }

  const params = await searchParams;
  const flow: AuthFlow = params.flow === "sign-up" ? "sign-up" : "sign-in";
  const handoff =
    typeof params.handoff === "string" && params.handoff.length <= 128
      ? params.handoff
      : "";
  const planId = parsePlanId(params.plan);

  let planReview: {
    readonly planId: NonNullable<typeof planId>;
    readonly setupFailed: boolean;
  } | null = planId ? { planId, setupFailed: true } : null;

  if (planId) {
    try {
      const user = await currentUser();
      if (user && user.id === userId) {
        const result = await initializeNewAccountPlan({
          userId,
          planId,
          flow,
          userCreatedAt: user.createdAt,
          sessionCreatedAt: sessionCreatedAt ?? Number.NaN,
          now: Date.now(),
          privateMetadata: user.privateMetadata ?? {},
        });
        planReview =
          result.status === "applied"
            ? null
            : { planId, setupFailed: result.status === "failed" };
      }
    } catch {
      planReview = { planId, setupFailed: true };
    }
  }

  return (
    <AuthCompletion flow={flow} handoff={handoff} planReview={planReview} />
  );
}

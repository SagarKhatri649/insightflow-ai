import { auth, clerkClient } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";

import AuthCompletion from "@/components/auth/auth-completion";
import type { AuthFlow } from "@/components/auth/auth-handoff";

type CompletionPageProps = {
  searchParams: Promise<{
    flow?: string | string[];
    handoff?: string | string[];
  }>;
};

export default async function Page({ searchParams }: CompletionPageProps) {
  const { userId, sessionId, isAuthenticated } = await auth();

  if (!isAuthenticated || !userId || !sessionId) {
    redirect("/sign-in");
  }

  let sessionStatus: string | null = null;
  let sessionUserId: string | null = null;

  try {
    const client = await clerkClient();
    const session = await client.sessions.getSession(sessionId);
    sessionStatus = session.status;
    sessionUserId = session.userId;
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

  return <AuthCompletion flow={flow} handoff={handoff} />;
}

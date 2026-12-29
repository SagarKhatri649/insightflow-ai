"use client";

import { useClerk, useSession } from "@clerk/nextjs";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { resolveSafeAuthDestination } from "@/lib/auth-redirect";

import AuthLoadingOverlay from "./auth-loading-overlay";
import { type AuthFlow, consumeAuthHandoff, getAuthPath } from "./auth-handoff";

const OVERLAY_DURATION_MS = 2_000;

type CompletionPhase = "checking" | "overlay";

export default function AuthCompletion({
  flow,
  handoff,
}: Readonly<{ flow: AuthFlow; handoff: string }>) {
  const clerk = useClerk();
  const { isLoaded, isSignedIn, session } = useSession();
  const sessionStatus = session?.status;
  const hasPendingTask = Boolean(session?.currentTask);

  const [phase, setPhase] = useState<CompletionPhase>("checking");
  const [destination, setDestination] = useState<string | null>(null);

  const hasValidHandoff = useRef(false);
  const hasReadHandoff = useRef(false);
  const hasStartedTransition = useRef(false);

  useLayoutEffect(() => {
    if (hasReadHandoff.current) return;
    hasReadHandoff.current = true;
    hasValidHandoff.current = consumeAuthHandoff(flow, handoff);
  }, [flow, handoff]);

  useLayoutEffect(() => {
    if (!isLoaded || !hasReadHandoff.current || hasStartedTransition.current) {
      return;
    }
    hasStartedTransition.current = true;

    if (!isSignedIn || sessionStatus !== "active" || hasPendingTask) {
      setPhase("checking");
      window.location.replace(getAuthPath(flow));
      return;
    }

    let candidate = "";
    try {
      candidate =
        flow === "sign-up"
          ? clerk.buildAfterSignUpUrl()
          : clerk.buildAfterSignInUrl();
    } catch {
      window.location.replace("/");
      return;
    }

    const safeDestination = resolveSafeAuthDestination(
      candidate,
      window.location.origin,
    );

    if (!safeDestination) {
      window.location.replace("/");
      return;
    }

    if (!hasValidHandoff.current) {
      window.location.replace(safeDestination);
      return;
    }

    setDestination(safeDestination);
    setPhase("overlay");
  }, [clerk, flow, hasPendingTask, isLoaded, isSignedIn, sessionStatus]);

  useLayoutEffect(() => {
    if (phase !== "overlay") return;

    if (
      isLoaded &&
      (!isSignedIn || sessionStatus !== "active" || hasPendingTask)
    ) {
      setPhase("checking");
      setDestination(null);
      window.location.replace(getAuthPath(flow));
    }
  }, [flow, hasPendingTask, isLoaded, isSignedIn, phase, sessionStatus]);

  useEffect(() => {
    if (phase !== "overlay" || !destination) return;

    const timer = window.setTimeout(() => {
      window.location.replace(destination);
    }, OVERLAY_DURATION_MS);

    return () => window.clearTimeout(timer);
  }, [destination, phase]);

  if (phase === "overlay") {
    return <AuthLoadingOverlay />;
  }

  return <div aria-hidden="true" className="fixed inset-0 bg-canvas" />;
}

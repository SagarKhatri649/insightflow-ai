"use client";

import { useAuth } from "@clerk/nextjs";
import { useEffect, useRef } from "react";

import {
  type AuthFlow,
  clearAuthHandoff,
  storeAuthHandoff,
} from "./auth-handoff";

/**
 * Arms a one-time visual handoff only when the auth page starts signed out.
 * The marker is not authentication state; the completion route independently
 * validates the resulting Clerk session on the server.
 */
export default function AuthHandoffMarker({
  flow,
  handoff,
}: Readonly<{ flow: AuthFlow; handoff: string }>) {
  const { isLoaded, isSignedIn } = useAuth();
  const hasCheckedInitialAuth = useRef(false);

  useEffect(() => {
    if (!isLoaded || hasCheckedInitialAuth.current) return;
    hasCheckedInitialAuth.current = true;

    if (isSignedIn) {
      clearAuthHandoff();
      return;
    }

    storeAuthHandoff(flow, handoff);
  }, [flow, handoff, isLoaded, isSignedIn]);

  return null;
}

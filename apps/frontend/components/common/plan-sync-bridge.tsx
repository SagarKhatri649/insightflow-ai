"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { subscribeToPlanChanges } from "@/lib/plan-sync";
import { USAGE_REFRESH_EVENT } from "@/lib/usage-display";

const PLAN_SYNC_REFRESH_DELAY_MS = 50;

/**
 * Subscribes once per authenticated tab to plan-change signals from other
 * tabs. A signal only triggers authoritative server refreshes; it never
 * selects a plan, grants entitlement, or broadcasts back to other tabs.
 */
export default function PlanSyncBridge() {
  const router = useRouter();

  useEffect(() => {
    let active = true;
    let refreshTimer: number | null = null;

    const unsubscribe = subscribeToPlanChanges(() => {
      if (!active || refreshTimer !== null) return;
      refreshTimer = window.setTimeout(() => {
        refreshTimer = null;
        if (!active) return;
        router.refresh();
        window.dispatchEvent(new Event(USAGE_REFRESH_EVENT));
      }, PLAN_SYNC_REFRESH_DELAY_MS);
    });

    return () => {
      active = false;
      if (refreshTimer !== null) {
        window.clearTimeout(refreshTimer);
      }
      unsubscribe();
    };
  }, [router]);

  return null;
}

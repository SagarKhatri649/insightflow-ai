"use server";

import { currentUser } from "@clerk/nextjs/server";
import { getCurrentUsage } from "@/lib/usage";
import {
  toUsageDisplaySnapshot,
  type UsageDisplaySnapshot,
} from "@/lib/usage-display";

type RefreshCurrentUsageResult =
  | { readonly ok: true; readonly usage: UsageDisplaySnapshot }
  | { readonly ok: false };

/**
 * Refreshes only the signed-in user's usage. There are deliberately no client
 * parameters, so identity and plan values cannot be selected by the caller.
 */
export async function refreshCurrentUsage(): Promise<RefreshCurrentUsageResult> {
  try {
    const user = await currentUser();
    if (!user) return { ok: false };

    const balance = await getCurrentUsage(user.id);
    return { ok: true, usage: toUsageDisplaySnapshot(balance) };
  } catch {
    return { ok: false };
  }
}

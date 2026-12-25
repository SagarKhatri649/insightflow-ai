import SidebarUsageCard from "@/components/common/sidebar-usage-card";
import {
  toUsageDisplaySnapshot,
  type UsageDisplaySnapshot,
} from "@/lib/usage-display";
import { getCurrentUsage } from "@/lib/usage";

/**
 * Loads usage only for the server-authenticated user ID supplied by the layout.
 * Failures become a generic unavailable card rather than breaking the shell.
 */
export default async function SidebarUsageLoader({
  userId,
}: Readonly<{ userId: string }>) {
  let initialUsage: UsageDisplaySnapshot | null = null;

  try {
    const balance = await getCurrentUsage(userId);
    initialUsage = toUsageDisplaySnapshot(balance);
  } catch {
    initialUsage = null;
  }

  return <SidebarUsageCard initialUsage={initialUsage} />;
}

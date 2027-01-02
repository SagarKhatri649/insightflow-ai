import { currentUser } from "@clerk/nextjs/server";
import { Suspense } from "react";
import AppShell from "@/components/common/app-shell";
import PlanSyncBridge from "@/components/common/plan-sync-bridge";
import { SidebarUsageCardSkeleton } from "@/components/common/sidebar-usage-card";
import SidebarUsageLoader from "@/components/common/sidebar-usage-loader";

export default async function AuthenticatedLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const user = await currentUser();

  return (
    <>
      {user ? <PlanSyncBridge /> : null}
      <AppShell
        sidebarFooter={
          user ? (
            <Suspense fallback={<SidebarUsageCardSkeleton />}>
              <SidebarUsageLoader userId={user.id} />
            </Suspense>
          ) : undefined
        }
      >
        {children}
      </AppShell>
    </>
  );
}

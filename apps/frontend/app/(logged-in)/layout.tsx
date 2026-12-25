import { currentUser } from "@clerk/nextjs/server";
import { Suspense } from "react";
import AppShell from "@/components/common/app-shell";
import { SidebarUsageCardSkeleton } from "@/components/common/sidebar-usage-card";
import SidebarUsageLoader from "@/components/common/sidebar-usage-loader";

export default async function AuthenticatedLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const user = await currentUser();

  return (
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
  );
}

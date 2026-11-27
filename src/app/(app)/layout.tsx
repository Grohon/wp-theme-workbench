import { Suspense } from "react";
import { connection } from "next/server";
import { requireUser } from "@/lib/auth";
import { getNavigationData, type NavigationData } from "@/lib/data/navigation";
import { AppShell } from "@/components/app/app-shell";
import { AppShellSkeleton } from "@/components/app/app-shell-skeleton";

export const instant = false;

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<AppShellSkeleton />}>
      <AuthenticatedShell>{children}</AuthenticatedShell>
    </Suspense>
  );
}

async function AuthenticatedShell({ children }: { children: React.ReactNode }) {
  await connection();
  const user = await requireUser();
  const navigation: NavigationData = await getNavigationData(user);
  return (
    <AppShell user={user} navigation={navigation}>
      {children}
    </AppShell>
  );
}

import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { getNavigationData, type NavigationData } from "@/lib/data/navigation";
import { AppShell } from "@/components/app/app-shell";
import { AppShellSkeleton } from "@/components/app/app-shell-skeleton";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<AppShellSkeleton />}>
      <AuthenticatedShell>{children}</AuthenticatedShell>
    </Suspense>
  );
}

async function AuthenticatedShell({ children }: { children: React.ReactNode }) {
  // Signed-out visitors are already redirected in middleware (`src/proxy.ts`),
  // so this normally resolves without throwing. Keeping the check here covers a
  // session that expires mid-request. Note that a redirect thrown from this
  // layout aborts the render above the page segment, which is why Cache
  // Components instant validation fails if signed-out prefetches get this far.
  const user = await requireUser();
  const navigation: NavigationData = await getNavigationData(user);
  return (
    <AppShell user={user} navigation={navigation}>
      {children}
    </AppShell>
  );
}

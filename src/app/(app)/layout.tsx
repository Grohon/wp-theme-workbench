import { Suspense } from "react";
import { connection } from "next/server";
import { requireUser } from "@/lib/auth";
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
  return <AppShell user={user}>{children}</AppShell>;
}

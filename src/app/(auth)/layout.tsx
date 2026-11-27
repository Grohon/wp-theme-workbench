import Link from "next/link";
import { Braces } from "lucide-react";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-full flex-col items-center justify-center gap-8 px-6 py-12">
      <Link href="/" className="flex items-center gap-3">
        <span className="flex size-9 items-center justify-center rounded-md bg-primary text-primary-foreground">
          <Braces className="size-5" />
        </span>
        <span className="text-base font-semibold tracking-tight">Theme Workbench</span>
      </Link>
      <div className="w-full max-w-sm">{children}</div>
      <p className="max-w-sm text-center text-xs text-muted-foreground">
        Your projects stay private. Shared folders are the only way other users gain access.
      </p>
    </main>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { LibraryBrowser } from "@/components/library/library-browser";

export const metadata: Metadata = { title: "Color Library" };

export default function LibraryPage() {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1>Color Library</h1>
          <p className="text-muted-foreground">
            Canonical colors shared across every project in the workbench.
          </p>
        </div>
        <Link href="/library/identify" className={buttonVariants({ variant: "outline" })}>
          Name a color
        </Link>
      </header>
      <LibraryBrowser />
    </div>
  );
}

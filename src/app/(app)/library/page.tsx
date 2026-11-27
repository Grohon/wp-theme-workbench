import type { Metadata } from "next";
import { LibraryBrowser } from "@/components/library/library-browser";

export const metadata: Metadata = { title: "Color Library" };

export default function LibraryPage() {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <header>
        <h1>Color Library</h1>
        <p className="text-muted-foreground">
          Canonical colors shared across every project in the workbench.
        </p>
      </header>
      <LibraryBrowser />
    </div>
  );
}

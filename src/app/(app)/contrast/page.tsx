import type { Metadata } from "next";
import { ContrastChecker } from "@/components/color/contrast-checker";

export const metadata: Metadata = { title: "Contrast checker" };

export default function ContrastPage() {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <header>
        <h1>Contrast checker</h1>
        <p className="text-muted-foreground">
          Check foreground and background pairs against WCAG thresholds.
        </p>
      </header>
      <ContrastChecker />
    </div>
  );
}

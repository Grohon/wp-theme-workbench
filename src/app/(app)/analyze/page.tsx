import type { Metadata } from "next";
import { AnalyzeForm } from "@/components/analyze/analyze-form";

export const metadata: Metadata = { title: "Analyze theme.json" };

export default function AnalyzePage() {
  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <header>
        <h1>Analyze theme.json</h1>
        <p className="text-muted-foreground">
          Inspect a document without creating a project. Copy or download the result when done.
        </p>
      </header>
      <AnalyzeForm />
    </div>
  );
}

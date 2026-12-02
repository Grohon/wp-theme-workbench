import { Suspense } from "react";
import type { Metadata } from "next";
import { getProjectsData } from "@/lib/data/projects";
import { ValidationPanel } from "@/components/validation/validation-panel";
import { CardSkeleton } from "@/components/app/card-skeleton";

export const metadata: Metadata = { title: "Validation" };

async function ValidationContent() {
  const data = await getProjectsData();
  return (
    <ValidationPanel
      projects={data.projects.map((project) => ({ id: project.id, name: project.name }))}
    />
  );
}

export default function ValidationPage() {
  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <header>
        <h1>Validation</h1>
        <p className="text-muted-foreground">
          Diagnose theme.json structure without modifying the document.
        </p>
      </header>
      <Suspense fallback={<CardSkeleton />}>
        <ValidationContent />
      </Suspense>
    </div>
  );
}

import { Suspense } from "react";
import type { Metadata } from "next";
import { getProjectsData } from "@/lib/data/projects";
import { TypographySpecimen } from "@/components/typography/typography-specimen";
import { CardSkeleton } from "@/components/app/card-skeleton";

export const metadata: Metadata = { title: "Typography" };

async function TypographyContent() {
  const data = await getProjectsData();
  return (
    <TypographySpecimen
      projects={data.projects.map((project) => ({ id: project.id, name: project.name }))}
    />
  );
}

export default function TypographyPage() {
  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <header>
        <h1>Typography preview</h1>
        <p className="text-muted-foreground">
          Inspect font families, sizes, and weights defined in a theme.
        </p>
      </header>
      <Suspense fallback={<CardSkeleton />}>
        <TypographyContent />
      </Suspense>
    </div>
  );
}

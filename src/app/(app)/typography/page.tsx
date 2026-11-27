import type { Metadata } from "next";
import { getProjectsData } from "@/lib/data/projects";
import { TypographySpecimen } from "@/components/typography/typography-specimen";

export const metadata: Metadata = { title: "Typography" };
export const instant = false;

export default async function TypographyPage() {
  const data = await getProjectsData();

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <header>
        <h1>Typography preview</h1>
        <p className="text-muted-foreground">
          Inspect font families, sizes, and weights defined in a theme.
        </p>
      </header>
      <TypographySpecimen projects={data.projects.map((project) => ({ id: project.id, name: project.name }))} />
    </div>
  );
}

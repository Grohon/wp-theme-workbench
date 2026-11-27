import type { Metadata } from "next";
import { getProjectsData } from "@/lib/data/projects";
import { CompareForm } from "@/components/compare/compare-form";

export const metadata: Metadata = { title: "Compare themes" };
export const instant = false;

export default async function ComparePage() {
  const data = await getProjectsData();

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <header>
        <h1>Compare themes</h1>
        <p className="text-muted-foreground">
          See what changes between two theme.json documents before applying anything.
        </p>
      </header>
      <CompareForm projects={data.projects.map((project) => ({ id: project.id, name: project.name }))} />
    </div>
  );
}

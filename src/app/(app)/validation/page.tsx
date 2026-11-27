import type { Metadata } from "next";
import { getProjectsData } from "@/lib/data/projects";
import { ValidationPanel } from "@/components/validation/validation-panel";

export const metadata: Metadata = { title: "Validation" };
export const instant = false;

export default async function ValidationPage() {
  const data = await getProjectsData();

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <header>
        <h1>Validation</h1>
        <p className="text-muted-foreground">
          Diagnose theme.json structure without modifying the document.
        </p>
      </header>
      <ValidationPanel projects={data.projects.map((project) => ({ id: project.id, name: project.name }))} />
    </div>
  );
}

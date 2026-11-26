import type { Metadata } from "next";
import { getFoldersData } from "@/lib/data/folders";
import { getProjectsData } from "@/lib/data/projects";
import { ImportForm } from "@/components/import/import-form";

export const metadata: Metadata = { title: "Import theme.json" };
export const instant = false;

export default async function ImportPage() {
  const [folderData, projectData] = await Promise.all([getFoldersData(), getProjectsData()]);

  return (
    <ImportForm
      folders={folderData.folders.map((folder) => ({ id: folder.id, name: folder.name }))}
      projects={projectData.projects.map((project) => ({ id: project.id, name: project.name }))}
    />
  );
}

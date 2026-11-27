import type { Metadata } from "next";
import { getFoldersData } from "@/lib/data/folders";
import { flattenFolderTree } from "@/lib/data/navigation";
import { getProjectsData } from "@/lib/data/projects";
import { ImportForm } from "@/components/import/import-form";

export const metadata: Metadata = { title: "Import theme.json" };
export const instant = false;

export default async function ImportPage() {
  const [folderData, projectData] = await Promise.all([getFoldersData(), getProjectsData()]);

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      <header>
        <h1>Import theme.json</h1>
        <p className="text-muted-foreground">
          Create a project, or preview a replace or merge before committing.
        </p>
      </header>
      <ImportForm
        folders={[
          ...flattenFolderTree(folderData.workspaceFolders),
          ...flattenFolderTree(folderData.sharedFolders),
        ].map((folder) => ({ id: folder.id, name: folder.label }))}
        projects={projectData.projects.map((project) => ({ id: project.id, name: project.name }))}
      />
    </div>
  );
}

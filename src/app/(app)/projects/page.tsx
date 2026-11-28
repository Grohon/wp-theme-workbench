import { SubmitButton } from "@/components/ui/submit-button";
import type { Metadata } from "next";
import { NativeSelect } from "@/components/ui/select-native";
import Link from "next/link";
import { createProject } from "@/lib/actions/projects";
import { getProjectsData } from "@/lib/data/projects";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardAction,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ProjectCardMenu } from "@/components/project/project-card-menu";

export const metadata: Metadata = { title: "My Projects" };
export const instant = false;

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export default async function ProjectsPage() {
  const data = await getProjectsData();

  return (
    <div className="mx-auto w-full max-w-6xl space-y-8">
      <header>
        <h1>Projects</h1>
        <p className="text-muted-foreground">Private projects and projects in folders you can edit.</p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>New project</CardTitle>
          <CardDescription>
            Start from scratch, then duplicate or move the project from its card menu. Import a
            theme.json file from the Import page.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form action={createProject} className="grid gap-3 sm:grid-cols-[1fr_auto_auto]">
            <div className="space-y-2">
              <Label htmlFor="new-project-name">Project name</Label>
              <Input id="new-project-name" name="name" placeholder="My theme" required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="new-project-folder">Destination</Label>
              <NativeSelect
                id="new-project-folder"
                name="folderId"
                defaultValue=""
              >
                <option value="">Workspace root</option>
                {data.folders.map((folder) => (
                  <option key={folder.id} value={folder.id}>
                    {folder.label}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="flex items-end">
              <SubmitButton type="submit">Create</SubmitButton>
            </div>
          </form>
        </CardContent>
      </Card>

      <section className="space-y-3">
        <h2 className="text-lg font-medium">All projects</h2>
        {data.projects.length === 0 ? (
          <p className="text-sm text-muted-foreground">No projects yet.</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.projects.map((project) => (
              <Card key={project.id} className="group/project">
                <CardHeader>
                  <CardTitle className="text-base">
                    <Link href={`/projects/${project.id}`} className="hover:underline">
                      {project.name}
                    </Link>
                  </CardTitle>
                  <CardDescription>
                    {project.folderName ?? "Workspace root"} | {project.colorCount} colors |{" "}
                    {project.fontFamilyCount} fonts
                  </CardDescription>
                  <CardAction>
                    <ProjectCardMenu
                      project={project}
                      folders={data.folders.map((folder) => ({ id: folder.id, name: folder.label }))}
                    />
                  </CardAction>
                </CardHeader>
                <CardContent>
                  <p className="text-xs text-muted-foreground" data-tabular>
                    Updated {formatDate(project.updatedAt)}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

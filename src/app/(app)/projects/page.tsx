import type { Metadata } from "next";
import Link from "next/link";
import {
  createProject,
  deleteProject,
  duplicateProject,
  moveProject,
  renameProject,
} from "@/lib/actions/projects";
import { getProjectsData } from "@/lib/data/projects";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = { title: "My Projects" };
export const instant = false;

export default async function ProjectsPage() {
  const data = await getProjectsData();

  return (
    <div className="mx-auto w-full max-w-6xl space-y-8">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">Projects</h1>
        <p className="text-muted-foreground">Private projects and projects in folders you can edit.</p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>New project</CardTitle>
          <CardDescription>Start from scratch. Imports and duplication are added in later steps.</CardDescription>
        </CardHeader>
        <CardContent>
          <form action={createProject} className="grid gap-3 sm:grid-cols-[1fr_auto_auto]">
            <div className="space-y-2">
              <Label htmlFor="new-project-name">Project name</Label>
              <Input id="new-project-name" name="name" placeholder="My theme" required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="new-project-folder">Destination</Label>
              <select
                id="new-project-folder"
                name="folderId"
                defaultValue=""
                className="h-8 rounded-md border bg-background px-2 text-sm"
              >
                <option value="">My Projects</option>
                {data.folders.map((folder) => (
                  <option key={folder.id} value={folder.id}>
                    {folder.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-end">
              <Button type="submit">Create</Button>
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
              <Card key={project.id}>
                <CardHeader>
                  <CardTitle className="text-base">
                    <Link href={`/projects/${project.id}`} className="hover:underline">
                      {project.name}
                    </Link>
                  </CardTitle>
                  <CardDescription>
                    {project.folderName ?? "My Projects"} · {project.colorCount} colors
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <form action={renameProject} className="space-y-2">
                    <input type="hidden" name="projectId" value={project.id} />
                    <Label htmlFor={`rename-${project.id}`}>Rename</Label>
                    <div className="flex gap-2">
                      <Input id={`rename-${project.id}`} name="name" defaultValue={project.name} required />
                      <Button type="submit" size="sm" variant="outline">Save</Button>
                    </div>
                  </form>
                  <form action={moveProject} className="space-y-2">
                    <input type="hidden" name="projectId" value={project.id} />
                    <Label htmlFor={`move-${project.id}`}>Move to</Label>
                    <div className="flex gap-2">
                      <select
                        id={`move-${project.id}`}
                        name="folderId"
                        defaultValue={project.folderId ?? ""}
                        className="h-8 flex-1 rounded-md border bg-background px-2 text-sm"
                      >
                        <option value="">My Projects</option>
                        {data.folders.map((folder) => (
                          <option key={folder.id} value={folder.id}>
                            {folder.name}
                          </option>
                        ))}
                      </select>
                      <Button type="submit" size="sm" variant="outline">Move</Button>
                    </div>
                  </form>
                  <div className="flex flex-wrap gap-2">
                    <form action={duplicateProject}>
                      <input type="hidden" name="projectId" value={project.id} />
                      <Button type="submit" size="sm" variant="secondary">Duplicate</Button>
                    </form>
                    <form action={deleteProject}>
                      <input type="hidden" name="projectId" value={project.id} />
                      <Button type="submit" size="sm" variant="destructive">Delete</Button>
                    </form>
                    <Badge variant="outline">{project.fontFamilyCount} fonts</Badge>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

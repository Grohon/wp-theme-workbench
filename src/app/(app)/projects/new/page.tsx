import type { Metadata } from "next";
import Link from "next/link";
import { createProject } from "@/lib/actions/projects";
import { getProjectsData } from "@/lib/data/projects";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select-native";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "New project" };
export const instant = false;

export default async function NewProjectPage() {
  const data = await getProjectsData();

  return (
    <div className="mx-auto w-full max-w-2xl space-y-6">
      <header>
        <h1>New project</h1>
        <p className="text-muted-foreground">
          Create a project from scratch, or import an existing theme.json.
        </p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Create from scratch</CardTitle>
          <CardDescription>Choose a name and a destination you can edit.</CardDescription>
        </CardHeader>
        <CardContent>
          <form action={createProject} className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
            <div className="space-y-2">
              <Label htmlFor="new-project-name">Project name</Label>
              <Input id="new-project-name" name="name" placeholder="My theme" required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="new-project-folder">Destination</Label>
              <NativeSelect id="new-project-folder" name="folderId" defaultValue="">
                <option value="">Workspace root</option>
                {data.folders
                  .filter((folder) => folder.canEdit)
                  .map((folder) => (
                    <option key={folder.id} value={folder.id}>
                      {folder.label}
                    </option>
                  ))}
              </NativeSelect>
            </div>
            <div className="sm:col-span-2">
              <Button type="submit">Create project</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Import a theme</CardTitle>
          <CardDescription>Use a file, URL, or pasted JSON with a preview before committing.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Link href="/import" className="inline-flex h-8 items-center rounded-lg border border-input px-2.5 text-sm font-medium hover:bg-muted">
            Import theme.json
          </Link>
          <Link href="/analyze" className="inline-flex h-8 items-center rounded-lg border border-input px-2.5 text-sm font-medium hover:bg-muted">
            Analyze without creating
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}

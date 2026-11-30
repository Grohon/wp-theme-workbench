import type { Metadata } from "next";
import { createFolder } from "@/lib/actions/folders";
import { getFoldersData } from "@/lib/data/folders";
import { flattenFolderTree } from "@/lib/data/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select-native";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Create folder" };
export const instant = false;

export default async function NewFolderPage() {
  const data = await getFoldersData();
  const parents = [
    ...flattenFolderTree(data.workspaceFolders),
    ...flattenFolderTree(data.sharedFolders),
  ];

  return (
    <div className="mx-auto w-full max-w-2xl space-y-6">
      <header>
        <h1>Create folder</h1>
        <p className="text-muted-foreground">
          Folders can contain nested folders and projects. Permissions are inherited.
        </p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Folder details</CardTitle>
          <CardDescription>Choose a name and an optional parent folder.</CardDescription>
        </CardHeader>
        <CardContent>
          <form action={createFolder} className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
            <div className="space-y-2">
              <Label htmlFor="folder-name">Folder name</Label>
              <Input id="folder-name" name="name" placeholder="Client themes" required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="parent-folder">Parent folder</Label>
              <NativeSelect id="parent-folder" name="parentId" defaultValue="">
                <option value="">Workspace root</option>
                {parents.map((folder) => (
                  <option key={folder.id} value={folder.id}>
                    {folder.label}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="sm:col-span-2">
              <Button type="submit">Create folder</Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

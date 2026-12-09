import { Suspense } from "react";
import { SubmitButton } from "@/components/ui/submit-button";
import { FolderMoveForm } from "@/components/app/folder-move-form";
import { CardSkeleton } from "@/components/app/card-skeleton";
import type { Metadata } from "next";
import Link from "next/link";
import { createProject } from "@/lib/actions/projects";
import {
  createFolder,
  deleteFolder,
  inviteFolderMember,
  renameFolder,
} from "@/lib/actions/folders";
import { getFolderDetail } from "@/lib/data/folder-detail";
import { flattenFolderTree, getNavigationData } from "@/lib/data/navigation";
import { requireUser } from "@/lib/auth";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/select-native";

export const metadata: Metadata = { title: "Folder" };

function formatDate(value: string) {
  return new Date(value).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

async function FolderDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = await getFolderDetail(id);
  const user = await requireUser();
  const navigation = await getNavigationData(user);
  const sharedFolderIds = new Set(flattenFolderTree(navigation.sharedFolders).map((folder) => folder.id));
  const folderOptions = [
    ...flattenFolderTree(navigation.workspaceFolders).map((folder) => ({
      ...folder,
      shared: sharedFolderIds.has(folder.id),
    })),
    ...flattenFolderTree(navigation.sharedFolders).map((folder) => ({ ...folder, shared: true })),
  ];

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      <nav className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
        <Link href="/projects" className="hover:text-foreground">Workspace</Link>
        {data.breadcrumbs.map((crumb) => (
          <span key={crumb.id} className="flex items-center gap-1">
            <span>/</span>
            <Link href={`/folders/${crumb.id}`} className="hover:text-foreground">{crumb.name}</Link>
          </span>
        ))}
        <span>/</span>
        <span className="text-foreground">{data.folder.name}</span>
      </nav>

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <h1>{data.folder.name}</h1>
          <p className="text-muted-foreground">
            Owner: {data.folder.ownerName} · Updated {formatDate(data.folder.updatedAt)}
          </p>
        </div>
        <Badge variant="outline">{data.role}</Badge>
      </header>

      {data.canEdit ? (
        <Card>
          <CardHeader>
            <CardTitle>Add to this folder</CardTitle>
            <CardDescription>Create a project or a nested folder here.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <form action={createProject} className="grid gap-2 sm:items-end">
              <input type="hidden" name="folderId" value={data.folder.id} />
              <div className="space-y-2">
                <Label htmlFor="folder-project-name">New project</Label>
                <Input id="folder-project-name" name="name" placeholder="Client theme" required />
              </div>
              <SubmitButton type="submit">Create project</SubmitButton>
            </form>
            <form action={createFolder} className="grid gap-2 sm:items-end">
              <input type="hidden" name="parentId" value={data.folder.id} />
              <div className="space-y-2">
                <Label htmlFor="subfolder-name">New nested folder</Label>
                <Input id="subfolder-name" name="name" placeholder="Assets" required />
              </div>
              <SubmitButton type="submit">Create folder</SubmitButton>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {data.childFolders.length > 0 ? (
        <section className="space-y-3">
          <h2>Nested folders</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.childFolders.map((folder) => (
              <Link
                key={folder.id}
                href={`/folders/${folder.id}`}
                className="rounded-lg border p-4 transition-colors hover:border-primary/40"
              >
                <p className="font-medium">{folder.name}</p>
                <p className="mt-1 text-xs text-muted-foreground" data-tabular>
                  {folder.projectCount} projects · {folder.childCount} nested folders
                </p>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      <section className="space-y-3">
        <h2>Projects</h2>
        {data.projects.length === 0 ? (
          <div className="rounded-lg border border-dashed px-4 py-6 text-sm text-muted-foreground">
            No projects in this folder yet.
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {data.projects.map((project) => (
              <Link
                key={project.id}
                href={`/projects/${project.id}`}
                className="rounded-lg border p-4 transition-colors hover:border-primary/40"
              >
                <p className="font-medium">{project.name}</p>
                <p className="mt-1 text-xs text-muted-foreground" data-tabular>
                  {project.colorCount} colors · {project.fontFamilyCount} families · Updated{" "}
                  {formatDate(project.updatedAt)}
                </p>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2>Members</h2>
        {data.members.length === 0 ? (
          <div className="rounded-lg border border-dashed px-4 py-6 text-sm text-muted-foreground">
            No direct members. Access is inherited from the parent folder.
          </div>
        ) : (
          <div className="space-y-2">
            {data.members.map((member) => (
              <div
                key={member.userId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm"
              >
                <div>
                  <p className="font-medium">{member.name}</p>
                  {member.email ? <p className="text-xs text-muted-foreground">{member.email}</p> : null}
                </div>
                <div className="flex gap-2">
                  <Badge variant="outline">{member.role}</Badge>
                  <Badge variant="secondary">{member.status}</Badge>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {data.role === "owner" ? (
        <Card>
          <CardHeader>
            <CardTitle>Folder settings</CardTitle>
            <CardDescription>Rename, move, or delete this folder.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <form action={renameFolder} className="space-y-2">
              <input type="hidden" name="folderId" value={data.folder.id} />
              <Label htmlFor="folder-rename">Name</Label>
              <div className="flex gap-2">
                <Input id="folder-rename" name="name" defaultValue={data.folder.name} required />
                <SubmitButton type="submit">Save</SubmitButton>
              </div>
            </form>
            <FolderMoveForm
              folderId={data.folder.id}
              currentParentId={data.folder.parentId}
              options={folderOptions.filter((folder) => folder.id !== data.folder.id)}
            />
            <form action={deleteFolder} className="space-y-2 sm:col-span-2">
              <input type="hidden" name="folderId" value={data.folder.id} />
              <Label htmlFor="folder-delete">Delete folder</Label>
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-sm">
                  <input id="folder-delete" type="checkbox" name="moveProjects" value="true" defaultChecked />
                  Move contained projects to workspace root
                </label>
                <SubmitButton type="submit" variant="destructive" size="sm">Delete</SubmitButton>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {data.role === "owner" ? (
        <Card>
          <CardHeader>
            <CardTitle>Invite a member</CardTitle>
            <CardDescription>Only existing registered users can be invited.</CardDescription>
          </CardHeader>
          <CardContent>
            <form
              action={inviteFolderMember}
              className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_140px_auto] sm:items-end"
            >
              <input type="hidden" name="folderId" value={data.folder.id} />
              <div className="space-y-2">
                <Label htmlFor="folder-invite-email">Email</Label>
                <Input id="folder-invite-email" name="email" type="email" required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="folder-invite-role">Role</Label>
                <NativeSelect id="folder-invite-role" name="role" defaultValue="editor">
                  <option value="editor">Editor</option>
                  <option value="viewer">Viewer</option>
                </NativeSelect>
              </div>
              <SubmitButton type="submit">Invite</SubmitButton>
            </form>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

export default function FolderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto w-full max-w-5xl space-y-6">
          <CardSkeleton />
          <CardSkeleton />
        </div>
      }
    >
      <FolderDetail params={params} />
    </Suspense>
  );
}

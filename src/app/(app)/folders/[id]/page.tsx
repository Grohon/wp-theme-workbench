import type { Metadata } from "next";
import Link from "next/link";
import { createProject } from "@/lib/actions/projects";
import { inviteFolderMember } from "@/lib/actions/folders";
import { getFolderDetail } from "@/lib/data/folder-detail";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Folder" };
export const instant = false;

function formatDate(value: string) {
  return new Date(value).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export default async function FolderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = await getFolderDetail(id);

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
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
            <CardTitle>New project in this folder</CardTitle>
            <CardDescription>The folder is preselected as the destination.</CardDescription>
          </CardHeader>
          <CardContent>
            <form action={createProject} className="flex flex-col gap-3 sm:flex-row">
              <input type="hidden" name="folderId" value={data.folder.id} />
              <div className="flex-1 space-y-2">
                <Label htmlFor="folder-project-name">Project name</Label>
                <Input id="folder-project-name" name="name" placeholder="Client theme" required />
              </div>
              <div className="flex items-end">
                <Button type="submit">Create project</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      <section className="space-y-3">
        <h2 className="flex items-center gap-2">
          Projects
          <span className="text-xs font-normal text-muted-foreground" data-tabular>
            {data.projects.length}
          </span>
        </h2>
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
                <p className="mt-1 text-sm text-muted-foreground" data-tabular>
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
      </section>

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
                <select
                  id="folder-invite-role"
                  name="role"
                  defaultValue="editor"
                  className="h-8 w-full rounded-md border bg-background px-2 text-sm"
                >
                  <option value="editor">Editor</option>
                  <option value="viewer">Viewer</option>
                </select>
              </div>
              <Button type="submit">Invite</Button>
            </form>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

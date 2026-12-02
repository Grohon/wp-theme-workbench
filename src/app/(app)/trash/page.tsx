import { Suspense } from "react";
import { SubmitButton } from "@/components/ui/submit-button";
import type { Metadata } from "next";
import { purgeDeletedWorkspace, restoreFolder, restoreProject } from "@/lib/actions/trash";
import { getTrashData, type TrashFolder, type TrashProject } from "@/lib/data/trash";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CardSkeleton } from "@/components/app/card-skeleton";

export const metadata: Metadata = { title: "Trash" };
function remaining(days: number): string {
  return `${days} day${days === 1 ? "" : "s"} left`;
}

function TrashLists({
  projects,
  folders,
}: {
  projects: TrashProject[];
  folders: TrashFolder[];
}) {
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Deleted projects</CardTitle>
          <CardDescription>Restore a project to return it to its original location.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {projects.length === 0 ? (
            <p className="text-sm text-muted-foreground">No deleted projects.</p>
          ) : (
            projects.map((project) => (
              <div key={project.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm">
                <div>
                  <p className="font-medium">{project.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {project.folderId ? "Folder project" : "Root-level project"} · {new Date(project.deletedAt).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline">{remaining(project.daysRemaining)}</Badge>
                  <form action={restoreProject}>
                    <input type="hidden" name="projectId" value={project.id} />
                    <SubmitButton type="submit" size="xs">Restore</SubmitButton>
                  </form>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Deleted folders</CardTitle>
          <CardDescription>Restoring a folder also restores its nested folders and deleted projects.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {folders.length === 0 ? (
            <p className="text-sm text-muted-foreground">No deleted folders.</p>
          ) : (
            folders.map((folder) => (
              <div key={folder.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm">
                <div>
                  <p className="font-medium">{folder.name}</p>
                  <p className="text-xs text-muted-foreground">Deleted {new Date(folder.deletedAt).toLocaleDateString()}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline">{remaining(folder.daysRemaining)}</Badge>
                  <form action={restoreFolder}>
                    <input type="hidden" name="folderId" value={folder.id} />
                    <SubmitButton type="submit" size="xs">Restore</SubmitButton>
                  </form>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </>
  );
}

async function TrashContent() {
  const data = await getTrashData();
  return <TrashLists projects={data.projects} folders={data.folders} />;
}

export default function TrashPage() {
  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1>Trash</h1>
          <p className="text-muted-foreground">
            Deleted projects and folders are kept for 30 days before permanent removal.
          </p>
        </div>
        <form action={purgeDeletedWorkspace}>
          <SubmitButton type="submit" variant="destructive" size="sm">Purge expired items</SubmitButton>
        </form>
      </header>
      <Suspense fallback={<CardSkeleton />}>
        <TrashContent />
      </Suspense>
    </div>
  );
}

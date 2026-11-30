"use client";
import { SubmitButton } from "@/components/ui/submit-button";

import { useState, useTransition } from "react";
import { NativeSelect } from "@/components/ui/select-native";
import { useRouter } from "next/navigation";
import { Copy, MoreHorizontal, MoveRight, Pencil, Trash2 } from "lucide-react";
import {
  deleteProject,
  duplicateProject,
  moveProject,
  renameProject,
} from "@/lib/actions/projects";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type Mode = "rename" | "move" | "delete" | null;

export function ProjectCardMenu({
  project,
  folders,
}: {
  project: { id: string; name: string; folderId: string | null };
  folders: Array<{ id: string; name: string }>;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>(null);
  const [pending, startTransition] = useTransition();
  const [destination, setDestination] = useState(project.folderId ?? "");
  const [boundaryConfirmed, setBoundaryConfirmed] = useState(false);

  // A root project is private to its creator; moving it into a folder can
  // expose it to that folder's members. Require explicit acknowledgement.
  const crossesBoundary = project.folderId === null && destination !== "";

  function duplicate() {
    startTransition(async () => {
      const formData = new FormData();
      formData.set("projectId", project.id);
      await duplicateProject(formData);
      router.refresh();
    });
  }

  async function submitAction(
    action: (formData: FormData) => Promise<void>,
    formData: FormData,
  ) {
    await action(formData);
    setMode(null);
    router.refresh();
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={`Actions for ${project.name}`}
            />
          }
        >
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => setMode("rename")}>
            <Pencil />
            Rename
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => {
              setDestination(project.folderId ?? "");
              setBoundaryConfirmed(false);
              setMode("move");
            }}
          >
            <MoveRight />
            Move to
          </DropdownMenuItem>
          <DropdownMenuItem onClick={duplicate} disabled={pending}>
            <Copy />
            Duplicate
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => setMode("delete")}>
            <Trash2 />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={mode === "rename"} onOpenChange={(open) => !open && setMode(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename project</DialogTitle>
            <DialogDescription>The theme metadata inside theme.json is not changed.</DialogDescription>
          </DialogHeader>
          <form
            action={(formData) => submitAction(renameProject, formData)}
            className="space-y-4"
          >
            <input type="hidden" name="projectId" value={project.id} />
            <div className="space-y-2">
              <Label htmlFor={`rename-${project.id}`}>Project name</Label>
              <Input id={`rename-${project.id}`} name="name" defaultValue={project.name} required />
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setMode(null)}>
                Cancel
              </Button>
              <SubmitButton type="submit">Save</SubmitButton>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={mode === "move"} onOpenChange={(open) => !open && setMode(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Move project</DialogTitle>
            <DialogDescription>Move between the workspace root and folders you can edit.</DialogDescription>
          </DialogHeader>
          <form
            action={(formData) => submitAction(moveProject, formData)}
            className="space-y-4"
          >
            <input type="hidden" name="projectId" value={project.id} />
            <div className="space-y-2">
              <Label htmlFor={`move-${project.id}`}>Destination</Label>
              <NativeSelect
                id={`move-${project.id}`}
                name="folderId"
                value={destination}
                onChange={(event) => {
                  setDestination(event.target.value);
                  setBoundaryConfirmed(false);
                }}
              >
                <option value="">Workspace root</option>
                {folders.map((folder) => (
                  <option key={folder.id} value={folder.id}>
                    {folder.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
            {crossesBoundary ? (
              <div className="space-y-2 rounded-md border border-amber-500/40 px-3 py-2 text-sm">
                <p className="text-muted-foreground">
                  This project is currently private in the workspace root. Moving it into a
                  shared folder will give that folder&apos;s members access.
                </p>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={boundaryConfirmed}
                    onChange={(event) => setBoundaryConfirmed(event.target.checked)}
                  />
                  <span>I understand this project will become shared.</span>
                </label>
              </div>
            ) : null}
            <input type="hidden" name="boundaryConfirmed" value={String(boundaryConfirmed)} />
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setMode(null)}>
                Cancel
              </Button>
              <SubmitButton type="submit" disabled={crossesBoundary && !boundaryConfirmed}>
                Move
              </SubmitButton>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={mode === "delete"} onOpenChange={(open) => !open && setMode(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete project?</DialogTitle>
            <DialogDescription>
              &quot;{project.name}&quot; will be moved to the trash. Recent work can be restored later.
            </DialogDescription>
          </DialogHeader>
          <form
            action={(formData) => submitAction(deleteProject, formData)}
            className="space-y-4"
          >
            <input type="hidden" name="projectId" value={project.id} />
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setMode(null)}>
                Cancel
              </Button>
              <SubmitButton type="submit" variant="destructive">
                Delete
              </SubmitButton>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

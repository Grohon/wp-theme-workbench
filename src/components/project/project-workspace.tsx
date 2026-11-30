"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { ProjectWorkspaceData } from "@/lib/data/project-workspace";
import { useProjectDocument } from "@/hooks/use-project-document";
import { SettingsTab } from "./settings-tab";
import { ColorsTab } from "./colors-tab";
import { JsonTab } from "./json-tab";
import { RevisionHistory } from "./revision-history";

const TABS = [
  { id: "settings", label: "Settings" },
  { id: "colors", label: "Colors" },
  { id: "json", label: "JSON" },
] as const;

type TabId = (typeof TABS)[number]["id"];

export function ProjectWorkspace({ project }: { project: ProjectWorkspaceData }) {
  const [tab, setTab] = useState<TabId>("settings");
  // Remount the JSON editor only when history or the restored revision changes
  // the document outside the editor itself.
  const [jsonSyncKey, setJsonSyncKey] = useState(0);
  const router = useRouter();
  const editor = useProjectDocument({
    projectId: project.id,
    initialDocument: project.document,
    initialRevisionId: project.headRevisionId,
  });

  const statusLabel = {
    saved: "Saved",
    unsaved: "Unsaved changes",
    saving: "Saving...",
    error: "Save failed",
    conflict: "Newer revision exists",
  }[editor.status];
  const statusVariant =
    editor.status === "error" || editor.status === "conflict"
      ? "destructive"
      : editor.status === "saved"
        ? "outline"
        : "secondary";

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <h1>{project.name}</h1>
            <Badge variant={statusVariant}>{statusLabel}</Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            {project.description ?? "theme.json workspace"}
            {editor.error ? ` · ${editor.error}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!editor.canUndo}
            onClick={() => {
              editor.undo();
              setJsonSyncKey((value) => value + 1);
            }}
          >
            Undo
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!editor.canRedo}
            onClick={() => {
              editor.redo();
              setJsonSyncKey((value) => value + 1);
            }}
          >
            Redo
          </Button>
          <Button type="button" size="sm" onClick={() => void editor.saveNow()}>
            Save now
          </Button>
        </div>
      </header>

      <nav className="flex gap-1 border-b">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={cn(
              buttonVariants({ variant: tab === item.id ? "secondary" : "ghost" }),
              "rounded-b-none",
            )}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {tab === "settings" ? (
        <SettingsTab document={editor.document} update={editor.update} />
      ) : null}
      {tab === "colors" ? (
        <ColorsTab document={editor.document} update={editor.update} />
      ) : null}
      {tab === "json" ? (
        <JsonTab
          key={jsonSyncKey}
          projectName={project.name}
          themeDocument={editor.document}
          update={editor.update}
        />
      ) : null}

      <RevisionHistory
        projectId={project.id}
        baseRevisionId={editor.revisionId}
        currentDocument={editor.document}
        onRestored={(document, revisionId) => {
          editor.applyRemote(document, revisionId);
          setJsonSyncKey((value) => value + 1);
        }}
      />

      <Dialog open={editor.status === "conflict"}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Project changed elsewhere</DialogTitle>
            <DialogDescription>
              Another user saved a newer revision while you were editing. Reload to review their
              changes. Your pending edits are not saved.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" onClick={() => router.refresh()}>
              Reload latest
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

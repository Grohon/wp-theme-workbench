"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { ThemeDocument } from "@/lib/domain/theme-json";
import type { DiffEntry, DiffKind } from "@/lib/domain/theme-json";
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

type Preview = {
  document: ThemeDocument;
  diff: DiffEntry[];
  summary: Record<DiffKind, number>;
};

export function ImportForm({
  folders,
  projects,
}: {
  folders: Array<{ id: string; name: string }>;
  projects: Array<{ id: string; name: string }>;
}) {
  const router = useRouter();
  const [source, setSource] = useState<"paste" | "url">("paste");
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");
  const [fileName, setFileName] = useState("");
  const [mode, setMode] = useState<"create" | "replace" | "merge">("create");
  const [name, setName] = useState("");
  const [folderId, setFolderId] = useState("");
  const [projectId, setProjectId] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function buildRequest() {
    return {
      source,
      content: text,
      url,
      mode,
      projectId: projectId || undefined,
    };
  }

  async function runPreview() {
    setBusy(true);
    setError(null);
    setPreview(null);
    try {
      const response = await fetch("/api/import/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(await buildRequest()),
      });
      const payload = (await response.json()) as Preview & {
        error?: string;
        parseError?: { message: string; line: number; column: number };
      };
      if (!response.ok) {
        setError(payload.error ?? (payload.parseError ? `Invalid JSON at line ${payload.parseError.line}` : "Preview failed."));
        return;
      }
      setPreview(payload);
      if (!name) {
        const title = payload.document.title;
        setName(typeof title === "string" ? title : fileName.replace(/\.json$/i, ""));
      }
    } finally {
      setBusy(false);
    }
  }

  async function commit() {
    if (!preview || !name.trim()) {
      setError("Confirm a project name before importing.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/import/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          name: name.trim(),
          folderId: folderId || null,
          projectId: projectId || undefined,
          document: preview.document,
          sourceType: source === "url" ? "url" : fileName ? "file" : "paste",
          sourceUrl: source === "url" ? url : null,
        }),
      });
      const payload = (await response.json()) as { projectId?: string; error?: string };
      if (!response.ok || !payload.projectId) {
        setError(payload.error ?? "Import failed.");
        return;
      }
      router.push(`/projects/${payload.projectId}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Import theme.json</CardTitle>
          <CardDescription>Upload, paste, or fetch a document. URL imports are snapshots.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex gap-2">
            <Button type="button" variant={source === "paste" ? "default" : "outline"} onClick={() => setSource("paste")}>
              Paste / file
            </Button>
            <Button type="button" variant={source === "url" ? "default" : "outline"} onClick={() => setSource("url")}>
              URL
            </Button>
          </div>

          {source === "paste" ? (
            <div className="space-y-2">
              <Label htmlFor="import-json">JSON content</Label>
              <textarea
                id="import-json"
                value={text}
                onChange={(event) => setText(event.target.value)}
                className="h-56 w-full rounded-lg border bg-background p-3 font-mono text-xs"
              />
              <Input
                type="file"
                accept=".json,application/json"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  setFileName(file.name);
                  void file.text().then(setText);
                }}
              />
            </div>
          ) : (
            <div className="space-y-2">
              <Label htmlFor="import-url">HTTPS URL</Label>
              <Input id="import-url" value={url} onChange={(event) => setUrl(event.target.value)} />
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-3 sm:items-end">
            <div className="space-y-2">
              <Label htmlFor="import-mode">Operation</Label>
              <select
                id="import-mode"
                value={mode}
                onChange={(event) => setMode(event.target.value as typeof mode)}
                className="h-8 w-full rounded-md border bg-background px-2 text-sm"
              >
                <option value="create">Create new project</option>
                <option value="replace">Replace existing</option>
                <option value="merge">Merge into existing</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="import-name">Project name</Label>
              <Input id="import-name" value={name} onChange={(event) => setName(event.target.value)} />
            </div>
            {mode === "create" ? (
              <div className="space-y-2">
                <Label htmlFor="import-folder">Destination</Label>
                <select
                  id="import-folder"
                  value={folderId}
                  onChange={(event) => setFolderId(event.target.value)}
                  className="h-8 w-full rounded-md border bg-background px-2 text-sm"
                >
                  <option value="">My Projects</option>
                  {folders.map((folder) => (
                    <option key={folder.id} value={folder.id}>{folder.name}</option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="space-y-2">
                <Label htmlFor="import-project">Destination project</Label>
                <select
                  id="import-project"
                  value={projectId}
                  onChange={(event) => setProjectId(event.target.value)}
                  className="h-8 w-full rounded-md border bg-background px-2 text-sm"
                >
                  <option value="">Select project</option>
                  {projects.map((project) => (
                    <option key={project.id} value={project.id}>{project.name}</option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <Button type="button" variant="outline" onClick={() => void runPreview()} disabled={busy}>
              Preview changes
            </Button>
            <Button type="button" onClick={() => void commit()} disabled={busy || !preview}>
              Import
            </Button>
          </div>
        </CardContent>
      </Card>

      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      {preview ? (
        <Card>
          <CardHeader>
            <CardTitle>Review</CardTitle>
            <CardDescription>
              {preview.summary.added} added · {preview.summary.updated} updated ·{" "}
              {preview.summary.preserved} preserved · {preview.summary.removed} removed
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {preview.diff.length === 0 ? (
              <p className="text-sm text-muted-foreground">No changes reported.</p>
            ) : (
              preview.diff.map((entry, index) => (
                <div key={index} className="flex flex-wrap items-center gap-2 rounded-md border px-3 py-2 text-sm">
                  <Badge variant="outline">{entry.kind}</Badge>
                  <span className="font-mono text-xs">{entry.path}</span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

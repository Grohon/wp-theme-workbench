"use client";

import { useState } from "react";
import { NativeSelect } from "@/components/ui/select-native";
import { useRouter } from "next/navigation";
import type { ThemeDocument, ThemePreview } from "@/lib/domain/theme-json";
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
  theme: ThemePreview;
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
      const payload = (await response.json().catch(() => null)) as (Preview & {
        error?: string;
        parseError?: { message: string; line: number; column: number };
      }) | null;
      if (!payload) {
        setError("The preview service returned an unexpected response.");
        return;
      }
      if (!response.ok) {
        setError(payload.error ?? (payload.parseError ? `Invalid JSON at line ${payload.parseError.line}` : "Preview failed."));
        return;
      }
      setPreview(payload);
      if (!name) {
        const title = payload.document.title;
        setName(typeof title === "string" ? title : fileName.replace(/\.json$/i, ""));
      }
    } catch {
      setError("The preview request failed. Check your connection and try again.");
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
      const payload = (await response.json().catch(() => null)) as {
        projectId?: string;
        error?: string;
      } | null;
      if (!payload) {
        setError("The import service returned an unexpected response.");
        return;
      }
      if (!response.ok || !payload.projectId) {
        setError(payload.error ?? "Import failed.");
        return;
      }
      router.push(`/projects/${payload.projectId}`);
    } catch {
      setError("The import request failed. Check your connection and try again.");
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
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              void runPreview();
            }}
          >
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
              <NativeSelect
                id="import-mode"
                value={mode}
                onChange={(event) => setMode(event.target.value as typeof mode)}
              >
                <option value="create">Create new project</option>
                <option value="replace">Replace existing</option>
                <option value="merge">Merge into existing</option>
              </NativeSelect>
            </div>
            <div className="space-y-2">
              <Label htmlFor="import-name">Project name</Label>
              <Input id="import-name" value={name} onChange={(event) => setName(event.target.value)} />
            </div>
            {mode === "create" ? (
              <div className="space-y-2">
                <Label htmlFor="import-folder">Destination</Label>
                <NativeSelect
                  id="import-folder"
                  value={folderId}
                  onChange={(event) => setFolderId(event.target.value)}
                >
                  <option value="">Workspace root</option>
                  {folders.map((folder) => (
                    <option key={folder.id} value={folder.id}>{folder.name}</option>
                  ))}
                </NativeSelect>
              </div>
            ) : (
              <div className="space-y-2">
                <Label htmlFor="import-project">Destination project</Label>
                <NativeSelect
                  id="import-project"
                  value={projectId}
                  onChange={(event) => setProjectId(event.target.value)}
                >
                  <option value="">Select project</option>
                  {projects.map((project) => (
                    <option key={project.id} value={project.id}>{project.name}</option>
                  ))}
                </NativeSelect>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <Button type="submit" variant="outline" disabled={busy}>
              Preview changes
            </Button>
            <Button type="button" onClick={() => void commit()} disabled={busy || !preview}>
              Import
            </Button>
          </div>
          </form>
        </CardContent>
      </Card>

      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}

      {preview ? (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Imported theme</CardTitle>
              <CardDescription>
                Extracted from the document itself, before anything is committed.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-3" data-tabular>
                <div>
                  <p className="text-xs text-muted-foreground">Theme</p>
                  <p className="font-medium">{preview.theme.title ?? "Untitled"}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Schema version</p>
                  <p className="font-medium">{preview.theme.version ?? "Not detected"}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Layout</p>
                  <p className="font-medium">
                    {preview.theme.layout.contentSize ?? "n/a"} /{" "}
                    {preview.theme.layout.wideSize ?? "n/a"}
                  </p>
                </div>
              </div>

              <div>
                <p className="mb-2 text-sm font-medium">
                  Solid palette | {preview.theme.palette.length} colors
                </p>
                {preview.theme.palette.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No solid palette entries.</p>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {preview.theme.palette.map((entry, index) => (
                      <div key={index} className="flex items-center gap-2 rounded-md border px-3 py-2">
                        <span
                          className="size-6 shrink-0 rounded border"
                          style={{ backgroundColor: entry.normalized ?? entry.color }}
                        />
                        <span className="min-w-0 flex-1 truncate text-sm">{entry.name || entry.slug}</span>
                        <span className="font-mono text-xs text-muted-foreground">
                          {entry.normalized ?? entry.color}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <p className="mb-2 text-sm font-medium">
                    Typography | {preview.theme.fontFamilies.length} families |{" "}
                    {preview.theme.fontSizes.length} sizes
                  </p>
                  <ul className="space-y-1 text-sm text-muted-foreground">
                    {preview.theme.fontFamilies.map((entry, index) => (
                      <li key={index}>{entry.name || entry.slug}: {entry.fontFamily || "-"}</li>
                    ))}
                    {preview.theme.fontSizes.map((entry, index) => (
                      <li key={`size-${index}`}>{entry.name || entry.slug}: {entry.size || "-"}</li>
                    ))}
                    {preview.theme.fontWeights.map((entry, index) => (
                      <li key={`weight-${index}`}>{entry.name}: {entry.weight}</li>
                    ))}
                    {preview.theme.fontFamilies.length +
                      preview.theme.fontSizes.length +
                      preview.theme.fontWeights.length === 0 ? <li>None defined.</li> : null}
                  </ul>
                </div>
                <div>
                  <p className="mb-2 text-sm font-medium">Color structures</p>
                  <ul className="space-y-1 text-sm text-muted-foreground" data-tabular>
                    <li>{preview.theme.gradients.length} gradients</li>
                    <li>{preview.theme.duotone.length} duotone definitions</li>
                    <li>{preview.theme.spacingSizes} spacing presets</li>
                    <li>{preview.theme.blockStyleColorOccurrences} block-style color values</li>
                  </ul>
                </div>
              </div>

              {preview.theme.warnings.length > 0 ? (
                <div>
                  <p className="mb-2 text-sm font-medium">Informational warnings</p>
                  <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                    {preview.theme.warnings.map((warning, index) => (
                      <li key={index}>{warning}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Review</CardTitle>
              <CardDescription>
                {mode === "create"
                  ? "New document - no existing project to compare."
                  : `${preview.summary.added} added | ${preview.summary.updated} updated | ${preview.summary.preserved} preserved | ${preview.summary.removed} removed | ${(preview.summary as Record<string, number>).explicit_delete ?? 0} explicit deletions`}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {mode === "create" ? (
                <p className="text-sm text-muted-foreground">
                  Importing will create a new project with the theme details shown above.
                </p>
              ) : preview.diff.length === 0 ? (
                <p className="text-sm text-muted-foreground">No property changes reported.</p>
              ) : (
                preview.diff.map((entry, index) => (
                  <div key={index} className="space-y-2 rounded-md border px-3 py-2 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={entry.explicitDelete || entry.unsafeArrayReplacement ? "destructive" : "outline"}>
                        {entry.detail ?? entry.kind}
                      </Badge>
                      {entry.explicitDelete ? <Badge variant="secondary">Explicit deletion</Badge> : null}
                      {entry.unsafeArrayReplacement ? (
                        <Badge variant="secondary">Unsafe array replacement</Badge>
                      ) : null}
                      <span className="font-mono text-xs">{entry.path}</span>
                    </div>
                    {entry.before !== undefined || entry.after !== undefined ? (
                      <div className="grid gap-2 sm:grid-cols-2">
                        <div className="min-w-0">
                          <p className="text-xs text-muted-foreground">Before</p>
                          <pre className="max-h-32 overflow-auto rounded bg-muted/40 p-2 font-mono text-xs">
                            {entry.before === undefined ? "(absent)" : JSON.stringify(entry.before, null, 2)}
                          </pre>
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs text-muted-foreground">After</p>
                          <pre className="max-h-32 overflow-auto rounded bg-muted/40 p-2 font-mono text-xs">
                            {entry.after === undefined ? "(absent)" : JSON.stringify(entry.after, null, 2)}
                          </pre>
                        </div>
                      </div>
                    ) : null}
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </>
      ) : null}
    </div>
  );
}

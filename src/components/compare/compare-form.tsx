"use client";

import { useState } from "react";
import { NativeSelect } from "@/components/ui/select-native";
import type { ThemeComparison } from "@/lib/domain/theme-json";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

type SourceKind = "project" | "paste" | "url";

type SourceState = {
  kind: SourceKind;
  projectId: string;
  content: string;
  url: string;
  label: string;
};

const emptySource: SourceState = {
  kind: "project",
  projectId: "",
  content: "",
  url: "",
  label: "",
};

function SourcePanel({
  title,
  value,
  projects,
  onChange,
}: {
  title: string;
  value: SourceState;
  projects: Array<{ id: string; name: string }>;
  onChange: (next: SourceState) => void;
}) {
  const kinds: SourceKind[] = ["project", "paste", "url"];

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>Pick a project or provide a theme.json source.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {kinds.map((kind) => (
            <Button
              key={kind}
              type="button"
              size="sm"
              variant={value.kind === kind ? "default" : "outline"}
              onClick={() => onChange({ ...value, kind })}
            >
              {kind === "project" ? "Project" : kind === "paste" ? "Paste / file" : "URL"}
            </Button>
          ))}
        </div>

        {value.kind === "project" ? (
          <div className="space-y-2">
            <Label htmlFor={`${title}-project`}>Project</Label>
            <NativeSelect
              id={`${title}-project`}
              value={value.projectId}
              onChange={(event) => onChange({ ...value, projectId: event.target.value })}
            >
              <option value="">Select project</option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </NativeSelect>
          </div>
        ) : null}

        {value.kind === "paste" ? (
          <div className="space-y-2">
            <Label htmlFor={`${title}-json`}>JSON content</Label>
            <textarea
              id={`${title}-json`}
              value={value.content}
              onChange={(event) => onChange({ ...value, content: event.target.value })}
              className="h-52 w-full rounded-md border bg-background p-3 font-mono text-xs"
              placeholder="{ ... }"
            />
            <Input
              type="file"
              accept=".json,application/json"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                void file.text().then((content) => onChange({ ...value, content, label: file.name }));
              }}
            />
          </div>
        ) : null}

        {value.kind === "url" ? (
          <div className="space-y-2">
            <Label htmlFor={`${title}-url`}>HTTPS URL</Label>
            <Input
              id={`${title}-url`}
              value={value.url}
              onChange={(event) => onChange({ ...value, url: event.target.value })}
              placeholder="https://example.com/theme.json"
            />
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

function preview(value: unknown): string {
  const text = JSON.stringify(value);
  return text.length > 90 ? `${text.slice(0, 90)}...` : text;
}

export function CompareForm({ projects }: { projects: Array<{ id: string; name: string }> }) {
  const [base, setBase] = useState<SourceState>(emptySource);
  const [target, setTarget] = useState<SourceState>(emptySource);
  const [result, setResult] = useState<ThemeComparison | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function compare() {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const response = await fetch("/api/compare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ base, target }),
      });
      const payload = (await response.json()) as ThemeComparison & { error?: string };
      if (!response.ok) {
        setError(payload.error ?? "Comparison failed.");
        return;
      }
      setResult(payload);
    } catch {
      setError("Comparison request failed.");
    } finally {
      setBusy(false);
    }
  }

  const canCompare =
    base.kind === "project"
      ? Boolean(base.projectId)
      : base.kind === "url"
        ? Boolean(base.url)
        : Boolean(base.content.trim());

  const targetReady =
    target.kind === "project"
      ? Boolean(target.projectId)
      : target.kind === "url"
        ? Boolean(target.url)
        : Boolean(target.content.trim());

  return (
    <form
      className="mx-auto w-full max-w-6xl space-y-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (canCompare && targetReady) void compare();
      }}
    >
      <div className="grid gap-4 lg:grid-cols-2">
        <SourcePanel title="Base theme" value={base} projects={projects} onChange={setBase} />
        <SourcePanel title="Compare theme" value={target} projects={projects} onChange={setTarget} />
      </div>

      <div className="flex items-center gap-3">
        <Button type="submit" disabled={busy || !canCompare || !targetReady}>
          {busy ? "Comparing..." : "Compare themes"}
        </Button>
        {(canCompare && targetReady) || result ? null : (
          <span className={cn("text-sm text-muted-foreground")}>
            Provide both sources to compare.
          </span>
        )}
      </div>

      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      {result ? (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            {[result.base, result.target].map((summary, index) => (
              <div key={index} className="rounded-lg border p-4">
                <p className="font-medium">{summary.name}</p>
                <p className="text-sm text-muted-foreground" data-tabular>
                  Schema {summary.schemaVersion ?? "unknown"} | {summary.solidColors} colors |{" "}
                  {summary.fontFamilies} families | {summary.gradients} gradients
                </p>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-2" data-tabular>
            <Badge variant="outline">{result.summary.added} added</Badge>
            <Badge variant="outline">{result.summary.updated} updated</Badge>
            <Badge variant="outline">{result.summary.removed} removed</Badge>
            <Badge variant="secondary">{result.summary.preserved} preserved</Badge>
          </div>

          <div className="space-y-2">
            {result.diff.length === 0 ? (
              <p className="text-sm text-muted-foreground">No differences found.</p>
            ) : (
              result.diff.map((entry, index) => (
                <div key={index} className="flex flex-wrap items-start gap-2 rounded-md border px-3 py-2 text-sm">
                  <Badge variant="outline">{entry.kind}</Badge>
                  <span className="min-w-0 flex-1 break-all font-mono text-xs">{entry.path}</span>
                  {entry.before !== undefined ? (
                    <span className="max-w-xs truncate text-xs text-muted-foreground">
                      - {preview(entry.before)}
                    </span>
                  ) : null}
                  {entry.after !== undefined ? (
                    <span className="max-w-xs truncate text-xs text-muted-foreground">
                      + {preview(entry.after)}
                    </span>
                  ) : null}
                </div>
              ))
            )}
          </div>
        </div>
      ) : null}
    </form>
  );
}

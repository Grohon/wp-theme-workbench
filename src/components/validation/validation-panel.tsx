"use client";

import { useState } from "react";
import type { Diagnostic, DiagnosticSeverity } from "@/lib/domain/theme-json";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/select-native";

type Kind = "project" | "paste" | "url";

const severities: DiagnosticSeverity[] = ["error", "warning", "info"];

export function ValidationPanel({ projects }: { projects: Array<{ id: string; name: string }> }) {
  const [kind, setKind] = useState<Kind>("project");
  const [projectId, setProjectId] = useState("");
  const [content, setContent] = useState("");
  const [url, setUrl] = useState("");
  const [diagnostics, setDiagnostics] = useState<Diagnostic[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function validate() {
    setBusy(true);
    setError(null);
    setDiagnostics(null);
    try {
      const response = await fetch("/api/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, projectId, content, url }),
      });
      const payload = (await response.json()) as {
        diagnostics?: Diagnostic[];
        error?: string;
        parseError?: { message: string; line: number; column: number };
      };
      if (payload.parseError) {
        setError(`${payload.parseError.message} at line ${payload.parseError.line}`);
        return;
      }
      if (!response.ok || !payload.diagnostics) {
        setError(payload.error ?? "Validation failed.");
        return;
      }
      setDiagnostics(payload.diagnostics);
    } catch {
      setError("Validation request failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5">
      <Card>
        <CardHeader>
          <CardTitle>Source</CardTitle>
          <CardDescription>Validate a saved project or a theme.json document.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              void validate();
            }}
          >
          <div className="flex flex-wrap gap-2">
            {(["project", "paste", "url"] as Kind[]).map((value) => (
              <Button
                key={value}
                type="button"
                size="sm"
                variant={kind === value ? "default" : "outline"}
                onClick={() => setKind(value)}
              >
                {value === "project" ? "Project" : value === "paste" ? "Paste / file" : "URL"}
              </Button>
            ))}
          </div>

          {kind === "project" ? (
            <div className="space-y-2">
              <Label htmlFor="validation-project">Project</Label>
              <NativeSelect
                id="validation-project"
                value={projectId}
                onChange={(event) => setProjectId(event.target.value)}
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

          {kind === "paste" ? (
            <div className="space-y-2">
              <Label htmlFor="validation-json">JSON content</Label>
              <textarea
                id="validation-json"
                value={content}
                onChange={(event) => setContent(event.target.value)}
                className="h-56 w-full rounded-md border bg-background p-3 font-mono text-xs"
                placeholder="{ ... }"
              />
              <Input
                type="file"
                accept=".json,application/json"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void file.text().then(setContent);
                }}
              />
            </div>
          ) : null}

          {kind === "url" ? (
            <div className="space-y-2">
              <Label htmlFor="validation-url">HTTPS URL</Label>
              <Input id="validation-url" value={url} onChange={(event) => setUrl(event.target.value)} />
            </div>
          ) : null}

          <Button type="submit" disabled={busy}>
            {busy ? "Validating..." : "Validate"}
          </Button>
          </form>
        </CardContent>
      </Card>

      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      {diagnostics ? (
        <Card>
          <CardHeader>
            <CardTitle>Diagnostics</CardTitle>
            <CardDescription>
              Unknown properties are informational and are preserved in the document.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {severities.map((severity) => {
              const items = diagnostics.filter((item) => item.severity === severity);
              if (items.length === 0) return null;
              return (
                <div key={severity} className="space-y-2">
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-medium capitalize">{severity}s</h2>
                    <Badge variant={severity === "error" ? "destructive" : "outline"} data-tabular>
                      {items.length}
                    </Badge>
                  </div>
                  {items.map((item, index) => (
                    <div key={index} className="flex flex-wrap items-start gap-2 rounded-md border px-3 py-2 text-sm">
                      <Badge variant="outline">{item.code}</Badge>
                      <span className="min-w-0 flex-1 break-all font-mono text-xs">{item.path}</span>
                      <span className="text-sm text-muted-foreground">{item.message}</span>
                    </div>
                  ))}
                </div>
              );
            })}
            {diagnostics.length === 0 ? (
              <p className="text-sm text-muted-foreground">No diagnostics. This document looks clean.</p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

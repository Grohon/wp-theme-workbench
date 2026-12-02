"use client";

import { useState } from "react";
import { NativeSelect } from "@/components/ui/select-native";
import type { TypographySpec } from "@/lib/domain/theme-json";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type Kind = "project" | "paste" | "url";

export function TypographySpecimen({ projects }: { projects: Array<{ id: string; name: string }> }) {
  const [kind, setKind] = useState<Kind>("project");
  const [projectId, setProjectId] = useState("");
  const [content, setContent] = useState("");
  const [url, setUrl] = useState("");
  const [spec, setSpec] = useState<TypographySpec | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    setBusy(true);
    setError(null);
    setSpec(null);
    try {
      const response = await fetch("/api/typography", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, projectId, content, url }),
      });
      const payload = (await response.json()) as TypographySpec & { error?: string };
      if (!response.ok) {
        setError(payload.error ?? "Could not read typography settings.");
        return;
      }
      setSpec(payload);
    } catch {
      setError("Request failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5">
      <Card>
        <CardHeader>
          <CardTitle>Source</CardTitle>
          <CardDescription>Preview the typography presets defined in a theme.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              void load();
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
              <Label htmlFor="typography-project">Project</Label>
              <NativeSelect
                id="typography-project"
                value={projectId}
                onChange={(event) => setProjectId(event.target.value)}
              >
                <option value="">Select project</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>{project.name}</option>
                ))}
              </NativeSelect>
            </div>
          ) : null}

          {kind === "paste" ? (
            <div className="space-y-2">
              <Label htmlFor="typography-json">JSON content</Label>
              <textarea
                id="typography-json"
                value={content}
                onChange={(event) => setContent(event.target.value)}
                className="h-48 w-full rounded-md border bg-background p-3 font-mono text-xs"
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
              <Label htmlFor="typography-url">HTTPS URL</Label>
              <Input id="typography-url" value={url} onChange={(event) => setUrl(event.target.value)} />
            </div>
          ) : null}

          <Button type="submit" disabled={busy}>
            {busy ? "Loading..." : "Preview typography"}
          </Button>
          </form>
        </CardContent>
      </Card>

      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      {spec ? (
        <div className="space-y-5">
          <div className="flex items-center gap-2">
            <Badge variant="outline" data-tabular>{spec.fontFamilies.length} families</Badge>
            <Badge variant="outline" data-tabular>{spec.fontSizes.length} sizes</Badge>
            <Badge variant="outline" data-tabular>{spec.fontWeights.length} weights</Badge>
            <Badge variant="secondary">Line height {spec.lineHeightEnabled ? "on" : "off"}</Badge>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Font families</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {spec.fontFamilies.length > 0 ? (
                <div className="hidden gap-3 border-b pb-2 text-xs font-medium text-muted-foreground sm:grid sm:grid-cols-[10rem_10rem_minmax(0,1fr)]">
                  <span>Name</span>
                  <span>Slug</span>
                  <span>Font family</span>
                </div>
              ) : null}
              {spec.fontFamilies.map((family, index) => (
                <div key={index} className="rounded-md border p-4">
                  <p className="text-3xl" style={{ fontFamily: family.fontFamily || undefined }}>
                    Ag - The quick brown fox
                  </p>
                  <div className="mt-3 grid gap-1 text-xs sm:grid-cols-[10rem_10rem_minmax(0,1fr)] sm:gap-3">
                    <span className="font-medium">{family.name || "Unnamed"}</span>
                    <span className="font-mono text-muted-foreground">
                      {family.slugs.length > 0 ? family.slugs.join(", ") : "—"}
                    </span>
                    <span className="min-w-0 truncate font-mono text-muted-foreground">
                      {family.fontFamily || "no stack"}
                    </span>
                  </div>
                </div>
              ))}
              {spec.fontFamilies.length === 0 ? <p className="text-sm text-muted-foreground">No font families defined.</p> : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Font sizes</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {spec.fontSizes.map((size, index) => (
                <div key={index} className="flex flex-wrap items-baseline gap-3 border-b py-2 last:border-b-0">
                  <span className="w-24 text-xs text-muted-foreground">{size.name || size.slug}</span>
                  <span className="truncate" style={{ fontSize: size.size || undefined }}>
                    Theme Workbench
                  </span>
                  <span className="ml-auto font-mono text-xs text-muted-foreground">{size.size}</span>
                </div>
              ))}
              {spec.fontSizes.length === 0 ? <p className="text-sm text-muted-foreground">No font sizes defined.</p> : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Font weights</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {spec.fontWeights.map((weight, index) => (
                <div key={index} className="flex items-baseline gap-3">
                  <span className="w-24 text-xs text-muted-foreground">{weight.name || weight.slug}</span>
                  <span style={{ fontWeight: typeof weight.weight === "number" ? weight.weight : undefined }}>
                    Workbench specimen
                  </span>
                  <span className="ml-auto font-mono text-xs text-muted-foreground">{weight.weight}</span>
                </div>
              ))}
              {spec.fontWeights.length === 0 ? <p className="text-sm text-muted-foreground">No font weights defined.</p> : null}
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}

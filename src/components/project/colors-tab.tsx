"use client";

import { useState } from "react";
import {
  getPath,
  setPath,
  listBlockColorPaths,
  exportPalette,
  type ExportFormat,
  type JsonValue,
  type ThemeDocument,
} from "@/lib/domain/theme-json";
import { normalizeHex } from "@/lib/domain/color";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { ContrastChecker } from "@/components/color/contrast-checker";

type UpdateFn = (mutate: (document: ThemeDocument) => ThemeDocument) => void;

type PaletteEntry = Record<string, JsonValue> & { color: string };

function paletteEntries(document: ThemeDocument): PaletteEntry[] {
  const value = getPath(document, ["settings", "color", "palette"]);
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is PaletteEntry =>
      typeof item === "object" &&
      item !== null &&
      !Array.isArray(item) &&
      typeof item.color === "string",
  );
}

export function ColorsTab({
  document,
  update,
}: {
  document: ThemeDocument;
  update: UpdateFn;
}) {
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [hex, setHex] = useState("");
  const [error, setError] = useState<string | null>(null);

  const entries = paletteEntries(document);
  const hexCounts = new Map<string, number>();
  for (const entry of entries) {
    const normalized = normalizeHex(entry.color);
    if (normalized.ok) hexCounts.set(normalized.hex, (hexCounts.get(normalized.hex) ?? 0) + 1);
  }

  function writePalette(next: PaletteEntry[]) {
    update((current) => setPath(current, ["settings", "color", "palette"], next));
  }

  function patch(index: number, key: string, value: string) {
    const next = paletteEntries(document).map((entry, position) =>
      position === index ? { ...entry, [key]: value } : entry,
    );
    writePalette(next);
  }

  async function copyPalette() {
    await navigator.clipboard.writeText(JSON.stringify(entries, null, 2));
  }

  function downloadExport(format: ExportFormat) {
    const text = exportPalette(document, format);
    const blob = new Blob([text], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const anchor = window.document.createElement("a");
    anchor.href = url;
    anchor.download = `palette.${format === "json" ? "json" : format === "csv" ? "csv" : format === "css" ? "css" : format === "scss" ? "scss" : "js"}`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {entries.length} solid palette colors. Project names never change canonical records.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => void copyPalette()}>
            Copy palette JSON
          </Button>
          {(["css", "scss", "tailwind", "csv"] as ExportFormat[]).map((format) => (
            <Button key={format} type="button" variant="ghost" size="sm" onClick={() => downloadExport(format)}>
              Export {format === "tailwind" ? "Tailwind" : format.toUpperCase()}
            </Button>
          ))}
        </div>
      </div>

      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      <CardLikeList>
        {entries.map((entry, index) => {
          const normalized = normalizeHex(entry.color);
          const duplicate = normalized.ok && (hexCounts.get(normalized.hex) ?? 0) > 1;
          return (
            <div key={index} className="grid gap-3 rounded-lg border p-3 sm:grid-cols-[40px_1fr_1fr_140px_auto] sm:items-center">
              <div
                className="h-9 w-9 rounded-md border"
                style={{ backgroundColor: normalized.ok ? normalized.hex : "transparent" }}
                aria-hidden
              />
              <Input
                aria-label={`Color ${index + 1} name`}
                value={typeof entry.name === "string" ? entry.name : ""}
                onChange={(event) => patch(index, "name", event.target.value)}
              />
              <Input
                aria-label={`Color ${index + 1} slug`}
                value={typeof entry.slug === "string" ? entry.slug : ""}
                onChange={(event) => patch(index, "slug", event.target.value)}
              />
              <Input
                aria-label={`Color ${index + 1} hex`}
                value={entry.color}
                onChange={(event) => patch(index, "color", event.target.value)}
              />
              <div className="flex items-center gap-2">
                {duplicate ? <Badge variant="destructive">Duplicate</Badge> : null}
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  onClick={() => writePalette(paletteEntries(document).filter((_, position) => position !== index))}
                >
                  Remove
                </Button>
              </div>
            </div>
          );
        })}
      </CardLikeList>

      <div className="space-y-3 rounded-lg border p-4">
        <h2 className="font-medium">Add custom project color</h2>
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto]">
          <div className="space-y-2">
            <Label htmlFor="new-color-name">Name</Label>
            <Input id="new-color-name" value={name} onChange={(event) => setName(event.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="new-color-slug">Slug</Label>
            <Input id="new-color-slug" value={slug} onChange={(event) => setSlug(event.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="new-color-hex">HEX</Label>
            <Input id="new-color-hex" value={hex} onChange={(event) => setHex(event.target.value)} placeholder="#123456" />
          </div>
          <div className="flex items-end">
            <Button
              type="button"
              onClick={() => {
                const normalized = normalizeHex(hex);
                if (!normalized.ok) {
                  setError(normalized.message);
                  return;
                }
                if (!name.trim()) {
                  setError("Name is required.");
                  return;
                }
                setError(null);
                writePalette([
                  ...entries,
                  {
                    name: name.trim(),
                    slug: slug.trim() || name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-"),
                    color: normalized.hex,
                  },
                ]);
                setName("");
                setSlug("");
                setHex("");
              }}
            >
              Add
            </Button>
          </div>
        </div>
      </div>

      <div className="space-y-3 rounded-lg border p-4">
        <div>
          <h2 className="font-medium">Block-specific colors</h2>
          <p className="text-sm text-muted-foreground">
            Recognized color values inside block styles. Edits preserve surrounding properties.
          </p>
        </div>
        {listBlockColorPaths(document).map((entry) => (
          <div key={entry.label} className="grid gap-2 sm:grid-cols-[1fr_220px] sm:items-center">
            <Label htmlFor={`block-${entry.label}`} className="truncate font-mono text-xs">
              {entry.label}
            </Label>
            <Input
              id={`block-${entry.label}`}
              value={entry.value}
              onChange={(event) =>
                update((current) => setPath(current, entry.path, event.target.value))
              }
            />
          </div>
        ))}
        {listBlockColorPaths(document).length === 0 ? (
          <p className="text-sm text-muted-foreground">No block-specific colors detected.</p>
        ) : null}
      </div>

      <ContrastChecker
        palette={entries.map((entry) => ({
          name: typeof entry.name === "string" ? entry.name : entry.color,
          color: entry.color,
        }))}
      />
    </div>
  );
}

function CardLikeList({ children }: { children: React.ReactNode }) {
  return <div className="space-y-2">{children}</div>;
}

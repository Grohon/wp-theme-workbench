"use client";

import { useEffect, useMemo, useState } from "react";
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
import { NativeSelect } from "@/components/ui/select-native";

type UpdateFn = (mutate: (document: ThemeDocument) => ThemeDocument) => void;

type PaletteEntry = Record<string, JsonValue> & { color: string };

type Suggestion = {
  name: string;
  confidence: string;
  alternatives: string[];
  evidence: string;
  source: string;
};

type LibraryColor = { hex: string; name: string };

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

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function ColorsTab({ document, update }: { document: ThemeDocument; update: UpdateFn }) {
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [hex, setHex] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [library, setLibrary] = useState<LibraryColor[]>([]);
  const [suggestions, setSuggestions] = useState<Record<string, Suggestion>>({});
  const [selected, setSelected] = useState<number[]>([]);
  const [bulkName, setBulkName] = useState("");
  const [libraryHex, setLibraryHex] = useState("");

  const entries = useMemo(() => paletteEntries(document), [document]);
  const hexCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of entries) {
      const normalized = normalizeHex(entry.color);
      if (normalized.ok) counts.set(normalized.hex, (counts.get(normalized.hex) ?? 0) + 1);
    }
    return counts;
  }, [entries]);

  const uniqueHexes = useMemo(() => {
    const values = new Set<string>();
    for (const entry of entries) {
      const normalized = normalizeHex(entry.color);
      if (normalized.ok) values.add(normalized.hex);
    }
    return [...values].slice(0, 24);
  }, [entries]);

  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/library/colors", { signal: controller.signal })
      .then((response) => response.json())
      .then((payload: { colors?: LibraryColor[] }) => {
        if (!controller.signal.aborted) setLibrary(payload.colors ?? []);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (uniqueHexes.length === 0) return;
    const controller = new AbortController();
    void (async () => {
      try {
        // One request serves the whole palette instead of one per HEX.
        const response = await fetch("/api/colors/suggest/batch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ hexes: uniqueHexes }),
          signal: controller.signal,
        });
        if (!response.ok) return;
        const payload = (await response.json()) as {
          suggestions?: Array<{ hex: string; decision: Suggestion }>;
        };
        if (!controller.signal.aborted) {
          setSuggestions(
            Object.fromEntries(
              (payload.suggestions ?? [])
                .filter((item) => Boolean(item.decision))
                .map((item) => [item.hex, item.decision] as const),
            ),
          );
        }
      } catch {
        // Aborted requests are expected when the palette changes or the tab unmounts.
      }
    })();
    return () => controller.abort();
  }, [uniqueHexes]);

  const canonicalByHex = useMemo(
    () => new Map(library.map((color) => [color.hex, color.name])),
    [library],
  );

  function writePalette(next: PaletteEntry[]) {
    update((current) => setPath(current, ["settings", "color", "palette"], next));
  }

  function patch(index: number, key: string, value: string) {
    const next = paletteEntries(document).map((entry, position) =>
      position === index ? { ...entry, [key]: value } : entry,
    );
    writePalette(next);
  }

  function normalizedHexFor(entry: PaletteEntry): string | null {
    const normalized = normalizeHex(entry.color);
    return normalized.ok ? normalized.hex : null;
  }

  function toggleSelected(index: number) {
    setSelected((current) =>
      current.includes(index) ? current.filter((item) => item !== index) : [...current, index],
    );
  }

  function renameSelected(useCanonical: boolean) {
    if (selected.length === 0) return;
    const next = paletteEntries(document).map((entry, index) => {
      if (!selected.includes(index)) return entry;
      const value = normalizedHexFor(entry);
      const suggested = value ? suggestions[value]?.name ?? canonicalByHex.get(value) : undefined;
      const name = useCanonical ? suggested : bulkName.trim();
      return name ? { ...entry, name, slug: slugify(name) } : entry;
    });
    writePalette(next);
    setSelected([]);
    setBulkName("");
  }

  function removeSelected() {
    if (selected.length === 0) return;
    writePalette(paletteEntries(document).filter((_, index) => !selected.includes(index)));
    setSelected([]);
  }

  function addFromLibrary() {
    const color = library.find((item) => item.hex === libraryHex);
    if (!color) return;
    if (
      hexCounts.has(color.hex) &&
      !window.confirm(`${color.hex} already exists in this palette. Add a duplicate entry anyway?`)
    ) {
      return;
    }
    writePalette([
      ...entries,
      { name: color.name, slug: slugify(color.name), color: color.hex },
    ]);
    setLibraryHex("");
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
    anchor.download = `palette.${format === "tailwind" ? "js" : format}`;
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

      {selected.length > 0 ? (
        <div className="flex flex-wrap items-end gap-2 rounded-lg border border-primary/40 bg-accent/40 p-3">
          <p className="text-sm font-medium">{selected.length} selected</p>
          <div className="space-y-1">
            <Label htmlFor="bulk-name">Bulk name</Label>
            <Input id="bulk-name" value={bulkName} onChange={(event) => setBulkName(event.target.value)} className="h-8 w-40" />
          </div>
          <Button type="button" size="sm" onClick={() => renameSelected(false)} disabled={!bulkName.trim()}>
            Rename selected
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => renameSelected(true)}>
            Apply suggested names
          </Button>
          <Button type="button" size="sm" variant="destructive" onClick={removeSelected}>
            Remove selected
          </Button>
        </div>
      ) : null}

      <CardLikeList>
        {entries.map((entry, index) => {
          const normalized = normalizeHex(entry.color);
          const value = normalized.ok ? normalized.hex : null;
          const suggestion = value ? suggestions[value] : undefined;
          const duplicate = normalized.ok && (hexCounts.get(normalized.hex) ?? 0) > 1;
          return (
            <div key={index} className="grid gap-3 rounded-lg border p-3 sm:grid-cols-[32px_40px_1fr_1fr_140px_auto] sm:items-center">
              <input
                type="checkbox"
                aria-label={`Select color ${index + 1}`}
                checked={selected.includes(index)}
                onChange={() => toggleSelected(index)}
              />
              <div
                className="h-9 w-9 rounded-md border"
                style={{ backgroundColor: normalized.ok ? normalized.hex : "transparent" }}
                aria-hidden
              />
              <div className="min-w-0 space-y-1">
                <Input
                  aria-label={`Color ${index + 1} name`}
                  value={typeof entry.name === "string" ? entry.name : ""}
                  onChange={(event) => patch(index, "name", event.target.value)}
                />
                {suggestion ? (
                  <div className="flex flex-wrap gap-1">
                    <Badge variant="outline">{suggestion.source}</Badge>
                    <Badge variant="secondary">{suggestion.confidence}</Badge>
                    {suggestion.alternatives.slice(0, 2).map((alternative) => (
                      <button
                        key={alternative}
                        type="button"
                        className="text-xs text-primary underline"
                        onClick={() => patch(index, "name", alternative)}
                      >
                        {alternative}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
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
        <h2 className="font-medium">Add from Color Library</h2>
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-48 flex-1 space-y-2">
            <Label htmlFor="library-color">Canonical color</Label>
            <NativeSelect id="library-color" value={libraryHex} onChange={(event) => setLibraryHex(event.target.value)}>
              <option value="">Select a color</option>
              {library.map((color) => (
                <option key={color.hex} value={color.hex}>{color.name} · {color.hex}</option>
              ))}
            </NativeSelect>
          </div>
          <Button type="button" onClick={addFromLibrary} disabled={!libraryHex}>Add to palette</Button>
        </div>
      </div>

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
                if (
                  hexCounts.has(normalized.hex) &&
                  !window.confirm(`${normalized.hex} already exists in this palette. Add a duplicate entry anyway?`)
                ) {
                  return;
                }
                setError(null);
                writePalette([
                  ...entries,
                  {
                    name: name.trim(),
                    slug: slug.trim() || slugify(name.trim()),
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
              onChange={(event) => update((current) => setPath(current, entry.path, event.target.value))}
            />
          </div>
        ))}
        {listBlockColorPaths(document).length === 0 ? (
          <p className="text-sm text-muted-foreground">No block-specific colors detected.</p>
        ) : null}
      </div>
    </div>
  );
}

function CardLikeList({ children }: { children: React.ReactNode }) {
  return <div className="space-y-2">{children}</div>;
}

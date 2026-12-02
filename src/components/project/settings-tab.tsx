"use client";

import { useMemo, useState } from "react";
import {
  analyzeThemeJson,
  getPath,
  groupFontFamilies,
  setPath,
  type JsonValue,
  type ThemeDocument,
} from "@/lib/domain/theme-json";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type UpdateFn = (mutate: (document: ThemeDocument) => ThemeDocument) => void;

function stringValue(document: ThemeDocument, path: string[]): string {
  const value = getPath(document, path);
  return typeof value === "string" ? value : "";
}

function objectArray(document: ThemeDocument, path: string[]): Array<Record<string, JsonValue>> {
  const value = getPath(document, path);
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is Record<string, JsonValue> =>
      typeof item === "object" && item !== null && !Array.isArray(item),
  );
}

function slugify(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function SettingsTab({
  document,
  update,
}: {
  document: ThemeDocument;
  update: UpdateFn;
}) {
  const analysis = useMemo(() => analyzeThemeJson(document), [document]);
  const familyGroups = useMemo(
    () => groupFontFamilies(objectArray(document, ["settings", "typography", "fontFamilies"])),
    [document],
  );
  const [familyName, setFamilyName] = useState("");
  const [familyStack, setFamilyStack] = useState("");
  const [sizeName, setSizeName] = useState("");
  const [sizeValue, setSizeValue] = useState("");

  function write(path: string[], value: JsonValue) {
    update((current) => setPath(current, path, value));
  }

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4">
      <details open className="rounded-lg border">
        <summary className="cursor-pointer px-4 py-3 font-medium">Layout</summary>
        <div className="space-y-4 border-t px-4 py-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="contentSize">contentSize</Label>
              <Input
                id="contentSize"
                value={stringValue(document, ["settings", "layout", "contentSize"])}
                placeholder="620px"
                onChange={(event) => write(["settings", "layout", "contentSize"], event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="wideSize">wideSize</Label>
              <Input
                id="wideSize"
                value={stringValue(document, ["settings", "layout", "wideSize"])}
                placeholder="1100px"
                onChange={(event) => write(["settings", "layout", "wideSize"], event.target.value)}
              />
            </div>
          </div>
          <p className="text-sm text-muted-foreground">
            Calculated width difference:{" "}
            <span className="font-medium text-foreground">
              {analysis.layout.widthDifferencePx ?? "n/a"} px
            </span>
            . This is a derived value, not necessarily the theme&apos;s CSS gutter.
          </p>
        </div>
      </details>

      <details open className="rounded-lg border">
        <summary className="cursor-pointer px-4 py-3 font-medium">Typography</summary>
        <div className="space-y-5 border-t px-4 py-4">
          <div className="space-y-2">
            <p className="text-sm font-medium">Font families</p>
            {/* Every row shares one template, including a reserved track for the
                Add button, so the columns line up whether or not a row has one. */}
            <div className="hidden gap-2 text-xs font-medium text-muted-foreground sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_minmax(0,2.5fr)_5rem]">
              <span>Name</span>
              <span>Slug</span>
              <span>Font family</span>
              <span />
            </div>
            {familyGroups.map((group, row) => (
              <div
                key={group.indexes[0]}
                className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_minmax(0,2.5fr)_5rem]"
              >
                <Input
                  aria-label={`Font family ${row + 1} name`}
                  value={group.name}
                  placeholder="Name"
                  onChange={(event) => {
                    const list = objectArray(document, ["settings", "typography", "fontFamilies"]);
                    const primary = group.indexes[0];
                    list[primary] = { ...list[primary], name: event.target.value };
                    write(["settings", "typography", "fontFamilies"], list);
                  }}
                />
                <p className="self-center truncate font-mono text-xs text-muted-foreground">
                  {group.slugs.length > 0 ? group.slugs.join(", ") : "—"}
                </p>
                <Input
                  aria-label={`Font family ${row + 1} stack`}
                  value={group.fontFamily}
                  placeholder="system-ui, sans-serif"
                  onChange={(event) => {
                    // Aliases share the stack, so editing it keeps them together.
                    const list = objectArray(document, ["settings", "typography", "fontFamilies"]);
                    for (const index of group.indexes) {
                      list[index] = { ...list[index], fontFamily: event.target.value };
                    }
                    write(["settings", "typography", "fontFamilies"], list);
                  }}
                />
                <span aria-hidden="true" />
              </div>
            ))}
            <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_minmax(0,2.5fr)_5rem]">
              <Input
                aria-label="New font family name"
                value={familyName}
                onChange={(event) => setFamilyName(event.target.value)}
                placeholder="Name"
              />
              <p className="self-center truncate font-mono text-xs text-muted-foreground">
                {familyName.trim() ? slugify(familyName) : "—"}
              </p>
              <Input
                aria-label="New font family stack"
                value={familyStack}
                onChange={(event) => setFamilyStack(event.target.value)}
                placeholder="system-ui, sans-serif"
              />
              <Button
                className="justify-self-end"
                type="button"
                onClick={() => {
                  if (!familyName.trim() || !familyStack.trim()) return;
                  const list = objectArray(document, ["settings", "typography", "fontFamilies"]);
                  write(["settings", "typography", "fontFamilies"], [
                    ...list,
                    {
                      name: familyName.trim(),
                      slug: slugify(familyName),
                      fontFamily: familyStack.trim(),
                    },
                  ]);
                  setFamilyName("");
                  setFamilyStack("");
                }}
              >
                Add
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-medium">Font sizes</p>
            {objectArray(document, ["settings", "typography", "fontSizes"]).map((size, index) => (
              <div key={index} className="grid gap-2 sm:grid-cols-2">
                <Input
                  aria-label={`Font size ${index + 1} name`}
                  value={typeof size.name === "string" ? size.name : ""}
                  onChange={(event) => {
                    const list = objectArray(document, ["settings", "typography", "fontSizes"]);
                    list[index] = { ...size, name: event.target.value };
                    write(["settings", "typography", "fontSizes"], list);
                  }}
                />
                <Input
                  aria-label={`Font size ${index + 1} value`}
                  value={typeof size.size === "string" ? size.size : ""}
                  onChange={(event) => {
                    const list = objectArray(document, ["settings", "typography", "fontSizes"]);
                    list[index] = { ...size, size: event.target.value };
                    write(["settings", "typography", "fontSizes"], list);
                  }}
                />
              </div>
            ))}
            <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
              <Input
                aria-label="New font size name"
                value={sizeName}
                onChange={(event) => setSizeName(event.target.value)}
                placeholder="Large"
              />
              <Input
                aria-label="New font size value"
                value={sizeValue}
                onChange={(event) => setSizeValue(event.target.value)}
                placeholder="1.5rem"
              />
              <Button
                type="button"
                onClick={() => {
                  if (!sizeName.trim() || !sizeValue.trim()) return;
                  const list = objectArray(document, ["settings", "typography", "fontSizes"]);
                  write(["settings", "typography", "fontSizes"], [
                    ...list,
                    {
                      name: sizeName.trim(),
                      slug: sizeName.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-"),
                      size: sizeValue.trim(),
                    },
                  ]);
                  setSizeName("");
                  setSizeValue("");
                }}
              >
                Add
              </Button>
            </div>
          </div>
        </div>
      </details>

      <details open className="rounded-lg border">
        <summary className="cursor-pointer px-4 py-3 font-medium">Spacing and other settings</summary>
        <div className="border-t px-4 py-4 text-sm text-muted-foreground">
          {analysis.spacing.presetCount} spacing presets detected. Unknown properties are preserved in the JSON document.
        </div>
      </details>
    </div>
  );
}

"use client";

import { useMemo, useState } from "react";
import {
  analyzeThemeJson,
  getPath,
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

export function SettingsTab({
  document,
  update,
}: {
  document: ThemeDocument;
  update: UpdateFn;
}) {
  const analysis = useMemo(() => analyzeThemeJson(document), [document]);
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

      <details className="rounded-lg border">
        <summary className="cursor-pointer px-4 py-3 font-medium">Typography</summary>
        <div className="space-y-5 border-t px-4 py-4">
          <div className="space-y-2">
            <p className="text-sm font-medium">Font families</p>
            {objectArray(document, ["settings", "typography", "fontFamilies"]).map((family, index) => (
              <div key={index} className="grid gap-2 sm:grid-cols-2">
                <Input
                  aria-label={`Font family ${index + 1} name`}
                  value={typeof family.name === "string" ? family.name : ""}
                  onChange={(event) => {
                    const list = objectArray(document, ["settings", "typography", "fontFamilies"]);
                    list[index] = { ...family, name: event.target.value };
                    write(["settings", "typography", "fontFamilies"], list);
                  }}
                />
                <Input
                  aria-label={`Font family ${index + 1} stack`}
                  value={typeof family.fontFamily === "string" ? family.fontFamily : ""}
                  onChange={(event) => {
                    const list = objectArray(document, ["settings", "typography", "fontFamilies"]);
                    list[index] = { ...family, fontFamily: event.target.value };
                    write(["settings", "typography", "fontFamilies"], list);
                  }}
                />
              </div>
            ))}
            <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
              <Input
                aria-label="New font family name"
                value={familyName}
                onChange={(event) => setFamilyName(event.target.value)}
                placeholder="Name"
              />
              <Input
                aria-label="New font family stack"
                value={familyStack}
                onChange={(event) => setFamilyStack(event.target.value)}
                placeholder="system-ui, sans-serif"
              />
              <Button
                type="button"
                onClick={() => {
                  if (!familyName.trim() || !familyStack.trim()) return;
                  const list = objectArray(document, ["settings", "typography", "fontFamilies"]);
                  write(["settings", "typography", "fontFamilies"], [
                    ...list,
                    {
                      name: familyName.trim(),
                      slug: familyName.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-"),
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

      <details className="rounded-lg border">
        <summary className="cursor-pointer px-4 py-3 font-medium">Spacing and other settings</summary>
        <div className="border-t px-4 py-4 text-sm text-muted-foreground">
          {analysis.spacing.presetCount} spacing presets detected. Unknown properties are preserved in the JSON document.
        </div>
      </details>
    </div>
  );
}

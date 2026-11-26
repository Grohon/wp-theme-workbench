"use client";

import { useState } from "react";
import { parseThemeJson, type ThemeDocument } from "@/lib/domain/theme-json";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type UpdateFn = (mutate: (document: ThemeDocument) => ThemeDocument) => void;

export function JsonTab({
  projectName,
  themeDocument,
  update,
}: {
  projectName: string;
  themeDocument: ThemeDocument;
  update: UpdateFn;
}) {
  const [text, setText] = useState(() => JSON.stringify(themeDocument, null, 2));
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);

  function onTextChange(value: string) {
    setText(value);
    const parsed = parseThemeJson(value);
    if (parsed.ok) {
      setError(null);
      update(() => parsed.document);
    } else {
      setError(`${parsed.error.message} (line ${parsed.error.line}, column ${parsed.error.column})`);
    }
  }

  function format() {
    const parsed = parseThemeJson(text);
    if (!parsed.ok) {
      setError(`Cannot format: ${parsed.error.message}`);
      return;
    }
    const formatted = JSON.stringify(parsed.document, null, 2);
    setText(formatted);
    setError(null);
  }

  function download() {
    const blob = new Blob([text], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${projectName.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="mx-auto w-full max-w-4xl space-y-3">
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={format}>Format</Button>
        <Button type="button" variant="outline" size="sm" onClick={() => void navigator.clipboard.writeText(text)}>
          Copy
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={download}>Download</Button>
        <Input
          aria-label="Search in JSON"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Find in JSON"
          className="max-w-56"
        />
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <textarea
        aria-label="theme.json source"
        value={text}
        onChange={(event) => onTextChange(event.target.value)}
        spellCheck={false}
        className="h-[60vh] w-full rounded-lg border bg-background p-4 font-mono text-xs leading-relaxed outline-none focus:ring-2 focus:ring-ring/40"
      />
      <p className="text-xs text-muted-foreground">
        Valid JSON is applied to the shared document immediately. Unknown properties are preserved.
      </p>
    </div>
  );
}

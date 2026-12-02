"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { json } from "@codemirror/lang-json";
import { search, searchKeymap } from "@codemirror/search";
import { EditorView, keymap } from "@codemirror/view";
import { githubDark, githubLight } from "@uiw/codemirror-theme-github";
import { parseThemeJson, type ThemeDocument } from "@/lib/domain/theme-json";
import { useIsDark } from "@/hooks/use-appearance";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

const CodeMirror = dynamic(() => import("@uiw/react-codemirror"), {
  ssr: false,
  loading: () => (
    <div className="h-[60vh] w-full space-y-3 rounded-lg border bg-muted/30 p-4" role="status" aria-label="Loading JSON editor">
      {Array.from({ length: 12 }).map((_, index) => (
        <Skeleton key={index} className="h-3" style={{ width: `${35 + ((index * 13) % 55)}%` }} />
      ))}
    </div>
  ),
});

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
  const [error, setError] = useState<string | null>(null);
  const isDark = useIsDark();
  // Tracks the document produced by this editor so undo, redo, and revision
  // restore can resync the text without overwriting in-progress typing.
  const localDocumentRef = useRef<ThemeDocument | null>(null);
  const parseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const extensions = useMemo(
    () => [json(), search({ top: true }), keymap.of(searchKeymap), EditorView.lineWrapping],
    [],
  );

  useEffect(() => {
    if (parseTimer.current) clearTimeout(parseTimer.current);
    if (localDocumentRef.current === themeDocument) {
      localDocumentRef.current = null;
      return;
    }
    setText(JSON.stringify(themeDocument, null, 2));
    setError(null);
  }, [themeDocument]);

  useEffect(
    () => () => {
      if (parseTimer.current) clearTimeout(parseTimer.current);
    },
    [],
  );

  function onTextChange(value: string) {
    setText(value);
    setError(null);
    if (parseTimer.current) clearTimeout(parseTimer.current);
    // Parse off the keystroke path; valid edits still apply immediately after
    // a short pause, while undo/redo and error reporting keep working.
    parseTimer.current = setTimeout(() => {
      const parsed = parseThemeJson(value);
      if (parsed.ok) {
        localDocumentRef.current = parsed.document;
        update(() => parsed.document);
      } else {
        setError(`${parsed.error.message} (line ${parsed.error.line}, column ${parsed.error.column})`);
      }
    }, 200);
  }

  function format() {
    if (parseTimer.current) clearTimeout(parseTimer.current);
    const parsed = parseThemeJson(text);
    if (!parsed.ok) {
      setError(`Cannot format: ${parsed.error.message}`);
      return;
    }
    const formatted = JSON.stringify(parsed.document, null, 2);
    setText(formatted);
    localDocumentRef.current = parsed.document;
    setError(null);
  }

  async function importFile(file: File) {
    // A pending parse would otherwise apply the previous editor contents after
    // the imported document has already replaced them.
    if (parseTimer.current) {
      clearTimeout(parseTimer.current);
      parseTimer.current = null;
    }

    let raw: string;
    try {
      raw = await file.text();
    } catch {
      setError(`Cannot read ${file.name}.`);
      return;
    }

    const parsed = parseThemeJson(raw);
    if (!parsed.ok) {
      setError(
        `Cannot import ${file.name}: ${parsed.error.message} (line ${parsed.error.line}, column ${parsed.error.column})`,
      );
      return;
    }

    setText(JSON.stringify(parsed.document, null, 2));
    localDocumentRef.current = parsed.document;
    setError(null);
    update(() => parsed.document);
  }

  function download() {
    const blob = new Blob([text], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = window.document.createElement("a");
    anchor.href = url;
    anchor.download = `${projectName.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="mx-auto w-full max-w-4xl space-y-3">
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => fileInputRef.current?.click()}>
          Import
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            // Reset so choosing the same file again still fires a change event.
            event.target.value = "";
            if (file) void importFile(file);
          }}
        />
        <Button type="button" variant="outline" size="sm" onClick={format}>Format</Button>
        <Button type="button" variant="outline" size="sm" onClick={() => void navigator.clipboard.writeText(text)}>
          Copy
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={download}>Download</Button>
        <span className="self-center text-xs text-muted-foreground">
          Press <kbd className="rounded border px-1">Ctrl/Cmd + F</kbd> to search in JSON.
        </span>
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <div className="overflow-hidden rounded-lg border">
        <CodeMirror
          value={text}
          onChange={onTextChange}
          onBlur={() => {
            if (parseTimer.current) {
              clearTimeout(parseTimer.current);
              parseTimer.current = null;
              const parsed = parseThemeJson(text);
              if (parsed.ok) {
                localDocumentRef.current = parsed.document;
                update(() => parsed.document);
              }
            }
          }}
          extensions={extensions}
          theme={isDark ? githubDark : githubLight}
          height="60vh"
          basicSetup={{ foldGutter: true, highlightActiveLine: true, autocompletion: true }}
        />
      </div>
      <p className="text-xs text-muted-foreground">
        Valid JSON is applied to the shared document immediately. Unknown properties are preserved.
        Importing a file replaces the document and can be undone.
      </p>
    </div>
  );
}

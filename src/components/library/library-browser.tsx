"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

type ColorRecord = {
  hex: string;
  name: string;
  slug: string;
  naming_type: string;
  aliases: string[];
  review_status: string;
};

type Decision = {
  hex: string;
  name: string;
  slug: string;
  naming_type: string;
  source: string;
  review_status?: string;
};

const HEX_QUERY = /^#?[0-9a-f]{3}(?:[0-9a-f]{3})?$/i;

export function LibraryBrowser() {
  const [query, setQuery] = useState("");
  const [colors, setColors] = useState<ColorRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [suggestion, setSuggestion] = useState<{ query: string; decision: Decision } | null>(null);
  const [suggestingQuery, setSuggestingQuery] = useState<string | null>(null);
  const [suggestError, setSuggestError] = useState<{ query: string; message: string } | null>(null);
  const [adding, setAdding] = useState(false);
  const requestRef = useRef(0);

  const fetchColors = useCallback(async (value: string, requestId: number) => {
    const params = new URLSearchParams();
    if (value) params.set("q", value);
    const response = await fetch(`/api/library/colors?${params.toString()}`);
    const payload = (await response.json()) as { colors?: ColorRecord[]; error?: string };
    if (requestId !== requestRef.current) return null;
    if (!response.ok || payload.error) {
      setError(payload.error ?? "Could not load colors.");
      setColors([]);
      return null;
    }
    const found = payload.colors ?? [];
    setColors(found);
    setError(null);
    return found;
  }, []);

  const fetchSuggestion = useCallback(async (value: string, requestId: number) => {
    const response = await fetch("/api/colors/identify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hex: value, preview: true }),
    });
    const payload = (await response.json()) as { decision?: Decision; error?: string };
    if (requestId !== requestRef.current) return null;
    if (!response.ok || !payload.decision) {
      setSuggestError({ query: value, message: payload.error ?? "Could not suggest a name." });
      return null;
    }
    setSuggestError(null);
    return payload.decision;
  }, []);

  useEffect(() => {
    const requestId = ++requestRef.current;
    const value = query.trim();

    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const found = await fetchColors(value, requestId);
          if (requestId !== requestRef.current || found === null || found.length > 0) return;
          if (!HEX_QUERY.test(value)) return;
          setSuggestingQuery(value);
          const preview = await fetchSuggestion(value, requestId);
          if (requestId === requestRef.current && preview) {
            setSuggestion({ query: value, decision: preview });
          }
        } catch {
          if (requestId === requestRef.current) setError("Could not load colors.");
        } finally {
          if (requestId === requestRef.current) setSuggestingQuery(null);
        }
      })();
    }, 200);

    return () => window.clearTimeout(timer);
  }, [query, fetchColors, fetchSuggestion]);

  async function addToLibrary() {
    if (!suggestion) return;
    setAdding(true);
    try {
      const response = await fetch("/api/colors/identify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hex: suggestion.decision.hex }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok || payload.error) {
        setError(payload.error ?? "Could not add color to the library.");
        return;
      }
      const requestId = ++requestRef.current;
      setSuggestion(null);
      setSuggestError(null);
      await fetchColors(query.trim(), requestId);
    } catch {
      setError("Could not add color to the library.");
    } finally {
      setAdding(false);
    }
  }

  const trimmedQuery = query.trim();
  const currentSuggestion = suggestion?.query === trimmedQuery ? suggestion.decision : null;
  const isSuggesting = suggestingQuery === trimmedQuery;
  const currentSuggestError =
    suggestError?.query === trimmedQuery ? suggestError.message : null;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5">
      <div className="flex flex-wrap gap-2">
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search name, slug, or HEX"
          className="max-w-sm"
        />
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {colors.length === 0 ? (
        <div className="space-y-3 rounded-lg border border-dashed px-4 py-6">
          {currentSuggestion ? (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <div
                  className="size-12 shrink-0 rounded-md border"
                  style={{ backgroundColor: currentSuggestion.hex }}
                />
                <div className="min-w-0">
                  <p className="font-medium">Not in your library yet</p>
                  <p className="text-sm text-muted-foreground">
                    Suggested name:{" "}
                    <span className="font-medium text-foreground">{currentSuggestion.name}</span> ·{" "}
                    <span className="font-mono">{currentSuggestion.hex}</span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Source: {currentSuggestion.source}
                    {currentSuggestion.review_status === "provisional" ? " · Needs review" : ""}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" onClick={() => void addToLibrary()} disabled={adding}>
                  {adding ? "Adding..." : "Add to library"}
                </Button>
                <Link
                  href={`/library/identify?hex=${encodeURIComponent(currentSuggestion.hex)}`}
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  Open identify page
                </Link>
              </div>
            </>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">
                {query.trim()
                  ? `No canonical color matches “${query.trim()}”.`
                  : "No colors found."}
              </p>
              {isSuggesting ? (
                <p className="text-xs text-muted-foreground">Suggesting a name...</p>
              ) : null}
              {currentSuggestError ? (
                <p className="text-sm text-destructive">{currentSuggestError}</p>
              ) : null}
              {HEX_QUERY.test(query.trim()) ? (
                <Link
                  href={`/library/identify?hex=${encodeURIComponent(query.trim())}`}
                  className="text-sm font-medium text-primary underline underline-offset-4"
                >
                  Suggest a name for this color
                </Link>
              ) : (
                <Link
                  href="/library/identify"
                  className="text-sm font-medium text-primary underline underline-offset-4"
                >
                  Name a color
                </Link>
              )}
            </>
          )}
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {colors.map((color) => (
            <Link
              key={color.hex}
              href={`/library/${encodeURIComponent(color.hex)}`}
              className="rounded-lg border p-3 transition hover:bg-muted"
            >
              <div className="h-16 rounded-md border" style={{ backgroundColor: color.hex }} />
              <p className="mt-3 font-medium">{color.name}</p>
              <p className="font-mono text-xs text-muted-foreground">{color.hex}</p>
              {color.review_status !== "approved" ? (
                <div className="mt-2 flex flex-wrap gap-1">
                  <Badge variant="secondary">{color.review_status}</Badge>
                </div>
              ) : null}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

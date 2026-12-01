"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";

type ColorRecord = {
  hex: string;
  name: string;
  slug: string;
  naming_type: string;
  aliases: string[];
};

type Decision = {
  hex: string;
  name: string;
  slug: string;
  naming_type: string;
  source: string;
};

const HEX_QUERY = /^#?[0-9a-f]{3}(?:[0-9a-f]{3})?$/i;

/** The library is small; keep it in memory so every keystroke filters instantly. */
let colorCache: ColorRecord[] | null = null;

export function LibraryBrowser() {
  const [query, setQuery] = useState("");
  const [allColors, setAllColors] = useState<ColorRecord[]>(colorCache ?? []);
  const [loadingColors, setLoadingColors] = useState(colorCache === null);
  const [error, setError] = useState<string | null>(null);
  const [suggestion, setSuggestion] = useState<{ query: string; decision: Decision } | null>(null);
  const [suggestingQuery, setSuggestingQuery] = useState<string | null>(null);
  const [suggestError, setSuggestError] = useState<{ query: string; message: string } | null>(null);
  const [adding, setAdding] = useState(false);
  const requestRef = useRef(0);
  const suggestTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (colorCache) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch("/api/library/colors", { signal: controller.signal });
        const payload = (await response.json()) as { colors?: ColorRecord[]; error?: string };
        if (!response.ok || payload.error) throw new Error(payload.error ?? "Could not load colors.");
        colorCache = payload.colors ?? [];
        setAllColors(colorCache);
        setError(null);
      } catch {
        if (!controller.signal.aborted) setError("Could not load colors.");
      } finally {
        if (!controller.signal.aborted) setLoadingColors(false);
      }
    })();
    return () => controller.abort();
  }, []);

  const trimmedQuery = query.trim();
  const normalizedQuery = trimmedQuery.toLowerCase();

  const colors = !normalizedQuery
    ? allColors
    : allColors.filter(
        (color) =>
          color.name.toLowerCase().includes(normalizedQuery) ||
          color.slug.toLowerCase().includes(normalizedQuery) ||
          color.hex.toLowerCase().includes(normalizedQuery.replace(/^#/, "")),
      );

  const needsSuggestion = HEX_QUERY.test(trimmedQuery) && colors.length === 0;

  useEffect(() => {
    if (!needsSuggestion) return;
    const requestId = ++requestRef.current;
    const controller = new AbortController();

    // Wait for a short pause before hitting the naming pipeline, then cancel
    // the in-flight request if the query changes again.
    suggestTimer.current = setTimeout(() => {
      void (async () => {
        try {
          const response = await fetch("/api/colors/identify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ hex: trimmedQuery, preview: true }),
            signal: controller.signal,
          });
          const payload = (await response.json()) as { decision?: Decision; error?: string };
          if (controller.signal.aborted || requestId !== requestRef.current) return;
          if (!response.ok || !payload.decision) {
            setSuggestError({ query: trimmedQuery, message: payload.error ?? "Could not suggest a name." });
            return;
          }
          setSuggestError(null);
          setSuggestion({ query: trimmedQuery, decision: payload.decision });
        } catch {
          if (!controller.signal.aborted && requestId === requestRef.current) {
            setSuggestError({ query: trimmedQuery, message: "Could not suggest a name." });
          }
        } finally {
          if (requestId === requestRef.current) setSuggestingQuery(null);
        }
      })();
    }, 250);

    return () => {
      if (suggestTimer.current) clearTimeout(suggestTimer.current);
      controller.abort();
    };
  }, [needsSuggestion, trimmedQuery]);

  function handleQueryChange(value: string) {
    setQuery(value);
    const next = value.trim();
    setSuggestion(null);
    setSuggestError(null);
    setSuggestingQuery(HEX_QUERY.test(next) ? next : null);
  }

  async function refreshColors() {
    const response = await fetch("/api/library/colors", { cache: "no-store" });
    const payload = (await response.json()) as { colors?: ColorRecord[]; error?: string };
    if (!response.ok || payload.error) throw new Error(payload.error ?? "Could not refresh library.");
    colorCache = payload.colors ?? [];
    setAllColors(colorCache);
  }

  async function addToLibrary() {
    if (!suggestion) return;
    setAdding(true);
    try {
      const response = await fetch("/api/colors/identify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hex: suggestion.decision.hex, addToLibrary: true }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok || payload.error) {
        setError(payload.error ?? "Could not add color to the library.");
        return;
      }
      requestRef.current += 1;
      setSuggestion(null);
      setSuggestError(null);
      setSuggestingQuery(null);
      await refreshColors();
      setError(null);
    } catch {
      setError("Could not add color to the library.");
    } finally {
      setAdding(false);
    }
  }

  const currentSuggestion = suggestion?.query === trimmedQuery ? suggestion.decision : null;
  const isSuggesting = suggestingQuery === trimmedQuery;
  const currentSuggestError = suggestError?.query === trimmedQuery ? suggestError.message : null;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5">
      <div className="flex flex-wrap gap-2">
        <Input
          value={query}
          onChange={(event) => handleQueryChange(event.target.value)}
          placeholder="Search name, slug, or HEX"
          className="max-w-sm"
          aria-label="Search colors"
        />
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      {loadingColors ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Loading colors">
          {Array.from({ length: 8 }).map((_, index) => (
            <div key={index} className="space-y-2 rounded-lg border p-3">
              <Skeleton className="h-16 w-full rounded-md" />
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-3 w-16" />
            </div>
          ))}
        </div>
      ) : colors.length === 0 ? (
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
                {trimmedQuery
                  ? `No canonical color matches “${trimmedQuery}”.`
                  : "No colors found."}
              </p>
              {isSuggesting ? (
                <p className="text-xs text-muted-foreground">Suggesting a name...</p>
              ) : null}
              {currentSuggestError ? (
                <p className="text-sm text-destructive">{currentSuggestError}</p>
              ) : null}
              {HEX_QUERY.test(trimmedQuery) ? (
                <Link
                  href={`/library/identify?hex=${encodeURIComponent(trimmedQuery)}`}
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
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

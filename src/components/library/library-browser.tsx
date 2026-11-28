"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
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

export function LibraryBrowser() {
  const [query, setQuery] = useState("");
  const [colors, setColors] = useState<ColorRecord[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams();
      if (query) params.set("q", query);
      void fetch(`/api/library/colors?${params.toString()}`)
        .then((response) => response.json())
        .then((payload: { colors?: ColorRecord[]; error?: string }) => {
          if (payload.error) setError(payload.error);
          else {
            setColors(payload.colors ?? []);
            setError(null);
          }
        })
        .catch(() => setError("Could not load colors."));
    }, 200);
    return () => window.clearTimeout(timer);
  }, [query]);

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
        <div className="space-y-2 rounded-lg border border-dashed px-4 py-6">
          <p className="text-sm text-muted-foreground">
            {query.trim()
              ? `No canonical color matches “${query.trim()}”.`
              : "No colors found."}
          </p>
          {/^#?[0-9a-f]{3}(?:[0-9a-f]{3})?$/i.test(query.trim()) ? (
            <Link
              href={`/library/identify?hex=${encodeURIComponent(query.trim())}`}
              className="text-sm font-medium text-primary underline underline-offset-4"
            >
              Suggest a name for this color
            </Link>
          ) : (
            <Link href="/library/identify" className="text-sm font-medium text-primary underline underline-offset-4">
              Name a color
            </Link>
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

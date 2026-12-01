"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { findSimilarColors, normalizeHex, type ColorCandidate } from "@/lib/domain/color";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function SimilarityExplorer({
  initialHex,
  colors,
}: {
  initialHex: string;
  colors: ColorCandidate[];
}) {
  const [hex, setHex] = useState(initialHex || "#3B82F6");
  const normalized = useMemo(() => normalizeHex(hex), [hex]);
  const similar = useMemo(
    () => (normalized.ok ? findSimilarColors(hex, colors, 16) : null),
    [hex, normalized.ok, colors],
  );

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5">
      <Card>
        <CardHeader>
          <CardTitle>Find related colors</CardTitle>
          <CardDescription>
            OKLab distance ranks perceptual neighbors from the canonical library.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-48 flex-1 space-y-2">
              <Label htmlFor="similar-hex">HEX value</Label>
              <Input
                id="similar-hex"
                value={hex}
                onChange={(event) => setHex(event.target.value)}
                placeholder="#3B82F6"
              />
            </div>
            {normalized.ok ? (
              <span
                className="size-10 rounded-md border"
                style={{ backgroundColor: normalized.hex }}
                aria-label={`Swatch for ${normalized.hex}`}
              />
            ) : null}
          </div>
          {!normalized.ok ? <p className="text-sm text-destructive">Enter a valid opaque HEX value.</p> : null}
          <p className="text-sm text-muted-foreground">
            Related colors are informational. Exact HEX identity stays authoritative and no colors are merged.
          </p>
        </CardContent>
      </Card>

      {similar && similar.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Related colors</CardTitle>
            <CardDescription>
              {similar.length} nearest records · distance in OKLab space
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {similar.map((item) => {
              const closeness = Math.max(4, Math.round((1 - Math.min(item.distance, 1)) * 100));
              return (
                <div key={item.hex} className="flex flex-wrap items-center gap-3 rounded-md border px-3 py-2">
                  <span
                    className="size-8 shrink-0 rounded-md border"
                    style={{ backgroundColor: item.hex }}
                    aria-hidden
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/library/${encodeURIComponent(item.hex)}`} className="font-medium hover:underline">
                        {item.name}
                      </Link>
                      <span className="font-mono text-xs text-muted-foreground">{item.hex}</span>
                    </div>
                    <div className="mt-1 flex items-center gap-2">
                      <span className="h-1.5 w-full max-w-48 overflow-hidden rounded-full bg-muted">
                        <span className="block h-full bg-primary" style={{ width: `${closeness}%` }} />
                      </span>
                      <span className="text-xs text-muted-foreground" data-tabular>
                        {item.distance.toFixed(3)}
                      </span>
                    </div>
                  </div>
                  <Badge variant="outline">distinct</Badge>
                  <Button type="button" size="xs" variant="outline" onClick={() => setHex(item.hex)}>
                    Use
                  </Button>
                </div>
              );
            })}
          </CardContent>
        </Card>
      ) : normalized.ok ? (
        <p className="text-sm text-muted-foreground">No other canonical colors to compare.</p>
      ) : null}
    </div>
  );
}

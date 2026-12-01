"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { slugify } from "@/lib/domain/color";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type Decision = {
  hex: string;
  name: string;
  slug: string;
  naming_type: string;
  source: string;
  confidence?: string;
  alternatives?: string[];
  evidence?: string;
};

type Identification = {
  decision: Decision;
  persisted: boolean;
};

export function IdentifyForm({
  initialHex = "",
  embedded = false,
  publicPreview = false,
}: {
  initialHex?: string;
  embedded?: boolean;
  publicPreview?: boolean;
}) {
  const [hex, setHex] = useState(initialHex);
  const [result, setResult] = useState<Identification | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (copiedTimer.current) clearTimeout(copiedTimer.current);
  }, []);

  async function requestIdentification(body: {
    hex: string;
    preview?: boolean;
    addToLibrary?: boolean;
  }) {
    const response = await fetch("/api/colors/identify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const payload = (await response.json()) as {
      decision?: Decision;
      persisted?: boolean;
      error?: string;
    };
    if (!response.ok || !payload.decision) {
      throw new Error(payload.error ?? "Identification failed.");
    }
    return { decision: payload.decision, persisted: payload.persisted ?? false };
  }

  async function identify() {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setResult(await requestIdentification({ hex, preview: true }));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Identification failed.");
    } finally {
      setBusy(false);
    }
  }

  async function addToLibrary() {
    if (!result || result.persisted) return;
    setAdding(true);
    setError(null);
    try {
      setResult(await requestIdentification({ hex: result.decision.hex, addToLibrary: true }));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not add color to the library.");
    } finally {
      setAdding(false);
    }
  }

  function chooseAlternative(name: string) {
    setResult((current) => {
      if (!current) return current;
      const previous = current.decision.name;
      const remaining = (current.decision.alternatives ?? []).filter(
        (alternative) => alternative !== name,
      );
      return {
        ...current,
        decision: {
          ...current.decision,
          name,
          slug: slugify(name),
          alternatives: [previous, ...remaining],
        },
      };
    });
  }

  async function copyValue(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopied(null), 1500);
    } catch {
      setError("Could not copy to the clipboard.");
    }
  }

  return (
    <div className={`mx-auto w-full space-y-5 ${embedded ? "max-w-none" : "max-w-2xl"}`}>
      <Card>
        {embedded ? null : (
          <CardHeader>
            <CardTitle>Identify a color</CardTitle>
            <CardDescription>
              Accepts shorthand and full HEX, with or without #. Identification is a preview; the color
              is only saved when you add it to the library.
            </CardDescription>
          </CardHeader>
        )}
        <CardContent className="space-y-4">
          <form
            className={embedded ? "flex flex-col gap-3 sm:flex-row sm:items-end" : "space-y-2"}
            onSubmit={(event) => {
              event.preventDefault();
              void identify();
            }}
          >
            <div className="flex-1 space-y-2">
              <Label htmlFor={embedded ? "dashboard-hex" : "hex"}>HEX value</Label>
              <Input
                id={embedded ? "dashboard-hex" : "hex"}
                value={hex}
                onChange={(event) => setHex(event.target.value)}
                placeholder="#123456"
              />
            </div>
            <Button type="submit" disabled={busy}>
              {busy ? "Identifying..." : "Identify"}
            </Button>
          </form>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
        </CardContent>
      </Card>

      {result ? (
        <Card>
          <CardHeader>
            <CardTitle>{result.decision.name}</CardTitle>
            <CardDescription>{result.decision.hex}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="h-24 rounded-md border" style={{ backgroundColor: result.decision.hex }} />
            <p className="text-sm">Slug: <span className="font-mono">{result.decision.slug}</span></p>
            <p className="text-sm">Naming type: {result.decision.naming_type}</p>
            <p className="text-sm">Source: {result.decision.source}</p>
            {result.decision.confidence ? (
              <p className="text-sm">Confidence: {result.decision.confidence}</p>
            ) : null}
            {result.decision.evidence ? (
              <p className="text-xs text-muted-foreground">{result.decision.evidence}</p>
            ) : null}
            {result.decision.alternatives && result.decision.alternatives.length > 0 ? (
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">
                  Alternatives — click one to use it as the name
                </p>
                <div className="flex flex-wrap gap-1">
                  {result.decision.alternatives.map((alternative, index) => (
                    <button
                      key={`${alternative}-${index}`}
                      type="button"
                      aria-label={`Use ${alternative} as the name`}
                      onClick={() => chooseAlternative(alternative)}
                      className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Badge variant="secondary">{alternative}</Badge>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void copyValue("name", result.decision.name)}
              >
                {copied === "name" ? "Copied" : "Copy Name"}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void copyValue("slug", result.decision.slug)}
              >
                {copied === "slug" ? "Copied" : "Copy Slug"}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  void copyValue(
                    "json",
                    JSON.stringify(
                      {
                        name: result.decision.name,
                        slug: result.decision.slug,
                        color: result.decision.hex.toLowerCase(),
                      },
                      null,
                      2,
                    ),
                  )
                }
              >
                {copied === "json" ? "Copied" : "Copy JSON"}
              </Button>
            </div>
            {result.persisted && !publicPreview ? (
              <>
                <p className="text-sm text-muted-foreground">Already in your library.</p>
                <Link href={`/library/${encodeURIComponent(result.decision.hex)}`} className="text-sm underline">
                  View color record
                </Link>
              </>
            ) : result.persisted ? (
              <div className="space-y-2 border-t pt-3">
                <p className="text-sm text-muted-foreground">
                  This color is already in the shared library.
                </p>
                <Link href="/login" className={buttonVariants({ size: "sm" })}>
                  Sign in to view it
                </Link>
              </div>
            ) : publicPreview ? (
              <div className="space-y-2 border-t pt-3">
                <p className="text-sm text-muted-foreground">
                  Sign in to save this color to your library.
                </p>
                <Link href="/login" className={buttonVariants({ size: "sm" })}>
                  Sign in to add
                </Link>
              </div>
            ) : (
              <div className="space-y-2 border-t pt-3">
                <p className="text-sm text-muted-foreground">
                  Not in your library yet. Add it if you want to keep this canonical record.
                </p>
                <Button type="button" size="sm" onClick={() => void addToLibrary()} disabled={adding}>
                  {adding ? "Adding..." : "Add to library"}
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

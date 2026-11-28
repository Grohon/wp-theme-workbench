"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type Decision = {
  hex: string;
  name: string;
  slug: string;
  naming_type: string;
  source: string;
  review_status?: string;
};

export function IdentifyForm({ initialHex = "" }: { initialHex?: string }) {
  const [hex, setHex] = useState(initialHex);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function identify() {
    setBusy(true);
    setError(null);
    setDecision(null);
    try {
      const response = await fetch("/api/colors/identify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hex }),
      });
      const payload = (await response.json()) as { decision?: Decision; error?: string };
      if (!response.ok || !payload.decision) {
        setError(payload.error ?? "Identification failed.");
        return;
      }
      setDecision(payload.decision);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-2xl space-y-5">
      <Card>
        <CardHeader>
          <CardTitle>Identify a color</CardTitle>
          <CardDescription>Accepts shorthand and full HEX, with or without #.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="hex">HEX value</Label>
            <Input
              id="hex"
              value={hex}
              onChange={(event) => setHex(event.target.value)}
              placeholder="#123456"
            />
          </div>
          <Button type="button" onClick={() => void identify()} disabled={busy}>
            {busy ? "Identifying..." : "Identify"}
          </Button>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
        </CardContent>
      </Card>

      {decision ? (
        <Card>
          <CardHeader>
            <CardTitle>{decision.name}</CardTitle>
            <CardDescription>{decision.hex}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="h-24 rounded-md border" style={{ backgroundColor: decision.hex }} />
            <p className="text-sm">Slug: <span className="font-mono">{decision.slug}</span></p>
            <p className="text-sm">Naming type: {decision.naming_type}</p>
            <p className="text-sm">Source: {decision.source}</p>
            <Link href={`/library/${encodeURIComponent(decision.hex)}`} className="text-sm underline">
              View color record
            </Link>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

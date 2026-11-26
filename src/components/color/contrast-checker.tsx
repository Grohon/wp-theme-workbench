"use client";

import { useState } from "react";
import {
  evaluateContrast,
  normalizeHex,
  suggestAccessibleForeground,
  targetRatio,
  type ContrastLevel,
} from "@/lib/domain/color";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type PaletteColor = { name: string; color: string };

function swatch(hex: string): string {
  const normalized = normalizeHex(hex);
  return normalized.ok ? normalized.hex : "transparent";
}

export function ContrastChecker({ palette = [] }: { palette?: PaletteColor[] }) {
  const [foreground, setForeground] = useState("#767676");
  const [background, setBackground] = useState("#FFFFFF");
  const [level, setLevel] = useState<ContrastLevel>("AA");
  const [largeText, setLargeText] = useState(false);

  const result = evaluateContrast(foreground, background);
  const target = targetRatio(level, largeText);
  const suggestion =
    result && result.ratio < target
      ? suggestAccessibleForeground(background, target, foreground)
      : null;

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5">
      <Card>
        <CardHeader>
          <CardTitle>Contrast checker</CardTitle>
          <CardDescription>WCAG 2 contrast ratios for solid color pairs.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="contrast-foreground">Foreground</Label>
              <div className="flex gap-2">
                <span className="h-8 w-8 rounded border" style={{ backgroundColor: swatch(foreground) }} />
                <Input
                  id="contrast-foreground"
                  value={foreground}
                  onChange={(event) => setForeground(event.target.value)}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="contrast-background">Background</Label>
              <div className="flex gap-2">
                <span className="h-8 w-8 rounded border" style={{ backgroundColor: swatch(background) }} />
                <Input
                  id="contrast-background"
                  value={background}
                  onChange={(event) => setBackground(event.target.value)}
                />
              </div>
            </div>
          </div>

          {palette.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {palette.map((color, index) => (
                <Button
                  key={`${color.name}-${index}`}
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => setForeground(color.color)}
                >
                  <span className="h-3 w-3 rounded border" style={{ backgroundColor: swatch(color.color) }} />
                  {color.name}
                </Button>
              ))}
            </div>
          ) : null}

          <div className="flex flex-wrap gap-2">
            {(["AA", "AAA"] as ContrastLevel[]).map((value) => (
              <Button
                key={value}
                type="button"
                size="sm"
                variant={level === value ? "default" : "outline"}
                onClick={() => setLevel(value)}
              >
                {value}
              </Button>
            ))}
            <Button
              type="button"
              size="sm"
              variant={largeText ? "default" : "outline"}
              onClick={() => setLargeText((value) => !value)}
            >
              Large text
            </Button>
          </div>
        </CardContent>
      </Card>

      {result ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-2xl">{result.ratio.toFixed(2)}:1</CardTitle>
            <CardDescription>Target for {level} {largeText ? "large" : "normal"} text: {target}:1</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Badge variant={result.aaNormal ? "default" : "destructive"}>AA normal</Badge>
              <Badge variant={result.aaLarge ? "default" : "destructive"}>AA large</Badge>
              <Badge variant={result.aaaNormal ? "default" : "destructive"}>AAA normal</Badge>
              <Badge variant={result.aaaLarge ? "default" : "destructive"}>AAA large</Badge>
            </div>
            <p className="text-sm text-muted-foreground">
              Large text means at least 24px, or 18.66px bold.
            </p>
            {suggestion ? (
              <div className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
                <span className="h-8 w-8 rounded border" style={{ backgroundColor: swatch(suggestion) }} />
                <div className="flex-1">
                  <p className="text-sm font-medium">Suggested foreground: {suggestion}</p>
                  <p className="text-xs text-muted-foreground">
                    Adjusts lightness only; hue and chroma are preserved.
                  </p>
                </div>
                <Button type="button" size="sm" onClick={() => setForeground(suggestion)}>
                  Use
                </Button>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : (
        <p className="text-sm text-destructive">Enter valid opaque HEX values.</p>
      )}
    </div>
  );
}

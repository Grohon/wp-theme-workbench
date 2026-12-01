"use client";

import { useState } from "react";
import Link from "next/link";
import type { ThemeAnalysis } from "@/lib/domain/theme-json";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

type AnalysisResponse = {
  analysis?: ThemeAnalysis;
  parseError?: { message: string; line: number; column: number };
  error?: string;
};

export function AnalyzeForm() {
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");
  const [source, setSource] = useState<"paste" | "url">("paste");
  const [result, setResult] = useState<AnalysisResponse | null>(null);
  const [busy, setBusy] = useState(false);

  async function analyze() {
    setBusy(true);
    setResult(null);
    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source, content: text, url }),
      });
      setResult((await response.json()) as AnalysisResponse);
    } catch {
      setResult({ error: "Analysis request failed." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <p className="text-sm text-muted-foreground">
        Need a project? <Link href="/import" className="underline">Import theme.json</Link>.
      </p>
      <Card>
        <CardHeader>
          <CardTitle>Analyze theme.json</CardTitle>
          <CardDescription>Inspect a document without creating a project.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              void analyze();
            }}
          >
          <div className="flex gap-2">
            <Button type="button" variant={source === "paste" ? "default" : "outline"} onClick={() => setSource("paste")}>
              Paste
            </Button>
            <Button type="button" variant={source === "url" ? "default" : "outline"} onClick={() => setSource("url")}>
              URL
            </Button>
          </div>
          {source === "paste" ? (
            <div className="space-y-2">
              <Label htmlFor="theme-json">JSON content</Label>
              <textarea
                id="theme-json"
                value={text}
                onChange={(event) => setText(event.target.value)}
                className="h-64 w-full rounded-lg border bg-background p-3 font-mono text-xs"
                placeholder="{ ... }"
              />
              <Input
                type="file"
                accept=".json,application/json"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  void file.text().then(setText);
                }}
              />
            </div>
          ) : (
            <div className="space-y-2">
              <Label htmlFor="theme-url">HTTPS URL</Label>
              <Input
                id="theme-url"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                placeholder="https://example.com/theme.json"
              />
            </div>
          )}
          <Button type="submit" disabled={busy}>
            {busy ? "Analyzing..." : "Analyze"}
          </Button>
          </form>
        </CardContent>
      </Card>

      {result?.error ? <p className="text-sm text-destructive">{result.error}</p> : null}
      {result?.parseError ? (
        <p className="text-sm text-destructive">
          {result.parseError.message} at line {result.parseError.line}, column {result.parseError.column}
        </p>
      ) : null}
      {result?.analysis ? (
        <Card>
          <CardHeader>
            <CardTitle>Analysis</CardTitle>
            <CardDescription>Schema version {result.analysis.schemaVersion ?? "not detected"}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <p>Content size: {result.analysis.layout.contentSize ?? "n/a"}</p>
            <p>Wide size: {result.analysis.layout.wideSize ?? "n/a"}</p>
            <p>Width difference: {result.analysis.layout.widthDifferencePx ?? "n/a"} px</p>
            <p>Solid colors: {result.analysis.colors.solidCount}</p>
            <p>Gradients: {result.analysis.colors.gradientCount}</p>
            <p>Duotone definitions: {result.analysis.colors.duotoneCount}</p>
            <p>Font families: {result.analysis.typography.fontFamilies}</p>
            <p>Font sizes: {result.analysis.typography.fontSizes}</p>
            <div className="sm:col-span-2">
              <p className="font-medium">Warnings</p>
              {result.analysis.warnings.length === 0 ? (
                <p className="text-sm text-muted-foreground">None.</p>
              ) : (
                <ul className="list-disc pl-5 text-sm text-muted-foreground">
                  {result.analysis.warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              )}
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

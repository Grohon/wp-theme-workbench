"use client";

import { useEffect, useState } from "react";
import { replaceThemeJson, type DiffEntry, type ThemeDocument } from "@/lib/domain/theme-json";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

type Revision = {
  id: string;
  kind: string;
  summary: string | null;
  created_at: string;
  document: ThemeDocument;
};

export function RevisionHistory({
  projectId,
  baseRevisionId,
  currentDocument,
  onRestored,
}: {
  projectId: string;
  baseRevisionId: string | null;
  currentDocument: ThemeDocument;
  onRestored: (document: ThemeDocument, revisionId: string) => void;
}) {
  const [revisions, setRevisions] = useState<Revision[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [compared, setCompared] = useState<{ id: string; diff: DiffEntry[] } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void fetch(`/api/projects/${projectId}/revisions`)
      .then((response) => response.json())
      .then((payload: { revisions?: Revision[]; error?: string }) => {
        if (payload.error) setError(payload.error);
        else setRevisions(payload.revisions ?? []);
      })
      .catch(() => setError("Could not load revisions."));
  }, [projectId]);

  function compare(revision: Revision) {
    const result = replaceThemeJson(currentDocument, revision.document);
    setCompared({ id: revision.id, diff: result.diff });
  }

  async function restore(revisionId: string) {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/projects/${projectId}/revisions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revisionId, baseRevisionId }),
      });
      const payload = (await response.json().catch(() => null)) as {
        document?: ThemeDocument;
        revisionId?: string;
        error?: string;
        warning?: string;
      } | null;
      if (!payload || !response.ok || !payload.document || !payload.revisionId) {
        setError(payload?.error ?? "Restore failed.");
        return;
      }
      onRestored(payload.document, payload.revisionId);
      if (payload.warning) setError(payload.warning);
    } catch {
      setError("Restore request failed. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="rounded-lg border">
      <summary className="cursor-pointer px-4 py-3 text-sm font-medium">Revision history</summary>
      <div className="space-y-2 border-t px-4 py-4">
        {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
        {revisions.map((revision) => (
          <div key={revision.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm">
            <div>
              <p>{revision.summary ?? revision.kind}</p>
              <p className="text-xs text-muted-foreground">
                {new Date(revision.created_at).toLocaleString()}
              </p>
            </div>
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => compare(revision)}
              >
                Compare
              </Button>
              <Button type="button" size="sm" disabled={busy} onClick={() => void restore(revision.id)}>
                Restore
              </Button>
            </div>
          </div>
        ))}

        {compared ? (
          <div className="space-y-2 rounded-md bg-muted/40 p-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium">
                Changes from revision {compared.id.slice(0, 8)}
              </p>
              <Button type="button" size="xs" variant="ghost" onClick={() => setCompared(null)}>
                Close
              </Button>
            </div>
            {compared.diff.length === 0 ? (
              <p className="text-sm text-muted-foreground">No differences.</p>
            ) : (
              compared.diff.map((entry, index) => (
                <div key={index} className="flex flex-wrap items-center gap-2 text-xs">
                  <Badge variant="outline">{entry.kind}</Badge>
                  <span className="font-mono">{entry.path}</span>
                  {entry.before !== undefined ? (
                    <span className="max-w-xs truncate text-muted-foreground">
                      before: {JSON.stringify(entry.before)}
                    </span>
                  ) : null}
                  {entry.after !== undefined ? (
                    <span className="max-w-xs truncate text-muted-foreground">
                      after: {JSON.stringify(entry.after)}
                    </span>
                  ) : null}
                </div>
              ))
            )}
          </div>
        ) : null}
      </div>
    </details>
  );
}

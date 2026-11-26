"use client";

import { useEffect, useState } from "react";
import type { ThemeDocument } from "@/lib/domain/theme-json";
import { Button } from "@/components/ui/button";

type Revision = {
  id: string;
  kind: string;
  summary: string | null;
  created_at: string;
};

export function RevisionHistory({
  projectId,
  baseRevisionId,
  onRestored,
}: {
  projectId: string;
  baseRevisionId: string | null;
  onRestored: (document: ThemeDocument, revisionId: string) => void;
}) {
  const [revisions, setRevisions] = useState<Revision[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetch(`/api/projects/${projectId}/revisions`)
      .then((response) => response.json())
      .then((payload: { revisions?: Revision[]; error?: string }) => {
        if (payload.error) setError(payload.error);
        else setRevisions(payload.revisions ?? []);
      })
      .catch(() => setError("Could not load revisions."));
  }, [projectId]);

  async function restore(revisionId: string) {
    const response = await fetch(`/api/projects/${projectId}/revisions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ revisionId, baseRevisionId }),
    });
    const payload = (await response.json()) as {
      document?: ThemeDocument;
      revisionId?: string;
      error?: string;
    };
    if (!response.ok || !payload.document || !payload.revisionId) {
      setError(payload.error ?? "Restore failed.");
      return;
    }
    onRestored(payload.document, payload.revisionId);
  }

  return (
    <details className="rounded-lg border">
      <summary className="cursor-pointer px-4 py-3 text-sm font-medium">Revision history</summary>
      <div className="space-y-2 border-t px-4 py-4">
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        {revisions.map((revision) => (
          <div key={revision.id} className="flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm">
            <div>
              <p>{revision.summary ?? revision.kind}</p>
              <p className="text-xs text-muted-foreground">
                {new Date(revision.created_at).toLocaleString()}
              </p>
            </div>
            <Button type="button" size="sm" variant="outline" onClick={() => void restore(revision.id)}>
              Restore
            </Button>
          </div>
        ))}
      </div>
    </details>
  );
}

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ThemeDocument } from "@/lib/domain/theme-json";

export type SaveStatus = "saved" | "unsaved" | "saving" | "error" | "conflict";

export type ConflictInfo = {
  updatedAt: string;
};

type State = {
  document: ThemeDocument;
  past: ThemeDocument[];
  future: ThemeDocument[];
  status: SaveStatus;
  error: string | null;
  conflict: ConflictInfo | null;
};

export function useProjectDocument({
  projectId,
  initialDocument,
  initialRevisionId,
}: {
  projectId: string;
  initialDocument: ThemeDocument;
  initialRevisionId: string | null;
}) {
  const [state, setState] = useState<State>({
    document: initialDocument,
    past: [],
    future: [],
    status: "saved",
    error: null,
    conflict: null,
  });
  const revisionIdRef = useRef(initialRevisionId);
  const documentRef = useRef(initialDocument);
  const savingRef = useRef(false);

  useEffect(() => {
    documentRef.current = state.document;
  }, [state.document]);

  const update = useCallback((mutate: (document: ThemeDocument) => ThemeDocument) => {
    setState((previous) => ({
      ...previous,
      document: mutate(previous.document),
      past: [...previous.past, previous.document].slice(-50),
      future: [],
      status: "unsaved",
      error: null,
      conflict: null,
    }));
  }, []);

  const undo = useCallback(() => {
    setState((previous) => {
      if (previous.past.length === 0) return previous;
      const last = previous.past[previous.past.length - 1];
      return {
        ...previous,
        document: last,
        past: previous.past.slice(0, -1),
        future: [previous.document, ...previous.future].slice(0, 50),
        status: "unsaved",
        conflict: null,
      };
    });
  }, []);

  const redo = useCallback(() => {
    setState((previous) => {
      if (previous.future.length === 0) return previous;
      const [next, ...rest] = previous.future;
      return {
        ...previous,
        document: next,
        past: [...previous.past, previous.document].slice(-50),
        future: rest,
        status: "unsaved",
        conflict: null,
      };
    });
  }, []);

  const saveNow = useCallback(async () => {
    if (savingRef.current || state.status === "saved") return;
    savingRef.current = true;
    const documentToSave = documentRef.current;
    setState((previous) => ({ ...previous, status: "saving", error: null }));

    try {
      const response = await fetch(`/api/projects/${projectId}/save`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          baseRevisionId: revisionIdRef.current,
          document: documentToSave,
        }),
      });
      const payload = (await response.json()) as {
        revisionId?: string;
        updatedAt?: string;
        error?: string;
      };

      if (response.status === 409) {
        setState((previous) => ({
          ...previous,
          status: "conflict",
          conflict: { updatedAt: payload.updatedAt ?? "" },
        }));
        return;
      }
      if (!response.ok || !payload.revisionId) {
        throw new Error(payload.error ?? "Save failed");
      }

      revisionIdRef.current = payload.revisionId;
      setState((previous) => ({
        ...previous,
        status: documentRef.current === documentToSave ? "saved" : "unsaved",
        conflict: null,
      }));
    } catch (error) {
      setState((previous) => ({
        ...previous,
        status: "error",
        error: error instanceof Error ? error.message : "Save failed",
      }));
    } finally {
      savingRef.current = false;
    }
  }, [projectId, state.status]);

  useEffect(() => {
    if (state.status !== "unsaved") return;
    const timer = window.setTimeout(() => {
      void saveNow();
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [state.status, saveNow]);

  const applyRemote = useCallback((document: ThemeDocument, revisionId: string) => {
    revisionIdRef.current = revisionId;
    documentRef.current = document;
    setState({
      document,
      past: [],
      future: [],
      status: "saved",
      error: null,
      conflict: null,
    });
  }, []);

  return {
    document: state.document,
    status: state.status,
    error: state.error,
    conflict: state.conflict,
    revisionId: revisionIdRef.current,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    update,
    undo,
    redo,
    saveNow,
    applyRemote,
  };
}

"use client";

import { useEffect, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type Appearance = "light" | "dark" | "system";
type Density = "compact" | "comfortable";

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function readStored(key: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  return window.localStorage.getItem(key) ?? fallback;
}

function writeStored(key: string, value: string) {
  window.localStorage.setItem(key, value);
  for (const listener of listeners) listener();
}

function useStoredValue(key: string, fallback: string): string {
  return useSyncExternalStore(
    subscribe,
    () => readStored(key, fallback),
    () => fallback,
  );
}

export function SettingsPanel() {
  const appearance = useStoredValue("appearance", "system") as Appearance;
  const density = useStoredValue("density", "comfortable") as Density;

  useEffect(() => {
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const dark = appearance === "dark" || (appearance === "system" && prefersDark);
    document.documentElement.classList.toggle("dark", dark);
    document.documentElement.setAttribute("data-density", density);
  }, [appearance, density]);

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5">
      <Card>
        <CardHeader>
          <CardTitle>Appearance</CardTitle>
          <CardDescription>Preferences are stored in this browser.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <p className="mb-2 text-sm font-medium">Theme</p>
            <div className="flex gap-2">
              {(["light", "dark", "system"] as Appearance[]).map((value) => (
                <Button
                  key={value}
                  type="button"
                  size="sm"
                  variant={appearance === value ? "default" : "outline"}
                  onClick={() => writeStored("appearance", value)}
                >
                  {value[0].toUpperCase() + value.slice(1)}
                </Button>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-2 text-sm font-medium">Density</p>
            <div className="flex gap-2">
              {(["comfortable", "compact"] as Density[]).map((value) => (
                <Button
                  key={value}
                  type="button"
                  size="sm"
                  variant={density === value ? "default" : "outline"}
                  onClick={() => writeStored("density", value)}
                >
                  {value[0].toUpperCase() + value.slice(1)}
                </Button>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Keyboard shortcuts</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          <p><kbd className="rounded border px-1">Ctrl/Cmd + K</kbd> — open command menu</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Privacy</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          All current projects contribute color-name observations to the shared naming intelligence.
          Private project names, folders, owners, and source JSON are never exposed to other users.
        </CardContent>
      </Card>
    </div>
  );
}

"use client";

import { useEffect, useSyncExternalStore } from "react";

export type Appearance = "light" | "dark" | "system";
export type Density = "compact" | "comfortable";

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const subscribeAppearance = subscribe;

function getDarkSnapshot() {
  return typeof document !== "undefined" && document.documentElement.classList.contains("dark");
}

function read(key: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  return window.localStorage.getItem(key) ?? fallback;
}

function write(key: string, value: string) {
  window.localStorage.setItem(key, value);
  for (const listener of listeners) listener();
}

export function useStoredPreference(key: string, fallback: string): string {
  return useSyncExternalStore(
    subscribe,
    () => read(key, fallback),
    () => fallback,
  );
}

export function useAppearance(): [Appearance, (value: Appearance) => void] {
  const stored = useStoredPreference("appearance", "system") as Appearance;
  const setAppearance = (value: Appearance) => write("appearance", value);
  return [stored, setAppearance];
}

export function useIsDark(): boolean {
  return useSyncExternalStore(
    subscribeAppearance,
    getDarkSnapshot,
    () => false,
  );
}

export function useDensity(): [Density, (value: Density) => void] {
  const stored = useStoredPreference("density", "comfortable") as Density;
  const setDensity = (value: Density) => write("density", value);
  return [stored, setDensity];
}

export function applyAppearance(appearance: Appearance, density: Density) {
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const dark = appearance === "dark" || (appearance === "system" && prefersDark);
  document.documentElement.classList.toggle("dark", dark);
  document.documentElement.setAttribute("data-density", density);
}

export function useApplyAppearance(
  appearance: Appearance,
  density: Density,
) {
  useEffect(() => {
    applyAppearance(appearance, density);
  }, [appearance, density]);
}

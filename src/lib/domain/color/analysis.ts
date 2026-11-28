import { oklch, parse } from "culori";
import { normalizeHex } from "./normalize";

export type ColorAnalysis = {
  hex: string;
  oklch: { l: number; c: number; h: number };
  family: string;
  isNeutral: boolean;
  isVeryLight: boolean;
  isVeryDark: boolean;
};

const HUE_FAMILIES: Array<{ max: number; name: string }> = [
  { max: 45, name: "Red" },
  { max: 85, name: "Orange" },
  { max: 130, name: "Yellow" },
  { max: 170, name: "Green" },
  { max: 215, name: "Teal" },
  { max: 290, name: "Blue" },
  { max: 345, name: "Violet" },
  { max: 360, name: "Rose" },
];

export function hueFamily(hue: number, chroma: number): string {
  if (chroma < 0.03) return "Neutral";
  return HUE_FAMILIES.find((entry) => hue < entry.max)?.name ?? "Blue";
}

/** Perceptual analysis backed by Culori. Deterministic for a given HEX. */
export function analyzeColor(input: string): ColorAnalysis | null {
  const normalized = normalizeHex(input);
  if (!normalized.ok) return null;
  const color = parse(normalized.hex);
  if (!color) return null;
  const converted = oklch(color);
  if (!converted) return null;

  const l = converted.l ?? 0;
  const c = converted.c ?? 0;
  const h = converted.h ?? 0;

  return {
    hex: normalized.hex,
    oklch: { l, c, h },
    family: hueFamily(h, c),
    isNeutral: c < 0.03,
    isVeryLight: l >= 0.9,
    isVeryDark: l <= 0.2,
  };
}

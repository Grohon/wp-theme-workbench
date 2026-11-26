import { normalizeHex } from "./normalize";
import { hexToOklch, oklchToHex } from "./oklch";

export type ContrastLevel = "AA" | "AAA";

export type ContrastResult = {
  ratio: number;
  aaNormal: boolean;
  aaLarge: boolean;
  aaaNormal: boolean;
  aaaLarge: boolean;
};

function srgbToLinear(channel: number): number {
  return channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(input: string): number | null {
  const normalized = normalizeHex(input);
  if (!normalized.ok) return null;
  const hex = normalized.hex.slice(1);
  const r = srgbToLinear(parseInt(hex.slice(0, 2), 16) / 255);
  const g = srgbToLinear(parseInt(hex.slice(2, 4), 16) / 255);
  const b = srgbToLinear(parseInt(hex.slice(4, 6), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(foreground: string, background: string): number | null {
  const first = relativeLuminance(foreground);
  const second = relativeLuminance(background);
  if (first === null || second === null) return null;
  const lighter = Math.max(first, second);
  const darker = Math.min(first, second);
  return (lighter + 0.05) / (darker + 0.05);
}

export function evaluateContrast(
  foreground: string,
  background: string,
): ContrastResult | null {
  const ratio = contrastRatio(foreground, background);
  if (ratio === null) return null;
  return {
    ratio,
    aaNormal: ratio >= 4.5,
    aaLarge: ratio >= 3,
    aaaNormal: ratio >= 7,
    aaaLarge: ratio >= 4.5,
  };
}

export function targetRatio(level: ContrastLevel, largeText: boolean): number {
  if (level === "AAA") return largeText ? 4.5 : 7;
  return largeText ? 3 : 4.5;
}

/** Adjusts OKLCH lightness only, preserving hue and chroma; never merges colors. */
export function suggestAccessibleForeground(
  background: string,
  target: number,
  preferred: string,
): string | null {
  const backgroundLuminance = relativeLuminance(background);
  if (backgroundLuminance === null) return null;

  const direction = backgroundLuminance > 0.5 ? -1 : 1;
  const base = hexToOklch(preferred) ?? hexToOklch(direction > 0 ? "#FFFFFF" : "#000000");
  if (!base) return null;

  for (let step = 0; step <= 25; step += 1) {
    const lightness = Math.max(0, Math.min(1, base.l + direction * step * 0.04));
    const candidate = oklchToHex({ ...base, l: lightness });
    const ratio = contrastRatio(candidate, background);
    if (ratio !== null && ratio >= target) return candidate;
  }

  return direction > 0 ? "#FFFFFF" : "#000000";
}

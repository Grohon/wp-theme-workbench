import { normalizeHex } from "./normalize";

export type Oklch = { l: number; c: number; h: number };

function srgbToLinear(channel: number): number {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
}

/** Converts a supported HEX color to OKLCH (L 0..1, C >=0, H 0..360). */
export function hexToOklch(input: string): Oklch | null {
  const normalized = normalizeHex(input);
  if (!normalized.ok) return null;

  const hex = normalized.hex.slice(1);
  const r = srgbToLinear(parseInt(hex.slice(0, 2), 16));
  const g = srgbToLinear(parseInt(hex.slice(2, 4), 16));
  const b = srgbToLinear(parseInt(hex.slice(4, 6), 16));

  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);

  const lightness = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bAxis = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;

  const chroma = Math.sqrt(a * a + bAxis * bAxis);
  let hue = (Math.atan2(bAxis, a) * 180) / Math.PI;
  if (hue < 0) hue += 360;

  return { l: lightness, c: chroma, h: hue };
}

export function perceptualDistance(a: Oklch, b: Oklch): number {
  const hueDelta = Math.min(Math.abs(a.h - b.h), 360 - Math.abs(a.h - b.h));
  return Math.hypot(a.l - b.l, a.c - b.c, (hueDelta / 180) * 0.5);
}

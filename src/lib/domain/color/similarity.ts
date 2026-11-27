import { hexToOklch, perceptualDistance } from "./oklch";
import { normalizeHex } from "./normalize";

export type ColorCandidate = {
  hex: string;
  name: string;
  slug?: string;
};

export type SimilarColor = ColorCandidate & {
  hex: string;
  distance: number;
};

/** Informational only: similar colors are never identity matches. */
export function findSimilarColors(
  input: string,
  candidates: ColorCandidate[],
  limit = 8,
): SimilarColor[] | null {
  const normalized = normalizeHex(input);
  if (!normalized.ok) return null;

  const target = hexToOklch(normalized.hex);
  if (!target) return null;

  const results: SimilarColor[] = [];
  const seen = new Set<string>();

  for (const candidate of candidates) {
    const candidateHex = normalizeHex(candidate.hex);
    if (!candidateHex.ok || candidateHex.hex === normalized.hex) continue;
    if (seen.has(candidateHex.hex)) continue;

    const color = hexToOklch(candidateHex.hex);
    if (!color) continue;

    seen.add(candidateHex.hex);
    results.push({
      ...candidate,
      hex: candidateHex.hex,
      distance: perceptualDistance(target, color),
    });
  }

  return results.sort((a, b) => a.distance - b.distance).slice(0, Math.max(0, limit));
}

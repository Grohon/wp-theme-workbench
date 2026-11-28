import { colornames } from "color-name-list";
import { colornames as curatedColornames } from "color-name-list/bestof";
import { differenceCiede2000 } from "culori";
import { analyzeColor, type ColorAnalysis } from "./analysis";
import { normalizeHex } from "./normalize";
import { slugify } from "./naming";

export type ReferenceMatch = {
  name: string;
  slug: string;
  hex: string;
  distance: number;
  curated: boolean;
};

type ReferenceEntry = {
  name: string;
  hex: string;
  analysis: ColorAnalysis;
  curated: boolean;
};

const difference = differenceCiede2000();
const curatedHexes = new Set(
  curatedColornames.map((entry) => entry.hex.trim().toUpperCase()),
);

/** Preprocess the bundled dataset once, indexed by family and lightness band. */
const index = (() => {
  const entries: ReferenceEntry[] = [];
  const buckets = new Map<string, ReferenceEntry[]>();

  for (const entry of colornames) {
    const normalized = normalizeHex(entry.hex);
    if (!normalized.ok) continue;
    const analysis = analyzeColor(normalized.hex);
    if (!analysis) continue;

    const reference: ReferenceEntry = {
      name: entry.name.trim(),
      hex: normalized.hex,
      analysis,
      curated: curatedHexes.has(normalized.hex),
    };
    entries.push(reference);
    const key = `${analysis.family}:${Math.floor(analysis.oklch.l * 10)}`;
    const bucket = buckets.get(key) ?? [];
    bucket.push(reference);
    buckets.set(key, bucket);
  }

  return { entries, buckets };
})();

const COLOR_WORDS = new Set(
  [
    "red", "orange", "yellow", "green", "teal", "blue", "violet", "rose", "gray", "grey",
    "silver", "black", "white", "pink", "purple", "brown", "cyan", "magenta", "navy", "olive",
    "lime", "maroon", "aqua", "fuchsia", "indigo", "lavender", "charcoal", "ivory", "cream",
    "beige", "tan", "khaki", "amber", "gold", "chocolate", "hazelnut", "sand", "stone", "slate",
    "steel", "ash", "smoke", "fog", "mist", "snow", "ink", "jet", "copper", "bronze", "rust",
    "coral", "salmon", "peach", "plum", "wine", "forest", "olive", "moss", "sea", "sky",
  ].map((word) => word.toLowerCase()),
);

const MODIFIER_WORDS = new Set(
  [
    "light", "pale", "soft", "muted", "dusty", "deep", "dark", "rich", "bright", "warm",
    "cool", "smoky", "vivid", "pastel", "off", "near", "very", "lighter", "darker",
  ].map((word) => word.toLowerCase()),
);

/** Rewards natural color vocabulary and penalizes opaque dataset names. */
function namePenalty(name: string): number {
  let penalty = 0;
  if (/\d/.test(name)) penalty += 10;
  if (/[-']/.test(name)) penalty += 3;
  if (name.length > 18) penalty += 2;

  const words = name.toLowerCase().split(/[^a-z]+/).filter(Boolean);
  if (words.length > 2) penalty += 3;
  const recognized =
    words.length > 0 &&
    words.every((word) => COLOR_WORDS.has(word) || MODIFIER_WORDS.has(word));
  if (recognized) penalty -= 6;
  else penalty += words.filter((word) => !COLOR_WORDS.has(word) && !MODIFIER_WORDS.has(word)).length * 6;

  return penalty;
}

/**
 * Finds perceptually close reference colors. Curated names and natural names
 * are preferred over the numerically closest match.
 */
export function findReferenceColors(input: string, limit = 5): ReferenceMatch[] {
  const normalized = normalizeHex(input);
  if (!normalized.ok) return [];
  const target = analyzeColor(normalized.hex);
  if (!target) return [];

  const band = Math.floor(target.oklch.l * 10);
  const candidates: ReferenceEntry[] = [];
  for (let offset = -1; offset <= 1; offset += 1) {
    const bucket = index.buckets.get(`${target.family}:${band + offset}`);
    if (bucket) candidates.push(...bucket);
  }
  if (candidates.length < 25) {
    for (const entry of index.entries) {
      if (Math.abs(entry.analysis.oklch.l - target.oklch.l) <= 0.12) candidates.push(entry);
    }
  }

  return candidates
    .map((entry) => {
      const distance = difference(target.hex, entry.hex);
      const score = distance + namePenalty(entry.name) - (entry.curated ? 2 : 0);
      return { entry, distance, score };
    })
    .sort((a, b) => a.score - b.score)
    .slice(0, limit)
    .map(({ entry, distance }) => ({
      name: entry.name,
      slug: slugify(entry.name),
      hex: entry.hex,
      distance: Math.round(distance * 100) / 100,
      curated: entry.curated,
    }));
}

/** Returns a usable reference name only when the match is close enough. */
export function bestReferenceName(input: string): ReferenceMatch | null {
  const [best] = findReferenceColors(input, 5);
  if (!best) return null;
  const limit = best.curated ? 7 : 4;
  return best.distance <= limit ? best : null;
}

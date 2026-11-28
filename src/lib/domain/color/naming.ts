import { normalizeHex } from "./normalize";
import { hexToOklch, type Oklch } from "./oklch";

export const NAMING_ALGORITHM_VERSION = "1.1.0";

export type NamingType = "standard" | "descriptive";

export type CanonicalRecord = {
  hex: string;
  name: string;
  slug: string;
  namingType: NamingType;
};

export type PrimaryEvidence = {
  projectId: string;
  name: string;
};

export type NamingDependencies = {
  findCanonical?: (hex: string) => CanonicalRecord | undefined;
  getEvidence?: (hex: string) => PrimaryEvidence[];
  getDictionary?: (hex: string) => Array<{ name: string; source: string }>;
  getExistingNames?: () => string[];
  findReference?: (hex: string) => { name: string; slug: string; hex: string } | null;
  getReferenceAlternatives?: (hex: string) => string[];
  getConsensusRules?: () => { minProjects: number; agreement: number };
};

export type NamingConfidence = "High" | "Medium" | "Low";

export type NamingDecision = {
  hex: string;
  name: string;
  slug: string;
  namingType: NamingType;
  algorithmVersion: string;
  reviewRequired: boolean;
  confidence: NamingConfidence;
  alternatives: string[];
  evidence: string;
  source: "canonical" | "learned" | "dictionary" | "reference" | "generated";
};

export type NamingResult =
  | { ok: true; decision: NamingDecision }
  | { ok: false; reason: "invalid" | "non-opaque"; message: string };

export const BUILTIN_DICTIONARY: Record<string, string> = {
  "#000000": "Black",
  "#FFFFFF": "White",
  "#FF0000": "Red",
  "#00FF00": "Lime",
  "#0000FF": "Blue",
  "#FFFF00": "Yellow",
  "#00FFFF": "Cyan",
  "#FF00FF": "Magenta",
  "#808080": "Gray",
  "#FFA500": "Orange",
  "#800080": "Purple",
  "#008080": "Teal",
  "#FFC0CB": "Pink",
  "#A52A2A": "Brown",
  "#000080": "Navy",
  "#808000": "Olive",
};

const FUNCTIONAL_NAMES = new Set(
  [
    "primary",
    "secondary",
    "tertiary",
    "accent",
    "background",
    "foreground",
    "main text",
    "text",
    "surface",
    "brand",
    "link",
    "border",
    "muted",
  ].map((name) => name.toLowerCase()),
);

/** Role labels such as "Primary" or "Brand Color" are not appearance-based names. */
export function isFunctionalName(name: string): boolean {
  const normalized = name
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/\s+color$/, "");
  return FUNCTIONAL_NAMES.has(normalized);
}

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** One project contributes at most one primary vote per HEX. */
export function consensusName(
  evidence: PrimaryEvidence[],
  rules: { minProjects: number; agreement: number } = { minProjects: 3, agreement: 0.75 },
): string | null {
  const valid = new Map<string, Map<string, number>>();

  for (const item of evidence) {
    const name = item.name.trim();
    if (!name || isFunctionalName(name)) continue;
    const key = name.toLowerCase();
    if (!valid.has(item.projectId)) valid.set(item.projectId, new Map());
    const projectVotes = valid.get(item.projectId)!;
    projectVotes.set(key, (projectVotes.get(key) ?? 0) + 1);
  }

  const counts = new Map<string, number>();
  const projectCount = valid.size;
  for (const projectVotes of valid.values()) {
    for (const [name] of projectVotes) {
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  }

  if (projectCount < rules.minProjects) return null;
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const [topName, topCount] = sorted[0];
  if (topCount / projectCount < rules.agreement) return null;

  for (const item of evidence) {
    if (item.name.trim().toLowerCase() === topName) return item.name.trim();
  }
  return topName;
}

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

export function descriptiveName(hex: string): string {
  const oklch = hexToOklch(hex);
  if (!oklch) return "Unnamed Color";

  if (oklch.c < 0.03) return achromaticName(oklch);

  const family = HUE_FAMILIES.find((entry) => oklch.h < entry.max)?.name ?? "Blue";
  const modifiers: string[] = [];

  if (oklch.l >= 0.82) modifiers.push("Light");
  else if (oklch.l < 0.42) modifiers.push("Deep");

  if (oklch.c < 0.055) modifiers.push("Muted");
  else if (oklch.c > 0.15) modifiers.push("Vivid");
  else if (oklch.l >= 0.82) modifiers.push("Soft");

  return [...modifiers, family].join(" ");
}

function achromaticName(oklch: Oklch): string {
  if (oklch.l >= 0.94) return "Off White";
  if (oklch.l >= 0.68) return "Light Gray";
  if (oklch.l >= 0.42) return "Gray";
  if (oklch.l >= 0.2) return "Graphite";
  return "Charcoal";
}

const QUALIFIERS = ["Warm", "Cool", "Soft", "Dusty", "Vivid", "Muted"];

/** Avoids collisions with natural qualifiers; never appends numbers. */
export function uniqueName(base: string, existingNames: string[]): string {
  const taken = new Set(existingNames.map((name) => name.toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;

  for (const qualifier of QUALIFIERS) {
    const candidate = `${qualifier} ${base}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
  return `${base} Variant`;
}

export function nameHex(input: string, deps: NamingDependencies = {}): NamingResult {
  const normalized = normalizeHex(input);
  if (!normalized.ok) {
    return { ok: false, reason: normalized.reason, message: normalized.message };
  }
  const hex = normalized.hex;

  const canonical = deps.findCanonical?.(hex);
  if (canonical) {
    return {
      ok: true,
      decision: {
        hex,
        name: canonical.name,
        slug: canonical.slug,
        namingType: canonical.namingType,
        algorithmVersion: NAMING_ALGORITHM_VERSION,
        reviewRequired: false,
        confidence: "High",
        alternatives: [],
        evidence: "Exact canonical HEX match",
        source: "canonical",
      },
    };
  }

  const evidence = deps.getEvidence?.(hex) ?? [];
  const learned = consensusName(evidence, deps.getConsensusRules?.());
  if (learned) {
    return {
      ok: true,
      decision: {
        hex,
        name: learned,
        slug: slugify(learned),
        namingType: "descriptive",
        algorithmVersion: NAMING_ALGORITHM_VERSION,
        reviewRequired: false,
        confidence: "High",
        alternatives: [],
        evidence: `Consensus from ${new Set(evidence.map((item) => item.projectId)).size} projects`,
        source: "learned",
      },
    };
  }

  const dictionary = deps.getDictionary?.(hex) ?? [];
  const standard = dictionary[0]?.name ?? BUILTIN_DICTIONARY[hex];
  if (standard) {
    return {
      ok: true,
      decision: {
        hex,
        name: standard,
        slug: slugify(standard),
        namingType: "standard",
        algorithmVersion: NAMING_ALGORITHM_VERSION,
        reviewRequired: false,
        confidence: "High",
        alternatives: dictionary.slice(1, 4).map((entry) => entry.name),
        evidence: "Exact standard color dictionary match",
        source: "dictionary",
      },
    };
  }

  const reference = deps.findReference?.(hex);
  if (reference) {
    return {
      ok: true,
      decision: {
        hex,
        name: reference.name,
        slug: reference.slug,
        namingType: "standard",
        algorithmVersion: NAMING_ALGORITHM_VERSION,
        reviewRequired: false,
        confidence: "Medium",
        alternatives: (deps.getReferenceAlternatives?.(hex) ?? [])
          .filter((name) => name.toLowerCase() !== reference.name.toLowerCase())
          .slice(0, 3),
        evidence: "Perceptual match to bundled reference vocabulary",
        source: "reference",
      },
    };
  }

  const existingNames = [
    ...dictionary.map((entry) => entry.name),
    ...(deps.getExistingNames?.() ?? []),
  ];
  const generated = uniqueName(descriptiveName(hex), existingNames);
  return {
    ok: true,
    decision: {
      hex,
      name: generated,
      slug: slugify(generated),
      namingType: "descriptive",
      algorithmVersion: NAMING_ALGORITHM_VERSION,
      reviewRequired: generated.endsWith(" Variant"),
      confidence: generated.endsWith(" Variant") ? "Low" : "Medium",
      alternatives: (deps.getReferenceAlternatives?.(hex) ?? []).slice(0, 3),
      evidence: "OKLCH-derived descriptive fallback",
      source: "generated",
    },
  };
}

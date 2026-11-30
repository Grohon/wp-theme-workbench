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
  /** Supplementary observations are diagnostic only and never vote. */
  isPrimary?: boolean;
  /** An abstaining primary row records disagreement, not a name. */
  conflict?: boolean;
};

export type NamingDependencies = {
  findCanonical?: (hex: string) => CanonicalRecord | undefined;
  getEvidence?: (hex: string) => PrimaryEvidence[];
  getDictionary?: (hex: string) => Array<{ name: string; source: string }>;
  getExistingNames?: () => string[];
  findReference?: (hex: string) => { name: string; slug: string; hex: string } | null;
  getReferenceAlternatives?: (hex: string) => string[];
  getConsensusRules?: () => { minProjects: number; agreement: number; autoApproveHigh?: boolean };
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

/** projectId -> lowercased name -> observed display casings, primary evidence only. */
function validPrimaryVotes(
  evidence: PrimaryEvidence[],
): Map<string, Map<string, Map<string, number>>> {
  const valid = new Map<string, Map<string, Map<string, number>>>();
  for (const item of evidence) {
    if (item.isPrimary === false || item.conflict) continue;
    const name = typeof item.name === "string" ? item.name.trim() : "";
    if (!name || isFunctionalName(name)) continue;
    const key = name.toLowerCase();
    if (!valid.has(item.projectId)) valid.set(item.projectId, new Map());
    const projectVotes = valid.get(item.projectId)!;
    if (!projectVotes.has(key)) projectVotes.set(key, new Map());
    const casings = projectVotes.get(key)!;
    casings.set(name, (casings.get(name) ?? 0) + 1);
  }
  return valid;
}

/** Number of projects eligible to vote: exactly one valid primary name each. */
export function eligiblePrimaryProjectCount(evidence: PrimaryEvidence[]): number {
  let count = 0;
  for (const projectVotes of validPrimaryVotes(evidence).values()) {
    if (projectVotes.size === 1) count += 1;
  }
  return count;
}

/**
 * One project contributes a vote only when it has exactly one valid PRIMARY name
 * for this exact, normalized HEX. Supplementary observations and abstaining
 * (conflicted) primary rows are excluded from both the votes and the denominator.
 */
export function consensusName(
  evidence: PrimaryEvidence[],
  rules: { minProjects: number; agreement: number; autoApproveHigh?: boolean } = {
    minProjects: 3,
    agreement: 0.75,
  },
): string | null {
  const valid = validPrimaryVotes(evidence);

  // A project with zero or several distinct primary names abstains entirely.
  const counts = new Map<string, number>();
  const displayCasings = new Map<string, Map<string, number>>();
  let projectCount = 0;
  for (const projectVotes of valid.values()) {
    if (projectVotes.size !== 1) continue;
    projectCount += 1;
    const [name, casings] = [...projectVotes.entries()][0];
    counts.set(name, (counts.get(name) ?? 0) + 1);
    if (!displayCasings.has(name)) displayCasings.set(name, new Map());
    const totals = displayCasings.get(name)!;
    for (const [casing, count] of casings) {
      totals.set(casing, (totals.get(casing) ?? 0) + count);
    }
  }

  if (projectCount < rules.minProjects) return null;
  const sorted = [...counts.entries()].sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
  );
  const [topName, topCount] = sorted[0];
  if (topCount / projectCount < rules.agreement) return null;

  // Deterministic display casing: most frequent spelling wins, with a stable
  // alphabetical tie-break so evidence order never changes the learned name.
  const casings = [...(displayCasings.get(topName)?.entries() ?? [])].sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
  );
  return casings[0]?.[0] ?? topName;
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
  const rules = deps.getConsensusRules?.();
  const learned = consensusName(evidence, rules);
  if (learned) {
    const autoApprove = rules?.autoApproveHigh !== false;
    return {
      ok: true,
      decision: {
        hex,
        name: learned,
        slug: slugify(learned),
        namingType: "descriptive",
        algorithmVersion: NAMING_ALGORITHM_VERSION,
        reviewRequired: !autoApprove,
        confidence: "High",
        alternatives: [],
        evidence: `Consensus from ${eligiblePrimaryProjectCount(evidence)} projects`,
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

import { getPath, isRecord, type JsonValue, type ThemeDocument } from "./json";

export type FontFamilySpec = {
  name: string;
  slug: string;
  /** Every slug sharing this stack, primary first. */
  slugs: string[];
  fontFamily: string;
};

/**
 * One rendered font family row. WordPress themes routinely repeat a stack with
 * only a slug (`sans`, `serif`) and no name; those are role aliases of the
 * named entry above them, not separate families.
 */
export type FontFamilyGroup = {
  name: string;
  fontFamily: string;
  slugs: string[];
  /** Positions in the source array, primary entry first. */
  indexes: number[];
};

export type FontSizeSpec = {
  name: string;
  slug: string;
  size: string;
};

export type FontWeightSpec = {
  name: string;
  slug: string;
  weight: string | number;
};

export type TypographySpec = {
  fontFamilies: FontFamilySpec[];
  fontSizes: FontSizeSpec[];
  fontWeights: FontWeightSpec[];
  lineHeightEnabled: boolean;
};

function arrayAt(document: ThemeDocument, path: string[]): JsonValue[] {
  const value = getPath(document, path);
  return Array.isArray(value) ? value : [];
}

function text(value: JsonValue | undefined): string {
  return typeof value === "string" ? value : "";
}

/** Font stacks are case-insensitive, so aliases are matched on a normalised form. */
function stackKey(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * Collapses nameless aliases onto the family that carries the name, matching on
 * the `fontFamily` stack. A nameless entry with no named counterpart keeps its
 * own row so nothing disappears from the UI.
 */
export function groupFontFamilies(entries: JsonValue[]): FontFamilyGroup[] {
  const records = entries.flatMap((entry, index) => (isRecord(entry) ? [{ entry, index }] : []));
  const rows: FontFamilyGroup[] = [];
  const byStack = new Map<string, FontFamilyGroup>();

  for (const { entry, index } of records) {
    const name = text(entry.name);
    if (!name) continue;
    const fontFamily = text(entry.fontFamily);
    const slug = text(entry.slug);
    const row: FontFamilyGroup = {
      name,
      fontFamily,
      slugs: slug ? [slug] : [],
      indexes: [index],
    };
    rows.push(row);
    const key = stackKey(fontFamily);
    // First named family wins, so later duplicates stay as their own rows.
    if (key && !byStack.has(key)) byStack.set(key, row);
  }

  const orphans: FontFamilyGroup[] = [];
  for (const { entry, index } of records) {
    if (text(entry.name)) continue;
    const fontFamily = text(entry.fontFamily);
    const slug = text(entry.slug);
    const match = byStack.get(stackKey(fontFamily));
    if (match) {
      if (slug && !match.slugs.includes(slug)) match.slugs.push(slug);
      match.indexes.push(index);
      continue;
    }
    orphans.push({
      name: "",
      fontFamily,
      slugs: slug ? [slug] : [],
      indexes: [index],
    });
  }

  return [...rows, ...orphans];
}

export function extractTypography(document: ThemeDocument): TypographySpec {
  const families = groupFontFamilies(
    arrayAt(document, ["settings", "typography", "fontFamilies"]),
  )
    .filter((row) => row.name || row.fontFamily)
    .map((row) => ({
      name: row.name,
      slug: row.slugs[0] ?? "",
      slugs: row.slugs,
      fontFamily: row.fontFamily,
    }));

  const sizes = arrayAt(document, ["settings", "typography", "fontSizes"])
    .filter(isRecord)
    .map((entry) => ({
      name: text(entry.name),
      slug: text(entry.slug),
      size: text(entry.size),
    }))
    .filter((entry) => entry.name || entry.size);

  const weights = arrayAt(document, ["settings", "typography", "fontWeights"])
    .filter(isRecord)
    .map((entry) => ({
      name: text(entry.name),
      slug: text(entry.slug),
      weight: typeof entry.weight === "number" ? entry.weight : text(entry.weight),
    }))
    .filter((entry) => entry.name || entry.weight !== "");

  return {
    fontFamilies: families,
    fontSizes: sizes,
    fontWeights: weights,
    lineHeightEnabled: getPath(document, ["settings", "typography", "lineHeight"]) === true,
  };
}

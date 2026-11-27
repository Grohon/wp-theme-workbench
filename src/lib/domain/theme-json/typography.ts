import { getPath, isRecord, type JsonValue, type ThemeDocument } from "./json";

export type FontFamilySpec = {
  name: string;
  slug: string;
  fontFamily: string;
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

export function extractTypography(document: ThemeDocument): TypographySpec {
  const families = arrayAt(document, ["settings", "typography", "fontFamilies"])
    .filter(isRecord)
    .map((entry) => ({
      name: text(entry.name),
      slug: text(entry.slug),
      fontFamily: text(entry.fontFamily),
    }))
    .filter((entry) => entry.name || entry.fontFamily);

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

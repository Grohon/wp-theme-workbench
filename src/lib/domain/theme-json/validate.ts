import { normalizeHex } from "../color/normalize";
import { getPath, isRecord, type JsonValue, type ThemeDocument } from "./json";

export type DiagnosticSeverity = "error" | "warning" | "info";

export type Diagnostic = {
  code: string;
  severity: DiagnosticSeverity;
  path: string;
  message: string;
};

const KNOWN_TOP_LEVEL = new Set([
  "$schema",
  "version",
  "settings",
  "styles",
  "templateParts",
  "patterns",
  "customTemplates",
  "title",
  "description",
]);

function arrayAt(document: ThemeDocument, path: string[]): JsonValue[] {
  const value = getPath(document, path);
  return Array.isArray(value) ? value : [];
}

function hasText(entry: Record<string, JsonValue>, key: string): boolean {
  return typeof entry[key] === "string" && entry[key].trim().length > 0;
}

function lengthLooksValid(value: JsonValue): boolean {
  return typeof value === "string" && /^-?\d+(?:\.\d+)?(px|rem|em|vw|vh|%)?$/i.test(value.trim());
}

function checkSlugs(
  path: string,
  entries: JsonValue[],
  diagnostics: Diagnostic[],
  extraKeys: string[] = [],
) {
  const slugs = new Map<string, number>();

  entries.forEach((entry, index) => {
    const label = `${path}[${index}]`;
    if (!isRecord(entry)) {
      diagnostics.push({
        code: "entry_not_object",
        severity: "warning",
        path: label,
        message: "Expected an object with name, slug, and value fields.",
      });
      return;
    }
    if (!hasText(entry, "name")) {
      diagnostics.push({
        code: "missing_name",
        severity: "warning",
        path: `${label}.name`,
        message: "Missing a display name.",
      });
    }
    if (!hasText(entry, "slug")) {
      diagnostics.push({
        code: "missing_slug",
        severity: "warning",
        path: `${label}.slug`,
        message: "Missing a stable slug.",
      });
    } else {
      const slug = String(entry.slug);
      slugs.set(slug, (slugs.get(slug) ?? 0) + 1);
    }
    for (const key of extraKeys) {
      if (!(key in entry)) {
        diagnostics.push({
          code: "missing_value",
          severity: "warning",
          path: `${label}.${key}`,
          message: `Missing ${key}.`,
        });
      }
    }
  });

  for (const [slug, count] of slugs) {
    if (count > 1) {
      diagnostics.push({
        code: "duplicate_slug",
        severity: "warning",
        path,
        message: `Slug "${slug}" appears ${count} times.`,
      });
    }
  }
}

export function validateThemeJson(document: ThemeDocument): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];

  for (const key of Object.keys(document)) {
    if (!KNOWN_TOP_LEVEL.has(key)) {
      diagnostics.push({
        code: "unknown_top_level",
        severity: "info",
        path: key,
        message: "Unrecognized top-level property. It is preserved but not interpreted.",
      });
    }
  }

  const version = getPath(document, ["version"]);
  if (version === undefined) {
    diagnostics.push({
      code: "missing_version",
      severity: "info",
      path: "version",
      message: "No schema version detected.",
    });
  } else if (typeof version !== "number") {
    diagnostics.push({
      code: "invalid_version",
      severity: "warning",
      path: "version",
      message: "Schema version should be a number.",
    });
  }

  for (const key of ["contentSize", "wideSize"]) {
    const value = getPath(document, ["settings", "layout", key]);
    if (value !== undefined && !lengthLooksValid(value)) {
      diagnostics.push({
        code: "invalid_length",
        severity: "warning",
        path: `settings.layout.${key}`,
        message: "Expected a CSS length such as 620px or 48rem.",
      });
    }
  }

  const palette = arrayAt(document, ["settings", "color", "palette"]);
  checkSlugs("settings.color.palette", palette, diagnostics, ["color"]);
  const hexCounts = new Map<string, number>();
  palette.forEach((entry, index) => {
    if (!isRecord(entry)) return;
    const normalized = normalizeHex(typeof entry.color === "string" ? entry.color : "");
    if (!normalized.ok) {
      diagnostics.push({
        code: "unsupported_color",
        severity: normalized.reason === "non-opaque" ? "info" : "warning",
        path: `settings.color.palette[${index}].color`,
        message: normalized.ok ? "" : normalized.message,
      });
      return;
    }
    hexCounts.set(normalized.hex, (hexCounts.get(normalized.hex) ?? 0) + 1);
  });
  for (const [hex, count] of hexCounts) {
    if (count > 1) {
      diagnostics.push({
        code: "duplicate_hex",
        severity: "warning",
        path: "settings.color.palette",
        message: `${hex} appears ${count} times.`,
      });
    }
  }

  checkSlugs("settings.color.gradients", arrayAt(document, ["settings", "color", "gradients"]), diagnostics, ["gradient"]);
  checkSlugs("settings.color.duotone", arrayAt(document, ["settings", "color", "duotone"]), diagnostics, ["colors"]);
  checkSlugs("settings.typography.fontFamilies", arrayAt(document, ["settings", "typography", "fontFamilies"]), diagnostics, ["fontFamily"]);
  checkSlugs("settings.typography.fontSizes", arrayAt(document, ["settings", "typography", "fontSizes"]), diagnostics, ["size"]);
  checkSlugs("settings.spacing.spacingSizes", arrayAt(document, ["settings", "spacing", "spacingSizes"]), diagnostics, ["size"]);

  const paletteSlugs = new Set(
    palette.filter(isRecord).map((entry) => String(entry.slug ?? "")).filter(Boolean),
  );

  function walk(value: JsonValue, path: string[]) {
    if (typeof value === "string") {
      const match = /^var:preset\|color\|([^|]+)$/.exec(value.trim());
      if (match && !paletteSlugs.has(match[1])) {
        diagnostics.push({
          code: "unresolved_preset",
          severity: "warning",
          path: path.join("."),
          message: `Preset color "${match[1]}" is not defined in the palette.`,
        });
      }
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((item, index) => walk(item, [...path, String(index)]));
      return;
    }
    if (isRecord(value)) {
      for (const [key, child] of Object.entries(value)) walk(child, [...path, key]);
    }
  }
  walk(document, []);

  return diagnostics;
}

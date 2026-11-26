import { getPath, isRecord, type JsonValue, type ThemeDocument } from "../theme-json/json";
import { normalizeHex } from "./normalize";

export type ObservationSource =
  | "palette"
  | "gradient"
  | "duotone"
  | "global_style"
  | "block_style"
  | "preset_reference"
  | "other";

export type ColorObservation = {
  hex: string;
  name: string | null;
  isPrimary: boolean;
  sourceKind: ObservationSource;
  sourcePath: string;
  raw: string;
};

const PRESET_PATTERN = /^var:preset\|color\|([^|]+)$/i;

function classifyPath(path: readonly string[]): ObservationSource {
  const [root, group, child] = path;
  if (root === "settings" && group === "color" && child === "gradients") return "gradient";
  if (root === "settings" && group === "color" && child === "duotone") return "duotone";
  if (root === "styles" && group === "blocks") return "block_style";
  if (root === "styles") return "global_style";
  return "other";
}

export function extractColorObservations(document: ThemeDocument): ColorObservation[] {
  const observations: ColorObservation[] = [];
  const palette = getPath(document, ["settings", "color", "palette"]);
  const paletteBySlug = new Map<string, { hex: string; name: string | null }>();

  if (Array.isArray(palette)) {
    palette.forEach((entry, index) => {
      if (!isRecord(entry) || typeof entry.color !== "string") return;
      const normalized = normalizeHex(entry.color);
      if (!normalized.ok) return;
      const name = typeof entry.name === "string" ? entry.name : null;
      const slug = typeof entry.slug === "string" ? entry.slug : null;
      if (slug) paletteBySlug.set(slug.toLowerCase(), { hex: normalized.hex, name });
      observations.push({
        hex: normalized.hex,
        name,
        isPrimary: name !== null,
        sourceKind: "palette",
        sourcePath: `settings.color.palette[${index}]`,
        raw: entry.color,
      });
    });
  }

  function walk(value: JsonValue, path: string[]) {
    if (typeof value === "string") {
      if (path.slice(0, 3).join(".") === "settings.color.palette") return;

      const preset = PRESET_PATTERN.exec(value.trim());
      if (preset) {
        const resolved = paletteBySlug.get(preset[1].toLowerCase());
        if (resolved) {
          observations.push({
            hex: resolved.hex,
            name: null,
            isPrimary: false,
            sourceKind: "preset_reference",
            sourcePath: path.join("."),
            raw: value,
          });
        }
        return;
      }

      const embeddedHex = /#[0-9a-f]{6}\b|#[0-9a-f]{3}\b/gi;
      let match: RegExpExecArray | null;
      while ((match = embeddedHex.exec(value)) !== null) {
        const normalized = normalizeHex(match[0]);
        if (!normalized.ok) continue;
        observations.push({
          hex: normalized.hex,
          name: null,
          isPrimary: false,
          sourceKind: classifyPath(path),
          sourcePath: path.join("."),
          raw: match[0],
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
  return observations;
}

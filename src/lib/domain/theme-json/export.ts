import { normalizeHex } from "../color/normalize";
import { getPath, isRecord, type JsonValue, type ThemeDocument } from "./json";

type PaletteEntry = { slug: string; name: string; color: string };

export type ExportFormat = "css" | "scss" | "tailwind" | "csv" | "json";

function palette(document: ThemeDocument): PaletteEntry[] {
  const value = getPath(document, ["settings", "color", "palette"]);
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord).flatMap((entry: Record<string, JsonValue>) => {
    if (typeof entry.color !== "string") return [];
    return [{
      slug: typeof entry.slug === "string" ? entry.slug : "",
      name: typeof entry.name === "string" ? entry.name : "",
      color: entry.color,
    }];
  });
}

export function exportPalette(document: ThemeDocument, format: ExportFormat): string {
  const entries = palette(document);

  if (format === "json") return JSON.stringify(entries, null, 2);

  if (format === "csv") {
    const rows = [["slug", "name", "hex"], ...entries.map((entry) => [entry.slug, entry.name, entry.color])];
    return rows.map((row) => row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(",")).join("\n");
  }

  if (format === "css") {
    const lines = entries.map((entry) => {
      const normalized = normalizeHex(entry.color);
      return `  --wp--preset--color--${entry.slug}: ${normalized.ok ? normalized.hex : entry.color};`;
    });
    return [":root {", ...lines, "}"].join("\n");
  }

  if (format === "scss") {
    return entries.map((entry) => `$${entry.slug}: ${entry.color};`).join("\n");
  }

  const lines = entries.map((entry) => `      ${entry.slug}: '${entry.color}',`);
  return ["theme.extend.colors: {", ...lines, "}"].join("\n");
}

export type NormalizeResult =
  | { ok: true; hex: string }
  | { ok: false; reason: "invalid" | "non-opaque"; message: string };

/** Normalizes shorthand/full HEX to uppercase six-digit form with a leading #. */
export function normalizeHex(input: string): NormalizeResult {
  const value = input.trim();
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(value);

  if (!match) {
    return { ok: false, reason: "invalid", message: "Not a supported HEX value" };
  }

  const digits = match[1];
  if (digits.length === 8) {
    return {
      ok: false,
      reason: "non-opaque",
      message: "Eight-digit HEX includes alpha and is not a canonical identity",
    };
  }

  const full =
    digits.length === 3
      ? digits
          .split("")
          .map((character) => character + character)
          .join("")
      : digits;

  return { ok: true, hex: `#${full.toUpperCase()}` };
}

export function isRecognizedCssColor(value: string): boolean {
  const trimmed = value.trim();
  return normalizeHex(trimmed).ok || /^(rgb|rgba|hsl|hsla)\(/i.test(trimmed);
}

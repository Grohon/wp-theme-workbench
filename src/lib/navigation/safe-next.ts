/** Resolve an auth `next` parameter to a local path only. */
export function safeNextPath(value: string | null | undefined): string {
  if (!value || !value.startsWith("/")) return "/dashboard";
  // `//host` and `/\host` are protocol-relative URLs in browsers.
  if (value.startsWith("//") || value.startsWith("/\\")) return "/dashboard";
  return value;
}

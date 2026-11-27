import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

const MAX_REDIRECTS = 3;
const MAX_BYTES = 1_000_000;

function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part))) return true;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a >= 224) return true;
  return false;
}

function isBlockedIpv6(ip: string): boolean {
  const value = ip.toLowerCase();
  if (value === "::" || value === "::1") return true;
  if (value.startsWith("fc") || value.startsWith("fd")) return true;
  if (value.startsWith("fe8") || value.startsWith("fe9") || value.startsWith("fea") || value.startsWith("feb")) return true;
  if (value.startsWith("2001:db8")) return true;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(value);
  if (mapped) return isBlockedIpv4(mapped[1]);
  return false;
}

async function assertSafeUrl(rawUrl: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error("Invalid URL.");
  }
  if (url.protocol !== "https:") throw new Error("Only HTTPS URLs are allowed.");
  if (url.username || url.password) throw new Error("Credentials in URLs are not allowed.");

  let addresses;
  try {
    addresses = await lookup(url.hostname, { all: true });
  } catch {
    throw new Error(`Could not resolve host "${url.hostname}". Check the URL and try again.`);
  }
  if (addresses.length === 0) throw new Error(`Could not resolve host "${url.hostname}".`);
  for (const { address } of addresses) {
    const version = isIP(address);
    if (version === 4 && isBlockedIpv4(address)) throw new Error("URL resolves to a private network address.");
    if (version === 6 && isBlockedIpv6(address)) throw new Error("URL resolves to a private network address.");
  }
  return url;
}

/** Fetches JSON from a URL with SSRF protections and redirect revalidation. */
export async function fetchSafeJson(rawUrl: string): Promise<string> {
  let current = rawUrl;

  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
    const url = await assertSafeUrl(current);
    let response: Response;
    try {
      response = await fetch(url, {
        redirect: "manual",
        signal: AbortSignal.timeout(10_000),
        headers: { Accept: "application/json, text/plain" },
      });
    } catch (error) {
      const detail = error instanceof Error ? error.message : "network error";
      throw new Error(`Could not fetch URL: ${detail}`);
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) throw new Error("Redirect without a location.");
      current = new URL(location, url).toString();
      continue;
    }
    if (!response.ok) throw new Error(`URL returned HTTP ${response.status}.`);

    const contentLength = Number(response.headers.get("content-length") ?? "0");
    if (contentLength > MAX_BYTES) throw new Error("URL content is too large.");

    const text = await response.text();
    if (text.length > MAX_BYTES) throw new Error("URL content is too large.");
    return text;
  }

  throw new Error("Too many redirects.");
}

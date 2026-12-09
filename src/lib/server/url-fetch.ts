import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { Agent, buildConnector, request, type Dispatcher } from "undici";

const MAX_REDIRECTS = 3;
const MAX_BYTES = 1_000_000;
const TIMEOUT_MS = 10_000;
const ALLOWED_CONTENT_TYPES = new Set(["application/json", "text/plain"]);

function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part))) return true;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 192 && (b === 0 || b === 88)) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 198 && b === 51 && parts[2] === 100) return true;
  if (a === 203 && b === 0 && parts[2] === 113) return true;
  if (a >= 224) return true;
  return false;
}

function groupsToIpv4(hi: number, lo: number): string {
  return [hi >> 8, hi & 0xff, lo >> 8, lo & 0xff].join(".");
}

/** Expand any textual IPv6 into eight 16-bit groups, including dotted tails. */
function expandIpv6(ip: string): number[] | null {
  let value = ip.toLowerCase().split("%")[0];
  if (value.includes(".")) {
    const lastColon = value.lastIndexOf(":");
    if (lastColon < 0) return null;
    const dotted = value.slice(lastColon + 1);
    if (!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(dotted)) return null;
    const octets = dotted.split(".").map(Number);
    if (octets.some((octet) => octet > 255)) return null;
    value = `${value.slice(0, lastColon + 1)}${((octets[0] << 8) | octets[1]).toString(16)}:${((octets[2] << 8) | octets[3]).toString(16)}`;
  }

  const halves = value.split("::");
  if (halves.length > 2) return null;
  const parse = (part: string): number[] | null => {
    if (!part) return [];
    const groups = part.split(":");
    if (groups.some((group) => !/^[0-9a-f]{1,4}$/.test(group))) return null;
    return groups.map((group) => Number.parseInt(group, 16));
  };
  const left = parse(halves[0]);
  const right = parse(halves[1] ?? "");
  if (!left || !right) return null;
  const missing = 8 - left.length - right.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null;
  return [...left, ...Array<number>(missing).fill(0), ...right];
}

/** Decode every IPv4-embedded IPv6 form, including hex-form mapped/compatible. */
function embeddedIpv4FromGroups(g: number[]): string | null {
  const allZero = (groups: number[]) => groups.every((group) => group === 0);
  if (allZero(g.slice(0, 5)) && g[5] === 0xffff) return groupsToIpv4(g[6], g[7]);
  if (allZero(g.slice(0, 6))) return groupsToIpv4(g[6], g[7]);
  // 6to4: 2002:wwxx:yyzz:: embeds ww.xx.yy.zz in bits 16-47.
  if (g[0] === 0x2002) return groupsToIpv4(g[1], g[2]);
  // Teredo stores the IPv4 address bit-inverted in the last 32 bits.
  if (g[0] === 0x2001 && g[1] === 0) {
    return [g[6] >> 8, g[6] & 0xff, g[7] >> 8, g[7] & 0xff]
      .map((part) => 255 - part)
      .join(".");
  }
  return null;
}

function isBlockedIpv6(ip: string): boolean {
  const value = ip.toLowerCase().split("%")[0];
  const groups = expandIpv6(value);
  // Unparseable IPv6 must fail closed rather than slip past the address check.
  if (!groups) return true;
  if (value === "::" || value === "::1") return true;
  if (value.startsWith("fc") || value.startsWith("fd")) return true;
  if (/^fe[89ab]/.test(value)) return true;
  if (value.startsWith("ff")) return true;
  if (value.startsWith("2001:db8")) return true;
  if (value.startsWith("2001:2:")) return true; // benchmarking
  if (value.startsWith("2001:10::")) return true; // ORCHID
  const embedded = embeddedIpv4FromGroups(groups);
  if (embedded && isBlockedIpv4(embedded)) return true;
  return false;
}

function isBlockedAddress(address: string): boolean {
  const version = isIP(address);
  if (version === 4) return isBlockedIpv4(address);
  if (version === 6) return isBlockedIpv6(address);
  return true;
}

/** Resolve once and return a single validated IP to pin the TCP connection. */
async function validatedIpFor(hostname: string): Promise<string> {
  const lowered = hostname.toLowerCase().replace(/\.$/, "");
  if (lowered === "localhost" || lowered.endsWith(".localhost")) {
    throw new Error("URL resolves to a private network address.");
  }
  if (isIP(hostname) === 0) {
    for (const suffix of [".local", ".internal", ".home.arpa"]) {
      if (lowered.endsWith(suffix)) {
        throw new Error("URL resolves to a private network address.");
      }
    }
  }

  let addresses: string[];
  try {
    const resolved = await lookup(hostname, { all: true, verbatim: true });
    // Normalize both LookupAddress[] and string[] shapes to a single string[].
    addresses = resolved.map((entry) =>
      typeof entry === "string" ? entry : entry.address,
    );
  } catch {
    throw new Error(`Could not resolve host "${hostname}". Check the URL and try again.`);
  }
  if (addresses.length === 0) {
    throw new Error(`Could not resolve host "${hostname}".`);
  }
  // Validate every answer so a rebinding/round-robin DNS response cannot slip a
  // private address into the next query, then pin one of the validated answers.
  for (const address of addresses) {
    if (isBlockedAddress(address)) {
      throw new Error("URL resolves to a private network address.");
    }
  }
  return addresses[0];
}

function assertSafeUrl(rawUrl: string): URL {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error("Invalid URL.");
  }
  if (url.protocol !== "https:") throw new Error("Only HTTPS URLs are allowed.");
  if (url.username || url.password) throw new Error("Credentials in URLs are not allowed.");
  return url;
}

function isAllowedContentType(value: string | undefined): boolean {
  if (!value) return false;
  const mime = value.split(";", 1)[0].trim().toLowerCase();
  return ALLOWED_CONTENT_TYPES.has(mime) || mime.endsWith("+json");
}

/** A fresh Agent per hop: no connection can be reused across validation decisions. */
function buildPinnedAgent(url: URL, ip: string): Agent {
  const servername = url.hostname;
  const base = buildConnector({ rejectUnauthorized: true, servername });

  const connector: ReturnType<typeof buildConnector> = (opts, callback) => {
    const pinned = {
      ...opts,
      hostname: ip,
      host: ip,
      servername,
      protocol: opts.protocol,
      port: opts.port,
    };
    base(pinned as Parameters<typeof base>[0], callback);
  };

  return new Agent({
    connect: connector,
    headersTimeout: TIMEOUT_MS,
    bodyTimeout: TIMEOUT_MS,
  });
}

async function readBoundedBody(body: Dispatcher.ResponseData["body"]): Promise<string> {
  const chunks: Buffer[] = [];
  let total = 0;
  try {
    for await (const chunk of body) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array);
      total += buffer.length;
      if (total > MAX_BYTES) {
        throw new Error("URL content is too large.");
      }
      chunks.push(buffer);
    }
  } finally {
    body.destroy();
  }
  return Buffer.concat(chunks, total).toString("utf8");
}

/** Fetches JSON from a URL with SSRF pinning, redirect revalidation and a bounded stream. */
export async function fetchSafeJson(rawUrl: string): Promise<string> {
  let current = rawUrl;

  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
    const url = assertSafeUrl(current);
    const ip = await validatedIpFor(url.hostname);
    const agent = buildPinnedAgent(url, ip);

    try {
      const response = await request(url, {
        dispatcher: agent,
        method: "GET",
        headers: {
          accept: "application/json, text/plain",
          "accept-encoding": "identity",
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });

      if (response.statusCode >= 300 && response.statusCode < 400) {
        const location = response.headers.location;
        response.body.destroy();
        if (typeof location !== "string") throw new Error("Redirect without a location.");
        current = new URL(location, url).toString();
        continue;
      }
      if (response.statusCode < 200 || response.statusCode >= 300) {
        response.body.destroy();
        throw new Error(`URL returned HTTP ${response.statusCode}.`);
      }

      const contentType = response.headers["content-type"];
      if (!isAllowedContentType(Array.isArray(contentType) ? contentType[0] : contentType)) {
        response.body.destroy();
        throw new Error("URL returned an unsupported content type.");
      }

      const contentLength = Number(response.headers["content-length"] ?? "0");
      if (Number.isFinite(contentLength) && contentLength > MAX_BYTES) {
        response.body.destroy();
        throw new Error("URL content is too large.");
      }

      return await readBoundedBody(response.body);
    } catch (error) {
      if (error instanceof Error && /private network address|too large|content type|Invalid URL|Only HTTPS|Credentials|HTTP /.test(error.message)) {
        throw error;
      }
      const detail = error instanceof Error ? error.message : "network error";
      throw new Error(`Could not fetch URL: ${detail}`);
    } finally {
      // Do not keep a per-hop dispatcher alive after the validation decision.
      await agent.destroy();
    }
  }

  throw new Error("Too many redirects.");
}

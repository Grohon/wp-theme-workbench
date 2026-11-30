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

function embeddedIpv4FromIpv6(ip: string): string | null {
  const value = ip.toLowerCase();
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(value);
  if (mapped) return mapped[1];
  const compatible = /^::(\d+\.\d+\.\d+\.\d+)$/.exec(value);
  if (compatible) return compatible[1];
  // 6to4: 2002:wwxx:yyzz:: embeds ww.xx.yy.zz in bits 16-47.
  const sixToFour = /^2002:([0-9a-f]{1,4}):([0-9a-f]{1,4}):/.exec(value);
  if (sixToFour) {
    const hi = Number.parseInt(sixToFour[1], 16);
    const lo = Number.parseInt(sixToFour[2], 16);
    return `${hi >> 8}.${hi & 0xff}.${lo >> 8}.${lo & 0xff}`;
  }
  // Teredo: 2001:0000::/32 embeds the client IPv4 address in the last 32 bits.
  const teredo = /^2001:0(?:[0-9a-f]{0,3})(?::[0-9a-f]{0,4}){2}:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(value);
  if (teredo) {
    const hi = Number.parseInt(teredo[1], 16);
    const lo = Number.parseInt(teredo[2], 16);
    // Teredo stores the IPv4 address bit-inverted.
    const octets = [hi >> 8, hi & 0xff, lo >> 8, lo & 0xff].map((part) => 255 - part);
    return octets.join(".");
  }
  return null;
}

function isBlockedIpv6(ip: string): boolean {
  const value = ip.toLowerCase();
  if (value === "::" || value === "::1") return true;
  if (value.startsWith("fc") || value.startsWith("fd")) return true;
  if (/^fe[89ab]/.test(value)) return true;
  if (value.startsWith("ff")) return true;
  if (value.startsWith("2001:db8")) return true;
  if (value.startsWith("2001:2:")) return true; // benchmarking
  if (value.startsWith("2001:10::")) return true; // ORCHID
  const embedded = embeddedIpv4FromIpv6(value);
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

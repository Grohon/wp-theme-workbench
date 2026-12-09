import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("node:dns/promises", () => ({ lookup: vi.fn() }));
vi.mock("undici", () => ({
  Agent: vi.fn().mockImplementation(function () {
    return { destroy: vi.fn() };
  }),
  buildConnector: vi.fn().mockImplementation(() => vi.fn()),
  request: vi.fn(),
}));

import { lookup } from "node:dns/promises";
import { request } from "undici";
import { fetchSafeJson } from "@/lib/server/url-fetch";

const mockedLookup = vi.mocked(lookup);
const mockedRequest = vi.mocked(request);

function body(chunks: Buffer[] = []) {
  return {
    destroy: vi.fn(),
    async *[Symbol.asyncIterator]() {
      for (const chunk of chunks) yield chunk;
    },
  };
}

function response(statusCode: number, headers: Record<string, string>, payload: Buffer[] = []) {
  return { statusCode, headers, body: body(payload) };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockedLookup.mockResolvedValue([{ address: "93.184.216.34", family: 4 }] as never);
});

describe("fetchSafeJson", () => {
  it("rejects a direct private IPv4 address", async () => {
    mockedLookup.mockResolvedValueOnce([{ address: "127.0.0.1", family: 4 }] as never);
    await expect(fetchSafeJson("https://example.com/theme.json")).rejects.toThrow(
      /private network address/,
    );
    expect(mockedRequest).not.toHaveBeenCalled();
  });

  it.each([
    "::ffff:127.0.0.1",
    "::ffff:7f00:1",
    "0:0:0:0:0:ffff:7f00:1",
    "::7f00:1",
    "2002:7f00:1::",
    "::ffff:a9fe:1",
  ])("rejects private address in IPv6 form %s", async (address) => {
    mockedLookup.mockResolvedValueOnce([{ address, family: 6 }] as never);
    await expect(fetchSafeJson("https://example.com/theme.json")).rejects.toThrow(
      /private network address/,
    );
    expect(mockedRequest).not.toHaveBeenCalled();
  });

  it("allows a public IPv6 address", async () => {
    mockedLookup.mockResolvedValueOnce([
      { address: "2606:4700:4700::1111", family: 6 },
    ] as never);
    mockedRequest.mockResolvedValueOnce(
      response(200, { "content-type": "application/json" }, [Buffer.from("{}")]) as never,
    );
    await expect(fetchSafeJson("https://example.com/theme.json")).resolves.toBe("{}");
    expect(mockedRequest).toHaveBeenCalledTimes(1);
  });

  it("rejects plain HTTP", async () => {
    await expect(fetchSafeJson("http://example.com/theme.json")).rejects.toThrow(/HTTPS/);
  });

  it("rejects credentials in the URL", async () => {
    await expect(fetchSafeJson("https://user:pass@example.com/theme.json")).rejects.toThrow(
      /Credentials/,
    );
  });

  it("revalidates a redirect target and blocks a private address", async () => {
    mockedLookup.mockImplementation(async (hostname) =>
      hostname === "127.0.0.1"
        ? ([{ address: "127.0.0.1", family: 4 }] as never)
        : ([{ address: "93.184.216.34", family: 4 }] as never),
    );
    mockedRequest.mockResolvedValueOnce(
      response(302, { location: "https://127.0.0.1:9/theme.json" }) as never,
    );
    await expect(fetchSafeJson("https://example.com/redirect")).rejects.toThrow(
      /private network address/,
    );
    // The first hop was requested; the private redirect target must never be.
    expect(mockedRequest).toHaveBeenCalledTimes(1);
  });

  it("rejects an unsupported content type", async () => {
    mockedRequest.mockResolvedValueOnce(
      response(200, { "content-type": "text/html" }, [Buffer.from("<html/>")]) as never,
    );
    await expect(fetchSafeJson("https://example.com/theme.json")).rejects.toThrow(
      /unsupported content type/,
    );
  });

  it("rejects a body larger than the byte cap", async () => {
    mockedRequest.mockResolvedValueOnce(
      response(200, { "content-type": "application/json" }, [
        Buffer.alloc(1_000_001, 0x61),
      ]) as never,
    );
    await expect(fetchSafeJson("https://example.com/theme.json")).rejects.toThrow(/too large/);
  });

  it("returns a validated JSON body", async () => {
    mockedRequest.mockResolvedValueOnce(
      response(200, { "content-type": "application/json" }, [
        Buffer.from('{"settings":{}}'),
      ]) as never,
    );
    await expect(fetchSafeJson("https://example.com/theme.json")).resolves.toBe(
      '{"settings":{}}',
    );
  });
});

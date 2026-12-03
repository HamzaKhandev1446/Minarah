import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
vi.mock("server-only", () => ({}));
import { discoverMosques } from "@/server/mosques";
import { POST } from "@/app/api/discovery/route";
import { GET as liveness } from "@/app/api/health/live/route";
import { reportOperationalEvent } from "@/server/operational-events";
import { FavouritesStatus } from "@/features/discovery/components/favourites-status";

const id = "00000000-0000-4000-8000-000000000001";
const mosque = {
  id,
  slug: "test-mosque",
  name: "Test Mosque",
  address_line: "Street",
  locality: "Centre",
  city: "Karachi",
  country_code: "PK",
  latitude: 24,
  longitude: 67,
  timezone: "Asia/Karachi",
  verification_status: "unverified",
  is_synthetic: false,
};
const now = "2026-11-05T12:00:00Z";
beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://directory.example.test");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "test-public-key");
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
describe("public directory reliability", () => {
  it("keeps liveness independent of database availability", async () => {
    const fetcher = vi.fn().mockRejectedValue(new Error("offline"));
    vi.stubGlobal("fetch", fetcher);
    const response = liveness();
    expect(await response.json()).toEqual({ status: "ok" });
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("distinguishes malformed client JSON from malformed backend JSON", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const badInput = await POST(
      new Request("https://minarah.example/api/discovery", {
        method: "POST",
        body: "{",
      }),
    );
    expect(badInput.status).toBe(400);
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response("invalid backend JSON", { status: 200 }),
        ),
    );
    const badBackend = await POST(
      new Request("https://minarah.example/api/discovery", {
        method: "POST",
        body: JSON.stringify({
          mode: "live",
          query: { kind: "followed", ids: [id] },
        }),
      }),
    );
    expect(badBackend.status).toBe(503);
    expect(await badBackend.text()).not.toContain("invalid backend JSON");
  });
  it("returns an empty saved selection without credentials or upstream access", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    expect(
      (await discoverMosques({ kind: "followed", ids: [] }, "live", now))
        .results,
    ).toEqual([]);
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("correlates a DNS failure without exposing payloads or erasing the saved list", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const fetcher = vi.fn().mockRejectedValue(
      new TypeError("private-host secret coordinate", {
        cause: { code: "ENOTFOUND" },
      }),
    );
    vi.stubGlobal("fetch", fetcher);
    const response = await POST(
      new Request("https://minarah.example/api/discovery", {
        method: "POST",
        body: JSON.stringify({
          mode: "live",
          query: { kind: "followed", ids: [id] },
        }),
      }),
    );
    expect(response.status).toBe(503);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const event = JSON.parse(log.mock.calls[0]![0] as string);
    expect(event).toMatchObject({
      event: "discovery_unavailable",
      reason: "dns",
      stage: "mosques",
      reference: response.headers.get("X-Request-Id"),
    });
    const payload = await response.json();
    expect(payload).not.toHaveProperty("results");
    for (const secret of [
      "private-host",
      "secret",
      "coordinate",
      id,
      "test-public-key",
    ])
      expect(JSON.stringify([event, payload])).not.toContain(secret);
  });
  it.each([
    [401, "invalid", "authentication"],
    [403, "42501", "permission"],
    [404, "PGRST202", "schema"],
    [429, "limit", "rate_limit"],
    [503, "unavailable", "upstream"],
  ])("classifies HTTP %i without SDK retries", async (status, code, reason) => {
    const fetcher = vi
      .fn()
      .mockResolvedValue(
        Response.json(
          { code, message: "private database details" },
          { status },
        ),
      );
    vi.stubGlobal("fetch", fetcher);
    await expect(
      discoverMosques({ kind: "search", query: "Karachi" }, "live", now),
    ).rejects.toMatchObject({ reason, stage: "mosques" });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("keeps a favourite with no published timetable and shares one deadline across reads", async () => {
    const signals: unknown[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      signals.push(init.signal);
      return Response.json(signals.length === 1 ? [mosque] : []);
    });
    const result = await discoverMosques(
      { kind: "followed", ids: [id] },
      "live",
      now,
    );
    expect(result.results[0]).toMatchObject({ mosque: { id }, schedules: [] });
    expect(signals).toHaveLength(2);
    expect(signals[0]).toBeInstanceOf(AbortSignal);
    expect(signals[0]).toBe(signals[1]);
  });
  it("classifies timeouts and schema-invalid data without demo fallback", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new DOMException("private", "TimeoutError")),
    );
    await expect(
      discoverMosques({ kind: "followed", ids: [id] }, "live", now),
    ).rejects.toMatchObject({ reason: "timeout" });
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          Response.json([{ ...mosque, verification_status: "rejected" }]),
        ),
    );
    await expect(
      discoverMosques({ kind: "followed", ids: [id] }, "live", now),
    ).rejects.toMatchObject({ reason: "invalid_response", stage: "mapping" });
  });
  it("reports failed schedule reads separately from missing schedules", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json([mosque]))
        .mockResolvedValueOnce(
          Response.json(
            { code: "42P01", message: "private SQL" },
            { status: 400 },
          ),
        ),
    );
    await expect(
      discoverMosques({ kind: "followed", ids: [id] }, "live", now),
    ).rejects.toMatchObject({ reason: "schema", stage: "schedules" });
  });
  it("does not serialize arbitrary diagnostics even if an untyped caller passes them", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    reportOperationalEvent("discovery_unavailable", {
      reason: "dns",
      stage: "mosques",
      secret: "secret",
    } as Parameters<typeof reportOperationalEvent>[1]);
    expect(log.mock.calls[0]![0]).not.toContain("secret");
  });
  it("distinguishes saved-but-unavailable favourites from an empty list", () => {
    const render = (error: string, savedCount = 2, loadedCount = 0) =>
      renderToStaticMarkup(
        createElement(FavouritesStatus, {
          savedCount,
          loadedCount,
          busy: false,
          error,
        }),
      );
    expect(render("Unavailable")).toContain("still saved on this device");
    expect(render("")).toContain("selection has been kept");
    expect(render("", 0)).toBe("");
    expect(render("", 2, 2)).toBe("");
  });
});

import { describe, expect, it } from "vitest";
import {
  runtimeSupported,
  configurationChecks,
} from "../scripts/lib/preflight.mjs";

const configured = {
  NEXT_PUBLIC_SUPABASE_URL: "https://database.example.test",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_example",
  NEXT_PUBLIC_SITE_URL: "https://minarah.example.test",
};
const passes = (env, options) =>
  !configurationChecks(env, options).some((c) => c.status === "fail");
describe("developer preflight", () => {
  it("rejects unsupported runtime lines and keeps the minimum dependency runtime", () => {
    for (const v of ["20.20.0", "22.11.0", "23.1.0", "25.1.0"])
      expect(runtimeSupported(v)).toBe(false);
    for (const v of ["22.12.0", "24.13.0"])
      expect(runtimeSupported(v)).toBe(true);
  });
  it("allows an explicit credential-free demo but requires a complete live/release configuration", () => {
    expect(passes({})).toBe(true);
    expect(passes({}, { requireLive: true })).toBe(false);
    expect(
      passes({ ...configured, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "" }),
    ).toBe(false);
    expect(passes({ VERCEL: "1" })).toBe(false);
    expect(passes({ ...configured, VERCEL: "1" })).toBe(true);
  });
  it("allows local development and rejects credentials, paths and non-HTTPS remote endpoints", () => {
    expect(
      passes({
        ...configured,
        NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
      }),
    ).toBe(true);
    for (const url of [
      "http://remote.example",
      "https://user:secret@remote.example",
      "https://remote.example/rest/v1",
      "https://remote.example?token=secret",
    ])
      expect(passes({ ...configured, NEXT_PUBLIC_SUPABASE_URL: url })).toBe(
        false,
      );
    expect(
      passes({
        ...configured,
        VERCEL: "1",
        NEXT_PUBLIC_SUPABASE_URL: "http://localhost:54321",
      }),
    ).toBe(false);
  });
  it("rejects service keys without exposing any supplied values", () => {
    const service = `header.${Buffer.from(JSON.stringify({ role: "service_role" })).toString("base64url")}.signature`;
    for (const key of ["sb_secret_sensitive", service]) {
      const checks = configurationChecks({
        ...configured,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key,
      });
      expect(checks.some((c) => c.status === "fail")).toBe(true);
      expect(JSON.stringify(checks)).not.toContain(key);
    }
  });
  it("matches radius validation and requires an origin for production builds", () => {
    for (const radius of ["NaN", "-1", "99", "800.5"])
      expect(passes({ ...configured, NEARBY_RADIUS_METERS: radius })).toBe(
        false,
      );
    expect(passes({ ...configured, NEARBY_RADIUS_METERS: "5000" })).toBe(true);
    expect(
      passes({ ...configured, NEXT_PUBLIC_SITE_URL: "" }, { production: true }),
    ).toBe(false);
  });
});

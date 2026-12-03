import { runtimeSupported, configurationChecks } from "./lib/preflight.mjs";

const report = (check, status, message) => {
  console.log(JSON.stringify({ check, status, message }));
  if (status === "fail") process.exitCode = 1;
};
if (!runtimeSupported(process.versions.node)) {
  report(
    "runtime",
    "fail",
    "Use Node 24.x or Node 22.12+ before running Minarah.",
  );
  process.exit(1);
}
report("runtime", "pass", `Node ${process.versions.node}`);
const { default: nextEnv } = await import("@next/env");
let loadFailed = false;
const production = process.argv.includes("--production");
nextEnv.loadEnvConfig(process.cwd(), !production, {
  info() {},
  error() {
    loadFailed = true;
  },
});
if (loadFailed) {
  report(
    "environment",
    "fail",
    "Unable to load environment files. Check syntax and permissions.",
  );
  process.exit(1);
}
const checks = configurationChecks(process.env, {
  requireLive: true,
  production,
});
checks.forEach((check) => report(check.check, check.status, check.message));
if (process.exitCode) process.exit(1);
if (process.argv.includes("--offline")) {
  report(
    "connectivity",
    "skip",
    "Offline mode checks configuration only, not DNS, credentials or database readiness.",
  );
  process.exit(0);
}
const base = process.env.NEXT_PUBLIC_SUPABASE_URL.replace(/\/$/, "");
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
// Read-only probes; never invoke write RPCs, return records or print keys/hostnames.
const probes = [
  ["auth", "/auth/v1/settings"],
  ["mosques", "/rest/v1/mosques?select=id&limit=0"],
  [
    "published_schedules",
    "/rest/v1/jamaat_schedules?select=id,jamaat_schedule_entries(prayer,local_time),jumuah_sessions(position,local_time),schedule_overrides(local_date,prayer,local_time)&status=eq.published&limit=0",
  ],
  [
    "search",
    "/rest/v1/rpc/search_mosques",
    { query: "Minarah readiness probe", result_limit: 1 },
  ],
  [
    "nearby",
    "/rest/v1/rpc/nearby_mosques",
    { lat: 0, lng: 0, radius_meters: 100, result_limit: 1 },
  ],
];
await Promise.all(
  probes.map(async ([label, path, body]) => {
    try {
      const response = await fetch(base + path, {
        method: body ? "POST" : "GET",
        redirect: "error",
        headers: { apikey: key, "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(10000),
      });
      const data = await response.json().catch(() => null);
      if (
        response.ok &&
        (label === "auth"
          ? data && typeof data === "object" && !Array.isArray(data)
          : Array.isArray(data))
      ) {
        report(label, "pass", "Public endpoint responded successfully.");
      } else {
        const hint =
          response.status === 401
            ? "Check the public key belongs to this project."
            : response.status === 403
              ? "Check public grants and RLS; do not disable RLS."
              : response.status === 404 ||
                  [
                    "42P01",
                    "PGRST200",
                    "PGRST202",
                    "PGRST204",
                    "PGRST205",
                  ].includes(data?.code)
                ? "Verify versioned migrations and the API schema cache."
                : response.status === 429
                  ? "Provider rate limit; inspect capacity and request volume."
                  : "Check provider/project health and endpoint configuration.";
        report(label, "fail", `HTTP ${response.status}. ${hint}`);
      }
    } catch (error) {
      const code = error?.cause?.code;
      const hint = ["ENOTFOUND", "EAI_AGAIN"].includes(code)
        ? "DNS lookup failed. Verify the project URL, project status and network resolver; this does not prove data loss."
        : ["TimeoutError", "AbortError"].includes(error?.name)
          ? "Request exceeded the 10-second deadline. Check network/provider health."
          : "Network/TLS request failed. Check connectivity, certificates and provider health.";
      report(label, "fail", hint);
    }
  }),
);
report(
  "scope",
  "info",
  "These checks do not establish migration history, authenticated publication, backups or restore readiness. Follow docs/operations.md.",
);

import { runtimeSupported, configurationChecks } from "./lib/preflight.mjs";

if (!runtimeSupported(process.versions.node)) {
  console.error(
    "Minarah requires Node 24.x (recommended) or Node 22.12+. Use the repository .nvmrc before installing or starting the app.",
  );
  process.exit(1);
}
const production = process.argv.includes("--production");
const { default: nextEnv } = await import("@next/env");
let loadFailed = false;
nextEnv.loadEnvConfig(process.cwd(), !production, {
  info() {},
  error() {
    loadFailed = true;
  },
});
if (loadFailed) {
  console.error(
    "Could not load environment files. Check their syntax and file permissions.",
  );
  process.exit(1);
}
const checks = configurationChecks(process.env, { production });
for (const check of checks.filter((check) => check.status !== "pass"))
  console.error(`${check.status.toUpperCase()}: ${check.message}`);
if (checks.some((check) => check.status === "fail")) process.exit(1);

export function runtimeSupported(version) {
  const [major, minor] = version.replace(/^v/, "").split(".").map(Number);
  return (major === 22 && minor >= 12) || major === 24;
}

function validOrigin(value, release) {
  try {
    const url = new URL(value);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    return (
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      url.pathname === "/" &&
      (url.protocol === "https:" ||
        (!release && local && url.protocol === "http:")) &&
      (!release || !local)
    );
  } catch {
    return false;
  }
}

/** Return fixed messages only; environment values must never enter output. */
export function configurationChecks(
  env,
  { requireLive = false, production = false } = {},
) {
  const checks = [];
  const release = env.MINARAH_RELEASE === "1" || env.VERCEL === "1";
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url && !key && !requireLive && !release) {
    checks.push({
      check: "database_config",
      status: "warn",
      message:
        "Live directory is not configured; only the explicit demo is available.",
    });
  } else if (!url || !key || !validOrigin(url, release)) {
    checks.push({
      check: "database_config",
      status: "fail",
      message:
        "Set a valid Supabase HTTP loopback/HTTPS origin and its public key. Verify the project URL in the provider dashboard.",
    });
  } else {
    let privileged = key.startsWith("sb_secret_");
    if (key.split(".").length === 3) {
      try {
        const payload = JSON.parse(
          Buffer.from(key.split(".")[1], "base64url").toString(),
        );
        privileged ||= payload.role !== "anon";
      } catch {
        privileged = true;
      }
    }
    checks.push({
      check: "database_config",
      status: privileged ? "fail" : "pass",
      message: privileged
        ? "A public configuration variable contains a secret or non-anonymous key. Replace it with a publishable/anon key; rotate exposed credentials."
        : "Public database configuration is present. Connectivity is checked separately by doctor.",
    });
  }
  const site = env.NEXT_PUBLIC_SITE_URL;
  const siteValid =
    !site && !production && !release ? true : validOrigin(site, release);
  checks.push({
    check: "site_origin",
    status: siteValid ? "pass" : "fail",
    message: siteValid
      ? "Canonical site origin is valid (development defaults to localhost)."
      : "Set NEXT_PUBLIC_SITE_URL to the canonical origin; public releases require HTTPS.",
  });
  const radius = Number(env.NEARBY_RADIUS_METERS || 800);
  checks.push({
    check: "nearby_radius",
    status: Number.isInteger(radius) && radius >= 100 ? "pass" : "fail",
    message:
      "NEARBY_RADIUS_METERS must be an integer >=100; the application caps it at 800 metres.",
  });
  return checks;
}

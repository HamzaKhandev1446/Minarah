import "server-only";

export const directoryReasons = [
  "configuration",
  "dns",
  "timeout",
  "network",
  "authentication",
  "permission",
  "schema",
  "rate_limit",
  "upstream",
  "invalid_response",
  "unknown",
] as const;
export type DirectoryReason = (typeof directoryReasons)[number];
export const directoryStages = [
  "configuration",
  "nearby",
  "mosques",
  "schedules",
  "distance",
  "mapping",
] as const;
export type DirectoryStage = (typeof directoryStages)[number];

/** Classify structured fields only. Never retain messages, SQL details or request data. */
export function classifyDirectoryFailure(
  error: unknown,
  status = 0,
): DirectoryReason {
  if (status === 401) return "authentication";
  if (status === 403) return "permission";
  if (status === 429) return "rate_limit";
  if (status >= 500) return "upstream";
  let current = error;
  for (let depth = 0; depth < 4; depth++) {
    if (!current || typeof current !== "object") break;
    const value = current as {
      code?: unknown;
      name?: unknown;
      cause?: unknown;
    };
    if (["ENOTFOUND", "EAI_AGAIN"].includes(String(value.code))) return "dns";
    if (
      ["AbortError", "TimeoutError"].includes(String(value.name)) ||
      ["ABORT_ERR", "ETIMEDOUT", "UND_ERR_CONNECT_TIMEOUT"].includes(
        String(value.code),
      )
    )
      return "timeout";
    if (
      ["ECONNREFUSED", "ECONNRESET", "ENETUNREACH", "EHOSTUNREACH"].includes(
        String(value.code),
      )
    )
      return "network";
    if (
      [
        "42P01",
        "42703",
        "42883",
        "PGRST200",
        "PGRST202",
        "PGRST204",
        "PGRST205",
      ].includes(String(value.code))
    )
      return "schema";
    if (value.code === "42501") return "permission";
    current = value.cause;
  }
  return "unknown";
}

export class DirectoryUnavailable extends Error {
  constructor(
    message: string,
    readonly reason: DirectoryReason = "unknown",
    readonly stage: DirectoryStage = "mosques",
  ) {
    super(message);
    this.name = "DirectoryUnavailable";
  }
}

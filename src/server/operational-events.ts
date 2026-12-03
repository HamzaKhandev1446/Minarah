import "server-only";
import {
  directoryReasons,
  directoryStages,
  type DirectoryReason,
  type DirectoryStage,
} from "./directory-errors";

export type OperationalEvent =
  | "discovery_unavailable"
  | "publication_failed"
  | "push_subscription_failed"
  | "push_dispatch_failed";

/** Serialize only allowlisted categories, never arbitrary error objects or payloads. */
export function reportOperationalEvent(
  event: OperationalEvent,
  diagnostic?: {
    reason: DirectoryReason;
    stage: DirectoryStage;
  },
): string {
  const reference = crypto.randomUUID();
  const safe =
    diagnostic &&
    directoryReasons.includes(diagnostic.reason) &&
    directoryStages.includes(diagnostic.stage)
      ? { reason: diagnostic.reason, stage: diagnostic.stage }
      : {};
  console.error(
    JSON.stringify({ event, reference, at: new Date().toISOString(), ...safe }),
  );
  return reference;
}

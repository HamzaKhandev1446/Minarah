import "server-only";
import { getNearbyRadiusMeters } from "@/lib/config";
import { getSampleData } from "@/data/sample";
import {
  discoveryQuerySchema,
  type DataMode,
  type DiscoveryQuery,
  type DiscoveryResponse,
} from "@/domain/discovery";
import { DirectoryUnavailable } from "./directory-errors";
import { supabaseDirectory } from "./repositories/supabase-directory";

export { DirectoryUnavailable } from "./directory-errors";

// Used only for the ten fictional demo records, on the server. Live proximity
// always uses the indexed PostGIS RPC; visitor coordinates are never stored.
function demoDistance(
  lat: number,
  lng: number,
  targetLat: number,
  targetLng: number,
) {
  const radians = Math.PI / 180;
  const a =
    Math.sin(((targetLat - lat) * radians) / 2) ** 2 +
    Math.cos(lat * radians) *
      Math.cos(targetLat * radians) *
      Math.sin(((targetLng - lng) * radians) / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export async function discoverMosques(
  input: DiscoveryQuery,
  mode: DataMode,
  now = new Date().toISOString(),
): Promise<DiscoveryResponse> {
  const query = discoveryQuerySchema.parse(input);
  let radiusMeters;
  try {
    radiusMeters = getNearbyRadiusMeters();
  } catch {
    throw new DirectoryUnavailable(
      "Mosque information is temporarily unavailable. Please try again.",
      "configuration",
      "configuration",
    );
  }
  // An empty selection is known locally; no database connection is necessary.
  if (query.kind === "followed" && query.ids.length === 0)
    return { results: [], fetchedAt: now, radiusMeters };
  if (mode === "demo") {
    const sample = getSampleData(now);
    let results = sample.mosques
      .filter((m) => m.verificationStatus !== "rejected")
      .map((mosque) => ({
        mosque,
        schedules: sample.schedules.filter(
          (s) => s.mosqueId === mosque.id && s.status === "published",
        ),
        distanceMeters:
          query.kind === "nearby"
            ? demoDistance(
                query.latitude,
                query.longitude,
                mosque.latitude,
                mosque.longitude,
              )
            : query.kind === "detail" && query.coordinates
              ? demoDistance(
                  query.coordinates.latitude,
                  query.coordinates.longitude,
                  mosque.latitude,
                  mosque.longitude,
                )
              : null,
      }));
    if (query.kind === "nearby")
      results = results
        .filter((r) => r.distanceMeters! <= radiusMeters)
        .sort((a, b) => a.distanceMeters! - b.distanceMeters!);
    if (query.kind === "search")
      results = results.filter((r) =>
        `${r.mosque.name} ${r.mosque.city} ${r.mosque.locality}`
          .toLowerCase()
          .includes(query.query.toLowerCase()),
      );
    if (query.kind === "detail")
      results = results.filter((r) => r.mosque.slug === query.slug);
    if (query.kind === "followed")
      results = results.filter((r) => query.ids.includes(r.mosque.id));
    return { results: results.slice(0, 50), fetchedAt: now, radiusMeters };
  }
  return supabaseDirectory.discover(query, now, radiusMeters);
}

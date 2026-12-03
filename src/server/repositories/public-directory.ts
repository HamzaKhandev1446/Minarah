import type { DiscoveryQuery, DiscoveryResponse } from "@/domain/discovery";

/** Provider boundary: implementations return validated public domain records only. */
export interface PublicDirectoryRepository {
  discover(
    query: DiscoveryQuery,
    now: string,
    radiusMeters: number,
  ): Promise<DiscoveryResponse>;
}

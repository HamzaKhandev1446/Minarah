import "server-only";
import { createClient } from "@supabase/supabase-js";
import { Temporal } from "@js-temporal/polyfill";
import { z } from "zod";
import { getSupabaseConfig } from "@/lib/config";
import { mapMosque, mapSchedule } from "../public-mappers";
import {
  classifyDirectoryFailure,
  DirectoryUnavailable,
  type DirectoryReason,
  type DirectoryStage,
} from "../directory-errors";
import type { PublicDirectoryRepository } from "./public-directory";

// This table contains public directory data only. mapMosque allowlists the
// response fields; optional profile fields also work during additive rollout.
const columns = "*";

export const supabaseDirectory: PublicDirectoryRepository = {
  async discover(query, now, radiusMeters) {
    let config;
    try {
      config = getSupabaseConfig();
    } catch {
      throw new DirectoryUnavailable(
        "Mosque information is temporarily unavailable. Please try again.",
        "configuration",
        "configuration",
      );
    }
    if (!config)
      throw new DirectoryUnavailable(
        "Live mosque information is not connected yet. You can explore the clearly labelled demo.",
        "configuration",
        "configuration",
      );
    // One deadline for the complete lookup, below the client's 15-second deadline.
    const deadline = AbortSignal.timeout(10000);
    let transportReason: DirectoryReason | undefined;
    const db = createClient(config.url, config.key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
      global: {
        fetch: async (url, init) => {
          try {
            return await fetch(url, {
              ...init,
              cache: "no-store",
              signal: deadline,
            });
          } catch (error) {
            // Capture structured network codes before the SDK flattens errors into strings.
            transportReason = deadline.aborted
              ? "timeout"
              : classifyDirectoryFailure(error);
            throw error;
          }
        },
      },
    });
    const fail = (
      error: unknown,
      status: number,
      stage: DirectoryStage,
      message: string,
    ): never => {
      throw new DirectoryUnavailable(
        message,
        deadline.aborted
          ? "timeout"
          : (transportReason ?? classifyDirectoryFailure(error, status)),
        stage,
      );
    };
    const distances = new Map<string, number>();
    let ids: string[] | null = query.kind === "followed" ? query.ids : null;
    try {
      if (query.kind === "nearby") {
        const { data, error, status } = await db
          .rpc("nearby_mosques", {
            lat: query.latitude,
            lng: query.longitude,
            radius_meters: radiusMeters,
            result_limit: 20,
          })
          .retry(false);
        if (error)
          fail(
            error,
            status,
            "nearby",
            "Nearby mosques could not be loaded. Please try again or search manually.",
          );
        const nearby = z
          .array(
            z.object({
              id: z.uuid(),
              distance_meters: z.number().nonnegative(),
            }),
          )
          .parse(data);
        nearby.forEach((row) => distances.set(row.id, row.distance_meters));
        ids = nearby.map((row) => row.id);
      }
      if (ids?.length === 0)
        return { results: [], fetchedAt: now, radiusMeters };
      const request =
        query.kind === "search"
          ? db
              .rpc("search_mosques", { query: query.query, result_limit: 20 })
              .select(columns)
          : db
              .from("mosques")
              .select(columns)
              .neq("verification_status", "rejected");
      if (ids) request.in("id", ids);
      if (query.kind === "detail") request.eq("slug", query.slug);
      const { data, error, status } = await request.limit(50).retry(false);
      if (error)
        fail(
          error,
          status,
          "mosques",
          "Mosque information could not be loaded. Please try again.",
        );
      const mosques = z.array(z.unknown()).parse(data).map(mapMosque);
      if (!mosques.length) return { results: [], fetchedAt: now, radiusMeters };
      const utcDate = Temporal.Instant.from(now)
        .toZonedDateTimeISO("UTC")
        .toPlainDate();
      const schedulesResponse = await db
        .from("jamaat_schedules")
        .select(
          "id,mosque_id,effective_from,effective_to,status,revision,published_at,jamaat_schedule_entries(prayer,local_time),jumuah_sessions(position,local_time,label),schedule_overrides(local_date,prayer,local_time)",
        )
        .in(
          "mosque_id",
          mosques.map((m) => m.id),
        )
        .eq("status", "published")
        .lte("effective_from", utcDate.add({ days: 2 }).toString())
        .or(
          `effective_to.is.null,effective_to.gte.${utcDate.subtract({ days: 1 }).toString()}`,
        )
        .limit(250)
        .retry(false);
      if (schedulesResponse.error)
        fail(
          schedulesResponse.error,
          schedulesResponse.status,
          "schedules",
          "Published schedules could not be loaded. Please try again.",
        );
      const schedules = z
        .array(z.unknown())
        .parse(schedulesResponse.data)
        .map(mapSchedule);
      if (query.kind === "detail" && query.coordinates && mosques[0]) {
        const distanceResponse = await db
          .rpc("mosque_distance", {
            target_mosque: mosques[0].id,
            lat: query.coordinates.latitude,
            lng: query.coordinates.longitude,
          })
          .retry(false);
        if (distanceResponse.error)
          fail(
            distanceResponse.error,
            distanceResponse.status,
            "distance",
            "Distance could not be loaded. Please try again.",
          );
        if (distanceResponse.data !== null)
          distances.set(
            mosques[0].id,
            z.number().nonnegative().parse(distanceResponse.data),
          );
      }
      const results = mosques.map((mosque) => ({
        mosque,
        schedules: schedules.filter((s) => s.mosqueId === mosque.id),
        distanceMeters: distances.get(mosque.id) ?? null,
      }));
      if (query.kind === "nearby")
        results.sort((a, b) => a.distanceMeters! - b.distanceMeters!);
      return { results, fetchedAt: now, radiusMeters };
    } catch (error) {
      if (error instanceof DirectoryUnavailable) throw error;
      if (error instanceof z.ZodError || error instanceof SyntaxError)
        throw new DirectoryUnavailable(
          "Mosque information is temporarily unavailable. Please try again.",
          "invalid_response",
          "mapping",
        );
      throw error;
    }
  },
};

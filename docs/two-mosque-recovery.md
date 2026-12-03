# Restore the two Parsa Citi mosques

Date: November 19, 2026. Status: recovery instructions; service restoration not verified.

## Current evidence

Both local and production discovery returned 503. The configured Supabase project hostname failed DNS through the local and independent resolver, while the independent resolver resolved supabase.com. This does not prove database deletion. The last successful hosted verification recorded Block A and Block G; the user's earlier Block F reference needs confirmation. Preserve the existing records until the discrepancy is resolved.

Local files contain the A/G slugs, locations and historically supplied times. `supabase/add-parsa-citi-mosques.sql` omits UUIDs and therefore cannot recreate the original IDs in a new database. The two `publish-parsa-citi-block-*-times.sql` scripts publish a new version starting on execution day. They are not backups and must not be used to claim that September times were freshly verified in November.

## Fastest path: recover the existing project

1. The account owner opens the existing Supabase project dashboard and checks whether the project is active, paused or missing. If paused, use its offered resume/restore flow. If missing, verify the signed-in organization and project reference, then investigate available backups/provider recovery. Do not create a replacement before locating recoverable data.
2. For an active project, compare its actual API URL and public key with local and hosted configuration. Correct only a verified mismatch. If they match but resolution still fails, investigate project/DNS status with the provider. A database connection/backup may still be available even when the API hostname is not; inspect the dashboard's supported connection options.
3. Run `npm run doctor` locally and production-mode checks in the deployed environment. Once reachable, run the read-only `scripts/check-parsa-citi.mjs` with public configuration loaded securely into its environment. It checks both recorded slugs and an 800-metre lookup around the pilot location. No secret needs to be shared in chat.
4. Compare returned mosque UUIDs to the original browser's `minarah:follows:v1:live` IDs. Keep the same hostname/browser profile; do not clear browser data or ask the user to favourite replacement IDs as a repair.
5. Verify published schedules and their genuine publication dates. A mosque without times should still appear with a clear unavailable-timetable state. If the timetable needs updating, obtain current mosque-authorized times and publish through the audited workflow.
6. If environment values changed, rebuild/redeploy production. The user controls local server restarts. Verify nearby, name search, detail, existing favourites and add/reload/remove on the real live app. Successful database access alone is not the completion criterion.

This path can restore the existing application without waiting for migration, but elapsed recovery time depends on actual project status and access. Source code edits cannot resume a provider project.

## If source service cannot be recovered promptly

With an accessible export/backup, prepare the Neon read adapter and import verified mosque records with original UUIDs and published schedule history. Release an explicitly read-only public directory first if needed; keep admin mutation routes in maintenance until target identity and authorization pass. This is a smaller implementation package, not a connection-string-only change. Restore notices must disclose the recovered timestamp if the backup omits newer updates.

Without a backup or source access, the repository alone cannot restore accounts, original IDs, saved relationships or audit history. A separately scoped emergency directory could display owner-confirmed names/locations with an explicit recovery notice and no unconfirmed times. Add timetable data only after current verification. Resolve original UUID mappings from trustworthy exports or corroborated browser evidence; never guess an ID-to-mosque association from an unordered list of favourites. If new records are unavoidable, document that reconstruction and design an explicit later reconciliation rather than claiming migration success.

An emergency static directory is not implemented by this document. It must never be an automatic silent fallback from failed live queries, display fictional schedules, enable unprotected admin writes, or imply that historical times are current. Prefer restoring the existing service or a genuine backup.

## Completion evidence

- HTTP 200 for real nearby/search/detail queries with both confirmed mosque identities.
- Saved IDs match recovered records; add, reload and remove work on the user's production origin.
- Published times have authentic source/publication metadata, or the UI explicitly states no timetable is available.
- One authoritative database is documented; outage/recovery steps and backup location are recorded privately by the operator.

See the [migration plan](../specs/free-platform-migration-plan.md) and [operations runbook](operations.md). These steps have not yet restored the live service.

# Developer operations and recovery

See [platform plan](../specs/platform-roadmap.md) for decisions and phased implementation. This runbook supersedes old setup anecdotes. Commands are run by the developer; the assistant must not start/restart the application server automatically.

November 19 planning update: the [free-platform migration plan](../specs/free-platform-migration-plan.md) supersedes the earlier RDS target and paid recovery objectives. Current commands below still operate the existing Supabase-backed implementation. Use the [two-mosque recovery procedure](two-mosque-recovery.md) for the current outage; no Neon migration or new authentication has been deployed.

## Clean checkout and startup

1. Install/select a patched Node 24.x runtime (`nvm use` reads `.nvmrc` where supported). Check `node --version` in the same shell used to start the server. Node 22.12+ on the 22 line is temporarily supported. `.npmrc` rejects incompatible dependency installation.
2. Run `npm ci`. Copy `.env.example` to `.env.local` and configure the canonical site origin and public Supabase URL/key for the intended environment. Never paste privileged keys into `NEXT_PUBLIC_*` values.
3. Run `npm run doctor -- --offline` for configuration checks. Run `npm run doctor` for bounded, read-only API probes. Use `npm run doctor -- --production` to load the production environment files, matching `next build`/`next start`. Existing shell environment variables take precedence, as in Next.js.
4. Run `npm run dev` yourself. Its preflight validates runtime/configuration and prepares map workers. Builds and `npm start` also run preflight. Preflight does not contact the database, mutate settings, or prevent explicit demo work during an outage. Both public DB values may be absent for demo; partial/malformed values fail. Public releases require live configuration and HTTPS origins.
5. For production previews, set `NEXT_PUBLIC_SITE_URL`, run `npm run build`, then `npm start`. Public environment values are baked into the browser bundle: rebuild when the project URL/key/origin changes. The user's server must be restarted deliberately to use the new build.

The ignored `.tools/node/node.exe` can run scripts on this workstation, but is not a portable runtime distribution or an instruction to freeze an old patch release. If Node/npm are missing from PATH, install/select the supported runtime before the standard commands. Running `next` directly bypasses npm lifecycle preflight.

## Local database independent of hosted availability

Use Docker and the versioned `supabase/config.toml` (PostgreSQL 17) with `npm run db:start`. This starts the local database/auth/API stack, not the Next.js application. Container images may require an initial download. Copy the local CLI public connection settings into your local environment; keep staging and production separate.

`npm run db:reset` destroys local development data and rebuilds migrations plus synthetic fixtures. Use only a disposable local stack; inspect the target first. Never reset a linked hosted database or copy production private data to seed files. `npm test` uses embedded PostgreSQL/PostGIS without Docker, but does not prove real Auth, PostgREST, email or container compatibility.

Apply migrations in order. There are currently eight migration files; 008 provides optional background-push storage. Feature activation also needs its sender/key setup. Use versioned migrations for existing databases; `supabase/setup.sql` is generated for new empty projects only. `supabase/verify-release.sql` is the owner-run read-only schema/RLS/grant audit. Preserve a backup and record migration history before hosted changes.

## Diagnose missing favourites or discovery

1. Check the Favourites saved count and the current browser origin/profile. Saves live in `minarah:follows:v1:live` (demo has a separate key). Localhost, another port, another hostname and another browser have separate storage. Read the IDs in browser developer tools; do not clear storage as a repair step.
2. Inspect the request with `query.kind = "followed"`. A 503 is unavailable data, not an empty selection. Note `X-Request-Id` and correlate the server event. No timetable publication is required for the mosque identity to appear. An HTTP 200 missing an ID needs an ID/project/RLS investigation.
3. Run doctor in the same network/environment as the failing app. `dns` means name resolution failed; confirm the configured project reference against the provider dashboard, project status, and DNS from another network. Do not infer data deletion or auto-change the project URL. A free hosted project might be paused, but check its actual state.
4. `authentication` means check public key/project matching; `permission` means inspect public grants/RLS; `schema` means compare applied migrations and schema cache; `timeout`/`network`/`upstream` mean check provider and network health. Never fix permissions by disabling RLS or using a service key for public reads.
5. Compare saved UUIDs with the publicly readable records. The recorded pilot imports are Block A and Block G; Block F requires actual record evidence. Existing import SQL uses `ON CONFLICT (slug) DO NOTHING`, retaining IDs. Recreating a mosque creates a different UUID and cannot repair old favourites automatically.

Application diagnostics emit only fixed reason/stage categories and request references. Configure the host/APM to exclude request bodies, credentials, cookies, query strings carrying database filters, private contacts and exact visitor coordinates. Do not enable raw SDK error logging to troubleshoot this flow.

## Health and release checks

`GET /api/health/live` returns process liveness without database access. It is intentionally not readiness. Doctor probes public Auth settings, mosque/schedule relation shape, search and nearby calls; it prints no returned mosque rows or secrets. A successful doctor run does not prove all migrations are applied, auth email works, or writes are authorized. Do not expose a database health endpoint that generates an upstream query on every anonymous poll.

Release order: reviewed code + migrations → local quality checks → disposable staging migration → public and authenticated staging acceptance → backup/rollback review → production migration/deploy → external smoke checks. Use `npm run test:e2e:existing` against a developer-started server. `npm run test:e2e` starts its own test server; obtain the user's agreement before running it here. `npm run test:live` creates records and requires the documented dedicated staging accounts/acknowledgement; never point it at production.

## Backup, restore and incident ownership

The platform owner must inventory the real provider plan, backup schedule, retention, encryption, independent storage and restore privileges. Configure PITR for the proposed <=15-minute recovery point. Take independent encrypted logical exports where supported and keep credentials/exports outside Git. Database exports are not substitutes for separately backing up storage objects or identity-provider settings.

Every month restore into a new isolated environment, verify all mosque UUIDs, published revisions, memberships, audit references, extensions and RLS, then execute public and authenticated smoke tests. Record elapsed restore time and latest recovered timestamp in an operational record. No backup or restoration has been performed by adding this runbook.

For an incident: record UTC start time, affected routes and request references; assign an incident owner; check dependency/configuration changes; restore service with the smallest proven action; verify from the application host and a public client; communicate impact and recovery; add a regression/runbook improvement. Never silently repopulate real mosques from fictional fixtures. If restoring changes IDs or loses recent writes, stop the cutover and reconcile before publishing traffic.

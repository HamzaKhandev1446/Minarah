# Minarah: free pilot and Supabase exit plan

Date: November 19, 2026. Status: planned; no new infrastructure or migration deployed. Owner: application engineer for implementation; project owner for account access, product decisions and recovery. User constraint: target $0 recurring service charges for the pilot. This plan supersedes the AWS RDS default and paid reliability objectives in the [earlier roadmap](platform-roadmap.md). That roadmap remains useful for engineering principles and history.

## Outcome and boundaries

Run the existing public and admin product without Supabase: discover mosques, preserve local favourites, display published Jamaat, register/claim mosques, review representatives, manage limited moderators, publish timetables and retain audit history. Keep Next.js, strict TypeScript, the central mosque-timezone resolver and PostgreSQL/PostGIS. Preserve domain behavior while replacing infrastructure boundaries.

Free hosting is a constrained pilot, not an unlimited availability commitment. Growth must remain possible through capacity upgrades without changing the domain model. Do not provision paid services, purchase a domain, or enable automatic paid upgrades under this plan. Development effort, an owner's computer/internet and operational attention are not free infrastructure supplied by a provider.

This document authorizes no implicit production cutover. The current task is planning; milestones below are future implementation packages. Existing Supabase integration remains active until a tested release replaces it. Immediate recovery is tracked separately in [the two-mosque runbook](../docs/two-mosque-recovery.md).

## Target decisions

| Concern            | Decision                                                                                | Conditions and limits                                                                                                                                                                                                   |
| ------------------ | --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database           | Neon Free, ordinary PostgreSQL with PostGIS                                             | Separate production and staging projects; match tested engine/extension versions. Use portable SQL and logical exports.                                                                                                 |
| Application        | Existing Next.js modular application and server actions                                 | No microservices rewrite. Feature use cases own behavior; adapters own provider details.                                                                                                                                |
| Hosting            | Retain the current Vercel origin if Hobby eligibility is confirmed                      | Free-to-visitors does not itself establish eligibility. If ineligible, validate an alternative host in a separate compatibility spike before selecting it; do not assume Next 16 works unchanged elsewhere.             |
| SQL access         | `pg`, bounded pooled connections for requests; direct connection for migrations/exports | Parameterized queries, explicit transactions and separate restricted public/mutation roles. No database credentials in browser code.                                                                                    |
| Authentication     | Proposed application-hosted Better Auth with PostgreSQL                                 | Validate the pinned version against installed Next.js/React/Node in milestone 2. Keep auth tables separate from domain identity; no requirement for Neon-managed Auth.                                                  |
| Email              | Pluggable delivery adapter with a verified free allowance                               | Select and test delivery/domain eligibility before signup, verification and password recovery release. A paid sender domain is outside the $0 plan unless already owned. Do not disable confirmation to fit the budget. |
| Favourites         | Preserve existing device-local IDs and storage keys                                     | Account sync is a separate feature. Same origin and UUIDs preserve continuity; different browser origins cannot share local storage automatically.                                                                      |
| Maps               | Retain current maps/place-search integration                                            | Review current provider terms and quotas; preserve attribution and list/manual-location fallback. No new paid map API.                                                                                                  |
| Jobs/push          | PostgreSQL outbox and bounded dispatcher when needed                                    | Inventory existing push subscription/scheduler dependencies. Preserve subscriptions and make unsupported background delivery explicitly unavailable until a real sender passes delivery tests.                          |
| Quality/operations | Existing tests plus real PostgreSQL staging, CI, structured logs and restore drills     | Choose monitoring/export scheduling within verified free allowances. No free-provider uptime guarantee is assumed.                                                                                                      |

Neon currently lists 100 CU-hours and 1 GB database storage per project, 5 GB monthly public transfer, mandatory sleep after five idle minutes, and up to six hours/1 GB of restore history. Compute or transfer exhaustion suspends access; storage exhaustion blocks growth writes. Recheck these terms before provisioning. [Neon plan documentation](https://neon.com/docs/introduction/plans). PostGIS is supported: [extension documentation](https://neon.com/docs/extensions/postgis).

Better Auth supports a PostgreSQL adapter; its compatibility and account migration still need implementation evidence. [Adapter documentation](https://better-auth.com/docs/adapters/postgresql). Verify hosting eligibility against [Vercel terms](https://vercel.com/legal/terms), not an assumption based on charitable purpose.

## Boundaries and data ownership

Request flow: browser → validated route/action → application use case → feature repository → PostgreSQL. Authentication resolves a trusted domain user before an authorized use case executes. The browser never chooses a database role or supplies a trusted user identity.

Extend the existing `src/server/repositories/public-directory.ts` boundary. Add repositories/use cases for schedules, memberships, onboarding/review, QR and push. Update `src/server/auth.ts`, `src/proxy.ts`, auth callbacks/actions, admin actions and environment/preflight scripts. Inventory all Supabase imports and SQL dependencies, including `auth.users`, `auth.uid()`, email/claims helpers, role grants, triggers and extension-dependent jobs.

Retain SQL migrations as reviewed artifacts. Keep legacy Supabase migration history immutable; build a versioned plain-PostgreSQL baseline plus an explicit data conversion/import process. Generate and review auth schema SQL before applying it. Never replace production security functions with the minimal auth stubs used by embedded tests.

Use a stable application user UUID and a separate external/auth identity mapping. Preserve existing domain UUIDs, foreign keys, audit actor references and mosque QR codes. Database row-level policies must reference a trusted transaction-local identity. Public reads use a public-only role; mutations use a non-owner role without BYPASSRLS. Verify identity reset on pooled connection reuse, cross-mosque isolation and all security-definer grants/search paths. Auth storage access gets its own least-privilege role.

Do not assume password hashes or sessions are portable. Test a supported import path; otherwise require a verified recovery/login flow and invalidate old sessions. Never merge accounts or grant administrator membership solely because a new sign-in supplies a matching email. Bootstrap the initial platform owner through a recorded operator procedure.

## Ordered milestones and acceptance gates

Estimates are engineering effort for one experienced developer after required access is available, not delivery dates. External recovery, account setup and email verification can extend the schedule. Each milestone includes its own tests, spec update and reviewable release notes.

| Milestone                                  | Deliverables                                                                                                                                  | Exit evidence                                                                                                                                                        | Effort                                                  |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| 0. Restore existing pilot                  | Follow the recovery runbook; confirm A/G versus F; recover source records, UUIDs and backup                                                   | Real public nearby/search/detail and same-browser favourites work; published times retain their genuine provenance                                                   | 0.5–2 days after access; provider recovery time unknown |
| 1. Establish portable database             | Dependency inventory, Neon staging, local plain Postgres/PostGIS, migration/import commands, restricted roles, direct SQL public repository   | Clean database reproducible from migrations; contract tests match existing search/detail/followed/nearby behavior; cold/warm reads measured                          | 2–4 days                                                |
| 2. Replace identity and authorization      | Better Auth compatibility spike, domain identity mapping, sessions, email verification/recovery, RLS context, login/logout/callback migration | Real staging login/recovery, revoked membership and cross-user/cross-mosque denial; pooled connections never leak identity                                           | 3–6 days                                                |
| 3. Complete admin and operational adapters | Drafts, preview, transactional publication, revision conflicts, audit, registration/review, moderator nominations, QR; inventory push jobs    | Owner saves private draft and publishes; moderator edits only allowed fields; second publication archives/audits correctly; unknown write outcome never auto-retries | 3–5 days                                                |
| 4. Prove migration and recovery            | Encrypted export, isolated import, UUID/foreign-key/count comparisons, restore drill, mobile/desktop tests, load/quota measurement            | All data reconciliation checks pass; recovery timings recorded; no source references or Supabase network calls required by target runtime                            | 2–4 days                                                |
| 5. Cut over and observe                    | Write freeze, final export/import, same-origin deployment, smoke checks, reversible release and monitoring                                    | Both real mosques, favourites, admin publication, QR and auth work on target; source preserved read-only; production quota review                                    | 1–2 days plus observation                               |

Planning range: roughly 3–5 engineering weeks, recalibrated after the identity spike. Immediate mosque recovery does not wait for the full migration. Milestones 1–3 can progress with synthetic staging data while source recovery continues; real data cutover cannot.

## Test matrix and release definition

- Public: nearby radius, multilingual/name search, both slugs, followed UUIDs, mosque with no timetable, genuine empty results, DNS/timeouts, cold start and quota rejection. An outage never becomes a fictional mosque or an empty favourites list.
- Favourites: add, reload, remove, failed lookup, partial missing IDs, history restoration and same-origin migration; demo/live stores stay separate. Test actual recovered UUIDs in addition to synthetic fixtures.
- Admin: validated inputs, verified identity, owner/moderator/platform boundaries, draft privacy, stale revision, duplicate submission, ambiguous save/publish response, history and audit atomicity. Preserve future effective dates and mosque timezone behavior.
- Onboarding: representative review, claims, verified-email nominations, two-moderator cap, rejection and account recovery without accidental privilege grants.
- Data: row counts and checksums where practical, all primary/foreign keys, UUIDs, QR codes, latest published bundles, archived revisions, audit actors and publication timestamps. Never test writes against production fixtures as a staging shortcut.
- Delivery: clean install, formatting, lint, strict types, unit/real PostgreSQL integration, production build and mobile/desktop staging browser acceptance. Record existing failures before attributing them to migration. Use developer-started servers under repository guidance.

Removal is complete only when target builds, local development, CI, migrations, auth, public/admin APIs and enabled jobs run without Supabase credentials, SDKs, CLI or hosted services. Keep historical migrations/notes labelled as legacy rather than deleting evidence.

## Free-tier operating budget and recovery

Assign the project owner to review usage weekly and after every release. Reserve 30% headroom for exports, incidents and bursts. Track compute, transfer, database size, connection concurrency, email and app-host allowances. Warn at 60%; investigate projected monthly exhaustion at 70%; freeze optional expansion and agree a capacity response at 85%. Never spread one production database across free accounts to evade quotas.

The app's visible-page refresh and monitors can keep a database awake. Test realistic active sessions before committing capacity. A 0.25-CU database awake continuously for a 30-day month consumes 180 CU-hours (0.25 × 24 × 30), above the listed free compute budget. Mosque count alone cannot predict cost. Do not add keep-alive pings to defeat sleep. Pause hidden-page polling, deduplicate concurrent reads, debounce search and bound results; change refresh behavior only with specified freshness tests. Keep schedules uncached initially; any later public cache needs invalidation and honest stale-state behavior.

Use frequent database-independent liveness checks and lower-frequency budgeted directory probes. Record errors without secrets, private contacts or precise visitor coordinates. A scheduled probe must not itself consume the compute allowance by preventing sleep.

Configure an encrypted logical export before every migration/cutover and at least daily while live data changes. Keep seven daily and four weekly exports in an owner-controlled destination outside Neon, bounded by its actual free capacity; keep decryption material separately. Select a verified existing storage account and scheduler before declaring this implemented. A second copy on the owner's encrypted device provides independent recovery; if unattended scheduling is unavailable, record the manual duty and missed-run risk. Export transport also consumes quota. Alert on backup age and restore monthly into an isolated database.

Pilot objectives: measure warm p95 public lookup under 1 second and cold first-request completion within the existing 10-second deadline at agreed load. A miss is a rollout issue to resolve, not evidence for blindly increasing retries. Aim for recovery point within 24 hours and recovery within one working day when an operator and destination are available; prove these with drills. These are internal objectives, not an SLA. The earlier 15-minute recovery point/99.9% availability proposal is not a commitment for this free configuration.

At quota exhaustion or unavailable backup storage, preserve data and report limits honestly. Paid expansion requires a separate budget decision. Better architecture provides a straightforward growth path; it cannot guarantee a permanently free hosted service at arbitrary traffic.

## Cutover and rollback procedure

1. Confirm hosting/email eligibility, source access, target accounts, regional latency and a tested independent backup. Preserve the current origin so browser saves survive.
2. Rehearse import and identity mapping in isolated staging. Use migrations/transformations appropriate to the target, not `supabase/setup.sql` pasted into a new provider.
3. Put source admin writes into maintenance mode; stop old jobs. Export a final consistent snapshot, record counts/checksums and copy target data. Confirm there is one authoritative writer.
4. Deploy the tested target build with server-only secrets. Rebuild any changed public configuration. Verify real public data and existing favourites before enabling target writes.
5. Verify restricted admin publication and audit using an agreed controlled record/workflow. Keep source read-only and its backup until reconciliation and rollback validation finish.
6. Before target writes, rollback may revert the app/configuration to a reachable source. After target writes, freeze again and reconcile new changes before reversing. If the source remains unavailable, rollback means the tested target app release or target backup/maintenance mode, not switching back to a known dead endpoint.

## Next implementation package

Start with milestone 0 recovery and milestone 1 inventory/portable read adapter. Record unresolved dependencies: Supabase project status/export, original mosque IDs, Block F/G clarification, Vercel account/eligibility, free Neon ownership, email sender and independent backup destination. No secret values belong in this plan. Track execution in [STATUS](STATUS.md) and [feature 022](features/022-free-platform-migration.md).

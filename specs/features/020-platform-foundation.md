# 020 — Product platform foundation

Status: implemented locally; hosted recovery and later roadmap phases remain pending.

Related requirements: DATA-01, PUB-01 through PUB-05, SCH-01, SCH-02 and UX-01. Direction: [platform roadmap](../platform-roadmap.md), [ARC-13](../architecture.md#arc-13--developer-owned-platform-and-operational-boundaries-november-5).

## User outcome

Developers can detect runtime/configuration and public dependency failures predictably. Visitors can distinguish saved mosques that failed to load from an empty favourites list. Infrastructure can evolve behind a public directory contract without rewriting prayer rules.

## Scope

Implement runtime/environment preflight, read-only doctor, process liveness, a provider-specific public repository behind a typed contract, structured safe diagnostics and explicit favourites failure/missing-result messaging. Define the database/platform strategy, operational runbook and delivery milestones.

No hosted database migration, reset, provider switch, paid provisioning, account sync or automatic app-server startup is part of this first increment. Full identity/mutation adapter extraction, real-stack CI, external alerts, backups and restore/cutover rehearsals are sequenced follow-up work, not implied by this repository extraction.

## Acceptance criteria

- [x] **PLAT-01:** Supported Node runtime and valid environment pass preflight; unsupported runtimes, partial/invalid origins and recognized privileged public keys fail without exposing values. Explicit credential-free local demo remains available.
- [ ] **PLAT-02:** Doctor uses Next environment precedence, distinguishes offline validation from live probes, exits nonzero on failure, and never writes records or prints raw responses/secrets.
- [x] **PLAT-03:** Public reads use a domain-shaped repository contract, preserve anonymous access and published-only mapping, and share one 10-second deadline with SDK retries disabled.
- [x] **PLAT-04:** DNS, timeout, auth, permission, schema and upstream failures return recoverable 503s with correlated allowlisted diagnostics. Invalid backend payloads never become demo results. Malformed client JSON alone gets the input-error response.
- [x] **PLAT-05:** Empty favourites require no provider access. Existing saved selections remain untouched on lookup failure or missing rows; UI explains failure/unavailability rather than asking users to save again. A mosque without a published schedule remains a result.
- [x] **PLAT-06:** Process liveness is independent of database connectivity. A successful liveness response does not claim readiness.
- [x] **PLAT-07:** Plan identifies database/identity coupling, target stack, staged migration and rollback, ownership, recovery targets, scaling triggers and verification gaps.

## Data and security

No schema or data writes. Preserve RLS, audit and transaction contracts. Diagnostics serialize only fixed categories; never provider error messages, SQL, IDs, coordinates, tokens or private content. No fallback to synthetic data, weakening of authorization, persistent timetable caching or clearing of browser saves.

## UI and accessibility

Existing Favourites layout gains semantic status text for failed or partially unavailable saved selections. Existing retry controls remain. Empty-list invitation is reserved for zero saved IDs. No visual redesign or new storage model.

## Verification plan

Use unit/integration tests for runtime/config guard, real SDK transport fault injection, published mapping, shared deadline, privacy and semantic status rendering. Run full existing database/domain regression, lint, strict types and build. Run doctor read-only and report network limitations. Real browser flows, hosted data recovery, auth/publication and a backup restore require their own evidence.

## Implementation record

Core changes: `scripts/{preflight,doctor}.mjs`, `src/server/repositories`, typed failure diagnostics, discovery handler, liveness handler and favourites status. Tests: `directory-reliability.test.ts`, `preflight.test.mjs` plus existing regression suite. Database changes: none. Results and outstanding acceptance evidence are recorded in [STATUS](../STATUS.md).

Checked criteria describe local implementation evidence: preflight unit cases; SDK HTTP/transport fault injection and shared-signal assertions; existing anonymous/published mapping tests; static React status rendering; direct liveness invocation; reviewed roadmap. They do not establish real-browser or hosted acceptance. PLAT-02 remains partially verified: offline checks pass and the real command reports DNS failures with exit 1 in both sandboxed and escalated runs; successful hosted readiness remains unverified.

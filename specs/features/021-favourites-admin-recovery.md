# 021 — Favourites and administration recovery

Status: in progress. User authorized fixes and completion of the existing admin phase on November 5, 2026.

## Scope and user outcomes

Visitors can explicitly add/remove a mosque, retain it after reload, and distinguish a backend outage from an empty selection. Authorized representatives can save private drafts, review and publish exactly their changes, recover from conflicts and uncertain network outcomes, and see publication history. Moderators remain limited to daily-time drafts.

Recover the existing hosted service when authorized access is available; do not replace or recreate real mosque records to hide an unavailable database. The user's app-server preference remains in effect; temporary server verification has been requested separately.

## Acceptance criteria

- [ ] **REC-01:** Browser checks cover add, reload, remove and failed lookup without changing saved UUIDs; real Parsa Citi records load through the live API.
- [ ] **REC-02:** Invalid editor input/draft identity causes no write; server membership and database authorization both remain enforced.
- [ ] **REC-03:** Save/publish failures distinguish validation, conflict, definite rejection and unknown outcome. Unknown outcomes require reloading before another write; confirmed publication is not misreported as failed when cache refresh fails.
- [ ] **REC-04:** Editor feedback survives its own successful publication refresh; future schedule start dates are preserved; moderator-protected Friday sessions/overrides are submitted in database canonical order.
- [ ] **REC-05:** Authenticated staging acceptance uses current search/editor controls and proves private draft, two publications, history, access denial and sign-out. No synthetic acceptance records enter production.
- [ ] **REC-06:** Existing unit/database regression, typecheck, lint and build pass; hosted/browser limitations are recorded independently.

## Security and data

Never retry an uncertain publication automatically. Preserve reviewed memberships, anonymous public reads, stable IDs and atomic audit publication. Local code changes do not grant real account roles. No schema migration is needed for server-side canonical ordering. Do not disable RLS or substitute fictional prayer times.

## Verification and dependencies

Use server-action regression tests, the real PostgreSQL/PostGIS suite and current browser acceptance. Verify hosted project status/endpoint before making recovery changes. Initial evidence: independent DNS resolver returns ENOTFOUND for the configured project while resolving supabase.com; production homepage returns 200 and discovery returns 503; Supabase CLI lacks an access token; saved Vercel credentials return 403; Chrome computer-use access was denied. None of these establishes data deletion. Actual project recovery requires an authenticated operator session.

Implementation results belong in [STATUS](../STATUS.md). This work extends [020](020-platform-foundation.md) and the existing [admin phase](004-009-mvp-completion.md), without claiming a completely verified hosted product from local tests alone.

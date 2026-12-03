# 022 — Free pilot and Supabase-independent platform

Status: planned. User requested a saved plan on November 19, 2026; implementation/cutover has not occurred.

## Scope

Deliver the phased [free-platform migration plan](../free-platform-migration-plan.md). Restore the current pilot independently through the [two-mosque recovery runbook](../../docs/two-mosque-recovery.md). Keep domain rules, IDs, history, existing user workflows and strict server/database authorization. Target a $0 pilot with measured quotas; preserve a portable paid growth path without enabling it automatically.

## Acceptance criteria

- [ ] **FREE-01:** Original pilot identities are reconciled and real live search/detail/nearby/favourites verified; historical scripts are not misrepresented as recovered current data.
- [ ] **FREE-02:** Plain PostgreSQL/PostGIS migrations and public SQL adapter pass contracts with restricted roles and no Supabase runtime dependency.
- [ ] **FREE-03:** Replacement authentication, verified identity mapping, recovery and session revocation pass staging acceptance; pooled connections preserve authorization isolation.
- [ ] **FREE-04:** Admin, onboarding/review, moderator limits, QR and enabled jobs work through target adapters; drafts remain private and publication/audit atomic.
- [ ] **FREE-05:** Data/identity reconciliation preserves UUIDs, publication metadata and audit references; same-origin favourites survive cutover.
- [ ] **FREE-06:** Free hosting/email eligibility, quota monitoring and independent encrypted backup destination are verified; restore drill records achieved recovery point/time.
- [ ] **FREE-07:** Quality, cold/warm latency, mobile/desktop and failure tests pass; final write freeze, single-writer cutover and post-write rollback procedure are rehearsed.
- [ ] **FREE-08:** Application, CI, migrations and enabled jobs run without Supabase credentials/SDK/CLI; legacy history remains documented. No unapproved paid resource is required for the pilot.

## Verification record

Planning only. No criteria above are marked verified. Formatting and local documentation links are checked separately from implementation acceptance. Implementation evidence belongs in [STATUS](../STATUS.md); existing local recovery work remains tracked in [021](021-favourites-admin-recovery.md).

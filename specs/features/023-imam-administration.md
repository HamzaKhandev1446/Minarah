# 023 — Imam and associate administration

Status: in progress. Authorized November 19, 2026.

## Outcome and scope

An imam or reviewed mosque representative signs in with an individual confirmed account, manages only assigned mosques, edits and intentionally publishes Jamaat times, and manages up to two limited associates. Associates use their own confirmed accounts and save daily-time drafts for review. Existing owner/admin/editor permissions are preserved; associate publication remains prohibited unless the user explicitly changes that product rule. Complete the existing Supabase implementation while keeping the saved provider-exit plan separate.

Implement password recovery, clear admin navigation, post-registration associate nomination/cancellation/removal with database authorization and audit, and release/setup instructions. Retain existing registration/claim review, schedule preview, revision conflicts, unknown-write recovery, Friday sessions, date overrides, timezone resolution and publication history. Nominations appear to the nominated confirmed email on sign-in; no automatic invitation email is claimed.

## Acceptance criteria

- [ ] **ADMIN-01:** Login, registration/confirmation, resend, forgotten password, password replacement and sign-out are accessible and handle errors without exposing tokens or account existence. Password replacement requires a server-verified session.
- [ ] **ADMIN-02:** Reviewed owner/admin can nominate up to two associates, cancel pending nominations and revoke associate access. Editors/associates/strangers cannot manage the team. The same rules hold in direct database calls.
- [ ] **ADMIN-03:** Only the nominated confirmed email can accept. Concurrent operations serialize per mosque; stale removals cannot affect replacements; re-invitation can reactivate a revoked moderator without downgrading stronger roles. Team changes are audited atomically.
- [ ] **ADMIN-04:** An imam sees assigned mosques, clear draft/publication controls and history. Associates can save daily-time drafts only. Cross-mosque reads/writes, stale revisions and unauthorized publication are rejected.
- [ ] **ADMIN-05:** Real hosted onboarding for the two pilot mosques verifies confirmed accounts, approved memberships, associate acceptance/revocation, private drafts, publication and public refresh. Staging test data never enters production.
- [ ] **ADMIN-06:** Relevant tests, SQL/RLS tests, strict types, lint and build pass. Browser/email/hosted checks and deployment are recorded independently. Migration and account setup requirements are explicit.

## Safety and operations

No shared/default password or automatic role based on sign-up. Database owner performs first platform-admin bootstrap for a confirmed account; reviewed claims assign existing mosque authority. Preserve existing mosque UUIDs, data and publication history. Auth callbacks use the configured canonical origin and fixed destinations. All team writes are transactional RPCs; application roles cannot alter memberships/audit directly. Ambiguous write responses require reload before retry.

Hosted email settings, operator migration access, target imam accounts and separate staging identities remain dependencies. This specification does not claim they exist. User controls local app-server startup; browser test server permission requested separately. Current evidence belongs in [STATUS](../STATUS.md).

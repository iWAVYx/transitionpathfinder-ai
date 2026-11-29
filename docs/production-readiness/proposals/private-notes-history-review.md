# R1 / P2 — Confidential Notes and History

## Completed Source and Local Component Work

- [x] Reviewed all six named endpoints together: list/create confidential notes; recent history; history roster; keyset history pages; loaded-record export.
- [x] Bind every request to the initiating account and require current explicit student access. Private reads recheck access before returning; exports recheck requested IDs and organization scope. Owner/admin status alone is not accepted by the application guard.
- [x] Confidential notes load all counted pages rather than silently stopping at 200. Errors, missing counts, malformed/duplicate rows and wrong identities do not become an empty list. Private database errors are not exposed.
- [x] Note saves use one client request UUID as both record and source identity; require current editing proof and confirm exact saved author, student, content and receipt. No automatic retry or false success. A lost response leaves a minimal account/student-specific request marker in session storage, never note text; saves remain blocked until that exact saved note is observed. Cross-device/cleared-storage recovery remains the existing conditional deferral, not a new guarantee.
- [x] Notes, profile audit, full activity history and organization history clear former-account/student content and ignore departed replies. Notes show a retryable loading error; uncertain saves retain their text and explain the confirmation step. Role/demo layouts and document formats are not redesigned.
- [x] History display no longer requests raw audit metadata. Parent IDs are validated then omitted; exports retain only the existing approved projection. Keyset/count/filter/export checks remain intact, with account-bound requests and stricter row identity checks.
- [x] Reproduced the existing database bypass: platform admins can read private evidence without current student access, and old authors/admins can read student audit rows after access loss. This is a concrete R1 privacy finding, not additional feature scope.
- [x] Prepared separate draft 18: restrictive current-student-access policies intersect existing evidence/audit SELECT policies; private-note writes hold the existing reviewed editing-authority boundary, preserve contributor/admin semantics, reject impersonation, and prevent scope/identity conversion. Ordinary evidence and studentless audit semantics are unchanged. No current records or hosted permissions were modified.
- [x] 196 focused application/UI/history cases and 19 disposable database component cases pass. The service-role test grants table access and bypasses row policies, then verifies the exact private-note trigger rejection rather than a generic permission denial. The component tests use original policies and an explicit authority stub; the full proposal correctly refuses that stub. This is not proof of native locks or a full migration-chain install.

Final application verification: **7,065 tests across 417 files**, **196 focused notes/history checks**, **44 readiness/inventory contracts**, TypeScript and the environment-file-free staging/service-worker build all pass. The database component suite has **19 passing cases**. These results do not substitute for the two database integration checks below.

## Remaining P2 Closure Checklist — Fixed Scope

- [ ] Run the draft against the exact existing authority helpers and full 225 + 41 + 17 baseline, verify the resulting complete 225 + 41 + 18 chain and final catalogue/grants. Keep the prior separate 15-migration rollout batch separate; do not infer a production pending-migration count.
- [ ] Verify native private-note writes versus access removal/role changes, both transaction orders and commit/rollback; check retained author privacy, explicit-access admin behavior, cached/raw clients and unchanged unrelated routines/policies. The existing helper's prior race proof is useful but does not alone prove this new trigger integration.
- [ ] Record the final P2 disposition after those checks. All six P2 endpoints remain review-required until then. Inventory remains 54 endpoints: 16 scoped verified, 38 review-required (P1=24, P2=6, P3=8); P4 remains locally complete.

Target legacy-note/consent impact and canonical/ledger promotion belong to existing R3. Exact authorized staging and hosted role/access/export acceptance remain R4/R5. No new gate or roadmap feature is added. Report polish and the Parent Pilot/Snapshot remain deferred.

## Packaging and Operational Limits

Draft 18 is unapplied review SQL with a fixed-path private trigger and no new client RPC/grant. It changes current-student SELECT requirements and private-note insert/update/delete behavior, including raw/service paths: a service write without an authenticated actor is rejected for private notes. Legacy counselor-scope records with different kind/subject fields need target preflight before rollout. A student cascade may stop at retained private notes; this preserves the existing safe-deletion restriction and is not an erasure implementation.

Do not deploy this source as fully accepted private-note protection without the database packet. The current source pre/post checks improve behavior, but are not transaction-held authority by themselves. No hosted migration, deployment, publication, AI/provider call, account change or production action was performed.

[Local evidence](../evidence/private-notes-history-local-2026-11-29.json) · [Database component output](../evidence/private-notes-history-local-2026-11-29.tap)

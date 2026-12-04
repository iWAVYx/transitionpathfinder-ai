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

## P2 Closure — Source and Disposable Database Complete

- [x] Complete 225 canonical + 41 prior control + 18 separate review-draft installation passed with the real authority helpers. Existing unrelated routines, policies and triggers were preserved; new restrictive policies and private helper grants were checked.
- [x] All 28 cross-role insert/access-removal races passed in both transaction orders with commit and rollback, observing actual database lock waits.
- [x] All eight administrator update/delete races passed in both orders with commit and rollback. Changes to another author's private note now hold the separate administrator permission as well as explicit student editing access.
- [x] Final disposition: all six P2 endpoints are source/disposable verified. Inventory is 54 endpoints: 22 scoped verified and 32 review-required (P1=24, P3=8). P4 remains complete for its recorded local scope.

[Native proof](../evidence/private-notes-history-native-2026-11-29.json) · [36 passing cases](../evidence/private-notes-history-native-2026-11-29.tap) · [Successful verification run](https://github.com/iWAVYx/transitionpathfinder-ai/actions/runs/46355108475).

The previous local evidence remains a historical component snapshot. Target legacy-note impact and canonical/ledger promotion remain R3; authorized staging rollout and hosted acceptance remain R4/R5. The seven fixed gates and full roadmap are unchanged.

## Packaging and Operational Limits

Draft 18 is unapplied review SQL with a fixed-path private trigger and no new client RPC/grant. It changes current-student SELECT requirements and private-note insert/update/delete behavior, including raw/service paths: a service write without an authenticated actor is rejected for private notes. Legacy counselor-scope records with different kind/subject fields need target preflight before rollout. A student cascade may stop at retained private notes; this preserves the existing safe-deletion restriction and is not an erasure implementation.

Source and disposable database verification are complete; do not deploy without the reviewed database packet and release authorization. The current source pre/post checks improve behavior, but are not transaction-held authority by themselves. No hosted migration, deployment, publication, AI/provider call, account change or production action was performed.

[Local evidence](../evidence/private-notes-history-local-2026-11-29.json) · [Database component output](../evidence/private-notes-history-local-2026-11-29.tap)

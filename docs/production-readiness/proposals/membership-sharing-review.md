# P3 Membership and Report Sharing

## Completed Reader Batch — November 30

- [x] Review all eight P3 operations and identify their current shared dependencies.
- [x] Membership and share-link lists load every counted page; failures and partial data cannot become empty success. Duplicate and wrong-parent rows are rejected.
- [x] Check explicit student access before and after membership reads; check report identity and current student access before and after share-link reads.
- [x] Batch optional profile-name lookup without silently accepting lookup failures.
- [x] Clear membership state when account/student changes; ignore departed reads and mutation notifications. Membership and share-link failures have visible retry controls.
- [x] Verify 60 focused tests, including real-component account/student changes and existing report journeys; TypeScript passes.

## P3 Closure — December 1, Source and Disposable Database Complete

- [x] All six writes bind the initiating account, student and loaded member/report/link identity: guardian edit/removal, team edit/removal, link creation/revocation.
- [x] Database transactions verify actual results and persist exact request receipts. Concurrent duplicate requests cannot repeat a removal or create a second link. Suppressed writes and rollback cannot produce success.
- [x] Uncertain attempts survive refresh without storing private member details or link capabilities. Checking an unfinished request waits for its transaction; an unused identity is permanently closed so late requests cannot run after a new attempt is enabled.
- [x] Membership removal/status changes retain the explicit remove-history or keep-read-only choice atomically. Retained messages are frozen; future messages remain inaccessible.
- [x] Report links remain permanently closed after the last student-access proof is lost, including after re-addition. Trust Center's existing caller-owned, revoked-only closure remains available.
- [x] Ninety-two native cases pass, including real lock waits for access changes across all seven roles, commit/rollback, changed request identities, stale membership, recovery and suppressed writes.
- [x] Complete 225 canonical + 41 prior control + 19 separate review-draft installation passes. Unrelated routines, policies and triggers are unchanged. Private implementation and receipt grants, public RPC owner/search path and raw-write restrictions are verified.
- [x] Ninety focused application checks and TypeScript pass. All eight P3 endpoints are source/disposable verified; hosted acceptance is still R5.

[Native evidence](../evidence/membership-sharing-native-2026-12-01.json) · [92 cases](../evidence/membership-sharing-native-2026-12-01.tap) · [Database run](https://github.com/iWAVYx/transitionpathfinder-ai/actions/runs/46756126866).

Inventory: **54 endpoints, 30 scoped verified and 24 P1 review-required**. Review-required does not mean defective. R1 also retains its already identified composed/raw writers. The broad app run passed 7,102/7,104; two Student Voice checks failed intermittently and then all 12 tests in that file passed in isolation. Their timing/initialization concern is recorded under existing P1, not silently marked fixed or added as another gate.

## Release Packaging Limits

Draft 19 is unapplied review SQL and must travel with these six changed callers. R3 still owns canonical/ledger promotion, target preflight, receipt retention/operational review and ordered rollout; do not deploy the source alone. Resolving an uncertain request may write only its private, content-free cancellation receipt; normal lists without a pending request remain reads. Request receipts are retained to prevent unsafe replay.

No hosted records, permissions, migrations, deployments, publications, AI calls or production changes. The seven fixed release gates and full deferred roadmap remain unchanged.

# Remaining Planning Access and Release Package

**Current release scope — November 21:** [Fixed PR #211 production checklist](../pr211-fixed-release-scope.md). Seven release gates distinguish mandatory safety/release work, conditional restrictions and deferred improvements. All TF-01–TF-26 notes and historical evidence remain retained; older counts are not additional release tasks.

This is the bounded source-review checklist under existing Workstreams 4.1, 5.2 and 5.3. It does not authorize a migration, staging publication, main merge or production access.

The selected review covers **54 endpoints in 12 named modules**. Sixteen have scoped verification. The other 38 are grouped into P1–P3 below; **38 is a review scope, not 38 confirmed bugs or 38 new features**. P4 is complete for source/local review; hosted acceptance remains R5. The inventory records source hashes and rejects new/removed handlers, changed source or missing classifications until re-reviewed. It is not a global call graph or a whole-platform security certificate.

| Batch | Endpoints | Concrete Remaining Work |
| --- | ---: | --- |
| P1 — Student Records and Planning | 24 | Check profile/student access, goal/action creation and mutation, BridgeForward profile/options/fit/snapshot reads and writes, complete loads, exact returned identities, loaded versions and linked-report side effects. Remove false empty/success results and preserve account/student context in consumers. |
| P2 — Confidential Notes and History | 6 | Preserve the existing contributor-specific note restriction; review explicit student proof, account/student changes, safe errors and confirmed note identity. Verify existing history keyset/export guards against current source and retain intentional author/admin semantics for separate privacy review. |
| P3 — Membership and Sharing | 8 | Verify exact loaded member/student/actor identities and confirmed side effects. Retain the chosen chat-history access option and permanently retired report links after removal/re-addition. Recheck cached clients under the final package. |
| P4 — Personal Drafts | 4 completed locally | [Completed source/local checklist](personal-draft-safety-review.md): truthful reads, loaded snapshot/receipt checks, safe task destinations and account-lifetime handling. Exact-release hosted acceptance remains R5. |

Known findings are attached to their source families in [the machine-readable inventory](student-planning-endpoint-inventory.json). Entries requiring review do not all represent newly confirmed vulnerabilities. Existing document/storage/worker/rights/report/PPT, organization, directory, channel, licensing/billing and provider work remains in the full roadmap and its own evidence; this selected inventory does not silently close those scopes.

## P2 Confidential Notes and History — November 29

The six-endpoint P2 bundle is source/disposable verified, including 36 native races and the complete draft 18 replay. [Completed work and exact remaining checks](private-notes-history-review.md). The verified seventeen-draft order below remains unchanged; draft 18 is verified after those 17, but remains review SQL pending canonical/ledger promotion and authorization.

## P1 Student Lifecycle and Remaining Saves — November 21 Components

- [x] Route recommendation action creation and legacy action status through the existing receipt-checked planning transactions.
- [x] Reject mismatched self-profile replies and unavailable creator accounts; confirm student, relationship and optional license responses before reporting setup success.
- [x] Require owner, loaded revision and an actual deleted student receipt; reject zero-row success.
- [x] Guard student-list/onboarding submissions against departed contexts and uncertain repeated writes; expose list-load failure.
- [x] Make non-self student creation/relationship/license setup atomic with caller RLS, profile locking and exact receipts; separate fourteenth draft passes 27 local/28 native cases and full-schema replay.
- [ ] Persist/reconcile uncertain creation intent and onboarding completion across reloads.
- [x] Inventory all 143 reachable student foreign-key dependencies in the complete schema and verify creator-relationship deletion cascades in actual Family/Educator/Student smoke. Correct deletion wording to avoid promising full erasure.
- [ ] Finish coordinated retained-record/restrictive-reference/storage/provider deletion and competing dependent-write review.
- [x] Confirm exact recommendation calendar/prep receipts; use valid follow-up categories and reject cancelled, foreign or past meetings.
- [ ] Review composed meeting/channel saves, extracted-goal bulk saves and trusted writers; hold recommendation parent/authority proof through commit.

[Scope and limitations](student-lifecycle-save-path-review.md). These checked application components do not close the lifecycle transaction work, whole P1, or hosted acceptance.

## P1 Meeting Save Batch — November 21

- [x] Make meeting completion, follow-up creation/linkage and activity one verified transaction; reject stale/repeated completion.
- [x] Verify held editing authority across 28 cross-role removal races, competing completions and cached-client access loss (28 local/59 native cases; full schema replay).
- [x] Require exact loaded revisions and saved receipts for normal meeting-field edits; prevent the status-only completion bypass.
- [x] Guard field/completion submissions, current-account document rendering, uncertain results and explicit saved-record reloads; expose failed child reads.
- [x] Explain restrictive student-deletion references without leaking database identifiers or promising full cleanup.
- [ ] Implement durable creation-outcome recovery with deletion tombstones; reconcile onboarding completion separately.
- [ ] Complete coordinated student deletion and remaining creation/template/channel/bulk/trusted save transactions.

[Exact scope and remaining actions](meeting-save-review.md). These closures do not mark all meeting writers, student lifecycle or Workstream5 complete.

## P1 Goals and Actions — November 21 Components

- [x] Confirm exact creation/update/deletion replies, actor/student identities and supplied loaded revisions before reporting success; no service fallback or write retries.
- [x] Read all goal/action pages with exact counts; expose unavailable data and current edit capability instead of false empty success.
- [x] Guard the student action panel and family/general/educator action-page replies against departed contexts; preserve read-only controls where current capability is available. Uncertain writes require saved-record refresh.
- [x] Recognize both legacy `complete` and current `completed` values in affected role counters; display legacy teacher actions as Educator without rewriting stored records.
- [x] Prepare the additive tenth review draft for existing/current action values. All 44 local and 44 native constraint cases pass; the full 225 + 41 + ten-draft schema and 35 authenticated value combinations pass. [Scoped evidence](../evidence/planning-goals-actions-verified-2026-11-19.json).
- [ ] Finish transaction-held access and competing/cached/trusted-writer review for remaining action CRUD/goals and other planning paths. The normal RPC components are listed below; raw/trusted paths and broader planning handlers remain separate review scopes.
- [x] Verify the normal-update atomic action/activity/report-marker RPC, current proof held through commit, loaded revisions and access-removal/competing-write races. Separate eleventh draft:39 local/74 native cases,32 observed removal races, two competing updates and a cached recheck pass; full225+41+eleven-draft schema and real linked-report smoke pass. Raw completion writers remain outside this bounded component. [Scoped evidence](../evidence/action-completion-atomicity-verified-2026-11-20.json).
- [x] Require the student and loaded revision on every normal goal-status request, including direct API callers (2026-11-21). This closes the omitted-context validation gap; transaction-held status/creation verification is tracked below.
- [x] Guard the remaining normal action-creation screens: report recommendations, partner suggestions, resources and PPT prep. They share actor/request/student-bound receipts, duplicate-click fencing, departed-reply suppression and uncertainty controls. Resource/partner load failures remain visible; the resource picker uses plain saved-status language. [Scoped source/local evidence](../evidence/planning-action-creators-verified-2026-11-19.json).
- [x] Verify normal goal/action deletion through current-proof, loaded-version, exact deleted-row receipts and commit/rollback removal/competing races. Separate twelfth draft:40 local/106 native cases,56 removal races,eight competing cases,two cached rechecks and full225+41+twelve-draft real-schema verification pass. Existing raw/trusted deletion remains separately open. [Scoped evidence](../evidence/planning-record-delete-verified-2026-11-20.json).
- [x] Verify the thirteenth draft for normal goal/action creation and goal-status saves: held editing proof, exact receipts, linked-report binding, duplicate/stale rejection and full-schema integration. All88 local/185 native cases pass, including84 removal races, six competing writes, three cached rechecks and four report-binding races. Full225+41+thirteen-draft installation passes. [Scoped evidence](../evidence/planning-record-write-verified-2026-11-21.json).
- [x] Complete the named caseload reader/capability component: read-only overview, all exact-count pages, current explicit student access, accurate current readiness, explicit errors, departed-account fencing and read-only controls. No implicit invitation acceptance or fictional live heatmap. [Scoped evidence](../evidence/caseload-readers-local-2026-11-21.json).
- [x] Retire the quick-action raw insert: use the verified creation RPC and preserve request/actor/student receipts and uncertainty handling. Existing stored category values remain unchanged.
- [x] Validate exact student detail and edit-capability reads against current account/student proof; Owner/admin is not implicit editing access. These reader fixes do not close student creation/deletion/self-profile lifecycle.
- [ ] Finish remaining raw/trusted planning writers (extracted goals, meeting actions, channel linkage/status, recommendation calendar/meeting prep and privileged seed routines), student creation/deletion/self-profile/list lifecycle, and BridgeForward review.
- [ ] Finish P2 note/history authority and privacy. Quick-note prechecks/receipts/lifetimes are strengthened, but transaction-held note authority and contributor/private-note semantics remain open.

The eight goal/action endpoint entries remain **review-required** until those database and remaining-consumer gates close. P1 as a whole remains open. The tenth draft changes only two CHECK constraints, not RLS, routine grants or existing records. It is separate from the nine-draft routine catalogue below and is not a canonical migration or a hosted change.

## Verified Review-Draft Order

The 225 canonical migrations and 41 prior control drafts remain separate from these seventeen source/disposable-verified drafts (drafts16–17 are detailed below). The pre-existing 15-migration rollout batch remains separately tracked; it must not be double-counted as new canonical files. No new canonical filename, ledger entry or target installation is introduced here.

1. Retire the legacy admin document override — `document-admin-grant-retirement/retire-admin-document-grants.review.sql`.
2. Bind document grants to their actual parent — `document-permission-parent/bind-document-permission-parent.review.sql`.
3. Restrict original-file grant scope — `document-original-access/restrict-original-file-grants.review.sql`.
4. Expose reviewed-only document summaries — `document-summary-scope/separate-reviewed-summary-access.review.sql`.
5. Permanently retire document grants after final access loss — `document-grant-lifecycle/retire-document-grants.review.sql`.
6. Contain legacy visibility and unsafe raw deletion — `document-legacy-privacy/restrict-legacy-document-visibility.review.sql`.
7. Save rights reviews atomically — `rights-status-consistency/atomic-rights-review.review.sql`.
8. Guard shared roadmap and personal goal progress — `progress-access-consistency/guard-progress-access.review.sql`.
9. Guard Student Voice answers — `student-voice-consistency/guard-student-voice.review.sql`.
10. Preserve existing and current action values — `action-item-value-compatibility/allow-current-action-values.review.sql` (two CHECK constraints only; no new or modified routines).
11. Atomic normal action updates — `action-completion-atomicity/atomic-action-update.review.sql` (verified source/disposable component; one authenticated-only RPC and one private timestamp trigger helper).
12. Current-proof normal goal/action deletion — `planning-record-delete/atomic-planning-delete.review.sql` (source/disposable verified; one authenticated-only RPC, no new triggers or changed table grants).
13. Normal goal/action creation and goal-status saves — `planning-record-write/atomic-planning-write.review.sql` (source/disposable verified; two authenticated RPCs and a private goal revision helper/trigger).
14. Atomic student/creator-relationship/license setup — `student-creation-atomicity/create-student.review.sql` (source/disposable verified; one authenticated-only SECURITY INVOKER RPC, preserving existing policies/grants/routines/triggers).
15. Atomic meeting completion/follow-ups/activity — `meeting-completion-atomicity/complete-meeting.review.sql` (source/disposable verified; one authenticated-only RPC, one private revision helper and one revision trigger).

Paths above are relative to `docs/database-proposals/`. Their tested order and hashes are collected from the fresh disposable installation. The packaging collector snapshots the routine catalog **after the 225 + 41 baseline and before the first separate draft**, preserves all 56 original installer/catalog stage scripts, runs all existing separate-draft verifiers, then captures the final catalog.

The first-nine routine catalogue remains scoped historical evidence. The fresh tenth-draft full-schema verifier confirms an unchanged before/after routine/policy/grant/catalog snapshot; the eleventh draft separately verifies its two new routines, one new trigger and unchanged existing catalogue. The twelfth draft adds one deletion RPC without changing existing routines/triggers. The thirteenth adds two creation/status RPCs and one private goal-revision helper/trigger while preserving all existing routines/policies/grants/data. The fourteenth adds one caller-RLS student-setup transaction and preserves the existing catalogue. Final combined canonical packaging remains open.

## Workstream 4.1 Packaging Gates

- [x] Preserve the first nine source/disposable-verified drafts and their tested order.
- [x] Verify the additive tenth value-compatibility draft after that chain, preserving the existing routine/policy/grant catalogue and all action rows.
- [x] Prepare a dedicated fake-credential disposable-only collector for owners, security modes, search paths, effective execution grants and body/definition hashes.
- [x] Verify and retain its fresh before/after catalog: 24 additions, three reviewed existing-helper changes, no removed or unrelated changed routines. The fresh run preserves all 56 original stages, all nine draft hashes and 272 unchanged routines. [Verified package evidence](../evidence/planning-release-package-verified-2026-11-16.json); [proposed routine catalogue](../evidence/planning-release-package-catalog-2026-11-16.json).
- [ ] Review the captured catalog and routine inventory for the final release. Capturing metadata does not grant routine approval.
- [ ] Promote the final reviewed chain to canonical files and exact ledger records after prerequisites/installation-state review. Do not blindly rerun partially installed drafts.
- [ ] Finish the current target legacy/consent/creator/prompt/retention and unfinished-work impact review under 4.2/5.4, with separately authorized target access.
- [ ] Freeze exact application, separate worker, schema, ledger and environment identities; complete ordered pause/drain/cutover and rollback procedures.
- [ ] Run final combined package regression and the authorized coordinated staging release/acceptance before considering production.

Hosted/provider acceptance remains under Workstreams 3/7. Staging rollout and main/production remain under 6/8 and separate authorization. The previous broader regression results are retained historical evidence; the package catalog run does not claim to rerun all earlier native regression cases.

## Separate Draft 16 — Creation Recovery and Deletion Safeguards

- [x] Prepared minimal lifecycle receipts, owner-bound status read, deletion tombstones and immutable student IDs.
- [x] Prepared restrictive document/meeting deletion boundaries; existing files and notes are preserved.
- [x] Local database and application receipt checks pass.
- [x] Native/full-schema replay verification: 43 local /47 native cases;225+41+16 complete replay.
- [x] Browser/onboarding recovery source/local integration; see [scoped checklist](student-creation-ui-recovery-review.md).
- [ ] Hosted recovery acceptance, unresolved-outcome resolution and safe external cleanup.
- [ ] Canonical packaging and separately authorized hosted rollout/acceptance.

See [component checklist](student-lifecycle-recovery-review.md). The preceding fifteen drafts retain their own historical proofs; this sixteenth draft now has its own passing full-schema proof on exact source613d9045 (run44947295433).

## Separate Draft 17 — Unknown Requests and Exact Student Cleanup

- [x] Explicit server closure fences late linked-student creation; the UI clears only a confirmed closure.
- [x] Atomic cleanup of student activity, notifications and saved partner associations; shared directory records remain.
- [x] Nine soft-reference guards and two existing conversation/history cascade corrections preserve unresolved content and retention choices.
- [x] Exact native/full-schema evidence:80 local/91 native cases and225+41+17 replay;6,985 application tests,125 final focused checks and the isolated build pass.
- [ ] Self-profile/ownership-retired outcomes, external cleanup, historical orphan disposition and authorized hosted acceptance.

See [scoped checklist](student-request-resolution-review.md). This remains a separate review draft; no canonical migration or hosted installation is claimed.

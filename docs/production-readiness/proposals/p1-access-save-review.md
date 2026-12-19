# P1 Access and Save Review — Fixed Release Scope

**December 14 — R1 source and disposable review complete. R2 remains open.** [Completed checks and remaining actions](planning-document-boundary-review.md) include the final goal and action permissions, 278 database checks, 7,474 unit tests, 72 offline checks and 41 reviewed Storage and scheduling files. The Documents page now matches the server when rescans are paused. Hosted writer inventory, external work reconciliation and isolated provider acceptance remain open. Earlier updates below are historical.

**December 14 — All four calendar and preparation controls passed source and isolated verification.** [Checklist and evidence](calendar-controls-review.md) cover creation, editing, deletion and preparation completion, with 7,470 local tests and 45 database cases. The remaining R1 decision concerns direct goal/action privileges and trusted document writers, coordinated with R2. R3–R7 remain open. Earlier dated progress notes below are historical.


**December 8 — Recommendation calendar/PPT saves source/disposable complete:** both panels now use protected saves, exact receipts and refresh-safe non-replaying recovery. **7,421 unit tests, 59 native cases, TypeScript and clean staging build** pass through 225+41+27 replay. [Completed checklist and boundaries](recommendation-save-review.md). All explicitly named related-writer groups are now verified in this bounded scope. **R1 overall remains open for its existing final raw/composed-writer reconciliation; R2–R7 remain open.** Older snapshots below are historical. No hosted changes.


**December 8 — R1 extracted-goal bulk saves source/disposable complete:** atomic selected-goal saves, exact receipts, refresh-safe pending identity and explicit non-replaying recovery verified. **7,400 unit tests, 38 native cases, TypeScript and clean staging build** pass through 225+41+26 replay. [Completed checklist and handoff](extracted-goal-batch-review.md). **Remaining identified R1 group: recommendation calendar/PPT saves.** R1 overall and R2–R7 remain open; no hosted changes. Older snapshots below are historical.


**December 7 R1 related-writer update:** the channel record/copy/status/recovery boundary is source/disposable verified with 55 native cases and the complete draft25 sequence. This does not change the curated 54/54 endpoint inventory. Remaining related writer groups are extracted-goal bulk saves and recommendation calendar/PPT saves. [Channel completion and release handoff](channel-mirror-save-review.md).


## Completed December 2 — Source/Local Batch

- [x] Resolve the recorded Student Voice initialization race. The editor stays unavailable until the loaded revision has initialized its draft and saved-row state; it cannot accept an edit that the initialization effect then replaces. Existing stale-save/draft preservation tests and the full suite pass.
- [x] `getBridgeforwardProfile`: check initiating account when supplied, explicit student access and partner-only restriction before and after reading; reject wrong-parent rows and preserve read failures.
- [x] `listHighSchoolOptions`: complete counted pagination with stable ordering, unique IDs, exact student matching, current access checks and truthful failures.
- [x] `getFitReview`: distinguish genuine absence from a failed query; verify student identity and current permission.
- [x] `listReadinessSnapshots`: complete counted pagination, stable version/ID ordering, unique IDs, parent checks and current permission.
- [x] Profile, Fit Finder and Readiness Snapshot pages: account-keyed state, initiating-viewer reads, cancelled departed requests, hidden stale-student content, explicit retryable failures, and departed mutation callbacks cannot refill the next student's UI.
- [x] Validation: 66 focused cases, all 7,158 unit tests across 424 files, TypeScript and environment-file-free staging build pass. No SQL or hosted changes.

[Evidence](../evidence/p1-bridge-readers-local-2026-12-02.json).

## Completed Five-Write Batch — December 2, Source/Disposable

- [x] `upsertBridgeforwardProfile`: exact viewer/student/request and loaded revision, transaction-held editing proof, immutable creator/parent and confirmed saved row.
- [x] `upsertHighSchoolOption`: safe request-bound creation, exact existing option/student revision and confirmed edit.
- [x] `deleteHighSchoolOption`: exact loaded option identity, atomic deletion confirmation and no false zero-row success.
- [x] `upsertFitReview`: same save protections plus preferred-option parent validation. Student deletion still cleans linked options/reviews correctly.
- [x] `generateReadinessSnapshot`: reads current profile, options, review and middle-school voice in one transaction; uses `age_band='middle'` and `ms-support`, retains actual meeting voice, and reserves the snapshot version atomically. No model/provider calls.
- [x] All three pages retain only an opaque pending request across refresh. Uncertain requests are reconciled before reading the current rows; unused identities are permanently cancelled so late requests cannot run after retry is enabled. Departed callbacks cannot refill another student's page.
- [x] Raw authenticated/service-role table writes cannot bypass the reviewed path. Current permission is held using the previously verified authority helper; Owner/admin still needs explicit student access and partner-only actors remain denied.
- [x] All 69 native cases pass: five operations, rollback, stale identity, all-role permission behavior, access-removal races, source-write waits, concurrent version allocation, suppressed writes, exact replay/cancellation and student cleanup. Full 225 canonical + 41 prior control + 20 separate review-draft sequence passes. Unrelated routines/policies/triggers are preserved.
- [x] All 7,207 unit tests across 425 files, TypeScript and environment-file-free staging build pass.

[Evidence](../evidence/bridgeforward-writes-native-2026-12-02.json) · [Native cases](../evidence/bridgeforward-writes-native-2026-12-02.tap) · [Successful run](https://github.com/iWAVYx/transitionpathfinder-ai/actions/runs/46910132164).

Draft 20 remains unapplied review SQL. The five new callers and the database draft must be packaged/deployed together under R3/R4; do not deploy the source alone. R3 must retain receipt retention/preflight, canonical/ledger promotion and trusted legacy-writer restrictions. The sequence counts above are disposable verification, not a production pending-migration count.

## Completed Program/Student Review — December 3, Source/Local

- [x] `getProgramEligibility`: counted complete reads, validated unique IDs and visible profile parents, explicit current access and stable partner-role checks. Failed/incomplete queries do not become “not eligible.”
- [x] Dashboard and BridgeForward public-page eligibility: initiating-account requests, immediate hiding of previous-account results, late-response cancellation, clear retryable failures. Signed-out visitors make no private eligibility request; mixed partner roles retain the existing flags.
- [x] `listStudents`: stable counted pagination plus row validation, duplicate rejection, current access checks and partner-only restriction. Errors return an explicit failed-load result, never a successful partial list.
- [x] `getStudent` and `canEditStudent`: retained exact identity, explicit canonical permissions, before/after profile access checks and failure handling verified with existing caseload tests. No Owner/admin permission shortcut.
- [x] Reviewed all six lifecycle/access endpoints together and reused the existing creation, closure, deletion and native race evidence. Three read/capability endpoints close; the three mutation/recovery dispositions below remain open.
- [x] 192 focused server cases, three eligibility lifetime cases, all 7,239 unit tests across 427 files, TypeScript and the environment-file-free staging build pass. No new SQL or native run.

[Evidence](../evidence/p1-program-student-review-2026-12-03.json).

## Completed Three Lifecycle Dispositions — December 4, Source/Disposable

- [x] `ensureOwnStudentProfile`: stable account-bound serialization, durable identity receipt and permanent retirement after deletion/unlinking/ownership change. Recovery waits for the original transaction and reads its outcome without creating or repairing a profile. Missing/retired identities remain unconfirmed. Normal ensuring retains later license attachment.
- [x] `createStudent`: only the reviewed actor/role/field-checked RPC can insert a student. Raw client/service-role inserts, private implementation calls and any remaining diagnostic entry points are denied. Existing exact relationship/license receipts and closed-request reservations remain intact. Legacy privileged demo create/reset endpoints stop before any account or student mutation; the Owner page presents read-only inventory and a public demo link.
- [x] `deleteStudent`: exact owner and loaded revision are checked inside a database transaction; raw client/service-role deletion is denied. Linked reports, Pathway Builder responses and license assignments now block removal instead of becoming silently detached. Previous document, meeting, conversation and saved-content guards remain in place, including the user's retained-history choice. Empty owned profiles can still be removed with existing tombstones/cleanup.
- [x] 28 native cases pass, including six authorized role setups, partner denial, raw/legacy bypass denial, lost-reply recovery, simultaneous self creation, rollback, permanent identity retirement, current-version/owner deletion, linked-data retention and later license attachment. The full **225 canonical + 41 prior controls + 21 separate review drafts** installs successfully; unrelated routines/policies are preserved.
- [x] All **7,249 unit tests / 428 files**, TypeScript and the environment-file-free staging build pass.

[Evidence](../evidence/student-lifecycle-boundary-2026-12-04.json) · [Native cases](../evidence/student-lifecycle-boundary-2026-12-04.tap) · [Successful run](https://github.com/iWAVYx/transitionpathfinder-ai/actions/runs/47131584783).

These are verified restrictions, not completed document/storage/provider/account-erasure cleanup. Broader cleanup and cross-device recovery remain retained roadmap work; retired/unknown identities need support review. Draft21 and the new recovery/removal callers must be packaged together under R3 before any authorized rollout. Do not deploy the callers alone. No hosted migration, production access or new release gate.

## Completed Goals and Actions — December 4, Source/Disposable

### Eight of Eight Normal Endpoints Completed

- [x] `listGoals`
- [x] `createGoal`
- [x] `updateGoalStatus`
- [x] `deleteGoal`
- [x] `listStudentActionItems`
- [x] `createStudentActionItem`
- [x] `updateStudentActionItem`
- [x] `deleteStudentActionItem`

Retained atomic creation/completion/deletion proofs now include refresh-safe creation recovery. Only an opaque account/student/request identity is stored; current reads wait for the original transaction and confirm commitment or permanently cancel an unused identity. A delayed request cannot revive a cancelled identity. Goal/action editors, caseload quick actions and resource/partner action recommendations use the shared recovery flow. Stale/departed replies cannot clear another scope's pending request.

All **7,289 unit tests / 432 files**, TypeScript and the environment-file-free staging build pass. All **68 native cases** and the complete **225 canonical + 41 prior controls + 22 separate review drafts** pass, including all seven roles, assigned-reader restrictions, removal/role-lock waits, rollback and retired IDs. [Evidence](../evidence/planning-endpoint-final-2026-12-04.json) · [Native cases](../evidence/planning-endpoint-final-2026-12-04.tap).

Draft22 and its callers must be packaged together under R3. Receipt retention/account erasure and target preflight remain package concerns. Raw goal/action table privileges are not retired by this draft; the already identified composed/raw writers remain below. No canonical/hosted migration or release authorization.

## Earlier Related Writer Inventory — Superseded by December 14 Results

The nine normal meeting-save endpoints, six template-write endpoints, complete readers and bounded six-table direct-write retirement are now source/disposable verified ([completed meeting checklist](meeting-save-review.md)). Remaining R1 writers: channel action/calendar mirrors; extracted-goal bulk saves; recommendation calendar/PPT writes. The identified Owner demo account create/reset paths are already restricted; do not recount that completed disposition. Other final raw/composed-writer dispositions remain required as already listed in the fixed release scope. They are not new gates and are not erased by completing a normal endpoint.

Current bounded inventory: **54 endpoints, 54 scoped verified, 0 review-required**. The curated P1 endpoint checklist is complete; R1 remains open for the related writers above. R2–R7, all TF-01–TF-26 roadmap items, deferred report polish and the Parent Pilot/Pathway Report Snapshot follow-up remain unchanged. Source/disposable verification is not hosted acceptance, release authorization or a production merge.

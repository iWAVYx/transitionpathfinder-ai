# P1 Access and Save Review — Fixed Release Scope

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

## Remaining Fixed P1 Endpoint Checklist — 15

### Student Lifecycle and Access — 6

- [ ] `ensureOwnStudentProfile`
- [ ] `listStudents`
- [ ] `getStudent`
- [ ] `canEditStudent`
- [ ] `createStudent`
- [ ] `deleteStudent`

Reuse existing creation/recovery/deletion and caseload proofs. Complete raw/trusted entry-point, full-package and remaining UI dispositions; do not restart passed component work.

### Goals and Action Items — 8

- [ ] `listGoals`
- [ ] `createGoal`
- [ ] `updateGoalStatus`
- [ ] `deleteGoal`
- [ ] `listStudentActionItems`
- [ ] `createStudentActionItem`
- [ ] `updateStudentActionItem`
- [ ] `deleteStudentActionItem`

Reuse atomic creation/completion/deletion proofs. Remaining work is the already identified raw/trusted/composed writers and final shared access/save disposition, not new planning features.

### Program Eligibility — 1

- [ ] `getProgramEligibility`: complete and error-checked student/profile/role reads with current, consistent visibility.

## Existing Related Writers — Still Under R1

Meeting creation/agenda/status/templates; channel action/calendar mirrors; extracted-goal bulk saves; recommendation calendar/PPT writes; privileged seeds. Their final raw/composed-writer dispositions remain required as already listed in the fixed release scope. They are not new gates and are not erased by completing a normal endpoint.

Current bounded inventory: **54 endpoints, 39 scoped verified, 15 review-required**. P1 remains open. R2–R7, all TF-01–TF-26 roadmap items, deferred report polish and the Parent Pilot/Pathway Report Snapshot follow-up remain unchanged. Source/disposable verification is not hosted acceptance, release authorization or a production merge.

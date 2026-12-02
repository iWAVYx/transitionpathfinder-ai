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

## Remaining Fixed P1 Endpoint Checklist — 20

### Student Lifecycle and Access — 6

- [ ] `ensureOwnStudentProfile`
- [ ] `listStudents`
- [ ] `getStudent`
- [ ] `canEditStudent`
- [ ] `createStudent`
- [ ] `deleteStudent`

Reuse the existing creation/recovery/deletion and caseload proofs. Complete raw/trusted entry-point, full-package and remaining UI dispositions; do not restart previously passed component work.

### Goals and Action Items — 8

- [ ] `listGoals`
- [ ] `createGoal`
- [ ] `updateGoalStatus`
- [ ] `deleteGoal`
- [ ] `listStudentActionItems`
- [ ] `createStudentActionItem`
- [ ] `updateStudentActionItem`
- [ ] `deleteStudentActionItem`

Reuse the existing atomic creation/completion/deletion proofs. Remaining work is the already identified raw/trusted/composed writers and final shared access/save disposition, not new planning features.

### BridgeForward Writes and Eligibility — 6

- [ ] `upsertBridgeforwardProfile`: current viewer/student identity, expected loaded revision, transaction-held editing proof, actual saved row and uncertain-result handling.
- [ ] `upsertHighSchoolOption`: same checks plus exact option parent and safe new-option identity.
- [ ] `deleteHighSchoolOption`: loaded option/student identity, actual deletion confirmation and retry safety.
- [ ] `upsertFitReview`: exact student/revision and preferred-option parent, saved confirmation and uncertainty handling.
- [ ] `generateReadinessSnapshot`: complete error-checked source reads, correct middle-school Student Voice fields/prompt keys, current editing proof, atomic version/source binding and saved confirmation. The existing code queries `grade_band` rather than the current `age_band` voice field and silently ignores those source-query errors; this remains an existing snapshot-path blocker.
- [ ] `getProgramEligibility`: complete and error-checked student/profile/role reads with current, consistent visibility.

The next coherent implementation batch is the five BridgeForward writes together, reusing the confirmed transaction/request pattern rather than adding more features.

## Existing Related Writers — Still Under R1

Meeting creation/agenda/status/templates; channel action/calendar mirrors; extracted-goal bulk saves; recommendation calendar/PPT writes; privileged seeds. Their final raw/composed-writer dispositions remain required as already listed in the fixed release scope. They are not new gates and are not erased by completing a normal endpoint.

Current bounded inventory: **54 endpoints, 34 scoped verified, 20 review-required**. P1 remains open. R2–R7, all TF-01–TF-26 roadmap items, deferred report polish and the Parent Pilot/Pathway Report Snapshot follow-up remain unchanged. Source/local verification is not hosted acceptance, release authorization or a production merge.

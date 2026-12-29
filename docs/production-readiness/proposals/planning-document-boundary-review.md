# Planning Saves and Document Operations

December 14, 2026 · PR #211 · Fixed release scope

## R1 — Source and Disposable Database Review Complete

The 54 reviewed endpoints and the related meeting, template, channel, goal batch, recommendation and calendar paths retain their earlier dispositions. [Draft 29](../../database-proposals/planning-document-boundary/planning-document-boundary.review.sql) resolves the final direct-write question. It removes table and column write grants on goals and action items for the public, anonymous, authenticated and service roles. It preserves read permissions, routines, triggers and policies. No hosted grant has changed.

The [database replay](https://github.com/iWAVYx/transitionpathfinder-ai/actions/runs/49320927400) installed 225 canonical migrations, 41 prior controls and 29 separate drafts. These counts describe a disposable installation. They do not predict the number of production migrations. All 278 final checks passed, including 24 direct-write denials, one catalog check for the six reviewed writers, and 253 tests covering planning, meetings, channel copies and extracted goals. [Results](../evidence/planning-document-boundary-2026-12-14.json) · [Detailed test output](../evidence/planning-document-boundary-2026-12-14.tap)

The application reads these tables directly. The old dynamic write helpers have no runtime callers. Reviewed document Apply saves accepted current goals as a transition profile field under the caller’s permissions. It also updates the student, review, audit and optional evidence in the transaction. The trusted client handles admission and uncertainty. Individual goal creation uses the separate batch save. The [source checks](../../../tests/planning-document-boundary.test.mjs) guard that separation. The 28 [Apply access races](../evidence/document-apply-access-races-verified-2026-11-13.json) are retained prior evidence, separate from the 278 fresh checks.

## R2 — Operation Checklist

This describes the proposed release source. Deployed versions and external work have yet to be reconciled.

| Operation | Source behavior and verified coverage | Remaining acceptance |
| --- | --- | --- |
| File upload, reservation, registration and recovery | Restricted to the staging label and isolated backend. Production requests are refused. Existing document visibility still depends on permissions. | Confirm deployed Storage policies, actual object ID, version and bytes, and interrupted upload behavior. |
| Retry scan | Same restriction. Only failed scans offer retry when enabled. A cached call is refused before file reads or admission when paused. | Verify the actual scanner result and quarantine or queue outcome against the same copy. |
| Reviewed Apply | Requires the current viewer, reviewed source, authority and one reserved slot. Uncertain results remain counted. Confirmed no-save has [narrow recovery](../evidence/document-owner-apply-recovery-verified-2026-11-13.json). | Verify the final package against current permissions and confirm the saved or held outcome. |
| Attached text review | Separate source-bound admission and save. Independent pasted-text assistance is outside this operation. | Confirm interruptions leave no unaccounted provider work. |
| Separate summary worker | Claims admitted summaries only. An unknown claim stops work. Unconfirmed processing goes to review without automatic replay. [Summary authority](../evidence/document-summary-authority-verified-2026-11-13.json) and [producer authority](../evidence/document-producer-authority-verified-2026-11-13.json) retain prior race coverage. | Confirm deployed worker identity, scheduled and service callers, interruption and actual provider cessation. |

### Completed Offline

- [x] Rechecked the [41-file Storage and schedule inventory](../evidence/document-storage-scheduled-writer-inventory-2026-12-14.json). The changed goal batch and lookup introduce no Storage or schedule entry point. The inventory covers checked-in code and configuration only.
- [x] Retained the [32 site, 4 account, 2 student limits](../evidence/document-capacity-selected-policy-verified-2026-11-05.json) and [pause and drain checks](../evidence/document-pause-recovery-native-verified-2026-11-05.json). Upload and rescan reserve two units, Apply reserves one. A timeout or an empty queue cannot release uncertain work.
- [x] Rechecked the upload and rescan restrictions, Apply separation, worker claim behavior and intercepted transport. No provider request was made.

### Remaining R2 Work in Release Order

- [ ] Reconcile deployed legacy, service and scheduled callers with the source inventory. Verify the exact worker and stop fresh starts while preserving admitted work. Record held, queued and active work before changing anything.
- [ ] For each uncertain operation, reconcile the exact receipt, saved outcome and independent provider cessation evidence. Leave unresolved work counted. Test the operator procedure for interruptions, lost replies and duplicate completion. A review entry alone does not release capacity.
- [ ] Use the authorized isolated package to verify actual Storage identity, scanner outcomes, source and access changes, worker interruption and restart. Reconcile every test object and outstanding request. The [earlier probe outline](document-storage-provider-probe-plan.json) needs the R3 package and current limits before execution. Its historical draft count is obsolete.

These are the existing R2 requirements shared with R3–R5. They do not add release gates. Keep the broader roadmap, report polish and Parent Pilot snapshot deferred. No deployment, publication, migration or production action is authorized by this review.

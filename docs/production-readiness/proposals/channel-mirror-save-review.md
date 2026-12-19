# Channel Action and Calendar Mirrors — Fixed R1 Scope

## Completed December 7 — Source and Disposable Database Verification

- [x] Primary record, requested student task, requested team-calendar entry, private link provenance and durable creation receipt commit together. Failed or suppressed writes roll the entire operation back; current message, channel, member, student editing and assignee access are held through the transaction. There is no separate-write fallback.
- [x] Channel status and linked task status now commit together with the existing task completion activity/report-staleness transaction. Loaded channel revisions reject stale writes, and independently changed tasks require review. Other record fields and deletion use exact identity/revision checks; deletion intentionally retains the separate copies, matching existing behavior.
- [x] Refresh-safe creation tracks opaque IDs only, separately by account and conversation. Unknown completion blocks another submission in that conversation. Checking waits for the original transaction, confirms committed/deleted state or permanently cancels an unused request. It never repeats creation. Malformed/unavailable browser storage blocks submission; failed checks retain the pending identity. Departed-account/message replies cannot refill the current form. Other conversations remain usable.
- [x] Active channel records require actual current membership and explicit student access where applicable. Platform Owner/admin status is not a private-access shortcut. Explicit chat removal blocks active reads/writes under both `remove` and `keep_read_only`; frozen chat history policy is unchanged. The selected task assignee also needs explicit student access. Record lists load counted pages beyond the old 50-row cutoff and reject missing counts, duplicates, changed counts and invalid loaded revisions.
- [x] Direct INSERT/UPDATE/DELETE/TRUNCATE on `channel_actions` is retired, including column grants. Only reviewed creation/write routines remain in the bounded write catalogue. Private request/provenance tables and context helpers are inaccessible to public callers. Legacy links with no verified provenance are refused for updates rather than adopted from mutable metadata. Notifications remain best-effort after confirmed writes, with current membership/preferences checked.
- [x] **7,378 local unit tests / 442 files**, TypeScript and a clean environment-file-free staging build pass. **55 native cases** pass with zero failures/skips through **225 canonical + 41 prior controls + 25 separate review drafts**; unrelated catalog objects remain preserved. Coverage includes all seven roles, wrong/stale inputs, both chat-history choices, complete rollback, actual removal/edit lock waits, commit/rollback recovery, read restrictions and direct-write/RPC grants.

[Retained evidence](../evidence/channel-record-boundary-2026-12-07.json) · [Database cases](../evidence/channel-record-boundary-2026-12-07.tap).

## Release Handoff — Existing R3–R5 Gates, Not New Features

This closes the **channel action/calendar mirrors source/disposable component of R1**, not R1 overall. Remaining R1 groups: **extracted-goal bulk saves** and **recommendation calendar/PPT saves**. The curated 54/54 inventory and completed meeting component stay closed. R2–R7 and every deferred roadmap item remain unchanged.

Draft25 and these callers are a coupled package. R3 must reconcile canonical promotion/order, exact target/ledger, receipt retention/account erasure and retained legacy unbound records; do not deploy the new callers without the reviewed database boundary or leave old callers writing after raw grants retire. The release owner must review any legacy restriction before enabling the package. Cleared-browser/cross-device or no-longer-authorized outcome reconciliation remains within the existing documented operational restriction; the application does not guess or automatically recreate. R4/R5 still require authorized staging rollout and hosted acceptance. No hosted migration, test records, AI/provider calls, publication, deployment, main merge or production change occurred in this batch.

## Historical December 6 Caller-Only Evidence


## December 6: Completed Caller Safeguards

- [x] Linked task status changes use the existing `update_student_action_atomic` transaction, including its held permission check, exact loaded task revision, completion activity and report-staleness receipt. No direct task-status write or raw fallback remains in the channel caller.
- [x] Conflicting metadata/target links, invalid identities, wrong-student responses and independently changed task statuses cannot be reported as synchronized. A concurrent task edit after reading is rejected by the loaded-revision transaction. Unconfirmed results remain visibly separate from the confirmed channel record.
- [x] Task and calendar creation responses must confirm every submitted field, including task assignee/due date/status and calendar visibility/source/relationship. Database time formatting with seconds is accepted without accepting a different time.
- [x] Shared lifecycle controls use the canonical `dismissed` state; the former `cancelled` option was rejected by the actual schema. Status labels use readable Title Case. The shared component covers all applicable role views.
- [x] Confirmed channel changes invalidate both task and calendar views. Mutation retries are explicitly disabled for promotion and update even when inherited application settings allow retries.

## Historical December 6 Open Items — Closed by the December 7 Batch Above

- [ ] Compose primary promotion, requested task/calendar creation and saved links in one held-authority database transaction. Current creation is still sequential; full returned-field confirmation does not provide rollback or protect against permission removal between writes.
- [ ] Compose channel status and linked-task status together. The task itself now uses the reviewed transaction, but the channel record can still commit first. Notifications remain best-effort after confirmed writes.
- [ ] Add durable promotion outcome/reconciliation across refresh and uncertain completion; disable/reconcile uncertain manual resubmission. Disabling automatic retries is not durable creation recovery.
- [ ] Verify bounded channel write/read access, link provenance, removal races and remaining direct writers against the complete database sequence, then retain evidence. Existing channel member checks alone are not transaction-held authority.

These are details of the existing **channel action/calendar mirrors** release item, not new release gates. Extracted-goal bulk saves and recommendation calendar/PPT writers remain the other two R1 groups. The 54/54 curated inventory and completed meeting component stay closed. R2–R7 and all deferred roadmap items are unchanged. No SQL proposal, hosted migration, fixtures, AI, deployment, publication, merge or production change is included in this batch.

Verification: 7426 full-suite unit tests passed; the final two-component UI run passed 70 tests including two added inherited-retry cases. TypeScript and the environment-file-free local staging build passed. This is local caller verification, **not database or hosted acceptance**.

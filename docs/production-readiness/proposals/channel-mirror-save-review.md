# Channel Action and Calendar Mirrors — Fixed R1 Scope

## December 6: Completed Caller Safeguards

- [x] Linked task status changes use the existing `update_student_action_atomic` transaction, including its held permission check, exact loaded task revision, completion activity and report-staleness receipt. No direct task-status write or raw fallback remains in the channel caller.
- [x] Conflicting metadata/target links, invalid identities, wrong-student responses and independently changed task statuses cannot be reported as synchronized. A concurrent task edit after reading is rejected by the loaded-revision transaction. Unconfirmed results remain visibly separate from the confirmed channel record.
- [x] Task and calendar creation responses must confirm every submitted field, including task assignee/due date/status and calendar visibility/source/relationship. Database time formatting with seconds is accepted without accepting a different time.
- [x] Shared lifecycle controls use the canonical `dismissed` state; the former `cancelled` option was rejected by the actual schema. Status labels use readable Title Case. The shared component covers all applicable role views.
- [x] Confirmed channel changes invalidate both task and calendar views. Mutation retries are explicitly disabled for promotion and update even when inherited application settings allow retries.

## Still Open in This Same R1 Group

- [ ] Compose primary promotion, requested task/calendar creation and saved links in one held-authority database transaction. Current creation is still sequential; full returned-field confirmation does not provide rollback or protect against permission removal between writes.
- [ ] Compose channel status and linked-task status together. The task itself now uses the reviewed transaction, but the channel record can still commit first. Notifications remain best-effort after confirmed writes.
- [ ] Add durable promotion outcome/reconciliation across refresh and uncertain completion; disable/reconcile uncertain manual resubmission. Disabling automatic retries is not durable creation recovery.
- [ ] Verify bounded channel write/read access, link provenance, removal races and remaining direct writers against the complete database sequence, then retain evidence. Existing channel member checks alone are not transaction-held authority.

These are details of the existing **channel action/calendar mirrors** release item, not new release gates. Extracted-goal bulk saves and recommendation calendar/PPT writers remain the other two R1 groups. The 54/54 curated inventory and completed meeting component stay closed. R2–R7 and all deferred roadmap items are unchanged. No SQL proposal, hosted migration, fixtures, AI, deployment, publication, merge or production change is included in this batch.

Verification: 7426 full-suite unit tests passed; the final two-component UI run passed 70 tests including two added inherited-retry cases. TypeScript and the environment-file-free local staging build passed. This is local caller verification, **not database or hosted acceptance**.

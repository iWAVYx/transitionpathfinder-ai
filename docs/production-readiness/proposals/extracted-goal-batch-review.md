# Extracted-Goal Bulk Saves — Fixed R1 Scope

## Completed December 8 — Source and Disposable Verification

- [x] Save the entire selected batch in one protected transaction using the reviewed goal-creation boundary. Selected fields, ownership, status, counts and unique IDs must match. A rejected or suppressed goal or receipt rolls back the whole batch, including creation receipts. No raw-write fallback or automatic retry.
- [x] Hold explicit student editing authority through the save. Owner/admin status grants no private student shortcut. All seven roles, unrelated students and ownership-removal commit/rollback waits are covered.
- [x] Reserve one opaque request ID per viewer/student before sending. Refresh retains uncertain work; another batch is blocked until the earlier outcome is checked. Browser storage contains no document or goal text. Unavailable or malformed storage blocks submission.
- [x] Checking cannot recreate goals. It waits for an in-flight transaction, confirms committed counts (including goals later deleted), or permanently cancels an unused request so a late submission cannot run. Failed or mismatched checks preserve the pending identity. Departed viewer/student responses cannot alter the new page.
- [x] Expose **Check Earlier Goal Save** after refresh, outside the discarded proposal panel. A confirmed save reloads current goals; cancellation requires deliberate review before a new batch. Existing extraction grounding/provider behavior is unchanged.
- [x] **7,400 local unit tests / 443 files**, TypeScript and clean isolated staging build pass. **38 native cases** pass without skips/failures through **225 canonical + 41 prior controls + 26 separate review drafts**. Unrelated database catalog objects are preserved.

[Retained evidence](../evidence/extracted-goal-batch-2026-12-08.json) · [Database cases](../evidence/extracted-goal-batch-2026-12-08.tap).

## Remaining Fixed Release Work

This closes the **extracted-goal bulk-save component of R1 in source/disposable verification**. The remaining identified R1 group is **recommendation calendar/PPT saves**. The curated 54/54 inventory, meeting and channel components retain their bounded closure. R1 overall and R2–R7 remain open. No deferred roadmap items are removed.

The new callers and draft26 are a coupled release package. R3 must reconcile canonical order, exact target/ledger, opaque receipt retention/account erasure and operational reconciliation after lost browser storage or lost access. Do not release these callers without their database routines. This does not retire all raw goal writers: other document Apply/trusted paths remain under the existing R2/global review. R4/R5 still require authorized rollout and hosted acceptance. No hosted migration, deployment, publication, fixtures, AI/provider call, main merge or production change occurred.

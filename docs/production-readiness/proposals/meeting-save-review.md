# Meeting Save Review — Fixed R1 Scope

## Completed December 5 — Templates, Application and Bounded Meeting Read/Write Review

- [x] `createMeetingTemplate`
- [x] `updateMeetingTemplate`
- [x] `deleteMeetingTemplate`
- [x] `upsertTemplateItem`
- [x] `deleteTemplateItem`
- [x] `applyMeetingTemplate`

- [x] Metadata, item saves/removal and deletion require exact actor/template identity and loaded template revision, confirm actual results, hold current role/ownership proof and serialize against application. Canonical Educator (`case_manager`) creation is supported alongside the retained educator/admin roles. Shared-library readers cannot edit another creator's template unless they have the existing platform-admin catalog permission; that permission never grants private student access.
- [x] Template creation has an opaque refresh-safe request and read-only outcome reconciliation; late/cancelled requests cannot silently create again. Failed metadata/item saves retain drafts; departed-account results cannot restore another account's form. Used templates cannot be deleted while saved meeting references remain; the UI explains that references can prevent removal. Existing compliance wording is retained, not replaced with new legal guidance.
- [x] Application holds explicit student editing authority plus the loaded meeting and template versions. Template items, all active goals (including more than the old 20-row cap), existing compliance entries and parent revision commit together or roll back. Concurrent edits and completion cannot produce a silent partial application or stale success.
- [x] Complete counted template lists/details and meeting lists reject partial/duplicate/foreign/changing data and visible read failures. Shared read-only templates do not expose editable controls; existing read-only meeting export remains available. Demo samples stay independent and inert.
- [x] Direct INSERT/UPDATE/DELETE/TRUNCATE on the six bounded tables is retired for anonymous, authenticated and service roles, with column-grant checks. The live disposable routine catalogue finds only the five reviewed meeting/template writers. Existing normal meeting creation/edit/completion still works through reviewed RPCs. `meeting_prep_items`, channel/calendar writers and bulk goal paths are explicitly outside this completed boundary and remain tracked under R1.
- [x] **7,389 unit tests / 440 files**, TypeScript and the environment-file-free staging build pass. **50 new native cases** and the complete **225 canonical + 41 prior controls + 24 separate review drafts** pass, retaining earlier meeting proofs. Native cases include all seven roles, private-template/Owner student-access denial, stale/foreign saves, all active goals, reference-preserving deletion, raw-write denial, recovery/role/template lock waits, rollback and normal-RPC compatibility.

[Evidence](../evidence/meeting-template-boundary-2026-12-05.json) · [Native cases](../evidence/meeting-template-boundary-2026-12-05.tap).

**Meeting-specific R1 source/disposable review is complete for the named normal and template endpoints, their shared screens/readers and six-table direct-write boundary.** R1 overall remains open for channel action/calendar mirrors, extracted-goal bulk saves and recommendation calendar/PPT writers. Draft24 and all affected callers must be included in the same R3 package; the new direct-write restrictions make source/schema coupling mandatory. Exact target preflight, receipt retention/account erasure, canonical/ledger promotion and hosted acceptance remain R3–R5 concerns. No hosted migration, deployment, publication, records, AI call, main merge or production access.



## Prior Normal-Endpoint Batch — December 5, Source/Disposable

- [x] `createMeeting`
- [x] `updateMeeting`
- [x] `addAgendaItem`
- [x] `addQuestion`
- [x] `addActionItem`
- [x] `setActionStatus`
- [x] `setAgendaItemCompleted`
- [x] `updateAgendaItem`
- [x] `deleteAgendaItem`

- [x] Meeting creation, six default agenda items and one activity entry commit together or all roll back. Partial/suppressed saves cannot report success.
- [x] Normal edits use current explicit editing authority held through the transaction, exact account/student/meeting identity, loaded parent revision and validated saved/deleted rows. Parent revisions advance for child changes; completion competes against the same parent lock/version. New follow-ups and agenda edits are refused after completion; ordinary notes remain editable with permission. Reopening a completed meeting cannot bypass completion safeguards.
- [x] Refresh-safe creation stores only opaque student/request identities. Outcome checking waits for in-flight creation, confirms the existing result or permanently cancels the unused identity. It does not retry creation. Lost replies retain the form and block duplicate submission. Departure to another account hides old form/results.
- [x] Detail reads load every counted agenda/question/action page, reject foreign/duplicate/partial rows and changing parent revisions, and recheck explicit access. Read-only users can export while editing remains unavailable. Failed meeting-list loads are visible rather than becoming an empty-success list.
- [x] Shared meeting controls retain failed drafts and require reload on uncertainty; late replies cannot update a departed meeting/account. Completed-meeting child controls are disabled. Public/demo sample creation remains independent and unchanged.
- [x] **7,338 unit tests / 436 files**, TypeScript and the environment-file-free staging build pass. **92 native cases**, including all seven roles, lost access, stale/foreign rows, complete rollback, suppressed saves, recovery and actual completion/removal lock waits, pass with the complete **225 canonical + 41 prior controls + 23 separate review drafts**. Unrelated database catalogue remains preserved.

[Evidence](../evidence/meeting-save-boundary-2026-12-05.json) · [Native cases](../evidence/meeting-save-boundary-2026-12-05.tap).

## Prior Meeting Items — Now Closed by the Template Batch Above

- [x] Template creation/edit/delete, template-item saves/removal and template application (six write endpoints), including truthful complete template reads.
- [x] Bounded raw meeting-table writer retirement, retained reviewed-RPC compatibility, and meeting-list pagination/complete reads are verified in draft24. Draft23 alone did not provide that closure.

The already-reviewed completion transaction is retained, not reopened. Draft23 and these callers must be packaged together under R3; no source-only deployment. Receipt retention/account-erasure and exact target/canonical preflight remain package concerns. The sequence above is disposable verification, not a production migration count. R1 overall and R2–R7 remain open; no hosted migration, records, AI calls, deployment, publication, main merge or production action.

The November 21 history below is preserved as prior evidence, not an additional current checklist. Student lifecycle and P1–P4 endpoint dispositions now live in the [current fixed P1 checklist](p1-access-save-review.md).

# Historical Completion Evidence — November 21

## Completed Components

- Meeting completion, all currently unpromoted follow-ups, their links and the activity entry now share one transaction. Every returned row is checked; failures roll back rather than silently skipping work. Current explicit editing proof is held through commit using the already-reviewed authority helper. Owner/admin has no implicit private-student exception.
- Completion requires the loaded meeting, student, actor and exact revision, and an upcoming meeting. Repeats/stale completions cannot add another set of tasks or activity. Existing completed follow-ups retain completed status; legacy teacher assignments map to Educator. Existing assignee behavior and report linkage are preserved: this operation creates unassigned, unlinked follow-ups as before.
- Ordinary meeting-field edits are a single conditional caller-RLS update requiring student and loaded revision, with an exact saved-row response. They cannot use `status=completed` to bypass the composed completion operation. This is not a new held-authority RPC for every meeting writer.
- A private revision trigger keeps meeting revisions advancing at microsecond precision. The UI uses confirmed revisions after field saves, serializes its field/completion writes, retains drafts on uncertainty and requires explicit reload before another attempt. Departed meeting/account replies cannot replace the current document or produce success toasts. Pending/uncertain export and profile import controls are disabled.
- Meeting reads now reject failed agenda/question/follow-up requests instead of displaying those failures as empty lists. Large-list pagination remains a separate review scope.
- Student removal now explains actual foreign-key blockers in user-facing terms. It does not expose constraint names or bypass safeguards, and it does not claim complete record/file erasure.

## Database Evidence

Separate **fifteenth review draft**, not a canonical migration. **28 local / 59 native cases** passed, including **28 observed cross-role removal races** (seven authority paths, both orders and commit/rollback), two competing completion outcomes and one cached-client recheck. Complete **225 canonical + 41 prior controls + 15 separate drafts** replay passed. Actual authenticated Parent, Educator and Student completion/follow-up/activity smoke passed. Existing routines, policies, indexed columns and triggers remain preserved except for the named new revision trigger. The new RPC and private trigger helper have fixed paths and restricted grants.

[Full-chain proof](../evidence/meeting-completion-full-chain-2026-11-21.json), [local cases](../evidence/meeting-completion-local-2026-11-21.tap), [native cases](../evidence/meeting-completion-native-2026-11-21.tap). Disposable CI run44941614755 passed on reviewed SQL head e13ab315. All297 inherited original SQL identities and56 original stage logs were independently checked; the prior student-setup proof hash also matches.

## Historical Open Items — November 21 (Superseded by the Current Checklist Above)

- Creation recovery needs a durable request/outcome record and a deletion tombstone before automatic replay can be safe. An absent student can mean never created, unavailable, or created and subsequently deleted. Reusing a browser UUID or matching names is not enough. Onboarding completion recovery must reuse a confirmed student outcome without creating again; unknown outcomes must remain blocked until reconciled. No browser-only retry workaround was added.
- Coordinated student deletion must handle retained reports/intakes/licenses, restrictive document-operation references and storage/provider cleanup. The earlier143-edge inventory remains the source of truth; the clearer error message does not complete this work.
- Meeting creation/default-agenda saves, later follow-up creation/status edits, templates and other raw/trusted meeting writers remain open. The completion transaction covers pending follow-ups visible while holding the parent lock; it does not prevent a separate writer from adding a new follow-up after completion commits.
- Channel mirrors/status and extracted-goal bulk/trusted writers still need composed transaction review. Calendar/prep recommendation parent/authority proof, BridgeForward and P2/P3/P4 remain open.

The application completion route and monotonic revision checks require this draft before rollout. Canonical promotion, ledger entries, authorized staging deployment/publication and hosted acceptance remain separate. No hosted migration, records, AI/provider calls or production changes occurred.

Final application verification: **6,914 unit tests / 409 files**, **101 focused tests**, **51 readiness/inventory/role contracts**, **72 release/security contracts**, TypeScript and the environment-file-free staging build pass. The source and copy match across1,253 runtime files. [Combined evidence](../evidence/meeting-save-verified-2026-11-21.json).

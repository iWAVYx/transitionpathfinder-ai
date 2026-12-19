# R1 / Workstream 5 — Personal Draft Safety

## Completed Source and Local-Disposable Checklist

- [x] Get and latest-list reads distinguish failure from confirmed absence, check returned owner/task identity, reject malformed/duplicate rows and return the initiating account. Latest-list remains intentionally limited, not a claim of a complete archive.
- [x] Save is create-only insert or an exact loaded-snapshot update, never blind upsert. Existing writes match account, task, record, timestamp, payload and stored destination. This protects different content even when timestamps match. Saved identity/content must be returned and verified; no-row/errors are not success.
- [x] Clear requires the same loaded snapshot and verifies the returned removed record. Missing/already-removed/changed rows cannot report success. Uncertain outcomes require reload rather than automatic retry.
- [x] All four endpoints reject an initiating-account mismatch before database access. Repository call-site search found only the latest-list resume reader; no current UI write producer needs migration. Legacy blind mutation contracts are intentionally rejected.
- [x] Resume destinations are confined to the task's canonical local route. Old unsafe stored destinations are normalized on read without changing records; arbitrary queries/anchors/redirects are not resumed. Unknown task labels use “saved work,” not coded keys. Pathway Builder terminology is aligned.
- [x] Resume card clears old-account data immediately, ignores late departed replies, makes no signed-out/loading requests and shows a plain-language retry when loading fails.
- [x] Unchanged table RLS checked in a disposable local database: seven distinct authenticated identities cannot read/write another user's drafts, cannot transfer ownership, and anonymous access is denied. Duplicate creation, exact deletion and stale snapshot behavior verified.

This closes the four P4 **source/local review entries** under R1. R1 overall remains open: P1 has24, P2 has6 and P3 has8 review-required endpoints. These38 entries are review scope, not38 confirmed defects. R5 still owns hosted acceptance of the frozen package; no new release gate is added.

## Evidence and Limits

[Machine-readable evidence](../evidence/personal-draft-safety-2026-11-21.json), [12-case local database output](../evidence/personal-draft-safety-local-2026-11-21.tap). All45 focused endpoint/React/registry cases pass, including actual PostgREST query serialization with a local mocked fetch. An initial database check reproduced equal timestamps; the final write conditions also compare saved JSON and destination. No sleep or weaker assertion was used to hide that case.

No SQL, grants, RLS or hosted records were changed. Existing direct REST access is still owner-only and is not globally forced through this server contract; privileged service-role behavior is unchanged. No native concurrent-session or hosted role test is claimed. Role labels in the local database test refer to distinct user identities under the same owner-only policy, not live profile sessions. Large draft payload transport remains subject to existing infrastructure limits; failure must not report success. Enabling new draft editors or automatic retries is outside this batch.

## Final Verification — November 29

All7,026 unit tests across415 files,45 focused cases,44 readiness/inventory contracts,TypeScript and the environment-file-free staging build/service worker pass on the final source. The12-case local database proof remains applicable to unchanged verified source. [Final verification](../evidence/personal-draft-safety-final-2026-11-29.json). No native concurrency or hosted acceptance claim is added. The full TF-01–TF-26 ledger and42 prior checklist entries remain mapped in the fixed release scope.

# R2 Document Work and Recovery

December 14, 2026 · PR #211 · Review scope only

## What Changed

- The [pre-install inventory](../../../tests/database/document-preinstall-inventory.sql) works without the proposed capacity tables. It reports grouped document scan and summary states, upload holds if present, database writer grants, and a count of possible scheduled calls. No document content, command text, names, IDs or paths appear in the result. Absent controls and missing schedules stay unknown. Incomplete visibility stops the query.
- The shared scanner now rejects redirects, keeps its 60-second deadline through the response body, and strips provider errors from failed scans. A clean result requires an explicit empty threat list and valid boolean values for any reported policy flags. Malformed entries cannot disappear during filtering and create a clean result. This applies to the existing document and channel attachment scanner. The live clean response shape still needs confirmation. An omitted or null threat list now leaves a file blocked.
- The [interruption tests](../../../tests/database/document-interruption-native.test.mjs) run the worker admission helper in a child process against disposable PostgreSQL. They stop that child after a claim commits but before its reply, during simulated provider work, or after a hold commits but before its reply. A new database connection tries both the original and updated attempt number. The checks require one reserved unit, no second claim, and a refusal to resume while the result is unresolved. They do not contact a provider or run the hosted Edge process.
- The [prior R1 and R2 inventory](planning-document-boundary-review.md) still applies. Neither the 32/4/2 policy nor the document schema changed.

## Operator Procedure for the Remaining Checks

### 1. Identify the Existing Staging Writers

Use isolated project `qgrertkqbwanerqqemph` only. Both stable public health pages returned fingerprint `c95a008f5ae678a66311b906fffd8983ca790f9fb6738c24daa60f4a906ae5c8` across 1,190 files, staging labels, sandbox payments and passing isolation. Cloudflare reported `7814afa7` and no managed gateway. Lovable reported a managed gateway. Neither website proves the separately deployed worker version.

- [ ] Confirm the deployed version and entry points for `ai-job-processor` in the isolated project. Compare its source to the reviewed worker files. Check external schedulers, service callbacks, retired clients and any outstanding invocations. Record only aggregate status and release identity.
- [ ] Run the pre-install inventory on that verified staging project using a trusted read-only transaction. Stop on incomplete access. A null schedule count means visibility or configuration is unconfirmed. Inspect active schedule targets privately, including jobs using indirect calls. Counts alone cannot identify every writer. A grant indicates capability, not a successful write through policies and triggers.
- [ ] Before a coordinated rollout, separately authorize any writer pause or change. Preserve old queued, processing, failed, held, reserved and pending work for individual reconciliation. Never delete jobs or infer a clean installation from an empty new ledger.

### 2. Resolve Interrupted Work

| Observation | Operator action |
| --- | --- |
| Unknown claim or missing worker response | Check the original operation, job, attempt and receipt under restricted access. Keep capacity counted. Do not start another generation. |
| Scanner or model call may still be running | Check the provider’s completion or cancellation evidence for that exact request. A timeout, worker exit, empty queue or clean database snapshot cannot establish cessation. Keep the hold if the provider cannot confirm. |
| Confirmed save with a lost response | Compare the durable receipt to the exact student, source revision, object identity and result. Recover that result through the supported lookup. Never submit a duplicate save. |
| Confirmed Apply with no save | Only the existing guarded Apply reconciliation may credit this case. Do not transfer its exception to uploads, rescans, summaries or text work. |
| Missing authority, mismatched source or ambiguous receipt | Retain the hold in Owner System Health. An owner review records the decision and leaves capacity reserved. Avoid recording private content in the release log. |

After the matching schema is present, use the [unified drain inventory](document-text-completion-drain-inventory.sql). Compare active, held, promised, queued and processing counts before and after interruption, including reserved text work. Reconcile every conflict, uncovered summary and uncounted operation. Keep unresolved work blocked. The count-only query never grants release or cleanup authority.

### 3. Verify the Real File and Worker

- [ ] Match the reviewed website, SQL and worker package in R3–R4. Obtain a bounded staging authorization before creating any fictional file, retaining a fixture or invoking the scanner or model.
- [ ] Verify immutable object identity, version, size and downloaded bytes. Exercise clean, blocked and uncertain scan outcomes. Establish the provider’s actual clean-response format before enabling uploads. Confirm that blocked or uncertain files cannot start a summary.
- [ ] Verify access removal and source replacement, one authorized summary, interrupted execution, no duplicate dispatch and provider cessation. Account for all retained or cleaned-up fixtures independently. Record failures or unknowns explicitly.

The earlier [provider probe outline](document-storage-provider-probe-plan.json) is planning material only. It cannot authorize an upload, delete, retry, new external call or capacity release. These remaining items are shared with the existing R3–R5 checks.

[Verification details](../evidence/document-interruption-2026-12-14.json) · [Disposable worker checks](https://github.com/iWAVYx/transitionpathfinder-ai/actions/runs/49369418252)

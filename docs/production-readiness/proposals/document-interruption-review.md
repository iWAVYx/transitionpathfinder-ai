# R2 Document Work and Recovery

December 14, 2026 · PR #211 · Review scope only

## December 16 Scanner and Worker Checks

- [x] Both stable staging endpoints matched the December 15 website identity and passed isolation with sandbox payments. Cloudflare still reported an unconfigured AI gateway and Lovable reported managed AI. GitHub lists the staging scanner credential name and the Cloudflare release workflow maps it to the scanner. No key value was read. The [September document](https://github.com/iWAVYx/transitionpathfinder-ai/actions/runs/35810041318) and [attachment](https://github.com/iWAVYx/transitionpathfinder-ai/actions/runs/35521640583) checks predate the stricter verdict rules.
- [x] Intercepted scanner requests confirmed exact file bytes, a generic filename, blocked redirects, no automatic retry, and quarantine on missing credentials, invalid or late responses, and policy blocks. These intercepted tests sent no file to Cloudmersive.
- [x] The Deno entrypoint passed 73 tests with network access disabled. Queue mismatches and ambiguous claims stopped before file or provider work. Model errors, late or missing responses and failed checks kept the job under review. A caller timeout does not prove that a provider stopped processing.
- [x] The [review bundle](../../../tests/database/r2-staging-bundle.mjs) checks the 1,283 website files, four worker sources and 83 ordered SQL entries for the staging profile. The scanner correction changes only the website since the worker review. SQL remains unchanged. Earlier database rehearsal evidence is verified against its original website and worker identities. The new worker requires its own hosted acceptance.

- [x] Four overlapping-delivery tests kept a simulated model request open during a second delivery. One claim and one provider request remained active. A successful response saved once. Access removal, source replacement and lost response saved nothing and retained review status. No duplicate request ran before or after settlement.
- [x] The [matching Cloudflare deployment](https://github.com/iWAVYx/transitionpathfinder-ai/actions/runs/40433881673) completed its antivirus configuration step. Direct verification of the current binding remains open because the local Wrangler session is signed out.
- [x] [One protected staging request](https://github.com/iWAVYx/transitionpathfinder-ai/actions/runs/49730507178) on December 16 returned `CleanResult=true` and `FoundViruses=null`. The job failed with an indeterminate verdict. No retries. Policy flag counts were unavailable, so the first result cannot establish acceptance under the revised rule.
- [x] Added 15 offline worker cases covering changes in file identity, size, version and availability at three processing boundaries. Verified the shared scanner for documents and channel attachments. All 7,565 unit tests and TypeScript passed.
- [x] [Corrected one-file check](https://github.com/iWAVYx/transitionpathfinder-ai/actions/runs/49732279604) passed at 06:14 UTC on December 16. Run f291f185 used the c9e47214 scanner, attempt 1, one fictional text request, zero retries. CleanResult was true, FoundViruses was null, all 12 policy flags were false, zero were blocked or malformed, and the verdict was clean. This verifies the direct staging credential and this clean response only. No hosted upload, worker, infected sample or AI request ran.
- [x] Verified the proposed 135-byte fictional sample against the real worker with all external requests intercepted. The exact bytes produced one simulated result bound to their digest. Replacement at the same length, truncation, extension, missing file, redirect and lost download all stopped before generation, retained both holds and prevented replay.
- [x] Ran the [website preflight](../../../tests/database/r2-website-preflight.mjs) after 13 offline checks. Both sites passed isolation but failed the candidate comparison as expected (1,190 files deployed versus 1,283 reviewed).
- [x] On December 16 both stable sites still served the same earlier c95a008f website, with staging labels, the isolated backend, sandbox payments and passing isolation. The website gateway flags remain different. Neither site provides evidence of the worker credential.
- [x] Nine additional offline cases passed. A missing URL, service credential or model credential stopped processing before the first request. Denial, rate limiting, empty or refused results and a valid body arriving after cancellation left the operation held for review without a save or duplicate call.

### Bounded Check Procedure

Before a hosted storage or worker test, run `node tests/database/r2-website-preflight.mjs` from the repository root. It makes one unauthenticated health request per stable staging site. Stop on a nonzero result. A pass establishes website identity and isolation only. Worker and database checks remain separate.

1. The [single scanner check](../../../.github/workflows/pr211-scanner-check.yml) uses only the request marker at `tests/database/r2-scan-request.txt` on the approved branch with the exact workflow subject. Review the protected staging job. The script uses one fixed fictional text file, one application request and zero application retries. It reports only the call count, boolean category, threat-list shape, aggregate policy counts, verdict and pass flag. No application database, storage or model is involved. Stop on any failed or uncertain outcome. Provider-side retries and billing are outside this check.
2. Before any worker test, verify the effective staging service URL and worker identity separately. The repository default Supabase project is different. The review bundle excludes that configuration. Never use the default target. Require an approved fictional job, verified document binding and idle producers. Use a service-authorized POST with the exact job UUID in `X-Document-Summary-Job`. The staging handler accepts only a queued document summary with zero prior attempts. An unselected staging batch is refused. Other backends retain the ordinary batch path and refuse the staging selector.
3. Check the durable job and operation receipts after any unexpected outcome, including HTTP 409. Do not resend. Confirm completion or cessation with the provider before releasing any held capacity. Keep the current 32/4/2 limits. A successful scanner check alone cannot authorize enabling uploads or prove the storage, model or worker paths.

## December 15 Staging Inventory

- [x] Verified the isolated project in the Supabase dashboard and checked both stable staging sites again. Their shared website fingerprint is unchanged. The project showed **no deployed Edge Functions**, including the summary worker. There is no existing worker version to compare or stop in this project.
- [x] Confirmed two active database schedules, channel retention and license allocation expiry. Neither routine showed direct document, job, HTTP or dynamic execution references. No worker invocation was found in tracked GitHub schedules or the staging Wrangler configuration. This does not cover arbitrary external callers.
- [x] Checked one read-only, repeatable-read snapshot at 13:27 UTC. All seven sources were unfiltered. Documents, summary jobs, unfinished jobs of any type, files in both private buckets and queued outbound requests were all zero. There were no recorded jobs to reconcile. Upload attempts, operation leases, pause controls, capacity policy, text completions and summary bindings were absent. Missing controls cannot be counted as empty ledgers.
- [x] Compared the ordered migration version list with the repository. All 210 IDs matched the first 210 files. The next 15 canonical files are documented in the [inventory](../evidence/document-staging-inventory-2026-12-15.json). Five earlier entries have no statement text. Verify actual definitions in R3 without replaying old migrations on the basis of missing text.
- [x] Verified [draft 30](../../database-proposals/document-writer-privileges/restrict-document-writers.review.sql) on [disposable PostgreSQL](https://github.com/iWAVYx/transitionpathfinder-ai/actions/runs/49550835629). It removes table-wide truncation and trigger creation from client and service roles on the two tables. The 14 test results include the suite wrapper, 12 privilege checks and one comparison covering existing policies, triggers and ordinary table and column grants. Staging still has the observed administrative grants. This finding describes database permissions only.

### Remaining R2 Acceptance

- [ ] Confirm any services outside the inspected project and check independent scanner and model activity before rollout. The database snapshot alone cannot confirm that a provider has stopped. Refresh the counts at the actual release boundary.
- [x] Packaged and checked the four worker sources, website and ordered staging SQL together. The isolated staging worker now requires a single selected summary. The candidate has not been deployed.
- [ ] Confirm the deployed URL, worker version, worker-specific credentials, deployed scanner binding and model activity. Website health cannot verify these. Keep unrelated producers stopped during acceptance.
- [ ] After separate staging authorization, verify the deployed grants, admission limits, file identity, scanner results, summary generation, recovery and provider cessation as specified below. No new release gate is introduced.

## What Changed

- The [pre-install inventory](../../../tests/database/document-preinstall-inventory.sql) works without the proposed capacity tables. It reports grouped document scan and summary states, upload holds if present, database writer grants, and a count of possible scheduled calls. No document content, command text, names, IDs or paths appear in the result. Absent controls and missing schedules stay unknown. Incomplete visibility stops the query.
- The shared scanner now rejects redirects, keeps its 60-second deadline through the response body, and strips provider errors from failed scans. Documents, rescans and channel attachments require an explicit clean result. An empty threat array requires all reported policy flags to be false. For the explicit null observed in staging, the proposed rule requires all 12 policy flags to be present and false. Missing lists, malformed entries and contradictory signals stay blocked. The [provider reference](https://api.cloudmersive.com/docs/virus.asp) describes the fields. It does not establish that null alone means clean.
- The [interruption tests](../../../tests/database/document-interruption-native.test.mjs) run the worker admission helper in a child process against disposable PostgreSQL. They stop that child after a claim commits but before its reply, during simulated provider work, or after a hold commits but before its reply. A new database connection tries both the original and updated attempt number. The checks require one reserved unit, no second claim, and a refusal to resume while the result is unresolved. They do not contact a provider or run the hosted Edge process.
- The [prior R1 and R2 inventory](planning-document-boundary-review.md) still applies. Neither the 32/4/2 policy nor the document schema changed.

## Operator Procedure for the Remaining Checks

### 1. Identify the Existing Staging Writers

Use isolated project `qgrertkqbwanerqqemph` only. Both stable public health pages returned fingerprint `c95a008f5ae678a66311b906fffd8983ca790f9fb6738c24daa60f4a906ae5c8` across 1,190 files, staging labels, sandbox payments and passing isolation. Cloudflare reported `7814afa7` and no managed gateway. Lovable reported a managed gateway. Neither website proves the separately deployed worker version.

- [x] Checked project-side worker deployment and database schedules. External checks remain listed above.
- [x] Ran the aggregate pre-install checks on the verified staging project in read-only transactions. Stop on incomplete access. A null schedule count means visibility or configuration is unconfirmed. Inspect active schedule targets privately, including jobs using indirect calls. Counts alone cannot identify every writer. A grant indicates capability, not a successful write through policies and triggers.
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
- [ ] Verify immutable object identity, version, size and downloaded bytes. Exercise clean, blocked and uncertain scan outcomes. The direct clean format is verified. Confirm the deployed upload and rescan paths use the reviewed scanner. Confirm that blocked or uncertain files cannot start a summary.
- [ ] Verify access removal and source replacement, one authorized summary, interrupted execution, no duplicate dispatch and provider cessation. Account for all retained or cleaned-up fixtures independently. Record failures or unknowns explicitly.

The earlier [provider probe outline](document-storage-provider-probe-plan.json) is planning material only. It cannot authorize an upload, delete, retry, new external call or capacity release. These remaining items are shared with the existing R3–R5 checks.

[Verification details](../evidence/document-interruption-2026-12-14.json) · [Disposable worker checks](https://github.com/iWAVYx/transitionpathfinder-ai/actions/runs/49369418252)

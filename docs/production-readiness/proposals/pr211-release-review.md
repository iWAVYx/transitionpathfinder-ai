# PR #211 Release Package Review

December 16, 2026 • Fixed gate R3 • Offline candidate only

[Candidate manifest](pr211-release-candidate.json) · [Routine reference](../evidence/pr211-routines-2026-12-15.json) · [Rehearsal](../evidence/pr211-rehearsal-2026-12-15.json) · [Disposable run](https://github.com/iWAVYx/transitionpathfinder-ai/actions/runs/49556890343)

## December 16 Freeze Inspection and Vite Patch

- [x] [Protected inspection](https://github.com/iWAVYx/transitionpathfinder-ai/actions/runs/49925262427) at 23:02 UTC confirmed all five baseline groups and six activity checks. No unfinished or locked jobs or queued outbound requests were visible. Both expected schedules were enabled. This is a pre-freeze observation.
- [x] [Maintenance branch audit](https://github.com/iWAVYx/transitionpathfinder-ai/actions/runs/49927662805) flagged [Vite 7.3.7](https://github.com/advisories/GHSA-p4f5-76q4-ffq7). Updated only Vite to 7.3.8. The frozen install passed. Bun checked 1,119 packages with zero high or critical findings and 21 below the threshold.
- [x] The revised website fingerprint is `bf23e0db46e0f11eda0eb4939f043b38c088b31dd6e932251ba8dc7e1d1639ef`. Compared all 83 transaction files and four worker files byte for byte against the previous package. Only website inputs and derived package hashes changed. Use the updated order digest below.
- [ ] Verify hosted maintenance, provider activity, independent frozen receipts and recovery coverage before entry 1. The private maintenance overlay is separate from the candidate.

## Staging Readiness Review on December 16

- [x] **4.1 and 4.6** Verified [118c0260](https://github.com/iWAVYx/transitionpathfinder-ai/commit/118c0260fd3ad8370eb830ff518385ea01a0dacc) with 86 successful checks and seven skips. The [full disposable replay](https://github.com/iWAVYx/transitionpathfinder-ai/actions/runs/49831784995) and [both recovery proofs](https://github.com/iWAVYx/transitionpathfinder-ai/actions/runs/49831764385) passed. Both manifests matched their expected hashes, all 83 entries, 293 ledger rows, 347 routines and both restore points. The staging rehearsal reproduced the delegated Storage result.
- [x] **4.3** Both stable sites still match the earlier 1,190-file rollback baseline, with sandbox payments and isolation passing. Neither serves the candidate. Reviewed the protected staging setting names and required reviewer policy. The Cloudflare workflow writes CRON_WEBHOOK_SECRET and CLOUDMERSIVE_API_KEY before application deployment. Include both in a future scoped authorization. Names do not establish valid values.
- [x] **4.5** Recorded owner, backup, assisted operations and review responsibilities privately outside Git. Rechecked Mac file permissions, recipient, authenticated archive and ciphertext hashes, archive header and zero transfer artifacts. No plaintext copy was saved.
- [x] **4.2 before the freeze** All five groups passed in [run 49843389605](https://github.com/iWAVYx/transitionpathfinder-ai/actions/runs/49843389605). The [read-only observation](../evidence/r3-staging-observation-2026-12-16.json) matched 20 permission flags, 210 ordered versions with five known gaps and six catalog summaries. All seven impact counts were zero. The documents, pipeline and object inventories were empty. No unfinished or locked document summaries appeared. No artifacts remained. Only pass/fail groups leave the runner. This cannot establish equality of historical statement bodies, prevent new writes or confirm external provider inactivity.
- [ ] **4.4 and 4.5** Before entry 1, obtain separate approval for the pause and hosted actions. Confirm writer, schedule, queue and external provider status. Capture independent frozen receipts. Verify changes since capture and refresh the recovery point if changes cannot be excluded. Any new object requires separate file recovery coverage. No automatic resume.

### Ordered Transaction Review

- [x] **4.4 offline preparation** The ordinary staging procedure and disposable replay now use one [transaction builder](../../../tests/database/pr211-materialize-transactions.mjs). Every transaction saves the exact original staging SQL in the migration ledger before committing. A duplicate ledger version must roll back the change. The original website, worker and 83 source entries are unchanged.
- [ ] **4.6** Compare the new PostgreSQL 17.6 recovery proof's transaction digest to the [staging plan](r34-staging-plan.json). Require the separate canonical proof as well. Keep the historical runs above as prior evidence.

To prepare an offline copy, run these commands from the reviewed checkout with Node 22. Substitute the private directories printed by the previous steps. These commands cannot connect to the database.

```sh
node tests/database/r2-staging-bundle.mjs
node tests/database/r3-ordered-review.mjs prepare BUNDLE_DIRECTORY
node tests/database/r3-ordered-review.mjs verify BUNDLE_DIRECTORY ORDER_DIRECTORY
```

The expected order digest is `717206981b502d0e33c07da52d741a85271f12818afb47db79eebc42cbd327f7`. Compare it before use. The index binds the bundle, staging plan, session and each source and transaction checksum. The numbered copies end in `.sql.review` to keep them outside automatic migration discovery. Do not concatenate files or apply both raw and wrapped copies.

After the freeze checks and separate authorization, use one ordinary postgres session context per reviewed entry. Check the before receipt at the index's before count, run the read-only extraction review before entry 35, and keep entry 36 intact. Only after a successful comparison may the corresponding transaction run. Check the after receipt at the index's after count before advancing. Stop on any error or lost response and reconcile independently. Never append a second ledger insert. The alternate multi-session rehearsal is separate.

## Dependency Refresh on December 16

The [earlier audit](https://github.com/iWAVYx/transitionpathfinder-ai/actions/runs/49826604535) flagged three cross-spawn advisories and one each for DOMPurify and ws. The [new local build record](../evidence/r6-dependency-builds-2026-12-16.json) covers cross-spawn 7.1.2, DOMPurify 3.5.1 and ws 8.23.2. The 24-hour package age rule and the existing TanStack patch are unchanged. A clean frozen install and an in-place frozen install preserved both dependency files. Bun checked 1,119 packages and found zero high or critical advisories and 21 lower-severity findings.

Both staging profiles built with fictional client settings. The Cloudflare packaging dry run passed. The earlier website fingerprint was `8adddb9064ac5df5b28e2dd32a61ee9843dfedd549116100ae9d1515a8e7ecd7`. Earlier rehearsal records keep their original website and package hashes. Historical comparisons reconstruct the prior three changed website inputs and verify every SQL and worker input. Use the current plan for the candidate and refresh target evidence before any installation. The local builds are for verification only.

## Coordinated Staging Review on December 16

[Staging plan](r34-staging-plan.json) · [Receipt query](../../../tests/database/r34-staging-receipt.sql) · [Verifier](../../../tests/database/r34-staging-plan.mjs) · [Local build evidence](../evidence/r34-local-builds-2026-12-16.json)

### Single-Account Review

**Hold before entry 1.** The [PostgreSQL 17.6 rehearsal](https://github.com/iWAVYx/transitionpathfinder-ai/actions/runs/49771563494) verified an alternative using one non-superuser postgres session type for all 83 changes. Use the ordinary account profile for staging review. It creates the operation tables and functions under the same restricted migration account that updates them. This avoids an administrative login and ownership transfers. The original three-session plan remains a comparison only. Neither path is authorized for installation.

- [x] Replayed the same staging SQL from a network-isolated restore of the 210-entry baseline. Compared all 293 ledger entries and the six reviewed catalog summaries. Forced errors at entries 1, 16, 36 and 83 left the pre-entry snapshots unchanged. The paused limits remained 32/4/2. The original profile completed both restore drills. That initial single-account comparison covered installation. The later managed Storage run below also restored the resulting database.
- [x] Bound [the observed differences](../evidence/r34-single-role-2026-12-16.json) to the staged manifest. Entry 16 creates three private tables and four security-definer routines owned by postgres under this alternative. All 347 routine definitions and measured execution flags matched after accounting for those four owner differences. The begin function remains private. The single-account comparison checks all seven owner differences and requires the private begin function to remain inaccessible to the service role.
- [x] The [first staging inspection](https://github.com/iWAVYx/transitionpathfinder-ai/actions/runs/49771915758) returned the expected non-superuser login, server version, prefix digest, public creation, ledger access, Storage trigger permission and row security. The check failed because the session does not hold the Storage owner role. The disposable bootstrap assigns Storage ownership to postgres. It cannot prove hosted policy authority.
- [x] The [protected staging check](https://github.com/iWAVYx/transitionpathfinder-ai/actions/runs/49772488441) confirmed [20 expected flags](../evidence/r34-storage-permissions-2026-12-16.json), including delegated policy authority for postgres on storage.objects, separate table ownership, trigger permission and row security. No grants or ownership changes are required by this comparison. It made no DDL attempt on staging.
- [x] [Managed Storage rehearsal](https://github.com/iWAVYx/transitionpathfinder-ai/actions/runs/49817032456) verified all 83 entries with a separate Storage owner. The [earlier attempt](https://github.com/iWAVYx/transitionpathfinder-ai/actions/runs/49782277827) stopped because the pinned image did not expose the hosted version indicator. The other 19 flags matched. The disconnected clone proved the non-owner could create a restrictive policy and roll it back. The hosted check still requires all 20 flags.
- [x] Compared the six Storage policies at entries 4, 10, 11, 56 and 59 and the enabled deletion trigger at 59 to the original reference. The [post-install restore](../evidence/r34-managed-restore-2026-12-16.json) matched the disposable dump, role metadata, 293 ledger rows and fictional file reference. It provides no evidence of hosted object recovery or external provider activity.
- [ ] Recheck target identity, roles, six catalog summaries, writer activity and recovery coverage under the actual freeze. Keep admissions paused. Require separate authorization for any hosted writes or rollout.

### Frozen and Installed Comparisons

Run from the repository root. Keep private files outside Git. Collect a reviewed frozen receipt and a new observation using the [receipt query](../../../tests/database/r34-staging-receipt.sql), six unaligned, pipe-separated lines from the [catalog query](../../../tests/database/r3-staging-catalog.sql), and the JSON output from the [permissions query](../../../tests/database/r34-role-inspection.sql). Use fresh results from the independently confirmed target. The offline verifier compares contents only and cannot authenticate their source, timing or origin.

1. Before entry 1 run `node tests/database/r34-staging-plan.mjs freeze frozen.json current.json catalog.txt flags.json`. A mismatch in any flag, catalog summary, ledger, server or session requires review.
2. During an authorized installation use the ordinary before and after comparisons below for each entry. Stop on uncertain completion. Do not reissue a transaction.
3. After entry 83 run `node tests/database/r34-staging-plan.mjs installed frozen.json final.json final-catalog.txt`. Use the original frozen receipt. Check the separate Storage policies and trigger, routine owners, grants and drain inventories independently. These comparisons never authorize release or resume.

### Completed locally

- [x] **4.1 and 4.2** Bound the 83 staging entries to their effective manifest, five configuration files, four worker sources, inspection queries and 11 session ranges. A disposable ledger test checked all 166 before/after comparisons. It rolled back fictional ledger inserts at 1, 36 and 83, rejected changed historical data, wrong session types, missing grants, extra or missing rows, and differences in statement bytes, array shape and names. The full SQL rehearsal remains the earlier PostgreSQL evidence. PGlite supplied the ledger test only. That test verifies the actual server version returned by the query and substitutes 170006 only in its synthetic comparator inputs.
- [x] **4.3** Built both website profiles at cdbb33d4 from clean copies of the runtime source with existing local dependencies and fictional public settings. Both contained the reviewed website fingerprint, server entry, service worker and Workbox runtime. Wrangler 4.118.0 completed a local dry run with 590 assets. The local tree digest hashes sorted relative file paths in the form `SHA256  path` with LF endings. Never ship either local build. Hosted builds require their own evidence.
- [x] **4.3 and 4.6** Captured a [review lock](../../../tests/database/r34-worker-review.lock) for 17 remote modules and six redirects using Deno 2.9.9. All 73 intercepted cases passed with the frozen lock and cached dependencies. The lock is external to the application and does not modify hosted resolution. A hosted worker bundle and its dependency identity remain unverified.
- [x] **4.4 and 4.5** Verified the stage order, session changes and receipt rejection. Prior backup and switchback checks still apply only under their documented conditions.

### Before the first write

1. Run `node tests/database/r34-staging-plan.mjs` to verify the checked-in plan. Reconcile any drift, including dependency fixes, before freezing a release. A new build or changed package must be reviewed again.
2. Independently confirm isolated project qgrertkqbwanerqqemph and the trusted connection. The receipt cannot establish project identity. Complete the impact, history and catalog review below, pause writers under explicit authorization, reconcile external work, and refresh the checkpoint if anything has changed. Record the named operators. Preserve the five missing history entries as observed.
3. For the original multi-session procedure only, under the freeze collect the single JSON value from the read-only receipt query in each approved session. Keep receipts private. Run `node tests/database/r34-staging-plan.mjs sessions postgres.json admin.json delegated.json` against the three observations of the same original ledger. This checks session and effective roles, ledger visibility and table INSERT privileges only. Confirm DDL authority independently. Never simulate roles on staging to obtain a passing receipt.
4. For the separately reviewed single-account alternative, collect a frozen ordinary postgres receipt and use the explicit `--ordinary` option before `before` or `after` throughout. This rejects superuser and administrative contexts. Use the single-role owner expectations in the staging plan. Never mix profiles. After separate approval, use the reviewed transaction and ledger procedure below. With N already committed, compare the next session using `node tests/database/r34-staging-plan.mjs before N postgres.json current.json`. After commit use `after` with N increased by one and a new receipt from that same execution context. Preserve the initial postgres.json unchanged. The verifier cannot execute SQL, choose a restart point or authorize a retry. Stop on a missing or uncertain receipt. Run the extraction inspection before entry 35, keep entry 36 atomic and finish at 293 rows.
5. Keep admissions paused at 32/4/2. Complete the post-install comparisons below before staging the inactive worker and coordinating both sites. The Cloudflare workflow includes secret writes. Review their exact scope before authorizing that workflow. Compare the isolated Lovable project with the source baseline before synchronization and preserve any independent edits. Confirm both stable sites with `node tests/database/r2-website-preflight.mjs`. Hold on a mismatch. Validate the worker URL, dependency identity, service settings and disabled schedules separately. R2 hosted acceptance and permission to resume remain separate.
6. On failure use the recovery procedure below. The previous website was c95a008f with no worker. Do not restore that application against a partially changed schema without verifying compatibility.

## Staging Source Package on December 16

Run `node tests/database/r2-staging-bundle.mjs` from the repository root. It writes a private temporary review directory and verifies its website fingerprint, worker files and staging SQL against the current source. The bundle manifest SHA-256 is `f10607de4860ab116ed60519bfbe4304eb2f671d76e97131954d2d4aa50bc6f6`. Configuration digests identify review inputs. The default Supabase project configuration is intentionally excluded from the worker directory. Only the isolated staging project is in scope.

This is a source package. Final build identities, external runtime dependencies, target settings, grants and hosted checks remain open. The dependency patch updates the website and package digests. Worker files match the preceding R2 review. The prior SQL rehearsal remains applicable to the unchanged SQL entries. See [R2 scanner and worker checks](document-interruption-review.md#december-16-scanner-and-worker-checks).

## Staging Verification on December 15

[Read-only observations](../evidence/r3-staging-verification-2026-12-15.json) · [Staging checksums](r3-staging-profile.json) · [Two-version recovery run](https://github.com/iWAVYx/transitionpathfinder-ai/actions/runs/49654280194)

The hosted staging database runs PostgreSQL 17.6. Its 210 ordered migration IDs match. Five entries lack statement text. Checks confirmed the related private bucket, policy scopes, role constraint, dashboard column and selected catalog and licensing protections. The latest five statement checksums match as a group. The combined 205 recorded histories differ from the local files. Preserve the ledger and require review of the installed-state evidence before proceeding. These checks cannot reconstruct missing statements.

All 112 compared routine signatures and execution settings match. Of those, 91 bodies match directly and 21 match after converting Windows line endings to LF. The original profile would reject three inputs used in 15 checks. The staging profile substitutes only their pinned raw checksums. It does not alter installed routines or remove the comparison. In disposable PostgreSQL 17.6, reproducing those 21 line endings matched all six measured summaries, including 2,118 columns, 633 constraints, 112 routines, 2,653 grants, 518 policies and 137 triggers. Both that variant and the canonical PostgreSQL 15.8 rehearsal passed all 83 entries, three forced failures, both cluster restores and paired fictional file checks.

For staging review run `node tests/database/pr211-materialize.mjs --staging-review`. Use the R3 profile test to reconstruct the original 17.6 review digest with the prior website and worker identities, then repeat the [catalog checks](../../../tests/database/r3-staging-catalog.sql) on the confirmed staging target. Stop on drift. The generic candidate, automatic migration folder and hosted installations are unchanged. Never assume this staging-specific profile applies to production.

Both stable staging endpoints still serve the same 1,190-file build with sandbox payments and passing isolation. Lovable reports managed AI and Cloudflare reports no configured AI gateway. The worker is absent. The visible setting names include LOVABLE_API_KEY and SUPABASE_SERVICE_ROLE_KEY. The worker URL binding, credentials, external scanner and runtime behavior remain untested. No secret values were collected. The database inventory found no documents, pipeline rows, storage objects, held jobs or queued HTTP requests. Both active schedules were unrelated to document work. Refresh these observations after pausing writers.

**Recovery coverage.** The staging plan has no scheduled backups or point-in-time recovery. The earlier Lovable drill covers a different build. Keep the matching object inventory and previous components available before a hosted change.

## Independent Staging Checkpoint

The [fictional rehearsal](https://github.com/iWAVYx/transitionpathfinder-ai/actions/runs/49657756132) passed after correcting the empty public schema collision in the isolated database. The hosted job uses the protected staging password only in the capture step and checks the project-specific username, TLS trust chain, ordered ledger, six catalog summaries and empty storage before transfer.

The recovery scope covers the public, authentication, storage and migration schemas. A repeatable-read snapshot binds the inventory and logical dump. The runner tests an encrypted round trip with a temporary key and restores the recovered bytes in a network-isolated PostgreSQL 17.6 clone. It compares table counts and schema summaries. The only transfer file uses the Mac recipient. The private key stays outside the repository. Object bytes, platform-managed roles, provider settings, extension services and deployment credentials require separate recovery handling. Any stored object stops this procedure.

Acceptance requires an authenticated local decryption matching the restored archive checksum, removal of the one temporary artifact, and an independent check that the run has no remaining artifacts. Keep the recovery identity separate from the backup and retain access to both. Refresh the checkpoint if the staging state changes before release.

The [first protected run](https://github.com/iWAVYx/transitionpathfinder-ai/actions/runs/49658139333) stopped at a missing grant target in the isolated restore. Transfer was skipped and GitHub listed zero artifacts. The [corrected run](https://github.com/iWAVYx/transitionpathfinder-ai/actions/runs/49659386116) creates a non-login stand-in for that role in the disposable clone. The fictional rehearsal exercises the grant. No staging role changes are required.

The second protected attempt restored all four schemas and matched row counts, but the constraint and policy summaries differed. No file was uploaded. The [full fictional comparison](https://github.com/iWAVYx/transitionpathfinder-ai/actions/runs/49714719526) replayed the first 210 migrations and identified three differences in how PostgreSQL prints nested AND expressions. They affect the first-name length check on contact submissions, the organization-name length check on partner applications and the task-key length constraint on student workflow drafts.

The [revised checkpoint](https://github.com/iWAVYx/transitionpathfinder-ai/actions/runs/49715011119) checks raw output first. Only the isolated copy can use the three exact grouping substitutions. The entire comparison must then match the original, including the remaining predicates and all six catalog summaries. Neither the archive nor the source definitions are modified. The full fictional restore passed on PostgreSQL 17.6. GitHub recorded the required human review before the protected capture.

### December 16 Recovery Result

- [x] [Protected run 49715011119](https://github.com/iWAVYx/transitionpathfinder-ai/actions/runs/49715011119) at `b8b0d8c9` passed at 05:29 UTC. PostgreSQL 17.6 restored the four staging schemas in a network-isolated database. All table counts, 210 ledger IDs and six public catalog summaries matched after the documented grouping comparison. Storage contained zero objects. The checks compare counts and selected schema properties, not individual row contents.
- [x] The Mac verified the ciphertext SHA-256, authenticated decryption, PostgreSQL archive signature and decrypted SHA-256 against the exact archive restored by the runner. The encrypted archive and local verification receipt are outside Git. The Mac did not persist a plaintext dump.
- [x] The temporary encrypted artifact was deleted immediately after local verification. Two subsequent GitHub inventory reads returned zero artifacts for this run. No production resources were accessed.

### Recovery Responsibilities for Review

| Decision or action | Responsible role | Stop condition |
| --- | --- | --- |
| Authorize a target change and select the recovery point | Release owner | No explicit approval or missing inventory of writes since capture |
| Pause admissions, stop workers and verify provider status | Application operator | Any unaccounted work or uncertain provider outcome |
| Verify the private key and backup receipt, then test recovery in isolation | Backup custodian | Missing key, changed checksum, missing object versions or failed restore |
| Perform approved database repair or coordinated restore | Authorized database and storage operators | Unknown commit state, unresolved later writes or unverified grants |
| Restore the compatible website and worker state | Application operator | Incompatible schema or unverified source. The recorded staging baseline had no worker |
| Independently check access, queues, ledger and application compatibility before reopening | Release reviewer and release owner | Any failed check or missing authorization to resume |

These proposed responsibilities confer no permissions. Record named operators and approvals for the actual target before execution. A staging checkpoint cannot establish production recovery readiness. Repeat the inventory at the freeze and refresh the backup if state has changed.

## Versioned Package and Recovery

[Versioned manifest](pr211-versioned-package.json) · [Recovery proof](../evidence/pr211-offline-recovery-2026-12-15.json) · [Isolated run](https://github.com/iWAVYx/transitionpathfinder-ai/actions/runs/49564969781)

The package starts at the 210-file canonical reconstruction. The 15 existing tail files keep their original versions. The next 68 files use candidate versions 20261215160000 through 20261215170700. Each manifest row identifies the source paths, execution context and SHA-256. The four Apply inputs form a single migration at entry 36. No files were added to the automatic migration directory.

Run `node tests/database/pr211-versioned-package.mjs` for verification or `node tests/database/pr211-materialize.mjs` to write all 83 SQL files and the manifest into a new private temporary directory. The latter prints the directory after checking every file. Never pass these files to a generic migration command. The manifest distinguishes the ordinary role, the administrator and an administrative session acting as the ordinary migration role. The rehearsal wraps each ledger insert inside the corresponding transaction. The files alone do not perform that insert.

Run `node --test tests/database/pr211-materialize.test.mjs tests/database/pr211-source-switchback.mjs` with the previous staging commit available in Git. The offline source recovery check reconstructs the 1,190-file staging website from 7814afa7 and rejects the 1,283-file candidate as a replacement for that baseline. It verifies the candidate worker files and preserves the previous staging state with that worker absent.

The [rehearsal](../../../tests/database/run-pr211-offline-recovery.mjs) uses a disposable PostgreSQL service with fictional data. It checks the staging-prefix and upload preflights, forces failures at entries 1, 36 and 83, checks that no partial changes survive, and verifies the final ledger and all routine signatures and grants against the pinned reference. Admissions stay paused at 32/4/2.

The cold backups contain the disposable database cluster before and after installation. Each is restored into a separate network-isolated container. Comparison covers logical dumps of public, auth, storage, the migration ledger and the fictional fixture schema, plus role attributes, memberships and a reference to a fictional external file. In each restore the opposite file version is rejected and the correct file matches the recovered digest. This checks recovery of database state. It does not test hosted storage bytes, external job state, a managed provider's recovery service, hosted website switchback or worker restart.

## Checklist

| Existing item | Completed | Still required |
| --- | --- | --- |
| 4.1 Chain | Pinned all 225 canonical files and the replay order of 41 original and 30 separate draft inputs. Matched each of the 30 digests to its own stage proof. Replayed all 83 versioned changes from the reconstructed baseline. | Confirm target ledger under 4.2 before use. |
| 4.2 Preflight | Matched the recorded staging prefix of 210 version IDs. Checked the installed effects of missing history and matched all six measured staging summaries. | Review remaining historical limitations and refresh preflight under the freeze. |
| 4.3 Identities | Captured the 1,283-file website fingerprint, four worker sources, five build/configuration inputs and 347 installed routine signatures with definitions hashed and role execution flags. | Freeze final built artifacts, runtime settings and target-specific grants after any remaining code or dependency changes. |
| 4.4 Cutover | Prepared 83 ordered transaction copies with ledger writes, receipt boundaries and the preflight at entry 35. | Rehearse with final ledger and release artifacts, including external writer and provider controls from R2. |
| 4.5 Recovery | Restored both disposable snapshots, verified three transaction rollbacks and completed the independent staging checkpoint. | Staging restore, verified Mac copy and transfer cleanup complete. Responsibilities recorded privately. Confirm checkpoint freshness at the freeze. |
| 4.6 Verification | Combined disposable replay passed. Final suites passed 278 composed checks and 14 writer checks. All 36 offline package, impact and file checks passed. All 293 reconstructed ledger entries matched. | Obtain review of target-specific evidence and any replacement artifacts before hosted use. |

## Verify Locally

From the repository root with Node 22, run `node tests/database/pr211-release-package.mjs`. It verifies the checked-in candidate and prints the review order. A mismatch stops verification. The optional `--print` emits a proposed replacement for manual comparison only. Neither command connects to a target or writes SQL.

Run `node --test tests/database/pr211-release-package.test.mjs tests/database/pr211-impact-pglite.mjs` with the disposable PGlite 0.5.8 module available through PATHWAY_HISTORY_PGLITE_MODULE. The SQL test uses fictional tables in memory. It rejects filtered visibility, partial installation and an unfamiliar ledger. Keep the staging-prefix query scoped to the recorded staging target.

The current website fingerprint starts with bf23e0db. The December 15 rehearsal used 321fbcd4. The reference catalogue covers public and storage functions and procedures from the disposable replay. Managed objects and role ownership require target-specific comparison. The first restore rehearsal failed on a client-only setting unsupported by PostgreSQL 15. The passing run used matching dump and restore tools inside the PostgreSQL service. No dump from that disposable rehearsal is retained.

## Ordered Release Procedure for Review

1. **Identify and stop on drift.** Verify the local package first. After separate authorization confirm the independent target identity and compare its ledger with source and recorded statements. The December 15 [snapshot](../evidence/document-staging-inventory-2026-12-15.json) covers staging project qgrertkqbwanerqqemph only. Its 15 later canonical files are already inside the 225. Missing statements require independent schema and origin evidence. Never synthesize ledger history or assume the same production prefix.
2. **Check impacts before installation.** For that staging prefix only, run the manifest's preinstall inventory, upload-chain preflight and [impact query](../../../tests/database/pr211-impact-preflight.sql) with full read visibility. Compare ledger metadata. Resolve duplicate paths, missing or unlinked objects, student and uploader mismatches, consent gaps, missing prompt versions, quarantine and retention holds with the responsible reviewer. Counts may overlap. Preserve disputed rows and bytes. Zero counts alone do not establish consent, retention approval or provider inactivity.
3. **Pause and drain.** Follow the [interruption procedure](document-interruption-review.md). Stop new admissions, old website writers, scheduled producers and workers. Confirm external invocations are quiescent and reconcile outstanding receipts and provider outcomes. Keep uncertain work counted at 32 sitewide, 4 per account and 2 per student. Stop if anything remains unresolved. Repeat inventory after the freeze.
4. **Establish recovery.** Record the prior compatible website, worker, configuration, schema and ledger. Verify a recoverable database point and matching object versions. Restore to an isolated copy and compare grants, routines, policies, queue state and storage references before proceeding. The disposable cluster drill includes database grants and storage metadata. External file versions need separate evidence.
5. **Install only after target review and authorization.** Apply the reviewed missing canonical suffix once, then the approved versioned equivalents of the review units. Use the atomic extraction preflight at its reviewed point after unit 19, before unit 20. Preserve the four Apply inputs as one transaction at unit 21. Compare the ledger after each committed boundary. Stop on any mismatch or uncertain commit. Never run the replay bootstrap, synthetic ledger, fixture grants or test runners on a hosted database.
6. **Verify while paused.** Compare routine definitions, owners and execution privileges, writer restrictions, reference catalogue and both drain inventories. Confirm pause and capacity settings. Stage the matching worker disabled, then the website. Verify target isolation, runtime fingerprints, schedules and rollback compatibility before controlled enablement. Leave restricted capabilities closed until their R2 checks pass.
7. **Recover on failure.** Keep admissions closed, stop consumers, retain evidence and establish the last confirmed commit. Roll back only an open transaction. After commit, require an approved forward repair or coordinated database and storage restore with matching prior application versions. Reconcile post-backup writes and uncertain jobs before resuming. Never retry uncertain provider calls or delete ledger rows to simulate rollback.

R3 stays open. No hosted installation, cleanup, deployment or production authority is conveyed by this review.

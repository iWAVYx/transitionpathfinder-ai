# PR #211 Release Package Review

December 15, 2026 • Fixed gate R3 • Offline candidate only

[Candidate manifest](pr211-release-candidate.json) · [Routine reference](../evidence/pr211-routines-2026-12-15.json) · [Rehearsal](../evidence/pr211-rehearsal-2026-12-15.json) · [Disposable run](https://github.com/iWAVYx/transitionpathfinder-ai/actions/runs/49556890343)

## Checklist

| Existing item | Completed | Still required |
| --- | --- | --- |
| 4.1 Chain | Pinned all 225 canonical files and the replay order of 41 original and 30 separate draft inputs. Matched each of the 30 digests to its own stage proof. | Review promotion into versioned migrations and their exact ledger entries. Replay the promoted files from the approved baseline. |
| 4.2 Preflight | Matched the recorded staging prefix of 210 version IDs. Prepared and tested the impact query. | Confirm statement equivalence, investigate five missing statement histories and review fresh counts per authorized target. |
| 4.3 Identities | Captured the 1,283-file website fingerprint, four worker sources, five build/configuration inputs and 347 installed routine signatures with definitions hashed and role execution flags. | Freeze final built artifacts, runtime settings and target-specific grants after any remaining code or dependency changes. |
| 4.4 Cutover | Documented the ordered actions and stopping conditions below. | Rehearse with final ledger and release artifacts, including external writer and provider controls from R2. |
| 4.5 Recovery | Restored pause and capacity tables into a fresh database, rolled back changes to both and compared both copies. | Rehearse full database, grants, storage and component recovery together. |
| 4.6 Verification | Combined disposable replay passed. Final suites passed 278 composed checks and 14 writer checks. All 20 offline package and impact checks passed. | Repeat against the exact promoted package. Obtain review before any hosted action. |

## Verify Locally

From the repository root with Node 22, run `node tests/database/pr211-release-package.mjs`. It verifies the checked-in candidate and prints the review order. A mismatch stops verification. The optional `--print` emits a proposed replacement for manual comparison only. Neither command connects to a target or writes SQL.

Run `node --test tests/database/pr211-release-package.test.mjs tests/database/pr211-impact-pglite.mjs` with the disposable PGlite 0.5.8 module available through PATHWAY_HISTORY_PGLITE_MODULE. The SQL test uses fictional tables in memory. It rejects filtered visibility, partial installation and an unfamiliar ledger. Keep the staging-prefix query scoped to the recorded staging target.

The website fingerprint starts with 321fbcd4. The reference catalogue covers public and storage functions and procedures from the disposable replay. Managed objects and role ownership require target-specific comparison. The first restore rehearsal failed on a client-only setting unsupported by PostgreSQL 15. The passing run used matching dump and restore tools inside the PostgreSQL service. No dump is retained.

## Ordered Release Procedure for Review

1. **Identify and stop on drift.** Verify the local package first. After separate authorization confirm the independent target identity and compare its ledger with source and recorded statements. The December 15 [snapshot](../evidence/document-staging-inventory-2026-12-15.json) covers staging project qgrertkqbwanerqqemph only. Its 15 later canonical files are already inside the 225. Missing statements require independent schema and origin evidence. Never synthesize ledger history or assume the same production prefix.
2. **Check impacts before installation.** For that staging prefix only, run the manifest's preinstall inventory, upload-chain preflight and [impact query](../../../tests/database/pr211-impact-preflight.sql) with full read visibility. Compare ledger metadata. Resolve duplicate paths, missing or unlinked objects, student and uploader mismatches, consent gaps, missing prompt versions, quarantine and retention holds with the responsible reviewer. Counts may overlap. Preserve disputed rows and bytes. Zero counts alone do not establish consent, retention approval or provider inactivity.
3. **Pause and drain.** Follow the [interruption procedure](document-interruption-review.md). Stop new admissions, old website writers, scheduled producers and workers. Confirm external invocations are quiescent and reconcile outstanding receipts and provider outcomes. Keep uncertain work counted at 32 sitewide, 4 per account and 2 per student. Stop if anything remains unresolved. Repeat inventory after the freeze.
4. **Establish recovery.** Record the prior compatible website, worker, configuration, schema and ledger. Verify a recoverable database point and matching object versions. Restore to an isolated copy and compare grants, routines, policies, queue state and storage references before proceeding. The two-table drill excludes post-data objects, ACLs and storage.
5. **Install only after promotion and authorization.** Apply the reviewed missing canonical suffix once, then the approved versioned equivalents of the review units. Use the atomic extraction preflight at its reviewed point after unit 19, before unit 20. Preserve the four Apply inputs as one transaction at unit 21. Compare the ledger after each committed boundary. Stop on any mismatch or uncertain commit. Never run the replay bootstrap, synthetic ledger, fixture grants or test runners on a hosted database.
6. **Verify while paused.** Compare routine definitions, owners and execution privileges, writer restrictions, reference catalogue and both drain inventories. Confirm pause and capacity settings. Stage the matching worker disabled, then the website. Verify target isolation, runtime fingerprints, schedules and rollback compatibility before controlled enablement. Leave restricted capabilities closed until their R2 checks pass.
7. **Recover on failure.** Keep admissions closed, stop consumers, retain evidence and establish the last confirmed commit. Roll back only an open transaction. After commit, require an approved forward repair or coordinated database and storage restore with matching prior application versions. Reconcile post-backup writes and uncertain jobs before resuming. Never retry uncertain provider calls or delete ledger rows to simulate rollback.

R3 stays open. No hosted installation, cleanup, deployment or production authority is conveyed by this review.

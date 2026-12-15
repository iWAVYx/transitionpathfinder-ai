# PR #211 Release Package Review

December 15, 2026 • Fixed gate R3 • Offline candidate only

[Candidate manifest](pr211-release-candidate.json) · [Routine reference](../evidence/pr211-routines-2026-12-15.json) · [Rehearsal](../evidence/pr211-rehearsal-2026-12-15.json) · [Disposable run](https://github.com/iWAVYx/transitionpathfinder-ai/actions/runs/49556890343)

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
| 4.2 Preflight | Matched the recorded staging prefix of 210 version IDs. Prepared and tested the impact query. | Confirm statement equivalence, investigate five missing statement histories and review fresh counts per authorized target. |
| 4.3 Identities | Captured the 1,283-file website fingerprint, four worker sources, five build/configuration inputs and 347 installed routine signatures with definitions hashed and role execution flags. | Freeze final built artifacts, runtime settings and target-specific grants after any remaining code or dependency changes. |
| 4.4 Cutover | Documented the ordered actions and stopping conditions below. | Rehearse with final ledger and release artifacts, including external writer and provider controls from R2. |
| 4.5 Recovery | Restored both full disposable database snapshots and verified three transaction rollbacks. | Coordinate hosted object and component recovery with the database checkpoint. |
| 4.6 Verification | Combined disposable replay passed. Final suites passed 278 composed checks and 14 writer checks. All 31 offline package, impact and file checks passed. All 293 reconstructed ledger entries matched. | Obtain review of target-specific evidence and any replacement artifacts before hosted use. |

## Verify Locally

From the repository root with Node 22, run `node tests/database/pr211-release-package.mjs`. It verifies the checked-in candidate and prints the review order. A mismatch stops verification. The optional `--print` emits a proposed replacement for manual comparison only. Neither command connects to a target or writes SQL.

Run `node --test tests/database/pr211-release-package.test.mjs tests/database/pr211-impact-pglite.mjs` with the disposable PGlite 0.5.8 module available through PATHWAY_HISTORY_PGLITE_MODULE. The SQL test uses fictional tables in memory. It rejects filtered visibility, partial installation and an unfamiliar ledger. Keep the staging-prefix query scoped to the recorded staging target.

The website fingerprint starts with 321fbcd4. The reference catalogue covers public and storage functions and procedures from the disposable replay. Managed objects and role ownership require target-specific comparison. The first restore rehearsal failed on a client-only setting unsupported by PostgreSQL 15. The passing run used matching dump and restore tools inside the PostgreSQL service. No dump is retained.

## Ordered Release Procedure for Review

1. **Identify and stop on drift.** Verify the local package first. After separate authorization confirm the independent target identity and compare its ledger with source and recorded statements. The December 15 [snapshot](../evidence/document-staging-inventory-2026-12-15.json) covers staging project qgrertkqbwanerqqemph only. Its 15 later canonical files are already inside the 225. Missing statements require independent schema and origin evidence. Never synthesize ledger history or assume the same production prefix.
2. **Check impacts before installation.** For that staging prefix only, run the manifest's preinstall inventory, upload-chain preflight and [impact query](../../../tests/database/pr211-impact-preflight.sql) with full read visibility. Compare ledger metadata. Resolve duplicate paths, missing or unlinked objects, student and uploader mismatches, consent gaps, missing prompt versions, quarantine and retention holds with the responsible reviewer. Counts may overlap. Preserve disputed rows and bytes. Zero counts alone do not establish consent, retention approval or provider inactivity.
3. **Pause and drain.** Follow the [interruption procedure](document-interruption-review.md). Stop new admissions, old website writers, scheduled producers and workers. Confirm external invocations are quiescent and reconcile outstanding receipts and provider outcomes. Keep uncertain work counted at 32 sitewide, 4 per account and 2 per student. Stop if anything remains unresolved. Repeat inventory after the freeze.
4. **Establish recovery.** Record the prior compatible website, worker, configuration, schema and ledger. Verify a recoverable database point and matching object versions. Restore to an isolated copy and compare grants, routines, policies, queue state and storage references before proceeding. The disposable cluster drill includes database grants and storage metadata. External file versions need separate evidence.
5. **Install only after target review and authorization.** Apply the reviewed missing canonical suffix once, then the approved versioned equivalents of the review units. Use the atomic extraction preflight at its reviewed point after unit 19, before unit 20. Preserve the four Apply inputs as one transaction at unit 21. Compare the ledger after each committed boundary. Stop on any mismatch or uncertain commit. Never run the replay bootstrap, synthetic ledger, fixture grants or test runners on a hosted database.
6. **Verify while paused.** Compare routine definitions, owners and execution privileges, writer restrictions, reference catalogue and both drain inventories. Confirm pause and capacity settings. Stage the matching worker disabled, then the website. Verify target isolation, runtime fingerprints, schedules and rollback compatibility before controlled enablement. Leave restricted capabilities closed until their R2 checks pass.
7. **Recover on failure.** Keep admissions closed, stop consumers, retain evidence and establish the last confirmed commit. Roll back only an open transaction. After commit, require an approved forward repair or coordinated database and storage restore with matching prior application versions. Reconcile post-backup writes and uncertain jobs before resuming. Never retry uncertain provider calls or delete ledger rows to simulate rollback.

R3 stays open. No hosted installation, cleanup, deployment or production authority is conveyed by this review.

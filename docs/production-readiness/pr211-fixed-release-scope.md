# PR #211 — Fixed Production Release Scope

**December 16 — R3 staging readiness.** [Review checklist](proposals/pr211-release-review.md#staging-readiness-review-on-december-16) records the successful candidate replay, both recovery proofs, rollback site identities, backup integrity and assigned responsibilities. All five [protected observation groups](https://github.com/iWAVYx/transitionpathfinder-ai/actions/runs/49843389605) passed. The [ordered transaction package](proposals/pr211-release-review.md#ordered-transaction-review) includes ledger writes for all 83 steps. The actual freeze and hosted rollout remain open. No additional release scope.

**December 16 — R6 dependency fixes and R3 package refresh.** [Five high and critical findings cleared locally](proposals/pr211-release-review.md#dependency-refresh-on-december-16). Both staging profiles rebuilt and the staging package was regenerated without changing the worker or SQL. Confirm CI, target checks and recovery freshness before R4. No release authority is implied.

**December 16 — R3 database permissions.** [Single-account comparison](proposals/pr211-release-review.md#single-account-review) passed all 83 changes on the restored disposable database. The protected read-only check confirmed delegated Storage permissions. The disposable replay verified six policies, one trigger and the single-account post-install restore. Use the ordinary profile for staging review. Fresh freeze evidence, final package review and R4 authorization remain open.

**December 16 — R3/R4 staging preparation.** [Coordinated release checks](proposals/pr211-release-review.md#coordinated-staging-review-on-december-16) passed locally for both builds, worker dependencies and all 83 ledger steps. Recheck the ordinary role at the freeze. The earlier staging release remains installed. R3 and R4 stay open.

**December 16 — R2 scanner and worker review.** [Completed checks and remaining actions](proposals/document-interruption-review.md#december-16-scanner-and-worker-checks) cover the verified staging source package, single-job selection and intercepted provider outcomes. The corrected direct scanner check passed on one fictional request with all 12 flags clear. All 73 intercepted worker cases and 13 website preflight tests passed. Both isolated sites still serve the earlier release. R2 remains open for deployed scanner and worker configuration, external activity reconciliation and hosted storage and recovery acceptance.

**December 16 — R3 4.5 staging backup verified.** The [isolated restore, Mac verification and GitHub cleanup](proposals/pr211-release-review.md#december-16-recovery-result) passed. Confirm the recovery team and refresh the checkpoint if staging changes before release. R2 provider checks and the final R3 package review remain open.

**December 15 — R3 staging comparison completed.** [Checklist and ordered procedure](proposals/pr211-release-review.md) cover the staging-specific checksums and both offline recovery runs. Two protected attempts stopped before transfer. Both have zero artifacts. The December 16 run completed verification and cleanup.

**December 15 — R3 versioned package and offline recovery passed.** [Checklist and ordered procedure](proposals/pr211-release-review.md) cover all 83 entries, 293 ledger records, 347 routines, two full disposable database restores, paired file checks and the previous website source. Fresh target evidence and hosted recovery readiness remain open.

**December 15 — R3 offline candidate prepared.** [Checklist and ordered procedure](proposals/pr211-release-review.md) record the combined installation, 347 routines and two-table recovery proof. Migration promotion, target evidence and full recovery remain open.

**December 15 — R2 staging inventory complete.** [Results and remaining checks](proposals/document-interruption-review.md) show no recorded document backlog, two unrelated database schedules and no deployed summary worker. All 210 installed migration IDs matched the repository prefix. The administrative privilege restriction passed isolated tests only. R2 stays open for external reconciliation and coordinated staging acceptance.

**December 14 — R2 interruption and scanner checks passed in isolation.** [Results and operator steps](proposals/document-interruption-review.md) cover the older database inventory and three stopped worker processes. Unknown work kept its slot and blocked duplicate claims and resume. The shared scanner now rejects malformed clean responses and keeps its timeout through response parsing. All 7,484 unit tests and 82 focused checks passed. R2 stays open for deployed writer and outstanding work reconciliation, actual Storage, scanner and worker acceptance. R1 remains complete in source and disposable tests.

**December 14 — R1 source and disposable review complete. R2 remains open.** [Completed checks and remaining actions](proposals/planning-document-boundary-review.md) include the final goal and action permissions, 278 database checks, 7,474 unit tests, 72 offline checks and 41 reviewed Storage and scheduling files. The Documents page now matches the server when rescans are paused. Hosted writer inventory, external work reconciliation and isolated provider acceptance remain open. Earlier updates below are historical.

**December 14 — All four calendar and preparation controls passed source and isolated verification.** [Checklist and evidence](proposals/calendar-controls-review.md) cover creation, editing, deletion and preparation completion, with 7,470 local tests and 45 database cases. The remaining R1 decision concerns direct goal/action privileges and trusted document writers, coordinated with R2. R3–R7 remain open. Earlier dated progress notes below are historical.


**December 8 — Recommendation calendar/PPT saves source/disposable complete:** both panels now use protected saves, exact receipts and refresh-safe non-replaying recovery. **7,421 unit tests, 59 native cases, TypeScript and clean staging build** pass through 225+41+27 replay. [Completed checklist and boundaries](proposals/recommendation-save-review.md). All explicitly named related-writer groups are now verified in this bounded scope. **R1 overall remains open for its existing final raw/composed-writer reconciliation; R2–R7 remain open.** Older snapshots below are historical. No hosted changes.


**December 8 — R1 extracted-goal bulk saves source/disposable complete:** atomic selected-goal saves, exact receipts, refresh-safe pending identity and explicit non-replaying recovery verified. **7,400 unit tests, 38 native cases, TypeScript and clean staging build** pass through 225+41+26 replay. [Completed checklist and handoff](proposals/extracted-goal-batch-review.md). **Remaining identified R1 group: recommendation calendar/PPT saves.** R1 overall and R2–R7 remain open; no hosted changes. Older snapshots below are historical.


**December 7 — R1 channel component source/disposable complete:** channel records and requested task/calendar copies save together; channel/task status, loaded revisions, refresh-safe recovery, active read restrictions and direct-write retirement are verified. **7,378 unit tests, 55 native cases, TypeScript and clean isolated build** pass through full 225+41+25 replay. [Completed checklist and handoff](proposals/channel-mirror-save-review.md). **Remaining R1 groups: extracted-goal bulk saves and recommendation calendar/PPT saves.** R1 overall and R2–R7 remain open; no hosted changes.


**December 6 — R1 channel mirror caller safeguards:** linked task completion now uses the reviewed task transaction; returned task/calendar fields, conflicting links, canonical Dismissed state, dependent-view refresh and no automatic retries are checked. 7426 full-suite tests and 70 final UI checks pass with TypeScript and isolated build. **The channel group remains open** for composed writes, durable recovery and full database verification; no R1 group is claimed newly closed. [Completed and remaining subitems](proposals/channel-mirror-save-review.md). R2–R7 and deferred scope are unchanged.


Reconciled November 21, 2026 against source `ca39df5700f183cf2bd865f63261fbfbacaf8df5` and the retained evidence. This is the current release decision checklist. Older workstream snapshots remain historical evidence, not additional independently counted blockers. No merge, deployment, migration, publication or production access is authorized by this document.

## Finish Line

Ship the reviewed existing product improvements with safe, truthful behavior for every applicable role and demo. Completing the entire product roadmap is not a prerequisite. Six of the seven gates below remain open; they are acceptance packages, not seven equal tasks or a delivery estimate. Workstream 1 implementation/disposable verification remains complete and is not reopened. Latest P3 verification: 90 focused app checks, 92 native cases and complete 225 canonical +41 prior control +19 separate review-draft replay. December 2: Student Voice initialization is corrected; all 7,207 unit tests pass. Four BridgeForward readers are locally verified; all five writes pass 69 native cases and full draft-20 replay. [Remaining P1 checklist](proposals/p1-access-save-review.md). These are not hosted acceptance or a production pending-migration count.

December 4 final goal/action batch: 7,289 unit tests, 68 native cases, TypeScript and isolated build pass; full 225+41+22 disposable sequence verified. Application and draft22 remain a coupled package, not hosted acceptance. Existing R1 related writers and R2–R7 stay open.

December 5 meeting batch: nine normal meeting-save endpoints and creation recovery verified with 7,338 unit tests, 92 native cases, TypeScript, isolated build and full 225+41+23 replay. [Completed and remaining meeting checklist](proposals/meeting-save-review.md). That earlier batch did not close templates or raw meeting writers; the subsequent template batch below supplies their bounded closure. R1 overall remains open.

December 5 template follow-up: six template write endpoints, complete meeting/template readers and direct-write retirement on six meeting tables are source/disposable verified. All 7,389 unit tests, 50 new native cases, TypeScript and isolated build pass with the full 225+41+24 sequence. The bounded meeting component is complete; remaining R1 writers are channel mirrors, extracted-goal bulk saves and recommendation calendar/PPT saves. [Evidence and scope](proposals/meeting-save-review.md). R2–R7 remain unchanged.

## December 16 Verification Update

R2 passed four additional offline worker checks covering overlapping requests and responses that arrive after access or source changes. The [current R2 record](proposals/document-interruption-review.md) distinguishes these from live provider acceptance.

R6 remains open. The [first run](https://github.com/iWAVYx/transitionpathfinder-ai/actions/runs/49729021932) and [PR](https://github.com/iWAVYx/transitionpathfinder-ai/actions/runs/49729029440) builds for 5cfffbe7 stopped at the dependency audit. The December 16 dependency refresh cleared these findings locally. Verify the final commit in CI.

## Fixed Blocking Checklist

- [x] **R1 — Close the existing access and save review.** Completed the bounded P1–P4 inventory. P1 student/planning 24, P2 confidential notes/history 6, P3 membership/sharing 8, P4 personal drafts 4. November21 P4 source/local review is complete ([evidence](proposals/personal-draft-safety-review.md)); December 4 bounded inventory is complete: 54 endpoints, 54 scoped verified, zero review-required. The separate writer review is now complete. The channel action/calendar component is source/disposable verified as of December 7. Extracted-goal bulk saves are also source/disposable verified. Recommendation calendar/PPT creation and recovery are now source/disposable verified. The four general calendar and preparation controls are verified. Draft 29 removes direct goal and action writes while preserving the reviewed routines. Document Apply writes profile fields separately. The identified privileged Owner demo create/reset paths are already restricted. For each, record pass with applicable evidence, a reproducible blocker corrected, or a verified server-side restriction. Preserve current actor/student/revision identity, transaction-held authority, truthful receipts, explicit Owner access, permanent report-link retirement and selected chat-history retention. Student/self-profile/list and BridgeForward existing paths now have retained scoped dispositions; new BridgeForward breadth is not required. Close when no unresolved access/privacy/data-loss/false-success finding remains on an enabled release path.
- [ ] **R2 — Make document operations and recovery safe for the selected release.** Finish existing held-work, legacy/service/scheduled writer and process/provider race dispositions. Enforce the chosen 32 site /4 account /2 student limits with uncertain work still counted. Prove enabled upload, rescan, reviewed Apply and separate worker behavior, including actual Storage identity, scanner outcomes, source/access changes, provider uncertainty and cessation before release of capacity. Reuse unchanged native evidence. Conditional exclusions below may replace unfinished convenience/recovery capabilities only after verified denial and honest UI; they cannot erase outstanding work. Close with exact enabled/paused operation inventory, bounded isolated-provider acceptance, and no unaccounted external work.
- [ ] **R3 — Produce one deployable package.** Consolidate the exact canonical migration chain, routine catalogue, ledger and target preflight from the reviewed drafts; do not blindly sum 225+41+17 or the separately tracked prior 15-migration batch into a deployment plan. Inventory legacy/orphan/consent/retention impacts. Freeze website, worker, schema and configuration identities. Verify combined installation, ordered pause/drain/cutover, backup/restore and rollback procedure. Close with one reviewed manifest and executable ordered release procedure, not separate loose SQL drafts.
- [ ] **R4 — Release and verify that package on isolated staging.** Obtain scoped authorization, establish the cutover boundary, apply only the approved schema and deploy all approved components to Cloudflare and the existing isolated Lovable publication. Confirm matching runtime source, backend/payment isolation and worker/schema identities. Close on stable addresses serving the frozen package; a successful local build or private-preview fingerprint alone is insufficient.
- [ ] **R5 — Accept the final staging product.** Verify all seven role sessions, public/demo parity, mobile/desktop, applicable tool destinations, forward-to-top/focus and Back restoration, essential create/save/reopen/recovery flows, privacy/removal/sharing, and readable document/export output. Reuse exact applicable generation evidence; repeat changed generation boundaries only within authorized scopes. Independently reconcile any fixtures/provider uncertainty and cleanup. Close with a finite pass/fail matrix for the release and zero unresolved critical failures. Cosmetic report-length changes are excluded.
- [ ] **R6 — Complete production go/no-go and merge review.** Reconcile current security findings and enabled-feature claims; verify required privacy/provider approvals, environment/secret separation, applicable live billing/email/licensing controls and backup/restore/monitoring readiness. Refresh actual production source/schema/ledger baseline only under authorization; old snapshots are not current evidence. Review final PR and main/Lovable delivery controls so merge cannot silently publish production. Close with evidence, named restrictions, rollback owner/procedure and explicit merge/production decisions. Researching a new pricing model or adding future providers is excluded.
- [ ] **R7 — Perform the approved production rollout and acceptance.** Obtain explicit merge and production authorization with the hosting boundary understood; execute only the exact tested package and approved migration order. Verify production health, role access, essential journeys and monitoring/rollback signals. Close only after post-release acceptance. This is the final execution gate, not more feature development.

R1 is complete in source and disposable tests. R2 and R3 are the current preparation work. R4–R5 are staging execution/acceptance. R6 must be closed before any merge with production consequences; R7 is the authorized release itself. R1 completion does not authorize a rollout.

### R6 Build Blocker Observed December 14

The [credential-free build audit](https://github.com/iWAVYx/transitionpathfinder-ai/actions/runs/49321913517) stopped before compilation on one critical and four high findings in cross-spawn 7.0.6, DOMPurify 3.4.17 and ws 8.21.0. See the December 16 refresh for the patched candidate. This is historical evidence. The local staging build does not clear this check.

## Capabilities That Can Wait Only With a Verified Restriction

These are proposed release dispositions, not claims that every restriction is already implemented or accepted. Record the exact path, server/API denial, direct/cached-client test, truthful UI, operational owner and deferred follow-up under R1/R2/R5 before using one to close a gate.

| Capability | Acceptable initial restriction | What cannot be deferred |
| --- | --- | --- |
| Complete student erasure, external file/provider cleanup and historical orphan cleanup | Refuse deletion when retained documents, jobs, meetings, channels/history or other guarded dependencies exist; show an accurate explanation. Retain a documented support/retention process. | No partial/destructive success, privacy promise of completed erasure, deletion bypass or required retention obligation left unhandled. Existing legal/contractual requirements still apply. |
| Unknown self-profile, retired ownership, cleared-browser or cross-device creation recovery | Keep ambiguous requests unresolved; prevent duplicate creation and direct the user to supported reconciliation. Linked-student confirmed closure remains in scope. | Never turn a read into an unconfirmed create, claim success, or release a reserved identity without authoritative proof. |
| Automated recovery of uncertain provider work | Keep work held and counted with new attempts blocked, and provide a tested operator reconciliation procedure. | No capacity release or repeated paid/provider work based merely on timeout. Unresolved actual work must be reconciled before cutover. |
| Unready document/provider capability | Pause that capability on server and UI, including old/service/scheduled entry points; make the limitation explicit. Enabling it later is a separate release. | Existing data access, privacy, admitted work and safe worker cessation must still be proved. Hiding a button is insufficient. |
| New composed convenience actions | Disable a specific unready action consistently across role/demo entry points if safe independent core flows remain usable. | Existing advertised essential save flows cannot be silently removed; record the product limitation for release review. |

## Deferred Product Roadmap — Nothing Removed

The full [TF-01–TF-26 ledger](../READINESS_ROADMAP.md) and its detailed notes remain authoritative for the long-term product. This table assigns every ID a release boundary; “later” does not mean done. Preserve existing functionality and truthful marketing in R1/R5/R6 even where expansion is deferred.

| Roadmap ID | Required for this release | Can follow this release |
| --- | --- | --- |
| TF-01 | Existing shared Pathway Builder naming, applicable roles and usable onboarding | Additional onboarding refinement/dynamic demo expansion |
| TF-02 | Existing directory filters work and listings are truthful | More after-school, enrichment and extracurricular providers |
| TF-03 | Existing BridgeForward/PartnerForward access and save integrity | Wider realistic pathway/region/support coverage |
| TF-04 | No unsupported verified-partner claims | Outreach drafts, owner finalization, outreach pipeline and 25 verified relationships; sending requires authorization |
| TF-05 | Owner management-only routing, explicit student access and working enabled actions | Additional management convenience and broader admin tooling |
| TF-06 | Existing resources open correctly and are readable | Larger assistive-technology/AAC/reading/funding library |
| TF-07 | Existing engine outputs grounded in actual inputs; honest demo/marketing | Further provenance, rule evaluation and differentiated engine investment; no unverified IP claims |
| TF-08 | Existing searchable directory/profile/opportunity permissions and saves | Directory breadth and additional browsing/moderation capabilities |
| TF-09 | Existing channel privacy and membership integrity | ParentSquare-inspired translation, scheduling, templates and delivery improvements |
| TF-10 | Existing enabled IEP/PPT flows truthful, private and usable | Additional planning sophistication and support coverage |
| TF-11 | Existing sample/report entry points work and explain sample limitations | More input-sensitivity demonstrations and tour refinements |
| TF-12 | Current enabled billing/license behavior and pricing claims accurate | Competitive pricing research and new district/school packages |
| TF-13 | Advertised currently available role features have valid destinations and honest limitations | Full assessment archive and unified communication export/new promises |
| TF-14 | Existing Platform → Builder → Report → Student Dashboard demo consistency | Additional demo depth |
| TF-15 | Enabled license/invite/code/district-request/waitlist paths correctly gate access | New licensing models and purchasing conveniences |
| TF-16 | R2 acceptance or verified restriction for upload/review/output flow | Additional document formats and automation |
| TF-17 | No claim that unimplemented conferencing is available | Private/group video, provider selection, captions and call lifecycle |
| TF-18 | Existing guidance does not fabricate evidence, citations or legal outcomes | Broader versioned source library and support-system depth |
| TF-19 | Existing Family/Educator scripts accurate and role-appropriate | Larger script library |
| TF-20 | Existing progress saves, access and exports work without unsupported integration claims | Full CT-SEDS-aligned journal/chart expansion and additional export formats |
| TF-21 | Role tools, widgets, destinations, loading and navigation work; applicable demo parity | Further widget content enrichment and optional polish |
| TF-22 | Remover's retained-history/no-access choice works and survives deletion/removal | Additional communication features; never substitute report-link policy for chat choice |
| TF-23 | Applicable selectors, deep links and role authorization | New perspectives/tools |
| TF-24 | Builder demo replacement and valid old entry points | Additional interactive tour content |
| TF-25 | No broken overflow, hidden essential content or unusable alignment | Further cosmetic symmetry refinement |
| TF-26 | Current scale readable and responsive with usable touch targets | Additional nonessential size/whitespace tuning |

Explicitly retained outside this release: **report-length/pamphlet perfection and further cosmetic revisions**, and **Parent Pilot / Pathway Report Snapshot**, as requested. Existing document Title Case, readable sections, aligned margins and top-right logo watermark remain regression requirements, not a new redesign. Preserve Lovable edits such as “Your Dashboard Widgets” during synchronization. Carry applicable fixes to all roles and matching demos; do not introduce broader layouts outside the requested scope.

## December 4 R1 Progress

All three remaining student lifecycle endpoints now have source/disposable dispositions: serialized self recovery with permanent retirement, reviewed-only student creation, and owner/version-bound removal with retained-data restrictions. Privileged demo account create/reset is restricted before IO; public demo and normal student setup remain available. Twenty-eight native cases and full draft21 replay pass, as do 7,249 unit tests, TypeScript and staging build. Inventory: **46 scoped verified / 8 goal/action endpoints still review-required**, plus the already listed related writers. [Exact checklist](proposals/p1-access-save-review.md). R1 remains open. R3 must couple the database draft and callers; no source-only rollout. R2–R7 and deferred roadmap remain unchanged.

## December 3 R1 Progress

Program eligibility, student listing, individual profile reading and editing-capability review are source/local complete. Both eligibility callers now reject stale-account results and offer retry on failures. All 7,239 unit tests, TypeScript and isolated staging build pass. Three lifecycle dispositions and eight goal/action endpoints remain, alongside the previously listed composed/raw writers. Existing creation/deletion/race proofs are reused; no new cleanup or automatic retry behavior is claimed. [Exact checklist](proposals/p1-access-save-review.md). R1 stays open; R2–R7 and the full deferred roadmap are unchanged.

## Earlier R1 Component Progress

P4 is complete for source/local preparation. P2 is complete for source/disposable verification: six endpoints, 36 native access-removal/save cases and complete migration replay. [P2 checklist](proposals/private-notes-history-review.md). P3 is now source/disposable complete: all eight endpoints, six atomic writes, 92 native cases and draft-19 replay. [P3 checklist](proposals/membership-sharing-review.md). P1 and the already identified composed/raw writers remain under R1; packaging and hosted acceptance remain R3–R5. The seven fixed gates and all deferred items are unchanged.

## Scope Control and Progress Reporting

Every subsequent update names R1–R7, the concrete checklist item closed, remaining evidence and whether it is source-only or hosted acceptance. Do not call component completion a whole gate completion. Stop repeating unchanged cosmetic audits or reopening verified work without a changed dependency or reproducible failure.

A new issue blocks this release only with a concrete affected included path, reproduction/evidence and security/privacy, data integrity, essential-function, migration/operational or release-control consequence. Otherwise put it in the retained roadmap. Record any proposed scope change and its reason explicitly; never silently enlarge the release list. A conditional restriction must be reviewed and verified, not merely suggested. This is a fixed decision framework, not a promise that unknown critical defects cannot exist.

## Existing Workstream and Checklist Crosswalk

Workstream 1 remains complete for source/disposable verification. Workstream 2 maps to R2 (shared access findings also R1); Workstream 3 to R2/R5; Workstream 4 to R3; Workstream 5 to R1/R6; Workstream 6 to R4; Workstream 7 to R5; Workstream 8 to R6/R7. The retained November 15 snapshot's 38 pre-merge and four rollout entries are mapped below, not added on top of seven gates.

| Existing Item | Gate | Retained Objective |
| --- | --- | --- |
| 2.3 | R2 | Implement trusted reconciliation. |
| 2.5 | R2 | Fence older entry points. |
| 2.6 | R2 | Fence source and access changes. |
| 2.7 | R2 | Verify recovery and limit races. |
| 3.1 | R2 / R5 | Prepare bounded acceptance scopes. |
| 3.2 | R2 / R5 | Verify actual file identity. |
| 3.3 | R2 / R5 | Verify actual scanner outcomes. |
| 3.4 | R2 / R5 | Verify the separate worker end to end. |
| 3.5 | R2 / R5 | Reconcile outstanding external work. |
| 3.6 | R2 / R5 | Verify real access and retention boundaries. |
| 4.1 | R3 | Consolidate the final migration chain. |
| 4.2 | R3 | Prepare the metadata preflight. |
| 4.3 | R3 | Freeze release identities. |
| 4.4 | R3 | Write the ordered cutover procedure. |
| 4.5 | R3 | Prepare recovery and rollback. |
| 4.6 | R3 | Verify the complete package. |
| 5.1 | R1 / R6 | Reconcile the current security findings. |
| 5.2 | R1 / R6 | Review role and privacy boundaries. |
| 5.3 | R1 / R6 | Reconcile product claims with actual behavior. |
| 5.4 | R1 / R6 | Complete data/provider approvals. |
| 5.5 | R1 / R6 | Review environment and launch controls. |
| 5.6 | R1 / R6 | Close the source launch review. |
| 6.1 | R4 | Obtain exact rollout authorization. |
| 6.2 | R4 | Establish the cutover boundary. |
| 6.3 | R4 | Apply and verify the approved schema. |
| 6.4 | R4 | Release all approved runtime components. |
| 6.5 | R4 | Verify both stable staging sites. |
| 7.1 | R5 | Verify all seven signed-in roles. |
| 7.2 | R5 | Verify public/demo and responsive journeys. |
| 7.3 | R5 | Verify navigation direction and context. |
| 7.4 | R5 | Verify documents and exports. |
| 7.5 | R5 | Verify applicable generation and save flows. |
| 7.6 | R5 | Reconcile acceptance and cleanup. |
| 8.1 | R6 | Review the complete final PR. |
| 8.2 | R6 | Verify external main/production delivery controls. |
| 8.3 | R6 | Refresh production readiness under authorization. |
| 8.4 | R6 | Record the release decision. |
| 8.5 | R6 / R7 | Obtain and execute specific merge authorization. |
| P.1 | R7 | Obtain separate production authorization |
| P.2 | R7 | Execute the approved production cutover |
| P.3 | R7 | Verify production acceptance |
| P.4 | R7 | Monitor and close the release |

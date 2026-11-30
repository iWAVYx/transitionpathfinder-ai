# P3 Membership and Report Sharing

## Completed Reader Batch — November 30

- [x] Review all eight P3 operations and identify their current shared dependencies.
- [x] Membership and share-link lists load every counted page; failures and partial data cannot become empty success. Duplicate and wrong-parent rows are rejected.
- [x] Check explicit student access before and after membership reads; check report identity and current student access before and after share-link reads.
- [x] Batch optional profile-name lookup without silently accepting lookup failures.
- [x] Clear membership state when account/student changes; ignore departed reads and mutation notifications. Membership and share-link failures have visible retry controls.
- [x] Verify 60 focused tests, including real-component account/student changes and existing report journeys; TypeScript passes.

## Remaining P3 Closure — Fixed Scope

- [ ] Bind all six write operations to the initiating viewer and the exact loaded student/member/report/link identity, with expected-value or revision checks.
- [ ] Confirm actual saved/revoked/removed outcomes. Protect uncertain attempts from unsafe repeats and false success; verify direct/cached callers.
- [ ] Keep removal and status changes atomic with the explicit retained-chat-history choice. Preserve permanent report-link retirement after access removal and re-addition.
- [ ] Verify the resulting database write protocol against the full migration sequence and native access/removal races; then record the final eight-endpoint disposition.

The read batch is source/local work, not complete P3 acceptance. Inventory remains 22 scoped verified and 32 review-required (P1=24, P3=8). Existing removal routines lock membership and student rows and apply the chosen history policy, but their current API lacks the loaded member identity and a confirmed outcome receipt. Report-link creation also needs uncertain-outcome handling. These are existing R1 safety items, not new product features.

No hosted records, permissions, migrations, deployments, publications, AI calls or production changes. The seven fixed release gates and the full deferred roadmap remain unchanged.

# Calendar and Meeting Preparation Controls

## December 14 verification

- [x] Calendar creation from the dashboard and Pathway Report checks the current viewer, student, organization and related records. The save and its receipt commit together. The two screens support checking an earlier save in the same browser session without submitting it again. Only request and scope identifiers are stored.
- [x] Calendar edits, completion and reopening require ownership, current authority and the loaded revision. The server checks the exact returned fields and a newer revision. An uncertain result reloads the calendar.
- [x] Calendar deletion confirms the loaded revision, the removed record and its absence. A missing or stale row cannot produce a success message.
- [x] The existing meeting-preparation completion endpoint requires the current student, upcoming meeting, item and loaded revision. It checks the saved completion value and advances the meeting revision together. Current dashboards show outstanding counts. No new completion UI was introduced.
- [x] Direct anonymous and signed-in writes on the two tables are revoked, including column grants. Personal calendar events are private. Linked events require current student access, including for event owners and platform admins. Public and admin-only creation choices require a confirmed admin audience and are excluded from student calendars.
- [x] 7,470 unit tests in 445 files, type checking and a clean staging build passed. All 45 disposable cases passed across the full 225 canonical migrations, 41 prior controls and 28 separate review drafts. Cases cover seven roles, stale revisions, unauthorized references, suppressed writes, cancellation, access loss and competing transactions.

[Verification record](../evidence/calendar-controls-2026-12-14.json) · [Database results](../evidence/calendar-controls-2026-12-14.tap)

## Fixed release handoff

All four named controls are complete in source and isolated verification. The existing calendar and preparation producers are the reviewed channel, recommendation and general control routines. The application and edge-function source scan found no remaining direct table mutations for these two tables. The general-purpose service role retains its existing table privileges. No claim is made that these checks certify every trusted writer.

The remaining R1 decision is the disposition of direct goal/action privileges and trusted writers against the existing document Apply paths in R2. Earlier drafts deliberately left those grants in place. Review them together before retiring any access that an enabled document operation uses. This is the existing writer review, with no additional features or release gates.

Include draft 28 and its callers together in R3. Verify existing event audiences and links, receipt retention and account erasure, exact ledger and target before rollout. Lost browser storage or lost access may require operator reconciliation. R4 and R5 retain staging rollout and hosted acceptance. No hosted data, AI, publication, deployment, production access or merge occurred.

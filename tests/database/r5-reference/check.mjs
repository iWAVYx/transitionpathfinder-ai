import { singleReview } from "./intent.mjs";
import { toJSONAsync } from "seroval";
import { randomUUID as id } from "node:crypto";
import assert from "node:assert/strict";
import { documentUploadReviewHash } from "../../../src/lib/document-upload-intent.ts";
const actor = id(),
  student = id(),
  attempt = id();
const data = {
  student_id: student,
  expected_viewer_id: actor,
  title: "QA Document Reference",
  mime_type: "text/plain",
  size_bytes: 135,
  doc_type: "other",
  visibility: "team",
  school_year: undefined,
  meeting_date: undefined,
  review_date: undefined,
  annual_review_date: undefined,
  reevaluation_date: undefined,
  notes: undefined,
  source: undefined,
  consent_acknowledged: true,
  content_hash: "a8f2d76ef2539b5a780da339e51d770bc7571bc338cd7b41c728112b030aa372",
  attempt_id: attempt,
};
const wire = async (d) => JSON.stringify(await toJSONAsync({ data: d }));
const check = singleReview(actor, student),
  raw = await wire(data);
const r = await check(raw);
assert.equal(r.attempt, attempt);
assert.equal(r.path, student + "/" + attempt + "-privacy-safe-document.txt");
assert.equal(r.review, await documentUploadReviewHash(actor, data));
await assert.rejects(check(raw));
let denied = 0;
for (const [k, v] of Object.entries({
  ...Object.fromEntries(Object.keys(data).map((k) => [k, "changed"])),
  student_id: id(),
  expected_viewer_id: id(),
  attempt_id: actor,
  consent_acknowledged: false,
  size_bytes: 136,
  additional: true,
})) {
  const verify = singleReview(actor, student);
  await assert.rejects(verify(await wire({ ...data, [k]: v })));
  await assert.rejects(verify(raw));
  denied++;
}
for (const bad of [
  "",
  "{",
  raw + " ",
  "a".repeat(4100),
  JSON.stringify(await toJSONAsync({ data, context: { extra: true } })),
]) {
  await assert.rejects(singleReview(actor, student)(bad));
  denied++;
}
console.log(
  JSON.stringify({
    exactIntent: 1,
    duplicateRefused: true,
    variantsDenied: denied,
    hostedRequests: 0,
  }),
);

import { preflight, windowSql } from "./gate.mjs";
const input = { ...r, actor, student, operator: id(), deadline: Date.now() + 840000 };
const gate = windowSql(input),
  job = { job: id(), doc: id(), obj: id(), ver: id() };
assert.match(preflight, /ROLLBACK;$/);
assert.equal(gate.open.match(/ADD CONSTRAINT/g).length, 5);
assert.equal(gate.restore.match(/DROP CONSTRAINT/g).length, 5);
assert.match(gate.restore, /unfinished_jobs=0/);
assert.match(gate.pause, /maintenance/);
assert.match(gate.handoff(job), /claim_attempt=1/);
assert(!gate.proof(job).includes("$"));
for (const key of ["actor", "student", "attempt", "path", "review", "operator"])
  assert.throws(() => windowSql({ ...input, [key]: "'" }));
for (const key of Object.keys(job)) assert.throws(() => gate.handoff({ ...job, [key]: "'" }));
console.log("Verified five restrictions, paused restoration and ten malformed input refusals");

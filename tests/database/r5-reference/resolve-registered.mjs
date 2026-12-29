import { createHash } from "node:crypto";
const expect = (ok) => {
  if (!ok) throw Error("Registered staging sample not confirmed");
};
const digest = (value) => createHash("sha256").update(value).digest("hex");
const valid = (id) =>
  typeof id === "string" &&
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id);
const sample = "a8f2d76ef2539b5a780da339e51d770bc7571bc338cd7b41c728112b030aa372";
export async function resolveRegistered(
  actor,
  read,
  pins = [
    "5f5c6caac09d76fc3d146c6c5ef8f417646e86bad972a928ca7764828216b05b",
    "c378a491141e7de8fd3fdcd5eca8733250fe8a2049c3a44ab866feaf0fac39dd",
  ],
  completedPin,
) {
  expect(valid(actor));
  async function one(table, select, filter) {
    const result = await read(
      "/rest/v1/" + table + "?select=" + select + "&" + filter + "&limit=2",
    );
    expect(result.status === 200);
    const rows = await result.json();
    expect(Array.isArray(rows) && rows.length === 1 && valid(rows[0]?.id));
    return rows[0];
  }
  const { id: student } = await one(
    "students",
    "id",
    "first_name=eq.QA%20Document%20Reference&last_name=eq.Synthetic&owner_id=eq." + actor,
  );
  const a = await one(
    "document_upload_attempts",
    "id,review_context_sha256,storage_path,claimed_content_sha256,state,registered_document_id",
    "student_id=eq." + student + "&actor_id=eq." + actor,
  );
  const attempt = a.id,
    review = a.review_context_sha256,
    doc = a.registered_document_id;
  const path = student + "/" + attempt + "-privacy-safe-document.txt";
  expect(
    a.state === "registered" &&
      a.storage_path === path &&
      a.claimed_content_sha256 === sample &&
      valid(doc),
  );
  const prefix = [actor, student, attempt, review].join("|");
  expect(digest(prefix) === pins[0]);
  const info = await read("/storage/v1/object/info/student-documents/" + path);
  expect(info.status === 200);
  const meta = await info.json();
  const object = meta.id,
    version = meta.version;
  expect(
    valid(object) &&
      meta.size === 135 &&
      meta.name === path &&
      (meta.bucket_id ?? meta.bucketId) === "student-documents" &&
      digest(prefix + "|" + object + "|" + version) === pins[1],
  );
  const j = await one(
    "ai_jobs",
    "id,status,attempts,job_type,triggered_by_user_id,input_source,locked_at",
    "student_id=eq." + student + "&job_type=eq.document_summary",
  );
  expect(
    j.job_type === "document_summary" &&
      (completedPin === undefined
        ? j.status === "queued" && j.attempts === 0
        : j.status === "completed" &&
          j.attempts === 1 &&
          digest([prefix, object, version, doc, j.id].join("|")) === completedPin) &&
      j.locked_at === null &&
      j.triggered_by_user_id === actor &&
      j.input_source?.document_id === doc &&
      j.input_source.storage_path === path &&
      Object.keys(j.input_source).length === 2,
  );
  return { held: { actor, student, attempt, review, object, version }, doc, job: j.id };
}

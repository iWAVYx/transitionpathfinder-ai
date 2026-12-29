import { test, expect } from "vitest";
import { toJSONAsync } from "seroval";
import { controlledIntent, sample } from "../database/r5-reference/controlled-intent.mjs";
import { documentUploadFingerprint } from "../../src/lib/document-upload-fingerprint";
import { documentUploadReviewHash } from "../../src/lib/document-upload-intent";
const actor = crypto.randomUUID(),
  student = crypto.randomUUID(),
  attempt = crypto.randomUUID();
const blob = new Blob([sample], { type: "text/plain" });
const data = {
  student_id: student,
  expected_viewer_id: actor,
  title: "Fictional Transition Plan",
  mime_type: blob.type,
  size_bytes: blob.size,
  doc_type: "transition-plan",
  visibility: "team",
  school_year: undefined,
  meeting_date: undefined,
  review_date: undefined,
  annual_review_date: undefined,
  reevaluation_date: undefined,
  notes: undefined,
  source: undefined,
  consent_acknowledged: true,
  content_hash: await documentUploadFingerprint(blob),
  attempt_id: attempt,
};
const encode = async (data: unknown) => JSON.stringify(await toJSONAsync({ data }));
const raw = await encode(data);
const path = student + "/" + attempt + "-privacy-safe-document.txt";
const reg = {
  ...data,
  storage_path: path,
  upload_attempt_id: attempt,
  upload_review_context_sha256: await documentUploadReviewHash(actor, data),
};
const complete = await encode(reg);
const make = () => controlledIntent(actor, student, Date.now() + 300000);
function upload(change = "") {
  const body = new FormData();
  body.append(
    "",
    change === "bytes" ? new Blob([sample.replace("pack", "xxxx")], { type: "text/plain" }) : blob,
  );
  if (change === "second") body.append("", blob);
  return new Request(
    "https://qgrertkqbwanerqqemph.supabase.co/storage/v1/object/student-documents/" +
      path +
      (change === "name" ? "x" : ""),
    {
      method: change === "method" ? "PUT" : "POST",
      body,
      headers: { "x-upsert": change === "replace" ? "true" : "false" },
    },
  );
}
test("bind exactly one reviewed intent, file and registration", async () => {
  const gate = await make();
  expect((await gate.reserve(raw)).path).toBe(path);
  await gate.file(upload());
  await gate.register(complete);
  expect(gate.sent()).toBe(true);
  await expect(gate.register(complete)).rejects.toThrow();
});
test.each([
  "expected_viewer_id",
  "student_id",
  "content_hash",
  "notes",
  "consent_acknowledged",
  "doc_type",
  "attempt_id",
])("deny changed %s and subsequent retry", async (k) => {
  const gate = await make();
  await expect(gate.reserve(await encode({ ...data, [k]: "other" }))).rejects.toThrow();
  await expect(gate.reserve(raw)).rejects.toThrow();
});
test.each(["bytes", "name", "method", "second", "replace"])("deny file change %s", async (k) => {
  const gate = await make();
  await gate.reserve(raw);
  await expect(gate.file(upload(k))).rejects.toThrow();
  await expect(gate.register(complete)).rejects.toThrow();
});
test.each(["storage_path", "upload_attempt_id", "upload_review_context_sha256"])(
  "deny swapped registration %s",
  async (k) => {
    const gate = await make();
    await gate.reserve(raw);
    await gate.file(upload());
    await expect(gate.register(await encode({ ...reg, [k]: "other" }))).rejects.toThrow();
    expect(gate.sent()).toBe(false);
  },
);
test("deadline is checked between steps", async () => {
  let t = 1;
  const gate = await controlledIntent(actor, student, 100, () => t);
  await gate.reserve(raw);
  t = 100;
  await expect(gate.file(upload())).rejects.toThrow();
});
test("cannot skip storage", async () => {
  const gate = await make();
  await gate.reserve(raw);
  await expect(gate.register(complete)).rejects.toThrow();
});
test("cannot replay a reservation", async () => {
  const gate = await make();
  await gate.reserve(raw);
  await expect(gate.reserve(raw)).rejects.toThrow();
  await expect(gate.file(upload())).rejects.toThrow();
});
test("overlapping reservations stop the sequence, including the earlier in-flight request", async () => {
  const gate = await make();
  const replies = await Promise.allSettled([gate.reserve(raw), gate.reserve(raw)]);
  expect(replies.map((x) => x.status)).toEqual(["rejected", "rejected"]);
  await expect(gate.file(upload())).rejects.toThrow();
});
test("overlapping file calls stop both requests and prevent registration", async () => {
  const gate = await make();
  await gate.reserve(raw);
  const replies = await Promise.allSettled([gate.file(upload()), gate.file(upload())]);
  expect(replies.map((x) => x.status)).toEqual(["rejected", "rejected"]);
  await expect(gate.register(complete)).rejects.toThrow();
});

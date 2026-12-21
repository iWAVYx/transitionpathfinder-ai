import { resolveRegistered } from "./resolve-registered.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID as id, createHash } from "node:crypto";
const actor = id(),
  student = id(),
  attempt = id(),
  doc = id(),
  object = id(),
  job = id(),
  version = "v1",
  review = "a".repeat(64);
const path = student + "/" + attempt + "-privacy-safe-document.txt";
const hash = (s) => createHash("sha256").update(s).digest("hex");
const prefix = [actor, student, attempt, review].join("|"),
  pins = [hash(prefix), hash(prefix + "|" + object + "|" + version)];
for (const mode of [
  "ok",
  "empty",
  "duplicate",
  "other-student",
  "changed",
  "reserved",
  "doc",
  "file",
  "version",
  "size",
  "status",
  "attempts",
  "locked",
  "owner",
  "type",
  "source",
  "extra",
  "storage",
  "denied",
  "server",
]) {
  test(mode, async () => {
    const rows = [
      { id: mode === "other-student" ? id() : student },
      {
        id: attempt,
        state: mode === "reserved" ? "reserved" : "registered",
        registered_document_id: mode === "doc" ? null : doc,
        claimed_content_sha256: "a8f2d76ef2539b5a780da339e51d770bc7571bc338cd7b41c728112b030aa372",
        storage_path: path,
        review_context_sha256: mode === "changed" ? "x" : review,
      },
      {
        id: mode === "file" ? id() : object,
        version: mode === "version" ? "v2" : version,
        size: mode === "size" ? 136 : 135,
        name: path,
        bucket_id: "student-documents",
      },
      {
        id: job,
        job_type: mode === "type" ? "other" : "document_summary",
        status: mode === "status" ? "processing" : "queued",
        attempts: mode === "attempts" ? 1 : 0,
        locked_at: mode === "locked" ? "now" : null,
        triggered_by_user_id: mode === "owner" ? id() : actor,
        input_source: {
          document_id: mode === "source" ? id() : doc,
          storage_path: mode === "storage" ? "bad" : path,
          ...(mode === "extra" ? { title: "x" } : {}),
        },
      },
    ];
    let i = 0;
    const op = resolveRegistered(
      actor,
      async (route) => {
        const n = i++,
          r = rows[n];
        if (n !== 2) assert(route.endsWith("&limit=2"));
        if (mode === "denied" || mode === "server")
          return Response.json({}, { status: mode === "server" ? 500 : 403 });
        return Response.json(
          n === 2 ? r : mode === "empty" ? [] : mode === "duplicate" ? [r, r] : [r],
        );
      },
      pins,
    );
    if (mode === "ok")
      assert.deepEqual(await op, {
        held: { actor, student, attempt, review, object, version },
        doc,
        job,
      });
    else await assert.rejects(op, /not confirmed/);
  });
}

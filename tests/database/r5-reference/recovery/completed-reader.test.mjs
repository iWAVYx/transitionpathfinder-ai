import { roles } from "../registered-reader.mjs";
import { checkCompleted } from "./summary.mjs";
import { randomUUID as id, createHash } from "node:crypto";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const h = {
  actor: id(),
  student: id(),
  attempt: id(),
  object: id(),
  review: "d".repeat(64),
  version: "v1",
};
const doc = id(),
  job = id(),
  name = h.student + "/" + h.attempt + "-privacy-safe-document.txt";
const pin = createHash("sha256")
  .update([h.actor, h.student, h.attempt, h.review, h.object, h.version].join("|"))
  .digest("hex");
const sample = JSON.parse(
  readFileSync("docs/production-readiness/proposals/document-storage-provider-probe-plan.json"),
).stage_a.payload.text;
const denied = () => Response.json({ message: "Object not found" }, { status: 404 });
for (const fault of [
  "none",
  "final-queue-change",
  "wrong-pin",
  "second-attempt",
  "not-started",
  "locked",
  "new-job",
  "source-changed",
  "bytes",
  "changed",
  "pending",
  "other-doc",
  "repeat",
  "server-error",
  "malformed",
  ...roles
    .slice(1)
    .flatMap((role) =>
      [
        "students",
        "document_upload_attempts",
        "documents",
        "ai_jobs",
        "recovery",
        "info",
        "file",
      ].map((k) => role + "-" + k),
    ),
]) {
  test(fault, async () => {
    let jobs = 0,
      role,
      infos = 0,
      downloads = 0;
    const seen = [];
    const request = async (url, init) => {
      assert.equal(init.redirect, "error");
      assert.equal(init.cache, "no-store");
      const u = new URL(url);
      assert.equal(u.host, "qgrertkqbwanerqqemph.supabase.co");
      if (u.pathname === "/auth/v1/token") {
        const { email } = JSON.parse(init.body);
        role = email.split("@")[0].split(".")[1];
        return Response.json({
          access_token: "fake-" + role,
          user: { email, id: role === "parent" || fault === "repeat" ? h.actor : id() },
        });
      }
      if (init.headers?.Authorization === "Bearer fake-parent" && u.searchParams.has("limit")) {
        const table = u.pathname.split("/").at(-1);
        if (table === "students") return Response.json([{ id: h.student }]);
        if (table === "document_upload_attempts")
          return Response.json([
            {
              id: h.attempt,
              state: "registered",
              registered_document_id: doc,
              claimed_content_sha256: createHash("sha256").update(sample).digest("hex"),
              storage_path: name,
              review_context_sha256: h.review,
            },
          ]);
        if (table === "ai_jobs")
          return Response.json([
            {
              id: fault === "new-job" ? id() : job,
              job_type: "document_summary",
              triggered_by_user_id: h.actor,
              status:
                ++jobs === 2 && fault === "final-queue-change"
                  ? "processing"
                  : fault === "not-started"
                    ? "queued"
                    : "completed",
              attempts: fault === "second-attempt" ? 2 : 1,
              locked_at: fault === "locked" ? "still-locked" : null,
              input_source: {
                document_id: fault === "source-changed" ? id() : doc,
                storage_path: name,
              },
            },
          ]);
      }
      if (
        init.headers?.Authorization === "Bearer fake-parent" &&
        role === "owner" &&
        u.pathname.includes("/info/")
      )
        return Response.json({
          id: h.object,
          name,
          version: h.version,
          size: 135,
          bucket_id: "student-documents",
        });
      const sees = (k) => role === "parent" || fault === role + "-" + k;
      if (u.pathname.includes("/rpc/")) {
        if (!sees("recovery")) return Response.json({ code: "42501" }, { status: 403 });
        return Response.json({
          schema: "document-upload-recovery-v1",
          state: "registered",
          metadata: null,
          actor_id: h.actor,
          student_id: h.student,
          attempt_id: h.attempt,
          registration: {
            schema: "document-upload-registration-v1",
            actor_id: h.actor,
            student_id: h.student,
            attempt_id: h.attempt,
            document_id: fault === "other-doc" ? id() : doc,
            scan_status: fault === "pending" ? "pending" : "clean",
            review_status: "pending_review",
            storage_path: name,
            archived_at: null,
            deleted_at: null,
          },
        });
      }
      assert(!init.method);
      if (u.pathname.startsWith("/rest/"))
        return Response.json(
          sees(u.pathname.split("/").at(-1)) ? [{ id: u.searchParams.get("id").slice(3) }] : [],
        );
      if (u.pathname.includes("/info/")) {
        infos++;
        return sees("info")
          ? Response.json({
              id: h.object,
              name,
              version: fault === "changed" && infos === 2 ? "v2" : "v1",
              size: 135,
              bucket_id: "student-documents",
            })
          : denied();
      }
      downloads++;
      if (role !== "parent" && fault === "server-error") return Response.json({}, { status: 500 });
      if (role !== "parent" && fault === "malformed")
        return Response.json({ message: "bad request" }, { status: 400 });
      return sees("file") ? new Response(fault === "bytes" ? "x".repeat(135) : sample) : denied();
    };
    const operation = checkCompleted(
      { request, password: "fake", key: "fake", progress: (r) => seen.push(r) },
      [
        createHash("sha256")
          .update([h.actor, h.student, h.attempt, h.review].join("|"))
          .digest("hex"),
        pin,
        createHash("sha256")
          .update(
            [
              h.actor,
              h.student,
              h.attempt,
              h.review,
              h.object,
              h.version,
              doc,
              fault === "wrong-pin" ? id() : job,
            ].join("|"),
          )
          .digest("hex"),
      ],
    );
    if (fault === "none") {
      assert.equal(await operation, 7);
      assert.deepEqual(seen, roles);
      assert.equal(downloads, 7);
      assert.equal(infos, 9);
    } else await assert.rejects(operation);
  });
}

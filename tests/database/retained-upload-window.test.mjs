// Offline only. Use --experimental-test-isolation=none --test-name-pattern='^Retained rehearsal' on a disposable native cluster.
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { pathToFileURL } from "node:url";
import { randomUUID } from "node:crypto";

if (
  process.env.PATHWAY_HISTORY_POSTGRES !== "1" ||
  !["127.0.0.1", "localhost"].includes(process.env.PGHOST)
)
  throw Error("Disposable PostgreSQL required");
const f = await import("./document-path-exclusivity.test.mjs");
async function reserve({
  id = randomUUID(),
  student: target = student,
  hash: content = hash,
  review: context = review,
} = {}) {
  return (
    await f.db.query("SELECT public.reserve_document_upload($1,$2,$3,$4) receipt", [
      id,
      target,
      content,
      context,
    ])
  ).rows[0].receipt;
}
async function reservedObject({ path, owner = actor }) {
  return f.db.query(
    "INSERT INTO storage.objects(bucket_id,name,owner_id,version) VALUES('student-documents',$1,$2,'test-only') RETURNING id",
    [path, owner],
  );
}
const hooks = registerHooks({
  resolve(name, context, next) {
    if (context.parentURL?.includes("/src/lib/")) {
      if (name === "zod" && process.env.PATHWAY_HISTORY_ZOD_MODULE)
        return {
          url: pathToFileURL(process.env.PATHWAY_HISTORY_ZOD_MODULE).href,
          shortCircuit: true,
        };
      if (
        [
          "./viewer-intent",
          "./document-upload-fingerprint",
          "./document-upload-outcome",
          "./document-upload-intent",
        ].includes(name)
      )
        return next(name + ".ts", context);
    }
    return next(name, context);
  },
});
const { documentUploadFingerprint } = await import("../../src/lib/document-upload-fingerprint.ts");
const { documentUploadReviewHash } = await import("../../src/lib/document-upload-intent.ts");
const { reserveDocumentUploadIntent } =
  await import("../../src/lib/document-upload-reservation.server.ts");
hooks.deregister();

const actor = f.actors.family,
  student = f.student;
const copy = new Blob(
  [
    "Fictional transition plan for practice only. Uses a picture checklist to pack supplies for the school store. Practise the bus route with a travel coach before going alone.",
  ],
  { type: "text/plain" },
);
const hash = await documentUploadFingerprint(copy);
const input = {
  student_id: student,
  expected_viewer_id: actor,
  title: "Fictional Transition Plan",
  mime_type: copy.type,
  size_bytes: copy.size,
  doc_type: "transition-plan",
  visibility: "team",
  consent_acknowledged: true,
  content_hash: hash,
};
const review = await documentUploadReviewHash(actor, input);
const tables = [
  "document_upload_attempts",
  "document_operation_leases",
  "document_upload_operation_bindings",
  "document_summary_operation_bindings",
];
async function fence(criteria) {
  await f.db.exec("RESET ROLE");
  for (const [index, table] of tables.entries()) {
    await f.db.exec(
      "ALTER TABLE public." +
        table +
        " DROP CONSTRAINT IF EXISTS rehearsal_only, ADD CONSTRAINT rehearsal_only CHECK ((" +
        criteria[index] +
        ") IS TRUE) NOT VALID",
    );
  }
}
// This fixture also seeds a storage-only object. Compare every pre-existing
// object, and permit just the one exact new name when the upload is admitted.
async function objects() {
  await f.db.exec("RESET ROLE");
  return (await f.db.query("SELECT * FROM storage.objects ORDER BY id")).rows;
}
async function retained() {
  await f.db.exec("RESET ROLE");
  return (
    await f.db.query(
      "SELECT to_jsonb(d) doc,to_jsonb(j) job,to_jsonb(o) object FROM public.documents d JOIN storage.objects o ON o.name=d.storage_path JOIN public.ai_jobs j ON j.input_source->>'document_id'=d.id::text WHERE j.status='completed' ORDER BY d.id",
    )
  ).rows;
}
async function reject(action, codes) {
  await f.db.exec("SAVEPOINT expected_denial");
  try {
    await assert.rejects(action(), (e) => codes.includes(e.code));
  } finally {
    await f.db.exec("ROLLBACK TO SAVEPOINT expected_denial; RELEASE SAVEPOINT expected_denial");
  }
}
for (const scenario of ["clean", "cancel", "expired", "lost response", "quarantine"]) {
  test("Retained rehearsal " + scenario, async () => {
    const baseline = await f.drainedApplyQuotaFixture({ global: 32, actor: 4, target: 2 });
    await f.db.exec("RESET ROLE");
    await f.db.query("DELETE FROM public.document_extractions WHERE document_id=$1", [
      baseline.document,
    ]);
    await f.as("", "service_role");
    await f.pauseOperation(true, 6);
    const before = await retained();
    assert.equal(before.length, 1);
    const previousObjects = await objects();
    const attempt = "00000000-0000-4000-8000-000000005002";
    const path = student + "/" + attempt + "-privacy-safe-document.txt";
    assert.ok(previousObjects.every((o) => o.name !== path));
    await f.db.exec("BEGIN");
    try {
      const closed = tables.map(() => "false");
      await fence(closed);
      await f.db.exec(
        "CREATE POLICY rehearsal_insert ON storage.objects AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (bucket_id IS DISTINCT FROM 'student-documents')",
      );
      await f.as("", "service_role");
      await f.pauseOperation(false, 7);
      const status = (
        await f.db.query("SELECT public.inspect_document_operation_drain() AS result")
      ).rows[0].result;
      assert.equal(status.paused, false);
      await f.as(actor);
      await reject(() => reserve(), ["23514", "42501"]);
      if (scenario !== "cancel") {
        const deadline =
          scenario === "expired"
            ? "clock_timestamp()-interval '1 second'"
            : "transaction_timestamp()+interval '10 minutes'";
        const valid = "clock_timestamp()<" + deadline;
        const common =
          "actor_id='" +
          actor +
          "' AND student_id='" +
          student +
          "' AND storage_path='" +
          path +
          "' AND review_context_sha256='" +
          review +
          "'";
        await fence([
          common +
            " AND id='" +
            attempt +
            "' AND claimed_content_sha256='" +
            hash +
            "' AND " +
            valid,
          "actor_id='" +
            actor +
            "' AND operation_kind='register' AND admitted_revision=8 AND " +
            valid,
          common +
            " AND attempt_id='" +
            attempt +
            "' AND content_sha256='" +
            hash +
            "' AND " +
            valid,
          "false",
        ]);
        await f.db.exec(
          "ALTER POLICY rehearsal_insert ON storage.objects WITH CHECK (bucket_id IS DISTINCT FROM 'student-documents' OR (auth.uid()='" +
            actor +
            "' AND owner_id='" +
            actor +
            "' AND name='" +
            path +
            "' AND " +
            valid +
            "))",
        );
        await f.as(actor);
        const intent = { id: attempt, hash, review };
        for (const patch of [
          { id: randomUUID() },
          { review: "a".repeat(64) },
          { hash: "b".repeat(64) },
        ])
          await reject(() => reserve({ ...intent, ...patch }), ["23514", "42501"]);
        await f.as(f.actors.educator);
        await reject(() => reserve(intent), ["23514", "42501"]);
        await f.as(actor);
        if (scenario === "expired") await reject(() => reserve(intent), ["23514", "42501"]);
        else {
          const client = {
            rpc: async (name, args) => {
              assert.equal(name, "reserve_document_upload");
              return {
                data: await reserve({
                  id: args._attempt_id,
                  student: args._student_id,
                  hash: args._claimed_content_sha256,
                  review: args._review_context_sha256,
                }),
                error: null,
              };
            },
          };
          const reservation = await reserveDocumentUploadIntent(client, actor, {
            ...input,
            attempt_id: attempt,
          });
          assert.equal(reservation.storage_path, path);
          assert.equal(reservation.review_context_sha256, review);
          await reject(() => reservedObject({ path, owner: f.actors.educator }), ["42501"]);
          await reservedObject({ path });
          if (scenario !== "lost response") {
            await f.as(actor, "service_role");
            const receipt = (
              await f.db.query(
                "SELECT public.claim_document_upload_registration_operation($1,$2,$3) receipt",
                [attempt, actor, review],
              )
            ).rows[0].receipt;
            await f.as(actor);
            const document = randomUUID();
            await f.db.query(
              "INSERT INTO public.documents(id,student_id,uploaded_by,title,storage_path,upload_attempt_id,upload_review_context_sha256,content_hash) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
              [document, student, actor, input.title, path, attempt, review, hash],
            );
            await f.completeQuotaAttempt(
              { attempt, actor, target: student, document, receipt, hash, path },
              scenario === "clean" ? "clean" : "infected",
            );
          }
        }
      }
      await f.as("", "service_role");
      await f.pauseOperation(true, 8);
      await f.db.exec(
        "RESET ROLE; ALTER POLICY rehearsal_insert ON storage.objects WITH CHECK (bucket_id IS DISTINCT FROM 'student-documents')",
      );
      await fence(closed);
      await f.as(actor);
      await reject(() => reserve(), ["23514"]);
      assert.deepEqual(await retained(), before);
      const currentObjects = await objects();
      assert.deepEqual(
        currentObjects.filter((o) => o.name !== path),
        previousObjects,
      );
      const added = currentObjects.filter((o) => o.name === path);
      assert.equal(added.length, ["cancel", "expired"].includes(scenario) ? 0 : 1);
      if (added.length) {
        assert.equal(added[0].owner_id, actor);
        assert.equal(added[0].bucket_id, "student-documents");
      }
      const row = (
        await f.db.query(
          "SELECT (SELECT count(*)::int FROM public.documents) docs,(SELECT count(*)::int FROM public.ai_jobs WHERE status='queued') jobs,(SELECT count(*)::int FROM public.document_operation_leases WHERE state<>'completed') unresolved,(SELECT paused FROM public.document_operation_control) paused",
        )
      ).rows[0];
      assert.deepEqual(row, {
        docs: ["clean", "quarantine"].includes(scenario) ? 2 : 1,

        jobs: scenario === "clean" ? 1 : 0,
        unresolved: scenario === "lost response" ? 1 : 0,
        paused: true,
      });
    } finally {
      await f.db.exec("ROLLBACK");
    }
    assert.deepEqual(await retained(), before);
    assert.deepEqual(await objects(), previousObjects);
  });
}

import { verifiedRead } from "../completed-sites.mjs";
const builder = "1f5b2923b62eead7f2b778e39ef241e614ab3ded",
  pair = [
    {
      hostname: "transitionforward-staging.caysi101.workers.dev",
      app_env: "staging",
      vite_app_env: "staging",
      supabase_project_ref: "qgrertkqbwanerqqemph",
      is_staging_target: true,
      is_production_target: false,
      is_production_project: false,
      is_production_hostname: false,
      stripe_mode: "sandbox",
      stripe_public_mode: "sandbox",
      stripe_server_mode: "sandbox",
      stripe_livemode: false,
      ai_gateway_configured: false,
      ai_runtime: "unconfigured",
      runtime_source_fingerprint:
        "04cccdf85e2c3cd85498405dc8a4316182a5f9bbb064eb57223c6d3c881a7ef3",
      runtime_source_file_count: 1285,
      runtime_source_fingerprint_schema: "transitionforward-runtime-source-v1",
      runtime_source_fingerprint_algorithm: "sha256",
      git_commit_sha: "1dc48ed9b455d73706fd595e3db18399dc80aea7",
      isolation: { ok: true, errors: [] },
    },
    {
      hostname: "gentle-forward-reach.lovable.app",
      app_env: "staging",
      vite_app_env: "staging",
      supabase_project_ref: "qgrertkqbwanerqqemph",
      is_staging_target: true,
      is_production_target: false,
      is_production_project: false,
      is_production_hostname: false,
      stripe_mode: "sandbox",
      stripe_public_mode: "sandbox",
      stripe_server_mode: "sandbox",
      stripe_livemode: false,
      ai_gateway_configured: true,
      ai_runtime: "lovable-managed",
      runtime_source_fingerprint:
        "04cccdf85e2c3cd85498405dc8a4316182a5f9bbb064eb57223c6d3c881a7ef3",
      runtime_source_file_count: 1285,
      runtime_source_fingerprint_schema: "transitionforward-runtime-source-v1",
      runtime_source_fingerprint_algorithm: "sha256",
      git_commit_sha: builder,
      isolation: { ok: true, errors: [] },
    },
  ];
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
  ...roles.flatMap((role) =>
    ["document_permissions", "document_extractions"].flatMap((table) =>
      ["unexpected-row", "server-error", "malformed"].map((f) => role + "-" + table + "-" + f),
    ),
  ),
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
    const checked = new Set();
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
      for (const table of ["document_permissions", "document_extractions"]) {
        if (u.pathname !== "/rest/v1/" + table) continue;
        assert.equal(init.method ?? "GET", "GET");
        assert.equal(u.search, "?select=id&document_id=eq." + doc + "&limit=1");
        const key = role + "-" + table;
        assert(!checked.has(key));
        checked.add(key);
        if (fault === key + "-unexpected-row") return Response.json([{ id: id() }]);
        if (fault === key + "-server-error") return Response.json([], { status: 500 });
        if (fault === key + "-malformed") return Response.json({});
        return Response.json([]);
      }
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
    let healthCalls = 0;
    const operation = verifiedRead(
      async (url, init) => {
        if (url.endsWith("/api/public/env-health")) {
          const data = pair[healthCalls++ % 2];
          assert.equal(new URL(url).hostname, data.hostname);
          return Response.json(data);
        }
        return request(url, init);
      },
      builder,
      (request) =>
        checkCompleted(
          {
            request,
            verifyEmptyRelated: true,
            password: "fake",
            key: "fake",
            progress: (r) => seen.push(r),
          },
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
        ),
    );
    if (fault === "none") {
      assert.equal(await operation, 7);
      assert.equal(healthCalls, 4);
      assert.equal(checked.size, 14);
      assert.deepEqual(seen, roles);
      assert.equal(downloads, 7);
      assert.equal(infos, 9);
    } else await assert.rejects(operation);
  });
}
for (let i = 0; i < 4; i++)
  for (const key of Object.keys(pair[i % 2]))
    test("invalid health " + i + " " + key, async () => {
      let n = 0,
        started = false;
      await assert.rejects(
        verifiedRead(
          async () => {
            const data = pair[n % 2];
            return Response.json(n++ === i ? { ...data, [key]: null } : data);
          },
          builder,
          async () => {
            started = true;
            return 7;
          },
        ),
      );
      assert.equal(started, i >= 2);
      assert.equal(n, i + 1);
    });
for (const value of [
  "dev",
  "a".repeat(40),
  "PENDING_VERIFIED_ISOLATED_BUILDER",
  "cf77521bc6753b5c11bfcfd9bc98705813020105",
  pair[0].git_commit_sha,
])
  test("reject builder " + value, async () => {
    let calls = 0;
    await assert.rejects(
      verifiedRead(
        () => {
          calls++;
        },
        value,
        () => {},
      ),
    );
    assert.equal(calls, 0);
  });
for (const [method, path] of [
  ["DELETE", "/rest/v1/documents"],
  ["POST", "/rest/v1/documents"],
  ["GET", "/rest/v1/rpc/unknown"],
  ["POST", "/rest/v1/rpc/reserve_document_upload"],
  ["GET", "/storage/v1/object/other"],
  ["PUT", "/storage/v1/object/student-documents/"],
  ["GET", "https://example.invalid/rest/v1/documents"],
])
  test("blocked " + method + " " + path, async () => {
    let n = 0;
    await assert.rejects(
      verifiedRead(
        async () => Response.json(pair[n++ % 2]),
        builder,
        async (request) => {
          await request(new URL(path, "https://qgrertkqbwanerqqemph.supabase.co"), {
            method,
            redirect: "error",
            cache: "no-store",
          });
          return 7;
        },
      ),
    );
    assert.equal(n, 2);
  });

for (const i of [0, 1])
  test("reject substituted commit identity on site " + i, async () => {
    let started = false,
      n = 0;
    await assert.rejects(
      verifiedRead(
        async () => {
          const j = n++;
          return Response.json(j === i ? { ...pair[j], git_commit_sha: "dev" } : pair[j]);
        },
        builder,
        () => {
          started = true;
          return 7;
        },
      ),
    );
    assert.equal(started, false);
  });

for (const phase of [0, 1, 2, 3]) {
  for (const drift of ["old release", "wrong builder", "dev label"]) {
    test(`reject ${drift} at health read ${phase + 1}`, async () => {
      let requests = 0;
      let inspections = 0;
      await assert.rejects(
        verifiedRead(
          async () => {
            const pos = requests++;
            const data = { ...pair[pos % 2] };
            if (pos === phase) {
              if (drift === "old release") {
                data.runtime_source_fingerprint =
                  "f00067f31d488619baeb6131f2b5f02cdec8b618b9f5c85b36e407937c3fc114";
              } else {
                data.git_commit_sha =
                  drift === "dev label" ? "dev" : pair[1 - (pos % 2)].git_commit_sha;
              }
            }
            return Response.json(data);
          },
          builder,
          async () => {
            inspections++;
            return 7;
          },
        ),
      );
      assert.equal(inspections, phase < 2 ? 0 : 1);
      assert.equal(requests, phase + 1);
    });
  }
}

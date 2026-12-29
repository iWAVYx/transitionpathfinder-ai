import "./recovery/completed-reader.test.mjs";
import "./registered-reader.test.mjs";
import "./resolve-registered.test.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { inspect } from "./retained-read.mjs";

const sample = JSON.parse(
  readFileSync("docs/production-readiness/proposals/document-storage-provider-probe-plan.json"),
).stage_a.payload.text;
const hash = (x) => createHash("sha256").update(x).digest("hex");
const hosts = {
  "transitionforward-staging.caysi101.workers.dev": "7e449bbc8b1d1ddf69d5ffb7d0f2a67a4b860158",
  "gentle-forward-reach.lovable.app": "e8af8b3d4b2682405d675fcce3ed330acb217c54",
};
const roles = ["parent", "student", "educator", "schooladmin", "districtadmin", "partner", "owner"];
for (const fault of [
  "none",
  "wrong-site",
  "wrong-owner",
  "wrong-hash",
  "wrong-version",
  "wrong-bytes",
  "lost-reply",
  "registered",
  "wrong-denial",
  "recovery",
  "reservation",
  "student-row",
  ...roles.slice(1),
]) {
  test("Retained upload inspection " + fault, async () => {
    const actor = randomUUID(),
      student = randomUUID(),
      id = randomUUID(),
      object = randomUUID(),
      version = randomUUID(),
      review = hash("fixture");
    const path = student + "/" + id + "-privacy-safe-document.txt";
    const pins = [
      hash([actor, student, id, review].join("|")),
      hash([actor, student, id, review, object, version].join("|")),
    ];
    let role,
      downloads = 0,
      infos = 0;
    const stages = [],
      requests = [];
    const fake = async (url, init) => {
      const { hostname, pathname } = new URL(url);
      requests.push([hostname, pathname, init.method || "GET", init.redirect]);
      if (hosts[hostname])
        return Response.json({
          hostname,
          git_commit_sha: hosts[hostname],
          runtime_source_fingerprint:
            "8afe4aef6918185f914412470e3788afd52399d753847c21142b3ff42e0591fc",
          runtime_source_file_count: 1283,
          is_staging_target: true,
          is_production_target: fault === "wrong-site",
          is_production_project: false,
          is_production_hostname: false,
          supabase_project_ref: "qgrertkqbwanerqqemph",
          app_env: "staging",
          vite_app_env: "staging",
          stripe_mode: "sandbox",
          stripe_livemode: false,
          isolation: { ok: true, errors: [] },
        });
      if (pathname === "/auth/v1/token") {
        const email = JSON.parse(init.body).email;
        role = email.split("@")[0].split(".")[1];
        return Response.json({
          user: { email, id: role === "parent" && fault !== "wrong-owner" ? actor : randomUUID() },
          access_token: role,
        });
      }
      const parent = role === "parent";
      if (pathname === "/rest/v1/students")
        return Response.json(parent || fault === "student-row" ? [{ id: student }] : []);
      if (pathname === "/rest/v1/document_upload_attempts")
        return Response.json(
          parent || fault === "reservation"
            ? [
                {
                  id,
                  review_context_sha256: review,
                  storage_path: path,
                  claimed_content_sha256: fault === "wrong-hash" ? "bad" : hash(sample),
                  state: "reserved",
                  registered_document_id: null,
                },
              ]
            : [],
        );
      if (pathname === "/rest/v1/documents")
        return Response.json(fault === "registered" ? [{ id }] : []);
      if (pathname === "/rest/v1/rpc/read_document_upload_recovery")
        return fault === "recovery"
          ? Response.json({})
          : Response.json({ code: "42501" }, { status: 403 });
      if (pathname === "/storage/v1/object/info/student-documents/" + path) {
        infos++;
        if (parent || fault === role)
          return Response.json({
            name: path,
            id: object,
            bucket_id: "student-documents",
            size: 135,
            version: fault === "wrong-version" && infos === 2 ? "changed" : version,
          });
        return Response.json(
          { message: fault === "wrong-denial" ? "bad input" : "Object not found" },
          { status: 400 },
        );
      }
      if (pathname === "/storage/v1/object/student-documents/" + path) {
        downloads++;
        if (fault === "lost-reply") throw Error("private");
        return new Response(fault === "wrong-bytes" ? "x".repeat(135) : sample);
      }
      throw Error("Unexpected request");
    };
    const run = inspect(fake, "fake", "fake", (s) => stages.push(s), pins);
    if (fault === "none") {
      await run;
      assert.equal(infos, 8);
      assert.equal(downloads, 1);
      assert.deepEqual(
        stages.filter((s) => s.endsWith(" verified")).sort(),
        roles.map((r) => r + " verified").sort(),
      );
    } else {
      await assert.rejects(run);
      const stoppedAt = {
        "wrong-site": "staging identity",
        "wrong-owner": "parent student and reservation",
        "wrong-hash": "parent student and reservation",
        "wrong-version": "parent fictional byte comparison",
        "wrong-bytes": "parent fictional byte comparison",
        "lost-reply": "parent fictional byte comparison",
        registered: "parent unregistered recovery",
        "wrong-denial": "educator file access",
        recovery: "parent unregistered recovery",
        reservation: "educator student and reservation",
        "student-row": "educator student and reservation",
      };
      assert.equal(stages.at(-1), stoppedAt[fault] ?? fault + " file access");
    }
    assert(downloads <= 1);
    if (fault === "wrong-site") assert.equal(requests.length, 1);
    for (const [host, path, method, redirect] of requests) {
      assert(hosts[host] || host === "qgrertkqbwanerqqemph.supabase.co");
      assert.equal(redirect, "error");
      assert(
        method === "GET" ||
          (method === "POST" &&
            ["/auth/v1/token", "/rest/v1/rpc/read_document_upload_recovery"].includes(path)),
      );
    }
    for (const value of [actor, student, id, object, version, review, sample])
      assert(!stages.join("").includes(value));
  });
}

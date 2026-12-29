import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { base, ref, sites, checkSites, permitted, mark, snapshot } from "./boundary.mjs";

const now = 1760000000000;
const env = {
  GITHUB_ACTIONS: "true",
  GITHUB_REPOSITORY: "iWAVYx/transitionpathfinder-ai",
  GITHUB_REF: "refs/heads/codex/ppt-output-quality-print",
  GITHUB_EVENT_NAME: "push",
  GITHUB_RUN_ATTEMPT: "1",
  BACKEND: base,
};
const permit = {
  project: ref,
  source: "6360642d69bdba6fde28823e7dbcece558be852c348d2cf9eba3426cef8c83ee",
  worker: "c71d4b7ea855b5c827dc6da737c57392608b483bcb045a71cfbc87699b12e905",
  mode: "one-scan-register-only",
  cloudflare: "a855062ad716fa42405869eadbf63cb475412e60",
  lovable: "7d659065c6419007d2f431f87fa01707f3b37f9c",
  lovableBuild: "dev",
  receipt: "c".repeat(64),
  guards: "d".repeat(32),
  until: now + 900000,
};
test("shortens the recovery window to ten minutes", () =>
  assert.equal(permitted(env, permit, now), now + 600000));
for (const k of Object.keys(env))
  test("rejects wrong " + k, () =>
    assert.throws(() => permitted({ ...env, [k]: "unexpected" }, permit, now)),
  );
for (const k of Object.keys(permit))
  test("requires approved " + k, () =>
    assert.throws(() => permitted(env, { ...permit, [k]: null }, now)),
  );
for (const delta of [-1, 0, 3600001])
  test("rejects invalid expiry " + delta, () =>
    assert.throws(() => permitted(env, { ...permit, until: now + delta }, now)),
  );
const fake =
  (patch = {}, target = sites[1]) =>
  async (url) => {
    const hostname = new URL(url).hostname;
    assert(sites.includes(hostname));
    return Response.json({
      hostname,
      git_commit_sha: hostname === sites[0] ? permit.cloudflare : permit.lovableBuild,
      runtime_source_fingerprint_schema: "transitionforward-runtime-source-v1",
      runtime_source_fingerprint_algorithm: "sha256",
      ai_gateway_configured: hostname === sites[1],
      ai_runtime: hostname === sites[1] ? "lovable-managed" : "unconfigured",
      stripe_public_mode: "sandbox",
      stripe_server_mode: "sandbox",
      runtime_source_fingerprint: permit.source,
      runtime_source_file_count: 1283,
      supabase_project_ref: ref,
      is_staging_target: true,
      is_production_target: false,
      is_production_hostname: false,
      is_production_project: false,
      app_env: "staging",
      vite_app_env: "staging",
      stripe_mode: "sandbox",
      stripe_livemode: false,
      isolation: { ok: true, errors: [] },
      ...(hostname === target ? patch : {}),
    });
  };
test("accepts only the two matching sites", () => checkSites(fake(), permit));
for (const [name, value] of Object.entries({
  runtime_source_fingerprint_schema: "unknown",
  runtime_source_fingerprint_algorithm: "unknown",
  ai_runtime: "unconfigured",
  ai_gateway_configured: false,
  stripe_public_mode: "live",
  stripe_server_mode: "unknown",
  git_commit_sha: permit.cloudflare,
  hostname: "localhost",
  runtime_source_fingerprint: "different",
  runtime_source_file_count: 1282,
  supabase_project_ref: "other",
  is_production_target: true,
  is_production_hostname: true,
  is_production_project: true,
  app_env: "production",
  is_staging_target: false,
  stripe_livemode: true,
  stripe_mode: "unknown",
  isolation: { ok: false, errors: [] },
}))
  test("second site must match " + name, () =>
    assert.rejects(checkSites(fake({ [name]: value }), permit)),
  );
for (const rows of [[], [{}], [{}, {}], [{ fingerprint: permit.receipt, guards: permit.guards }]]) {
  test(
    "rejects missing, extra or mismatched held state " + JSON.stringify(rows).length,
    async () => {
      await assert.rejects(snapshot({ query: async () => ({ rows }) }, permit));
    },
  );
}
test("one receipt per upload across new processes, rotated leases and lost responses", async () => {
  const recorded = new Set();
  const db = () => ({
    query: async (q, [id]) => {
      assert.match(q, /on conflict\(id\) do nothing/i);
      if (recorded.has(id)) return { rowCount: 0, rows: [] };
      recorded.add(id);
      throw Error("lost acknowledgment");
    },
  });
  const attempt = randomUUID();
  await assert.rejects(mark(db(), { attempt }));
  assert.equal(await mark(db(), { attempt, receipt: randomUUID() }), false);
  assert.equal(recorded.size, 1);
});
test("runner cannot open processing or submit an AI job", () => {
  const source = ["boundary", "recover", "main"]
    .map((name) => readFileSync(new URL("./" + name + ".mjs", import.meta.url), "utf8"))
    .join("\n");
  assert.doesNotMatch(
    source,
    /set_document_operation_pause|claim_admitted_document_summary|drop constraint|alter policy|X-Document-Summary-Job|from\s+["']child_process/i,
  );
  assert.match(source, /confirmWorker\(/);
  assert.match(source, /on conflict\(id\) do nothing/);
});

test("a native Lovable commit needs a permit for that exact build label", async () => {
  const native = { ...permit, lovableBuild: permit.lovable };
  await checkSites(fake({ git_commit_sha: permit.lovable }), native);
  await assert.rejects(checkSites(fake(), native));
  await assert.rejects(checkSites(fake({ git_commit_sha: permit.lovable }), permit));
});
for (const key of ["cloudflare", "lovable", "lovableBuild"]) {
  test("cannot substitute another revision for " + key, () => {
    const wrong = { ...permit, [key]: "a".repeat(40) };
    assert.throws(() => permitted(env, wrong, now));
  });
}
for (const patch of [
  { git_commit_sha: "dev" },
  { git_commit_sha: permit.lovable },
  { runtime_source_fingerprint: "a".repeat(64) },
  { ai_runtime: "lovable-managed" },
  { isolation: { ok: true, errors: "" } },
]) {
  test("rejects Cloudflare drift in " + Object.keys(patch)[0], () =>
    assert.rejects(checkSites(fake(patch, sites[0]), permit)));
}

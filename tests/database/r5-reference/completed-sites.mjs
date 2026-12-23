import assert from "node:assert/strict";
const head = "85b947d5b97216cb9c7bd3c0aa43e91c8e1dd3cc";
const fingerprint = "f00067f31d488619baeb6131f2b5f02cdec8b618b9f5c85b36e407937c3fc114";
const hosts = [
  "transitionforward-staging.caysi101.workers.dev",
  "gentle-forward-reach.lovable.app",
];
// Lovable reports a build label separately from the independently checked Git revision.
const reviewedBuilder = "561453987242e6abe8690ff50d7868e7a55b264f";
function expected(i) {
  return {
    hostname: hosts[i],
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
    ai_gateway_configured: i === 1,
    ai_runtime: i === 1 ? "lovable-managed" : "unconfigured",
    runtime_source_fingerprint: fingerprint,
    runtime_source_file_count: 1285,
    runtime_source_fingerprint_schema: "transitionforward-runtime-source-v1",
    runtime_source_fingerprint_algorithm: "sha256",
    git_commit_sha: i === 0 ? head : "dev",
    isolation: { ok: true, errors: [] },
  };
}
function verify(i, data) {
  const health = expected(i);

  for (const [k, v] of Object.entries(health)) assert.deepEqual(data[k], v, k);
  return health;
}
export async function verifiedRead(send, builder, inspect) {
  assert.equal(builder, reviewedBuilder);
  async function health() {
    for (const [i, h] of hosts.entries()) {
      const res = await send("https://" + h + "/api/public/env-health", {
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(15000),
      });
      assert.equal(res.status, 200);
      verify(i, await res.json());
    }
  }
  await health();
  const count = await inspect((url, opts) => {
    const u = new URL(url),
      method = opts.method ?? "GET";
    assert.equal(u.origin, "https://qgrertkqbwanerqqemph.supabase.co");
    assert(
      !u.username &&
        !u.password &&
        !u.hash &&
        opts.redirect === "error" &&
        opts.cache === "no-store",
    );
    if (method === "POST") {
      assert(
        [
          "/auth/v1/token?grant_type=password",
          "/rest/v1/rpc/read_document_upload_recovery",
        ].includes(u.pathname + u.search),
      );
    } else {
      assert.equal(method, "GET");
      assert(
        /^\/rest\/v1\/(students|document_upload_attempts|documents|ai_jobs|document_permissions|document_extractions)$/.test(
          u.pathname,
        ) ||
          /^\/storage\/v1\/object\/(info\/)?student-documents\/[0-9a-f-]{36}\/[0-9a-f-]{36}-privacy-safe-document\.txt$/.test(
            u.pathname,
          ),
      );
    }
    return send(url, opts);
  });
  assert.equal(count, 7);
  await health();
  return count;
}

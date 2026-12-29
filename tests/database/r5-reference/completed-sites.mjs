import assert from "node:assert/strict";
const head = "1dc48ed9b455d73706fd595e3db18399dc80aea7";
const fingerprint = "04cccdf85e2c3cd85498405dc8a4316182a5f9bbb064eb57223c6d3c881a7ef3";
const hosts = [
  "transitionforward-staging.caysi101.workers.dev",
  "gentle-forward-reach.lovable.app",
];
// Require the exact isolated builder revision on both health reads.
const reviewedBuilder = "1f5b2923b62eead7f2b778e39ef241e614ab3ded";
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
    git_commit_sha: i === 0 ? head : reviewedBuilder,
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
  await checkPublishedPair(send);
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
  await checkPublishedPair(send);
  return count;
}

export async function checkPublishedPair(send) {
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

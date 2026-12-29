import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
assert.equal(process.argv.length, 2);
const sites = [
  "transitionforward-staging.caysi101.workers.dev",
  "gentle-forward-reach.lovable.app",
];
function get(host, path) {
  const raw = execFileSync(
    "curl",
    [
      "-q",
      "--silent",
      "--show-error",
      "--max-time",
      "20",
      "--max-filesize",
      "65536",
      "-H",
      "Cache-Control: no-cache",
      "-i",
      "https://" + host + path,
    ],
    { encoding: "utf8" },
  );
  const parts = raw.split("\r\n\r\n");
  const headers = parts.at(-2);
  assert.ok(headers);
  return { status: Number(headers.split(" ")[1]), headers, body: parts.at(-1) };
}
for (const [i, host] of sites.entries()) {
  const health = get(host, "/api/public/env-health");
  assert.equal(health.status, 200);
  const h = JSON.parse(health.body);
  const fields = {
    hostname: host,
    app_env: "staging",
    vite_app_env: "staging",
    supabase_project_ref: "qgrertkqbwanerqqemph",
    is_production_project: false,
    is_production_hostname: false,
    is_production_target: false,
    is_staging_target: true,
    stripe_mode: "sandbox",
    stripe_public_mode: "sandbox",
    stripe_server_mode: "sandbox",
    stripe_livemode: false,
    runtime_source_file_count: 1283,
    runtime_source_fingerprint: "9473a96de66f227a6801d87cd878ecbf117e3ed8b07e200803de292fb5435ae3",
  };
  if (i === 1) fields.git_commit_sha = "522d305d4805a197638d3aafa6b72bc1f330e74c";
  if (i === 0) fields.git_commit_sha = "0ceb74beca7a35bca07507ad9089e349fe59c3e6";
  for (const [k, v] of Object.entries(fields)) assert.ok(h[k] === v, k);
  assert.ok(h.isolation?.ok === true && h.isolation.errors?.length === 0);
  const paths = ["/dashboard", "/owner", "/demo", "/api/public/env-health?probe=paused"];
  for (const path of paths) {
    const r = get(host, path);
    assert.equal(r.status, 503);
    assert.match(r.headers, /^x-transitionforward-staging:\s*paused\s*$/im);
    assert.match(r.headers, /^cache-control:.*\bno-store\b/im);
    assert.ok(r.body.startsWith("TransitionForward staging is temporarily paused"));
  }
  console.log(
    JSON.stringify({
      at: new Date(),
      host,
      mode: "paused",
      isolation: true,
      pausedRoutes: paths.length,
    }),
  );
}

// Read-only preflight. No credentials, optional targets, writes or retries.
import {pathToFileURL} from "node:url";
import {source} from "./pr211-versioned-package.mjs";
import {verify} from "./pr211-release-package.mjs";

const hosts = ["transitionforward-staging.caysi101.workers.dev", "gentle-forward-reach.lovable.app"];

export async function inspectWebsites(send = fetch) {
  verify(source);
  const expected = source.website;
  const sites = await Promise.all(hosts.map(async hostname => {
    const url = "https://" + hostname + "/api/public/env-health";
    try {
      const signal = AbortSignal.timeout(15000);
      const response = await send(url, {method:"GET", redirect:"error", credentials:"omit", cache:"no-store", signal});
      if (response.status !== 200 || response.redirected || response.url !== url) throw Error();
      const h = await response.json();
      signal.throwIfAborted();
      const isolated = h.hostname === hostname && h.app_env === "staging" && h.vite_app_env === "staging" &&
        h.supabase_project_ref === "qgrertkqbwanerqqemph" && h.is_staging_target === true &&
        h.is_production_target === false && h.is_production_project === false && h.is_production_hostname === false &&
        h.stripe_mode === "sandbox" && h.stripe_public_mode === "sandbox" && h.stripe_server_mode === "sandbox" &&
        h.stripe_livemode === false && h.isolation?.ok === true &&
        Array.isArray(h.isolation.errors) && h.isolation.errors.length === 0;
      const matches = h.runtime_source_fingerprint_schema === expected.schema &&
        h.runtime_source_fingerprint_algorithm === expected.algorithm &&
        h.runtime_source_fingerprint === expected.fingerprint && h.runtime_source_file_count === expected.fileCount;
      return {hostname, isolated, matches};
    } catch {
      return {hostname, isolated:false, matches:false, unavailable:true};
    }
  }));
  return {sites, websitesVerified:sites.every(s => s.isolated && s.matches)};
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  if (process.argv.length !== 2) throw Error("No target overrides allowed");
  const result = await inspectWebsites();
  console.log(JSON.stringify(result));
  if (!result.websitesVerified) process.exitCode = 1;
}

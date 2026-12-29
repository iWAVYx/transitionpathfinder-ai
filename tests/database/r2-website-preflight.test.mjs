import test from "node:test";
import assert from "node:assert/strict";
import {inspectWebsites} from "./r2-website-preflight.mjs";
import {source} from "./pr211-versioned-package.mjs";

const website = source.website;
const health = {
  app_env:"staging", vite_app_env:"staging", supabase_project_ref:"qgrertkqbwanerqqemph",
  is_staging_target:true, is_production_target:false, is_production_project:false, is_production_hostname:false,
  stripe_mode:"sandbox", stripe_server_mode:"sandbox", stripe_public_mode:"sandbox", stripe_livemode:false,
  isolation:{ok:true,errors:[]}, runtime_source_fingerprint_schema:website.schema,
  runtime_source_fingerprint_algorithm:website.algorithm, runtime_source_fingerprint:website.fingerprint,
  runtime_source_file_count:website.fileCount
};
for (const [name,change] of Object.entries({
  matched:{}, stale:{runtime_source_fingerprint:"0".repeat(64)}, count:{runtime_source_file_count:1190},
  alias:{hostname:"preview.invalid"}, project:{supabase_project_ref:"other"}, live:{stripe_livemode:true},
  ambiguous:{is_production_target:null}, payment:{stripe_server_mode:"unknown"},
  errors:{isolation:{ok:true,errors:["PRIVATE"]}}, redirect:{}, unavailable:{}, lost:{}, malformed:{}
})) test("two stable staging sites with " + name, async () => {
  const calls=[];
  const result = await inspectWebsites(async (url,options) => {
    calls.push({url,options});
    const hostname=new URL(url).hostname;
    const affected=hostname.includes("lovable") || name==="stale";
    if (affected && name==="lost") throw Error("PRIVATE");
    return {url,status:affected && name==="unavailable"?503:200,redirected:affected && name==="redirect",
      json:async()=>affected && name==="malformed"?null:{hostname,...health,...(affected?change:{})}};
  });
  assert.deepEqual(calls.map(c=>c.url),[
    "https://transitionforward-staging.caysi101.workers.dev/api/public/env-health",
    "https://gentle-forward-reach.lovable.app/api/public/env-health"]);
  for (const {options} of calls) {
    const {signal,...rest}=options;
    assert.ok(signal instanceof AbortSignal);
    assert.deepEqual(rest,{method:"GET",redirect:"error",credentials:"omit",cache:"no-store"});
  }
  assert.equal(result.websitesVerified,name==="matched");
  assert.doesNotMatch(JSON.stringify(result),/PRIVATE/);
});

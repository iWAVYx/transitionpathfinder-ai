import { readFileSync,writeFileSync,mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
const temp=mkdtempSync(join(tmpdir(),"tf211-worker-"));
const dir=join(temp,"worker");
const prefix="tests/database/r5-reference/";
execFileSync(process.execPath,[prefix+"staging-worker.mjs",dir],{stdio:"inherit"});
const suite=readFileSync("tests/edge/ai-job-processor.test.ts","utf8")
  .replaceAll('"../../', '"'+pathToFileURL(resolve(".")).href+'/')
  .replace(pathToFileURL(resolve("supabase/functions/ai-job-processor/index.ts")).href+"?isolated",pathToFileURL(join(dir,"index.ts")).href);
if(!suite.includes(pathToFileURL(join(dir,"index.ts")).href))throw Error("Missing isolated worker import");
const test=join(temp,"review.test.ts");
writeFileSync(test,suite+readFileSync(prefix+"staging-edge-tests.ts.inc","utf8"));
execFileSync("deno",["test","--cached-only","--no-config","--frozen","--lock=tests/database/r34-worker-review.lock","--node-modules-dir=none","--allow-env=SUPABASE_URL,SUPABASE_SERVICE_ROLE_KEY,LOVABLE_API_KEY,SUPABASE_SECRET_KEYS",test],{stdio:"inherit"});

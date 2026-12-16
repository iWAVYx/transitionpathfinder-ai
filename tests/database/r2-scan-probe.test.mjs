import test from "node:test";
import assert from "node:assert/strict";
import {probe} from "./r2-scan-probe.mjs";
import {readFileSync} from "node:fs";
process.env.CLOUDMERSIVE_API_KEY="fictional";
const original=globalThis.fetch;
const negatives={
  "ContainsExecutable": false,
  "ContainsInvalidFile": false,
  "ContainsScript": false,
  "ContainsPasswordProtectedFile": false,
  "ContainsRestrictedFileFormat": false,
  "ContainsMacros": false,
  "ContainsXmlExternalEntities": false,
  "ContainsInsecureDeserialization": false,
  "ContainsHtml": false,
  "ContainsUnsafeArchive": false,
  "ContainsOleEmbeddedObject": false,
  "ContainsUnwantedAction": false
};
for(const [name,body,shape,passed] of [
  ["clean",{CleanResult:true,FoundViruses:[]},"empty",true],
  ["missing",{CleanResult:true},"absent",false],
  ["complete null",{...negatives,CleanResult:true,FoundViruses:null},"null",true],
  ["blocked null",{...negatives,CleanResult:true,FoundViruses:null,ContainsScript:true},"null",false],
  ["invalid null",{...negatives,CleanResult:true,FoundViruses:null,ContainsMacros:"false"},"null",false],
  ["null",{CleanResult:true,FoundViruses:null},"null",false],
  ["blocked",{CleanResult:true,FoundViruses:[],ContainsMacros:true},"empty",false],
  ["threat",{CleanResult:false,FoundViruses:[{VirusName:"PRIVATE"}]},"nonempty",false],
  ["malformed",{CleanResult:true,FoundViruses:"PRIVATE"},"invalid",false],
  ["unconfirmed",null,"unknown",false],
])test("isolated provider probe "+name,async()=>{
  let count=0;
  const result=await probe(async()=>{
    count++;
    if(!body)throw Error("PRIVATE");
    return Response.json(body);
  });
  assert.equal(count,1);
  assert.equal(result.passed,passed);
  assert.equal(result.shape,shape);
  assert.doesNotMatch(JSON.stringify(result),/PRIVATE|fictional/i);
  assert.equal(globalThis.fetch,original);
});
test("the protected scan has no retry, database, artifact or deployment steps",()=>{
  const workflow=readFileSync(".github/workflows/pr211-scanner-check.yml","utf8");
  assert.match(workflow,/environment: staging/);
  assert.match(workflow,/github.run_attempt == 1/);
  assert.deepEqual(workflow.match(/secrets\.[A-Z_]+/g),["secrets.STAGING_CLOUDMERSIVE_API_KEY"]);
  assert.doesNotMatch(workflow,/upload-artifact|supabase|production|deploy|workflow_dispatch|pull_request/i);
});

test("standalone execution refuses a missing staging approval context",async()=>{
  const {spawnSync}=await import("node:child_process");
  const r=spawnSync(process.execPath,["--experimental-strip-types","tests/database/r2-scan-probe.mjs"],{env:{},encoding:"utf8"});
  assert.equal(r.status,1);
  assert.match(r.stderr,/Protected staging job required/);
});

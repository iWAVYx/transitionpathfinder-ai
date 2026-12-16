import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync,rmSync,writeFileSync,symlinkSync} from "node:fs";
import {join} from "node:path";
import {prepareBundle,verifyBundle} from "./r2-staging-bundle.mjs";

test("Offline staging review binds the website, worker and all ordered SQL",async t=>{
  const dir=prepareBundle();
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const result=verifyBundle(dir);
  assert.deepEqual([result.website,result.worker,result.sql],[1283,4,83]);
  for (const [name,path] of Object.entries({
    worker:"worker/supabase/functions/ai-job-processor/index.ts",
    scanner:"website/src/lib/document-av-scan.server.ts",
    profile:"database/staging.json",ledger:"database/review.json",authority:"bundle.json"
  })) await t.test("reject changed "+name,()=>{
    const f=join(dir,path),original=readFileSync(f);
    try {
      writeFileSync(f,name==="authority"?JSON.stringify({...JSON.parse(original),hosted_authorized:true}):"changed");
      assert.throws(()=>verifyBundle(dir));
    } finally {writeFileSync(f,original);}
  });
  for(const path of ["website/.env","worker/supabase/config.toml","worker/extra.ts"])await t.test("reject "+path,()=>{
    const f=join(dir,path);
    try {writeFileSync(f,"fictional",{flag:"wx"});assert.throws(()=>verifyBundle(dir));}
    finally {rmSync(f,{force:true});}
  });
  const link=join(dir,"worker","linked");
  symlinkSync("supabase",link);
  assert.throws(()=>verifyBundle(dir),/No links/);
});

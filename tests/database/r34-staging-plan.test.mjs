import {test} from "node:test";
import assert from "node:assert/strict";
import {pathToFileURL} from "node:url";
import {source,read} from "./pr211-versioned-package.mjs";
import {stagingRows} from "./r3-staging-profile.mjs";
import {verifyOrdinarySnapshot,verifySessions,verifyBoundary,verifyPlan,plan} from "./r34-staging-plan.mjs";
const {PGlite}=await import(process.env.PATHWAY_HISTORY_PGLITE_MODULE
  ? pathToFileURL(process.env.PATHWAY_HISTORY_PGLITE_MODULE).href : "@electric-sql/pglite");
const rows=stagingRows();
const inspect=read("tests/database/r34-staging-receipt.sql");

test("Review transitions match all 83 staged entries and keep Apply together",()=>{
  verifyPlan();
  const p=plan();
  assert.equal(p.hosted_authorized,false);
  assert.equal(p.ready_for_cutover,false);
  assert.equal(p.transitions.length,11);
  assert.deepEqual(p.transitions.flatMap(({first,last,executor})=>
    Array.from({length:last-first+1},(_,i)=>[first+i,executor])),rows.map((r,i)=>[i+1,r.executor]));
  assert.equal(rows[p.atomic_apply-1].paths.length,4);
  assert.equal(p.extraction_preflight_before,35);
  assert.deepEqual(p.limits,[32,4,2]);
  assert.equal(p.paused,true);
});

test("Disposable ledger receipts and interrupted rollout",async t=>{
  const db=new PGlite();
  const table="supabase_migrations.schema_migrations";
  const select=async()=>{
    const results=await db.exec(inspect);
    const r=results.flatMap(x=>x.rows)[0].receipt;
    assert.equal(r.server,(await db.query("SHOW server_version_num")).rows[0].server_version_num);
    // PGlite is a different patch build. Only the synthetic comparator input
    // uses the expected label. The query itself must return the actual server.
    return {...r,server:"170006"};
  };
  const session=async role=>{
    await db.exec("RESET ROLE; RESET SESSION AUTHORIZATION;" +
      (role==="postgres"?"SET SESSION AUTHORIZATION postgres;":"SET SESSION AUTHORIZATION supabase_admin;")+
      (role==="admin_as_postgres"?"SET ROLE postgres;":""));
  };
  const insert=async r=>db.query("INSERT INTO "+table+" VALUES ($1,$2,ARRAY[$3::text])",[r.version,r.name,r.sql]);
  try {
    await db.exec("CREATE ROLE supabase_admin SUPERUSER; CREATE SCHEMA supabase_migrations; CREATE TABLE "+table+
      "(version text PRIMARY KEY,name text,statements text[])");
    for(const {version} of source.canonical.slice(0,210)) {
      await db.query("INSERT INTO "+table+" VALUES ($1,'private',CASE WHEN $2 THEN NULL ELSE ARRAY['Fictional history'] END)",
        [version,source.prefix.missing_statement_text.includes(version)]);
    }
    const frozen=await select();
    // This fixture account is a superuser. Simulate only the restricted
    // receipt here. The actual non-superuser replay is recorded separately.
    const standard={...frozen,ordinary:true};
    const {flags}=JSON.parse(read("docs/production-readiness/evidence/r34-storage-permissions-2026-12-16.json"));
    const proof=JSON.parse(read("docs/production-readiness/evidence/r34-managed-restore-2026-12-16.json"));
    const freeze=(f,c=proof.baseline_catalog)=>verifyOrdinarySnapshot("freeze",standard,standard,c,f);
    assert.equal(freeze(flags).hosted_authorized,false);
    for(const key of Object.keys(flags)) await t.test("stop on changed "+key,()=>{
      assert.throws(()=>freeze({...flags,[key]:!flags[key]}));
      const partial={...flags};
      delete partial[key];
      assert.throws(()=>freeze(partial));
    });
    assert.throws(()=>freeze(flags,proof.singleRoleProof.catalog));
    assert.throws(()=>verifyBoundary(frozen,frozen,0,"before","ordinary"));
    assert.throws(()=>verifyBoundary(standard,standard,0,"before","other"));
    assert.doesNotMatch(JSON.stringify(frozen),/private|Fictional history/);
    await session("supabase_admin");
    const admin=await select();
    await session("admin_as_postgres");
    const delegated=await select();
    assert.equal(verifySessions(frozen,admin,delegated).sessionChecks,3);
    for (const [label,a,b] of [
      ["ordinary session reused",frozen,delegated],["admin reused",admin,admin],
      ["lost grant",admin,{...delegated,ledger_access:false}],
      ["different history",{...admin,prefix:"0".repeat(64)},delegated]
    ]) await t.test(String(label),()=>assert.throws(()=>verifySessions(frozen,a,b)));
    for(const [i,row] of rows.entries()) {
      await session(row.executor);
      const before=await select();
      verifyBoundary(frozen,before,i,"before");
      verifyBoundary(standard,{...before,ordinary:true,role:"postgres"},i,"before","ordinary");
      if (row.executor!=="postgres") assert.throws(()=>verifyBoundary(standard,{...before,ordinary:true},i,"before","ordinary"));
      if ([0,35,82].includes(i)) {
        await db.exec("BEGIN");
        await insert(row);
        await db.exec("ROLLBACK");
        assert.deepEqual(await select(),before);
        assert.throws(()=>verifyBoundary(frozen,before,i+1,"after"));
      }
      await insert(row);
      const after=await select();
      verifyBoundary(frozen,after,i+1,"after");
      verifyBoundary(standard,{...after,ordinary:true,role:"postgres"},i+1,"after","ordinary");
      assert.throws(()=>verifyBoundary(standard,{...after,role:"postgres",ordinary:false},i+1,"after","ordinary"));
      assert.throws(()=>verifyBoundary(frozen,after,i,"before"));
      if (i<82 && rows[i+1].executor!==row.executor)
        assert.throws(()=>verifyBoundary(frozen,after,i+1,"before"));
    }
    const final=await select();
    assert.equal(final.total,293);
    const installed=(c)=>verifyOrdinarySnapshot("installed",standard,{...final,ordinary:true},c);
    assert.equal(installed(proof.singleRoleProof.catalog).ledgerEntries,293);
    assert.throws(()=>installed(proof.baseline_catalog));
    for(let i=0;i<6;i++)await t.test("reject catalog mismatch "+i,()=>{
      assert.throws(()=>freeze(flags,proof.baseline_catalog.with(i,"drift")));
      assert.throws(()=>installed(proof.singleRoleProof.catalog.with(i,"drift")));
    });
    for(const [key,value] of Object.entries({ledger_access:false,role:"unverified",server:"150008",versions:"",missing:[],total:292}))
      await t.test("refuse unexpected "+key,()=>assert.throws(()=>verifyBoundary(frozen,{...final,[key]:value},83,"after")));
    for(const [label,change] of Object.entries({
      history:"UPDATE "+table+" SET name='changed' WHERE version=(SELECT min(version) FROM "+table+")",
      name:"UPDATE "+table+" SET name='changed' WHERE version=(SELECT max(version) FROM "+table+")",
      bytes:"UPDATE "+table+" SET statements[1]=statements[1]||' ' WHERE version=(SELECT max(version) FROM "+table+")",
      split:"UPDATE "+table+" SET statements[2]='extra' WHERE version=(SELECT max(version) FROM "+table+")",
      missing:"DELETE FROM "+table+" WHERE version=(SELECT max(version) FROM "+table+")",
      extra:"INSERT INTO "+table+" VALUES ('20991231000000','unexpected',NULL)"
    })) await t.test("reject changed ledger "+label,async()=>{
      await db.exec(change);
      const changed=await select();
      assert.throws(()=>verifyBoundary(frozen,changed,83,"after"));
      if(label==="extra") await db.exec("DELETE FROM "+table+" WHERE version='20991231000000'");
      if(label==="history") await db.exec("UPDATE "+table+" SET name='private' WHERE name='changed'");
      else {
        await db.query("DELETE FROM "+table+" WHERE version=$1",[rows.at(-1).version]);
        await insert(rows.at(-1));
      }
      assert.deepEqual(await select(),final);
    });
  } finally { await db.close(); }
});

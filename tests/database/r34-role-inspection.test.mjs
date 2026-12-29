import {test} from "node:test";
import assert from "node:assert/strict";
import {pathToFileURL} from "node:url";
import {read,source,sha} from "./pr211-versioned-package.mjs";
const {PGlite}=await import(process.env.PATHWAY_HISTORY_PGLITE_MODULE
  ? pathToFileURL(process.env.PATHWAY_HISTORY_PGLITE_MODULE).href : "@electric-sql/pglite");
const query=read("tests/database/r34-role-inspection.sql");
test("One protected read-only staging inspection with fixed input and no artifacts",()=>{
  const workflow=read(".github/workflows/pr211-staging-roles.yml");
  assert.ok(workflow.includes(sha(query)));
  assert.match(workflow,/github.run_attempt == 1/);
  assert.match(workflow,/environment: staging/);
  assert.match(workflow,/PGUSER=postgres\.qgrertkqbwanerqqemph/);
  assert.match(workflow,/PGSSLMODE=verify-full/);
  assert.deepEqual(workflow.match(/secrets\.\w+/g),["secrets.STAGING_DB_PASSWORD"]);
  assert.doesNotMatch(workflow,/upload-artifact|workflow_dispatch|pull_request|deploy/);
  assert.match(query,/BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;/);
  assert.match(query,/ROLLBACK;\s*$/);
  assert.doesNotMatch(query,/\b(ALTER|GRANT|REVOKE|UPDATE|DELETE|SET ROLE|CALL|COPY)\b/i);
});
test("Separate policy ownership from trigger grants using only boolean output",async()=>{
  const db=new PGlite();
  try {
    await db.exec(`CREATE ROLE inspector;
      CREATE SCHEMA storage; CREATE TABLE storage.objects(id int,name text,bucket_id text);
      ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
      CREATE SCHEMA supabase_migrations; CREATE TABLE supabase_migrations.schema_migrations(version text);
      GRANT USAGE ON SCHEMA storage,supabase_migrations TO inspector;
      GRANT SELECT ON supabase_migrations.schema_migrations TO inspector;
      GRANT TRIGGER ON storage.objects TO inspector;`);
    await db.query("INSERT INTO supabase_migrations.schema_migrations SELECT unnest($1::text[])",[source.canonical.slice(0,210).map(x=>x.version)]);
    async function inspect(){
      await db.exec("SET ROLE inspector");
      const result=(await db.exec(query)).flatMap(x=>x.rows)[0].json_build_object;
      await db.exec("RESET ROLE");
      assert.equal(Object.keys(result).length,20);
      assert.ok(Object.values(result).every(x=>typeof x==="boolean"));
      assert.ok(result.read_only && result.ordinary && !result.expected_login && result.storage_rls);
      return result;
    }
    const first=await inspect();
    assert.ok(first.expected_prefix && first.storage_trigger && !first.storage_policy_owner && !first.ledger_insert);
    assert.ok(!first.policy_module && !first.policy_setting && !first.policy_delegation);
    // Synthetic configuration only. This tests exact parsing, never policy creation.
    for(const [mapping,allowed] of [
      [{inspector:["storage.objects"]},true],
      [{postgres:["storage.objects"]},false],
      [{inspector:["storage.objects_backup"]},false],
      [{inspector:["storage.buckets"]},false],
      [{inspector:"storage.objects"},false]
    ]){
      await db.query("SELECT set_config('supautils.policy_grants',$1,false)",[JSON.stringify(mapping)]);
      const observed=await inspect();
      assert.equal(observed.policy_delegation,allowed);
      assert.equal(observed.policy_module,false);
    }
    await db.exec("ALTER TABLE storage.objects OWNER TO inspector; GRANT INSERT ON supabase_migrations.schema_migrations TO inspector; INSERT INTO supabase_migrations.schema_migrations VALUES ('unexpected')");
    const next=await inspect();
    assert.ok(next.storage_policy_owner && next.ledger_insert && !next.expected_prefix);
  } finally {await db.close();}
});

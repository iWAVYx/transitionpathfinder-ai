import test from 'node:test';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {compare,snapshot} from './r3-final-review.mjs';
import {read,sha,source} from './pr211-versioned-package.mjs';
const {PGlite}=await import(process.env.PATHWAY_HISTORY_PGLITE_MODULE
  ? pathToFileURL(process.env.PATHWAY_HISTORY_PGLITE_MODULE).href : '@electric-sql/pglite');
const baseline=JSON.parse(read('docs/production-readiness/evidence/r3-staging-verification-2026-12-15.json'));
const flags=JSON.parse(read('docs/production-readiness/evidence/r34-storage-permissions-2026-12-16.json')).flags;
test('Staging only, one reviewed query, fixed login, no uploads or logged receipts',()=>{
  const w=read('.github/workflows/pr211-staging-review.yml');
  for(const s of [sha(snapshot()),'environment: staging','github.run_attempt == 1','PGSSLMODE=verify-full',
    'PGUSER=postgres.qgrertkqbwanerqqemph','env -u PGPASSWORD node','2>/dev/null'])assert.ok(w.includes(s));
  assert.deepEqual(w.match(/secrets\.\w+/g),['secrets.STAGING_DB_PASSWORD']);
  assert.doesNotMatch(w,/upload-artifact|workflow_dispatch|pull_request|deploy|tee /);
  assert.equal(snapshot().match(/BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY/g).length,1);
  assert.match(snapshot(),/ROLLBACK;\s*$/);
  assert.doesNotMatch(snapshot(),/\b(COMMIT|ALTER|UPDATE|DELETE|COPY|CALL|SET ROLE)\b/i);
});
test('Single snapshot on disposable PostgreSQL with fictional ledger and work',async t=>{
  const db=new PGlite();
  try{
    await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE SCHEMA storage; CREATE SCHEMA auth; CREATE SCHEMA supabase_migrations;
      CREATE TABLE supabase_migrations.schema_migrations(version text,name text,statements text[]);
      CREATE TABLE public.documents(id int,student_id int,uploaded_by int,consent_required boolean,
        consent_acknowledged_at timestamp,storage_path text,archived_at timestamp,deleted_at timestamp);
      CREATE TABLE public.document_pipeline_runs(document_id int,student_id int,stage text,prompt_version text);
      CREATE TABLE public.students(id int PRIMARY KEY);
      GRANT SELECT ON public.students TO authenticated;
      CREATE POLICY fixture ON public.students FOR SELECT USING (false);
      CREATE FUNCTION public.fixture() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN RETURN NEW; END';
      CREATE TRIGGER fixture BEFORE INSERT ON public.students FOR EACH ROW EXECUTE FUNCTION public.fixture(); CREATE TABLE auth.users(id int);
      CREATE TABLE storage.objects(id int,bucket_id text,name text);
      CREATE TABLE public.ai_jobs(job_type text,status text,locked_at timestamp);`);
    await db.query(`INSERT INTO supabase_migrations.schema_migrations
      SELECT v,'fiction',CASE WHEN v=ANY($2::text[]) THEN NULL ELSE ARRAY['fictional'] END FROM unnest($1::text[]) v`,
      [source.canonical.slice(0,210).map(x=>x.version),baseline.ledger.missing]);
    const query=async()=> (await db.exec(snapshot())).flatMap(x=>x.rows).map(o=>Object.values(o));
    const rows=await query();
    assert.equal(rows.length,10);
    // Use the reviewed target metadata only in the fictional success fixture.
    const format=values=>values.map(v=>typeof v==='string'?v:JSON.stringify(v)).join('\n');
    const fixture=[flags,{...rows[1][0],server:baseline.server,ordinary:true,role:'postgres'},...baseline.observed_catalog,rows[8][0],rows[9][0]];
    const good={permissions:true,baseline:true,catalog:true,impact:true,work:true};
    assert.deepEqual(compare(format(fixture)),good);
    for(const [key,i,patch] of [['permissions',0,{policy_delegation:false}],['baseline',1,{missing:[]}],
      ['baseline',1,{ordinary:false}],['catalog',3,'changed'],['impact',8,{missing_student:1}],['work',9,{objects_empty:false}]])
      await t.test('Reject drift in '+key+' '+Object.keys(patch)[0],()=>{
        const copy=structuredClone(fixture);
        copy[i]=typeof patch==='string'?patch:{...copy[i],...patch};
        assert.deepEqual(compare(format(copy)),{...good,[key]:false});
      });
    assert.throws(()=>compare(format(fixture.slice(1))));
    await db.exec("INSERT INTO public.ai_jobs VALUES('document_summary','needs_review',null); INSERT INTO storage.objects VALUES(1,'other','hidden-file')");
    const busy=await query();
    assert.equal(busy[9][0].summaries_clear,false);
    assert.equal(busy[9][0].objects_empty,false);
    assert.doesNotMatch(JSON.stringify(busy),/hidden-file|fictional/);
  } finally {await db.close();}
});

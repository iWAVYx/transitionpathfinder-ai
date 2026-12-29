import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import test from 'node:test';
const {PGlite} = await import(process.env.PATHWAY_HISTORY_PGLITE_MODULE
  ? pathToFileURL(process.env.PATHWAY_HISTORY_PGLITE_MODULE).href : '@electric-sql/pglite');
const sql=readFileSync('tests/database/pr211-impact-preflight.sql','utf8');
const {canonical}=JSON.parse(readFileSync('docs/production-readiness/proposals/pr211-release-candidate.json'));
test('Aggregate-only prefix preflight on fictional data',async t=>{
  const db=new PGlite();
  try {
    await db.exec(`
      CREATE SCHEMA storage; CREATE SCHEMA auth; CREATE SCHEMA supabase_migrations;
      CREATE TABLE supabase_migrations.schema_migrations(version text,statements text[]);
      CREATE TABLE public.documents(id int,student_id int,uploaded_by int,consent_required boolean,
        consent_acknowledged_at timestamp,storage_path text,archived_at timestamp,deleted_at timestamp);
      CREATE TABLE public.document_pipeline_runs(document_id int,student_id int,stage text,prompt_version text);
      CREATE TABLE public.students(id int);
      CREATE TABLE auth.users(id int);
      CREATE TABLE storage.objects(bucket_id text,name text);
      INSERT INTO public.documents VALUES(1,1,1,true,null,'private-example',now(),null),(2,2,2,true,now(),'linked',null,null);
      INSERT INTO auth.users VALUES(2);
      INSERT INTO public.students VALUES(2);
      INSERT INTO storage.objects VALUES('student-documents','extra'),('student-documents','linked'),('other','excluded');
      INSERT INTO public.document_pipeline_runs VALUES(1,2,'extract',' '),(2,2,'extract','v1');
      CREATE ROLE limited;
      GRANT USAGE ON SCHEMA public,storage,auth,supabase_migrations TO limited;
      GRANT SELECT ON ALL TABLES IN SCHEMA public,storage,auth,supabase_migrations TO limited;
      ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;`);
    await db.query('INSERT INTO supabase_migrations.schema_migrations SELECT unnest($1::text[]),ARRAY[$2::text]',
      [canonical.slice(0,210).map(c=>c.version),'private-statement']);
    await t.test('Counts only, no paths or statement text, no cleanup authority',async()=>{
      const result=(await db.exec(sql)).flatMap(r=>r.rows)[0].impact;
      assert.equal(result.ledger.length,210);
      assert.doesNotMatch(JSON.stringify(result),/private-|linked"|extra"/);
      for(const [key,count] of Object.entries(result)) {
        if (key==='ledger') continue;
        assert.equal(count,['ready_for_cutover','cleanup_authorized'].includes(key)?false:1,key);
      }
      assert.equal(Object.keys(result).length,10);
    });
    for(const [name,before,after,pattern] of [
      ['filtered','SET ROLE limited','RESET ROLE',/visibility/],
      ['partial','CREATE TABLE public.document_operation_control(id int)','DROP TABLE public.document_operation_control',/Ledger/],
      ['unknown version',"UPDATE supabase_migrations.schema_migrations SET version='unknown' WHERE version='20261026010000'",'SELECT 1',/Ledger/]
    ]) await t.test('Stops on '+name,async()=>{
      await db.exec(before);
      await assert.rejects(db.exec(sql),pattern);
      await db.exec('ROLLBACK');
      await db.exec(after);
    });
  } finally { await db.close(); }
});

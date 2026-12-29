import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {read,sha} from './pr211-versioned-package.mjs';
import {activity,query,verifyActivity} from './r3-freeze-inspection.mjs';
const {PGlite}=await import(process.env.PATHWAY_HISTORY_PGLITE_MODULE
  ? pathToFileURL(process.env.PATHWAY_HISTORY_PGLITE_MODULE).href : '@electric-sql/pglite');

test('Protected freeze inspection is staging-only with one read-only snapshot',()=>{
  const w=read('.github/workflows/pr211-staging-freeze-inspection.yml');
  for(const s of [sha(query()),'environment: staging','github.run_attempt == 1',
    'PGSSLMODE=verify-full','PGUSER=postgres.qgrertkqbwanerqqemph','env -u PGPASSWORD node'])assert.ok(w.includes(s));
  assert.deepEqual(w.match(/secrets\.\w+/g),['secrets.STAGING_DB_PASSWORD']);
  assert.doesNotMatch(w,/upload-artifact|workflow_dispatch|pull_request|deploy|tee /);
  assert.equal(query().match(/BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY/g).length,1);
  assert.match(query(),/ROLLBACK;\s*$/);
  assert.doesNotMatch(query(),/\b(COMMIT|ALTER|UPDATE|DELETE|COPY|CALL|SET ROLE)\b/i);
});

test('Check the two expected schedules and every job type with fictional data',async t=>{
  const db=new PGlite();
  try{
    await db.exec(`CREATE SCHEMA storage; CREATE SCHEMA net; CREATE SCHEMA cron;
      CREATE ROLE anon; CREATE ROLE authenticated; CREATE TABLE storage.objects(id int);
      CREATE TABLE public.ai_jobs(status text,locked_at timestamp);
      CREATE TABLE net.http_request_queue(id int);
      CREATE TABLE cron.job(jobname text, schedule text,command text,active boolean);
      INSERT INTO cron.job VALUES
       ('channel-retention-purge','15 3 * * *',' SELECT public.channel_retention_purge(); ',true),
       ('release-expired-license-allocations','17 * * * *',' SELECT public.release_expired_license_allocations(); ',true);`);
    const observe=async()=>(await db.query(activity)).rows[0].json_build_object;
    const clean=await observe();
    verifyActivity(clean);
    for(const k of Object.keys(clean)) {
      const partial={...clean};delete partial[k];
      assert.throws(()=>verifyActivity(partial));
      assert.throws(()=>verifyActivity({...clean,[k]:null}));
    }
    for(const [label,sql] of [
      ['queued job',"INSERT INTO public.ai_jobs VALUES('queued',null)"],
      ['held job',"INSERT INTO public.ai_jobs VALUES('needs_review',null)"],
      ['uncertain state','INSERT INTO public.ai_jobs VALUES(null,null)'],
      ['locked job',"INSERT INTO public.ai_jobs VALUES('completed',now())"],
      ['outbound request','INSERT INTO net.http_request_queue VALUES(1)'],
      ['schedule drift',"UPDATE cron.job SET schedule='* * * * *'"],
      ['changed command',"UPDATE cron.job SET command='SELECT 1'"],
      ['extra job',"INSERT INTO cron.job VALUES('other','* * * * *','SELECT 1',true)"],
      ['prior hold','CREATE POLICY tf211_hold_insert ON storage.objects USING(true)'],
      ['client can bypass','ALTER ROLE anon BYPASSRLS']
    ]) await t.test(label,async()=>{
      await db.exec('BEGIN;'+sql);
      try{const result=await observe(); assert.throws(()=>verifyActivity(result));assert.ok(Object.values(result).every(v=>typeof v==='boolean'));}
      finally{await db.exec('ROLLBACK');}
    });
    verifyActivity(await observe());
  }finally{await db.close();}
});

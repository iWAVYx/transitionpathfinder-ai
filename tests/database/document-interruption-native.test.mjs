import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';
import { createGuardedCompositeFixture } from './document-guarded-composite-fixture.mjs';

const env = process.env;
if (env.GITHUB_ACTIONS !== 'true' || env.PATHWAY_HISTORY_POSTGRES !== '1' ||
    env.PGHOST !== 'localhost' || env.PGUSER !== 'supabase_admin' || env.PGPASSWORD !== 'postgres' ||
    env.PGDATABASE !== 'postgres' || !env.PATHWAY_HISTORY_PG_MODULE?.startsWith('/')) {
  throw Error('Disposable CI database required');
}

const f = await import('./document-path-exclusivity.test.mjs');
const { setup, pauseTo, sql } = createGuardedCompositeFixture(f);
const inventorySQL = readFileSync('tests/database/document-preinstall-inventory.sql', 'utf8');
async function inventory(statement = inventorySQL) {
  const result = (await f.db.query(statement)).filter(r => r.command === 'SELECT');
  assert.equal(result.length, 1);
  assert.equal(result[0].rows.length, 1);
  const data = result[0].rows[0].inventory;
  for (const key of ['provider_quiescence_verified','legacy_writer_coverage_verified','ready_for_cutover','cleanup_authorized'])
    assert.equal(data[key], false);
  return data;
}

test('R2 legacy inventory distinguishes missing controls from zero work and suppresses private data', async () => {
  await f.db.exec('RESET ROLE');
  await f.db.exec(`CREATE SCHEMA cron;
    CREATE TABLE cron.job(active boolean, command text);
    INSERT INTO cron.job VALUES(true,'select private_marker_document()'),(false,'ai-job-processor'),(true,'other');
    INSERT INTO public.ai_jobs(triggered_by_user_id,job_type,status,input_source)
    SELECT gen_random_uuid(),'document_summary',s,'{"private_marker":true}'::jsonb
    FROM unnest(ARRAY['queued','processing','needs_review','failed','completed']) s;
    INSERT INTO public.ai_jobs(triggered_by_user_id,job_type) VALUES(gen_random_uuid(),'meeting_prep');`);
  const report = await inventory();
  assert.deepEqual(report.summaries,{queued:1,processing:1,held:1,failed:1,unknown:0,locked:0});
  assert.deepEqual(report.schedules,{total:3,active:2,active_possible_document_calls:1});
  assert.equal(report.controls,null);
  assert.equal(report.leases_installed,false);
  assert.equal(Object.keys(report.writer_grants).length,6);
  assert.doesNotMatch(JSON.stringify(report),/private_marker|[a-f0-9]{8}-[a-f0-9]{4}/);
  await f.db.exec('DROP TABLE cron.job; DROP SCHEMA cron');
  assert.equal((await inventory()).schedules,null);
  await f.as(f.actors.family);
  await assert.rejects(inventory(),{code:'42501'});
  await f.db.exec('ROLLBACK; RESET ROLE');
});

for (const phase of ['claim-reply-lost','provider-pending','hold-reply-lost']) {
  test('R2 interrupted worker retains capacity on ' + phase, {timeout:30000}, async () => {
    await setup();
    await pauseTo(true);
    await f.db.exec('RESET ROLE');
    await f.db.exec(sql('document-summary-authority-lock'));
    await pauseTo(false);
    const actor = f.actors.family;
    const x = await f.quotaAttempt(2,{actor});
    await f.completeQuotaAttempt(x);
    await f.db.exec('RESET ROLE');
    const {job,database} = (await f.db.query(`SELECT summary_job_id AS job,current_database() AS database
      FROM public.document_capacity_reservations WHERE operation_id=$1`,[x.receipt.operation_id])).rows[0];
    assert.match(database,/^tf_doc_path_[a-f0-9]{32}$/);
    const snapshot = await inventory();
    assert.deepEqual(snapshot.controls,{paused:false,limits_match:true});
    assert.equal(snapshot.summaries.queued,1);
    const child = fork(new URL('./document-interrupted-worker.mjs',import.meta.url),[database,job,phase],{
      execArgv:['--experimental-transform-types'],env:{PGPORT:env.PGPORT,PATHWAY_HISTORY_PG_MODULE:env.PATHWAY_HISTORY_PG_MODULE,
        GITHUB_ACTIONS:'true',PGHOST:'localhost',PGUSER:'supabase_admin',PGPASSWORD:'postgres'}
    });
    const exit = once(child,'exit');
    try {
      const [observed] = await Promise.race([once(child,'message',{signal:AbortSignal.timeout(15000)}),
        exit.then(()=>{throw Error('Worker stopped before interruption point');})]);
      assert.equal(observed,phase);
    } finally {
      child.kill('SIGKILL');
      const [,signal] = await exit;
      assert.equal(signal,'SIGKILL');
    }
    const drain = async () => {
      await f.db.exec('RESET ROLE');
      const row = await inventory(sql('document-text-completion-drain-inventory'));
      assert.equal(row.database_work_clear,false);
      assert.equal(row.remaining_capacity_units,1);
      assert.equal(row.capacity_conflicts,0);
      assert.equal(row.processing_summaries,1);
      assert.equal(row.unresolved_held_operations,phase==='hold-reply-lost'?1:0);
      assert.equal(row.active_operations,phase==='hold-reply-lost'?0:1);
    };
    await drain();
    // Prove refusal while admission is still open, independent of the pause.
    const pg = await import(pathToFileURL(env.PATHWAY_HISTORY_PG_MODULE));
    const Client = (pg.default ?? pg).Client;
    const fresh = new Client({database,host:'127.0.0.1',statement_timeout:5000});
    await fresh.connect();
    try {
      await fresh.query('SET ROLE service_role');
      for (const attempt of [0,1]) await assert.rejects(f.claimHandoff(fresh,job,attempt),{code:'42501'});
    } finally { await fresh.end(); }
    await drain();
    await pauseTo(true);
    await drain();
    await assert.rejects(pauseTo(false), {
      code:'55000', message:'Tracked document work still requires reconciliation.'
    });
    await drain();
    const after = await inventory();
    assert.equal(after.controls.paused,true);
    assert.equal(after.summaries.queued,0);
    assert.equal(after.summaries.processing,1);
  });
}

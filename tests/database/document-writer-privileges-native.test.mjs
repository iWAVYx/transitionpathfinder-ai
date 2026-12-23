import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const env = process.env;
if (env.GITHUB_ACTIONS !== 'true' || env.P2_NATIVE_SCHEMA_SERVICE !== '1' ||
    env.PGHOST !== 'localhost' || env.PGPORT !== '5432' || env.PGUSER !== 'postgres' ||
    env.PGPASSWORD !== 'postgres' || env.PGDATABASE !== 'postgres' ||
    !env.P2_NATIVE_PG_MODULE?.startsWith('/')) throw Error('Disposable CI database required');
const prior = JSON.parse(readFileSync('/tmp/planning-document-boundary-schema/full-chain.json'));
assert.equal(prior.source_commit, env.GITHUB_SHA);
assert.equal(prior.separate_review_drafts, 29);
assert.equal(prior.canonical_count, 225);
assert.equal(prior.prior_review_drafts, 41);
assert.equal(prior.native_full_chain_installed, true);
const sql = readFileSync('docs/database-proposals/document-writer-privileges/restrict-document-writers.review.sql','utf8');
const pg = await import(pathToFileURL(env.P2_NATIVE_PG_MODULE));
const db = new (pg.default ?? pg).Client({host:'127.0.0.1',statement_timeout:10000});
const roles = ['anon','authenticated','service_role'];
const tables = ['public.documents','public.ai_jobs'];
async function snapshot() {
  const result = [];
  for (const table of tables) {
    const rows = async query => (await db.query(query,[table])).rows;
    result.push(await rows('SELECT * FROM pg_policies WHERE schemaname=\'public\' AND tablename=split_part($1,\'.\',2) ORDER BY policyname'));
    result.push(await rows('SELECT tgname,tgenabled,pg_get_triggerdef(oid) FROM pg_trigger WHERE tgrelid=$1::regclass ORDER BY tgname'));
    for (const role of roles) for (const privilege of ['SELECT','INSERT','UPDATE','DELETE','REFERENCES']) {
      result.push((await db.query('SELECT has_table_privilege($1,$2,$3) allowed',[role,table,privilege])).rows);
      if (privilege !== 'DELETE') result.push((await db.query(`SELECT attname,has_column_privilege($1,$2::regclass,attnum,$3) allowed
        FROM pg_attribute WHERE attrelid=$2::regclass AND attnum>0 AND NOT attisdropped ORDER BY attnum`,[role,table,privilege])).rows);
    }
  }
  return result;
}
test('Document writer privileges after the full reviewed sequence', async t => {
  await db.connect();
  try {
    // Reproduce observed broad defaults only in the disposable service.
    await db.query('GRANT TRIGGER,TRUNCATE ON public.documents,public.ai_jobs TO authenticated,service_role');
    const allowed = async (role,table,privilege) => (await db.query(
      'SELECT has_table_privilege($1,$2,$3) AS ok',[role,table,privilege])).rows[0].ok;
    for (const role of roles.slice(1)) for (const table of tables)
      for (const privilege of ['TRIGGER','TRUNCATE']) assert.equal(await allowed(role,table,privilege),true);
    const before = await snapshot();
    await db.query(sql);
    await t.test('Existing row policies, triggers, ordinary table and column privileges are unchanged',async()=>{
      assert.deepEqual(await snapshot(),before);
    });
    for (const role of roles) for (const table of tables) for (const privilege of ['TRIGGER','TRUNCATE']) {
      await t.test(role+' lacks '+privilege+' on '+table,async()=>{
        assert.equal(await allowed(role,table,privilege),false);
      });
    }
    assert.equal(t.signal.aborted,false);
    writeFileSync('/tmp/planning-document-boundary-schema/document-writers.json',JSON.stringify({
      source_commit:env.GITHUB_SHA,canonical_count:225,prior_review_drafts:41,separate_review_drafts:30,
      draft_sha256:createHash('sha256').update(sql).digest('hex'),hosted_applied:false,ready_for_cutover:false
    },null,2));
  } finally { await db.end(); }
});

import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, unlinkSync, rmdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { createHash, randomBytes } from 'node:crypto';

const env = process.env;
const dir = '/tmp/planning-document-boundary-schema';
const proof = JSON.parse(readFileSync(dir+'/document-writers.json'));
assert.ok(env.GITHUB_ACTIONS === 'true' && env.P2_NATIVE_SCHEMA_SERVICE === '1' &&
  env.PGHOST === 'localhost' && env.PGPORT === '5432' && env.PGUSER === 'postgres' &&
  env.PGPASSWORD === 'postgres' && env.PGDATABASE === 'postgres' && env.P2_NATIVE_PG_MODULE?.startsWith('/'));
assert.equal(proof.source_commit, env.GITHUB_SHA);
assert.deepEqual([proof.canonical_count,proof.prior_review_drafts,proof.separate_review_drafts],[225,41,30]);
const { Client } = (await import(pathToFileURL(env.P2_NATIVE_PG_MODULE))).default;
const conn = {host:'127.0.0.1', port:5432, user:'supabase_admin',password:'postgres',database:'postgres',statement_timeout:15000};
const source = new Client(conn);
const database = 'r3_restore_'+randomBytes(10).toString('hex');
const target = new Client({...conn,database});
const temp = mkdtempSync('/tmp/pr211-');
const archive = temp+'/controls.dump';
const run = (command,args) => execFileSync(command,args,{env:{PATH:env.PATH,PGHOST:conn.host,
  PGPORT:'5432',PGUSER:conn.user,PGPASSWORD:conn.password},stdio:'inherit'});
const digest = value => createHash('sha256').update(value).digest('hex');
const controls = async client => {
  const result = [];
  for (const table of ['document_operation_control','document_capacity_policy']) {
    const {rows} = await client.query('SELECT to_jsonb(t)::text AS value FROM public.'+table+' t');
    assert.equal(rows.length,1);
    result.push(rows[0].value);
  }
  return result;
};
let created = false;
await source.connect();
try {
  await source.query('SET search_path TO pg_catalog');
  const catalog = (await source.query(`
    SELECT n.nspname AS schema,p.proname AS routine,pg_get_function_identity_arguments(p.oid) AS arguments,
      pg_get_function_result(p.oid) AS result,pg_get_userbyid(p.proowner) AS owner,
      p.prosecdef AS definer,p.provolatile AS volatility,
      has_function_privilege('anon',p.oid,'EXECUTE') AS anon,
      has_function_privilege('authenticated',p.oid,'EXECUTE') AS authenticated,
      has_function_privilege('service_role',p.oid,'EXECUTE') AS service_role,
      pg_get_functiondef(p.oid) AS definition
    FROM pg_proc p JOIN pg_namespace n ON p.pronamespace=n.oid
    WHERE n.nspname IN ('public','storage') AND p.prokind IN ('f','p')
    ORDER BY 1,2,3`)).rows.map(({definition,...meta})=>({...meta,sha256:digest(definition)}));
  assert.ok(catalog.some(row=>row.routine.includes('document')));
  const serialized = JSON.stringify(catalog,null,2)+'\n';
  writeFileSync(dir+'/pr211-routines.json',serialized);
  const before = await controls(source);
  run('pg_dump',['-Fc','-d','postgres','-t','public.document_operation_control','-t','public.document_capacity_policy','-f',archive]);
  await source.query('CREATE DATABASE '+database+' TEMPLATE template0');
  created = true;
  // Only the control tables and their data. No cross-schema triggers or external dependencies.
  run('pg_restore',['--exit-on-error','--no-owner','--no-acl','--section=pre-data','--section=data','-d',database,archive]);
  await target.connect();
  assert.deepEqual(await controls(target),before);
  await target.query('BEGIN');
  await target.query('UPDATE public.document_operation_control SET paused=NOT paused');
  await target.query('UPDATE public.document_capacity_policy SET global_units=1,actor_units=1,student_units=1');
  const changed = await controls(target);
  for (const i of [0,1]) assert.notEqual(changed[i],before[i]);
  await target.query('ROLLBACK');
  assert.deepEqual(await controls(target),before);
  assert.deepEqual(await controls(source),before);
  writeFileSync(dir+'/pr211-rehearsal.json',JSON.stringify({...proof,routines:catalog.length,
    routine_catalog_sha256:digest(serialized),restored_control_tables:2,rollback_verified:true,
    full_backup_verified:false,production_access:false,release_authorization_granted:false},null,2)+'\n');
} finally {
  await target.end();
  if (created) await source.query('DROP DATABASE '+database);
  await source.end();
  try { unlinkSync(archive); } catch (err) { if (err.code !== 'ENOENT') throw err; }
  rmdirSync(temp);
}

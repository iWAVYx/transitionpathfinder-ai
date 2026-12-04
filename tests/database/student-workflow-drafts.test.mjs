import test, { before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
if (!process.env.DRAFT_TEST_MODULE?.startsWith('/')) throw Error('Explicit local WASM package required; no hosted database connections');
const { PGlite } = await import(pathToFileURL(process.env.DRAFT_TEST_MODULE).href);
let db;
const ids = Array.from({length: 7}, (_, i) => `10000000-0000-4000-8000-${String(i+1).padStart(12, '0')}`);
const draft = '20000000-0000-4000-8000-000000000001';
const migration = readFileSync('supabase/migrations/20260720151446_3b2451ce-6aa6-4401-9a4a-0c2613aaa95f.sql', 'utf8');
const actor = async id => { await db.query('RESET ROLE'); await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)",[id]); await db.query('SET ROLE authenticated'); };
before(async () => {
 db = new PGlite();
 await db.exec(`CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role; CREATE SCHEMA auth;
 CREATE TABLE auth.users(id uuid PRIMARY KEY);
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 GRANT USAGE ON SCHEMA auth, public TO authenticated, anon; GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;`);
 for (const id of ids) await db.query('INSERT INTO auth.users VALUES($1)', [id]);
 await db.exec(migration);
});
beforeEach(async () => {
 await db.query('RESET ROLE'); await db.query('TRUNCATE student_workflow_drafts'); await actor(ids[0]);
 await db.query("INSERT INTO student_workflow_drafts(id,user_id,task_key,payload,return_to) VALUES($1,$2,'student.voice','{\"answer\":\"fictional\"}','/student-voice')", [draft, ids[0]]);
});
after(async () => { await db?.close(); });
for (const [index, role] of ['Family','Student','Educator','Owner','School','District','Partner'].entries()) {
 test(`${role} identity can manage only its own draft; foreign reads/writes stay denied`, async () => {
  const who=ids[index], foreign=ids[(index+1)%ids.length]; await actor(who);
  await db.query("INSERT INTO student_workflow_drafts(user_id,task_key) VALUES($1,'own.task')",[who]);
  assert.equal((await db.query("SELECT count(*)::int n FROM student_workflow_drafts WHERE task_key='own.task'")).rows[0].n,1);
  await actor(foreign);
  assert.equal((await db.query("SELECT count(*)::int n FROM student_workflow_drafts WHERE user_id=$1",[who])).rows[0].n,0);
  assert.equal((await db.query("UPDATE student_workflow_drafts SET payload='{}' WHERE user_id=$1 RETURNING id",[who])).rows.length,0);
  assert.equal((await db.query('DELETE FROM student_workflow_drafts WHERE user_id=$1 RETURNING id',[who])).rows.length,0);
  await assert.rejects(db.query("INSERT INTO student_workflow_drafts(user_id,task_key) VALUES($1,'forged.task')",[who]),e=>e.code==='42501');
 });
}
test('owner cannot transfer a draft to another account',async()=>{await assert.rejects(db.query('UPDATE student_workflow_drafts SET user_id=$1 WHERE id=$2',[ids[1],draft]),e=>e.code==='42501');});
test('anonymous clients cannot read or change personal drafts',async()=>{await db.query('RESET ROLE');await db.query('SET ROLE anon');for(const sql of ['SELECT * FROM student_workflow_drafts',"UPDATE student_workflow_drafts SET payload='{}'",'DELETE FROM student_workflow_drafts'])await assert.rejects(db.query(sql),e=>e.code==='42501');});
test('create-only duplicate leaves existing content unchanged',async()=>{await assert.rejects(db.query("INSERT INTO student_workflow_drafts(user_id,task_key,payload) VALUES($1,'student.voice','{}')",[ids[0]]),e=>e.code==='23505');assert.equal((await db.query('SELECT payload FROM student_workflow_drafts')).rows[0].payload.answer,'fictional');});
test('stale loaded update and delete return no row after a successful save',async()=>{
 const old=(await db.query('SELECT updated_at::text revision FROM student_workflow_drafts WHERE id=$1',[draft])).rows[0].revision;
 const changed=await db.query("UPDATE student_workflow_drafts SET payload='{\"answer\":\"new\"}' WHERE user_id=$1 AND task_key='student.voice' AND id=$2 AND updated_at=$3::timestamptz RETURNING updated_at::text revision",[ids[0],draft,old]);assert.equal(changed.rows.length,1);// Same-tick timestamps are possible: the loaded payload must also match.
 assert.equal((await db.query("UPDATE student_workflow_drafts SET payload='{}' WHERE user_id=$1 AND task_key='student.voice' AND id=$2 AND updated_at=$3::timestamptz AND payload='{\"answer\":\"fictional\"}'::jsonb RETURNING id",[ids[0],draft,old])).rows.length,0);
 assert.equal((await db.query("DELETE FROM student_workflow_drafts WHERE user_id=$1 AND task_key='student.voice' AND id=$2 AND updated_at=$3::timestamptz AND payload='{\"answer\":\"fictional\"}'::jsonb RETURNING id",[ids[0],draft,old])).rows.length,0);
 assert.equal((await db.query('SELECT payload FROM student_workflow_drafts')).rows[0].payload.answer,'new');
});
test('exact delete returns the removed row and a second attempt cannot claim success',async()=>{
 const old=(await db.query('SELECT updated_at::text revision FROM student_workflow_drafts WHERE id=$1',[draft])).rows[0].revision;
 const sql="DELETE FROM student_workflow_drafts WHERE user_id=$1 AND task_key='student.voice' AND id=$2 AND updated_at=$3::timestamptz AND payload='{\"answer\":\"fictional\"}'::jsonb RETURNING id";
 assert.equal((await db.query(sql,[ids[0],draft,old])).rows[0].id,draft);assert.equal((await db.query(sql,[ids[0],draft,old])).rows.length,0);
});

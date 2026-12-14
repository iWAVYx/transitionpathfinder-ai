import test from'node:test';import assert from'node:assert/strict';import{pathToFileURL}from'node:url';import{readFileSync}from'node:fs';
if(process.env.GITHUB_ACTIONS!=='true'||process.env.P2_NATIVE_SCHEMA_SERVICE!=='1'||!['localhost','127.0.0.1'].includes(process.env.PGHOST)||process.env.PGUSER!=='postgres'||process.env.PGPASSWORD!=='postgres'||process.env.PGDATABASE!=='postgres'||!process.env.P2_NATIVE_PG_MODULE?.startsWith('/'))throw Error('Disposable database required');assert.equal(JSON.parse(readFileSync('/tmp/planning-document-boundary-schema/full-chain.json')).separate_review_drafts,29);
const pg=await import(pathToFileURL(process.env.P2_NATIVE_PG_MODULE)),Client=(pg.default??pg).Client;const connect=async()=>{const c=new Client({statement_timeout:15000});await c.connect();return c;};
const writers = ['internal_create_student_planning_record','update_student_goal_status',
 'update_student_action_atomic','delete_student_planning_record','create_channel_record','complete_student_meeting'];
test('Planning table writers match the reviewed routines and all run as their owner', async()=>{
 const c=await connect();
 try{
  const {rows}=await c.query("SELECT proname,prosecdef FROM pg_proc WHERE pronamespace='public'::regnamespace AND prosrc ~* $1 ORDER BY proname",
    ["\\m(insert\\s+into|update|delete\\s+from|merge\\s+into|truncate(\\s+table)?)\\s+(only\\s+)?(public\\.)?(goals|action_items)\\M"]);
  assert.deepEqual(rows.map(r=>r.proname),writers.sort());
  assert.ok(rows.every(r=>r.prosecdef));
 }finally{await c.end();}
});
for(const target of ['goals','action_items'])for(const role of ['anon','authenticated','service_role']){
 for(const statement of ['insert into # (id) select gen_random_uuid() where false','update # set title=title where false','delete from # where false','truncate table #']){
  test(role+' cannot directly '+statement.split(' ')[0]+' '+target,async()=>{
   const c=await connect();
   try{
    await c.query('BEGIN');
    await c.query('SET LOCAL ROLE '+role);
    await assert.rejects(c.query(statement.replace('#','public.'+target)),{code:'42501'});
   }finally{await c.query('ROLLBACK');await c.end();}
  });
 }
}

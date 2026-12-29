import test from'node:test';import assert from'node:assert/strict';import{randomUUID}from'node:crypto';import{pathToFileURL}from'node:url';import{readFileSync}from'node:fs';
if(process.env.GITHUB_ACTIONS!=='true'||process.env.P2_NATIVE_SCHEMA_SERVICE!=='1'||!['localhost','127.0.0.1'].includes(process.env.PGHOST)||process.env.PGUSER!=='postgres'||process.env.PGPASSWORD!=='postgres'||process.env.PGDATABASE!=='postgres'||!process.env.P2_NATIVE_PG_MODULE?.startsWith('/'))throw Error('Disposable database required');assert.equal(JSON.parse(readFileSync('/tmp/calendar-controls-schema/full-chain.json')).separate_review_drafts,28);
const pg=await import(pathToFileURL(process.env.P2_NATIVE_PG_MODULE)),Client=(pg.default??pg).Client;const connect=async()=>{const c=new Client({statement_timeout:15000});await c.connect();return c;};const as=async(c,id)=>{await c.query("SELECT set_config('request.jwt.claim.sub',$1,false)",[id]);await c.query('SET ROLE authenticated');};
async function setup(c,role='parent'){const f={actor:randomUUID(),student:randomUUID(),request:randomUUID()};await c.query("INSERT INTO auth.users(id,email,raw_user_meta_data)VALUES($1,$2,'{}')",[f.actor,f.actor+'@disposable.invalid']);await c.query('DELETE FROM user_roles WHERE user_id=$1',[f.actor]);await c.query('INSERT INTO user_roles(user_id,role)VALUES($1,$2)',[f.actor,role]);await c.query("SELECT set_config('request.jwt.claim.sub',$1,false)",[f.actor]);await c.query("INSERT INTO students(id,owner_id,first_name)VALUES($1,$2,'Fictional')",[f.student,f.actor]);return f;}
const input={source_kind:'resource',source_id:'fictional',title:'Reviewed resource',next_step:'Read together',context_note:'Discuss supports'};
const save=async(c,f,kind='calendar',patch={})=>(await c.query('SELECT save_recommendation_followup($1,$2,$3,$4,$5)r',[f.actor,f.student,f.request,kind,JSON.stringify({...input,...(kind==='calendar'?{event_date:'2100-01-01'}:{}),...patch})])).rows[0].r;
const resolve=async(c,f,kind='calendar')=>(await c.query('SELECT resolve_recommendation_followup($1,$2,$3,$4)r',[f.actor,f.student,f.request,kind])).rows[0].r;
async function meeting(c,f){const id=randomUUID();await c.query("INSERT INTO meetings(id,student_id,created_by,title,kind,status,scheduled_at)VALUES($1,$2,$3,'Fictional','PPT','upcoming','2100-01-01')",[id,f.student,f.actor]);return id;}
async function blocked(obs,a,b){for(let n=0;n<100;n++){if((await obs.query('SELECT pg_blocking_pids($1)ids',[b.processID])).rows[0].ids.includes(a.processID))return;await new Promise(r=>setTimeout(r,50));}throw Error('Expected lock wait missing');}
const createFields={title:'Review',visibility:'private',event_date:'2100-01-01',event_type:'Other',status:'scheduled',all_day:true};
const call=async(c,f,op='create',id=f.request,rev=null,fields=op==='create'?createFields:{})=>(await c.query('SELECT write_calendar_control($1,$2,$3,$4,$5,$6) AS result',[f.actor,op,id,f.student,rev,JSON.stringify(fields)])).rows[0].result;
function check(name,fn,role='parent'){test(name,async()=>{const c=await connect();try{const f=await setup(c,role);await as(c,f.actor);await fn(c,f);}finally{await c.end();}});}
for(const role of ['parent','case_manager','student','school_admin','district_admin','admin','partner']){
 check(role+' personal create/edit/delete, stale edits and recovery',async(c,f)=>{
  f.student=null;
  const {row}=await call(c,f);assert.equal(row.owner_user_id,f.actor);assert.equal(row.title,'Review');
  assert.equal((await call(c,f,'check')).state,'saved');await assert.rejects(call(c,f));
  const edited=(await call(c,f,'update',row.id,row.updated_at,{status:'completed',title:'Reviewed'})).row;
  assert.equal(edited.status,'completed');assert.equal(edited.title,'Reviewed');
  await assert.rejects(call(c,f,'delete',row.id,row.updated_at));
  await assert.rejects(call(c,f,'update',row.id,row.updated_at,{title:'Old'}));
  assert.equal((await call(c,f,'delete',row.id,edited.updated_at)).row.id,row.id);
  await assert.rejects(call(c,f,'delete',row.id,edited.updated_at));assert.equal((await call(c,f,'check')).state,'removed');
 },role);
 check(role+' linked event and meeting preparation follow explicit editing rights',async(c,f)=>{
  await c.query('RESET ROLE');const m=await meeting(c,f);await as(c,f.actor);
  if(role==='partner'){await assert.rejects(call(c,f));await assert.rejects(call(c,f,'prep',randomUUID(),new Date(),{meeting_id:m,completed:true}));return;}
  const event=(await call(c,f,'create',f.request,null,{...createFields,visibility:'student_team',related_meeting_id:m})).row;
  assert.equal(event.student_id,f.student);
  const prep=(await save(c,{...f,request:randomUUID()},'prep')).row;
  const result=await call(c,f,'prep',prep.id,prep.updated_at,{meeting_id:m,completed:true});assert.equal(result.row.completed,true);
  await assert.rejects(call(c,f,'prep',prep.id,prep.updated_at,{meeting_id:m,completed:false}));
  assert.equal((await call(c,f,'prep',prep.id,result.row.updated_at,{meeting_id:m,completed:false})).row.completed,false);
 },role);
 check(role+' cannot read private events or change another owner’s calendar',async(c,f)=>{
  const {row}=await call(c,{...f,student:null});await c.query('RESET ROLE');const other=await setup(c,role);await as(c,other.actor);
  assert.equal((await c.query('SELECT id FROM calendar_events WHERE id=$1',[row.id])).rowCount,0);
  await assert.rejects(call(c,{...other,student:null},'delete',row.id,row.updated_at));
  await assert.rejects(call(c,{...other,student:null},'update',row.id,row.updated_at,{title:'Wrong'}));
  await assert.rejects(call(c,{...other,student:f.student}));
 },role);
}
check('unused identity permanently cancelled',async(c,f)=>{assert.equal((await call(c,f,'check')).state,'cancelled');await assert.rejects(call(c,f));});
check('ownership removal blocks linked read, change and recovery',async(c,f)=>{
 const {row}=await call(c,f);await c.query('RESET ROLE');const other=await setup(c);await c.query('UPDATE students SET owner_id=$1 WHERE id=$2',[other.actor,f.student]);await as(c,f.actor);
 assert.equal((await c.query('SELECT id FROM calendar_events WHERE id=$1',[row.id])).rowCount,0);await assert.rejects(call(c,f,'check'));await assert.rejects(call(c,f,'delete',row.id,row.updated_at));
});
check('cancelled or mismatched meetings cannot receive completion changes',async(c,f)=>{
 await c.query('RESET ROLE');const m=await meeting(c,f);await as(c,f.actor);const prep=(await save(c,f,'prep')).row;
 await assert.rejects(call(c,f,'prep',prep.id,prep.updated_at,{meeting_id:randomUUID(),completed:true}));
 await c.query('RESET ROLE');await c.query("UPDATE meetings SET status='cancelled' WHERE id=$1",[m]);await as(c,f.actor);
 await assert.rejects(call(c,f,'prep',prep.id,prep.updated_at,{meeting_id:m,completed:true}));
});
for(const patch of [{title:' '},{visibility:'public_event'},{visibility:'platform_admin_only'},{related_meeting_id:randomUUID()},{related_organization_id:randomUUID()},{related_pathway_report_id:randomUUID()},{related_action_item_id:randomUUID()},{owner_user_id:randomUUID()},{meeting_link:'javascript:void(0)'},{event_date:'2100-02-30'}])check('invalid or unauthorized create '+Object.keys(patch)[0],async(c,f)=>{await assert.rejects(call(c,f,'create',f.request,null,{...createFields,...patch}));assert.equal((await call(c,f,'check')).state,'cancelled');});
for(const op of ['create','update','delete','prep','receipt'])check(op+' suppressed writes cannot report success',async(c,f)=>{
 await c.query('RESET ROLE');const m=await meeting(c,f);await as(c,f.actor);
 const row=op==='prep'?(await save(c,f,'prep')).row:['update','delete'].includes(op)?(await call(c,f)).row:null;
 await c.query('RESET ROLE');await c.query('BEGIN');
 try{await c.query('CREATE FUNCTION public.fixture_control_fault() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RETURN NULL; END$$');
 await c.query('CREATE TRIGGER fixture_control_fault BEFORE '+(op==='delete'?'DELETE':row?'UPDATE':'INSERT')+' ON '+(op==='prep'?'meeting_prep_items':op==='receipt'?'calendar_create_receipts':'calendar_events')+' FOR EACH ROW EXECUTE FUNCTION public.fixture_control_fault()');
 await as(c,f.actor);await c.query('SAVEPOINT attempt');await assert.rejects(row?call(c,f,op,row.id,row.updated_at,op==='prep'?{meeting_id:m,completed:true}:op==='update'?{title:'Wrong'}:{}):call(c,f));await c.query('ROLLBACK TO SAVEPOINT attempt');
 assert.equal((await c.query('SELECT id FROM calendar_events WHERE student_id=$1',[f.student])).rowCount,['update','delete'].includes(op)?1:0);
 }finally{await c.query('ROLLBACK');}
});
for(const ending of ['COMMIT','ROLLBACK'])for(const mode of ['check','removal','cancellation'])test(mode+' waits for '+ending,async()=>{
 const obs=await connect(),a=await connect(),b=await connect();try{
 const f=await setup(obs),other=await setup(obs),m=await meeting(obs,f);await as(b,f.actor);
 const prep=mode==='cancellation'?(await save(b,f,'prep')).row:null;
 await a.query('BEGIN');
 if(mode==='check'){await as(a,f.actor);await call(a,f);}else if(mode==='removal')await a.query('UPDATE students SET owner_id=$1 WHERE id=$2',[other.actor,f.student]);else await a.query("UPDATE meetings SET status='cancelled' WHERE id=$1",[m]);
 const pending=(prep?call(b,f,'prep',prep.id,prep.updated_at,{meeting_id:m,completed:true}):call(b,f,mode==='check'?'check':'create')).then(r=>r.state??'saved',()=> 'denied');
 await blocked(obs,a,b);await a.query(ending);assert.equal(await pending,mode==='check'?(ending==='COMMIT'?'saved':'cancelled'):(ending==='COMMIT'?'denied':'saved'));
 }finally{await a.query('ROLLBACK').catch(()=>{});await Promise.all([a.end(),b.end(),obs.end()]);}
});

import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
if(process.env.GITHUB_ACTIONS!=='true'||process.env.P2_NATIVE_SCHEMA_SERVICE!=='1'||!['localhost','127.0.0.1'].includes(process.env.PGHOST)||process.env.PGUSER!=='postgres'||process.env.PGPASSWORD!=='postgres'||process.env.PGDATABASE!=='postgres'||!process.env.P2_NATIVE_PG_MODULE?.startsWith('/'))throw Error('Disposable CI database required');
const prior=JSON.parse(readFileSync('/tmp/calendar-controls-schema/full-chain.json'));assert.equal(prior.separate_review_drafts,28);assert.equal(prior.canonical_count,225);assert.equal(prior.prior_review_drafts,41);assert.equal(prior.native_full_chain_installed,true);
const pg=await import(pathToFileURL(process.env.P2_NATIVE_PG_MODULE)),Client=(pg.default??pg).Client,db=new Client();await db.connect();const dir=process.argv[2];mkdirSync(dir,{recursive:true});
const snapshot=async()=>({
 reads:(await db.query("SELECT r.rolname,c.relname,a.attname,has_column_privilege(r.oid,c.oid,a.attnum,'SELECT') allowed FROM pg_roles r CROSS JOIN pg_class c JOIN pg_attribute a ON a.attrelid=c.oid WHERE c.oid IN ('public.goals'::regclass,'public.action_items'::regclass) AND a.attnum>0 AND NOT a.attisdropped AND r.rolname IN ('anon','authenticated','service_role') ORDER BY 1,2,3")).rows,
 routines:(await db.query("SELECT oid,proname,prosrc,proacl::text,proconfig,proowner,prosecdef FROM pg_proc WHERE pronamespace='public'::regnamespace ORDER BY oid")).rows,policies:(await db.query('SELECT oid,polname,polpermissive,polqual::text,polwithcheck::text,polroles FROM pg_policy ORDER BY oid')).rows,triggers:(await db.query('SELECT oid,tgname,tgfoid,tgenabled,tgtype FROM pg_trigger ORDER BY oid')).rows});
try{
 const before=await snapshot(),path='docs/database-proposals/planning-document-boundary/planning-document-boundary.review.sql',sql=readFileSync(path,'utf8');await db.query(sql);const after=await snapshot();
 assert.deepEqual(after,before);
 for(const t of ['public.goals','public.action_items'])for(const role of ['authenticated','anon','service_role'])for(const priv of ['INSERT','UPDATE','DELETE','TRUNCATE']){
  assert.equal((await db.query("SELECT has_table_privilege($1,$2,$3) allowed",[role,t,priv])).rows[0].allowed,false);
  if(['INSERT','UPDATE'].includes(priv))assert.equal((await db.query("SELECT has_any_column_privilege($1,$2,$3) allowed",[role,t,priv])).rows[0].allowed,false);
 }
 writeFileSync(dir+'/full-chain.json',JSON.stringify({canonical_count:225,prior_review_drafts:41,separate_review_drafts:29,native_full_chain_installed:true,source_commit:process.env.GITHUB_SHA,draft_sha256:createHash('sha256').update(sql).digest('hex'),unrelated_catalog_preserved:true,direct_planning_writes_revoked:true,hosted_applied:false,ready_for_cutover:false},null,2));
}finally{await db.end();}

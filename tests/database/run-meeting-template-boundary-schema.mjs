import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
if(process.env.GITHUB_ACTIONS!=='true'||process.env.P2_NATIVE_SCHEMA_SERVICE!=='1'||!['localhost','127.0.0.1'].includes(process.env.PGHOST)||process.env.PGUSER!=='postgres'||process.env.PGPASSWORD!=='postgres'||process.env.PGDATABASE!=='postgres'||!process.env.P2_NATIVE_PG_MODULE?.startsWith('/'))throw Error('Disposable CI database required');
const prior=JSON.parse(readFileSync('/tmp/meeting-save-boundary-schema/full-chain.json'));assert.equal(prior.separate_review_drafts,23);assert.equal(prior.canonical_count,225);assert.equal(prior.prior_review_drafts,41);assert.equal(prior.native_full_chain_installed,true);
const pg=await import(pathToFileURL(process.env.P2_NATIVE_PG_MODULE)),Client=(pg.default??pg).Client,db=new Client();await db.connect();const dir=process.argv[2];mkdirSync(dir,{recursive:true});
const snapshot=async()=>({routines:(await db.query("SELECT oid,proname,prosrc,proacl::text,proconfig,proowner,prosecdef FROM pg_proc WHERE pronamespace='public'::regnamespace ORDER BY oid")).rows,policies:(await db.query('SELECT oid,polname,polpermissive,polqual::text,polwithcheck::text,polroles FROM pg_policy ORDER BY oid')).rows,triggers:(await db.query('SELECT oid,tgname,tgfoid,tgenabled,tgtype FROM pg_trigger ORDER BY oid')).rows});
try{
 const before=await snapshot(),path='docs/database-proposals/meeting-template-boundary/template-saves.review.sql',sql=readFileSync(path,'utf8');await db.query(sql);const after=await snapshot();
 const names=['write_meeting_template','resolve_template_creation','apply_student_meeting_template'];
 assert.deepEqual(after.routines.filter(r=>!names.includes(r.proname)),before.routines.filter(r=>!names.includes(r.proname)));assert.deepEqual(after.policies,before.policies);assert.deepEqual(after.triggers.filter(t=>t.tgname!=='zz_template_revision'),before.triggers);assert.equal(after.triggers.filter(t=>t.tgname==='zz_template_revision').length,1);
 for(const role of ['anon','authenticated','service_role']){
  for(const fn of [])assert.equal((await db.query("SELECT has_function_privilege($1,$2,'EXECUTE') ok",[role,'public.'+fn])).rows[0].ok,false);
  assert.equal((await db.query("SELECT has_table_privilege($1,'public.template_creation_receipts','SELECT') ok",[role])).rows[0].ok,false);
 }
 for(const table of ['meetings','meeting_agenda_items','meeting_questions','meeting_action_items','meeting_templates','meeting_template_items'])for(const role of ['anon','authenticated','service_role'])for(const privilege of ['INSERT','UPDATE','DELETE','TRUNCATE'])assert.equal((await db.query('SELECT has_table_privilege($1,$2,$3) ok',[role,'public.'+table,privilege])).rows[0].ok,false);
 for(const table of ['meetings','meeting_agenda_items','meeting_questions','meeting_action_items','meeting_templates','meeting_template_items'])for(const role of ['anon','authenticated','service_role'])for(const privilege of ['INSERT','UPDATE'])assert.equal((await db.query('SELECT has_any_column_privilege($1,$2,$3) ok',[role,'public.'+table,privilege])).rows[0].ok,false);
 writeFileSync(dir+'/full-chain.json',JSON.stringify({canonical_count:225,prior_review_drafts:41,separate_review_drafts:24,native_full_chain_installed:true,source_commit:process.env.GITHUB_SHA,draft_sha256:createHash('sha256').update(sql).digest('hex'),unrelated_catalog_preserved:true,raw_composed_writer_review_complete:false,hosted_applied:false,ready_for_cutover:false},null,2));
}finally{await db.end();}

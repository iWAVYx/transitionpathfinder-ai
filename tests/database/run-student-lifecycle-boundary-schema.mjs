import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
if(process.env.GITHUB_ACTIONS!=='true'||process.env.P2_NATIVE_SCHEMA_SERVICE!=='1'||!['localhost','127.0.0.1'].includes(process.env.PGHOST)||process.env.PGUSER!=='postgres'||process.env.PGPASSWORD!=='postgres'||process.env.PGDATABASE!=='postgres'||!process.env.P2_NATIVE_PG_MODULE?.startsWith('/'))throw Error('Disposable CI database required');
const prior=JSON.parse(readFileSync('/tmp/bridgeforward-writes-schema/full-chain.json'));assert.equal(prior.separate_review_drafts,20);assert.equal(prior.canonical_count,225);assert.equal(prior.prior_review_drafts,41);assert.equal(prior.native_full_chain_installed,true);
const pg=await import(pathToFileURL(process.env.P2_NATIVE_PG_MODULE)),Client=(pg.default??pg).Client,db=new Client();await db.connect();const dir=process.argv[2];mkdirSync(dir,{recursive:true});
const snapshot=async()=>({routines:(await db.query("SELECT oid,proname,prosrc,proacl::text,proconfig,proowner,prosecdef FROM pg_proc WHERE pronamespace='public'::regnamespace ORDER BY oid")).rows,policies:(await db.query('SELECT oid,polname,polpermissive,polqual::text,polwithcheck::text,polroles FROM pg_policy ORDER BY oid')).rows,triggers:(await db.query('SELECT oid,tgname,tgfoid,tgenabled,tgtype FROM pg_trigger ORDER BY oid')).rows});
try {
 const before=await snapshot(),path='docs/database-proposals/student-lifecycle-boundary/close-student-lifecycle.review.sql',sql=readFileSync(path,'utf8');await db.query(sql);const after=await snapshot();
 const names=['create_student_with_setup','internal_create_student_with_setup','ensure_student_self_profile','internal_ensure_student_self_profile','read_student_self_setup_outcome','retire_student_self_setup','delete_student_profile','diag_insert_student','debug_try_insert_student'];
 assert.deepEqual(after.routines.filter(r=>!names.includes(r.proname)),before.routines.filter(r=>!names.includes(r.proname)));assert.deepEqual(after.policies,before.policies);
 for(const role of ['anon','authenticated','service_role']) {
  for(const privilege of ['INSERT','DELETE','TRUNCATE'])assert.equal((await db.query("SELECT has_table_privilege($1,'public.students',$2) ok",[role,privilege])).rows[0].ok,false);
  for(const fn of ['internal_create_student_with_setup(uuid,uuid,jsonb)','internal_ensure_student_self_profile()','diag_insert_student(uuid)','debug_try_insert_student()','retire_student_self_setup()'])assert.equal((await db.query("SELECT coalesce(has_function_privilege($1,to_regprocedure($2),'EXECUTE'),false) ok",[role,'public.'+fn])).rows[0].ok,false);
  assert.equal((await db.query("SELECT has_table_privilege($1,'public.student_self_setup_receipts','SELECT') ok",[role])).rows[0].ok,false);
 }
 for(const table of ['pathway_reports','student_intakes','license_allocations'])assert.equal((await db.query("SELECT confdeltype FROM pg_constraint WHERE conrelid=$1::regclass AND confrelid='public.students'::regclass AND contype='f'",['public.'+table])).rows[0].confdeltype,'r');
 writeFileSync(dir+'/full-chain.json',JSON.stringify({canonical_count:225,prior_review_drafts:41,separate_review_drafts:21,native_full_chain_installed:true,source_commit:process.env.GITHUB_SHA,draft_sha256:createHash('sha256').update(sql).digest('hex'),unrelated_routines_policies_preserved:true,hosted_applied:false,ready_for_cutover:false},null,2));
}finally{await db.end();}

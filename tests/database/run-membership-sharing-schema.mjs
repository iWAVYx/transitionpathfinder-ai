import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
if(process.env.GITHUB_ACTIONS!=='true'||process.env.P2_NATIVE_SCHEMA_SERVICE!=='1'||!['localhost','127.0.0.1'].includes(process.env.PGHOST)||process.env.PGUSER!=='postgres'||process.env.PGPASSWORD!=='postgres'||process.env.PGDATABASE!=='postgres'||!process.env.P2_NATIVE_PG_MODULE?.startsWith('/'))throw Error('Disposable CI database required');
const prior=JSON.parse(readFileSync('/tmp/private-notes-history-schema/full-chain.json'));assert.equal(prior.separate_review_drafts,18);assert.equal(prior.canonical_count,225);assert.equal(prior.prior_review_drafts,41);assert.equal(prior.native_full_chain_installed,true);
const pg=await import(pathToFileURL(process.env.P2_NATIVE_PG_MODULE)),Client=(pg.default??pg).Client,db=new Client();await db.connect();const dir=process.argv[2];mkdirSync(dir,{recursive:true});
const snapshot=async()=>({routines:(await db.query("SELECT oid,proname,prosrc,proacl::text,proconfig,proowner,prosecdef FROM pg_proc WHERE pronamespace='public'::regnamespace ORDER BY oid")).rows,policies:(await db.query('SELECT oid,polname,polpermissive,polqual::text,polwithcheck::text,polroles FROM pg_policy ORDER BY oid')).rows,triggers:(await db.query('SELECT oid,tgname,tgfoid,tgenabled,tgtype FROM pg_trigger ORDER BY oid')).rows});
try{
 const before=await snapshot(),path='docs/database-proposals/membership-sharing/atomic-membership-sharing.review.sql',sql=readFileSync(path,'utf8');await db.query(sql);const after=await snapshot();
 for(const name of ['apply_membership_sharing_change','read_membership_sharing_receipt','remove_student_member']){
 const r=(await db.query("SELECT proowner::regrole::text owner,prosecdef,proconfig,oid FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname=$1",[name])).rows;assert.equal(r.length,1);assert.equal(r[0].owner,'postgres');assert.equal(r[0].prosecdef,true);assert.deepEqual(r[0].proconfig,['search_path=pg_catalog']);for(const role of ['anon','authenticated','service_role'])assert.equal((await db.query("SELECT has_function_privilege($1,$2::oid,'EXECUTE') ok",[role,r[0].oid])).rows[0].ok,role==='authenticated');
 }
 const originalNames=['remove_student_member','change_student_team_status'],newNames=['internal_p3_remove_student_member','internal_p3_change_student_team_status','apply_membership_sharing_change','read_membership_sharing_receipt','remove_student_member'];
 assert.deepEqual(after.routines.filter(r=>!newNames.includes(r.proname)),before.routines.filter(r=>!originalNames.includes(r.proname)));
 assert.deepEqual(after.policies,before.policies);assert.deepEqual(after.triggers,before.triggers);
 for(const name of ['internal_p3_remove_student_member(text,uuid,text)','internal_p3_change_student_team_status(uuid,text,text,text)'])for(const role of ['anon','authenticated','service_role'])assert.equal((await db.query("SELECT has_function_privilege($1,$2,'EXECUTE') ok",[role,'public.'+name])).rows[0].ok,false);
 for(const table of ['student_guardians','student_team_members'])for(const privilege of ['UPDATE','DELETE'])assert.equal((await db.query("SELECT has_table_privilege('authenticated',$1,$2) ok",['public.'+table,privilege])).rows[0].ok,false);
 for(const role of ['anon','authenticated','service_role'])assert.equal((await db.query("SELECT has_table_privilege($1,'public.membership_sharing_receipts','SELECT') ok",[role])).rows[0].ok,false);
 assert.equal((await db.query("SELECT has_table_privilege('authenticated','public.share_tokens','INSERT') ok")).rows[0].ok,false);
 writeFileSync(dir+'/full-chain.json',JSON.stringify({canonical_count:225,prior_review_drafts:41,separate_review_drafts:19,native_full_chain_installed:true,source_commit:process.env.GITHUB_SHA,draft_sha256:createHash('sha256').update(sql).digest('hex'),unrelated_catalog_preserved:true,hosted_applied:false,ready_for_cutover:false},null,2));
}finally{await db.end();}

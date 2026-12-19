// Disposable GitHub service only. All archives remain on the temporary runner.
import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {readFileSync,openSync,closeSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import assert from 'node:assert/strict';
import {transaction,transactionDigest} from './pr211-materialize-transactions.mjs';
import {materialize,verifyFiles} from './pr211-materialize.mjs';
import {read,sha,source,lockPath} from './pr211-versioned-package.mjs';
import {schemaStages} from './run-document-grant-full-schema.mjs';

const env=process.env, service=env.R3_POSTGRES_CONTAINER;
assert.equal(env.GITHUB_ACTIONS,'true');
assert.match(service,/^[a-f0-9]{64}$/);
assert.deepEqual([env.PGHOST,env.PGPORT,env.PGDATABASE,env.PGUSER,env.PGPASSWORD],
  ['localhost','5432','postgres','postgres','postgres']);
const staging=env.R3_IMAGE_VERSION==='17.6.1.011';
const packageDir=materialize(staging);
const rows=verifyFiles(packageDir,staging);
const dir=mkdtempSync('/tmp/pr211-cold-');
const docker=(args,opts={})=>execFileSync('docker',args,{encoding:'utf8',maxBuffer:64*1024*1024,...opts})?.trim();
const image=docker(['inspect','--format','{{.Image}}',service]);
assert.match(image,/^sha256:[a-f0-9]{64}$/);
const dbcmd=(id,user,args,input)=>docker(['exec','-i','-e','PGPASSWORD=postgres',id,...args,'-h','127.0.0.1','-U',user],{input});
const query=(id,input,user='supabase_admin')=>dbcmd(id,user,['psql','-XqAt','-v','ON_ERROR_STOP=1','-d','postgres'],input);
const sql=(input,user)=>query(service,input,user);
const data=sql('SHOW data_directory;');
assert.match(data,/^\/var\/lib\/postgresql\/[a-zA-Z0-9_/-]+$/);
const wait=id=>{
  for(let i=0;i<60;i++){
    try { if(query(id,'SELECT 42;')==='42')return; }catch{}
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,1000);
  }
  throw Error('Disposable restore did not start');
};
const capture=(id)=>{
  const dump=dbcmd(id,'supabase_admin',['pg_dump','-d','postgres','--schema=public','--schema=storage',
    '--schema=auth','--schema=supabase_migrations','--schema=r3_fixture']);
  const roles=query(id,"SELECT rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls FROM pg_roles ORDER BY 1; SELECT roleid,member,grantor,admin_option FROM pg_auth_members ORDER BY 1,2,3;");
  return {dump:sha(dump.replace(/^\\(un)?restrict .*$/gm,'')),roles:sha(roles),
    versions:Number(query(id,'SELECT count(*) FROM supabase_migrations.schema_migrations;')),
    marker:sha(query(id,'SELECT bytes FROM r3_fixture.object_version;'))};
};
function marker(id){
  const bytes=randomBytes(1024);
  writeFileSync(dir+'/object',bytes);
  sql("UPDATE r3_fixture.object_version SET bytes=decode('"+sha(bytes)+"','hex');");
  assert.equal(query(id,"SELECT encode(bytes,'hex') FROM r3_fixture.object_version;"),sha(bytes));
}
function backup(tag,id=service){
  console.log('Cold backup',tag);
  const before=capture(id);
  writeFileSync(dir+'/'+tag+'.object',readFileSync(dir+'/object'),{flag:'wx',mode:0o600});
  const fd=openSync(dir+'/'+tag,'wx',0o600);
  try{
    docker(['stop','-t','60',id]);
    assert.equal(docker(['inspect','--format','{{.State.ExitCode}}',id]),'0');
    docker(['cp','-a',id+':'+data,'-'],{stdio:['ignore',fd,'inherit']});
  } finally { closeSync(fd); docker(['start',id]);wait(id); }
  assert.deepEqual(capture(id),before);
  return before;
}
const routineSQL="SET search_path=pg_catalog; SELECT json_agg(x) FROM (SELECT n.nspname AS schema,p.proname AS routine,pg_get_function_identity_arguments(p.oid) AS arguments,pg_get_function_result(p.oid) AS result,pg_get_userbyid(p.proowner) AS owner,p.prosecdef AS definer,p.provolatile AS volatility,has_function_privilege('anon',p.oid,'EXECUTE') AS anon,has_function_privilege('authenticated',p.oid,'EXECUTE') AS authenticated,has_function_privilege('service_role',p.oid,'EXECUTE') AS service_role,pg_get_functiondef(p.oid) AS definition FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ('public','storage') AND p.prokind IN ('f','p') ORDER BY 1,2,3) x;";

// Only run on the network-isolated, disposable restore of the original prefix.
// Keep the normal rehearsal and its ownership reference intact.
let singleRoleProof=null;
function compareOrdinaryInstall(clone) {
  assert.notEqual(clone,service);
  const run=input=>query(clone,input,'postgres');
  assert.equal(run("SELECT session_user,current_user,rolsuper FROM pg_roles WHERE rolname=current_user;"),"postgres|postgres|f");
  // Recreate the separate Storage owner on the isolated 17.6 restore only.
  assert.equal(docker(['inspect','--format','{{.HostConfig.NetworkMode}}',clone]),'none');
  query(clone,"ALTER TABLE storage.objects OWNER TO supabase_storage_admin; GRANT TRIGGER ON storage.objects TO postgres;");
  const flags=JSON.parse(run(read('tests/database/r34-role-inspection.sql')));
  const hosted=JSON.parse(read('docs/production-readiness/evidence/r34-storage-permissions-2026-12-16.json'));
  // The pinned 17.6 image may lack the version setting. Prove delegation
  // directly, as the non-owner, in a rolled-back transaction on this clone.
  const {policy_module:versionVisible,...observed}=flags;
  const {policy_module:hostedVersionVisible,...required}=hosted.flags;
  assert.equal(hostedVersionVisible,true);
  assert.equal(flags.storage_policy_owner,false);
  assert.equal(flags.policy_delegation,true);
  assert.deepEqual(observed,required);
  const probe="SELECT count(*) FROM pg_policy WHERE polrelid='storage.objects'::regclass AND polname='pr211_disposable_policy';";
  assert.equal(run(probe),'0');
  assert.equal(run("BEGIN; CREATE POLICY pr211_disposable_policy ON storage.objects AS RESTRICTIVE FOR SELECT USING (false); "+probe+" ROLLBACK;"),'1');
  assert.equal(run(probe),'0');
  const catalog=read('tests/database/r3-staging-catalog.sql');
  assert.equal(query(clone,catalog),baselineForComparison);
  for(const [i,row] of rows.entries()) {
    console.log("Isolated postgres-only entry",i+1,row.name);
    if(i===34)run(read('docs/production-readiness/proposals/atomic-extraction-preflight.sql'));
    const statement=transaction(row);
    assert.notEqual(statement,row.sql);
    if([0,15,35,82].includes(i)){
      const previous=capture(clone);
      assert.throws(()=>run(statement.replace(/COMMIT;\n$/, ()=> "DO $$ BEGIN RAISE EXCEPTION 'ordinary rollback'; END $$; COMMIT;\n")),
        e=>String(e.stderr).includes('ordinary rollback'));
      assert.deepEqual(capture(clone),previous);
    }
    run(statement);
    assert.equal(run("SELECT count(*) FROM supabase_migrations.schema_migrations;"),String(211+i));
  }
  const ledgerCheck="SELECT version,name,md5(statements::text) FROM supabase_migrations.schema_migrations ORDER BY version;";
  assert.equal(run(ledgerCheck),sql(ledgerCheck));
  assert.equal(run("SELECT paused,global_units,actor_units,student_units FROM public.document_operation_control CROSS JOIN public.document_capacity_policy;"),"t|32|4|2");
  assert.equal(query(clone,catalog),sql(catalog));
  const ownerTables=['document_operation_control','document_operation_control_events','document_operation_leases'];
  const ownerFunctions=['begin_document_operation','finish_document_operation','inspect_document_operation_drain','set_document_operation_pause'];
  const tableSQL="SELECT relname,pg_get_userbyid(relowner),relrowsecurity,relforcerowsecurity FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind IN ('r','p') ORDER BY relname;";
  const original=sql(tableSQL).split('\n');
  assert.equal(original.filter(x=>ownerTables.includes(x.split('|')[0])&&x.endsWith('|supabase_admin|t|f')).length,3);
  assert.deepEqual(query(clone,tableSQL).split('\n'),original.map(x=>ownerTables.includes(x.split('|')[0])?x.replace('|supabase_admin|','|postgres|'):x));
  const routines=JSON.parse(read(source.routine_reference.path));
  let changed=0;
  const ordinary=routines.map(row=>{
    if(row.schema!=='public'||!ownerFunctions.includes(row.routine))return row;
    assert.equal(row.owner,'supabase_admin');
    changed++;
    return {...row,owner:'postgres'};
  });
  assert.equal(changed,4);
  const actual=JSON.parse(query(clone,routineSQL)).map(({definition,...row})=>({...row,sha256:sha(definition.replaceAll('\r\n','\n'))}));
  assert.deepEqual(actual,ordinary);
  const storageSQL=`SET search_path=pg_catalog;
    SELECT polname,polcmd,polpermissive,polroles,pg_get_expr(polqual,polrelid),pg_get_expr(polwithcheck,polrelid)
      FROM pg_policy WHERE polrelid='storage.objects'::regclass ORDER BY polname;
    SELECT pg_get_triggerdef(oid) FROM pg_trigger WHERE tgrelid='storage.objects'::regclass AND NOT tgisinternal ORDER BY tgname;`;
  assert.equal(query(clone,storageSQL),sql(storageSQL));
  const policyCount=query(clone,"SELECT count(*) FROM pg_policy WHERE polrelid='storage.objects'::regclass AND polname IN ('student_document_no_client_replace','student_document_no_client_delete','student_document_no_blocked_read','student_document_reserved_insert','student_document_original_read_boundary','student_document_registered_delete_boundary');");
  assert.equal(policyCount,'6');
  assert.equal(query(clone,"SELECT count(*) FROM pg_trigger WHERE tgrelid='storage.objects'::regclass AND tgname='student_document_registered_delete_guard' AND tgenabled='O';"),'1');
  const bytes=randomBytes(1024);
  writeFileSync(dir+'/object',bytes);
  query(clone,"UPDATE r3_fixture.object_version SET bytes=decode('"+sha(bytes)+"','hex');");
  const saved=backup('ordinary',clone);
  assert.equal(saved.versions,293);
  restore('ordinary',saved);
  singleRoleProof={managedOwner:true,versionVisible,delegationRollback:true,matchingFlags:versionVisible?20:19,storagePolicies:6,storageTriggers:1,postInstallRestore:true,entries:rows.length,session:'postgres',superuser:false,ledger:293,rollback:[1,16,36,83],
    ownerTables,ownerFunctions,reference_sha256:sha(JSON.stringify(actual)),catalog:query(clone,catalog).split('\n')};
  console.log("Ordinary comparison passed",JSON.stringify(singleRoleProof));
}
let baselineForComparison;

function restore(tag,expected) {
  console.log('Restoring',tag);
  const clone=docker(['create','--network','none','-e','POSTGRES_PASSWORD=postgres',
    '-e','POSTGRES_USER=supabase_admin','-e','POSTGRES_DB=postgres',image]);
  assert.match(clone,/^[a-f0-9]{64}$/);
  try{
    const fd=openSync(dir+'/'+tag,'r');
    try { docker(['cp','-a','-',clone+':'+data.slice(0,data.lastIndexOf('/'))],{stdio:[fd,'ignore','inherit']}); }
    finally { closeSync(fd); }
    docker(['start',clone]);
    wait(clone);
    assert.equal(query(clone,'SHOW data_directory;'),data);
    assert.deepEqual(capture(clone),expected);
    const digest=query(clone,"SELECT encode(bytes,'hex') FROM r3_fixture.object_version;");
    const wrong=tag==='before'?'after':'before';
    assert.notEqual(digest,sha(readFileSync(dir+'/'+wrong+'.object')));
    writeFileSync(dir+'/object',readFileSync(dir+'/'+tag+'.object'));
    assert.equal(digest,sha(readFileSync(dir+'/object')));
    assert.equal(query(clone,"SELECT to_regclass('public.document_operation_control') IS NULL;"),tag==='before'?'t':'f');
    if(staging && tag==='before')compareOrdinaryInstall(clone);
  } finally { docker(['rm','-fv',clone]); }
}
const literal=s=>"'"+s.replaceAll("'","''")+"'";
function record(version,name,text){
  return 'INSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES ('+
    literal(version)+','+literal(name)+',ARRAY['+literal(text)+']);\n';
}
function install(row,abort=false) {
  const role=row.executor==='admin_as_postgres'?'SET ROLE postgres;\n':'';
  const statement=transaction(row);
  sql(role+(abort?statement.replace(/COMMIT;\n$/,()=> "DO $$ BEGIN RAISE EXCEPTION 'R3 forced rollback'; END $$; COMMIT;\n"):statement),
    row.executor==='postgres'?'postgres':'supabase_admin');
}
try {
  const [bootstrap]=schemaStages(read('.github/workflows/migration-replay.yml'));
  execFileSync('bash',['-euc',bootstrap.run],{stdio:'inherit'});
  console.log('Replaying 210 canonical inputs');
  const prefix=source.canonical.slice(0,210);
  for(const f of prefix)sql(read(f.path),'postgres');
  sql('CREATE SCHEMA IF NOT EXISTS supabase_migrations; CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations(version text PRIMARY KEY,name text,statements text[]); GRANT USAGE ON SCHEMA supabase_migrations TO postgres; GRANT SELECT,INSERT ON supabase_migrations.schema_migrations TO postgres; CREATE SCHEMA r3_fixture; CREATE TABLE r3_fixture.object_version(bytes bytea); INSERT INTO r3_fixture.object_version VALUES (uuid_send(gen_random_uuid()));');
  for(const f of prefix)sql(record(f.version,f.path.split('/').pop().slice(15,-4),read(f.path)));
  sql(read('tests/database/pr211-impact-preflight.sql'));
  sql(read('docs/production-readiness/proposals/document-upload-chain-preflight.sql'));
  // Disposable data only. Reproduce exactly the 21 observed CRLF bodies using
  // the canonical definitions, without taking any hosted SQL as input.
  if(staging) {
    sql(String.raw`SET search_path=pg_catalog;
      DO $fixture$
      DECLARE r record;
      BEGIN
        FOR r IN SELECT * FROM (
          SELECT row_number() OVER (ORDER BY p.oid::regprocedure::text COLLATE "C")-1 AS i,
            pg_get_functiondef(p.oid) AS ddl, prosrc
          FROM pg_proc p WHERE pronamespace='public'::regnamespace AND prokind='f'
          AND NOT EXISTS(SELECT FROM pg_depend d WHERE d.classid='pg_proc'::regclass AND d.objid=p.oid AND deptype='e')
        ) f WHERE i IN(0,4,13,29,30,34,50,52,53,55,56,57,58,59,63,64,74,82,83,91,97)
        LOOP
          EXECUTE replace(r.ddl,r.prosrc,replace(r.prosrc,E'\n',E'\r\n'));
        END LOOP;
      END $fixture$;`);
  }
  const baseline=sql(read('tests/database/r3-staging-catalog.sql'));
  baselineForComparison=baseline;
  assert.equal(baseline.split('\n').length,6);
  const functions=sql(read('tests/database/r3-staging-routines.sql')).split('\n');
  const server=sql('SHOW server_version_num;');
  writeFileSync('/tmp/pr211-reference.json',JSON.stringify({server,functions,baseline,image,commit:env.GITHUB_SHA}));
  assert.equal(server,staging?'170006':'150008');
  if(staging)assert.ok(baseline.split('\n').includes(JSON.parse(read(packageDir+'/staging.json')).function_catalog));
  marker(service);
  const before=backup('before');
  assert.equal(before.versions,210);
  for(const [i,row] of rows.entries()){
    console.log('Review entry',i+1,row.name);
    if(i===34)sql(read('docs/production-readiness/proposals/atomic-extraction-preflight.sql'));
    if([0,35,82].includes(i)){
      const previous=capture(service);
      assert.throws(()=>install(row,true),e=>String(e.stderr).includes('R3 forced rollback'));
      assert.deepEqual(capture(service),previous);
    }
    install(row);
  }
  const ledger=sql("SELECT version,name,md5(statements[1]) FROM supabase_migrations.schema_migrations ORDER BY version;");
  const {createHash}=await import('node:crypto');
  assert.deepEqual(ledger.split('\n'),[...prefix.map(f=>({version:f.version,name:f.path.split('/').pop().slice(15,-4),sql:read(f.path)})),...rows]
    .map(f=>f.version+'|'+f.name+'|'+createHash('md5').update(f.sql).digest('hex')));
  assert.equal(sql('SELECT paused,global_units,actor_units,student_units FROM public.document_operation_control CROSS JOIN public.document_capacity_policy;'),'t|32|4|2');
  const routines=JSON.parse(read(source.routine_reference.path));
  const installed=JSON.parse(sql(routineSQL));
  assert.deepEqual(installed.map(({definition,...entry})=>({...entry,sha256:sha(staging?definition.replaceAll('\r\n','\n'):definition)})),routines);
  marker(service);
  const after=backup('after');
  assert.equal(after.versions,293);
  assert.notEqual(before.marker,after.marker);
  sql('DELETE FROM r3_fixture.object_version;');
  writeFileSync(dir+'/object','lost');
  restore('after',after);
  restore('before',before);
  writeFileSync('/tmp/pr211-offline-proof.json',JSON.stringify({singleRoleProof,source_commit:env.GITHUB_SHA,
    transaction_sha256:transactionDigest(rows),staging_profile:staging,effective_manifest_sha256:sha(read(packageDir+'/review.json')),server,baseline_catalog:baseline.split('\n'),package_sha256:sha(read(lockPath)),image,canonical_prefix:210,versioned_entries:83,ledger_verified:293,
    routines:routines.length,rollback_entries:[1,36,83],restored_clusters:['after','before'],
    database_scopes:['public','auth','storage','supabase_migrations','r3_fixture'],role_metadata_verified:true,
    external_fictional_objects_restored:2,mixed_checkpoints_rejected:2,provider_storage_verified:false,
    hosted_actions:false,production_access:false,ready_for_cutover:false,release_authorization_granted:false},null,2)+'\n');
} finally {rmSync(packageDir,{recursive:true,force:true});rmSync(dir,{recursive:true,force:true});}

// Offline staging handoff only. No database connection or execution.
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync,readdirSync,lstatSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {verifyPlan,plan} from './r34-staging-plan.mjs';
import {verifyBundle} from './r2-staging-bundle.mjs';
import {verifyFiles} from './pr211-materialize.mjs';
import {transaction,transactionDigest} from './pr211-materialize-transactions.mjs';
import {read,sha} from './pr211-versioned-package.mjs';

function ordered(bundle) {
  verifyPlan();
  const p=plan();
  const verified=verifyBundle(bundle);
  const db=join(bundle,'database');
  const rows=verifyFiles(db,true);
  assert.equal(sha(read(join(db,'review.json'))),p.staging_manifest_sha256);
  assert.equal(transactionDigest(rows),p.transaction_sha256);
  const check=p.inspections.find(f=>f.path.endsWith('/atomic-extraction-preflight.sql'));
  assert.equal(sha(read(check.path)),check.sha256);
  const files=new Map();
  const entries=rows.map((row,i)=>{
    const file=String(i+1).padStart(2,'0')+'-'+row.version+'.sql.review';
    const statement=transaction(row);
    files.set(file,statement);
    return {entry:i+1,version:row.version,file,before:i,after:i+1,
      preflight:i+1===p.extraction_preflight_before?check:null,
      source_sha256:sha(row.sql),transaction_sha256:sha(statement)};
  });
  const index={project:p.project,hosted_authorized:false,ready_for_cutover:false,
    session:p.single_role_review.executor,superuser:false,bundle:verified,
    staging_manifest_sha256:p.staging_manifest_sha256,transaction_sha256:p.transaction_sha256,
    plan_sha256:sha(read('docs/production-readiness/proposals/r34-staging-plan.json')),entries};
  files.set('order.json',JSON.stringify(index,null,2)+'\n');
  return files;
}

export function verifyOrder(bundle,dir) {
  const files=ordered(bundle);
  assert.ok(lstatSync(dir).isDirectory());
  assert.deepEqual(readdirSync(dir).sort(),[...files.keys()].sort());
  for(const [name,expected] of files){
    const path=join(dir,name);
    assert.ok(lstatSync(path).isFile());
    assert.equal(sha(read(path)),sha(expected),name+' changed');
  }
  return sha(files.get('order.json'));
}

export function prepareOrder(bundle) {
  const files=ordered(bundle);
  const dir=mkdtempSync(join(tmpdir(),'pr211-order-'));
  try{
    for(const [name,text] of files)writeFileSync(join(dir,name),text,{flag:'wx',mode:0o600});
    return {directory:dir,order_sha256:verifyOrder(bundle,dir),hosted_authorized:false};
  }catch(e){rmSync(dir,{recursive:true,force:true});throw e;}
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [mode,bundle,dir,...rest]=process.argv.slice(2);
  assert.ok(bundle && !rest.length);
  if(mode==='prepare' && !dir) console.log(JSON.stringify(prepareOrder(bundle)));
  else if(mode==='verify' && dir) console.log(verifyOrder(bundle,dir));
  else throw Error('Use prepare BUNDLE or verify BUNDLE ORDER_DIRECTORY');
}

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {materialize,verifyFiles} from './pr211-materialize.mjs';
import {checkedRows,read,sha,source} from './pr211-versioned-package.mjs';
import {beforeDependencyPatch,adapt,stagingRows,profilePath,pins,digest} from './r3-staging-profile.mjs';

const target=JSON.parse(read(profilePath));
const rows=checkedRows();
test('All three staging guard hashes derive from canonical SQL solely by CRLF conversion',()=>{
  const bodies=new Map();
  for(const f of source.canonical.slice(0,210)){
    for(const match of read(f.path).matchAll(/\bAS\s*(\$\w*\$)([\s\S]*?)\1/gi))
      bodies.set(digest(match[2]),match[2]);
  }
  for(const [lf,crlf] of pins){
    const body=bodies.get(lf);
    assert.ok(body);
    assert.equal(digest(body.replaceAll('\n','\r\n')),crlf);
  }
});
test('Only expected digest literals change across the staging package',()=>{
  const staged=stagingRows();
  assert.equal(target.project,'qgrertkqbwanerqqemph');
  assert.equal(target.hosted_authorized,false);
  assert.deepEqual(target.changes.map(x=>x.entry),[44,50,51,54,58,60,61,62,64,65,66,68,71,73,74]);
  for (const [i,row] of staged.entries()) {
    let sql=row.sql;
    for(const [lf,crlf] of pins)sql=sql.replace("'"+crlf+"'","'"+lf+"'");
    assert.deepEqual({...row,sql},rows[i]);
    const change=target.changes.find(x=>x.entry===i+1);
    if(change)assert.equal(change.staging,sha(row.sql));
  }
});
test('Ambiguous or unquoted guards fail before materialization',()=>{
  const hash=pins[0][0];
  assert.throws(()=>adapt({sql:hash}));
  assert.throws(()=>adapt({sql:"'"+hash+"' '"+hash+"'"}));
});
test('The staging and canonical manifests cannot be substituted for each other',t=>{
  const a=materialize(true),b=materialize();
  t.after(()=>{for(const dir of [a,b])rmSync(dir,{recursive:true,force:true});});
  assert.equal(verifyFiles(a,true).length,83);
  assert.throws(()=>verifyFiles(a));
  assert.throws(()=>verifyFiles(b,true));
  writeFileSync(join(a,'staging.json'),JSON.stringify({...target,project:'unknown'}));
  assert.throws(()=>verifyFiles(a,true));
});
test('Observed staging history, schema and effective package remain bound to the dual rehearsal',()=>{
  const e=JSON.parse(read('docs/production-readiness/evidence/r3-staging-verification-2026-12-15.json'));
  assert.equal(e.staging_database,target.project);
  const prefix=source.canonical.slice(0,210);
  const checksum=files=>digest(files.map(x=>digest(read(x.path))).join(','));
  assert.equal(digest(prefix.map(x=>x.version).join(',')),e.ledger.version_digest);
  assert.equal(checksum(prefix.slice(-5)),e.ledger.last_five_digest);
  assert.notEqual(checksum(prefix.filter(x=>!e.ledger.missing.includes(x.version))),e.ledger.statement_digest);
  assert.equal(e.ledger.statement_equality_verified,false);
  assert.equal(e.ready_for_cutover,false);
  const [canonical,staged]=e.rehearsals;
  assert.equal(staged.staging_profile,true);
  assert.equal(canonical.staging_profile,false);
  assert.deepEqual(staged.baseline_catalog,e.observed_catalog);
  assert.equal(staged.server,e.server);
  assert.ok(staged.baseline_catalog.includes(target.function_catalog));
  for(const r of e.rehearsals){
    const dir=materialize(r.staging_profile);
    try {
      // Reconstruct the original website and worker identities for the historical
      // SQL rehearsal. Keep all SQL entries and other metadata byte-identical.
      const oldWorker=JSON.parse(read(source.inventory.path)).undeployed_worker_files;
      const previous={...beforeDependencyPatch(source),worker:oldWorker,website:{...source.website,
        fingerprint:"321fbcd4ec59dd1115323039a2a95bf1635da15a3a0bd3a6ba820d33452b2abf"}};
      const manifest=JSON.parse(read(join(dir,'review.json')));
      assert.equal(manifest.candidate_sha256,sha(JSON.stringify(source)));
      const prior={...manifest,candidate_sha256:sha(JSON.stringify(previous))};
      assert.equal(sha(JSON.stringify(prior,null,2)+'\n'),r.effective_manifest_sha256);
    }
    finally {rmSync(dir,{recursive:true,force:true});}
    assert.equal(r.ledger_verified,293);
    assert.deepEqual(r.restored_clusters,['after','before']);
    assert.equal(r.provider_storage_verified,false);
  }
});

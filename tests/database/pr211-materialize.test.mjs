import {test} from 'node:test';
import assert from 'node:assert/strict';
import {writeFileSync,rmSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {materialize,verifyFiles} from './pr211-materialize.mjs';
import {source,lock,checkedRows} from './pr211-versioned-package.mjs';
import {applyChainRolloutSql} from './document-apply-rollout-sql.mjs';

const rows=checkedRows();
test('Canonical prefix and candidate IDs are ordered and unique',()=>{
  const ids=[...source.canonical.slice(0,210).map(f=>f.version),...rows.map(r=>r.version)];
  assert.deepEqual(ids,[...new Set(ids)].sort());
  assert.equal(ids.length,293);
  assert.deepEqual(ids.slice(210,225),source.canonical.slice(210).map(f=>f.version));
});
test('Every draft appears exactly once and Apply stays indivisible',()=>{
  const inputs=rows.slice(15).flatMap(r=>r.paths);
  assert.deepEqual(inputs,source.units.flatMap(u=>u.inputs.map(f=>f.path)));
  assert.equal(new Set(inputs).size,71);
  assert.equal(rows[35].sql,applyChainRolloutSql);
  assert.equal(rows.filter(r=>r.paths.length>1).length,1);
});
test('Each entry contains its reviewed SQL with one transaction envelope',()=>{
  for (const row of rows) {
    if(row.paths.length===1)assert.equal(row.sql,readFileSync(row.paths[0],'utf8'));
    assert.equal(row.sql.match(/^BEGIN;$/gm).length,1);
    assert.equal(row.sql.match(/^COMMIT;$/gm).length,1);
    assert.doesNotMatch(row.sql,/^\\/m);
  }
});
test('A fresh package matches the review record byte for byte',t=>{
  const dir=materialize();
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  assert.deepEqual(verifyFiles(dir),rows);
});
for(const kind of ['missing','extra','modified','executor','version','authorization'])test('Stop on '+kind+' package drift',t=>{
  const dir=materialize();
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const name=join(dir,rows[0].version+'_'+rows[0].name+'.sql');
  if(kind==='missing')rmSync(name);
  else if(kind==='extra')writeFileSync(join(dir,'extra.sql'),'');
  else if(kind==='modified')writeFileSync(name,'SELECT 1;');
  else {
    const record=lock(rows);
    if(kind==='authorization')record.hosted_authorized=true;
    else record.entries[0][kind]='unexpected';
    writeFileSync(join(dir,'review.json'),JSON.stringify(record));
  }
  assert.throws(()=>verifyFiles(dir));
});

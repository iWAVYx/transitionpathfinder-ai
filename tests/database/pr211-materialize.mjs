// Materialize review copies only, always in a fresh private temporary directory.
import {mkdtempSync,writeFileSync,readFileSync,readdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {checkedRows,lock,lockPath,read,sha} from './pr211-versioned-package.mjs';

export function materialize() {
  const rows=checkedRows();
  const dir=mkdtempSync(join(tmpdir(),'pr211-review-'));
  const write=(name,contents)=>writeFileSync(join(dir,name),contents,{flag:'wx',mode:0o600});
  for (const row of rows) write(row.version+'_'+row.name+'.sql',row.sql);
  write('review.json',read(lockPath));
  return dir;
}
export function verifyFiles(dir) {
  const rows=checkedRows();
  const proof=JSON.parse(readFileSync(join(dir,'review.json'),'utf8'));
  assert.deepEqual(proof,lock(rows));
  const names=rows.map(row=>row.version+'_'+row.name+'.sql');
  assert.deepEqual(readdirSync(dir).sort(),[...names,'review.json']);
  for(const [i,name] of names.entries()) {
    const sql=readFileSync(join(dir,name),'utf8');
    assert.equal(sha(sql),proof.entries[i].sha256,name);
    rows[i].sql=sql;
  }
  return rows;
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const dir=materialize();
  verifyFiles(dir);
  console.log(dir);
}

// Review-only package builder. No network, database connection or canonical migration writes.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {verify} from './pr211-release-package.mjs';
import {applyChainRolloutSql} from './document-apply-rollout-sql.mjs';

export const read = path=>readFileSync(path,'utf8');
export const sha = value=>createHash('sha256').update(value).digest('hex');
export const source = JSON.parse(read('docs/production-readiness/proposals/pr211-release-candidate.json'));
export const lockPath='docs/production-readiness/proposals/pr211-versioned-package.json';
export const stem = path=>path.split('/').pop().replace(/\.review\.sql$|\.sql$/,'').replaceAll('-','_');
export function packageRows() {
  verify(source);
  const rows=source.canonical.slice(210).map(({path,version})=>({
    version,name:stem(path).slice(15),executor:'postgres',paths:[path],sql:read(path)
  }));
  for(const unit of source.units) {
    const i=unit.review_order;
    const paths=unit.inputs.map(x=>x.path);
    // Reserved candidate timestamps, one minute apart. Preserve actual replay execution contexts.
    const version=new Date(Date.UTC(2026,11,15,16,i-1)).toISOString().replace(/\D/g,'').slice(0,14);
    const executor=i===1?'supabase_admin':
      ([9,13,14,15,17,18,19,20].includes(i)||(i>=24 && i<=39))?'admin_as_postgres':'postgres';
    const combined=unit.kind==='atomic-apply';
    rows.push({version,name:combined?'document_apply_atomic':stem(paths[0]),executor,paths,
      sql:combined?applyChainRolloutSql:read(paths[0])});
  }
  assert.equal(rows.length,83);
  for (const [i,row] of rows.entries()) {
    assert.match(row.version,/^\d{14}$/);
    assert.match(row.name,/^[a-z0-9_]+$/);
    assert.ok(row.version>(rows[i-1]?.version??source.prefix.observed_versions.toString().padStart(14,'0')));
    assert.equal(row.sql.match(/^BEGIN;$/gm)?.length,1);
    assert.equal(row.sql.match(/^COMMIT;$/gm)?.length,1);
    assert.match(row.sql,/\nCOMMIT;\s*$/);
    assert.ok(!row.sql.includes('$pr211_source$'));
  }
  return rows;
}
export function lock(rows) {
  return {schema:'pr211-versioned-review-v1',hosted_authorized:false,production_access:false,
    candidate_sha256:sha(JSON.stringify(source)),prefix_versions:210,final_versions:293,
    entries:rows.map(({sql,...meta})=>({...meta,sha256:sha(sql)}))};
}
export function checkedRows(){
  const rows=packageRows();
  assert.deepEqual(lock(rows),JSON.parse(read(lockPath)));
  return rows;
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  if(process.argv[2]==='--print')console.log(JSON.stringify(lock(packageRows()),null,2));
  else console.log('Verified',checkedRows().length,'versioned review entries. No database action.');
}

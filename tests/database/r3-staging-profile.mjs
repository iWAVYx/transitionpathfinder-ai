// Staging-specific input checksums only. Never rewrite an installed routine.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {sha,read,checkedRows,lockPath} from './pr211-versioned-package.mjs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
export const profilePath='docs/production-readiness/proposals/r3-staging-profile.json';
export const pins=[
  ['47797991e8c4f44c7e8aa1bbcbc86b91','3a2442af183936796a14c9e37a0f861a'],
  ['9a381a8eea583a5ee6b30cf9ae723f94','4343dfddbe0f6e94fab7310c9783fdc7'],
  ['b47753f14f223ff3723f4810b400e415','4eb91f20c422279d84835337d1638454']
];
export const digest=x=>createHash('md5').update(x).digest('hex');
export function adapt(row) {
  let sql=row.sql;
  for(const [lf,crlf] of pins){
    if(!sql.includes(lf))continue;
    assert.equal(sql.split("'"+lf+"'").length,2);
    sql=sql.replace("'"+lf+"'","'"+crlf+"'");
    assert.ok(!sql.includes(lf));
  }
  return {...row,sql};
}
export function profile(rows) {
  const changes=rows.map((row,i)=>({entry:i+1,version:row.version,canonical:sha(row.sql),staging:sha(adapt(row).sql)}))
    .filter(x=>x.canonical!==x.staging);
  assert.equal(changes.length,15);
  return {project:'qgrertkqbwanerqqemph',hosted_authorized:false,base_sha256:sha(read(lockPath)),
    function_catalog:'fn|112|405055aae4406a2aa8cf701c757a64b7',changes};
}
export function stagingRows(){
  const rows=checkedRows();
  assert.deepEqual(profile(rows),JSON.parse(read(profilePath)));
  return rows.map(adapt);
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  if(process.argv[2]==='--print')console.log(JSON.stringify(profile(checkedRows()),null,2));
  else console.log('Verified staging profile for',stagingRows().length,'review entries.');
}

// Reconstruct only the three pre-patch website inputs for comparing historical
// database evidence. All SQL, ordering, role and worker pins remain current.
export function beforeDependencyPatch(candidate) {
  const previous = {
    "package.json":"1f296f5127aefac2ed5b0452cebd63b5b77bd9efb1ba6198807a82e61cad9f84",
    "bun.lock":"9179966d8704e193d644cbc177d473d72a87bdedb442c259d68ef03d57dfb3e9"
  };
  return {...candidate,
    website:{...candidate.website,fingerprint:"e6c78efce7d2dfbd889b1349f884c010ea5bf5988f9fa040d94046f8c842f87b"},
    configuration:candidate.configuration.map(f=>Object.hasOwn(previous,f.path)
      ? {...f,sha256:previous[f.path]} : f)};
}

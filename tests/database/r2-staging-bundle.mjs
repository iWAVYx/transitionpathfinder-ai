// Offline review bundle only. No deploy commands, keys, environment files or default project config.
import assert from "node:assert/strict";
import {copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync} from "node:fs";
import {join, dirname, resolve} from "node:path";
import {tmpdir} from "node:os";
import {fileURLToPath} from "node:url";
import {collectRuntimeSourceFiles, createRuntimeSourceFingerprint} from "../../scripts/runtime-source-fingerprint.mjs";
import {materialize, verifyFiles} from "./pr211-materialize.mjs";
import {source, sha, read} from "./pr211-versioned-package.mjs";
import {profilePath} from "./r3-staging-profile.mjs";
import {verify} from "./pr211-release-package.mjs";

function record() {
  verify(source);
  const profile=JSON.parse(read(profilePath));
  assert.equal(profile.project,"qgrertkqbwanerqqemph");
  assert.equal(profile.hosted_authorized,false);
  assert.equal(source.worker.length,4);
  return {project:profile.project,website:source.website,worker:source.worker,
    configuration_digests:source.configuration,staging_profile_sha256:sha(read(profilePath)),
    candidate_sha256:sha(JSON.stringify(source)),hosted_authorized:false,ready_for_cutover:false};
}

export function verifyBundle(dir) {
  const expected=record();
  const website=join(dir,"website");
  const files=readdirSync(dir,{recursive:true,withFileTypes:true});
  assert.ok(files.every(f=>f.isFile()||f.isDirectory()),"No links or special files");
  assert.deepEqual(readdirSync(dir).sort(),["bundle.json","database","website","worker"]);
  assert.deepEqual(JSON.parse(read(join(dir,"bundle.json"))),expected);
  assert.deepEqual(createRuntimeSourceFingerprint({rootDirectory:website}),source.website);
  const rows=verifyFiles(join(dir,"database"),true);
  const allowed=["bundle.json", ...collectRuntimeSourceFiles().map(f=>"website/"+f),
    ...readdirSync(join(dir,"database")).map(f=>"database/"+f)];
  for (const f of source.worker) {
    const name="worker/"+f.path;
    assert.equal(sha(readFileSync(join(dir,name))),f.sha256);
    allowed.push(name);
  }
  assert.deepEqual(files.filter(f=>f.isFile()).map(f=>join(f.parentPath,f.name).slice(dir.length+1)).sort(),allowed.sort());
  return {website:source.website.fileCount,worker:source.worker.length,sql:rows.length,
    bundle_sha256:sha(read(join(dir,"bundle.json")))};
}

export function prepareBundle() {
  const manifest=record();
  const dir=mkdtempSync(join(tmpdir(),"pr211-staging-review-"));
  try {
    const db=materialize(true);
    try {cpSync(db,join(dir,"database"),{recursive:true});}
    finally {rmSync(db,{recursive:true,force:true});}
    for(const [folder,paths] of [["website",collectRuntimeSourceFiles()],["worker",source.worker.map(f=>f.path)]]) {
      for(const path of paths) {
        const dest=join(dir,folder,path);
        mkdirSync(dirname(dest),{recursive:true,mode:0o700});
        copyFileSync(path,dest);
      }
    }
    writeFileSync(join(dir,"bundle.json"),JSON.stringify(manifest,null,2)+"\n",{mode:0o600,flag:"wx"});
    verifyBundle(dir);
    return dir;
  } catch(error) {
    rmSync(dir,{recursive:true,force:true});
    throw error;
  }
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  assert.equal(process.argv.length,2);
  const directory=prepareBundle();
  console.log({directory,...verifyBundle(directory)});
}

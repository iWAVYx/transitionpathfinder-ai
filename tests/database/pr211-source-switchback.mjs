// Rehearse local source selection. No hosted worker is started or scheduled.
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync,readFileSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRuntimeSourceFingerprint,RUNTIME_SOURCE_ENTRIES} from '../../scripts/runtime-source-fingerprint.mjs';
import {source,sha} from './pr211-versioned-package.mjs';

test('Offline website switchback restores the recorded staging release and leaves the worker absent',t=>{
  const temp=mkdtempSync(join(tmpdir(),'pr211-switchback-'));
  t.after(()=>rmSync(temp,{recursive:true,force:true}));
  const previous='7814afa7369bc4a74470457856fb6b7c71deaa6e';
  const inventory=JSON.parse(readFileSync(source.inventory.path));
  assert.equal(previous.slice(0,8),inventory.website.cloudflare);
  const worker='supabase/functions/ai-job-processor';
  function archive(commit,extra=[]) {
    return execFileSync('git',['archive','--format=tar',commit,'--',...RUNTIME_SOURCE_ENTRIES,...extra],
      {maxBuffer:128*1024*1024});
  }
  function restore(bytes,name,identity) {
    const rootDirectory=join(temp,name);
    mkdirSync(rootDirectory);
    execFileSync('tar',['-xf','-','-C',rootDirectory],{input:bytes});
    const {fingerprint,fileCount}=createRuntimeSourceFingerprint({rootDirectory});
    assert.deepEqual([fingerprint,fileCount],identity);
    return rootDirectory;
  }
  const original=archive(previous);
  const current=archive('HEAD',[worker]);
  const currentIdentity=[source.website.fingerprint,source.website.fileCount];
  const priorIdentity=[inventory.website.runtime_fingerprint,inventory.website.files];
  const live=restore(current,'candidate',currentIdentity);
  for(const f of source.worker)assert.equal(sha(readFileSync(join(live,f.path))),f.sha256);
  assert.throws(()=>restore(current,'mixed',priorIdentity),assert.AssertionError);
  const rolledBack=restore(original,'restored',priorIdentity);
  assert.throws(()=>readFileSync(join(rolledBack,worker,'index.ts')),{code:'ENOENT'});
});

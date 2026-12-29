// Offline only. This module has no SQL execution, deployment or ledger-write path.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRuntimeSourceFingerprint } from '../../scripts/runtime-source-fingerprint.mjs';
import { schemaStages } from './run-document-grant-full-schema.mjs';
import { applyChainSources, applyChainRolloutSql } from './document-apply-rollout-sql.mjs';

const base = 'docs/production-readiness/';
const proposals = base+'proposals/';
const archive = base+'evidence/document-staging-inventory-2026-12-15.json';
const manifest = proposals+'pr211-release-candidate.json';
const workflow = '.github/workflows/recommendation-save-boundary-review.yml';
const read = path => readFileSync(path,'utf8');
const hash = (bytes, algorithm='sha256') => createHash(algorithm).update(bytes).digest('hex');
const pin = path => ({path,sha256:hash(readFileSync(path))});
const version = path => path.split('/').pop().split('_')[0];

export function checkPrefix(chain,snapshot) {
  const {project,staging_ledger:ledger,snapshot:counts} = snapshot;
  assert.equal(project,'qgrertkqbwanerqqemph');
  assert.equal(counts.read_only,true);
  assert.equal(counts.filtered_relations,0);
  const ids = chain.map(x=>x.version);
  assert.ok(ids.every((id,i)=>/^\d{14}$/.test(id) && (!i || id>ids[i-1])));
  assert.equal(ledger.versions,210);
  assert.equal(ledger.latest,ids[209]);
  assert.equal(ledger.ordered_version_md5,hash(ids.slice(0,210).join(','),'md5'));
  assert.deepEqual(ledger.canonical_tail,chain.slice(210).map(({path,sha256})=>({path,sha256})));
  assert.equal(ledger.statement_equality_verified,false);
  return {observed_versions:210,canonical_tail:15,missing_statement_text:ledger.without_statement_text,
    statement_equality_verified:false,production_ledger_verified:false};
}

function replayOrder() {
  const steps = schemaStages(read('.github/workflows/migration-replay.yml'));
  const units = [];
  for (const [index,stage] of steps.entries()) {
    if (index===36) {
      assert.ok(stage.run.includes('applyChainRolloutSql'));
      units.push({kind:'atomic-apply',inputs:applyChainSources.map(entry=>pin(entry.path)),
        transaction_sha256:hash(applyChainRolloutSql)});
    }
    for (const [,path] of stage.run.matchAll(/-f (docs\/production-readiness\/proposals\/document-[\w-]+\.sql)/g)) {
      if (!/-(inventory|catalog)\.sql$/.test(path)) units.push({kind:'draft',inputs:[pin(path)]});
    }
  }
  assert.equal(units.flatMap(u=>u.inputs).length,41);
  const runners = [...read(workflow).matchAll(/node (tests\/database\/run-[\w-]+-schema\.mjs) /g)].map(m=>m[1]);
  assert.equal(runners.shift(),'tests/database/run-document-grant-full-schema.mjs');
  const first = 'tests/database/document-admin-grant-full-chain-review.sql';
  const last = 'tests/database/document-writer-privileges-native.test.mjs';
  for (const runner of [first,...runners,last]) {
    const paths = read(runner).match(/docs\/database-proposals\/[\w/-]+\.review\.sql/g);
    assert.equal(paths?.length,1,runner);
    units.push({kind:'separate-review',inputs:[pin(paths[0])],runner:pin(runner)});
  }
  const paths = units.flatMap(u=>u.inputs.map(f=>f.path));
  assert.equal(paths.length,71);
  assert.equal(new Set(paths).size,71);
  assert.equal(units.length,68);
  assert.deepEqual(paths.slice(41).sort(),readdirSync('docs/database-proposals',{recursive:true})
    .filter(f=>f.endsWith('.review.sql')).map(f=>'docs/database-proposals/'+f).sort());
  return units.map((unit,i)=>({review_order:i+1,...unit}));
}

export function build() {
  const canonical = readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort()
    .map(f=>({version:version(f),...pin('supabase/migrations/'+f)}));
  assert.equal(canonical.length,225);
  const inventory = JSON.parse(read(archive));
  const prefix = checkPrefix(canonical,inventory);
  const worker = readdirSync('supabase/functions/ai-job-processor',{recursive:true,withFileTypes:true})
    .filter(f=>f.isFile()).map(f=>f.parentPath+'/'+f.name).sort().map(pin);
  // Preserve the historical staging observation. Only the reviewed entrypoint
  // moved since then. The three helper files must still match byte for byte.
  const review=JSON.parse(read(base+'evidence/document-storage-scheduled-writer-inventory-2026-12-14.json'));
  const change=review.entries.find(row=>row.path==='supabase/functions/ai-job-processor/index.ts');
  assert.equal(change.review_date,'2026-12-16');
  assert.equal(change.previous_sha256,inventory.undeployed_worker_files.find(f=>f.path===change.path).sha256);
  assert.deepEqual(worker,inventory.undeployed_worker_files.map(f=>
    f.path===change.path ? {...f,sha256:change.sha256} : f));
  const units = replayOrder();
  const proofPath = base+'evidence/pr211-rehearsal-2026-12-15.json';
  const catalogPath = base+'evidence/pr211-routines-2026-12-15.json';
  const proof = JSON.parse(read(proofPath));
  assert.equal(proof.routine_catalog_sha256,pin(catalogPath).sha256);
  assert.equal(proof.routines,JSON.parse(read(catalogPath)).length);
  assert.equal(proof.rollback_verified,true);
  assert.equal(proof.full_backup_verified,false);
  assert.deepEqual(proof.separate_stages.map(x=>x.draft_sha256),
    units.filter(u=>u.kind==='separate-review').map(u=>u.inputs[0].sha256));
  return {schema:'pr211-offline-review-v1',ready_for_cutover:false,release_authorization_granted:false,
    hosted_actions:false,production_access:false,review_versions_assigned:false,
    website:createRuntimeSourceFingerprint(),worker,
    configuration:['vite.config.ts','wrangler.staging.toml','supabase/config.toml','package.json','bun.lock'].map(pin),
    rehearsal:pin(proofPath),routine_reference:pin(catalogPath),inventory:pin(archive),prefix,canonical,units,
    replay:['.github/workflows/migration-replay.yml',workflow,'tests/database/run-document-grant-full-schema.mjs',
      'tests/database/document-apply-rollout-sql.mjs',proposals+'document-apply-atomic-install-plan.json',
      'tests/database/run-pr211-rehearsal.mjs'].map(pin),
    inspections:['tests/database/pr211-impact-preflight.sql','tests/database/document-preinstall-inventory.sql',...['document-upload-chain-preflight',
      'document-reference-catalog','atomic-extraction-preflight','document-pause-drain-inventory',
      'document-text-completion-drain-inventory'].map(name=>proposals+name+'.sql')].map(pin)};
}

export function verify(candidate,expected=build()) {
  if (JSON.stringify(candidate)!==JSON.stringify(expected)) throw Error('Release inputs or order changed. Review required.');
}
if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const candidate = build();
  if (process.argv[2]==='--print' && process.argv.length===3) console.log(JSON.stringify(candidate,null,2));
  else {
    assert.equal(process.argv.length,2);
    verify(JSON.parse(read(manifest)),candidate);
    console.log('Offline review matched. 225 canonical files, 210 observed IDs, 15 remaining in-chain, 71 draft inputs in 68 review units. Hosted execution blocked.');
    console.log(candidate.website);
    console.log('Review sequence only. Stop before any target action.');
    for (const item of candidate.canonical.slice(candidate.prefix.observed_versions))
      console.log('Canonical tail',item.version,item.path);
    for (const unit of candidate.units)
      console.log('Review',unit.review_order,unit.kind,unit.inputs.map(x=>x.path.split('/').pop()).join(' + '));
  }
}

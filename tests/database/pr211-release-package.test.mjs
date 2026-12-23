import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {build,verify,checkPrefix} from './pr211-release-package.mjs';

const manifest = JSON.parse(readFileSync('docs/production-readiness/proposals/pr211-release-candidate.json'));
const evidence = JSON.parse(readFileSync(manifest.inventory.path));
const expected = build();
test('All pinned inputs match with a single atomic Apply transaction',()=>{
  verify(manifest,expected);
  const apply = manifest.units.filter(u=>u.kind==='atomic-apply');
  assert.equal(apply.length,1);
  assert.equal(apply[0].inputs.length,4);
  assert.equal(manifest.units[20],apply[0]);
  assert.ok(manifest.units.every(u=>u.inputs.every(i=>!/(inventory|preflight|catalog)\.sql$/.test(i.path))));
});
for(const [name,mutate] of Object.entries({
  target:s=>s.project='unknown',filtered:s=>s.snapshot.filtered_relations=1,
  missing:s=>s.staging_ledger.versions--,digest:s=>s.staging_ledger.ordered_version_md5='',
  tail:s=>s.staging_ledger.canonical_tail.reverse(),statementClaim:s=>s.staging_ledger.statement_equality_verified=true
})) test('Reject prefix drift in '+name,()=>{
  const invalid=structuredClone(evidence);
  mutate(invalid);
  assert.throws(()=>checkPrefix(manifest.canonical,invalid));
});
for(const [name,mutate] of Object.entries({
  duplicate:c=>c.canonical[2]=c.canonical[1], order:c=>c.units.reverse(), missing:c=>c.units.pop(),
  atomic:c=>c.units[20].inputs.reverse(), web:c=>c.website.fileCount++, worker:c=>c.worker.pop(),
  settings:c=>c.configuration[0].sha256='', authority:c=>c.ready_for_cutover=true
})) test('Reject package drift in '+name,()=>{
  const invalid=structuredClone(manifest);
  mutate(invalid);
  assert.throws(()=>verify(invalid,expected),/Release inputs/);
});

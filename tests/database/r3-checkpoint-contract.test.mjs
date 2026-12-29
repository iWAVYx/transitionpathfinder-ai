import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

const workflow=readFileSync('.github/workflows/pr211-staging-checkpoint.yml','utf8');
const script=readFileSync('tests/database/r3-checkpoint.py','utf8');
const recipient=readFileSync('tests/database/r3-mac-recipient.txt','utf8');

test('Only a protected staging job may request a real checkpoint',()=>{
  assert.match(workflow,/environment: staging/);
  assert.match(workflow,/needs: rehearsal/);
  assert.match(workflow,/github\.run_attempt == 1/);
  assert.deepEqual(workflow.match(/secrets\.[A-Z_]+/g),['secrets.STAGING_DB_PASSWORD']);
  assert.doesNotMatch(workflow,/pull_request|workflow_dispatch|production|write-all/);
  assert.match(script,/PGSSLMODE=verify-full/);
  assert.match(script,/qgrertkqbwanerqqemph/);
  assert.match(script,/SELECT pg_export_snapshot\(\)/);
  assert.match(script,/--snapshot=/);
});
test('Only ciphertext is transferable after the disposable restore',()=>{
  assert.match(recipient,/^age1[a-z0-9]+\n$/);
  assert.ok(script.includes(createHash('sha256').update(recipient).digest('hex')));
  assert.match(script,/--network','none/);
  assert.ok(script.indexOf('require(after==summary)')<script.indexOf('f.write(ciphertext)'));
  assert.match(workflow,/retention-days: 1/);
  assert.deepEqual(workflow.match(/^\s+path: .+$/gm)?.map(s=>s.trim()),['path: ${{ runner.temp }}/r3-staging.dump.age']);
  assert.equal(workflow.match(/actions\/upload-artifact@/g)?.length,1);
  assert.doesNotMatch(script,/print\(.*(?:secret|\.stderr|\.stdout)/);
});
test('The missing grant target exists only in disposable databases without login',()=>{
  const role='CREATE ROLE staging_billing_verifier NOLOGIN;';
  assert.equal(script.match(/CREATE ROLE /g)?.length,2);
  assert.equal(script.split(role).length,3);
  assert.ok(script.slice(script.indexOf('if not real:',script.indexOf('def main')),script.indexOf('dump,summary=capture()')).includes(role));
  assert.ok(script.includes("local(clone,'"+role+"')"));
  assert.match(script,/SELECT rolcanlogin FROM pg_roles/);
  assert.ok(script.includes("has_table_privilege('staging_billing_verifier','public.r3_sample','SELECT')"));
  assert.doesNotMatch(script.slice(script.indexOf('def source_command'),script.indexOf('def main')), /CREATE ROLE|GRANT /);
});
test('Only the clone can reconcile the three PostgreSQL grouping variants',()=>{
  const capture=script.slice(script.indexOf('def capture():'),script.indexOf('def main():'));
  assert.ok(capture.includes("send(checksql+"));
  assert.ok(capture.includes("==evidence['observed_catalog']"));
  assert.doesNotMatch(capture,/clone_checks/);
  assert.equal(script.match(/clone_checks\(\)/g)?.length,2);
  assert.match(script,/after=local\(clone,.*clone_checks\(\)/);
  assert.match(script,/nested=header\+'\('\+terms\+'\) AND '/);
  assert.match(script,/WHEN starts_with\(v,.*substr\(v,\{len\(flat\)\+1\}\)/);
  assert.match(script,/ELSE v END AS v/);
  assert.ok(script.indexOf('require(after==summary)')>script.lastIndexOf('clone_checks()'));
});

test('The frozen checkpoint requires both sites, fresh receipts and restored Storage restrictions',()=>{
  const digest = path => createHash('sha256').update(readFileSync(path)).digest('hex');
  for (const file of ['check.sql.review','hold.sql.review'])
    assert.ok(script.includes(digest('tests/database/r3-window/'+file)));
  assert.match(script,/first\+observe\(\)/);
  assert.match(script,/else:\s+phase='verify frozen staging'\s+verify_window\(\)\s+dump,summary=capture/);
  assert.match(script,/send\(policy_guard\)\s+send\(checksql/);
  assert.match(script,/local\(clone,'BEGIN READ ONLY;'\+policy_guard\+'ROLLBACK;','r3_recovery'\)/);
  assert.ok(script.indexOf("phase='restore policy check'")<script.indexOf("phase='Mac encryption'"));
  assert.ok(script.includes("local(src,'ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;'+"));
  assert.ok(script.includes('SELECT relrowsecurity'));
});

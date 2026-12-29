// Staging only. Generate one read-only snapshot, then compare booleans privately.
// This cannot certify the absence of external clients, calls or writes after capture.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {snapshot,compare} from './r3-final-review.mjs';
import {verifyPlan} from './r34-staging-plan.mjs';

export const activity=String.raw`
SELECT json_build_object(
  'jobs_idle', NOT EXISTS(SELECT FROM public.ai_jobs
    WHERE status IS DISTINCT FROM 'completed' OR locked_at IS NOT NULL),
  'http_idle',NOT EXISTS(SELECT FROM net.http_request_queue),
  'known_schedules', (SELECT count(*)=2 AND
    count(*) FILTER (WHERE jobname='channel-retention-purge' AND schedule='15 3 * * *'
      AND regexp_replace(command,'[[:space:]]','','g')='SELECTpublic.channel_retention_purge();')=1 AND
    count(*) FILTER (WHERE jobname='release-expired-license-allocations' AND schedule='17 * * * *'
      AND regexp_replace(command,'[[:space:]]','','g')='SELECTpublic.release_expired_license_allocations();')=1
      FROM cron.job WHERE active),
  'no_prior_hold',NOT EXISTS(SELECT FROM pg_policy WHERE polrelid='storage.objects'::regclass
    AND starts_with(polname::text,'tf211_hold_')),
  'client_roles', (SELECT count(*)=2 FROM pg_roles WHERE rolname IN ('anon','authenticated')
    AND NOT rolsuper AND NOT rolbypassrls),
  'visibility', NOT row_security_active('public.ai_jobs'::regclass)
    AND NOT row_security_active('net.http_request_queue'::regclass)
    AND NOT row_security_active('cron.job'::regclass)
);
`;
export function query(){
  const original=snapshot();
  assert.match(original,/ROLLBACK;\s*$/);
  return original.replace(/ROLLBACK;\s*$/,()=>activity+'ROLLBACK;\n');
}
export function verifyActivity(row) {
  assert.deepEqual(row,{jobs_idle:true,http_idle:true,known_schedules:true,
    no_prior_hold:true,client_roles:true,visibility:true});
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url){
  try {
    verifyPlan();
    assert.equal(process.argv.length,3);
    if(process.argv[2]==='sql')process.stdout.write(query());
    else {
      assert.equal(process.argv[2],'compare');
      const lines=readFileSync(0,'utf8').trim().split(/\r?\n/);
      assert.equal(lines.length,11);
      const row=JSON.parse(lines.pop());
      const checks=compare(lines.join('\n'));
      const names=['jobs_idle','http_idle','known_schedules','no_prior_hold','client_roles','visibility'];
      const flags=Object.fromEntries(names.map(k=>[k,row[k]===true]));
      console.log(JSON.stringify({checks,flags,external_activity_confirmed:false,frozen:false}));
      verifyActivity(row);
      assert.ok(Object.values(checks).every(Boolean));
    }
  }catch{
    console.error('Stop before the freeze. Incomplete read visibility, changed state or pending work.');
    process.exitCode=1;
  }
}

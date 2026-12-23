// Build one read-only observation. No database connection, credentials or row output.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {readFileSync} from 'node:fs';
import {read,source} from './pr211-versioned-package.mjs';
import {verifyPlan} from './r34-staging-plan.mjs';

const baseline=JSON.parse(read('docs/production-readiness/evidence/r3-staging-verification-2026-12-15.json'));
const expected=JSON.parse(read('docs/production-readiness/evidence/r34-storage-permissions-2026-12-16.json'));
const start='BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;';
function body(name) {
  const sql=read('tests/database/'+name+'.sql');
  const parts=sql.split(start);
  assert.equal(parts.length,2);
  assert.match(parts[1],/(COMMIT|ROLLBACK);\s*$/);
  return parts[1].replace(/(COMMIT|ROLLBACK);\s*$/,'');
}
export function snapshot() {
  return [start,body('r34-role-inspection'),body('r34-staging-receipt'),
    body('r3-staging-catalog'),body('pr211-impact-preflight'),
    `SELECT json_build_object(
      'documents_empty',NOT EXISTS(SELECT FROM public.documents),
      'objects_empty',NOT EXISTS(SELECT FROM storage.objects),
      'pipeline_empty',NOT EXISTS(SELECT FROM public.document_pipeline_runs),
      'summaries_clear',NOT EXISTS(SELECT FROM public.ai_jobs WHERE job_type='document_summary'
        AND (status IS DISTINCT FROM 'completed' OR locked_at IS NOT NULL)),
      'legacy_controls',to_regclass('public.document_operation_leases') IS NULL
        AND to_regclass('public.document_capacity_policy') IS NULL
        AND to_regclass('public.document_text_save_completions') IS NULL);
ROLLBACK;
`].join('\n');
}

export function compare(raw) {
  const lines=raw.trim().split(/\r?\n/);
  assert.equal(lines.length,10);
  const flags=JSON.parse(lines[0]), receipt=JSON.parse(lines[1]);
  const impact=JSON.parse(lines[8]), work=JSON.parse(lines[9]);
  // This is a preliminary observation, never a comparison against a frozen receipt.
  const check=fn=>{try{fn();return true;}catch{return false;}};
  return {
    permissions:check(()=>assert.deepEqual(flags,expected.flags)),
    baseline:check(()=>{
      assert.match(receipt.prefix,/^[0-9a-f]{64}$/);
      assert.deepEqual(receipt,{total:210,versions:baseline.ledger.version_digest,prefix:receipt.prefix,
        missing:baseline.ledger.missing,suffix:[],server:baseline.server,ordinary:true,role:'postgres',ledger_access:true});
      assert.deepEqual(impact.ledger.map(r=>r.version),source.canonical.slice(0,210).map(r=>r.version));
      assert.deepEqual(impact.ledger.filter(r=>r.statement_digest===null).map(r=>r.version),baseline.ledger.missing);
      assert.ok(impact.ledger.every(r=>r.statement_digest===null || /^[0-9a-f]{32}$/.test(r.statement_digest)));
    }),
    catalog:check(()=>assert.deepEqual(lines.slice(2,8),baseline.observed_catalog)),
    impact:check(()=>{
      const {ledger,...counts}=impact;
      assert.deepEqual(counts,{missing_student:0,missing_uploader:0,missing_required_acknowledgement:0,
        retention_review:0,unlinked_objects:0,pipeline_scope_mismatch:0,missing_extraction_prompt:0,
        ready_for_cutover:false,cleanup_authorized:false});
    }),
    work:check(()=>assert.deepEqual(work,{documents_empty:true,objects_empty:true,pipeline_empty:true,
      summaries_clear:true,legacy_controls:true}))
  };
}

if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  try {
    verifyPlan();
    assert.equal(process.argv.length,3);
    if(process.argv[2]==='sql')process.stdout.write(snapshot());
    else {
      assert.equal(process.argv[2],'compare');
      const result=compare(readFileSync(0,'utf8'));
      console.log(JSON.stringify({checks:result,frozen:false,ready_for_cutover:false}));
      if(!Object.values(result).every(Boolean))process.exitCode=1;
    }
  } catch {
    console.error('Invalid or incomplete staging review. Stop before entry 1.');
    process.exitCode=1;
  }
}

// Only a synthetic loopback job. The parent stops this process at an exact IPC checkpoint.
import { pathToFileURL } from 'node:url';
import { claimAdmittedSummaryOperation, runClaimedSummaryOperation } from '../../supabase/functions/ai-job-processor/document-operation-admission.ts';
const [database,id,phase] = process.argv.slice(2);
const env = process.env;
if (!process.send || env.GITHUB_ACTIONS !== 'true' || !/^tf_doc_path_[a-f0-9]{32}$/.test(database) ||
    env.PGHOST !== 'localhost' || env.PGUSER !== 'supabase_admin' || env.PGPASSWORD !== 'postgres' ||
    !env.PATHWAY_HISTORY_PG_MODULE?.startsWith('/')) throw Error('Disposable subprocess required');
const pg = await import(pathToFileURL(env.PATHWAY_HISTORY_PG_MODULE));
const client = new (pg.default ?? pg).Client({database,host:'127.0.0.1',statement_timeout:5000});
await client.connect();
const job = (await client.query('SELECT id,student_id,triggered_by_user_id,attempts FROM public.ai_jobs WHERE id=$1',[id])).rows[0];
await client.query('SET ROLE service_role');
function suspend() {
  process.send(phase);
  return new Promise(()=>{});
}
const service = {
  async rpc(name,args) {
    if (name === 'claim_admitted_document_summary') {
      const result = await client.query('SELECT public.claim_admitted_document_summary($1,$2) AS receipt',[args._job_id,args._expected_attempt]);
      if (phase === 'claim-reply-lost') return suspend();
      return {data:result.rows[0].receipt,error:null};
    }
    if (name !== 'finish_document_operation' || phase !== 'hold-reply-lost' || args._outcome !== 'needs_review')
      throw Error('Unexpected completion');
    await client.query('SELECT public.finish_document_operation(_operation_id=>$1,_actor_id=>$2,_receipt_id=>$3,_outcome=>$4)',
      [args._operation_id,args._actor_id,args._receipt_id,args._outcome]);
    return suspend();
  }
};
const claim = await claimAdmittedSummaryOperation(service,job);
await runClaimedSummaryOperation(service,claim,async()=>{
  if (phase === 'provider-pending') return suspend();
  throw Error('Simulated uncertain provider response');
});

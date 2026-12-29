import { readReportPages } from "./report-query-pages";
import { assertPrivateStudent } from "./private-history-access.server";
import { assertExpectedViewer } from "./viewer-intent";
export const BRIDGE_LOAD_FAILED="BridgeForward records could not be loaded. Please refresh and try again.";
type Context={supabase:any;userId:string};
export async function assertBridgeReader(context:Context,student:string){
 await assertPrivateStudent(context,student);
 const role=await context.supabase.rpc("is_partner_only",{_user_id:context.userId});
 if(role.error!==null||role.data!==false)throw Error(BRIDGE_LOAD_FAILED);
}
export async function readBridgeRecords(context:Context,input:{studentId:string;expected_viewer_id?:string},table:'bridgeforward_profiles'|'high_school_options'|'high_school_fit_reviews'|'bridgeforward_readiness_snapshots'){
 try{
  assertExpectedViewer(input,context.userId);await assertBridgeReader(context,input.studentId);
  let rows:any[];
  if(table==='bridgeforward_profiles'||table==='high_school_fit_reviews'){
   const result=await context.supabase.from(table).select('*').eq('student_id',input.studentId).maybeSingle();
   if(result.error||result.data===undefined)throw Error();rows=result.data?[result.data]:[];
  }else rows=await readReportPages<any>((from,to)=>{
   let query=context.supabase.from(table).select('*',{count:'exact'}).eq('student_id',input.studentId);
   query=table==='high_school_options'?query.order('rank',{ascending:true,nullsFirst:false}).order('created_at',{ascending:true}):query.order('version',{ascending:false});
   return query.order('id').range(from,to);
  });
  if(rows.some(row=>!row||typeof row.id!=='string'||!row.id||row.student_id!==input.studentId)||new Set(rows.map(row=>row.id)).size!==rows.length)throw Error();
  await assertBridgeReader(context,input.studentId);return rows;
 }catch{throw Error(BRIDGE_LOAD_FAILED);}
}

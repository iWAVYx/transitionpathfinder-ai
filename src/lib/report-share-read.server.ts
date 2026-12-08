import {readReportPages} from './report-query-pages';
import {assertPrivateStudent} from './private-history-access.server';
export async function readReportShareRows(context:{supabase:any;userId:string},reportId:string){
 try {
  const parent=async()=>{const {data,error}=await context.supabase.from('pathway_reports').select('id,user_id,student_id').eq('id',reportId).maybeSingle();if(error||!data||data.id!==reportId)throw Error();if(data.student_id)await assertPrivateStudent(context,data.student_id);else if(data.user_id!==context.userId)throw Error();return data;};
  const before=await parent();
  const rows=await readReportPages<any>((from,to)=>context.supabase.from('share_tokens').select('*',{count:'exact'}).eq('report_id',reportId).order('created_at',{ascending:false}).order('id').range(from,to));
  if(rows.some(r=>typeof r.id!=='string'||!r.id||r.report_id!==reportId)||new Set(rows.map(r=>r.id)).size!==rows.length)throw Error();
  const after=await parent();if(after.student_id!==before.student_id||after.user_id!==before.user_id)throw Error();
  return rows;
 }catch{throw new Error('Share links could not be loaded. Please try again.');}
}

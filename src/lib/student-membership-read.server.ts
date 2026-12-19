import {readReportPages} from './report-query-pages';
import {assertPrivateStudent} from './private-history-access.server';
import type {Guardian,TeamMember} from './student-membership.functions';
export async function readMembershipRows(context:{supabase:any;userId:string},studentId:string):Promise<{guardians:Guardian[];team:TeamMember[]}>{
 try {
  await assertPrivateStudent(context,studentId);
  const load=async<T extends {id:string;student_id:string}>(table:string)=>{
   const rows=await readReportPages<T>((from,to)=>context.supabase.from(table).select('*',{count:'exact'}).eq('student_id',studentId).order('created_at').order('id').range(from,to));
   if(rows.some(r=>typeof r.id!=='string'||!r.id||r.student_id!==studentId)||new Set(rows.map(r=>r.id)).size!==rows.length)throw Error();
   return rows;
  };
  const [guardians,team]=await Promise.all([load<Guardian>('student_guardians'),load<TeamMember>('student_team_members')]);
  await assertPrivateStudent(context,studentId);
  return {guardians,team};
 }catch{throw new Error('Membership could not be loaded. Please try again.');}
}

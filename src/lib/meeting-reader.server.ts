import {readReportPages} from './report-query-pages';
import {assertExpectedViewer} from './viewer-intent';
import {z} from 'zod';
const row=z.object({id:z.string().uuid(),student_id:z.string().uuid(),updated_at:z.string().datetime({offset:true})}).passthrough();
export async function readSavedMeeting(client:any,actor:string,intent:{id:string;expected_viewer_id?:string}){
 assertExpectedViewer(intent,actor);
 try{
  const first=await client.from('meetings').select('*').eq('id',intent.id).single();if(first.error!==null)throw Error();const meeting=row.parse(first.data);if(meeting.id!==intent.id)throw Error();
  async function access(){const r=await client.rpc('can_access_student',{_user_id:actor,_student_id:meeting.student_id}),p=await client.rpc('is_partner_only',{_user_id:actor});if(r.error!==null||r.data!==true||p.error!==null||p.data!==false)throw Error();}
  await access();
  async function children(table:string,order:string){const rows=await readReportPages((from,to)=>client.from(table).select('*',{count:'exact'}).eq('meeting_id',intent.id).order(order,{ascending:true}).order('id',{ascending:true}).range(from,to));const ids=new Set<string>();for(const item of rows){const r=z.object({id:z.string().uuid(),meeting_id:z.literal(intent.id)}).passthrough().parse(item);if(ids.has(r.id))throw Error();ids.add(r.id);}return rows;}
  const [agenda,questions,actions]=await Promise.all([children('meeting_agenda_items','position'),children('meeting_questions','created_at'),children('meeting_action_items','created_at')]);
  const last=await client.from('meetings').select('id,student_id,updated_at').eq('id',intent.id).single();if(last.error!==null)throw Error();const final=row.parse(last.data);if(final.id!==meeting.id||final.student_id!==meeting.student_id||final.updated_at!==meeting.updated_at)throw Error();
  await access();const edit=await client.rpc('can_edit_student',{_user_id:actor,_student_id:meeting.student_id});if(edit.error!==null||typeof edit.data!=='boolean')throw Error();
  return{meeting,agenda,questions,actions,canEdit:edit.data};
 }catch{throw Error('The complete saved meeting could not be loaded. Please reload before making changes.');}
}
export async function readMeetingList(client:any,actor:string,intent:{student_id?:string;expected_viewer_id?:string}){
 assertExpectedViewer(intent,actor);
 try{
  async function partner(){const p=await client.rpc('is_partner_only',{_user_id:actor});if(p.error!==null||p.data!==false)throw Error();}
  await partner();
  const load=()=>readReportPages((from,to)=>{let q=client.from('meetings').select('*',{count:'exact'}).order('scheduled_at',{ascending:false,nullsFirst:false}).order('id',{ascending:true});if(intent.student_id)q=q.eq('student_id',intent.student_id);return q.range(from,to);});
  const rows=z.array(row).parse(await load());if(new Set(rows.map(r=>r.id)).size!==rows.length||intent.student_id&&rows.some(r=>r.student_id!==intent.student_id))throw Error();
  for(const student of new Set([...rows.map(r=>r.student_id),...(intent.student_id?[intent.student_id]:[])])){const access=await client.rpc('can_access_student',{_user_id:actor,_student_id:student});if(access.error!==null||access.data!==true)throw Error();}
  const final=z.array(row).parse(await load());if(JSON.stringify(final)!==JSON.stringify(rows))throw Error();await partner();return rows;
 }catch{throw Error('The complete meeting list could not be loaded. Please try again.');}
}

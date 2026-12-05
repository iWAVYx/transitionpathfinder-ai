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

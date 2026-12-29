import {z} from 'zod';
import {assertExpectedViewer,viewerIntentSchema} from './viewer-intent';
import {progressTimestampKey} from './progress-contract';
import type {Meeting} from './meetings.functions';
export const meetingIntentSchema=z.object({meeting_id:z.string().uuid(),student_id:z.string().uuid(),expected_updated_at:z.string().datetime({offset:true}),...viewerIntentSchema.shape});
export type MeetingIntent=z.infer<typeof meetingIntentSchema>;
const stamp=z.string().datetime({offset:true});
const meeting=z.object({id:z.string().uuid(),student_id:z.string().uuid(),title:z.string(),status:z.enum(['upcoming','completed','cancelled']),updated_at:stamp}).passthrough();
const failed=()=>Error("We couldn't confirm this meeting change. Reload the saved meeting before trying again.");
export async function writeMeeting(client:any,actor:string,operation:string,intent:MeetingIntent,recordId:string|null,patch:Record<string,unknown>){
 assertExpectedViewer(intent,actor);
 try{
  const result=await client.rpc('write_student_meeting',{_operation:operation,_student_id:intent.student_id,_expected_viewer_id:actor,_meeting_id:intent.meeting_id,_expected_updated_at:intent.expected_updated_at,_record_id:recordId,_patch:patch});
  if(result.error!==null)throw failed();
  const r=z.object({schema:z.literal('meeting-write-v1'),operation:z.literal(operation),actor_id:z.literal(actor),student_id:z.literal(intent.student_id),meeting_id:z.literal(intent.meeting_id),expected_updated_at:stamp,meeting,record:z.record(z.string(),z.union([z.string(),z.number(),z.boolean(),z.null()])).nullable()}).strict().parse(result.data);
  if(r.meeting.id!==intent.meeting_id||r.meeting.student_id!==intent.student_id||progressTimestampKey(r.expected_updated_at)!==progressTimestampKey(intent.expected_updated_at)||progressTimestampKey(r.meeting.updated_at)<=progressTimestampKey(intent.expected_updated_at))throw failed();
  const saved=operation==='fields'?r.meeting:r.record;
  if(!saved||(operation!=='fields'&&(saved.id!==recordId||saved.meeting_id!==intent.meeting_id)))throw failed();
  for(const [k,v]of Object.entries(patch))if(k==='scheduled_at'&&typeof v==='string'&&typeof saved[k]==='string'?progressTimestampKey(v)!==progressTimestampKey(saved[k] as string):saved[k]!==v)throw failed();
  return {ok:true as const,meeting:r.meeting as unknown as Meeting,record:r.record};
 }catch{throw failed();}
}
export const defaultMeetingAgenda=['Welcome and introductions','Student strengths and progress','Family hopes and concerns','Goal updates','Postsecondary planning','Action items and next steps'];
export async function createMeetingAtomic(client:any,actor:string,intent:{student_id:string;request_id:string;expected_viewer_id?:string},patch:Record<string,unknown>){
 assertExpectedViewer(intent,actor);
 try{
  const result=await client.rpc('create_student_meeting',{_student_id:intent.student_id,_expected_viewer_id:actor,_request_id:intent.request_id,_patch:patch});if(result.error!==null)throw failed();
  const r=z.object({schema:z.literal('meeting-create-v1'),actor_id:z.literal(actor),student_id:z.literal(intent.student_id),request_id:z.literal(intent.request_id),meeting,agenda:z.array(z.object({id:z.string().uuid(),meeting_id:z.literal(intent.request_id),position:z.number().int(),title:z.string()}).passthrough()).length(6),event:z.object({id:z.string().uuid(),student_id:z.literal(intent.student_id),actor_id:z.literal(actor),kind:z.literal('meeting.scheduled'),ref_table:z.literal('meetings'),ref_id:z.literal(intent.request_id),title:z.string(),body:z.string().nullable()}).passthrough()}).strict().parse(result.data);
  if(r.meeting.id!==intent.request_id||r.meeting.student_id!==intent.student_id||r.meeting.created_by!==actor||r.meeting.status!=='upcoming'||r.event.title!==`Meeting scheduled: ${patch.title}`||r.event.body!==(patch.scheduled_at?`Scheduled for ${patch.scheduled_at}`:null)||new Set(r.agenda.map(a=>a.id)).size!==6||r.agenda.some((a,i)=>a.position!==i||a.title!==defaultMeetingAgenda[i]))throw failed();
  for(const[k,v]of Object.entries(patch))if(v!==undefined&&(k==='scheduled_at'&&typeof v==='string'&&typeof r.meeting[k]==='string'?progressTimestampKey(v)!==progressTimestampKey(r.meeting[k] as string):r.meeting[k]!==v))throw failed();
  return r.meeting as unknown as Meeting;
 }catch{throw failed();}
}
export async function resolveMeetingCreation(client:any,actor:string,intent:{student_id:string;request_id:string;expected_viewer_id?:string}){
 assertExpectedViewer(intent,actor);
 try{const result=await client.rpc('resolve_student_meeting_creation',{_student_id:intent.student_id,_expected_viewer_id:actor,_request_id:intent.request_id});if(result.error!==null)throw failed();
  return z.object({schema:z.literal('meeting-create-outcome-v1'),actor_id:z.literal(actor),student_id:z.literal(intent.student_id),request_id:z.literal(intent.request_id),state:z.enum(['committed','cancelled'])}).strict().parse(result.data);
 }catch{throw failed();}
}

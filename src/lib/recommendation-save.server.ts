import { z } from "zod";
import { recommendationOutcome } from "./recommendation-save-intent";
type Input = {student_id:string;request_id:string;source_kind:"resource"|"partner";source_id:string;title:string;next_step?:string;context_note?:string;related_goal_area?:string;event_date?:string};
const failed = () => Error("We couldn't confirm this recommendation was saved. Check the earlier save before trying again.");
export async function saveRecommendationFollowup(client:any,actor:string,kind:"calendar"|"prep",input:Input) {
 try {
  const fields = {source_kind:input.source_kind,source_id:input.source_id,title:input.title,next_step:input.next_step,context_note:input.context_note,related_goal_area:input.related_goal_area,...(kind==="calendar"?{event_date:input.event_date}:{})};
  const reply=await client.rpc("save_recommendation_followup",{_actor:actor,_student:input.student_id,_request:input.request_id,_kind:kind,_input:fields});
  if(reply.error!==null)throw failed();
  const receipt=z.object({schema:z.literal("recommendation-save-v1"),actor_id:z.literal(actor),student_id:z.literal(input.student_id),request_id:z.literal(input.request_id),kind:z.literal(kind),state:z.enum(["committed","cancelled"]),row:z.record(z.string(),z.unknown()).nullable()}).strict().parse(reply.data);
  if(receipt.state==="cancelled") {
   if(kind!=="prep"||receipt.row!==null)throw failed();
   return {ok:false as const,reason:"no_upcoming_meeting" as const,message:"No upcoming meeting found. Schedule a PPT/IEP/transition meeting to queue this for discussion.",request_id:input.request_id,student_id:input.student_id,kind};
  }
  const first=kind==="calendar"?(input.source_kind==="resource"?"Follow-up reminder from a recommended resource.":"Follow-up reminder from a recommended partner."):(input.source_kind==="resource"?"Discuss this recommended resource: ":"Discuss this potential partner: ")+input.title;
  const detail=[first,input.next_step?(kind==="calendar"?"Next step: ":"Suggested next step: ")+input.next_step:null,input.context_note||null].filter(Boolean).join("\n\n");
  const row=receipt.row;
  const expected=kind==="calendar"?{id:input.request_id,student_id:input.student_id,owner_user_id:actor,title:(input.source_kind==="resource"?"Review: ":"Follow up: ")+input.title,detail,event_date:input.event_date,visibility:"private",event_type:input.source_kind==="resource"?"Resource Follow-Up":"Partner Outreach Follow-Up",status:"scheduled",all_day:true,source_type:"manual",reminder_settings:[]}:{id:input.request_id,student_id:input.student_id,category:"follow_up",content:detail};
  if(!row||Object.entries(expected).some(([k,v])=>JSON.stringify(row[k])!==JSON.stringify(v))||(kind==="prep"&&!z.string().uuid().safeParse(row.meeting_id).success))throw failed();
  return {ok:true as const,request_id:input.request_id,student_id:input.student_id,kind,...(kind==="calendar"?{event_id:input.request_id,event_date:input.event_date}:{prep_item_id:input.request_id,meeting_id:row.meeting_id as string})};
 } catch {throw failed();}
}
export async function resolveRecommendationFollowup(client:any,actor:string,input:{student_id:string;request_id:string;kind:"calendar"|"prep"}) {
 try {
  const reply=await client.rpc("resolve_recommendation_followup",{_actor:actor,_student:input.student_id,_request:input.request_id,_kind:input.kind});if(reply.error!==null)throw failed();
  const r=recommendationOutcome.parse(reply.data);
  if(r.actor_id!==actor||r.student_id!==input.student_id||r.request_id!==input.request_id||r.kind!==input.kind)throw failed();return r;
 } catch {throw Error("We couldn't check the earlier recommendation save. Keep it paused and try checking again.");}
}

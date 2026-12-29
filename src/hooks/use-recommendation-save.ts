import { useRef,useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { checkRecommendationFollowup } from "@/lib/recommendation-actions.functions";
import { beginRecommendationSave,readRecommendationSave,confirmRecommendationSave,recommendationOutcome } from "@/lib/recommendation-save-intent";
import { toast } from "sonner";
import type { usePlanningLifetime } from "./use-planning-lifetime";
export function useRecommendationSave(student:string,lifetime:ReturnType<typeof usePlanningLifetime>){
 const check=useServerFn(checkRecommendationFollowup);const [,render]=useState(0);const checking=useRef(false);
 let pending:ReturnType<typeof readRecommendationSave>=null;let unavailable=false;
 try {if(lifetime.viewerId)pending=readRecommendationSave(lifetime.viewerId,student);}catch{unavailable=true;}
 async function save(kind:"calendar"|"prep",input:any,send:(arg:any)=>Promise<any>){
  if(!lifetime.viewerId)throw Error("Please sign in again.");
  const actor=lifetime.viewerId;const intent=beginRecommendationSave(actor,student,kind);render(n=>n+1);
  const result=await send({data:{...input,request_id:intent.request_id,student_id:student,expected_viewer_id:actor}});
  if(!lifetime.current())return result;
  if(!result||result.request_id!==intent.request_id||result.student_id!==student||result.kind!==kind||(result.ok!==true&&!(kind==="prep"&&result.ok===false&&result.reason==="no_upcoming_meeting")))throw Error("We couldn't confirm this save. Check the earlier recommendation save.");
  confirmRecommendationSave(actor,student,intent);render(n=>n+1);return result;
 }
 async function checkEarlier(){
  if(checking.current||!pending||!lifetime.viewerId)return;checking.current=true;
  const actor=lifetime.viewerId,intent=pending;
  try {const r=recommendationOutcome.parse(await check({data:{...intent,student_id:student,expected_viewer_id:actor}}));if(!lifetime.current())return;
   if(r.actor_id!==actor||r.student_id!==student||r.request_id!==intent.request_id||r.kind!==intent.kind)throw Error();
   confirmRecommendationSave(actor,student,intent);lifetime.confirmRead();render(n=>n+1);
   toast.message(r.state==="cancelled"?"The earlier recommendation was not saved. You can review it and try again.":r.remaining?"The earlier recommendation was saved.":"The earlier recommendation was saved and has since been removed.");
  }catch{if(lifetime.current())toast.error("We couldn't check the earlier recommendation save. Please try checking again.");}finally{checking.current=false;}
 }
 return {save,checkEarlier,blocked:!!pending||unavailable,canCheck:!!pending&&!unavailable};
}

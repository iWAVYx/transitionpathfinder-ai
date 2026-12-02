export async function writeBridgeRecord(context:{supabase:any;userId:string},data:any,operation:string,patch:Record<string,unknown>){
 const failure="This change was not confirmed. Check the current records before trying again.";
 if(context.userId!==data.expected_viewer_id)throw Error("Your account changed. Reload before continuing.");
 const target=data.expected?.id??data.request_id;
 if(data.id&&data.id!==target)throw Error(failure);
 try{const {data:receipt,error}=await context.supabase.rpc('apply_bridgeforward_write',{_request:data.request_id,_actor:context.userId,_student:data.student_id,_operation:operation,_target:target,_expected:data.expected?.updated_at??null,_patch:patch});
 if(error||receipt?.confirmed!==true||receipt.request_id!==data.request_id||receipt.actor_id!==context.userId||receipt.student_id!==data.student_id||receipt.operation!==operation||receipt.id!==target)throw Error();
 return{ok:true as const,id:target,receipt};
 }catch{throw Error(failure);}
}
export async function resolveBridgeRequest(context:{supabase:any;userId:string},student:string,request?:string){
 if(!request)return null;
 try{const {data,error}=await context.supabase.rpc('resolve_bridgeforward_write',{_request:request,_actor:context.userId,_student:student});if(error||data?.resolved!==true||data.request_id!==request||data.actor_id!==context.userId||data.student_id!==student)throw Error();return request;}catch{throw Error("The previous change could not be checked. Please try again.");}
}

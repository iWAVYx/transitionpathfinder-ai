import { z } from "zod";
export const recommendationOutcome=z.object({schema:z.literal("recommendation-outcome-v1"),actor_id:z.string(),student_id:z.string(),request_id:z.string().uuid(),kind:z.enum(["calendar","prep"]),state:z.enum(["committed","cancelled"]),remaining:z.boolean()}).strict().refine(v=>v.state!=="cancelled"||!v.remaining);
const marker=z.object({request_id:z.string().uuid(),kind:z.enum(["calendar","prep"])}).strict();
const key=(actor:string,student:string)=>`tf:recommendation-save:${encodeURIComponent(actor)}:${encodeURIComponent(student)}`;
export function readRecommendationSave(actor:string,student:string){const raw=sessionStorage.getItem(key(actor,student));return raw===null?null:marker.parse(JSON.parse(raw));}
export function beginRecommendationSave(actor:string,student:string,kind:"calendar"|"prep"){
 if(readRecommendationSave(actor,student))throw Error("Check the earlier recommendation save first.");
 const intent=marker.parse({request_id:crypto.randomUUID(),kind});sessionStorage.setItem(key(actor,student),JSON.stringify(intent));
 if(readRecommendationSave(actor,student)?.request_id!==intent.request_id)throw Error("Save recovery is unavailable.");return intent;
}
export function confirmRecommendationSave(actor:string,student:string,intent:z.infer<typeof marker>){
 const saved=readRecommendationSave(actor,student);if(saved?.request_id!==intent.request_id||saved.kind!==intent.kind)throw Error("Save recovery changed.");sessionStorage.removeItem(key(actor,student));if(readRecommendationSave(actor,student)!==null)throw Error("Save recovery could not be cleared.");
}

import {z} from 'zod';
import {beginP3,pendingP3,confirmP3} from './membership-sharing-pending';
export const bridgeWriteIntentSchema=z.object({request_id:z.string().uuid(),expected_viewer_id:z.string().uuid(),expected:z.object({id:z.string().uuid(),updated_at:z.string().datetime({offset:true})}).nullable()});
export const bridgeKey=(actor:string,student:string)=>`tf:bridge:${actor}:${student}`;
export function beginBridgeWrite(actor:string,student:string,row:{id:string;updated_at:string}|null){return{request_id:beginP3(bridgeKey(actor,student)),expected_viewer_id:actor,expected:row?{id:row.id,updated_at:row.updated_at}:null};}
export function bridgeReadIntent(actor:string,student:string){return{studentId:student,expected_viewer_id:actor,pending_request_id:pendingP3(bridgeKey(actor,student))??undefined};}
export function confirmBridgeRequest(actor:string,student:string,request:string|null|undefined){const key=bridgeKey(actor,student);confirmP3(key,pendingP3(key),request);return !!pendingP3(key);}

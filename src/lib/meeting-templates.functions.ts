import{createServerFn}from'@tanstack/react-start';import{z}from'zod';import{requireSupabaseAuth}from'@/integrations/supabase/auth-middleware';import{viewerIntentSchema}from'./viewer-intent';import{meetingIntentSchema,writeMeeting}from'./meeting-save-boundary.server';import{writeTemplate,resolveTemplateCreation,readTemplates,readTemplate,applyTemplate}from'./meeting-template-boundary.server';
export type MeetingTemplate = {
  id: string;
  name: string;
  description: string | null;
  kind: string;
  recommended_band: string | null;
  created_by: string;
  is_shared: boolean;
  created_at: string;
  updated_at: string;
};

export type MeetingTemplateItem = {
  id: string;
  template_id: string;
  position: number;
  title: string;
  notes: string | null;
  links_to: "custom" | "goal" | "compliance";
  compliance_key: string | null;
};


const meta={name:z.string().trim().min(1).max(120),description:z.string().max(2000).nullable().optional(),kind:z.string().min(1).max(40).default('PPT'),recommended_band:z.string().max(40).nullable().optional(),is_shared:z.boolean().default(true)};
const intent={template_id:z.string().uuid(),expected_updated_at:z.string().datetime({offset:true}),...viewerIntentSchema.shape};
export const listMeetingTemplates=createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).handler(async({context})=>readTemplates(context.supabase,context.userId));
export const getMeetingTemplate=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).validator((i:unknown)=>z.object({id:z.string().uuid(),...viewerIntentSchema.shape}).parse(i)).handler(async({data,context})=>readTemplate(context.supabase,context.userId,data));
export const createMeetingTemplate=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).validator((i:unknown)=>z.object({...meta,request_id:z.string().uuid(),...viewerIntentSchema.shape}).parse(i)).handler(async({data,context})=>{const{request_id,expected_viewer_id,...patch}=data;return writeTemplate(context.supabase,context.userId,'create',{template_id:request_id,expected_viewer_id},null,Object.fromEntries(Object.entries(patch).filter(([,v])=>v!==undefined)));});
export const checkTemplateCreation=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).validator((i:unknown)=>z.object({request_id:z.string().uuid(),...viewerIntentSchema.shape}).parse(i)).handler(async({data,context})=>resolveTemplateCreation(context.supabase,context.userId,data));
export const updateMeetingTemplate=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).validator((i:unknown)=>z.object({name:z.string().trim().min(1).max(120).optional(),description:z.string().max(2000).nullable().optional(),kind:z.string().min(1).max(40).optional(),recommended_band:z.string().max(40).nullable().optional(),is_shared:z.boolean().optional()}).extend({...intent,id:z.string().uuid()}).parse(i)).handler(async({data,context})=>{const{id,template_id,expected_updated_at,expected_viewer_id,...patch}=data;if(id!==template_id)throw Error('Template changed. Reload before saving.');return writeTemplate(context.supabase,context.userId,'meta',{template_id,expected_updated_at,expected_viewer_id},null,patch);});
export const deleteMeetingTemplate=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).validator((i:unknown)=>z.object({...intent,id:z.string().uuid()}).parse(i)).handler(async({data,context})=>{if(data.id!==data.template_id)throw Error('Template changed. Reload before deleting.');return writeTemplate(context.supabase,context.userId,'delete',data,null,{});});
export const upsertTemplateItem=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).validator((i:unknown)=>z.object({...intent,id:z.string().uuid().optional(),request_id:z.string().uuid().optional(),position:z.number().int().min(0).max(500).optional(),title:z.string().trim().min(1).max(240),notes:z.string().max(2000).nullable().optional(),links_to:z.enum(['custom','goal','compliance']).default('custom'),compliance_key:z.string().max(80).nullable().optional()}).refine(v=>!!v.id!==!!v.request_id,'Exactly one item identity is required.').parse(i)).handler(async({data,context})=>{const{id,request_id,template_id,expected_updated_at,expected_viewer_id,...patch}=data;return writeTemplate(context.supabase,context.userId,id?'item_edit':'item_add',{template_id,expected_updated_at,expected_viewer_id},id??request_id!,Object.fromEntries(Object.entries(patch).filter(([,v])=>v!==undefined)));});
export const deleteTemplateItem=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).validator((i:unknown)=>z.object({...intent,id:z.string().uuid()}).parse(i)).handler(async({data,context})=>writeTemplate(context.supabase,context.userId,'item_delete',data,data.id,{}));
export const applyMeetingTemplate=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).validator((i:unknown)=>meetingIntentSchema.extend({template_id:z.string().uuid(),template_updated_at:z.string().datetime({offset:true}),include_goals:z.boolean().default(true),include_compliance:z.boolean().default(true)}).parse(i)).handler(async({data,context})=>applyTemplate(context.supabase,context.userId,data));
export const setAgendaItemCompleted=createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .validator((i:unknown)=>meetingIntentSchema.extend({id:z.string().uuid(),completed:z.boolean()}).parse(i))
 .handler(async({data,context})=>{const{id,completed,...intent}=data;return writeMeeting(context.supabase,context.userId,'agenda_edit',intent,id,{completed});});
export const updateAgendaItem=createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .validator((i:unknown)=>meetingIntentSchema.extend({id:z.string().uuid(),title:z.string().trim().min(1).max(200).optional(),notes:z.string().max(2000).nullable().optional()}).parse(i))
 .handler(async({data,context})=>{const{id,title,notes,...intent}=data;return writeMeeting(context.supabase,context.userId,'agenda_edit',intent,id,{...(title!==undefined?{title}:{}),...(notes!==undefined?{notes}:{})});});
export const deleteAgendaItem=createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .validator((i:unknown)=>meetingIntentSchema.extend({id:z.string().uuid()}).parse(i))
 .handler(async({data,context})=>{const{id,...intent}=data;return writeMeeting(context.supabase,context.userId,'agenda_delete',intent,id,{});});

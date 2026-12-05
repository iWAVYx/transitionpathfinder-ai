import {readSavedMeeting} from "./meeting-reader.server";
import {meetingIntentSchema,writeMeeting,createMeetingAtomic,resolveMeetingCreation} from "./meeting-save-boundary.server";
import {completeMeetingAtomically,saveMeetingFields} from "./meeting-writes.server";
import {viewerIntentSchema,assertExpectedViewer} from "./viewer-intent";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const MEETING_KINDS = ["PPT", "IEP", "transition", "other"] as const;
export type MeetingKind = (typeof MEETING_KINDS)[number];

export type Meeting = {
  id: string;
  student_id: string;
  created_by: string;
  kind: MeetingKind;
  title: string;
  scheduled_at: string | null;
  location: string | null;
  status: "upcoming" | "completed" | "cancelled";
  student_voice: string | null;
  family_concerns: string | null;
  teacher_notes: string | null;
  summary: string | null;
  decisions: string | null;
  documents_to_update: string | null;
  next_meeting_date: string | null;
  created_at: string;
  updated_at: string;
};

export type AgendaItem = {
  id: string;
  meeting_id: string;
  position: number;
  title: string;
  notes: string | null;
  completed: boolean;
  linked_goal_id: string | null;
  linked_compliance_key: string | null;
  template_id: string | null;
};

export type MeetingQuestion = {
  id: string;
  meeting_id: string;
  asker_role: string;
  asker_id: string | null;
  question: string;
  answer: string | null;
  created_at: string;
};

export type ActionItem = {
  id: string;
  meeting_id: string;
  title: string;
  assignee_role: string | null;
  assignee_id: string | null;
  due_date: string | null;
  status: "open" | "in-progress" | "done";
  created_at: string;
  updated_at: string;
};

export const listMeetings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) =>
    z.object({ student_id: z.string().uuid().optional(),...viewerIntentSchema.shape }).parse(i),
  )
  .handler(async ({ data, context }) => {
    assertExpectedViewer(data,context.userId);
    const { supabase } = context;
    let q = supabase
      .from("meetings")
      .select("*")
      .order("scheduled_at", { ascending: false, nullsFirst: false });
    if (data.student_id) q = q.eq("student_id", data.student_id);
    const { data: rows, error } = await q;
    if (error) {
      throw new Error("Meetings could not be loaded. Please try again.");
    }
    return { meetings: (rows ?? []) as Meeting[] };
  });

export const getMeeting=createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .validator((i:unknown)=>z.object({id:z.string().uuid(),...viewerIntentSchema.shape}).parse(i))
 .handler(async({data,context})=>{const r=await readSavedMeeting(context.supabase,context.userId,data);return{...r,meeting:r.meeting as unknown as Meeting,agenda:r.agenda as AgendaItem[],questions:r.questions as MeetingQuestion[],actions:r.actions as ActionItem[]};});

export const createMeeting=createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .validator((i:unknown)=>z.object({student_id:z.string().uuid(),request_id:z.string().uuid(),...viewerIntentSchema.shape,kind:z.enum(MEETING_KINDS).default('PPT'),title:z.string().trim().min(1).max(200),scheduled_at:z.string().datetime().optional(),location:z.string().trim().max(200).optional()}).parse(i))
 .handler(async({data,context})=>{const{student_id,request_id,expected_viewer_id,...patch}=data;return createMeetingAtomic(context.supabase,context.userId,{student_id,request_id,expected_viewer_id},patch);});
export const checkMeetingCreation=createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .validator((i:unknown)=>z.object({student_id:z.string().uuid(),request_id:z.string().uuid(),...viewerIntentSchema.shape}).parse(i))
 .handler(async({data,context})=>resolveMeetingCreation(context.supabase,context.userId,data));

export const updateMeeting=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .validator((i:unknown)=>z.object({
        id:z.string().uuid(),student_id:z.string().uuid(),expected_updated_at:z.string().datetime({offset:true}),...viewerIntentSchema.shape,
        student_voice: z.string().max(4000).optional(),
        family_concerns: z.string().max(4000).optional(),
        teacher_notes: z.string().max(4000).optional(),
        summary: z.string().max(8000).optional(),
        decisions: z.string().max(4000).optional(),
        documents_to_update: z.string().max(4000).optional(),
        next_meeting_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
        status: z.enum(["upcoming", "cancelled"]).optional(),
        scheduled_at: z.string().datetime().optional(),
        location: z.string().max(200).optional(),
        title: z.string().min(1).max(200).optional(),
      }).parse(i))
 .handler(async({data,context})=>{const {id,student_id,expected_updated_at,expected_viewer_id,...patch}=data;return saveMeetingFields(context.supabase,context.userId,{id,student_id,expected_updated_at,expected_viewer_id},patch);});
export const completeMeeting=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .validator((i:unknown)=>z.object({id:z.string().uuid(),student_id:z.string().uuid(),expected_updated_at:z.string().datetime({offset:true}),...viewerIntentSchema.shape,summary:z.string().max(8000).optional(),decisions:z.string().max(4000).optional(),documents_to_update:z.string().max(4000).optional(),next_meeting_date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional()}).parse(i))
 .handler(async({data,context})=>{const {id,student_id,expected_updated_at,expected_viewer_id,...patch}=data;return completeMeetingAtomically(context.supabase,context.userId,{id,student_id,expected_updated_at,expected_viewer_id},patch);});

const childIntent=meetingIntentSchema.extend({id:z.string().uuid()});
export const addAgendaItem=createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .validator((i:unknown)=>childIntent.extend({title:z.string().trim().min(1).max(200),notes:z.string().max(2000).optional()}).parse(i))
 .handler(async({data,context})=>{const{title,notes,id,...intent}=data;return writeMeeting(context.supabase,context.userId,'agenda_add',intent,id,{title,...(notes!==undefined?{notes}:{})});});
export const addQuestion=createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .validator((i:unknown)=>childIntent.extend({question:z.string().trim().min(1).max(800),asker_role:z.enum(['family','student','educator','team']).default('family')}).parse(i))
 .handler(async({data,context})=>{const{question,asker_role,id,...intent}=data;return writeMeeting(context.supabase,context.userId,'question_add',intent,id,{question,asker_role});});
export const addActionItem=createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .validator((i:unknown)=>childIntent.extend({title:z.string().trim().min(1).max(200),assignee_role:z.string().max(40).optional(),due_date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()}).parse(i))
 .handler(async({data,context})=>{const{title,assignee_role,due_date,id,...intent}=data;return writeMeeting(context.supabase,context.userId,'action_add',intent,id,{title,...(assignee_role!==undefined?{assignee_role}:{}),...(due_date!==undefined?{due_date}:{})});});
export const setActionStatus=createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .validator((i:unknown)=>childIntent.extend({status:z.enum(['open','in-progress','done'])}).parse(i))
 .handler(async({data,context})=>{const{status,id,...intent}=data;return writeMeeting(context.supabase,context.userId,'action_status',intent,id,{status});});

import {resolvePlanningCreation} from "./planning-creation-recovery.server";
import {membershipSharingIntent} from "./membership-sharing-intent";
import {applyMembershipSharingChange,readMembershipSharingReceipt} from "./membership-sharing-write.server";
import {readReportShareRows} from "./report-share-read.server";
import {closeCreationRequest,readCreationOutcome,ensureSelfProfile,createStudentWithReceipt,deleteStudentWithReceipt} from "./student-lifecycle.server";
import {readVisibleStudentList,readStudentProfile,studentCapability,CASELOAD_UNAVAILABLE} from "./caseload-records.server";
import{deletePlanningRecordAtomically}from"./planning-record-delete.server";
import {readPlanningRecords} from "./planning-records.server";
import {createPlanningRecordAtomically,updateGoalStatusAtomically} from "./planning-record-write.server";
import {viewerIntentSchema} from "./viewer-intent";
import { revokeOwnedShareToken } from "./revoke-share-token.server";
import { optionalViewerIntent, assertExpectedViewer } from "@/lib/viewer-intent";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireFeatureEntitlement } from "./entitlement-guard";

/* ---------- STUDENTS ---------- */

const StudentInput = z.object({
  ...viewerIntentSchema.shape,
  request_id: z.string().uuid().optional(),
  first_name: z.string().trim().min(1).max(80),
  last_name: z.string().trim().max(80).optional(),
  grade_band: z.enum(["6-8", "9-10", "11-12", "post-secondary", "not-applicable"]).optional(),
  school: z.string().trim().max(160).optional(),
  date_of_birth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  notes: z.string().trim().max(2000).optional(),
});

export type Student = {
  id: string;
  owner_id: string;
  student_user_id: string | null;
  first_name: string;
  last_name: string | null;
  grade_band: string | null;
  school: string | null;
  date_of_birth: string | null;
  photo_url: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

/**
 * Creates or repairs the student profile represented by the signed-in
 * student account. The database function is transactional and idempotent, so
 * onboarding retries and dashboard recovery cannot create duplicate plans.
 */
export const ensureOwnStudentProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(optionalViewerIntent)
  .handler(async ({ data, context }) => {
    return ensureSelfProfile(context.supabase, context.userId, data);
  });

export const listStudents = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator(optionalViewerIntent)
  .handler(async ({ data, context }) => {
    assertExpectedViewer(data, context.userId);
    const { supabase } = context;
    try {
      const students = await readVisibleStudentList(supabase, context.userId, data) as Student[];
      return { students, loadFailed: false };
    } catch {
      return { students: [] as Student[], loadFailed: true };
    }
  });

export const getStudent=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .validator((i:unknown)=>z.object({id:z.string().uuid(),...viewerIntentSchema.shape}).parse(i))
 .handler(async({data,context})=>readStudentProfile(context.supabase,context.userId,data) as unknown as Promise<Student>);

/** Current explicit access only; the Owner/admin role is not student editing proof. */
export const canEditStudent=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .validator((i:unknown)=>z.object({student_id:z.string().uuid(),...viewerIntentSchema.shape}).parse(i))
 .handler(async({data,context})=>{assertExpectedViewer(data,context.userId);try{return{canEdit:await studentCapability(context.supabase,context.userId,data.student_id)};}catch{throw Error(CASELOAD_UNAVAILABLE);}});

export const createStudent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => StudentInput.parse(i))
  .handler(async ({data,context}) => createStudentWithReceipt(context.supabase,context.userId,data));

export const readStudentCreationOutcome=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .validator((i:unknown)=>z.object({expected_viewer_id:z.string().uuid(),request_id:z.string().uuid(),kind:z.enum(['linked','self'])}).parse(i))
 .handler(async({data,context})=>readCreationOutcome(context.supabase,context.userId,data));

export const closeStudentCreationRequest=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .validator((i:unknown)=>z.object({expected_viewer_id:z.string().uuid(),request_id:z.string().uuid(),kind:z.literal('linked')}).parse(i))
 .handler(async({data,context})=>closeCreationRequest(context.supabase,context.userId,data));

export const deleteStudent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => z.object({id:z.string().uuid(),expected_updated_at:z.string().datetime({offset:true}),...viewerIntentSchema.shape}).parse(i))
  .handler(async ({data,context}) => deleteStudentWithReceipt(context.supabase,context.userId,data));

/* ---------- GOALS ---------- */

const GoalInput = z.object({
  ...viewerIntentSchema.shape,
  request_id: z.string().uuid().optional(),
  student_id: z.string().uuid(),
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).optional(),
  category: z
    .enum(["academic", "life-skills", "career", "college", "transportation", "communication", "general"])
    .default("general"),
  status: z.enum(["not-started", "in-progress", "met", "paused"]).default("not-started"),
  target_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  measurable_criteria: z.string().trim().max(1000).optional(),
});

export type Goal = {
  id: string;
  student_id: string;
  title: string;
  description: string | null;
  category: string;
  status: string;
  target_date: string | null;
  measurable_criteria: string | null;
  created_at: string;
  updated_at: string;
};

export const listGoals=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .validator((input:unknown)=>z.object({student_id:z.string().uuid(),pending_request_id:z.string().uuid().optional(),...viewerIntentSchema.shape}).parse(input))
 .handler(async({data,context})=>{const confirmed_request_id=await resolvePlanningCreation(context.supabase,context.userId,'goals',data);const result=await readPlanningRecords(context.supabase,context.userId,'goals',data);return{goals:result.records as unknown as Goal[],canEdit:result.canEdit,confirmed_request_id};});
export const createGoal=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).validator((input:unknown)=>GoalInput.parse(input))
 .handler(async({data,context})=>createPlanningRecordAtomically(context.supabase,context.userId,'goals',{...data,description:data.description??null,target_date:data.target_date??null,measurable_criteria:data.measurable_criteria??null}) as unknown as Promise<Goal>);
const GoalMutation=z.object({id:z.string().uuid(),student_id:z.string().uuid(),expected_updated_at:z.string().datetime({offset:true}),...viewerIntentSchema.shape});
export const updateGoalStatus=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .validator((input:unknown)=>GoalMutation.extend({status:z.enum(["not-started","in-progress","met","paused"])}).parse(input))
 .handler(async({data,context})=>{const goal=await updateGoalStatusAtomically(context.supabase,context.userId,data);return{ok:true as const,goal:goal as unknown as Goal};});
export const deleteGoal=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).validator((input:unknown)=>GoalMutation.extend({student_id:z.string().uuid(),expected_updated_at:z.string().datetime({offset:true})}).parse(input))
 .handler(async({data,context})=>{return deletePlanningRecordAtomically(context.supabase,context.userId,'goals',data);});

/* ---------- SHARE TOKENS ---------- */

function randomToken(bytes = 24) {
  // URL-safe base64
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
}

export type ShareTokenRow = {
  id: string;
  token: string;
  report_id: string;
  audience: string;
  expires_at: string | null;
  revoked: boolean;
  view_count: number;
  last_viewed_at: string | null;
  created_at: string;
};

export const createShareToken=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .validator((i:unknown)=>membershipSharingIntent.extend({report_id:z.string().uuid(),audience:z.enum(["family","educator"]).default("family"),expires_in_days:z.number().int().min(1).max(365).default(30)}).parse(i))
 .handler(async({data,context})=>{if(data.expected_viewer_id!==context.userId)throw new Error("Your account changed. Reload before continuing.");await requireFeatureEntitlement(context.supabase,context.userId,"family");return applyMembershipSharingChange(context,data,"share_create",data.report_id,{audience:data.audience,expires_in_days:data.expires_in_days});});

export const listShareTokens = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => z.object({ report_id: z.string().uuid(),pending_request_id:z.string().uuid().optional() }).parse(i))
  .handler(async ({ data, context }) => {
    const rows=await readReportShareRows(context,data.report_id);
    return {tokens:rows as ShareTokenRow[],confirmed_request_id:await readMembershipSharingReceipt(context,data.pending_request_id,{report:data.report_id})};
  });

export const revokeShareToken=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .validator((i:unknown)=>membershipSharingIntent.extend({id:z.string().uuid(),report_id:z.string().uuid()}).parse(i))
 .handler(async({data,context})=>{if(data.expected.id!==data.id)throw new Error("Reload the link before closing it.");return applyMembershipSharingChange(context,data,"share_revoke",data.report_id,{});});

import {bridgeWriteIntentSchema} from "./bridgeforward-write-intent";
import {writeBridgeRecord,resolveBridgeRequest} from "./bridgeforward-write.server";
import {readBridgeRecords} from "./bridgeforward-read.server";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/* ============================================================
 * BridgeForward (grades 6-8) — middle-school transition pathway.
 * All access is scoped through the existing can_access_student /
 * can_edit_student RLS helpers; partners can never reach these rows.
 * ============================================================ */

// -------- Profile (1:1 with students) --------

const ProfileInput = z.object({
  student_id: z.string().uuid(),
  grade: z.number().int().min(6).max(8).nullable().optional(),
  current_school: z.string().trim().max(160).optional().nullable(),
  district: z.string().trim().max(160).optional().nullable(),
  interests: z.string().trim().max(2000).optional().nullable(),
  favorite_subjects: z.string().trim().max(1000).optional().nullable(),
  subjects_needing_support: z.string().trim().max(1000).optional().nullable(),
  learning_strengths: z.string().trim().max(2000).optional().nullable(),
  learning_challenges: z.string().trim().max(2000).optional().nullable(),
  executive_functioning_needs: z.string().trim().max(2000).optional().nullable(),
  social_emotional_support_needs: z.string().trim().max(2000).optional().nullable(),
  current_supports: z.string().trim().max(2000).optional().nullable(),
  extracurricular_interests: z.string().trim().max(2000).optional().nullable(),
  preferred_school_environment: z.string().trim().max(1000).optional().nullable(),
  high_school_options_considered: z.string().trim().max(2000).optional().nullable(),
  student_hopes_for_high_school: z.string().trim().max(2000).optional().nullable(),
  family_concerns: z.string().trim().max(2000).optional().nullable(),
  transportation_considerations: z.string().trim().max(1000).optional().nullable(),
});

export type BridgeforwardProfile = z.infer<typeof ProfileInput> & {
  id: string;
  updated_at: string;
};

export const getBridgeforwardProfile=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .validator((input:unknown)=>z.object({studentId:z.string().uuid(),expected_viewer_id:z.string().uuid().optional(),pending_request_id:z.string().uuid().optional()}).parse(input))
 .handler(async({data,context})=>{const confirmed_request_id=await resolveBridgeRequest(context,data.studentId,data.pending_request_id);const rows=await readBridgeRecords(context,data,"bridgeforward_profiles");return{profile:rows[0]??null,confirmed_request_id};});

export const upsertBridgeforwardProfile=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .validator((input:unknown)=>ProfileInput.extend(bridgeWriteIntentSchema.shape).parse(input))
 .handler(async({data,context})=>{const {request_id,expected_viewer_id,expected,student_id,...rest}=data;const {id,...patch}=rest as typeof rest&{id?:string};return writeBridgeRecord(context,data,"profile",patch);});

// -------- High School Options (per-student rows) --------

const OptionInput = z.object({
  id: z.string().uuid().optional(),
  student_id: z.string().uuid(),
  school_name: z.string().trim().min(1).max(160),
  option_type: z.enum([
    "neighborhood",
    "magnet",
    "technical",
    "charter",
    "specialized",
    "alternative",
    "private_ood",
    "district_program",
  ]),
  rank: z.number().int().min(0).max(20).nullable().optional(),
  school_size_environment: z.string().trim().max(500).optional().nullable(),
  academic_fit_notes: z.string().trim().max(2000).optional().nullable(),
  support_services_notes: z.string().trim().max(2000).optional().nullable(),
  career_technical_notes: z.string().trim().max(2000).optional().nullable(),
  extracurricular_notes: z.string().trim().max(2000).optional().nullable(),
  accessibility_notes: z.string().trim().max(2000).optional().nullable(),
  transportation_notes: z.string().trim().max(1000).optional().nullable(),
  contact_info: z.string().trim().max(500).optional().nullable(),
  pros: z.string().trim().max(2000).optional().nullable(),
  cons: z.string().trim().max(2000).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
});

export const listHighSchoolOptions=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .validator((input:unknown)=>z.object({studentId:z.string().uuid(),expected_viewer_id:z.string().uuid().optional(),pending_request_id:z.string().uuid().optional()}).parse(input))
 .handler(async({data,context})=>{const confirmed_request_id=await resolveBridgeRequest(context,data.studentId,data.pending_request_id);const rows=await readBridgeRecords(context,data,"high_school_options");return{options:rows,confirmed_request_id};});

export const upsertHighSchoolOption=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .validator((input:unknown)=>OptionInput.extend(bridgeWriteIntentSchema.shape).parse(input))
 .handler(async({data,context})=>{const {request_id,expected_viewer_id,expected,student_id,...rest}=data;const {id,...patch}=rest as typeof rest&{id?:string};return writeBridgeRecord(context,data,"option",patch);});

export const deleteHighSchoolOption=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .validator((input:unknown)=>bridgeWriteIntentSchema.extend({id:z.string().uuid(),student_id:z.string().uuid()}).parse(input))
 .handler(async({data,context})=>{if(!data.expected)throw Error("Reload this option before removing it.");return writeBridgeRecord(context,data,"option_delete",{});});

// -------- Fit Review --------

const FitReviewInput = z.object({
  student_id: z.string().uuid(),
  preferred_option_id: z.string().uuid().nullable().optional(),
  family_priorities: z.string().trim().max(4000).optional().nullable(),
  student_voice: z.string().trim().max(4000).optional().nullable(),
  questions_for_team: z.string().trim().max(4000).optional().nullable(),
  comparison_priorities: z.record(z.string(), z.unknown()).optional(),
});

export const getFitReview=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .validator((input:unknown)=>z.object({studentId:z.string().uuid(),expected_viewer_id:z.string().uuid().optional(),pending_request_id:z.string().uuid().optional()}).parse(input))
 .handler(async({data,context})=>{const confirmed_request_id=await resolveBridgeRequest(context,data.studentId,data.pending_request_id);const rows=await readBridgeRecords(context,data,"high_school_fit_reviews");return{review:rows[0]??null,confirmed_request_id};});

export const upsertFitReview=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .validator((input:unknown)=>FitReviewInput.extend(bridgeWriteIntentSchema.shape).parse(input))
 .handler(async({data,context})=>{const {request_id,expected_viewer_id,expected,student_id,...rest}=data;const {id,...patch}=rest as typeof rest&{id?:string};return writeBridgeRecord(context,data,"review",patch);});

// -------- Readiness Snapshot (versioned) --------

export const listReadinessSnapshots=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .validator((input:unknown)=>z.object({studentId:z.string().uuid(),expected_viewer_id:z.string().uuid().optional(),pending_request_id:z.string().uuid().optional()}).parse(input))
 .handler(async({data,context})=>{const confirmed_request_id=await resolveBridgeRequest(context,data.studentId,data.pending_request_id);const rows=await readBridgeRecords(context,data,"bridgeforward_readiness_snapshots");return{snapshots:rows,confirmed_request_id};});

export const generateReadinessSnapshot=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .validator((input:unknown)=>bridgeWriteIntentSchema.extend({student_id:z.string().uuid(),expected:z.null()}).parse(input))
 .handler(async({data,context})=>writeBridgeRecord(context,data,"snapshot",{}));

// -------- Middle-school Voice prompts (server-side helper) --------

export { MIDDLE_SCHOOL_VOICE_PROMPTS } from "./student-voice-prompts";

// -------- Program eligibility (drives nav + dashboard visibility) --------

const MIDDLE_SCHOOL_BAND_PATTERNS = [
  "middle",
  "6-8",
  "6–8",
  "grade_6",
  "grade_7",
  "grade_8",
  "6th",
  "7th",
  "8th",
];

function isMiddleSchoolBand(band: string | null | undefined): boolean {
  if (!band) return false;
  const v = band.toString().toLowerCase().trim();
  if (["6", "7", "8"].includes(v)) return true;
  return MIDDLE_SCHOOL_BAND_PATTERNS.some((p) => v.includes(p));
}

/**
 * Returns flags describing which program pathways the current user should
 * see in nav / dashboard. RLS scopes the student query, so this only
 * surfaces students the user can actually access.
 */
export const getProgramEligibility = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;

    // Any visible student in a middle-school band, OR an existing
    // BridgeForward profile on a visible student.
    const [{ data: students }, { data: bfProfiles }, { data: partnerRole }] =
      await Promise.all([
        supabase.from("students").select("id, grade_band"),
        supabase.from("bridgeforward_profiles").select("student_id, grade"),
        supabase
          .from("user_roles")
          .select("role")
          .eq("user_id", userId)
          .eq("role", "partner")
          .maybeSingle(),
      ]);

    const bandHit = (students ?? []).some((s) =>
      isMiddleSchoolBand(s.grade_band),
    );
    const profileHit = (bfProfiles ?? []).some(
      (p) => p.grade == null || (p.grade >= 6 && p.grade <= 8),
    );

    return {
      hasMiddleSchoolStudent: bandHit || profileHit,
      isPartner: Boolean(partnerRole),
    };
  });

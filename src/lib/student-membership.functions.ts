import {membershipSharingIntent} from "./membership-sharing-intent";
import {applyMembershipSharingChange,readMembershipSharingReceipt} from "./membership-sharing-write.server";
import {readReportBatches} from "./report-query-pages";
import {assertPrivateStudent} from "./private-history-access.server";
import { readMembershipRows } from "./student-membership-read.server";
import { memberRemovalSchema, chatHistoryAccessSchema } from "@/lib/chat-history-access";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type Guardian = {
  id: string;
  student_id: string;
  guardian_user_id: string | null;
  guardian_email: string;
  relationship: string | null;
  is_primary: boolean;
  verified: boolean;
  created_at: string;
  updated_at: string;
  full_name?: string | null;
};

export type TeamMember = {
  id: string;
  student_id: string;
  member_user_id: string | null;
  member_email: string;
  role_on_team: string;
  organization_id: string | null;
  status: string;
  created_at: string;
  updated_at: string;
  full_name?: string | null;
};

export const listStudentMembership = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => z.object({ student_id: z.string().uuid(),pending_request_id:z.string().uuid().optional() }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const {guardians,team}=await readMembershipRows(context,data.student_id);

    const userIds = Array.from(
      new Set(
        [
          ...guardians.map((g) => g.guardian_user_id),
          ...team.map((t) => t.member_user_id),
        ].filter((v): v is string => !!v),
      ),
    );

    if (userIds.length) {
      const profs=await readReportBatches<{id:string;full_name:string|null;first_name:string|null;last_name:string|null}>(userIds,(ids,from,to)=>supabase.from("profiles").select("id, full_name, first_name, last_name",{count:"exact"}).in("id",ids).order("id").range(from,to)).catch(()=>{throw new Error("Membership could not be loaded. Please try again.");});
      const byId = new Map(
        (profs ?? []).map((p) => [
          p.id,
          p.full_name ||
            [p.first_name, p.last_name].filter(Boolean).join(" ") ||
            null,
        ]),
      );
      guardians.forEach((g) => {
        g.full_name = g.guardian_user_id ? byId.get(g.guardian_user_id) ?? null : null;
      });
      team.forEach((t) => {
        t.full_name = t.member_user_id ? byId.get(t.member_user_id) ?? null : null;
      });
    }

    await assertPrivateStudent(context,data.student_id);
    return { guardians, team,confirmed_request_id:await readMembershipSharingReceipt(context,data.pending_request_id,{student:data.student_id}) };
  });

const memberIntent=membershipSharingIntent.extend({id:z.string().uuid(),student_id:z.string().uuid()});
export const updateGuardian=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .validator((i:unknown)=>memberIntent.extend({relationship:z.string().trim().max(80).optional(),is_primary:z.boolean().optional(),verified:z.boolean().optional()}).parse(i))
 .handler(async({data,context})=>{const {request_id,expected_viewer_id,student_id,expected,id,...patch}=data;return applyMembershipSharingChange(context,data,"guardian_update",id,patch);});
export const deleteGuardian=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .validator((i:unknown)=>memberIntent.extend({chat_history_access:chatHistoryAccessSchema}).parse(i))
 .handler(async({data,context})=>applyMembershipSharingChange(context,data,"guardian_remove",data.id,{},data.chat_history_access));
export const updateTeamMember=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .validator((i:unknown)=>memberIntent.extend({role_on_team:z.enum(["teacher","case_manager","educator","school_admin","admin","partner","other"]).optional(),status:z.enum(["active","inactive","pending"]).optional(),chat_history_access:chatHistoryAccessSchema.optional()}).parse(i))
 .handler(async({data,context})=>{const {request_id,expected_viewer_id,student_id,expected,id,chat_history_access,...patch}=data;if(patch.status&&patch.status!=="active")chatHistoryAccessSchema.parse(chat_history_access);return applyMembershipSharingChange(context,data,"team_update",id,patch,chat_history_access);});
export const deleteTeamMember=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .validator((i:unknown)=>memberIntent.extend({chat_history_access:chatHistoryAccessSchema}).parse(i))
 .handler(async({data,context})=>applyMembershipSharingChange(context,data,"team_remove",data.id,{},data.chat_history_access));

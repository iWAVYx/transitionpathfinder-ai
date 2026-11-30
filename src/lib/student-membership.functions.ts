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
  full_name?: string | null;
};

export const listStudentMembership = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => z.object({ student_id: z.string().uuid() }).parse(i))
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
    return { guardians, team };
  });

export const updateGuardian = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        relationship: z.string().trim().max(80).optional(),
        is_primary: z.boolean().optional(),
        verified: z.boolean().optional(),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { id, ...patch } = data;
    const { error } = await supabase.from("student_guardians").update(patch).eq("id", id);
    if (error) {
      console.error("updateGuardian failed", error);
      throw new Error("Could not update guardian.");
    }
    return { ok: true };
  });

export const deleteGuardian = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => memberRemovalSchema.parse(i))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.rpc("remove_student_member", {
      p_kind: "guardian", p_id: data.id, p_history_access: data.chat_history_access,
    });
    if (error) throw new Error("Could not remove member. Your permissions or their membership may have changed.");
    return { ok: true };
  });

export const updateTeamMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        role_on_team: z
          .enum(["teacher", "case_manager", "educator", "school_admin", "admin", "partner", "other"])
          .optional(),
        status: z.enum(["active", "inactive", "pending"]).optional(),
        chat_history_access: chatHistoryAccessSchema.optional(),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { id, chat_history_access, ...patch } = data;
    if (patch.status && patch.status !== "active") {
      const choice = chatHistoryAccessSchema.parse(chat_history_access);
      const { error } = await supabase.rpc("change_student_team_status", {
        p_id: id, p_status: patch.status, p_role: patch.role_on_team,
        p_history_access: choice,
      });
      if (error) throw new Error("Could not update team member.");
      return { ok: true };
    }
    const { error } = await supabase.from("student_team_members").update(patch).eq("id", id);
    if (error) {
      console.error("updateTeamMember failed", error);
      throw new Error("Could not update team member.");
    }
    return { ok: true };
  });

export const deleteTeamMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => memberRemovalSchema.parse(i))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.rpc("remove_student_member", {
      p_kind: "team", p_id: data.id, p_history_access: data.chat_history_access,
    });
    if (error) throw new Error("Could not remove member. Your permissions or their membership may have changed.");
    return { ok: true };
  });

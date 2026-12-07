// Channel records and their requested copies commit together through the reviewed boundary.
import { z } from "zod";
import { assertExpectedViewer, viewerIntentSchema } from "./viewer-intent";
import { readReportPages, readReportBatches } from "./report-query-pages";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  createChannelRecord,
  writeChannelRecord,
  resolveChannelRecord,
} from "./channel-record-boundary.server";
const uuid = z.string().uuid();
export const RECORD_KINDS = ["action", "decision", "question", "feedback"] as const;
export type RecordKind = (typeof RECORD_KINDS)[number];
export const ACTION_STATUSES = ["open", "in_progress", "resolved", "dismissed"] as const;
export type ActionStatus = (typeof ACTION_STATUSES)[number];
export const ACTION_PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export type ActionPriority = (typeof ACTION_PRIORITIES)[number];
const creation = z.object({
  channel_id: uuid,
  message_id: uuid,
  request_id: uuid,
  expected_student_id: uuid.nullable(),
  expected_message_body: z.string().max(4000),
  ...viewerIntentSchema.shape,
  kind: z.enum(RECORD_KINDS),
  priority: z.enum(ACTION_PRIORITIES).nullable().optional(),
  due_at: z.string().datetime({ offset: true }).nullable().optional(),
  assignee_user_id: uuid.nullable().optional(),
  resolution: z.string().trim().max(2000).nullable().optional(),
  create_action_item: z.boolean().default(false),
  create_calendar_event: z.boolean().default(false),
});
const actionIntent = z.object({
  action_id: uuid,
  expected_channel_id: uuid,
  expected_student_id: uuid.nullable(),
  expected_updated_at: z.string().datetime({ offset: true }),
  ...viewerIntentSchema.shape,
  expected_status: z.enum(ACTION_STATUSES).optional(),
  expected_assignee_user_id: uuid.nullable().optional(),
});
const changes = actionIntent.extend({
  status: z.enum(ACTION_STATUSES).optional(),
  priority: z.enum(ACTION_PRIORITIES).nullable().optional(),
  due_at: z.string().datetime({ offset: true }).nullable().optional(),
  assignee_user_id: uuid.nullable().optional(),
  resolution: z.string().trim().max(2000).nullable().optional(),
});
export const promoteMessageToAction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: z.input<typeof creation>) => creation.parse(input))
  .handler(async ({ data, context }) => {
    assertExpectedViewer(data, context.userId);
    const result = await createChannelRecord(context.supabase, context.userId, data);
    await notifyAssigned(
      context.userId,
      data.assignee_user_id,
      data.channel_id,
      data.expected_student_id,
      result.action_id,
    );
    return result;
  });
export const updateChannelAction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: z.input<typeof changes>) => changes.parse(input))
  .handler(async ({ data, context }) => {
    assertExpectedViewer(data, context.userId);
    const patch: Record<string, unknown> = {};
    for (const key of ["status", "priority", "due_at", "assignee_user_id", "resolution"] as const)
      if (data[key] !== undefined) patch[key] = data[key];
    const result = await writeChannelRecord(
      context.supabase,
      context.userId,
      "update",
      data,
      patch,
    );
    if (data.assignee_user_id !== data.expected_assignee_user_id)
      await notifyAssigned(
        context.userId,
        data.assignee_user_id,
        data.expected_channel_id,
        data.expected_student_id,
        data.action_id,
      );
    return result;
  });
export const deleteChannelAction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: z.input<typeof actionIntent>) => actionIntent.parse(input))
  .handler(async ({ data, context }) =>
    writeChannelRecord(context.supabase, context.userId, "delete", data, {}),
  );
const recovery = creation.pick({
  channel_id: true,
  message_id: true,
  request_id: true,
  expected_student_id: true,
  expected_viewer_id: true,
});
export const checkChannelRecordCreation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: z.input<typeof recovery>) => recovery.parse(input))
  .handler(async ({ data, context }) =>
    resolveChannelRecord(context.supabase, context.userId, data),
  );
async function notifyAssigned(
  actor: string,
  assignee: string | null | undefined,
  channel: string,
  student: string | null,
  record: string,
) {
  if (!assignee || assignee === actor) return;
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: pref, error } = await supabaseAdmin
      .from("channel_members")
      .select("muted,notify_in_app")
      .eq("channel_id", channel)
      .eq("user_id", assignee)
      .is("left_at", null)
      .maybeSingle();
    if (!error && pref?.muted === false && pref.notify_in_app === true)
      await supabaseAdmin
        .from("notifications")
        .insert({
          user_id: assignee,
          notification_type: "channel_action_assigned",
          title: "You were assigned a record",
          message: "Open your conversation to review it.",
          related_student_id: student,
          related_record_type: "channel_action",
          related_record_id: record,
          read_status: false,
        });
  } catch {
    /* Notification is best-effort after the confirmed transaction. */
  }
}

/**
 * Return the set of members eligible to be assigned within a channel.
 */
export type ChannelMemberOption = {
  user_id: string;
  name: string;
  member_role: string;
};

export const listChannelAssigneeOptions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: { channel_id: string; expected_viewer_id?: string }) =>
    z.object({ channel_id: uuid, ...viewerIntentSchema.shape }).parse(input),
  )
  .handler(async ({ data, context }) => {
    assertExpectedViewer(data, context.userId);
    const { supabase } = context;
    let members: { id: string; user_id: string; member_role: string }[];
    let profiles: { id: string; full_name: string | null; preferred_name: string | null }[];
    try {
      members = await readReportPages((from, to) =>
        supabase
          .from("channel_members")
          .select("id,user_id,member_role", { count: "exact" })
          .eq("channel_id", data.channel_id)
          .is("left_at", null)
          .order("id")
          .range(from, to),
      );
      profiles = await readReportBatches(
        members.map((member) => member.user_id),
        (ids, from, to) =>
          supabase
            .from("profiles")
            .select("id,full_name,preferred_name", { count: "exact" })
            .in("id", ids)
            .order("id")
            .range(from, to),
      );
    } catch {
      throw new Error("We couldn't load all conversation members. Please try again.");
    }
    const names = new Map(
      profiles.map((profile) => [
        profile.id,
        (profile.preferred_name || profile.full_name || "").trim() || "Member",
      ]),
    );
    const options: ChannelMemberOption[] = members
      .map((member) => ({
        user_id: member.user_id,
        member_role: String(member.member_role ?? "member"),
        name: names.get(member.user_id) ?? "Member",
      }))
      .sort((a, b) => a.name.localeCompare(b.name) || a.user_id.localeCompare(b.user_id));
    return { options };
  });

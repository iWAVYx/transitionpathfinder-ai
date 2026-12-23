// Transition Channel — tab-scoped server functions (Slice B).
//
// These helpers feed the role-filtered tabs on /transition-channel. All reads
// flow through the caller's RLS-scoped supabase client so the underlying
// channel_* policies enforce membership. No tab bypasses those rules.

import { z } from "zod";
import { readReportBatches, readReportPages } from "./report-query-pages";
import { assertExpectedViewer, optionalViewerIntent, viewerIntentSchema } from "./viewer-intent";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const uuid = z.string().uuid();

function pickNested<T>(value: unknown): T | undefined {
  if (Array.isArray(value)) return value[0] as T;
  return value as T;
}

export type ChannelMention = {
  id: string;
  channel_id: string;
  message_id: string;
  author_id: string;
  author_name: string | null;
  mentioned_user_id: string;
  channel_title: string;
  channel_kind: string;
  message_body: string;
  seen_at: string | null;
  created_at: string;
};

export type ChannelActionRecord = {
  updated_at: string;
  id: string;
  channel_id: string;
  channel_title: string;
  channel_kind: string;
  kind: string;
  status: string;
  priority: string | null;
  due_at: string | null;
  assignee_user_id: string | null;
  assignee_name: string | null;
  promoted_by: string;
  promoter_name: string | null;
  source_message_id: string | null;
  resolution: string | null;
  created_at: string;
  resolved_at: string | null;
  action_item_id: string | null;
  calendar_event_id: string | null;
  student_id: string | null;
};

/** Mentions where the caller is the target. */
export const listMyMentions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator(optionalViewerIntent)
  .handler(async ({ data, context }) => {
    assertExpectedViewer(data ?? {}, context.userId);
    const { supabase, userId } = context;
    const { data: rows, error } = await supabase
      .from("channel_mentions")
      .select(
        "id,channel_id,message_id,author_id,mentioned_user_id,seen_at,created_at,channel_messages!inner(id,channel_id,body,deleted_at),channels!inner(id,title,kind)",
      )
      .eq("mentioned_user_id", userId)
      .is("channel_messages.deleted_at", null)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(51);
    if (error || !Array.isArray(rows))
      throw new Error("We couldn't load your mentions. Please try again.");
    const visible = rows.slice(0, 50);
    const authorIds = [
      ...new Set(visible.map((row) => row.author_id).filter((id): id is string => !!id)),
    ];
    let profiles: { id: string; full_name: string | null; preferred_name: string | null }[];
    try {
      profiles = await readReportBatches(authorIds, (ids, from, to) =>
        supabase
          .from("profiles")
          .select("id,full_name,preferred_name", { count: "exact" })
          .in("id", ids)
          .order("id")
          .range(from, to),
      );
    } catch {
      throw new Error("We couldn't load mention details. Please try again.");
    }
    const names = new Map(
      profiles.map((profile) => [
        profile.id,
        (profile.preferred_name || profile.full_name || "").trim() || "Member",
      ]),
    );
    const mentions: ChannelMention[] = visible.map((row) => {
      const message = pickNested<{
        id: string;
        channel_id: string;
        body: string;
        deleted_at: string | null;
      }>(row.channel_messages);
      const channel = pickNested<{ id: string; title: string; kind: string }>(row.channels);
      if (
        row.mentioned_user_id !== userId ||
        !message ||
        message.id !== row.message_id ||
        message.channel_id !== row.channel_id ||
        message.deleted_at ||
        !channel ||
        channel.id !== row.channel_id
      )
        throw new Error("Mention details changed. Reload your mentions.");
      return {
        id: row.id,
        channel_id: row.channel_id,
        message_id: row.message_id,
        author_id: row.author_id,
        author_name: names.get(row.author_id) ?? "Member",
        mentioned_user_id: row.mentioned_user_id,
        channel_title: channel.title,
        channel_kind: channel.kind,
        message_body: message.body,
        seen_at: row.seen_at,
        created_at: row.created_at,
      };
    });
    return { mentions, hasMore: rows.length > 50 };
  });

/** Channel actions filtered by kind and optional assignee. */
export const listChannelActions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator(
    (input: {
      kind:
        | "action"
        | "decision"
        | "question"
        | "feedback"
        | "meeting_item"
        | "opportunity_followup"
        | "referral_followup";
      assignee_only?: boolean;
      expected_viewer_id?: string;
    }) =>
      z
        .object({
          kind: z.enum([
            "action",
            "decision",
            "question",
            "feedback",
            "meeting_item",
            "opportunity_followup",
            "referral_followup",
          ]),
          assignee_only: z.boolean().default(false),
          ...viewerIntentSchema.shape,
        })
        .parse(input),
  )
  .handler(async ({ data, context }) => {
    assertExpectedViewer(data, context.userId);
    const { supabase, userId } = context;

    const rows = await readReportPages(async (from, to) => {
      let q = supabase
        .from("channel_actions")
        .select(
          "id, channel_id, kind, status, priority, due_at, assignee_user_id, promoted_by, source_message_id, resolution, created_at, updated_at, resolved_at, target_id, metadata, channels!inner(title, kind, student_id)",
          { count: "exact" },
        )
        .eq("kind", data.kind)
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .range(from, to);
      if (data.assignee_only) q = q.eq("assignee_user_id", userId);
      return await q;
    });
    if (
      new Set(rows.map((r) => r.id)).size !== rows.length ||
      rows.some(
        (r) =>
          !uuid.safeParse(r.id).success ||
          !uuid.safeParse(r.channel_id).success ||
          r.kind !== data.kind ||
          !z.string().datetime({ offset: true }).safeParse(r.updated_at).success,
      )
    )
      throw Error("The records changed while loading. Reload before making changes.");

    const userIds = Array.from(
      new Set(
        (rows ?? [])
          .flatMap((r) => [r.assignee_user_id, r.promoted_by])
          .filter((v): v is string => !!v),
      ),
    );
    const nameMap = new Map<string, string>();
    if (userIds.length > 0) {
      const { data: profs } = await supabase
        .from("profiles")
        .select("id, full_name, preferred_name")
        .in("id", userIds);
      (profs ?? []).forEach((p) =>
        nameMap.set(p.id, (p.preferred_name || p.full_name || "").trim() || "Member"),
      );
    }

    const actions: ChannelActionRecord[] = (rows ?? []).map((r) => {
      const ch = pickNested<{ title: string; kind: string; student_id: string | null }>(r.channels);
      const meta = (r.metadata as Record<string, string> | null) ?? {};
      return {
        id: r.id,
        channel_id: r.channel_id,
        channel_title: ch?.title ?? "Channel",
        channel_kind: ch?.kind ?? "channel",
        kind: r.kind,
        status: r.status,
        priority: r.priority,
        due_at: r.due_at,
        assignee_user_id: r.assignee_user_id,
        assignee_name: r.assignee_user_id ? (nameMap.get(r.assignee_user_id) ?? "Member") : null,
        promoted_by: r.promoted_by,
        promoter_name: nameMap.get(r.promoted_by) ?? "Member",
        source_message_id: r.source_message_id,
        resolution: r.resolution,
        updated_at: r.updated_at,
        created_at: r.created_at,
        resolved_at: r.resolved_at,
        action_item_id:
          (meta.action_item_id as string | undefined) ?? (r.target_id as string | null) ?? null,
        calendar_event_id: (meta.calendar_event_id as string | undefined) ?? null,
        student_id: ch?.student_id ?? null,
      };
    });

    return { actions };
  });

/**
 * Mark a mention as seen. Only the mentioned user can do this.
 */
export const markMentionSeen = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (input: {
      mention_id: string;
      expected_channel_id?: string;
      expected_message_id?: string;
      expected_viewer_id?: string;
    }) =>
      z
        .object({
          mention_id: uuid,
          expected_channel_id: uuid.optional(),
          expected_message_id: uuid.optional(),
          ...viewerIntentSchema.shape,
        })
        .parse(input),
  )
  .handler(async ({ data, context }) => {
    assertExpectedViewer(data, context.userId);
    const { supabase, userId } = context;
    const { data: mention, error } = await supabase
      .from("channel_mentions")
      .select("id,channel_id,message_id,mentioned_user_id,seen_at")
      .eq("id", data.mention_id)
      .eq("mentioned_user_id", userId)
      .maybeSingle();
    if (
      error ||
      !mention ||
      mention.id !== data.mention_id ||
      mention.mentioned_user_id !== userId ||
      (data.expected_channel_id && mention.channel_id !== data.expected_channel_id) ||
      (data.expected_message_id && mention.message_id !== data.expected_message_id)
    )
      throw new Error("This mention is no longer available. Reload your mentions.");
    const { data: message, error: messageError } = await supabase
      .from("channel_messages")
      .select("id,channel_id,deleted_at")
      .eq("id", mention.message_id)
      .eq("channel_id", mention.channel_id)
      .is("deleted_at", null)
      .maybeSingle();
    if (
      messageError ||
      !message ||
      message.id !== mention.message_id ||
      message.channel_id !== mention.channel_id ||
      message.deleted_at
    )
      throw new Error("This mentioned message is no longer available. Reload your mentions.");
    let saved = mention;
    if (!mention.seen_at) {
      const { data: updated, error: updateError } = await supabase
        .from("channel_mentions")
        .update({ seen_at: new Date().toISOString() })
        .eq("id", mention.id)
        .eq("mentioned_user_id", userId)
        .eq("channel_id", mention.channel_id)
        .eq("message_id", mention.message_id)
        .is("seen_at", null)
        .select("id,channel_id,message_id,mentioned_user_id,seen_at")
        .single();
      if (updateError || !updated)
        throw new Error("We couldn't confirm this mention was marked seen. Reload your mentions.");
      saved = updated;
    }
    if (
      saved.id !== mention.id ||
      saved.channel_id !== mention.channel_id ||
      saved.message_id !== mention.message_id ||
      saved.mentioned_user_id !== userId ||
      !saved.seen_at ||
      !Number.isFinite(Date.parse(saved.seen_at))
    )
      throw new Error("We couldn't confirm this mention was marked seen. Reload your mentions.");
    return {
      ok: true,
      mention_id: saved.id,
      channel_id: saved.channel_id,
      message_id: saved.message_id,
      seen_at: saved.seen_at,
    };
  });

import { saveRecommendationFollowup, resolveRecommendationFollowup } from "./recommendation-save.server";
import {createPlanningRecordAtomically} from "./planning-record-write.server";
import {assertExpectedViewer,viewerIntentSchema} from "./viewer-intent";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Lightweight server fns that turn a recommended resource or partner
 * into a tracked follow-up: action item, calendar event, or meeting prep
 * item on the next scheduled IEP/PPT/transition meeting.
 *
 * These keep the recommendation surface coherent with the rest of the
 * platform's "planning -> follow-through" loop without changing existing
 * server fns.
 */

const inputBase = z.object({
  ...viewerIntentSchema.shape,
  request_id: z.string().uuid().optional(),
  student_id: z.string().uuid(),
  source_kind: z.enum(["resource", "partner"]),
  source_id: z.string().trim().min(1).max(200),
  title: z.string().trim().min(1).max(200),
  context_note: z.string().trim().max(2000).optional(),
  next_step: z.string().trim().max(500).optional(),
  related_goal_area: z.string().trim().max(80).optional(),
});

export const addRecommendationToActionItems = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => inputBase.parse(i))
  .handler(async ({ data, context }) => {
    assertExpectedViewer(data,context.userId);
    const { supabase, userId } = context;
    const description = [
      data.source_kind === "resource" ? "From recommended resource." : "From recommended partner.",
      data.next_step ? `Suggested next step: ${data.next_step}` : null,
      data.context_note ?? null,
    ]
      .filter(Boolean)
      .join("\n\n");

    const item = await createPlanningRecordAtomically(supabase,userId,"action_items",{
      student_id:data.student_id,expected_viewer_id:data.expected_viewer_id,request_id:data.request_id,
      title:data.source_kind === "resource" ? `Review: ${data.title}` : `Follow up with: ${data.title}`,
      description,category:"family",priority:"medium",related_goal_area:data.related_goal_area??null,status:"not_started",
    });
    return {ok:true as const,item};
  });

const followupInput = inputBase.extend({ request_id: z.string().uuid() });
export const addRecommendationToCalendar = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => followupInput.extend({ event_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }).parse(input))
  .handler(async ({ data, context }) => {
    assertExpectedViewer(data, context.userId);
    return saveRecommendationFollowup(context.supabase, context.userId, "calendar", { ...data, event_date: data.event_date ?? new Date(Date.now()+14*86400000).toISOString().slice(0,10) });
  });
export const addRecommendationToNextMeetingPrep = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => followupInput.parse(input))
  .handler(async ({ data, context }) => {
    assertExpectedViewer(data, context.userId);
    return saveRecommendationFollowup(context.supabase, context.userId, "prep", data);
  });
export const checkRecommendationFollowup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({...viewerIntentSchema.shape,student_id:z.string().uuid(),request_id:z.string().uuid(),kind:z.enum(["calendar","prep"])}).parse(input))
  .handler(async ({ data, context }) => {
    assertExpectedViewer(data, context.userId);
    return resolveRecommendationFollowup(context.supabase,context.userId,data);
  });

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { safeStudentDraftReturnTo } from "./task-keys";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Workstream 5 — Student navigation contract.
 *
 * `student_workflow_drafts` stores in-progress work keyed by
 * (user_id, task_key). All access is scoped to `auth.uid()` via RLS;
 * these server functions are the only supported client entry point.
 */

export type DraftPayload =
  | null
  | string
  | number
  | boolean
  | { [key: string]: DraftPayload }
  | DraftPayload[];

export type StudentWorkflowDraft = {
  id: string;
  task_key: string;
  payload: DraftPayload;
  return_to: string | null;
  updated_at: string;
  revision: { id: string; updatedAt: string; payload: DraftPayload; returnTo: string | null };
};

const draftPayloadSchema: z.ZodType<DraftPayload> = z.lazy(() =>
  z.union([
    z.null(),
    z.string(),
    z.number(),
    z.boolean(),
    z.array(draftPayloadSchema),
    z.record(z.string(), draftPayloadSchema),
  ]),
);

const draftRowSchema = z.object({
  id: z.string().uuid(),
  user_id: z.string().uuid(),
  task_key: z.string(),
  payload: draftPayloadSchema,
  return_to: z.string().nullable(),
  updated_at: z.string().datetime({ offset: true }),
});
function canonicalPayload(value: DraftPayload): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonicalPayload).join(",") + "]";
  return (
    "{" +
    Object.keys(value)
      .sort()
      .map((key) => JSON.stringify(key) + ":" + canonicalPayload(value[key]))
      .join(",") +
    "}"
  );
}
const FIELDS = "id,user_id,task_key,payload,return_to,updated_at";
const revisionSchema = z
  .object({
    id: z.string().uuid(),
    updatedAt: z.string().datetime({ offset: true }),
    payload: draftPayloadSchema,
    returnTo: z.string().nullable(),
  })
  .strict();
function checkedDraft(value: unknown, actor: string, task?: string): StudentWorkflowDraft {
  const parsed = draftRowSchema.safeParse(value);
  if (
    !parsed.success ||
    parsed.data.user_id !== actor ||
    (task !== undefined && parsed.data.task_key !== task)
  ) {
    throw new Error("Your saved work could not be confirmed. Please refresh before continuing.");
  }
  const { user_id: _owner, ...draft } = parsed.data;
  return {
    ...draft,
    return_to: safeStudentDraftReturnTo(draft.task_key, draft.return_to),
    revision: {
      id: draft.id,
      updatedAt: draft.updated_at,
      payload: draft.payload,
      returnTo: draft.return_to,
    },
  };
}

const TASK_KEY = z
  .string()
  .trim()
  .min(1)
  .max(128)
  .regex(/^[a-z0-9_.:-]+$/, "task_key must be lowercase slug");

export const getStudentWorkflowDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) =>
    z.object({ taskKey: TASK_KEY, expectedActorId: z.string().uuid() }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    if (data.expectedActorId !== userId)
      throw new Error("Your account changed. Please reload before continuing.");
    const { data: row, error } = await supabase
      .from("student_workflow_drafts")
      .select(FIELDS)
      .eq("user_id", userId)
      .eq("task_key", data.taskKey)
      .maybeSingle();
    if (error) {
      throw new Error("Your saved work could not be loaded. Please try again.");
    }
    return {
      actorId: userId,
      draft: row === null ? null : checkedDraft(row, userId, data.taskKey),
    };
  });

export const listStudentWorkflowDrafts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) =>
    z
      .object({
        expectedActorId: z.string().uuid(),
        limit: z.number().int().min(1).max(20).optional(),
      })
      .parse(i ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    if (data.expectedActorId !== userId)
      throw new Error("Your account changed. Please reload before continuing.");
    const { data: rows, error } = await supabase
      .from("student_workflow_drafts")
      .select(FIELDS)
      .eq("user_id", userId)
      .order("updated_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(data.limit ?? 5);
    if (error) {
      throw new Error("Your saved work could not be loaded. Please try again.");
    }
    if (!Array.isArray(rows))
      throw new Error("Your saved work could not be loaded. Please try again.");
    const drafts = rows.map((row) => checkedDraft(row, userId));
    if (
      drafts.length > (data.limit ?? 5) ||
      new Set(drafts.map((row) => row.id)).size !== drafts.length ||
      new Set(drafts.map((row) => row.task_key)).size !== drafts.length
    ) {
      throw new Error("Your saved work could not be confirmed. Please try again.");
    }
    return { actorId: userId, drafts };
  });

export const saveStudentWorkflowDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) =>
    z
      .object({
        expectedActorId: z.string().uuid(),
        taskKey: TASK_KEY,
        payload: draftPayloadSchema,
        returnTo: z.string().max(512).optional(),
        // null means create only, never overwrite an existing draft.
        expected: revisionSchema.nullable(),
      })
      .strict()
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    if (data.expectedActorId !== userId)
      throw new Error("Your account changed. Please reload before continuing.");
    const returnTo = safeStudentDraftReturnTo(data.taskKey, data.returnTo);
    if (data.returnTo !== undefined && data.returnTo !== returnTo) {
      throw new Error("Choose the page for this saved task before continuing.");
    }
    const values = { payload: data.payload as never, return_to: returnTo };
    const table = supabase.from("student_workflow_drafts");
    const query =
      data.expected === null
        ? table.insert({ ...values, user_id: userId, task_key: data.taskKey })
        : table
            .update(values)
            .eq("user_id", userId)
            .eq("task_key", data.taskKey)
            .eq("id", data.expected.id)
            .eq("updated_at", data.expected.updatedAt)
            .eq("payload", JSON.stringify(data.expected.payload));
    if (data.expected) {
      if (data.expected.returnTo === null) query.is("return_to", null);
      else query.eq("return_to", data.expected.returnTo);
    }
    const { data: row, error } = await query.select(FIELDS).single();
    if (error)
      throw new Error(
        "Your draft was not confirmed saved. Reload your saved work before trying again.",
      );
    const draft = checkedDraft(row, userId, data.taskKey);
    if (
      canonicalPayload(draft.payload) !== canonicalPayload(data.payload) ||
      row.return_to !== returnTo ||
      (data.expected && draft.id !== data.expected.id)
    )
      throw new Error("Your saved work could not be confirmed. Please reload.");
    return { ok: true, actorId: userId, draft };
  });

export const clearStudentWorkflowDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) =>
    z
      .object({ expectedActorId: z.string().uuid(), taskKey: TASK_KEY, expected: revisionSchema })
      .strict()
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    if (data.expectedActorId !== userId)
      throw new Error("Your account changed. Please reload before continuing.");
    const query = supabase
      .from("student_workflow_drafts")
      .delete()
      .eq("user_id", userId)
      .eq("task_key", data.taskKey)
      .eq("id", data.expected.id)
      .eq("updated_at", data.expected.updatedAt)
      .eq("payload", JSON.stringify(data.expected.payload));
    if (data.expected.returnTo === null) query.is("return_to", null);
    else query.eq("return_to", data.expected.returnTo);
    const { data: row, error } = await query.select(FIELDS).single();
    if (error)
      throw new Error(
        "Your draft was not confirmed removed. Reload your saved work before trying again.",
      );
    const draft = checkedDraft(row, userId, data.taskKey);
    if (
      draft.id !== data.expected.id ||
      draft.updated_at !== data.expected.updatedAt ||
      canonicalPayload(draft.payload) !== canonicalPayload(data.expected.payload) ||
      row.return_to !== data.expected.returnTo
    ) {
      throw new Error("Your draft removal could not be confirmed. Please reload.");
    }
    return { ok: true, actorId: userId, removedId: draft.id };
  });

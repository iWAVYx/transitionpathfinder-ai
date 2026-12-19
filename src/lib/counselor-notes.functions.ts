// Caller-scoped confidential notes. Database contributor policy remains authoritative.
import { z } from "zod";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  assertPrivateStudent,
  assertPrivateViewer,
  privateViewerIntent,
} from "./private-history-access.server";
import { readReportPages } from "./report-query-pages";
const uuid = z.string().uuid();
const scope = privateViewerIntent.extend({ student_id: uuid });
const failure = "Private notes could not be loaded. Please try again.";
const unconfirmed = "Your note was not confirmed saved. Review saved notes before trying again.";
const rowSchema = z.object({
  id: uuid,
  student_id: uuid,
  contributor_id: uuid.nullable(),
  created_at: z.string().datetime({ offset: true }),
  updated_at: z.string().datetime({ offset: true }),
  occurred_at: z.string().nullable(),
  source_id: uuid.nullable(),
  permission_scope: z.literal("counselor_scope"),
  source_kind: z.literal("counselor_note"),
  payload: z.object({ note: z.string(), focus: z.string().nullable().optional() }),
});
const fields =
  "id,student_id,contributor_id,created_at,updated_at,occurred_at,source_id,permission_scope,source_kind,payload";
export type CounselorNoteRow = {
  id: string;
  student_id: string;
  contributor_id: string | null;
  created_at: string;
  updated_at: string;
  occurred_at: string | null;
  note: string;
  focus: string | null;
};
function view(value: unknown, student: string): CounselorNoteRow {
  const row = rowSchema.parse(value);
  if (row.student_id !== student) throw Error(failure);
  return {
    id: row.id,
    student_id: row.student_id,
    contributor_id: row.contributor_id,
    created_at: row.created_at,
    updated_at: row.updated_at,
    occurred_at: row.occurred_at,
    note: row.payload.note,
    focus: row.payload.focus || null,
  };
}
export const listCounselorNotes = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => scope.parse(input))
  .handler(async ({ data, context }) => {
    assertPrivateViewer(data, context.userId);
    try {
      await assertPrivateStudent(context, data.student_id);
      const rows = await readReportPages<unknown>((from, to) =>
        context.supabase
          .from("evidence_items")
          .select(fields, { count: "exact" })
          .eq("student_id", data.student_id)
          .eq("permission_scope", "counselor_scope")
          .eq("source_kind", "counselor_note")
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .range(from, to),
      );
      const notes = rows.map((row) => view(row, data.student_id));
      if (new Set(notes.map((row) => row.id)).size !== notes.length) throw Error(failure);
      await assertPrivateStudent(context, data.student_id);
      return { notes, actor_id: context.userId, student_id: data.student_id };
    } catch {
      throw Error(failure);
    }
  });
export const createCounselorNote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    scope
      .extend({
        request_id: uuid,
        note: z.string().trim().min(1).max(4000),
        focus: z.string().trim().max(120).nullable().optional(),
      })
      .strict()
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    assertPrivateViewer(data, context.userId);
    try {
      await assertPrivateStudent(context, data.student_id, true);
      const payload = { note: data.note, focus: data.focus || null };
      const { data: saved, error } = await context.supabase
        .from("evidence_items")
        .insert({
          id: data.request_id,
          student_id: data.student_id,
          kind: "counselor_note",
          subject_type: "student",
          subject_id: data.student_id,
          source_kind: "counselor_note",
          source_id: data.request_id,
          contributor_id: context.userId,
          occurred_at: new Date().toISOString(),
          verification_state: "human_confirmed",
          permission_scope: "counselor_scope",
          payload,
        })
        .select(fields)
        .single();
      if (error) throw Error(unconfirmed);
      const parsed = rowSchema.parse(saved),
        note = view(saved, data.student_id);
      if (
        note.id !== data.request_id ||
        parsed.source_id !== data.request_id ||
        note.contributor_id !== context.userId ||
        note.note !== payload.note ||
        note.focus !== payload.focus
      )
        throw Error(unconfirmed);
      await assertPrivateStudent(context, data.student_id, true);
      return {
        note,
        actor_id: context.userId,
        student_id: data.student_id,
        request_id: data.request_id,
      };
    } catch {
      throw Error(unconfirmed);
    }
  });

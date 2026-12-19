import { z } from "zod";
import { progressTimestampKey } from "./progress-contract";
import { assertExpectedViewer } from "./viewer-intent";

export const calendarIdentity = z.object({
  expected_viewer_id: z.string().uuid(),
  student_id: z.string().uuid().nullable(),
  id: z.string().uuid(),
});
export const calendarRevision = calendarIdentity.extend({
  expected_updated_at: z.string().datetime({ offset: true }),
});
type Intent = z.infer<typeof calendarIdentity> & { expected_updated_at?: string };
type Client = { rpc: (...args: any[]) => PromiseLike<{ data: unknown; error: unknown }> };
const stamp = z.string().datetime({ offset: true });
const failure = () =>
  Error(
    "We couldn’t confirm this change. Check the saved calendar or meeting before trying again.",
  );

export async function writeCalendarControl(
  client: Client,
  actor: string,
  operation: "create" | "update" | "delete" | "prep" | "check",
  intent: Intent,
  fields: Record<string, unknown> = {},
) {
  assertExpectedViewer(intent, actor);
  try {
    const result = await client.rpc("write_calendar_control", {
      _actor: actor,
      _op: operation,
      _id: intent.id,
      _student: intent.student_id,
      _revision: intent.expected_updated_at ?? null,
      _fields: fields,
    });
    if (result.error !== null) throw failure();
    const envelope = z.object({
      schema: z.literal("calendar-control-v1"),
      operation: z.literal(operation),
      actor_id: z.literal(actor),
      student_id: z.literal(intent.student_id),
      id: z.literal(intent.id),
      revision: stamp.nullable(),
    });
    if (operation === "check") {
      const checked = envelope
        .extend({ revision: z.null(), state: z.enum(["saved", "removed", "cancelled"]) })
        .strict()
        .parse(result.data);
      return {
        id: checked.id,
        student_id: checked.student_id,
        actor_id: actor,
        state: checked.state,
        operation,
      };
    }
    const response = envelope
      .extend({
        row: z
          .object({
            id: z.string().uuid(),
            student_id: z.literal(intent.student_id),
            updated_at: stamp,
          })
          .passthrough(),
      })
      .strict()
      .parse(result.data);
    const row = response.row;
    if (operation !== "prep" && row.owner_user_id !== actor) throw failure();
    if (operation === "create") {
      if (response.revision !== null || row.source_type !== "manual") throw failure();
    } else {
      if (row.id !== intent.id || !intent.expected_updated_at || !response.revision)
        throw failure();
      const previous = progressTimestampKey(intent.expected_updated_at);
      if (
        progressTimestampKey(response.revision) !== previous ||
        (operation === "delete"
          ? progressTimestampKey(row.updated_at) !== previous
          : progressTimestampKey(row.updated_at) <= previous)
      )
        throw failure();
    }
    for (const [key, value] of Object.entries(fields)) {
      if (value === undefined) continue;
      const expected =
        (key === "start_time" || key === "end_time") &&
        typeof value === "string" &&
        value.length === 5
          ? value + ":00"
          : value;
      if (JSON.stringify(row[key]) !== JSON.stringify(expected)) throw failure();
    }
    return {
      ok: true as const,
      id: row.id,
      request_id: intent.id,
      student_id: row.student_id,
      actor_id: actor,
      updated_at: row.updated_at,
      operation,
    };
  } catch {
    throw failure();
  }
}

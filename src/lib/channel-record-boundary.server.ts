import { z } from "zod";
import { assertExpectedViewer } from "./viewer-intent";
import { progressTimestampKey } from "./progress-contract";
const uuid = z.string().uuid(),
  stamp = z.string().datetime({ offset: true });
const row = z
  .object({
    id: uuid,
    channel_id: uuid,
    message_id: uuid,
    promoted_by: uuid,
    kind: z.string(),
    status: z.enum(["open", "in_progress", "resolved", "dismissed"]),
    updated_at: stamp,
    assignee_user_id: uuid.nullable(),
    target_id: uuid.nullable(),
    metadata: z.record(z.string(), z.unknown()),
  })
  .passthrough();
const failed = () =>
  Error("We couldn't confirm this record change. Check the saved records before trying again.");
export type ChannelCreationIdentity = {
  channel_id: string;
  message_id: string;
  request_id: string;
  expected_student_id: string | null;
  expected_viewer_id?: string;
};
export async function createChannelRecord(
  client: any,
  actor: string,
  data: ChannelCreationIdentity & {
    expected_message_body: string;
    kind: string;
    priority?: string | null;
    due_at?: string | null;
    assignee_user_id?: string | null;
    resolution?: string | null;
    create_action_item: boolean;
    create_calendar_event: boolean;
  },
) {
  assertExpectedViewer(data, actor);
  try {
    const fields = {
      kind: data.kind,
      priority: data.priority ?? null,
      due_at: data.due_at ?? null,
      assignee_user_id: data.assignee_user_id ?? null,
      resolution: data.resolution ?? null,
      create_action_item: data.create_action_item,
      create_calendar_event: data.create_calendar_event,
    };
    const result = await client.rpc("create_channel_record", {
      _actor: actor,
      _channel: data.channel_id,
      _student: data.expected_student_id,
      _message: data.message_id,
      _request: data.request_id,
      _expected_body: data.expected_message_body,
      _fields: fields,
    });
    if (result.error !== null) throw failed();
    const receipt = z
      .object({
        schema: z.literal("channel-record-create-v1"),
        actor_id: z.literal(actor),
        channel_id: z.literal(data.channel_id),
        student_id: z.literal(data.expected_student_id),
        message_id: z.literal(data.message_id),
        request_id: z.literal(data.request_id),
        row,
        task_id: uuid.nullable(),
        calendar_id: uuid.nullable(),
      })
      .strict()
      .parse(result.data);
    const saved = receipt.row;
    if (
      saved.id !== data.request_id ||
      saved.channel_id !== data.channel_id ||
      saved.message_id !== data.message_id ||
      saved.source_message_id !== data.message_id ||
      saved.promoted_by !== actor ||
      saved.kind !== data.kind ||
      saved.status !== "open" ||
      saved.priority !== fields.priority ||
      saved.assignee_user_id !== fields.assignee_user_id ||
      saved.resolution !== fields.resolution ||
      !same(saved.due_at, fields.due_at, "due_at") ||
      !!receipt.task_id !== data.create_action_item ||
      !!receipt.calendar_id !== data.create_calendar_event ||
      saved.target_id !== receipt.task_id
    )
      throw failed();
    const meta = {
      ...(receipt.task_id ? { action_item_id: receipt.task_id } : {}),
      ...(receipt.calendar_id ? { calendar_event_id: receipt.calendar_id } : {}),
    };
    if (
      Object.keys(saved.metadata).length !== Object.keys(meta).length ||
      Object.entries(meta).some(([k, v]) => saved.metadata[k] !== v)
    )
      throw failed();
    return {
      action_id: saved.id,
      channel_id: saved.channel_id,
      message_id: saved.message_id,
      kind: data.kind as "action" | "decision" | "question" | "feedback",
      sync: {
        action_item: receipt.task_id ? ("created" as const) : ("not_requested" as const),
        calendar: receipt.calendar_id ? ("created" as const) : ("not_requested" as const),
        links:
          receipt.task_id || receipt.calendar_id ? ("saved" as const) : ("not_needed" as const),
      },
      action_item_id: receipt.task_id,
      calendar_event_id: receipt.calendar_id,
    };
  } catch {
    throw failed();
  }
}
function same(actual: unknown, expected: unknown, key: string) {
  if (key.endsWith("_at") && typeof actual === "string" && typeof expected === "string")
    return progressTimestampKey(actual) === progressTimestampKey(expected);
  return actual === expected;
}
export async function writeChannelRecord(
  client: any,
  actor: string,
  operation: "update" | "delete",
  data: {
    action_id: string;
    expected_channel_id: string;
    expected_student_id: string | null;
    expected_updated_at: string;
    expected_viewer_id?: string;
  },
  patch: Record<string, unknown>,
) {
  assertExpectedViewer(data, actor);
  try {
    const result = await client.rpc("write_channel_record", {
      _operation: operation,
      _actor: actor,
      _channel: data.expected_channel_id,
      _student: data.expected_student_id,
      _record: data.action_id,
      _expected_updated_at: data.expected_updated_at,
      _patch: patch,
    });
    if (result.error !== null) throw failed();
    const receipt = z
        .object({
          schema: z.literal("channel-record-write-v1"),
          operation: z.literal(operation),
          actor_id: z.literal(actor),
          channel_id: z.literal(data.expected_channel_id),
          student_id: z.literal(data.expected_student_id),
          record_id: z.literal(data.action_id),
          expected_updated_at: stamp,
          row,
          task_updated: z.boolean(),
        })
        .strict()
        .parse(result.data),
      saved = receipt.row;
    if (
      saved.id !== data.action_id ||
      saved.channel_id !== data.expected_channel_id ||
      progressTimestampKey(receipt.expected_updated_at) !==
        progressTimestampKey(data.expected_updated_at) ||
      Object.entries(patch).some(([k, v]) => !same(saved[k], v, k))
    )
      throw failed();
    if (
      operation === "update"
        ? progressTimestampKey(saved.updated_at) <= progressTimestampKey(data.expected_updated_at)
        : progressTimestampKey(saved.updated_at) !== progressTimestampKey(data.expected_updated_at)
    )
      throw failed();
    const hasTask = !!saved.target_id || !!saved.metadata.action_item_id;
    if (receipt.task_updated !== (operation === "update" && patch.status !== undefined && hasTask))
      throw failed();
    return {
      ok: true as const,
      action_id: saved.id,
      channel_id: saved.channel_id,
      status: saved.status,
      assignee_user_id: saved.assignee_user_id,
      updated_at: saved.updated_at,
      sync: {
        action_item: receipt.task_updated ? ("updated" as const) : ("not_requested" as const),
      },
    };
  } catch {
    throw failed();
  }
}
export async function resolveChannelRecord(
  client: any,
  actor: string,
  data: ChannelCreationIdentity,
) {
  assertExpectedViewer(data, actor);
  try {
    const result = await client.rpc("resolve_channel_record_creation", {
      _actor: actor,
      _channel: data.channel_id,
      _student: data.expected_student_id,
      _message: data.message_id,
      _request: data.request_id,
    });
    if (result.error !== null) throw failed();
    return z
      .object({
        schema: z.literal("channel-record-outcome-v1"),
        actor_id: z.literal(actor),
        channel_id: z.literal(data.channel_id),
        student_id: z.literal(data.expected_student_id),
        message_id: z.literal(data.message_id),
        request_id: z.literal(data.request_id),
        state: z.enum(["committed", "cancelled", "deleted"]),
      })
      .strict()
      .parse(result.data);
  } catch {
    throw failed();
  }
}

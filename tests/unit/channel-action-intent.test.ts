import { beforeEach, describe, it, expect, vi } from "vitest";
const admin = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let parse = (v: any) => v;
    const b = {
      middleware: () => b,
      validator: (v: any) => {
        parse = v;
        return b;
      },
      handler:
        (fn: any) =>
        ({ data, context }: any) =>
          fn({ data: parse(data), context }),
    };
    return b;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: admin }));
import {
  promoteMessageToAction,
  updateChannelAction,
  deleteChannelAction,
  checkChannelRecordCreation,
} from "@/lib/channel-actions.functions";
const actor = "11111111-1111-4111-8111-111111111111",
  channel = "22222222-2222-4222-8222-222222222222",
  student = "33333333-3333-4333-8333-333333333333",
  id = "44444444-4444-4444-8444-444444444444",
  message = "55555555-5555-4555-8555-555555555555",
  other = "66666666-6666-4666-8666-666666666666";
const stamp = "2026-12-07T10:00:00Z",
  next = "2026-12-07T10:01:00Z";
const createIntent = {
  request_id: id,
  channel_id: channel,
  message_id: message,
  expected_student_id: student,
  expected_viewer_id: actor,
  expected_message_body: "Fictional",
  kind: "action",
  create_action_item: false,
  create_calendar_event: false,
};
const editIntent = {
  action_id: id,
  expected_channel_id: channel,
  expected_student_id: student,
  expected_viewer_id: actor,
  expected_updated_at: stamp,
};
const row = () => ({
  id,
  channel_id: channel,
  message_id: message,
  source_message_id: message,
  promoted_by: actor,
  kind: "action",
  status: "open",
  updated_at: stamp,
  assignee_user_id: null,
  priority: null,
  due_at: null,
  resolution: null,
  target_id: null,
  metadata: {},
});
function setup(operation = "create") {
  const saved = row();
  const result: any = {
    error: null,
    data:
      operation === "create"
        ? {
            schema: "channel-record-create-v1",
            actor_id: actor,
            channel_id: channel,
            student_id: student,
            message_id: message,
            request_id: id,
            row: saved,
            task_id: null,
            calendar_id: null,
          }
        : operation === "resolve"
          ? {
              schema: "channel-record-outcome-v1",
              actor_id: actor,
              channel_id: channel,
              student_id: student,
              message_id: message,
              request_id: id,
              state: "committed",
            }
          : {
              schema: "channel-record-write-v1",
              operation,
              actor_id: actor,
              channel_id: channel,
              student_id: student,
              record_id: id,
              expected_updated_at: stamp,
              row: {
                ...saved,
                updated_at: operation === "delete" ? stamp : next,
                status: operation === "delete" ? "open" : "resolved",
              },
              task_updated: false,
            },
  };
  const client = {
    from: vi.fn(() => {
      throw Error("Raw fallback forbidden");
    }),
    rpc: vi.fn(async () => result),
  };
  return { client, result };
}
const call = async (fn: any, data: any, client: any) =>
  fn({ data, context: { userId: actor, supabase: client } });
beforeEach(() => {
  vi.clearAllMocks();
  admin.from.mockImplementation(() => {
    throw Error("No notification expected");
  });
});
const operations = [
  ["create", promoteMessageToAction, createIntent],
  ["update", updateChannelAction, { ...editIntent, status: "resolved" }],
  ["delete", deleteChannelAction, editIntent],
  ["resolve", checkChannelRecordCreation, createIntent],
] as const;
describe("atomic channel API contracts", () => {
  for (const [op, fn, intent] of operations) {
    it(`${op}: calls exactly one reviewed transaction with no raw fallback`, async () => {
      const { client } = setup(op);
      await call(fn, intent, client);
      expect(client.rpc).toHaveBeenCalledOnce();
      expect(client.from).not.toHaveBeenCalled();
    });
    it(`${op}: rejects a changed account before transport`, async () => {
      const { client } = setup(op);
      await expect(call(fn, { ...intent, expected_viewer_id: other }, client)).rejects.toThrow();
      expect(client.rpc).not.toHaveBeenCalled();
    });
    for (const field of ["actor_id", "channel_id", "student_id", "schema"])
      it(`${op}: rejects foreign receipt ${field}`, async () => {
        const { client, result } = setup(op);
        result.data[field] = other;
        await expect(call(fn, intent, client)).rejects.toThrow();
        expect(admin.from).not.toHaveBeenCalled();
      });
    for (const failure of ["denied", "missing", "transport"])
      it(`${op}: does not retry ${failure}`, async () => {
        const { client, result } = setup(op);
        if (failure === "denied") result.error = { message: "private" };
        else if (failure === "missing") result.data = null;
        else client.rpc.mockRejectedValue(new Error("private"));
        await expect(call(fn, intent, client)).rejects.toThrow("couldn't confirm");
        expect(client.rpc).toHaveBeenCalledOnce();
        expect(client.from).not.toHaveBeenCalled();
      });
  }
  for (const field of [
    "id",
    "channel_id",
    "message_id",
    "source_message_id",
    "promoted_by",
    "kind",
    "status",
    "priority",
    "due_at",
    "resolution",
    "target_id",
  ])
    it(`creation rejects changed saved ${field}`, async () => {
      const { client, result } = setup();
      result.data.row[field] = other;
      await expect(call(promoteMessageToAction, createIntent, client)).rejects.toThrow();
    });
  it("requires a durable request ID before transport", async () => {
    const { client } = setup();
    await expect(
      call(promoteMessageToAction, { ...createIntent, request_id: undefined }, client),
    ).rejects.toThrow();
    expect(client.rpc).not.toHaveBeenCalled();
  });
  it("requires a loaded revision before editing", async () => {
    const { client } = setup("update");
    await expect(
      call(
        updateChannelAction,
        { ...editIntent, expected_updated_at: undefined, status: "resolved" },
        client,
      ),
    ).rejects.toThrow();
    expect(client.rpc).not.toHaveBeenCalled();
  });
  for (const copies of [{ task_id: other }, { calendar_id: other }])
    it("rejects unrequested copies", async () => {
      const { client, result } = setup();
      Object.assign(result.data, copies);
      await expect(call(promoteMessageToAction, createIntent, client)).rejects.toThrow();
    });
  it("checks requested copies and exact durable metadata", async () => {
    const { client, result } = setup();
    result.data.task_id = other;
    result.data.row.target_id = other;
    result.data.row.metadata = { action_item_id: other };
    const saved = await call(
      promoteMessageToAction,
      { ...createIntent, create_action_item: true },
      client,
    );
    expect(saved.sync.action_item).toBe("created");
    result.data.row.metadata = { action_item_id: message };
    await expect(
      call(promoteMessageToAction, { ...createIntent, create_action_item: true }, client),
    ).rejects.toThrow();
  });
  for (const field of ["expected_updated_at", "record_id"])
    it(`update rejects stale receipt ${field}`, async () => {
      const { client, result } = setup("update");
      result.data[field] = other;
      await expect(
        call(updateChannelAction, { ...editIntent, status: "resolved" }, client),
      ).rejects.toThrow();
    });
  it("requires channel and task to both be confirmed", async () => {
    const { client, result } = setup("update");
    result.data.row.target_id = other;
    result.data.row.metadata = { action_item_id: other };
    await expect(
      call(updateChannelAction, { ...editIntent, status: "resolved" }, client),
    ).rejects.toThrow();
    result.data.task_updated = true;
    expect(
      (await call(updateChannelAction, { ...editIntent, status: "resolved" }, client)).sync
        .action_item,
    ).toBe("updated");
  });
  for (const state of ["committed", "cancelled", "deleted"])
    it(`only checks ${state} without creating again`, async () => {
      const { client, result } = setup("resolve");
      result.data.state = state;
      expect((await call(checkChannelRecordCreation, createIntent, client)).state).toBe(state);
      expect(client.rpc.mock.calls[0][0]).toBe("resolve_channel_record_creation");
    });
});

import { describe, it, expect, vi } from "vitest";
import { synchronizeChannelTask } from "@/lib/channel-task-mirror.server";
const actor = "11111111-1111-4111-8111-111111111111",
  student = "22222222-2222-4222-8222-222222222222",
  id = "33333333-3333-4333-8333-333333333333",
  other = "44444444-4444-4444-8444-444444444444";
const before = "2026-12-06T10:00:00Z",
  after = "2026-12-06T10:01:00Z";
function setup(patch: any = {}) {
  const task = { id, student_id: student, status: "not_started", updated_at: before, ...patch };
  const q: any = {
    select: vi.fn(() => q),
    eq: vi.fn(() => q),
    maybeSingle: vi.fn(async () => ({ data: task, error: null })),
  };
  const result: any = {
    error: null,
    data: {
      schema: "action-item-update-v1",
      actor_id: actor,
      student_id: student,
      action_id: id,
      expected_updated_at: before,
      previous_status: "not_started",
      changed: true,
      row: {
        id,
        student_id: student,
        title: "Synthetic task",
        status: "completed",
        category: "family",
        updated_at: after,
        pathway_report_id: null,
      },
      event_id: other,
      stale_report_id: null,
      inputs_stale_at: null,
    },
  };
  const client = { from: vi.fn(() => q), rpc: vi.fn(async () => result) };
  return { client, q, result };
}
const record = { target_id: id, metadata: { action_item_id: id }, status: "open" };
describe("channel task mirror uses the held-authority task transaction", () => {
  it("confirms task completion only with its activity receipt and exact loaded version", async () => {
    const { client, q } = setup();
    expect(await synchronizeChannelTask(client, actor, record, student, "resolved")).toBe(
      "updated",
    );
    expect(client.rpc).toHaveBeenCalledExactlyOnceWith("update_student_action_atomic", {
      _student_id: student,
      _expected_viewer_id: actor,
      _action_id: id,
      _expected_updated_at: before,
      _patch: { status: "completed" },
    });
    expect(q.eq).toHaveBeenCalledWith("student_id", student);
  });
  it.each([
    { target_id: other },
    { metadata: { action_item_id: "invalid" } },
    { metadata: [] },
    { metadata: { action_item_id: other } },
    { target_id: "invalid" },
    { status: "unknown" },
  ])("rejects conflicting or malformed links before reading a student task %#", async (patch) => {
    const { client } = setup();
    expect(
      await synchronizeChannelTask(client, actor, { ...record, ...patch }, student, "resolved"),
    ).toBe("unconfirmed");
    expect(client.from).not.toHaveBeenCalled();
    expect(client.rpc).not.toHaveBeenCalled();
  });
  it.each([
    { id: other },
    { student_id: other },
    { updated_at: "bad" },
    { status: "in_progress" },
    { status: "blocked" },
  ])(
    "does not overwrite a foreign, unavailable or independently changed task %#",
    async (patch) => {
      const { client } = setup(patch);
      expect(await synchronizeChannelTask(client, actor, record, student, "resolved")).toBe(
        "unconfirmed",
      );
      expect(client.rpc).not.toHaveBeenCalled();
    },
  );
  it.each(["event_id", "actor_id", "student_id", "expected_updated_at"])(
    "rejects an incomplete or foreign task receipt: %s",
    async (field) => {
      const { client, result } = setup();
      result.data[field] = null;
      expect(await synchronizeChannelTask(client, actor, record, student, "resolved")).toBe(
        "unconfirmed",
      );
      expect(client.rpc).toHaveBeenCalledTimes(1);
      expect(client.from).toHaveBeenCalledTimes(1);
    },
  );
  it.each(["rejection", "denied", "missing"])(
    "never retries or uses raw writes after %s",
    async (failure) => {
      const { client, result } = setup();
      if (failure === "rejection") client.rpc.mockRejectedValueOnce(new Error("private"));
      else if (failure === "denied") result.error = { message: "denied" };
      else result.data = null;
      expect(await synchronizeChannelTask(client, actor, record, student, "resolved")).toBe(
        "unconfirmed",
      );
      expect(client.rpc).toHaveBeenCalledTimes(1);
      expect(client.from).toHaveBeenCalledTimes(1);
    },
  );
  it("leaves a record without a task untouched", async () => {
    const { client } = setup();
    expect(
      await synchronizeChannelTask(
        client,
        actor,
        { ...record, target_id: null, metadata: {} },
        student,
        "resolved",
      ),
    ).toBe("not_requested");
    expect(client.from).not.toHaveBeenCalled();
  });
  it("requires a student even for a valid link", async () => {
    const { client } = setup();
    expect(await synchronizeChannelTask(client, actor, record, null, "resolved")).toBe(
      "unconfirmed",
    );
    expect(client.from).not.toHaveBeenCalled();
  });
});

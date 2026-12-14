import { expect, it, vi } from "vitest";
import { writeCalendarControl } from "@/lib/calendar-control.server";
const actor = crypto.randomUUID(),
  student = crypto.randomUUID(),
  id = crypto.randomUUID(),
  meeting = crypto.randomUUID();
const before = "2026-12-14T00:00:00.123456Z",
  after = "2026-12-14T00:00:00.123457Z";
const base = { expected_viewer_id: actor, id, student_id: student };
for (const op of ["create", "update", "delete", "prep"] as const) {
  const intent = { ...base, expected_updated_at: op === "create" ? undefined : before };
  const fields =
    op === "create"
      ? { title: "Review", start_time: "09:00" }
      : op === "prep"
        ? { meeting_id: meeting, completed: true }
        : op === "delete"
          ? {}
          : { status: "completed" };
  const row = {
    id,
    owner_user_id: actor,
    student_id: student,
    source_type: "manual",
    updated_at: op === "delete" ? before : after,
    ...fields,
    start_time: "09:00:00",
  };
  const receipt = {
    operation: op,
    actor_id: actor,
    revision: intent.expected_updated_at ?? null,
    student_id: student,
    schema: "calendar-control-v1",
    id,
    row,
  };
  it(op + " accepts the exact saved row and preserves microseconds", async () => {
    const rpc = vi.fn().mockResolvedValue({ error: null, data: receipt });
    expect(await writeCalendarControl({ rpc }, actor, op, intent, fields)).toMatchObject({
      id,
      ok: true,
      updated_at: row.updated_at,
    });
    expect(rpc).toHaveBeenCalledOnce();
  });
  for (const patch of [
    { actor_id: student },
    { student_id: actor },
    { id: student },
    { row: null },
    { operation: "wrong" },
    { row: { ...row, student_id: actor } },
    { row: { ...row, updated_at: "invalid" } },
  ])
    it(op + " rejects a malformed or mismatched receipt", async () => {
      const rpc = vi.fn().mockResolvedValue({ error: null, data: { ...receipt, ...patch } });
      await expect(writeCalendarControl({ rpc }, actor, op, intent, fields)).rejects.toThrow(
        "confirm",
      );
      expect(rpc).toHaveBeenCalledOnce();
    });
  it(op + " refuses a departed viewer before database access", async () => {
    const rpc = vi.fn();
    await expect(writeCalendarControl({ rpc }, student, op, intent, fields)).rejects.toThrow(
      "sign-in changed",
    );
    expect(rpc).not.toHaveBeenCalled();
  });
  it(op + " never exposes or retries a private failure", async () => {
    const rpc = vi.fn().mockRejectedValue(Error("PRIVATE"));
    await expect(writeCalendarControl({ rpc }, actor, op, intent, fields)).rejects.toThrow(
      "confirm",
    );
    expect(rpc).toHaveBeenCalledOnce();
  });
  if (op !== "delete")
    it(op + " rejects altered saved content", async () => {
      const rpc = vi
        .fn()
        .mockResolvedValue({
          error: null,
          data: {
            ...receipt,
            row: { ...row, completed: false, title: "Wrong", status: "scheduled" },
          },
        });
      await expect(writeCalendarControl({ rpc }, actor, op, intent, fields)).rejects.toThrow(
        "confirm",
      );
    });
}

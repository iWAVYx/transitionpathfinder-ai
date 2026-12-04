import { it, expect, vi } from "vitest";
import { resolvePlanningCreation } from "@/lib/planning-creation-recovery.server";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  actor = id(1),
  student = id(2),
  request = id(3);
for (const kind of ["goals", "action_items"] as const) {
  const data = { student_id: student, expected_viewer_id: actor, pending_request_id: request };
  const good = {
    schema: "planning-creation-outcome-v1",
    resolved: true,
    actor_id: actor,
    student_id: student,
    kind,
    record_id: request,
    state: "committed",
  };
  for (const state of ["committed", "cancelled"])
    it(`${kind}: confirms exact ${state} identity`, async () => {
      const client = { rpc: vi.fn(async () => ({ data: { ...good, state }, error: null })) };
      expect(await resolvePlanningCreation(client, actor, kind, data)).toBe(request);
      expect(client.rpc).toHaveBeenCalledOnce();
    });
  for (const patch of [
    { actor_id: id(9) },
    { student_id: id(9) },
    { kind: "other" },
    { record_id: id(9) },
    { state: "pending" },
    { resolved: false },
    { extra: "private" },
  ])
    it(`${kind}: refuses incorrect recovery ${JSON.stringify(patch)}`, async () => {
      await expect(
        resolvePlanningCreation(
          { rpc: vi.fn(async () => ({ data: { ...good, ...patch }, error: null })) },
          actor,
          kind,
          data,
        ),
      ).rejects.toThrow("earlier addition");
    });
  it(`${kind}: errors never unblock creation`, async () => {
    await expect(
      resolvePlanningCreation(
        { rpc: vi.fn(async () => ({ data: good, error: Error("private") })) },
        actor,
        kind,
        data,
      ),
    ).rejects.toThrow("earlier addition");
  });
  it(`${kind}: no pending request makes no recovery call`, async () => {
    const rpc = vi.fn();
    expect(await resolvePlanningCreation({ rpc }, actor, kind, { student_id: student })).toBeNull();
    expect(rpc).not.toHaveBeenCalled();
  });
  it(`${kind}: changed account rejected before recovery IO`, async () => {
    const rpc = vi.fn();
    await expect(resolvePlanningCreation({ rpc }, id(9), kind, data)).rejects.toThrow(
      "sign-in changed",
    );
    expect(rpc).not.toHaveBeenCalled();
  });
}

import { it, expect, vi, beforeEach } from "vitest";
const state = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock("@/lib/planning-records.server", () => ({
  readPlanningRecords: state.read,
  PLANNING_WRITE_UNCONFIRMED: "Unconfirmed",
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let parse = (x: any) => x;
    const b: any = {
      middleware: () => b,
      validator: (v: any) => {
        parse = v;
        return b;
      },
      handler: (fn: any) => (args: any) => fn({ ...args, data: parse(args.data) }),
    };
    return b;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
import { listGoals } from "@/lib/students.functions";
import { listStudentActionItems } from "@/lib/action-items.functions";
const actor = "00000000-0000-4000-8000-000000000001",
  student = "00000000-0000-4000-8000-000000000002",
  request = "00000000-0000-4000-8000-000000000003";
beforeEach(() => {
  state.read.mockReset();
  state.read.mockResolvedValue({ records: [], canEdit: true });
});
for (const [kind, fn] of [
  ["goals", listGoals],
  ["action_items", listStudentActionItems],
] as const) {
  it(`${kind}: waits for creation outcome before reading current rows`, async () => {
    let finish!: (x: any) => void;
    const rpc = vi.fn(
      () =>
        new Promise((r) => {
          finish = r;
        }),
    );
    const pending = (fn as any)({
      context: { userId: actor, supabase: { rpc } },
      data: { student_id: student, expected_viewer_id: actor, pending_request_id: request },
    });
    expect(state.read).not.toHaveBeenCalled();
    finish({
      data: {
        schema: "planning-creation-outcome-v1",
        resolved: true,
        actor_id: actor,
        student_id: student,
        kind,
        record_id: request,
        state: "committed",
      },
      error: null,
    });
    expect((await pending).confirmed_request_id).toBe(request);
    expect(state.read).toHaveBeenCalledOnce();
  });
  it(`${kind}: unavailable recovery does not return rows or confirmation`, async () => {
    const rpc = vi.fn(async () => ({ data: null, error: Error("private") }));
    await expect(
      (fn as any)({
        context: { userId: actor, supabase: { rpc } },
        data: { student_id: student, pending_request_id: request },
      }),
    ).rejects.toThrow("earlier addition");
    expect(state.read).not.toHaveBeenCalled();
  });
  it(`${kind}: ordinary reads preserve canonical access checks without recovery writes`, async () => {
    const rpc = vi.fn();
    await (fn as any)({
      context: { userId: actor, supabase: { rpc } },
      data: { student_id: student },
    });
    expect(rpc).not.toHaveBeenCalled();
    expect(state.read).toHaveBeenCalledOnce();
  });
}

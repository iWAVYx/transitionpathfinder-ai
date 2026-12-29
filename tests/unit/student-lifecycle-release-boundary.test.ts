import { it, expect, vi } from "vitest";
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const b: any = { middleware: () => b, handler: (fn: any) => fn };
    return b;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => {
  throw Error("Privileged client must never load");
});
import { seedDemoData, resetDemoData } from "@/lib/owner/demo-seed.functions";
import { readCreationOutcome, deleteStudentWithReceipt } from "@/lib/student-lifecycle.server";
const actor = "00000000-0000-4000-8000-000000000001",
  student = "00000000-0000-4000-8000-000000000002";
for (const fn of [seedDemoData, resetDemoData])
  it("blocks legacy demo mutations before privileged IO", async () => {
    const from = vi.fn();
    await expect(fn({ context: { userId: actor, supabase: { from } } } as any)).rejects.toThrow(
      "paused",
    );
    expect(from).not.toHaveBeenCalled();
  });
for (const patch of [
  { actor_id: student },
  { schema: "other" },
  { status: "present", student_id: null },
  { status: "unconfirmed", student_id: student },
  { extra: "private" },
])
  it(`rejects inconsistent self recovery ${JSON.stringify(patch)}`, async () => {
    const client = {
      from: vi.fn(),
      rpc: vi.fn(async () => ({
        data: {
          schema: "student-self-outcome-v1",
          actor_id: actor,
          status: "present",
          student_id: student,
          ...patch,
        },
        error: null,
      })),
    };
    await expect(
      readCreationOutcome(client, actor, {
        request_id: student,
        kind: "self",
        expected_viewer_id: actor,
      }),
    ).rejects.toThrow("couldn't confirm");
    expect(client.from).not.toHaveBeenCalled();
    expect(client.rpc).toHaveBeenCalledOnce();
  });
for (const [constraint, word] of [
  ["pathway_reports_student_id_fkey", "saved plans"],
  ["student_intakes_student_id_fkey", "saved plans"],
  ["license_allocations_student_id_fkey", "linked license"],
])
  it(`explains ${constraint} without claiming deletion`, async () => {
    const client = {
      from: vi.fn(),
      rpc: vi.fn(async () => ({
        data: null,
        error: { code: "23503", message: `constraint "${constraint}" failed` },
      })),
    };
    await expect(
      deleteStudentWithReceipt(client, actor, {
        id: student,
        expected_updated_at: "2026-12-03T00:00:00Z",
      }),
    ).rejects.toThrow(word);
    expect(client.from).not.toHaveBeenCalled();
  });

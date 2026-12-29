import { describe, expect, it, vi } from "vitest";
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let parse = (x: any) => x;
    const b = {
      middleware: () => b,
      validator: (v: any) => {
        parse = v;
        return b;
      },
      handler:
        (fn: any) =>
        async ({ data, context }: any) =>
          fn({ data: parse(data), context }),
    };
    return b;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
import { listChannelActions } from "@/lib/channel-tabs.functions";
const actor = "11111111-1111-4111-8111-111111111111",
  channel = "22222222-2222-4222-8222-222222222222";
const rows = Array.from({ length: 605 }, (_, i) => ({
  id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
  channel_id: channel,
  kind: "action",
  status: "open",
  priority: null,
  due_at: null,
  assignee_user_id: null,
  promoted_by: actor,
  source_message_id: null,
  resolution: null,
  created_at: "2026-12-07T10:00:00Z",
  updated_at: "2026-12-07T10:00:00Z",
  resolved_at: null,
  target_id: null,
  metadata: {},
  channels: { title: "Fictional", kind: "student_transition", student_id: null },
}));
function client(mode = "valid") {
  let page = 0;
  const queries: any[] = [];
  const db = {
    from: vi.fn((table: string) => {
      let a = 0,
        b = 499;
      const q: any = {};
      for (const name of ["select", "eq", "order", "in"]) q[name] = vi.fn(() => q);
      q.range = vi.fn((start: number, end: number) => {
        a = start;
        b = end;
        return q;
      });
      q.then = (resolve: any, reject: any) => {
        if (table === "profiles")
          return Promise.resolve({
            data: [{ id: actor, full_name: "Member", preferred_name: null }],
            error: null,
          }).then(resolve, reject);
        page++;
        let data = rows.slice(a, b + 1);
        if (mode === "duplicate" && page === 2) data[0] = rows[0];
        if (mode === "revision") data = data.map((r) => ({ ...r, updated_at: "bad" }));
        if (mode === "foreign-kind") data = data.map((r) => ({ ...r, kind: "question" }));
        return Promise.resolve({
          data: mode === "empty" ? [] : data,
          error: mode === "error" ? {} : null,
          count: mode === "count" ? null : mode === "changed" && page === 2 ? 606 : 605,
        }).then(resolve, reject);
      };
      queries.push(q);
      return q;
    }),
  };
  return { db, queries };
}
const run = (db: any) =>
  (listChannelActions as any)({
    data: { kind: "action", expected_viewer_id: actor },
    context: { userId: actor, supabase: db },
  });
describe("complete channel record reading", () => {
  it("loads records beyond 50/500 with loaded revisions and deterministic ordering", async () => {
    const { db, queries } = client();
    expect((await run(db)).actions).toHaveLength(605);
    expect(queries[0].order).toHaveBeenCalledWith("id", { ascending: true });
    expect(queries[1].range).toHaveBeenCalledWith(500, 999);
  });
  it.each(["duplicate", "revision", "foreign-kind", "empty", "error", "count", "changed"])(
    "fails visibly instead of returning partial records: %s",
    async (mode) => {
      const { db } = client(mode);
      await expect(run(db)).rejects.toThrow();
    },
  );
});

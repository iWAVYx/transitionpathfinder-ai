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
  listChannelAssigneeOptions,
} from "@/lib/channel-actions.functions";
const channel = "11111111-1111-4111-8111-111111111111",
  messageId = "22222222-2222-4222-8222-222222222222",
  student = "33333333-3333-4333-8333-333333333333",
  action = "44444444-4444-4444-8444-444444444444",
  task = "55555555-5555-4555-8555-555555555555",
  other = "66666666-6666-4666-8666-666666666666",
  viewer = "caller-viewer";
function q(result: any) {
  const query: any = { values: null, patch: null, filters: {}, window: [0, 499] };
  const resolve = () => (typeof result === "function" ? result(query) : result);
  query.then = (a: any, b: any) => Promise.resolve().then(resolve).then(a, b);
  query.maybeSingle = vi.fn(async () => resolve());
  query.single = vi.fn(async () => resolve());
  for (const method of ["select", "order"]) query[method] = vi.fn(() => query);
  query.eq = vi.fn((key: string, value: any) => {
    query.filters[key] = value;
    return query;
  });
  query.is = vi.fn((key: string, value: any) => {
    query.filters[key] = value;
    return query;
  });
  query.in = vi.fn((key: string, value: any) => {
    query.filters[key] = value;
    return query;
  });
  query.range = vi.fn((a: number, b: number) => {
    query.window = [a, b];
    return query;
  });
  query.insert = vi.fn((value: any) => {
    query.values = JSON.parse(JSON.stringify(value));
    return query;
  });
  query.update = vi.fn((value: any) => {
    query.patch = JSON.parse(JSON.stringify(value));
    return query;
  });
  return query;
}
function db(...queries: any[]) {
  return {
    from: vi.fn(() => {
      const next = queries.shift();
      if (!next) throw new Error("Unexpected query");
      return next;
    }),
  };
}
function msg(patch: any = {}) {
  return {
    id: messageId,
    channel_id: channel,
    body: "Recorded request",
    deleted_at: null,
    ...patch,
  };
}
function chan(patch: any = {}) {
  return {
    id: channel,
    title: "Synthetic team",
    student_id: student,
    organization_id: null,
    archived_at: null,
    ...patch,
  };
}
function member(patch: any = {}) {
  return { channel_id: channel, user_id: viewer, ...patch };
}
const input = {
  channel_id: channel,
  message_id: messageId,
  kind: "action",
  expected_viewer_id: viewer,
  expected_student_id: student,
  expected_message_body: "Recorded request",
};
function reads() {
  return [
    q({ data: msg(), error: null }),
    q({ data: chan(), error: null }),
    q({ data: member(), error: null }),
  ];
}
function primary() {
  return q((query: any) => ({ data: { id: action, ...query.values }, error: null }));
}
function linked() {
  return q((query: any) => ({ data: { id: action, ...query.patch }, error: null }));
}
const call = (data: any, supabase: any) =>
  (promoteMessageToAction as any)({ data, context: { userId: viewer, supabase } });
beforeEach(() => {
  vi.clearAllMocks();
  admin.from.mockImplementation(() => {
    throw new Error("Unexpected notification access");
  });
});
describe("complete assignee option reads", () => {
  it("counts all active memberships and bounded profiles beyond the old 200 limit", async () => {
    const members = Array.from({ length: 605 }, (_, i) => ({
      id: `membership-${i}`,
      user_id: `${(i + 1).toString(16).padStart(8, "0")}-aaaa-4aaa-8aaa-aaaaaaaaaaaa`,
      member_role: "member",
    }));
    const queries: any[] = [];
    const supabase = {
      from: vi.fn((table: string) => {
        const query = q((v: any) => {
          const rows =
            table === "channel_members"
              ? members
              : v.filters.id.map((id: string) => ({
                  id,
                  full_name: "Synthetic Member",
                  preferred_name: null,
                }));
          return {
            data: rows.slice(v.window[0], v.window[1] + 1),
            count: rows.length,
            error: null,
          };
        });
        queries.push({ table, query });
        return query;
      }),
    };
    const result = await (listChannelAssigneeOptions as any)({
      data: { channel_id: channel, expected_viewer_id: viewer },
      context: { userId: viewer, supabase },
    });
    expect(result.options).toHaveLength(605);
    const memberQueries = queries.filter((v) => v.table === "channel_members");
    expect(memberQueries).toHaveLength(2);
    for (const { query } of memberQueries) {
      expect(query.is).toHaveBeenCalledWith("left_at", null);
      expect(query.eq).toHaveBeenCalledWith("channel_id", channel);
      expect(query.select).toHaveBeenCalledWith(expect.any(String), { count: "exact" });
    }
    for (const { query } of queries.filter((v) => v.table === "profiles"))
      expect(query.filters.id.length).toBeLessThanOrEqual(100);
  });
  it.each([
    { data: [], count: null, error: null },
    { data: [], count: 1, error: null },
    { data: null, count: 0, error: null },
  ])(
    "rejects incomplete memberships rather than invent unassigned-only options %#",
    async (row) => {
      await expect(
        (listChannelAssigneeOptions as any)({
          data: { channel_id: channel },
          context: { userId: viewer, supabase: db(q(row)) },
        }),
      ).rejects.toThrow("couldn't load all");
    },
  );
  it("rejects failed profile reads after complete membership", async () => {
    await expect(
      (listChannelAssigneeOptions as any)({
        data: { channel_id: channel },
        context: {
          userId: viewer,
          supabase: db(
            q({
              data: [{ id: messageId, user_id: other, member_role: "member" }],
              count: 1,
              error: null,
            }),
            q({ data: null, count: null, error: { message: "denied" } }),
          ),
        },
      }),
    ).rejects.toThrow("couldn't load all");
  });
  it("retains a verified empty member list and legacy no-hint input", async () => {
    expect(
      await (listChannelAssigneeOptions as any)({
        data: { channel_id: channel },
        context: { userId: viewer, supabase: db(q({ data: [], count: 0, error: null })) },
      }),
    ).toEqual({ options: [] });
  });
});

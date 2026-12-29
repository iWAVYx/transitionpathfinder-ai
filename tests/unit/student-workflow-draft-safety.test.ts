import { expect, it, vi } from "vitest";
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate = (v: any) => v;
    const chain: any = {
      middleware: () => chain,
      validator: (fn: any) => {
        validate = fn;
        return chain;
      },
      handler: (fn: any) => (args: any) => fn({ ...args, data: validate(args.data) }),
    };
    return chain;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
import {
  getStudentWorkflowDraft as get,
  listStudentWorkflowDrafts as list,
  saveStudentWorkflowDraft as save,
  clearStudentWorkflowDraft as clear,
} from "@/lib/student-workflow/drafts.functions";
import { safeStudentDraftReturnTo, labelForStudentTask } from "@/lib/student-workflow/task-keys";
const actor = "10000000-0000-4000-8000-000000000001",
  id = "10000000-0000-4000-8000-000000000002",
  other = "10000000-0000-4000-8000-000000000003";
const task = "student.voice",
  stamp = "2026-11-21T10:00:00.123456Z";
const record = () => ({
  id,
  user_id: actor,
  task_key: task,
  payload: { answer: "Fictional" },
  return_to: "/student-voice",
  updated_at: stamp,
});
const expected = { id, updatedAt: stamp, payload: record().payload, returnTo: "/student-voice" };
function db(result: any) {
  const calls: any[] = [];
  const q: any = {};
  for (const name of ["select", "eq", "is", "order", "limit", "insert", "update", "delete"])
    q[name] = (...args: any[]) => {
      calls.push([name, ...args]);
      return q;
    };
  q.single = q.maybeSingle = () => Promise.resolve(result);
  q.then = (yes: any, no: any) => Promise.resolve(result).then(yes, no);
  return { calls, supabase: { from: vi.fn(() => q) } };
}
const call = async (fn: any, database: ReturnType<typeof db>, data: any = {}) =>
  fn({
    data: {
      expectedActorId: actor,
      taskKey: task,
      ...Object.fromEntries(
        Object.entries(data).filter(([key]) => fn !== clear || key !== "payload"),
      ),
    },
    context: { userId: actor, supabase: database.supabase },
  });
it("confirmed absent read is distinct from failed or malformed read", async () => {
  expect((await call(get, db({ data: null, error: null }))).draft).toBeNull();
  for (const result of [
    { data: null, error: { message: "private" } },
    { data: undefined, error: null },
    { data: {}, error: null },
  ])
    await expect(call(get, db(result))).rejects.toThrow();
});
it.each([get, list, save, clear])(
  "rejects departed account before touching database",
  async (fn) => {
    const database = db({ data: record(), error: null });
    await expect(
      call(fn, database, { expectedActorId: other, payload: {}, expected }),
    ).rejects.toThrow();
    expect(database.supabase.from).not.toHaveBeenCalled();
  },
);
it("validates owner and task, never returns foreign work", async () => {
  for (const change of [
    { user_id: other },
    { task_key: "student.goal.draft" },
    { updated_at: "invalid" },
  ])
    await expect(
      call(get, db({ data: { ...record(), ...change }, error: null })),
    ).rejects.toThrow();
  const result = await call(get, db({ data: record(), error: null }));
  expect(result.actorId).toBe(actor);
  expect(result.draft).not.toHaveProperty("user_id");
});
it("list errors, duplicate rows and missing arrays cannot mean no drafts", async () => {
  for (const result of [
    { data: null, error: null },
    { data: [], error: {} },
    { data: [record(), record()], error: null },
    { data: [{ ...record(), user_id: other }], error: null },
  ])
    await expect(call(list, db(result))).rejects.toThrow();
  expect((await call(list, db({ data: [], error: null }))).drafts).toEqual([]);
});
it("list is explicitly a limited latest list with a stable tie breaker", async () => {
  const database = db({ data: [record()], error: null });
  await call(list, database, { limit: 1 });
  expect(database.calls).toContainEqual(["limit", 1]);
  expect(database.calls).toContainEqual(["order", "id", { ascending: false }]);
});
it("create uses insert only; duplicate/conflict never overwrites", async () => {
  const database = db({ data: record(), error: null });
  const result = await call(save, database, { payload: record().payload, expected: null });
  expect(result.draft.id).toBe(id);
  expect(database.calls.some((c) => c[0] === "insert")).toBe(true);
  expect(database.calls.some((c) => c[0] === "update")).toBe(false);
  await expect(
    call(save, db({ data: null, error: { code: "23505" } }), { payload: {}, expected: null }),
  ).rejects.toThrow("not confirmed saved");
});
it.each([save, clear])("existing writes require exact owner, task, id and revision", async (fn) => {
  const database = db({ data: record(), error: null });
  await call(fn, database, { payload: record().payload, expected });
  for (const [key, value] of [
    ["user_id", actor],
    ["task_key", task],
    ["id", id],
    ["updated_at", stamp],
    ["payload", JSON.stringify(expected.payload)],
    ["return_to", expected.returnTo],
  ])
    expect(database.calls).toContainEqual(["eq", key, value]);
});
it.each([save, clear])(
  "zero-row, failed and wrong-identity writes never report success",
  async (fn) => {
    for (const result of [
      { data: null, error: null },
      { data: null, error: {} },
      { data: { ...record(), id: other }, error: null },
      { data: { ...record(), user_id: other }, error: null },
    ])
      await expect(call(fn, db(result), { payload: record().payload, expected })).rejects.toThrow();
  },
);
it("changed saved payload or route cannot pass a receipt", async () => {
  for (const change of [{ payload: {} }, { return_to: "https://outside.test" }])
    await expect(
      call(save, db({ data: { ...record(), ...change }, error: null }), {
        payload: record().payload,
        expected,
      }),
    ).rejects.toThrow();
});
it("JSON object ordering is immaterial to the saved receipt", async () => {
  await expect(
    call(save, db({ data: { ...record(), payload: { b: 2, a: 1 } }, error: null }), {
      payload: { a: 1, b: 2 },
      expected,
    }),
  ).resolves.toHaveProperty("ok", true);
});
it("clear rejects the wrong deleted revision", async () => {
  await expect(
    call(clear, db({ data: { ...record(), updated_at: "2026-11-21T11:00:00Z" }, error: null }), {
      expected,
    }),
  ).rejects.toThrow();
});
it.each([save, clear])(
  "legacy blind mutations fail validation without issuing writes",
  async (fn) => {
    const database = db({ data: record(), error: null });
    await expect(call(fn, database, { payload: {} })).rejects.toThrow();
    expect(database.supabase.from).not.toHaveBeenCalled();
  },
);
it.each([
  "https://outside.test",
  "//outside.test",
  "/\\outside.test",
  "javascript:alert(1)",
  "/%2foutside.test",
  "/owner",
  "/student-voice?redirect=https://outside.test",
  "/student-voice#unsafe",
  "/a/../student-voice",
  " /student-voice",
])("safe task navigation refuses or strips %s", async (destination) => {
  expect(safeStudentDraftReturnTo(task, destination)).toBe("/student-voice");
  const database = db({ data: record(), error: null });
  await expect(
    call(save, database, { payload: {}, expected: null, returnTo: destination }),
  ).rejects.toThrow();
  expect(database.supabase.from).not.toHaveBeenCalled();
});
it("legacy unsafe stored destinations are normalized without modifying data", async () => {
  const database = db({ data: { ...record(), return_to: "https://outside.test" }, error: null });
  expect((await call(get, database)).draft.return_to).toBe("/student-voice");
  expect(database.calls.some((c) => ["insert", "update", "delete"].includes(c[0]))).toBe(false);
});
it("unknown task keys never become coded labels or external destinations", () => {
  expect(labelForStudentTask("some_coded_key")).toBe("saved work");
  expect(safeStudentDraftReturnTo("some_coded_key", "/owner")).toBe("/dashboard");
});

it("nullable stored destinations use IS NULL and return an exact reusable snapshot", async () => {
  const saved = { ...record(), return_to: null };
  const read = await call(get, db({ data: saved, error: null }));
  expect(read.draft.revision).toEqual({ ...expected, returnTo: null });
  const database = db({ data: saved, error: null });
  await call(clear, database, { expected: read.draft.revision });
  expect(database.calls).toContainEqual(["is", "return_to", null]);
});
it("a changed deleted payload is never acknowledged as the loaded draft", async () => {
  await expect(
    call(clear, db({ data: { ...record(), payload: { answer: "new" } }, error: null }), {
      expected,
    }),
  ).rejects.toThrow();
});
it("real PostgREST client carries the loaded JSON snapshot and route predicates", async () => {
  const { createClient } = await import("@supabase/supabase-js");
  let url!: URL;
  const fetch = vi.fn(async (input: any) => {
    url = new URL(String(input));
    return new Response(JSON.stringify(record()), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  });
  const client = createClient("https://fictional.invalid", "fictional-key", {
    global: { fetch },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  await save({
    data: { expectedActorId: actor, taskKey: task, expected, payload: record().payload },
    context: { userId: actor, supabase: client },
  } as any);
  expect(url.searchParams.get("payload")).toBe("eq." + JSON.stringify(expected.payload));
  expect(url.searchParams.get("return_to")).toBe("eq./student-voice");
  expect(url.searchParams.get("updated_at")).toBe("eq." + stamp);
  expect(url.searchParams.get("user_id")).toBe("eq." + actor);
  expect(fetch).toHaveBeenCalledOnce();
});

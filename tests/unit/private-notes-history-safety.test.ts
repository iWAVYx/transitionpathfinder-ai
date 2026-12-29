import { expect, it, vi } from "vitest";
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validator = (v: any) => v;
    const q: any = {
      middleware: () => q,
      validator: (fn: any) => {
        validator = fn;
        return q;
      },
      handler: (fn: any) => async (args: any) => fn({ ...args, data: validator(args.data) }),
    };
    return q;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
import {
  listCounselorNotes as notes,
  createCounselorNote as save,
} from "@/lib/counselor-notes.functions";
import {
  listHistoryStudents as roster,
  listStudentAuditTrail as trail,
  listStudentAuditPage as page,
  exportStudentAuditRecords as output,
} from "@/lib/audit.functions";
const actor = "10000000-0000-4000-8000-000000000001",
  student = "10000000-0000-4000-8000-000000000002",
  id = "10000000-0000-4000-8000-000000000003",
  other = "10000000-0000-4000-8000-000000000004";
const note = () => ({
  id,
  student_id: student,
  contributor_id: actor,
  source_id: id,
  permission_scope: "counselor_scope",
  source_kind: "counselor_note",
  payload: { note: "Fictional note", focus: null },
  created_at: "2026-11-29T10:00:00Z",
  updated_at: "2026-11-29T10:00:00Z",
  occurred_at: null,
});
const event = () => ({
  id,
  student_id: student,
  action: "document.view",
  entity_type: "document",
  entity_id: null,
  actor_id: actor,
  actor_email: null,
  metadata: { private_note: "Never return" },
  created_at: "2026-11-29T10:00:00Z",
});
function database() {
  const calls: any[] = [];
  const state = {
    deny: false,
    denyAfterRead: false,
    fail: false,
    missingCount: false,
    wrongReceipt: false,
  };
  const tables: Record<string, any[]> = {
    evidence_items: [note()],
    audit_log: [event()],
    students: [{ id: student, first_name: "Fictional", last_name: null }],
  };
  const client = {
    rpc: vi.fn(async (name: string) => ({
      data: state.deny ? false : name === "is_partner_only" ? false : true,
      error: null,
    })),
    from: vi.fn((table: string) => {
      const filters: any[] = [],
        config: any = {};
      const q: any = {
        select: (fields: string) => {
          config.fields = fields;
          return q;
        },
        eq: (k: string, v: any) => {
          filters.push([k, v]);
          return q;
        },
        in: (k: string, v: any) => {
          filters.push([k, v]);
          return q;
        },
        order: () => q,
        range: (a: number, b: number) => {
          config.range = [a, b];
          return q;
        },
        limit: (n: number) => {
          config.limit = n;
          return q;
        },
        or: () => q,
        insert: (row: any) => {
          calls.push(row);
          config.insert = true;
          return q;
        },
      };
      function result() {
        let rows = tables[table].filter((row) =>
          filters.every(([k, v]) => (Array.isArray(v) ? v.includes(row[k]) : row[k] === v)),
        );
        const count = state.missingCount ? null : rows.length;
        if (config.range) rows = rows.slice(config.range[0], config.range[1] + 1);
        if (config.limit) rows = rows.slice(0, config.limit);
        if (state.denyAfterRead) state.deny = true;
        return {
          data: state.fail
            ? null
            : config.single
              ? state.wrongReceipt
                ? { ...note(), id: other }
                : (rows[0] ?? null)
              : rows,
          error: state.fail ? { message: "Private database diagnostic" } : null,
          count,
        };
      }
      q.single = q.maybeSingle = async () => {
        config.single = true;
        return result();
      };
      q.then = (yes: any, no: any) => Promise.resolve(result()).then(yes, no);
      return q;
    }),
  };
  return { client, tables, state, calls };
}
const call = (fn: any, db: ReturnType<typeof database>, data: any = {}) =>
  fn({
    data: {
      expected_viewer_id: actor,
      student_id: student,
      ...(fn === save ? { request_id: id, note: "Fictional note" } : {}),
      ...(fn === output ? { entry_ids: [id] } : {}),
      ...data,
    },
    context: { supabase: db.client, userId: actor },
  });
it.each([notes, save, roster, trail, page, output])(
  "all six endpoints reject an account mismatch before database work",
  async (fn) => {
    const db = database();
    await expect(call(fn, db, { expected_viewer_id: other })).rejects.toThrow();
    expect(db.client.from).not.toHaveBeenCalled();
    expect(db.client.rpc).not.toHaveBeenCalled();
  },
);
it.each([notes, trail, page, output])(
  "private student reads reject unavailable access even with otherwise returned rows",
  async (fn) => {
    const db = database();
    db.state.deny = true;
    await expect(call(fn, db)).rejects.toThrow();
    expect(db.client.from).not.toHaveBeenCalled();
  },
);
it.each([notes, trail, page, output])(
  "private results are withheld after access loss during the read",
  async (fn) => {
    const db = database();
    db.state.denyAfterRead = true;
    await expect(call(fn, db)).rejects.toThrow();
  },
);
it.each([notes, roster, trail, page, output])(
  "database failure never becomes empty records or raw diagnostics",
  async (fn) => {
    const db = database();
    db.state.fail = true;
    await expect(call(fn, db)).rejects.toThrow();
    try {
      await call(fn, db);
    } catch (e) {
      expect(String(e)).not.toContain("Private database diagnostic");
    }
  },
);
it("notes read all counted pages, including more than the old 200-row limit", async () => {
  const db = database();
  db.tables.evidence_items = Array.from({ length: 1203 }, (_, i) => ({
    ...note(),
    id: `20000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
  }));
  expect((await call(notes, db)).notes).toHaveLength(1203);
});
it("notes reject duplicate/malformed rows and missing page counts", async () => {
  for (const kind of ["duplicate", "malformed", "count"]) {
    const db = database();
    if (kind === "duplicate") db.tables.evidence_items.push(note());
    if (kind === "malformed") db.tables.evidence_items[0].payload = {};
    if (kind === "count") db.state.missingCount = true;
    await expect(call(notes, db)).rejects.toThrow();
  }
});
it("notes save uses the request ID and validates exact saved author/content/identity", async () => {
  const db = database();
  const result = await call(save, db);
  expect(result.note.id).toBe(id);
  expect(db.calls[0]).toMatchObject({
    id,
    source_id: id,
    contributor_id: actor,
    student_id: student,
    permission_scope: "counselor_scope",
  });
  for (const change of [
    { id: other },
    { contributor_id: other },
    { source_id: other },
    { payload: { note: "Changed", focus: null } },
  ]) {
    const bad = database();
    bad.tables.evidence_items = [{ ...note(), ...change }];
    await expect(call(save, bad)).rejects.toThrow("not confirmed saved");
  }
});
it("missing save receipt never claims success", async () => {
  const db = database();
  db.tables.evidence_items = [];
  await expect(call(save, db)).rejects.toThrow("not confirmed saved");
});
it("history strips metadata and parent IDs from every displayed row", async () => {
  for (const fn of [trail, page]) {
    const result = await call(fn, database());
    expect(result.entries[0].metadata).toBeNull();
    expect(result.entries[0]).not.toHaveProperty("student_id");
    expect(JSON.stringify(result)).not.toContain("Never return");
  }
});
it("export includes only the loaded safe projection", async () => {
  const result = await call(output, database());
  expect(Object.keys(result.entries[0]).sort()).toEqual([
    "action",
    "created_at",
    "entity_type",
    "recorded_by",
  ]);
  expect(JSON.stringify(result)).not.toContain("Never return");
});
it("history rejects duplicate records", async () => {
  for (const fn of [trail, page, output]) {
    const db = database();
    db.tables.audit_log.push(event());
    await expect(call(fn, db)).rejects.toThrow();
  }
});
it("roster rechecks every visible student and refuses a failed access proof", async () => {
  const db = database();
  db.state.denyAfterRead = true;
  await expect(call(roster, db)).rejects.toThrow();
});

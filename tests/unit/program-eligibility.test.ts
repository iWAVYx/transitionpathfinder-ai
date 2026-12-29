import { it, expect, vi } from "vitest";
import {
  readProgramEligibility,
  PROGRAM_ELIGIBILITY_UNAVAILABLE,
  isMiddleSchoolBand,
} from "@/lib/program-eligibility.server";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  actor = id(1);
const student = (n = 2, band: string | null = "9-10") => ({
  id: id(n),
  owner_id: actor,
  student_user_id: null,
  first_name: "Sample",
  last_name: null,
  grade_band: band,
  school: null,
  photo_url: null,
  date_of_birth: null,
  notes: null,
  created_at: "2026-12-03T00:00:00Z",
  updated_at: "2026-12-03T00:00:00Z",
});
function db(options: any = {}) {
  const tables: any = {
    students: [student()],
    bridgeforward_profiles: [],
    user_roles: [],
    ...options.tables,
  };
  let roleReads = 0,
    access = 0;
  const client: any = {
    rpc: vi.fn(async (name: string) => ({
      error: options.rpcError ?? null,
      data:
        name === "is_partner_only"
          ? !!options.partnerOnly
          : name === "can_access_student"
            ? !(options.revoke && ++access > 1)
            : true,
    })),
    from: vi.fn((table: string) => {
      const q: any = {
        select: () => q,
        eq: () => q,
        in: () => q,
        order: () => q,
        range: async (from: number, to: number) => {
          let rows = tables[table];
          if (table === "user_roles" && ++roleReads > 1 && options.roleChange)
            rows = [{ id: id(90), user_id: actor, role: "partner" }];
          return {
            data: options.fail === table ? null : rows.slice(from, Math.min(to + 1, from + 73)),
            count: options.noCount === table ? null : rows.length,
            error: options.fail === table ? Error("private details") : null,
          };
        },
      };
      return q;
    }),
  };
  return client;
}
it.each(["6-8", "6–8", "middle school", "grade_7", "8th", "6"])(
  "recognizes existing middle-school label %s",
  (band) => expect(isMiddleSchoolBand(band)).toBe(true),
);
it.each([null, "9-10", "11-12", "post-secondary"])("does not qualify %s", (band) =>
  expect(isMiddleSchoolBand(band)).toBe(false),
);
it("a successful empty scope is ineligible", async () =>
  expect(await readProgramEligibility(db({ tables: { students: [] } }), actor)).toEqual({
    hasMiddleSchoolStudent: false,
    isPartner: false,
  }));
it("checks the entire paged list, including the final eligible student", async () => {
  const c = db({
    tables: {
      students: Array.from({ length: 503 }, (_, n) => student(n + 2, n === 502 ? "6-8" : "9-10")),
    },
  });
  expect((await readProgramEligibility(c, actor)).hasMiddleSchoolStudent).toBe(true);
});
it("an existing visible middle-school profile qualifies", async () =>
  expect(
    (
      await readProgramEligibility(
        db({ tables: { bridgeforward_profiles: [{ id: id(8), student_id: id(2), grade: null }] } }),
        actor,
      )
    ).hasMiddleSchoolStudent,
  ).toBe(true));
it.each(["students", "bridgeforward_profiles", "user_roles"])(
  "does not turn %s failures into ineligibility",
  async (table) => {
    await expect(readProgramEligibility(db({ fail: table }), actor)).rejects.toThrow(
      PROGRAM_ELIGIBILITY_UNAVAILABLE,
    );
  },
);
it.each(["students", "bridgeforward_profiles", "user_roles"])(
  "rejects missing counts from %s",
  async (table) => {
    await expect(readProgramEligibility(db({ noCount: table }), actor)).rejects.toThrow(
      PROGRAM_ELIGIBILITY_UNAVAILABLE,
    );
  },
);
it("rejects another account before querying", async () => {
  const c = db();
  await expect(readProgramEligibility(c, actor, { expected_viewer_id: id(9) })).rejects.toThrow();
  expect(c.from).not.toHaveBeenCalled();
});
it("rejects profiles belonging to a different visible scope", async () => {
  await expect(
    readProgramEligibility(
      db({ tables: { bridgeforward_profiles: [{ id: id(8), student_id: id(99), grade: 7 }] } }),
      actor,
    ),
  ).rejects.toThrow(PROGRAM_ELIGIBILITY_UNAVAILABLE);
});
it("rejects duplicate profiles", async () => {
  const row = { id: id(8), student_id: id(2), grade: 7 };
  await expect(
    readProgramEligibility(db({ tables: { bridgeforward_profiles: [row, row] } }), actor),
  ).rejects.toThrow(PROGRAM_ELIGIBILITY_UNAVAILABLE);
});
it("rejects role changes while loading", async () => {
  await expect(readProgramEligibility(db({ roleChange: true }), actor)).rejects.toThrow(
    PROGRAM_ELIGIBILITY_UNAVAILABLE,
  );
});
it("rejects access lost after profile loading", async () => {
  await expect(readProgramEligibility(db({ revoke: true }), actor)).rejects.toThrow(
    PROGRAM_ELIGIBILITY_UNAVAILABLE,
  );
});
it("does not read private student tables for a partner-only account", async () => {
  const c = db({
    partnerOnly: true,
    tables: { user_roles: [{ id: id(90), user_id: actor, role: "partner" }] },
  });
  expect(await readProgramEligibility(c, actor)).toEqual({
    isPartner: true,
    hasMiddleSchoolStudent: false,
  });
  expect(c.from.mock.calls.map((c: any) => c[0])).toEqual(["user_roles", "user_roles"]);
});
it("retains both flags for a mixed-role account with explicit student access", async () =>
  expect(
    await readProgramEligibility(
      db({
        tables: {
          students: [student(2, "6-8")],
          user_roles: [{ id: id(90), user_id: actor, role: "partner" }],
        },
      }),
      actor,
    ),
  ).toEqual({ isPartner: true, hasMiddleSchoolStudent: true }));

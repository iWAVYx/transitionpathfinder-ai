import { expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../../src/integrations/supabase/types";
import {
  setupLinkedStudent,
  cleanupLinkedStudent,
  setupReadiness,
  cleanupReadiness,
  readinessAbsenceSql,
  validateReadinessScope,
  type ReadinessScope,
} from "../e2e/helpers/readiness-live-cleanup";
import { readinessLiveTarget, READINESS_LIVE_BUDGET } from "../e2e/helpers/readiness-live-policy";
const id = (n: number) => String(n).repeat(8) + "-1111-4111-8111-111111111111";
const f: ReadinessScope = {
  ownerId: id(1),
  studentId: id(2),
  scoreId: id(3),
  marker: "QA Readiness 12345-1 educator",
  role: "educator",
};
const env = {
  RUN_READINESS_LIVE_QA: "true",
  READINESS_FIXTURE_CONFIRMATION: "disposable-readiness-with-lifecycle-receipts",
  READINESS_QA_RUN_ID: "12345-1",
  PLAYWRIGHT_BASE_URL: "https://gentle-forward-reach.lovable.app",
  STAGING_SUPABASE_URL: "https://qgrertkqbwanerqqemph.supabase.co",
  STAGING_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_synthetic",
  E2E_EXPECTED_BUILD_SHA: "a".repeat(40),
  EXPECTED_RUNTIME_SOURCE_FINGERPRINT: "b".repeat(64),
  EXPECTED_RUNTIME_SOURCE_FILE_COUNT: "1189",
};
it("allows only the explicitly confirmed isolated readiness target and fixed budget", () => {
  expect(readinessLiveTarget(env).origin).toBe("https://gentle-forward-reach.lovable.app");
  expect(READINESS_LIVE_BUDGET).toMatchObject({
    students: 2,
    setupRelationships: 2,
    retainedRemovalReceipts: 2,
    readinessRows: 1,
    generationActions: 2,
    modelInvocationsMax: 2,
    sdkAttemptsMax: 6,
    testRetries: 0,
  });
});
it.each([
  { RUN_READINESS_LIVE_QA: "false" },
  { READINESS_FIXTURE_CONFIRMATION: "other" },
  { READINESS_FIXTURE_CONFIRMATION: "disposable-readiness-live" },
  { READINESS_QA_RUN_ID: "old" },
  { PLAYWRIGHT_BASE_URL: "https://transitionforwardct.com" },
  { STAGING_SUPABASE_URL: "https://lrqcntqyekucamifpffs.supabase.co" },
  { STAGING_SUPABASE_SERVICE_ROLE_KEY: "synthetic-disallowed" },
  { STAGING_SUPABASE_PUBLISHABLE_KEY: "sk_test_disallowed" },
  { E2E_EXPECTED_BUILD_SHA: "dev" },
  { EXPECTED_RUNTIME_SOURCE_FINGERPRINT: "unknown" },
  { EXPECTED_RUNTIME_SOURCE_FILE_COUNT: "0" },
])("fails closed on unsafe test configuration %#", (change) =>
  expect(() => readinessLiveTarget({ ...env, ...change })).toThrow(),
);
it.each([
  { studentId: "unsafe'" },
  { ownerId: f.studentId },
  { scoreId: f.studentId },
  { marker: "QA Readiness old educator" },
  { role: "parent", marker: "QA Readiness 12345-1 parent" },
])("rejects unsafe cleanup scope before producing SQL %#", (change) =>
  expect(() => readinessAbsenceSql({ ...f, ...change } as ReadinessScope)).toThrow(),
);
it("generates owner-guarded independent read-only SQL for exact identifiers", () => {
  const sql = readinessAbsenceSql(f);
  expect(sql).toContain("BEGIN READ ONLY");
  expect(sql).toContain("current_user<>'postgres'");
  expect(sql).toContain("relforcerowsecurity");
  expect(sql).toContain(f.studentId);
  expect(sql).toContain(f.scoreId);
  expect(sql).not.toMatch(/DELETE|ILIKE/);
  expect(sql).toContain("pathway_reports_count");
});
const parent: ReadinessScope = {
  ...f,
  role: "parent",
  marker: "QA Readiness 12345-1 parent",
  scoreId: "",
};
const revision = "2026-12-17T12:00:00.123456Z";
function setup(f: ReadinessScope, fault = "") {
  const calls: string[] = [];
  const email = "e2e." + f.role + "@staging.transitionforwardct.test",
    guardian = f.role === "parent";
  const student = {
    id: f.studentId,
    owner_id: f.ownerId,
    student_user_id: null,
    first_name: f.marker,
    last_name: "Synthetic",
    notes: f.marker,
    grade_band: "11-12",
    created_at: revision,
    updated_at: revision,
    organization_id: null,
    photo_url: null,
    date_of_birth: null,
    school: null,
  };
  const relationship = {
    id: id(4),
    student_id: f.studentId,
    ...(guardian
      ? {
          guardian_user_id: f.ownerId,
          guardian_email: email,
          relationship: "parent",
          verified: true,
          is_primary: true,
        }
      : {
          member_user_id: f.ownerId,
          member_email: email,
          organization_id: null,
          status: "active",
          role_on_team: "educator",
        }),
  };
  const score = {
    id: f.scoreId,
    student_id: f.studentId,
    category: "employment",
    score: fault === "wrongScore" ? 50 : 75,
    evidence: f.marker,
    updated_by_user_id: f.ownerId,
    is_demo: true,
  };
  const client = createClient<Database>("https://fixture.example", "sb_publishable_synthetic", {
    auth: { persistSession: false },
    global: {
      fetch: async (input, init) => {
        const table = new URL(String(input)).pathname.split("/").at(-1)!;
        const method = init?.method ?? "GET";
        calls.push(method + " " + table);
        const removed = calls.includes("POST delete_student_profile");
        if (method === "HEAD")
          return new Response(null, {
            headers: {
              "content-range":
                "*/" +
                Number(
                  (fault === "seat" && table === "license_allocations") ||
                    (fault === "extraChild" && table === "documents") ||
                    (fault === "residual" && removed),
                ),
            },
          });
        if (table === "profiles")
          return Response.json({
            id: f.ownerId,
            email,
            primary_role: fault === "role" ? "student" : f.role,
          });
        if (table === "create_student_with_setup") {
          expect(JSON.parse(String(init?.body))).toEqual({
            _expected_viewer_id: f.ownerId,
            _request_id: f.studentId,
            _fields: {
              first_name: f.marker,
              last_name: "Synthetic",
              notes: f.marker,
              grade_band: "11-12",
            },
          });
          return Response.json({
            schema: "student-setup-v1",
            actor_id: f.ownerId,
            request_id: f.studentId,
            account_role: f.role,
            account_email: email,
            organization_id: null,
            self_profile: false,
            row: student,
            relationship_kind: guardian ? "guardian" : "team",
            relationship: fault === "missingLink" ? null : relationship,
            license_attached: fault === "attached" ? true : guardian ? false : null,
          });
        }
        if (table === "delete_student_profile") {
          expect(JSON.parse(String(init?.body))).toEqual({
            _expected_viewer_id: f.ownerId,
            _student_id: f.studentId,
            _expected_updated_at: revision,
          });
          return Response.json({
            id: fault === "badReceipt" ? id(8) : f.studentId,
            owner_id: f.ownerId,
            updated_at: revision,
          });
        }
        if (table === "students")
          return Response.json(
            {
              ...student,
              owner_id: fault === "wrongOwner" ? id(8) : f.ownerId,
              updated_at: fault === "stale" ? revision.replace("6Z", "7Z") : revision,
            },
            { status: fault === "readError" ? 403 : 200 },
          );
        if (table === "readiness_scores")
          return Response.json(!f.scoreId ? [] : fault === "duplicate" ? [score, score] : [score]);
        const link = {
          id: fault === "changedLink" ? id(7) : id(4),
          actor: f.ownerId,
          role: f.role,
        };
        return Response.json(fault === "extraLink" ? [link, link] : [link]);
      },
    },
  });
  return { client, calls };
}
it.each([parent, f])("uses the exact $role receipts without direct deletes", async (fixture) => {
  const { client, calls } = setup(fixture);
  const creation = await setupReadiness(client, fixture);
  const result = await cleanupReadiness(client, fixture, creation);
  expect(result.callerVisibleCountsZero).toBe(true);
  expect(result.independentPrivilegedAbsenceRequired).toBe(true);
  expect(calls.filter((c) => /^(POST|DELETE)/.test(c))).toEqual([
    "POST create_student_with_setup",
    "POST delete_student_profile",
  ]);
  expect(readinessAbsenceSql(fixture)).toContain("expected_removed_receipt");
});
it.each(["role", "seat", "attached", "missingLink"])("rejects unsafe setup %s", async (fault) => {
  const { client, calls } = setup(parent, fault);
  await expect(setupReadiness(client, parent)).rejects.toThrow();
  expect(calls.filter((c) => c.startsWith("POST"))).toHaveLength(
    ["role", "seat"].includes(fault) ? 0 : 1,
  );
});
it.each([
  "wrongOwner",
  "wrongScore",
  "duplicate",
  "readError",
  "extraChild",
  "changedLink",
  "extraLink",
  "stale",
  "badReceipt",
  "residual",
])("rejects mismatched cleanup %s", async (fault) => {
  const { client, calls } = setup(f, fault);
  const creation = await setupReadiness(client, f);
  await expect(cleanupReadiness(client, f, creation)).rejects.toThrow();
  expect(calls.filter((c) => c === "POST delete_student_profile")).toHaveLength(
    ["badReceipt", "residual"].includes(fault) ? 1 : 0,
  );
  expect(calls.some((c) => c.startsWith("DELETE"))).toBe(false);
});

it("keeps the live fixture score compatible with the canonical integer column", async () => {
  const { readFileSync } = await import("node:fs");
  const migration = readFileSync(
    "supabase/migrations/20260528231645_00134e64-b642-4fba-b713-8f13ac348250.sql",
    "utf8",
  );
  expect(migration).toMatch(
    /CREATE TABLE IF NOT EXISTS public\.readiness_scores[\s\S]*?score integer CHECK/,
  );
  const spec = readFileSync(
    "tests/e2e/release-readiness/readiness-live-staging.signedin.spec.ts",
    "utf8",
  );
  const fixtureScore = Number(spec.match(/category: "employment", score: ([0-9.]+)/)?.[1]);
  expect(Number.isInteger(fixtureScore)).toBe(true);
  expect(fixtureScore).toBeGreaterThanOrEqual(0);
  expect(fixtureScore).toBeLessThanOrEqual(100);
});

const linked = { ...parent, marker: "QA Linked Access 12345-1" };
it("pins the linked student to the original Family setup and deletion receipts", async () => {
  const { client, calls } = setup(linked);
  const receipt = await setupLinkedStudent(client, linked);
  expect(receipt).toEqual({ relationshipId: id(4), revision });
  await cleanupLinkedStudent(client, linked, receipt);
  expect(calls.filter((c) => /^(POST|DELETE)/.test(c))).toEqual([
    "POST create_student_with_setup",
    "POST delete_student_profile",
  ]);
});
it.each(["changedLink", "stale", "extraChild", "wrongOwner", "extraLink"])(
  "refuses linked student cleanup with %s",
  async (fault) => {
    const { client, calls } = setup(linked, fault);
    const receipt = await setupLinkedStudent(client, linked);
    await expect(cleanupLinkedStudent(client, linked, receipt)).rejects.toThrow();
    expect(calls).not.toContain("POST delete_student_profile");
  },
);
it("does not allow linked and Readiness scopes to substitute for one another", async () => {
  const { client, calls } = setup(linked);
  expect(() => setupLinkedStudent(client, parent)).toThrow();
  await expect(setupReadiness(client, linked)).rejects.toThrow();
  expect(calls).toEqual([]);
});

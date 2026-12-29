import {
  createStudentWithReceipt,
  deleteStudentWithReceipt,
} from "../../../src/lib/student-lifecycle.server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../../src/integrations/supabase/types";
import { CREATOR_EMPTY_STUDENT_TABLES } from "./pathway-creator-cleanup";
export type ReadinessScope = {
  ownerId: string;
  studentId: string;
  scoreId: string;
  marker: string;
  role: "parent" | "educator";
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const emptyTables = [
  "license_allocations",
  "student_intakes",
  "pathway_reports",
  ...CREATOR_EMPTY_STUDENT_TABLES.filter((t) => t !== "readiness_scores"),
];
export function validateReadinessScope(f: ReadinessScope) {
  if (
    !uuid.test(f.ownerId) ||
    !uuid.test(f.studentId) ||
    f.ownerId === f.studentId ||
    !["parent", "educator"].includes(f.role) ||
    !new RegExp("^QA Readiness \\d+-\\d+ " + f.role + "$").test(f.marker) ||
    (f.role === "parent"
      ? f.scoreId !== ""
      : !uuid.test(f.scoreId) || [f.ownerId, f.studentId].includes(f.scoreId))
  )
    throw Error("Invalid exact Readiness scope");
}
export function readinessAbsenceSql(f: ReadinessScope) {
  validateReadinessScope(f);
  const tables = ["students", "student_lifecycle_receipts", "readiness_scores", ...emptyTables];
  const counts = [
    "'expected_removed_receipt',(SELECT count(*) FROM public.student_lifecycle_receipts WHERE student_id='" +
      f.studentId +
      "'::uuid AND original_owner_id='" +
      f.ownerId +
      "'::uuid AND removed_at IS NOT NULL)",
    "'student_count',(SELECT count(*) FROM public.students WHERE id='" + f.studentId + "'::uuid)",
    "'readiness_count',(SELECT count(*) FROM public.readiness_scores WHERE student_id='" +
      f.studentId +
      "'::uuid" +
      (f.scoreId ? " OR id='" + f.scoreId + "'::uuid" : "") +
      ")",
    ...emptyTables.map(
      (t) =>
        "'" +
        t +
        "_count',(SELECT count(*) FROM public." +
        t +
        " WHERE student_id='" +
        f.studentId +
        "'::uuid)",
    ),
  ];
  return `BEGIN READ ONLY;
DO $guard$ BEGIN IF current_user<>'postgres' OR EXISTS(SELECT 1 FROM pg_class WHERE oid IN (${tables.map((t) => `'public.${t}'::regclass`).join(",")}) AND (relowner<>current_user::regrole OR relforcerowsecurity)) THEN RAISE EXCEPTION 'Independent table-owner reader required'; END IF; END; $guard$;
SELECT jsonb_build_object('run_marker','${f.marker}','operator',current_user,'read_only',current_setting('transaction_read_only'),'observed_at',now(),${counts.join(",")}) AS readiness_cleanup;
COMMIT;
`;
}
type Setup = { relationshipId: string; revision: string };
export async function setupReadiness(
  client: SupabaseClient<Database>,
  f: ReadinessScope,
): Promise<Setup> {
  validateReadinessScope(f);
  return setupStudent(client, f);
}
type LinkedStudent = Pick<ReadinessScope, "ownerId" | "studentId" | "marker">;
function linkedScope(f: LinkedStudent): ReadinessScope {
  if (
    !uuid.test(f.ownerId) ||
    !uuid.test(f.studentId) ||
    f.ownerId === f.studentId ||
    !/^QA Linked Access \d+-\d+$/.test(f.marker)
  )
    throw Error("Invalid linked student scope");
  return {
    ownerId: f.ownerId,
    studentId: f.studentId,
    marker: f.marker,
    role: "parent",
    scoreId: "",
  };
}
export function setupLinkedStudent(client: SupabaseClient<Database>, f: LinkedStudent) {
  return setupStudent(client, linkedScope(f));
}
export function cleanupLinkedStudent(
  client: SupabaseClient<Database>,
  f: LinkedStudent,
  setup: Setup,
) {
  return cleanupStudent(client, linkedScope(f), setup);
}
async function setupStudent(client: SupabaseClient<Database>, f: ReadinessScope): Promise<Setup> {
  const email = "e2e." + f.role + "@staging.transitionforwardct.test";
  const profile = await client
    .from("profiles")
    .select("id,email,primary_role")
    .eq("id", f.ownerId)
    .single();
  if (
    profile.error ||
    profile.data?.id !== f.ownerId ||
    profile.data.email !== email ||
    profile.data.primary_role !== f.role
  )
    throw Error("Unexpected Readiness account");
  const seats = await client
    .from("license_allocations")
    .select("id", { head: true, count: "exact" })
    .or("beneficiary_user_id.eq." + f.ownerId + ",beneficiary_email.eq." + email)
    .eq("license_type", "pathway")
    .in("state", ["reserved", "active"])
    .is("student_id", null);
  if (seats.error || seats.count !== 0) throw Error("Cannot rule out license attachment");
  let relationshipId = "";
  const student = await createStudentWithReceipt(
    {
      from: client.from.bind(client),
      async rpc(name, args) {
        if (name !== "create_student_with_setup") throw Error();
        const result = await client.rpc(name as never, args as never);
        const data = result.data as unknown as {
          account_role: string;
          account_email: string;
          license_attached: boolean | null;
          relationship: { id: string };
        };
        if (
          result.error ||
          data?.account_role !== f.role ||
          data.account_email !== email ||
          data.license_attached !== (f.role === "parent" ? false : null)
        )
          throw Error();
        relationshipId = data.relationship.id;
        return result;
      },
    },
    f.ownerId,
    {
      expected_viewer_id: f.ownerId,
      request_id: f.studentId,
      first_name: f.marker,
      last_name: "Synthetic",
      notes: f.marker,
      grade_band: "11-12",
    },
  );
  return { relationshipId, revision: student.updated_at };
}
export async function cleanupReadiness(
  client: SupabaseClient<Database>,
  f: ReadinessScope,
  setup: Setup,
) {
  validateReadinessScope(f);
  return cleanupStudent(client, f, setup);
}
async function cleanupStudent(client: SupabaseClient<Database>, f: ReadinessScope, setup: Setup) {
  const s = await client
    .from("students")
    .select("id,owner_id,first_name,last_name,notes,updated_at,student_user_id,grade_band")
    .eq("id", f.studentId)
    .maybeSingle();
  const r = await client
    .from("readiness_scores")
    .select("id,student_id,category,score,evidence,updated_by_user_id,is_demo")
    .eq("student_id", f.studentId)
    .limit(2);
  if (
    s.error ||
    r.error ||
    !s.data ||
    !r.data ||
    s.data.owner_id !== f.ownerId ||
    s.data.first_name !== f.marker ||
    s.data.last_name !== "Synthetic" ||
    s.data.notes !== f.marker ||
    !uuid.test(setup.relationshipId) ||
    !setup.revision ||
    s.data.updated_at !== setup.revision ||
    s.data.grade_band !== "11-12" ||
    s.data.student_user_id !== null ||
    r.data.length !== (f.scoreId ? 1 : 0) ||
    r.data.some(
      (x) =>
        x.id !== f.scoreId ||
        x.student_id !== f.studentId ||
        x.category !== "employment" ||
        x.score !== 75 ||
        x.evidence !== f.marker ||
        x.updated_by_user_id !== f.ownerId ||
        !x.is_demo,
    )
  )
    throw Error("Unexpected Readiness fixture; cleanup stopped");
  const guardian = f.role === "parent";
  const relationship = guardian ? "student_guardians" : "student_team_members";
  const links = guardian
    ? await client
        .from("student_guardians")
        .select("id,actor:guardian_user_id,role:relationship")
        .eq("student_id", f.studentId)
        .limit(2)
    : await client
        .from("student_team_members")
        .select("id,actor:member_user_id,role:role_on_team")
        .eq("student_id", f.studentId)
        .limit(2);
  if (
    links.error ||
    links.data?.length !== 1 ||
    links.data[0].id !== setup.relationshipId ||
    links.data[0].actor !== f.ownerId ||
    links.data[0].role !== f.role
  )
    throw Error("Unexpected student relationship");
  for (const table of emptyTables) {
    if (table === relationship) continue;
    const q = await (client.from(table as "students") as any)
      .select("*", { head: true, count: "exact" })
      .eq("student_id", f.studentId);
    if (q.error || q.count !== 0) throw Error("Unexpected related records; cleanup stopped");
  }
  // The verified guardian/team and score FKs cascade in the same transaction.
  // Never delete a score separately or adopt a newly observed revision.
  await deleteStudentWithReceipt(
    client as unknown as Parameters<typeof deleteStudentWithReceipt>[0],
    f.ownerId,
    { expected_viewer_id: f.ownerId, id: f.studentId, expected_updated_at: setup.revision },
  );
  for (const [table, field] of [
    ["students", "id"],
    ["readiness_scores", "student_id"],
    ...emptyTables.map((t) => [t, "student_id"]),
  ]) {
    const q = await (client.from(table as "students") as any)
      .select("*", { head: true, count: "exact" })
      .eq(field, f.studentId);
    if (q.error || q.count !== 0) throw Error("Caller-visible absence unconfirmed");
  }
  return { ...f, callerVisibleCountsZero: true, independentPrivilegedAbsenceRequired: true };
}

import { z } from "zod";
import { assertExpectedViewer } from "./viewer-intent";
import { readVisibleStudentList, studentCapability } from "./caseload-records.server";
import { readReportPages, readReportBatches } from "./report-query-pages";
export const PROGRAM_ELIGIBILITY_UNAVAILABLE =
  "We couldn't check your program access. Please try again.";
const patterns = ["middle", "6-8", "6–8", "grade_6", "grade_7", "grade_8", "6th", "7th", "8th"];
export function isMiddleSchoolBand(band: string | null) {
  const value = band?.toLowerCase().trim();
  return !!value && (["6", "7", "8"].includes(value) || patterns.some((p) => value.includes(p)));
}
export async function readProgramEligibility(
  client: any,
  actor: string,
  intent?: { expected_viewer_id?: string },
) {
  assertExpectedViewer(intent ?? {}, actor);
  try {
    async function partnerRole() {
      const rows = await readReportPages<any>((from, to) =>
        client
          .from("user_roles")
          .select("id, user_id, role", { count: "exact" })
          .eq("user_id", actor)
          .eq("role", "partner")
          .order("id")
          .range(from, to),
      );
      if (
        rows.some(
          (r) =>
            !z.string().uuid().safeParse(r.id).success ||
            r.user_id !== actor ||
            r.role !== "partner",
        ) ||
        new Set(rows.map((r) => r.id)).size !== rows.length
      )
        throw Error();
      return rows
        .map((r) => r.id)
        .sort()
        .join(",");
    }
    const role = await partnerRole();
    const students = await readVisibleStudentList(client, actor, intent),
      ids = students.map((s) => s.id),
      allowed = new Set(ids);
    const profiles = await readReportBatches<any>(ids, (batch, from, to) =>
      client
        .from("bridgeforward_profiles")
        .select("id, student_id, grade", { count: "exact" })
        .in("student_id", batch)
        .order("id")
        .range(from, to),
    );
    const parsed = profiles.map((row) =>
      z
        .object({
          id: z.string().uuid(),
          student_id: z.string().uuid(),
          grade: z.number().int().min(6).max(8).nullable(),
        })
        .parse(row),
    );
    if (
      new Set(parsed.map((p) => p.id)).size !== parsed.length ||
      new Set(parsed.map((p) => p.student_id)).size !== parsed.length ||
      parsed.some((p) => !allowed.has(p.student_id))
    )
      throw Error();
    for (let i = 0; i < ids.length; i += 10)
      await Promise.all(ids.slice(i, i + 10).map((id) => studentCapability(client, actor, id)));
    if ((await partnerRole()) !== role) throw Error();
    return {
      hasMiddleSchoolStudent:
        students.some((s) => isMiddleSchoolBand(s.grade_band)) || parsed.length > 0,
      isPartner: !!role,
    };
  } catch {
    throw Error(PROGRAM_ELIGIBILITY_UNAVAILABLE);
  }
}

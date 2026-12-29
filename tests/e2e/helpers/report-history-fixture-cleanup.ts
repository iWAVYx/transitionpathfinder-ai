import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../../src/integrations/supabase/types";

/** Delete only this run's exact owner-scoped IDs; never old QA markers or broad sets. */
export async function cleanupReportHistoryFixture(client: SupabaseClient<Database>, fixture: {reportId:string; intakeId:string; ownerId:string; reportCreated:boolean; intakeCreated:boolean; reportAttempted?:boolean; intakeAttempted?:boolean; marker:string; model?:"synthetic-no-ai-history"|"synthetic-no-ai-sharing"}) {
  const errors: string[] = [];
  const {reportId,intakeId,ownerId} = fixture;
  const model=fixture.model ?? "synthetic-no-ai-history";
  if (!["synthetic-no-ai-history","synthetic-no-ai-sharing"].includes(model)) throw new Error("Invalid exact fixture model");
  if (![reportId,intakeId,ownerId].every(id=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))) throw new Error("Invalid exact fixture cleanup scope");
  for (const [table,id,created,attempted] of [["pathway_reports",reportId,fixture.reportCreated,fixture.reportAttempted],["student_intakes",intakeId,fixture.intakeCreated,fixture.intakeAttempted]] as const) {
    if (!created && !attempted) continue;
    try {
      const result = table === "pathway_reports"
        ? await client.from("pathway_reports").delete().eq("id",id).eq("user_id",ownerId).eq("model",model).eq("intake_id",intakeId).select("id")
        : await client.from("student_intakes").delete().eq("id",id).eq("user_id",ownerId).eq("student_first_name",fixture.marker).select("id");
      if (result.error || !result.data || (created ? result.data.length !== 1 : result.data.length > 1)) errors.push(`Exact disposable ${table} deletion failed`);
    } catch { errors.push(`Exact disposable ${table} deletion failed`); }
  }
  // These are caller-RLS readbacks, not privileged global absence assertions.
  for (const [table,id] of [["pathway_reports",reportId],["student_intakes",intakeId],["pathway_report_versions",reportId]] as const) {
    try {
      const result = table === "pathway_report_versions"
        ? await client.from(table).select("id",{count:"exact",head:true}).eq("report_id",id)
        : await client.from(table).select("id",{count:"exact",head:true}).eq("id",id);
      if (result.error || result.count !== 0) errors.push(`Caller-RLS cleanup readback failed: ${table}`);
    } catch { errors.push(`Caller-RLS cleanup readback failed: ${table}`); }
  }
  return errors;
}

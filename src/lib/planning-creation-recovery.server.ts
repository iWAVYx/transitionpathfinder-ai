import { z } from "zod";
import { assertExpectedViewer } from "./viewer-intent";
export async function resolvePlanningCreation(
  client: any,
  actor: string,
  kind: "goals" | "action_items",
  data: { student_id: string; expected_viewer_id?: string; pending_request_id?: string },
) {
  assertExpectedViewer(data, actor);
  if (!data.pending_request_id) return null;
  try {
    const result = await client.rpc("resolve_student_planning_creation", {
      _kind: kind,
      _student_id: data.student_id,
      _expected_viewer_id: actor,
      _record_id: data.pending_request_id,
    });
    if (result.error !== null) throw Error();
    z.object({
      schema: z.literal("planning-creation-outcome-v1"),
      resolved: z.literal(true),
      actor_id: z.literal(actor),
      student_id: z.literal(data.student_id),
      kind: z.literal(kind),
      record_id: z.literal(data.pending_request_id),
      state: z.enum(["committed", "cancelled"]),
    })
      .strict()
      .parse(result.data);
    return data.pending_request_id;
  } catch {
    throw Error(
      "The earlier addition could not be checked. Refresh saved records before adding another.",
    );
  }
}

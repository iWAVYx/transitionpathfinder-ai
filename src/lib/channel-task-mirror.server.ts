import { z } from "zod";
import { updateActionAtomically } from "./atomic-action-update.server";
const uuid = z.string().uuid();
const statuses: Record<string, string> = {
  open: "not_started",
  in_progress: "in_progress",
  resolved: "completed",
  dismissed: "not_started",
};
/** A separate channel save must never claim that an uncertain task mirror succeeded.
 * The existing task transaction owns permission, loaded revision, completion activity,
 * and report staleness. No raw-write fallback or automatic retry is allowed here.
 */
export async function synchronizeChannelTask(
  caller: any,
  actor: string,
  record: { target_id: string | null; metadata: unknown; status: string },
  student: string | null,
  status: string,
): Promise<"not_requested" | "updated" | "unconfirmed"> {
  const metadata = record.metadata;
  if (metadata !== null && (typeof metadata !== "object" || Array.isArray(metadata)))
    return "unconfirmed";
  const linked = (metadata as Record<string, unknown> | null)?.action_item_id;
  if (linked == null && record.target_id == null) return "not_requested";
  if (
    (linked != null && !uuid.safeParse(linked).success) ||
    (record.target_id != null && !uuid.safeParse(record.target_id).success) ||
    (linked != null && record.target_id != null && linked !== record.target_id) ||
    !uuid.safeParse(student).success ||
    !statuses[status] ||
    !statuses[record.status]
  )
    return "unconfirmed";
  const id = (linked ?? record.target_id) as string;
  try {
    const { data: task, error } = await caller
      .from("action_items")
      .select("id,student_id,status,updated_at")
      .eq("id", id)
      .eq("student_id", student)
      .maybeSingle();
    if (
      error ||
      !task ||
      task.id !== id ||
      task.student_id !== student ||
      !z.string().datetime({ offset: true }).safeParse(task.updated_at).success
    )
      return "unconfirmed";
    const normalize = (value: string) => (value === "complete" ? "completed" : value);
    // A task independently changed elsewhere must not be overwritten from an old channel card.
    if (
      normalize(task.status) !== statuses[record.status] &&
      normalize(task.status) !== statuses[status]
    )
      return "unconfirmed";
    await updateActionAtomically(
      caller,
      actor,
      {
        id,
        student_id: student!,
        expected_viewer_id: actor,
        expected_updated_at: task.updated_at,
      },
      { status: statuses[status] },
    );
    return "updated";
  } catch {
    return "unconfirmed";
  }
}

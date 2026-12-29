import { beginP3, pendingP3, confirmP3 } from "./membership-sharing-pending";
export type PlanningKind = "goals" | "action_items";
const key = (kind: PlanningKind, actor: string, student: string) =>
  `tf:planning-create:${kind}:${actor}:${student}`;
export function beginPlanningCreation(kind: PlanningKind, actor: string, student: string) {
  return { request_id: beginP3(key(kind, actor, student)), expected_viewer_id: actor };
}
export function planningReadIntent(kind: PlanningKind, actor: string, student: string) {
  return {
    student_id: student,
    expected_viewer_id: actor,
    pending_request_id: pendingP3(key(kind, actor, student)) ?? undefined,
  };
}
export function confirmPlanningCreation(
  kind: PlanningKind,
  actor: string,
  student: string,
  confirmed: string | null | undefined,
) {
  const k = key(kind, actor, student);
  confirmP3(k, pendingP3(k), confirmed);
  return !!pendingP3(k);
}
export function hasPendingPlanningCreation(
  kind: PlanningKind,
  actor: string | undefined,
  student: string,
) {
  if (!actor || typeof window === "undefined") return false;
  try {
    return !!pendingP3(key(kind, actor, student));
  } catch {
    return true;
  }
}

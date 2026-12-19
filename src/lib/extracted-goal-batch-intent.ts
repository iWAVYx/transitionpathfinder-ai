import { z } from "zod";
const uuid = z.string().uuid();
const key = (actor: string, student: string) => `tf:goal-batch:${encodeURIComponent(actor)}:${encodeURIComponent(student)}`;
export function readGoalBatch(actor: string, student: string): string | null {
  const value = sessionStorage.getItem(key(actor, student));
  return value === null ? null : uuid.parse(value);
}
export function beginGoalBatch(actor: string, student: string) {
  if (readGoalBatch(actor, student)) throw new Error("Check the earlier goal save first.");
  const id = uuid.parse(crypto.randomUUID());
  sessionStorage.setItem(key(actor, student), id);
  if (readGoalBatch(actor, student) !== id) throw new Error("Save recovery is unavailable.");
  return id;
}
export function confirmGoalBatch(actor: string, student: string, id: string) {
  if (readGoalBatch(actor, student) !== id) throw new Error("Save recovery changed.");
  sessionStorage.removeItem(key(actor, student));
  if (readGoalBatch(actor, student) !== null) throw new Error("Save recovery could not be cleared.");
}

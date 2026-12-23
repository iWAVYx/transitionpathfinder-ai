import { goalBatchOutcome } from "./extracted-goal-batch-outcome";
import { z } from "zod";

type Client = { rpc: (...args: any[]) => any };
type Intent = { student_id: string; request_id: string };
type Goal = { title: string; category: string; description?: string; measurable_criteria?: string };
const identity = { actor_id: z.string(), student_id: z.string().uuid(), request_id: z.string().uuid() };
const row = z.object({ id: z.string().uuid(), student_id: z.string().uuid(), created_by: z.string(), title: z.string(), category: z.string(), description: z.string().nullable(), measurable_criteria: z.string().nullable(), status: z.literal("not-started"), target_date: z.null() });
const saved = z.object({ ...identity, schema: z.literal("extracted-goal-batch-v1"), inserted: z.number().int().min(1).max(20), goals: z.array(row).min(1).max(20) });

function matches(value: z.infer<typeof saved> | z.infer<typeof goalBatchOutcome>, actor: string, input: Intent) {
  if (value.actor_id !== actor || value.student_id !== input.student_id || value.request_id !== input.request_id) throw new Error();
}
export async function saveGoalBatch(client: Client, actor: string, input: Intent & { goals: Goal[] }) {
  try {
    const reply = await client.rpc("save_extracted_goal_batch", { _actor: actor, _student: input.student_id, _request: input.request_id, _goals: input.goals });
    if (reply.error !== null) throw new Error();
    const receipt = saved.parse(reply.data); matches(receipt, actor, input);
    if (receipt.inserted !== input.goals.length || receipt.goals.length !== input.goals.length || new Set(receipt.goals.map(g => g.id)).size !== input.goals.length) throw new Error();
    receipt.goals.forEach((g, i) => {
      const expected = input.goals[i];
      if (g.student_id !== input.student_id || g.created_by !== actor || g.title !== expected.title || g.category !== expected.category || g.description !== (expected.description || null) || g.measurable_criteria !== (expected.measurable_criteria || null)) throw new Error();
    });
    return { inserted: receipt.inserted, request_id: receipt.request_id, student_id: receipt.student_id };
  } catch {
    throw new Error("We couldn't confirm the save. Check the earlier goal save before trying again.");
  }
}
export async function resolveGoalBatch(client: Client, actor: string, input: Intent) {
  try {
    const reply = await client.rpc("resolve_extracted_goal_batch", { _actor: actor, _student: input.student_id, _request: input.request_id });
    if (reply.error !== null) throw new Error();
    const outcome = goalBatchOutcome.parse(reply.data); matches(outcome, actor, input);
    return outcome;
  } catch {
    throw new Error("We couldn't check the earlier goal save. Keep it paused and try checking again when your access is available.");
  }
}

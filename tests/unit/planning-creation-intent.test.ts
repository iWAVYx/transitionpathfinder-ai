// @vitest-environment jsdom
import { it, expect, afterEach } from "vitest";
import {
  beginPlanningCreation,
  planningReadIntent,
  confirmPlanningCreation,
  hasPendingPlanningCreation,
} from "@/lib/planning-creation-intent";
afterEach(() => sessionStorage.clear());
for (const kind of ["goals", "action_items"] as const) {
  it(`${kind}: keeps only a request identity across remount/refresh`, () => {
    const first = beginPlanningCreation(kind, "actor", "student");
    expect(planningReadIntent(kind, "actor", "student").pending_request_id).toBe(first.request_id);
    expect(hasPendingPlanningCreation(kind, "actor", "student")).toBe(true);
    expect(() => beginPlanningCreation(kind, "actor", "student")).toThrow("previous change");
    expect(sessionStorage.getItem(sessionStorage.key(0)!)).toBe(first.request_id);
  });
  it(`${kind}: wrong or stale confirmations cannot clear current request`, () => {
    const first = beginPlanningCreation(kind, "actor", "student");
    expect(confirmPlanningCreation(kind, "actor", "student", "wrong")).toBe(true);
    expect(confirmPlanningCreation(kind, "actor", "student", first.request_id)).toBe(false);
    const second = beginPlanningCreation(kind, "actor", "student");
    expect(confirmPlanningCreation(kind, "actor", "student", first.request_id)).toBe(true);
    expect(planningReadIntent(kind, "actor", "student").pending_request_id).toBe(second.request_id);
  });
  it(`${kind}: account/student scopes cannot clear another request`, () => {
    const first = beginPlanningCreation(kind, "actor", "student");
    confirmPlanningCreation(kind, "other", "student", first.request_id);
    confirmPlanningCreation(kind, "actor", "other", first.request_id);
    expect(hasPendingPlanningCreation(kind, "actor", "student")).toBe(true);
  });
}

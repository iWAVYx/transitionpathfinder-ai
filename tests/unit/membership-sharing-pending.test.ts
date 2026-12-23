// @vitest-environment jsdom
import { it, expect, beforeEach, vi } from "vitest";
import { beginP3, pendingP3, confirmP3 } from "@/lib/membership-sharing-pending";
beforeEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
});
it("blocks repeated writes across a refresh until the exact receipt confirms", () => {
  const id = beginP3("actor:student");
  expect(pendingP3("actor:student")).toBe(id);
  expect(() => beginP3("actor:student")).toThrow();
  confirmP3("actor:student", id, "wrong");
  expect(pendingP3("actor:student")).toBe(id);
  confirmP3("actor:student", id, id);
  expect(pendingP3("actor:student")).toBeNull();
});
it("keeps accounts and students separate", () => {
  const first = beginP3("a:s");
  const next = beginP3("b:s");
  confirmP3("a:s", next, next);
  expect(pendingP3("a:s")).toBe(first);
});
it("stops before writing when browser storage is unavailable", () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw Error("blocked");
  });
  expect(() => beginP3("a:s")).toThrow();
  expect(pendingP3("a:s")).toBeNull();
});

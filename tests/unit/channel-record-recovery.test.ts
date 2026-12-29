// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  beginChannelRecord,
  pendingChannelRecord,
  confirmChannelRecord,
} from "@/lib/channel-record-intent";
const channel = "11111111-1111-4111-8111-111111111111",
  message = "22222222-2222-4222-8222-222222222222",
  student = "33333333-3333-4333-8333-333333333333",
  other = "44444444-4444-4444-8444-444444444444";
const context = { channel_id: channel, message_id: message, expected_student_id: student };
beforeEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
});
describe("opaque channel creation identities", () => {
  it("survives rereading after refresh and contains no message or document text", () => {
    const first = beginChannelRecord("actor", context);
    expect(pendingChannelRecord("actor", channel)).toEqual(first);
    expect(Object.keys(first).sort()).toEqual([
      "channel_id",
      "expected_student_id",
      "message_id",
      "request_id",
    ]);
    expect(() => beginChannelRecord("actor", context)).toThrow();
  });
  it("does not block a different account or conversation", () => {
    beginChannelRecord("actor", context);
    expect(pendingChannelRecord("other", channel)).toBeNull();
    expect(pendingChannelRecord("actor", other)).toBeNull();
    expect(beginChannelRecord("actor", { ...context, channel_id: other }).channel_id).toBe(other);
  });
  it("only clears the exact verified identity", () => {
    const first = beginChannelRecord("actor", context);
    expect(() => confirmChannelRecord("actor", { ...first, request_id: other })).toThrow();
    expect(pendingChannelRecord("actor", channel)).toEqual(first);
    confirmChannelRecord("actor", first);
    expect(pendingChannelRecord("actor", channel)).toBeNull();
  });
  it.each(["bad", "{}", "null"])("malformed stored state blocks writes: %s", (raw) => {
    sessionStorage.setItem(`tf:channel-record:actor:${channel}`, raw);
    expect(() => beginChannelRecord("actor", context)).toThrow();
  });
  it("a storage write failure cannot start creation", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw Error("blocked");
    });
    expect(() => beginChannelRecord("actor", context)).toThrow();
  });
  it("silent storage failures are detected", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {});
    expect(() => beginChannelRecord("actor", context)).toThrow();
  });
  it("a failed clear leaves the request blocked", () => {
    const first = beginChannelRecord("actor", context);
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {});
    expect(() => confirmChannelRecord("actor", first)).toThrow();
    expect(() => beginChannelRecord("actor", context)).toThrow();
  });
});

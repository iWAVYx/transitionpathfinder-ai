import { describe, it, expect, vi } from "vitest";
import {
  applyMembershipSharingChange,
  readMembershipSharingReceipt,
} from "@/lib/membership-sharing-write.server";
const input = {
  request_id: "request",
  expected_viewer_id: "actor",
  student_id: "student",
  expected: {},
};
const receipt = {
  request_id: "request",
  actor_id: "actor",
  student_id: "student",
  target_id: "target",
  operation: "guardian_update",
  confirmed: true,
};
const context = (data: any = receipt, error: any = null) => ({
  userId: "actor",
  supabase: { rpc: vi.fn().mockResolvedValue({ data, error }) },
});
describe("membership and report change confirmation", () => {
  it("checks initiating account before making a request", async () => {
    const c = context();
    await expect(
      applyMembershipSharingChange(
        c,
        { ...input, expected_viewer_id: "departed" },
        "guardian_update",
        "target",
        {},
      ),
    ).rejects.toThrow("account changed");
    expect(c.supabase.rpc).not.toHaveBeenCalled();
  });
  it("sends the complete operation and history choice once", async () => {
    const c = context();
    const r = await applyMembershipSharingChange(
      c,
      input,
      "guardian_update",
      "target",
      { verified: true },
      "remove",
    );
    expect(r.ok).toBe(true);
    expect(c.supabase.rpc).toHaveBeenCalledExactlyOnceWith("apply_membership_sharing_change", {
      _request: "request",
      _actor: "actor",
      _student: "student",
      _target: "target",
      _operation: "guardian_update",
      _expected: {},
      _patch: { verified: true },
      _history: "remove",
    });
  });
  it.each(["request_id", "actor_id", "student_id", "target_id", "operation", "confirmed"])(
    "rejects mismatched %s",
    async (key) => {
      const c = context({ ...receipt, [key]: "wrong" });
      await expect(
        applyMembershipSharingChange(c, input, "guardian_update", "target", {}),
      ).rejects.toThrow("not confirmed");
      expect(c.supabase.rpc).toHaveBeenCalledTimes(1);
    },
  );
  it.each([null, {}, false])("rejects missing success evidence %s", async (data) => {
    await expect(
      applyMembershipSharingChange(context(data), input, "guardian_update", "target", {}),
    ).rejects.toThrow("not confirmed");
  });
  it("does not expose private database errors or retry an uncertain write", async () => {
    const c = context(null, { message: "private database contents" });
    await expect(
      applyMembershipSharingChange(c, input, "guardian_update", "target", {}),
    ).rejects.toThrow("Check the current records");
    expect(c.supabase.rpc).toHaveBeenCalledTimes(1);
  });
  it("skips absent pending requests", async () => {
    const c = context();
    expect(await readMembershipSharingReceipt(c, undefined, { student: "student" })).toBeNull();
    expect(c.supabase.rpc).not.toHaveBeenCalled();
  });
  it("confirms only the matching account and parent", async () => {
    expect(await readMembershipSharingReceipt(context(), "request", { student: "student" })).toBe(
      "request",
    );
    await expect(
      readMembershipSharingReceipt(context(), "request", { student: "other" }),
    ).rejects.toThrow();
    await expect(
      readMembershipSharingReceipt(context(), "request", { report: "other" }),
    ).rejects.toThrow();
  });
  it("accepts a matching permanently cancelled request identity", async () => {
    expect(
      await readMembershipSharingReceipt(
        context({ request_id: "request", actor_id: "actor", cancelled: true }),
        "request",
        { student: "student" },
      ),
    ).toBe("request");
  });
  it("absence is not success", async () => {
    expect(
      await readMembershipSharingReceipt(context(null), "request", { student: "student" }),
    ).toBeNull();
  });
});

it("receipt recovery hides transport details without retrying",async()=>{const c=context();c.supabase.rpc.mockRejectedValue(Error("private transport payload"));await expect(readMembershipSharingReceipt(c,"request",{student:"student"})).rejects.toThrow("The previous change could not be checked. Please try again.");expect(c.supabase.rpc).toHaveBeenCalledTimes(1);});

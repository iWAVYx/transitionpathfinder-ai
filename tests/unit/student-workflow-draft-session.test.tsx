// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
const api = vi.hoisted(() => ({ viewer: "a" as string | null, loading: false, read: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => api.read }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children }: any) => <a href={to}>{children}</a>,
}));
vi.mock("@/lib/student-workflow/drafts.functions", () => ({ listStudentWorkflowDrafts: {} }));
vi.mock("@/hooks/use-auth", () => ({
  useAuth: () => ({ user: api.viewer ? { id: api.viewer } : null, loading: api.loading }),
}));
import { ResumeWhereYouLeftOff } from "@/components/student/ResumeWhereYouLeftOff";
const result = (actorId = "a", task_key = "student.voice") => ({
  actorId,
  drafts: [
    {
      id: "draft",
      task_key,
      payload: {},
      return_to: "https://outside.test",
      updated_at: "2026-11-21T10:00:00Z",
    },
  ],
});
beforeEach(() => {
  api.viewer = "a";
  api.loading = false;
  api.read.mockReset();
});
afterEach(cleanup);
it("failed load remains visible and supports an explicit retry", async () => {
  api.read.mockRejectedValueOnce(new Error("private detail")).mockResolvedValueOnce(result());
  render(<ResumeWhereYouLeftOff />);
  await screen.findByText(/could not be loaded/);
  expect(screen.queryByText("private detail")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Try Again" }));
  const link = await screen.findByRole("link", { name: "Continue" });
  expect(link.getAttribute("href")).toBe("/student-voice");
  expect(api.read).toHaveBeenLastCalledWith({ data: { limit: 1, expectedActorId: "a" } });
});
it.each(["switch", "sign-out", "auth-loading"])(
  "former draft disappears immediately on %s",
  async (change) => {
    api.read.mockResolvedValueOnce(result()).mockImplementation(() => new Promise(() => {}));
    const view = render(<ResumeWhereYouLeftOff />);
    await screen.findByText("Resume Student Voice answers");
    if (change === "switch") api.viewer = "b";
    if (change === "sign-out") api.viewer = null;
    if (change === "auth-loading") api.loading = true;
    view.rerender(<ResumeWhereYouLeftOff />);
    expect(screen.queryByText("Resume Student Voice answers")).toBeNull();
  },
);
it("late former-account response cannot replace current work", async () => {
  let finish!: (v: any) => void;
  api.read
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    )
    .mockResolvedValueOnce(result("b", "student.goal.draft"));
  const view = render(<ResumeWhereYouLeftOff />);
  api.viewer = "b";
  view.rerender(<ResumeWhereYouLeftOff />);
  await screen.findByText("Resume Goal draft");
  await act(async () => finish(result()));
  expect(screen.queryByText("Resume Student Voice answers")).toBeNull();
  expect(screen.getByText("Resume Goal draft")).toBeTruthy();
});
it("wrong account receipt is an error, not a resume link", async () => {
  api.read.mockResolvedValue(result("b"));
  render(<ResumeWhereYouLeftOff />);
  await screen.findByText(/could not be loaded/);
  expect(screen.queryByRole("link")).toBeNull();
});
it("signed-out and loading accounts make no request", () => {
  api.viewer = null;
  const view = render(<ResumeWhereYouLeftOff />);
  expect(api.read).not.toHaveBeenCalled();
  api.viewer = "a";
  api.loading = true;
  view.rerender(<ResumeWhereYouLeftOff />);
  expect(api.read).not.toHaveBeenCalled();
});
it("confirmed empty result does not create a failure or fake resume", async () => {
  api.read.mockResolvedValue({ actorId: "a", drafts: [] });
  const view = render(<ResumeWhereYouLeftOff />);
  await act(async () => {});
  expect(view.container.textContent).toBe("");
});

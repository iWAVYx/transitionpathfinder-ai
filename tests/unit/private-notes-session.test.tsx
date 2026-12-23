// @vitest-environment jsdom
import React from "react";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
const api = vi.hoisted(() => ({
  actor: "a" as string | null,
  loading: false,
  load: vi.fn(),
  save: vi.fn(),
  success: vi.fn(),
}));
vi.mock("@/hooks/use-auth", () => ({
  useAuth: () => ({ user: api.actor ? { id: api.actor } : null, loading: api.loading }),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: any) => fn }));
vi.mock("@/lib/counselor-notes.functions", () => ({
  listCounselorNotes: api.load,
  createCounselorNote: api.save,
}));
vi.mock("sonner", () => ({ toast: { success: api.success, error: vi.fn() } }));
import { CounselorNotesPanel } from "@/components/students/CounselorNotesPanel";
const row = (id = "request", text = "Earlier note") => ({
  id,
  student_id: "s",
  contributor_id: "a",
  note: text,
  focus: null,
  created_at: "2026-11-29T10:00:00Z",
});
const response = (notes: any[] = []) => ({ notes, actor_id: api.actor, student_id: "s" });
beforeEach(() => {
  api.actor = "a";
  api.loading = false;
  api.load.mockReset();
  api.save.mockReset();
  api.success.mockReset();
  sessionStorage.clear();
});
afterEach(cleanup);
const open = () => fireEvent.click(screen.getByRole("button", { name: /Private Counselor Notes/ }));
it("failed load shows retry rather than no private notes", async () => {
  api.load.mockRejectedValueOnce(Error("private")).mockResolvedValueOnce(response([row()]));
  render(<CounselorNotesPanel studentId="s" />);
  open();
  await screen.findByText(/could not be loaded/);
  expect(screen.queryByTestId("counselor-notes-empty")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Try Again" }));
  await screen.findByText("Earlier note");
});
it.each(["student", "account", "signout", "loading"])(
  "clears private content on %s change",
  async (change) => {
    api.load.mockResolvedValue(response([row()]));
    const view = render(<CounselorNotesPanel studentId="s" />);
    open();
    await screen.findByText("Earlier note");
    if (change === "account") api.actor = "b";
    if (change === "signout") api.actor = null;
    if (change === "loading") api.loading = true;
    view.rerender(<CounselorNotesPanel studentId={change === "student" ? "other" : "s"} />);
    expect(screen.queryByText("Earlier note")).toBeNull();
  },
);
it("late departed read cannot refill the current panel", async () => {
  let finish: any;
  api.load
    .mockImplementationOnce(() => new Promise((r) => (finish = r)))
    .mockResolvedValueOnce({ notes: [], actor_id: "a", student_id: "other" });
  const view = render(<CounselorNotesPanel studentId="s" />);
  open();
  view.rerender(<CounselorNotesPanel studentId="other" />);
  open();
  await screen.findByTestId("counselor-notes-empty");
  await act(async () => finish({ notes: [row()], actor_id: "a", student_id: "s" }));
  expect(screen.queryByText("Earlier note")).toBeNull();
});
it("uncertain saves block duplicates and survive a refresh without storing private text", async () => {
  api.load.mockResolvedValue(response());
  api.save.mockRejectedValue(Error("timeout"));
  const view = render(<CounselorNotesPanel studentId="s" />);
  open();
  await screen.findByTestId("counselor-notes-empty");
  fireEvent.change(screen.getByLabelText("Note"), {
    target: { value: "Sensitive fictional note" },
  });
  fireEvent.click(screen.getByTestId("counselor-note-submit"));
  await screen.findByText(/previous save needs confirmation/);
  expect(api.save).toHaveBeenCalledTimes(1);
  expect(sessionStorage.getItem("tf:private-note-pending:a:s")).toMatch(/^[0-9a-f-]{36}$/);
  expect(JSON.stringify(sessionStorage)).not.toContain("Sensitive fictional note");
  view.unmount();
  render(<CounselorNotesPanel studentId="s" />);
  open();
  await screen.findByText(/previous save needs confirmation/);
  expect((screen.getByTestId("counselor-note-submit") as HTMLButtonElement).disabled).toBe(true);
  expect(api.success).not.toHaveBeenCalled();
});
it("confirmed pending record clears only its own account/student marker", async () => {
  sessionStorage.setItem("tf:private-note-pending:a:s", "request");
  sessionStorage.setItem("tf:private-note-pending:b:s", "other");
  api.load.mockResolvedValue(response([row()]));
  render(<CounselorNotesPanel studentId="s" />);
  open();
  await screen.findByText("Earlier note");
  expect(sessionStorage.getItem("tf:private-note-pending:a:s")).toBeNull();
  expect(sessionStorage.getItem("tf:private-note-pending:b:s")).toBe("other");
});
it("successful exact receipt clears inputs and acknowledges one save", async () => {
  api.load.mockResolvedValue(response());
  api.save.mockImplementation(async ({ data }: any) => ({
    note: { ...row(data.request_id, data.note), focus: data.focus },
    actor_id: "a",
    student_id: "s",
    request_id: data.request_id,
  }));
  render(<CounselorNotesPanel studentId="s" />);
  open();
  await screen.findByTestId("counselor-notes-empty");
  fireEvent.change(screen.getByLabelText("Note"), { target: { value: "New note" } });
  const button = screen.getByTestId("counselor-note-submit");
  fireEvent.click(button);
  fireEvent.click(button);
  await screen.findByText("New note");
  expect(api.save).toHaveBeenCalledTimes(1);
  expect(api.success).toHaveBeenCalledTimes(1);
  expect(sessionStorage.length).toBe(0);
});

it.each(["student_id", "contributor_id"])(
  "does not acknowledge a save when its %s receipt belongs elsewhere",
  async (field) => {
    api.load.mockResolvedValue(response());
    api.save.mockImplementation(async ({ data }: any) => ({
      note: { ...row(data.request_id, data.note), focus: data.focus, [field]: "other" },
      actor_id: "a",
      student_id: "s",
      request_id: data.request_id,
    }));
    render(<CounselorNotesPanel studentId="s" />);
    open();
    await screen.findByTestId("counselor-notes-empty");
    fireEvent.change(screen.getByLabelText("Note"), { target: { value: "New note" } });
    fireEvent.click(screen.getByTestId("counselor-note-submit"));
    await screen.findByText(/previous save needs confirmation/);
    expect(api.success).not.toHaveBeenCalled();
    expect(screen.queryByTestId("counselor-note-item")).toBeNull();
    expect(sessionStorage.getItem("tf:private-note-pending:a:s")).not.toBeNull();
  },
);

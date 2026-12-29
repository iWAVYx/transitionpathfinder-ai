// @vitest-environment jsdom
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const api = vi.hoisted(() => ({ intake: true, enabled: true, user: { id: "00000000-0000-4000-8000-000000000001" } as { id: string } | null, loading: false, list: vi.fn(), rescan: vi.fn(), success: vi.fn(), error: vi.fn() }));
vi.mock("@/lib/protected-file-uploads", () => ({
  get PROTECTED_FILE_UPLOADS_ENABLED() { return api.enabled; },
}));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: api.user, loading: api.loading }) }));
vi.mock("@tanstack/react-router", () => ({ createFileRoute: () => (options: any) => ({ options }), Link: ({ children, to }: any) => <a href={to}>{children}</a> }));
vi.mock("@/hooks/use-document-intake", () => ({ useDocumentIntake: (viewer: string | null) => !!viewer && api.intake }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: any) => fn }));
vi.mock("@/components/RoutePageOutlet", () => ({ RoutePageOutlet: ({ children }: any) => children }));
vi.mock("@/components/RoleGuard", () => ({ RoleGuard: ({ children }: any) => children }));
vi.mock("@/lib/route-role-guard", () => ({ ensureRoleAccess: vi.fn() }));
vi.mock("@/components/site/SiteShell", () => ({ SiteShell: ({ children }: any) => <div>{children}</div> }));
vi.mock("@/components/site/Breadcrumbs", () => ({ Breadcrumbs: () => null }));
vi.mock("@/components/documents/DocumentReadinessMeter", () => ({ DocumentReadinessMeter: () => null }));
vi.mock("@/components/empty/IllustratedEmptyState", () => ({ IllustratedEmptyState: ({ title }: { title: string }) => <div>{title}</div> }));
vi.mock("@/components/permissions/VisibilityBadge", () => ({ VisibilityBadge: () => <span>Team</span>, PermissionLabel: () => <span>You Can View and Comment</span> }));
vi.mock("@/lib/cross-docs.functions", () => ({ listAllDocuments: api.list }));
vi.mock("@/lib/documents.functions", () => ({ rescanDocument: api.rescan }));
vi.mock("sonner", () => ({ toast: { success: api.success, error: api.error } }));
import { Route } from "../../src/routes/_authenticated/documents";
const Page = (Route as any).options.component;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const row = (title = "Private first account") => ({ id: id(3), student_id: id(4), student_first_name: "Fictional", doc_type: "other", title, mime_type: "text/plain", size_bytes: 20, has_summary: false, review_status: "uploaded", scan_status: "failed", created_at: "2026-10-30T12:00:00Z" });
beforeEach(() => { api.intake = true; vi.clearAllMocks(); api.enabled = true; api.user = { id: id(1) }; api.loading = false; api.list.mockResolvedValue({ documents: [row()] }); api.rescan.mockResolvedValue({ ok: true }); });
afterEach(cleanup);
it("sends the account that loaded the list with the selected failed document", async () => {
  render(<Page />); await screen.findByText("Private first account"); fireEvent.click(screen.getByRole("button", { name: /retry scan/i }));
  await waitFor(() => expect(api.rescan).toHaveBeenCalledWith({ data: { id: id(3), expected_viewer_id: id(1) } }));
});
it("hides old rows immediately on an account switch", async () => {
  const view = render(<Page />); await screen.findByText("Private first account"); api.list.mockReturnValueOnce(new Promise(() => {})); api.user = { id: id(2) }; view.rerender(<Page />);
  expect(screen.queryByText("Private first account")).toBeNull(); expect(screen.queryByRole("button", { name: /retry scan/i })).toBeNull();
});
it.each(["success", "error"])("ignores a departed rescan %s without toast or reloading the next account", async outcome => {
  let finish!: () => void; api.rescan.mockReturnValueOnce(new Promise((resolve, reject) => { finish = () => outcome === "success" ? resolve({ ok: true }) : reject(new Error("Old account error")); }));
  const view = render(<Page />); await screen.findByText("Private first account"); fireEvent.click(screen.getByRole("button", { name: /retry scan/i }));
  api.list.mockResolvedValueOnce({ documents: [row("Current second account")] }); api.user = { id: id(2) }; view.rerender(<Page />); await screen.findByText("Current second account");
  const listCalls = api.list.mock.calls.length; await act(async () => finish());
  expect(api.success).not.toHaveBeenCalled(); expect(api.error).not.toHaveBeenCalled(); expect(api.list).toHaveBeenCalledTimes(listCalls); expect(screen.getByText("Current second account")).toBeTruthy();
});
it("ignores a departed list response after leaving and returning to the same account", async () => {
  let old!: (v: any) => void; api.list.mockReturnValueOnce(new Promise(resolve => { old = resolve; })); const view = render(<Page />);
  api.user = { id: id(2) }; api.list.mockResolvedValueOnce({ documents: [row("Second account")] }); view.rerender(<Page />); await screen.findByText("Second account");
  api.user = { id: id(1) }; api.list.mockResolvedValueOnce({ documents: [row("Fresh first account")] }); view.rerender(<Page />); await screen.findByText("Fresh first account");
  await act(async () => old({ documents: [row("Stale private response")] })); expect(screen.queryByText("Stale private response")).toBeNull(); expect(screen.getByText("Fresh first account")).toBeTruthy();
});
it("does not request private rows while authentication is unsettled", async () => { api.loading = true; render(<Page />); expect(api.list).not.toHaveBeenCalled(); });

it("does not label every document as team-shared or promise commenting permission", async () => {
  render(<Page />); await screen.findByText("Private first account");
  expect(screen.getByText("Access Controlled")).toBeTruthy();
  expect(screen.queryByText("Team")).toBeNull();
  expect(screen.queryByText("You Can View and Comment")).toBeNull();
});

it("keeps existing rows visible without offering paused rescans", async () => {
  api.enabled = false;
  render(<Page />);
  await screen.findByText("Private first account");
  expect(screen.getByText(/can’t retry a failed scan/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: /retry scan/i })).toBeNull();
  expect(api.rescan).not.toHaveBeenCalled();
});

it("does not retry a pending scan", async () => {
  api.list.mockResolvedValueOnce({ documents: [{ ...row(), scan_status: "pending" }] });
  render(<Page />);
  await screen.findByText("Private first account");
  expect(screen.queryByRole("button", { name: /retry scan/i })).toBeNull();
});

it("rechecks availability when a previously rendered button is clicked", async () => {
  render(<Page />);
  const retry = await screen.findByRole("button", { name: /retry scan/i });
  api.enabled = false;
  fireEvent.click(retry);
  expect(api.rescan).not.toHaveBeenCalled();
});

it("keeps failed files visible without offering a retry during a processing hold", async () => {
  api.intake = false;
  render(<Page />);
  await screen.findByText("Private first account");
  expect(screen.getByText(/New document uploads are temporarily paused/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: /retry scan/i })).toBeNull();
  expect(api.rescan).not.toHaveBeenCalled();
});

it.each(["intake", "enabled"] as const)("offers read-only guidance when %s is off", async (gate) => {
  api[gate] = false;
  render(<Page />);
  await screen.findByText("Private first account");
  fireEvent.click(screen.getByRole("button", { name: /uploaded 1/i }));
  expect(screen.getByRole("link", { name: "View students" }).getAttribute("href")).toBe("/students");
  expect(screen.queryByText(/upload from a student|run extraction/i)).toBeNull();
  expect(screen.queryByRole("button", { name: /retry scan/i })).toBeNull();
});

it("distinguishes an empty filtered result and resets both filters", async () => {
  render(<Page />);
  await screen.findByText("Private first account");
  expect(screen.getByRole("link", { name: "Upload from a student" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /linked 0/i }));
  expect(screen.getByText("No documents match your filters.")).toBeTruthy();
  expect(screen.queryByText("No Documents Yet")).toBeNull();
  const search = screen.getByLabelText("Search by title or student") as HTMLInputElement;
  fireEvent.change(search, { target: { value: "no match" } });
  fireEvent.click(screen.getByText("Show all documents"));
  expect(search.value).toBe("");
  expect(screen.getByRole("button", { name: /all documents 1/i }).getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByText("Private first account")).toBeTruthy();
  expect(api.rescan).not.toHaveBeenCalled();
});

it("offers a safe reload instead of reporting a failed list as empty", async () => {
  api.list.mockRejectedValueOnce(new Error("private details"));
  render(<Page />);
  await screen.findByRole("alert");
  expect(screen.queryByText(/private details|No Documents Yet|Missing Documents Checklist/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await screen.findByText("Private first account");
  expect(api.list).toHaveBeenCalledTimes(2);
  expect(api.rescan).not.toHaveBeenCalled();
});

it("uses the original empty view only when the list is genuinely empty", async () => {
  api.list.mockResolvedValueOnce({ documents: [] });
  render(<Page />);
  expect(await screen.findByText("No Documents Yet")).toBeTruthy();
  expect(screen.queryByText("Show all documents")).toBeNull();
});

// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const api = vi.hoisted(() => ({ id: "student-a", auth: { user: { id: "viewer-a" }, loading: false } as any,
  archive: vi.fn(), student: vi.fn(), docs: vi.fn(), goals: vi.fn(), canEdit: vi.fn(), sign: vi.fn(), extract: vi.fn(), save: vi.fn(), check: vi.fn(), pdf: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => api.auth }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@tanstack/react-router", () => ({ createFileRoute: () => (options: unknown) => ({ options, useParams: () => ({ studentId: api.id }), useSearch: () => ({ tab: "documents" }), useNavigate: () => vi.fn() }), Link: ({ to, children }: any) => <a href={to}>{children}</a> }));
vi.mock("@/components/withRoleGuard", () => ({ withRoleGuard: (_roles: unknown, component: unknown) => component }));
vi.mock("@/components/site/SiteShell", () => ({ SiteShell: ({ children }: any) => <main>{children}</main> }));
vi.mock("@/components/site/Breadcrumbs", () => ({ Breadcrumbs: () => null }));
vi.mock("@/components/students/FamilyDocumentUpload", () => ({ FamilyDocumentUpload: ({ docs, renderRowActions }: any) => <div>{docs.map((doc: any) => <div key={doc.id}>{renderRowActions(doc)}</div>)}</div>, StandardDocActions: ({ doc, onExtract, onDelete, onDownload, parsing, extractionDisabled }: any) => <>{onDownload && <button onClick={() => onDownload(doc)}>Download {doc.id}</button>}{onExtract && <button disabled={!!parsing || extractionDisabled} onClick={() => onExtract(doc)}>Read {doc.id}</button>}{onDelete && <button onClick={() => onDelete(doc)}>Archive {doc.id}</button>}</> }));
vi.mock("@/components/dashboard/MyIepSummaryCard", () => ({ MyIepSummaryCard: ({ studentId, audience }: any) => <div data-testid="reviewed-summary-reader" data-audience={audience}>Reviewed summary for {studentId}</div> }));
vi.mock("@/components/students/StudentProfileSupport", () => ({ StudentProfileSupport: () => null }));
vi.mock("@/components/students/StudentPathwayReportPanel", () => ({ StudentPathwayReportPanel: () => null }));
vi.mock("@/components/students/StudentPlanningTools", () => ({ StudentPlanningTools: () => null }));
vi.mock("@/lib/students.functions", () => ({ getStudent: api.student, listGoals: api.goals, canEditStudent: api.canEdit }));
vi.mock("@/lib/documents.functions", () => ({ listDocuments: api.docs, deleteDocument: api.archive, getDocumentSignedUrl: api.sign, extractGoalsFromText: api.extract, saveExtractedGoals: api.save, checkExtractedGoalBatch: api.check }));
vi.mock("@/lib/browser-only-libs", () => ({ extractPdfText: api.pdf }));
vi.mock("sonner", () => ({ toast: { success: api.success, error: api.error, info: api.info } }));
import { Route } from "../../src/routes/_authenticated/students.$studentId";
const Component = Route.options.component!;
const goal = { title: "Recorded familiar routine goal", category: "life-skills", description: "Recorded source description", measurable_criteria: "" };
function pending() { let resolve!: (value: any) => void, reject!: (error: Error) => void; const promise = new Promise<any>((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }
beforeEach(() => {
  sessionStorage.clear();
  vi.clearAllMocks(); api.id = "student-a"; api.auth = { user: { id: "viewer-a" }, loading: false };
  api.student.mockImplementation(async ({ data }: any) => ({ id: data.id, first_name: data.id, grade_band: "9-10" }));
  api.docs.mockImplementation(async ({ data }: any) => ({ documents: [{ id: `doc-${data.student_id}`, title: "Source.pdf", updated_at: "2026-11-13T12:00:00.000Z", mime_type: "application/pdf" }] }));
  api.archive.mockResolvedValue({ ok: true });
  vi.stubGlobal("confirm", vi.fn(() => true));
  api.goals.mockResolvedValue({ goals: [] }); api.canEdit.mockResolvedValue({ canEdit: true });
  api.sign.mockResolvedValue({ url: "https://synthetic.invalid/file" });
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, blob: async () => new Blob(["fictional source"]) })));
  api.pdf.mockResolvedValue("Recorded source baseline: two steps using written directions; proposed target four.");
  api.extract.mockResolvedValue({ goals: [goal] }); api.save.mockImplementation(async ({data}: any) => ({ inserted: 1, request_id: data.request_id, student_id: data.student_id }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
async function read() { const button = await screen.findByRole("button", { name: `Read doc-${api.id}` }); await act(async () => fireEvent.click(button)); }
it("extracts with current viewer intent, waits for review and saves only to the current student", async () => {
  render(<Component />); await read();
  expect(api.extract).toHaveBeenCalledWith({ data: { text: expect.any(String), expected_viewer_id: "viewer-a" } }); expect(api.save).not.toHaveBeenCalled();
  expect(screen.getByText(goal.title)).toBeTruthy();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save 1 goal" })));
  expect(api.save).toHaveBeenCalledWith({ data: { student_id: "student-a", request_id: expect.any(String), goals: [goal], expected_viewer_id: "viewer-a" } });
});
it.each(["student", "viewer", "signed-out"])("ignores a late goal extraction after %s changes", async change => {
  const request = pending(); api.extract.mockReturnValueOnce(request.promise);
  const view = render(<Component />); await read();
  if (change === "student") api.id = "student-b";
  if (change === "viewer") api.auth = { user: { id: "viewer-b" }, loading: false };
  if (change === "signed-out") api.auth = { user: null, loading: false };
  view.rerender(<Component />);
  await act(async () => request.resolve({ goals: [goal] }));
  expect(screen.queryByText(goal.title)).toBeNull(); expect(api.save).not.toHaveBeenCalled(); expect(api.info).not.toHaveBeenCalled();
});
it("removes an already displayed proposal when switching students", async () => {
  const view = render(<Component />); await read(); expect(screen.getByText(goal.title)).toBeTruthy();
  api.id = "student-b"; view.rerender(<Component />); await screen.findByRole("button", { name: "Read doc-student-b" });
  expect(screen.queryByText(goal.title)).toBeNull(); expect(screen.queryByRole("button", { name: "Save 1 goal" })).toBeNull();
});
it("does not begin AI after leaving during document download", async () => {
  const request = pending(); api.sign.mockReturnValueOnce(request.promise);
  const view = render(<Component />); await read(); api.id = "student-b"; view.rerender(<Component />);
  await act(async () => request.resolve({ url: "https://synthetic.invalid/file" }));
  expect(api.extract).not.toHaveBeenCalled(); expect(fetch).not.toHaveBeenCalled();
});
it("prevents duplicate extraction clicks before the first request finishes", async () => {
  const request = pending(); api.extract.mockReturnValueOnce(request.promise);
  render(<Component />); const button = await screen.findByRole("button", { name: "Read doc-student-a" });
  await act(async () => { fireEvent.click(button); fireEvent.click(button); });
  expect(api.extract).toHaveBeenCalledTimes(1); await act(async () => request.resolve({ goals: [goal] }));
});
it("keeps provider details out of browser errors and notices", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {}); api.extract.mockRejectedValueOnce(new Error("PRIVATE provider content"));
  render(<Component />); await read();
  expect(api.error).toHaveBeenCalledWith("We couldn't read goals from that document. Please try again.");
  expect(JSON.stringify(log.mock.calls)).not.toContain("PRIVATE"); log.mockRestore();
});
it("does not extract goals with viewing access alone", async () => {
  api.canEdit.mockResolvedValue({ canEdit: false }); render(<Component />); await screen.findByRole("heading", { name: "student-a" });
  expect(screen.queryByRole("button", { name: "Read doc-student-a" })).toBeNull();
  expect(api.sign).not.toHaveBeenCalled(); expect(api.extract).not.toHaveBeenCalled();
});

it("pauses the visible review after an uncertain save and does not replay it", async () => {
  api.save.mockRejectedValueOnce(new Error("PRIVATE response was lost"));render(<Component />);await read();
  await act(async()=>fireEvent.click(screen.getByRole("button",{name:"Save 1 goal"})));
  expect(screen.getByRole("alert").textContent).toContain("Check Earlier Goal Save");expect(screen.getByText(goal.title)).toBeTruthy();
  for(const name of ["Save 1 goal","Remove","Cancel","Read doc-student-a"]){const button=screen.getByRole("button",{name});expect((button as HTMLButtonElement).disabled).toBe(true);await act(async()=>fireEvent.click(button));}
  expect(api.save).toHaveBeenCalledOnce();expect(api.extract).toHaveBeenCalledOnce();expect(api.success).not.toHaveBeenCalled();expect(api.error.mock.calls.flat().join(" ")).not.toContain("PRIVATE");
});
it("freezes review changes and extraction while a save is pending",async()=>{
 const request=pending();api.save.mockReturnValueOnce(request.promise);render(<Component />);await read();
 await act(async()=>fireEvent.click(screen.getByRole("button",{name:"Save 1 goal"})));
 for(const name of ["Saving…","Remove","Cancel","Read doc-student-a"])expect((screen.getByRole("button",{name}) as HTMLButtonElement).disabled).toBe(true);
 await act(async()=>request.resolve({inserted:1, request_id:api.save.mock.calls[0][0].data.request_id, student_id:"student-a"}));expect(api.success).toHaveBeenCalledWith("Added 1 goal.");expect(screen.queryByText(goal.title)).toBeNull();
});
it("cannot save the prior proposal while another extraction is pending",async()=>{
 render(<Component />);await read();const request=pending();api.extract.mockReturnValueOnce(request.promise);await read();
 expect((screen.getByRole("button",{name:"Save 1 goal"}) as HTMLButtonElement).disabled).toBe(true);await act(async()=>fireEvent.click(screen.getByRole("button",{name:"Save 1 goal"})));expect(api.save).not.toHaveBeenCalled();await act(async()=>request.resolve({goals:[goal]}));
});
it.each(["student","viewer"])("does not apply a departed save to the new %s review",async change=>{
 const request=pending();api.save.mockReturnValueOnce(request.promise);const view=render(<Component />);await read();await act(async()=>fireEvent.click(screen.getByRole("button",{name:"Save 1 goal"})));
 if(change==="student")api.id="student-b";else api.auth={user:{id:"viewer-b"},loading:false};view.rerender(<Component />);await read();
 await act(async()=>request.resolve({inserted:1, request_id:api.save.mock.calls[0][0].data.request_id, student_id:"student-a"}));expect(api.success).not.toHaveBeenCalled();expect(screen.getByText(goal.title)).toBeTruthy();expect((screen.getByRole("button",{name:"Save 1 goal"}) as HTMLButtonElement).disabled).toBe(false);
});

async function archive() { const button = await screen.findByRole("button", { name: `Archive doc-${api.id}` }); await act(async () => fireEvent.click(button)); }
it("archives with the loaded account/student/revision and accurately describes retention", async () => {
 render(<Component />); await archive();
 expect(api.archive).toHaveBeenCalledWith({ data: { id: "doc-student-a", student_id: "student-a", expected_viewer_id: "viewer-a", expected_updated_at: "2026-11-13T12:00:00.000Z" } });
 expect(confirm).toHaveBeenCalledWith(expect.stringContaining("The file is retained.")); expect(api.success).toHaveBeenCalledWith("Document archived.");
});
it("does not archive after cancelling or with view-only access", async () => {
 vi.mocked(confirm).mockReturnValue(false); const view=render(<Component />); await archive(); expect(api.archive).not.toHaveBeenCalled();
 cleanup(); api.canEdit.mockResolvedValue({canEdit:false}); render(<Component />); await screen.findByRole("heading",{name:"student-a"}); expect(screen.queryByRole("button",{name:"Archive doc-student-a"})).toBeNull();
});
it("blocks duplicate archive clicks and reloads after an unknown outcome without replay", async () => {
 const request=pending(); api.archive.mockReturnValueOnce(request.promise);render(<Component />); const button=await screen.findByRole("button",{name:"Archive doc-student-a"});
 await act(async()=>{fireEvent.click(button);fireEvent.click(button);}); expect(api.archive).toHaveBeenCalledOnce();
 await act(async()=>request.reject(new Error("PRIVATE lost reply"))); expect(api.success).not.toHaveBeenCalled();expect(api.error).toHaveBeenCalledWith(expect.stringContaining("Refresh the document list"));expect(api.docs).toHaveBeenCalledTimes(2);expect(api.archive).toHaveBeenCalledOnce();
});
it.each(["student","viewer","signed-out"])("ignores late archive responses after %s changes",async change=>{
 const request=pending();api.archive.mockReturnValueOnce(request.promise);const view=render(<Component />);await archive();
 if(change==="student")api.id="student-b";if(change==="viewer")api.auth={user:{id:"viewer-b"},loading:false};if(change==="signed-out")api.auth={user:null,loading:false};view.rerender(<Component />);
 await act(async()=>request.resolve({ok:true}));expect(api.success).not.toHaveBeenCalled();expect(api.error).not.toHaveBeenCalled();expect(api.archive).toHaveBeenCalledOnce();
});

it("binds download and goal-reading links to the loaded account/student/revision",async()=>{
 const open=vi.spyOn(window,"open").mockImplementation(()=>null);render(<Component />);await screen.findByRole("button",{name:"Download doc-student-a"});await act(async()=>fireEvent.click(screen.getByRole("button",{name:"Download doc-student-a"})));await read();
 for(const [request] of api.sign.mock.calls)expect(request.data).toEqual({id:"doc-student-a",student_id:"student-a",expected_viewer_id:"viewer-a",expected_updated_at:"2026-11-13T12:00:00.000Z"});expect(open).toHaveBeenCalledOnce();open.mockRestore();
});
it.each(["student","viewer","signed-out"].flatMap(change=>["success","failure"].map(outcome=>[change,outcome])))("does not open a late link or show a departed failure after %s changes (%s)",async (change,outcome)=>{
 const request=pending();api.sign.mockReturnValueOnce(request.promise);const open=vi.spyOn(window,"open").mockImplementation(()=>null);const view=render(<Component />);await screen.findByRole("button",{name:"Download doc-student-a"});await act(async()=>fireEvent.click(screen.getByRole("button",{name:"Download doc-student-a"})));
 if(change==="student")api.id="student-b";if(change==="viewer")api.auth={user:{id:"viewer-b"},loading:false};if(change==="signed-out")api.auth={user:null,loading:false};view.rerender(<Component />);await act(async()=>{if(outcome==="success")request.resolve({url:"https://synthetic.invalid/departed-file"});else request.reject(new Error("PRIVATE old request"));});expect(open).not.toHaveBeenCalled();expect(api.error).not.toHaveBeenCalled();open.mockRestore();
});
it("does not duplicate or automatically retry a pending/unknown download-link request",async()=>{
 const request=pending();api.sign.mockReturnValueOnce(request.promise);render(<Component />);const button=await screen.findByRole("button",{name:"Download doc-student-a"});await act(async()=>{fireEvent.click(button);fireEvent.click(button);});expect(api.sign).toHaveBeenCalledOnce();await act(async()=>request.reject(new Error("PRIVATE response")));expect(api.sign).toHaveBeenCalledOnce();expect(api.error).toHaveBeenCalledWith(expect.stringContaining("Refresh the document list"));
});

it("connects read-only document viewers to the reviewed-only summary reader",async()=>{api.canEdit.mockResolvedValue({canEdit:false});render(<Component/>);await screen.findByRole("heading",{name:"student-a"});expect(screen.getByTestId("reviewed-summary-reader").getAttribute("data-audience")).toBe("team");expect(screen.getByText("Reviewed summary for student-a")).toBeTruthy();expect(screen.queryByRole("button",{name:"Read doc-student-a"})).toBeNull();});
it("keeps the additional summary reader out of the editor document workflow",async()=>{render(<Component/>);await screen.findByRole("button",{name:"Read doc-student-a"});expect(screen.queryByTestId("reviewed-summary-reader")).toBeNull();});

it.each(["committed", "cancelled"])("recovers a %s batch after a full page remount without resaving", async state => {
  api.id = "11111111-1111-4111-8111-111111111111";
  api.save.mockRejectedValueOnce(new Error("lost response"));
  const view = render(<Component />); await read();
  await act(async () => fireEvent.click(screen.getByRole("button", {name:"Save 1 goal"})));
  const request = api.save.mock.calls[0][0].data.request_id;
  view.unmount(); render(<Component />);
  api.check.mockResolvedValue({ schema:"extracted-goal-batch-outcome-v1", actor_id:"viewer-a", student_id:api.id, request_id:request, state, saved_count:state === "committed" ? 1 : 0, remaining_count:0 });
  const check = await screen.findByRole("button", {name:"Check Earlier Goal Save"});
  await waitFor(() => expect((check as HTMLButtonElement).disabled).toBe(false));
  await act(async () => fireEvent.click(check));
  expect(api.save).toHaveBeenCalledOnce(); expect(api.check).toHaveBeenCalledOnce();
  expect(screen.queryByRole("button", {name:"Check Earlier Goal Save"})).toBeNull();
  expect(sessionStorage.length).toBe(0);
});
it("keeps an earlier batch paused when its outcome belongs to another student", async () => {
  api.save.mockRejectedValueOnce(new Error("lost")); render(<Component />); await read();
  await act(async () => fireEvent.click(screen.getByRole("button", {name:"Save 1 goal"})));
  api.check.mockResolvedValue({schema:"extracted-goal-batch-outcome-v1", actor_id:"viewer-a", student_id:"11111111-1111-4111-8111-111111111111", request_id:api.save.mock.calls[0][0].data.request_id, state:"cancelled", saved_count:0, remaining_count:0});
  await act(async () => fireEvent.click(screen.getByRole("button", {name:"Check Earlier Goal Save"})));
  expect(screen.getByRole("button", {name:"Check Earlier Goal Save"})).toBeTruthy(); expect(sessionStorage.length).toBe(1); expect(api.save).toHaveBeenCalledOnce();
});

import { beforeEach, expect, it, vi } from "vitest";
const api = vi.hoisted(() => ({ control: vi.fn(), context: null as any, gate: vi.fn(), from: vi.fn(), rpc: vi.fn(), pipeline: vi.fn(), sniff: vi.fn(), scan: vi.fn(), duplicate: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc: api.control } }));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => {
  let validate = (input: unknown) => input;
  const builder = { middleware: () => builder, validator: (fn: typeof validate) => { validate = fn; return builder; },
    handler: (fn: (input: any) => unknown) => async ({ data }: any) => fn({ data: validate(data), context: api.context }) };
  return builder;
} }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("../../src/lib/protected-file-uploads", () => ({ assertProtectedFileUploadsEnabled: api.gate }));
vi.mock("../../src/lib/document-upload-duplicate.server", () => ({ hasVerifiedDocumentDuplicate: api.duplicate }));
vi.mock("../../src/lib/document-pipeline.server", () => ({ recordPipelineRun: api.pipeline, newCorrelationId: () => "fictional-correlation" }));
vi.mock("../../src/lib/document-sniff.server", () => ({ sniffUploadedDocument: api.sniff }));
vi.mock("../../src/lib/document-av-scan.server", () => ({ scanUploadedDocument: api.scan }));
import { checkDocumentIntake, registerDocument, recoverInterruptedDocumentUpload, assertCanUploadForStudent, reserveDocumentUpload, recoverDocumentUpload } from "../../src/lib/documents.functions";
const student = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const attempt="44444444-4444-4444-8444-444444444444";
const filename = attempt+"-privacy-safe-document.txt";
const input = { size_bytes:25, expected_viewer_id:"99999999-9999-4999-8999-999999999999",  upload_attempt_id:attempt, upload_review_context_sha256:"b".repeat(64), content_hash:"a".repeat(64), student_id: student, title: "Fictional reviewed text", storage_path: `${student}/${filename}`, mime_type: "text/plain", consent_acknowledged: true };
const register = (patch: object = {}) => (registerDocument as any)({ data: { ...input, ...patch } });
beforeEach(() => {
  vi.resetAllMocks(); api.control.mockResolvedValue({ data: { schema: "document-operation-drain-v1", revision: 5, paused: false }, error: null }); api.duplicate.mockResolvedValue(false);
  api.context = { userId: "99999999-9999-4999-8999-999999999999", supabase: { from: api.from, rpc: api.rpc } };
  api.rpc.mockImplementation(async (name:string) => ({ data: name === "can_edit_student", error: null }));
  // A stop after authorization proves invalid inputs never enter table/pipeline work.
  api.from.mockImplementation(() => { throw new Error("reached caller table boundary"); });
});
function noProcessing() {
  expect(api.from).not.toHaveBeenCalled(); expect(api.pipeline).not.toHaveBeenCalled();
  expect(api.sniff).not.toHaveBeenCalled(); expect(api.scan).not.toHaveBeenCalled();
}
it.each([
  `${other}/${filename}`, filename, `/${student}/${filename}`, `${student}/nested/${filename}`,
  `${student}/../${filename}`, `${student}\\${filename}`, `${student}/%2e%2e-${filename}`,
  `${student}/${filename}?download=1`, `${student}/${filename}#fragment`, `${student}//${filename}`,
])("rejects a foreign or noncanonical path before database or privileged work: %s", async storage_path => {
  await expect(register({ storage_path })).rejects.toThrow("does not match this student");
  expect(api.rpc).not.toHaveBeenCalled(); noProcessing();
});
it.each([false, null, "true", 1])("rejects missing or non-boolean edit permission (%s)", async data => {
  api.rpc.mockResolvedValue({ data, error: null });
  await expect(register()).rejects.toThrow("couldn't confirm permission");
  expect(api.rpc).toHaveBeenNthCalledWith(1, "can_edit_student", { _user_id: "99999999-9999-4999-8999-999999999999", _student_id: student }); noProcessing();
});
it("does not process even when an errored permission response also contains true", async () => {
  api.rpc.mockResolvedValue({ data: true, error: { message: "PRIVATE database detail" } });
  await expect(register()).rejects.toThrow("couldn't confirm permission"); noProcessing();
});
it("keeps rejected permission requests private and does not retry them", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  api.rpc.mockRejectedValue(new Error("PRIVATE database detail"));
  await expect(register()).rejects.toThrow("couldn't confirm permission");
  expect(api.rpc).toHaveBeenCalledOnce(); expect(log).not.toHaveBeenCalled(); noProcessing(); log.mockRestore();
});
it.each([false, true])("requires edit access before stored-byte work as well (%s hash)", async hash => {
  api.rpc.mockResolvedValue({ data: false, error: null });
  await expect(register(hash ? { content_hash: "a".repeat(64) } : {})).rejects.toThrow("couldn't confirm permission"); noProcessing();
});
it.each([filename])("preserves canonical reviewed-text registration (%s)", async name => {
  await expect(register({ storage_path: `${student}/${name}` })).rejects.toThrow("couldn't confirm permission to add this document");
  expect(api.rpc).toHaveBeenNthCalledWith(1, "can_edit_student", { _user_id: "99999999-9999-4999-8999-999999999999", _student_id: student });
  expect(api.from).toHaveBeenCalledExactlyOnceWith("user_roles");
  expect(api.rpc.mock.invocationCallOrder[0]).toBeLessThan(api.from.mock.invocationCallOrder[0]);
  expect(api.pipeline).not.toHaveBeenCalled(); expect(api.sniff).not.toHaveBeenCalled(); expect(api.scan).not.toHaveBeenCalled();
});
it("preserves the protected upload gate before permission or storage work", async () => {
  api.gate.mockImplementation(() => { throw new Error("Uploads remain paused"); });
  await expect(register()).rejects.toThrow("Uploads remain paused"); expect(api.rpc).not.toHaveBeenCalled(); noProcessing();
});

it.each([registerDocument, assertCanUploadForStudent])("rejects departed viewer intent before any database work", async fn => {
  await expect((fn as any)({ data: { ...input, expected_viewer_id: "88888888-8888-4888-8888-888888888888" } })).rejects.toThrow("sign-in changed");
  expect(api.rpc).not.toHaveBeenCalled(); noProcessing();
});
it("retains authenticated ownership when viewer intent matches", async () => {
  await expect(register({ expected_viewer_id: "99999999-9999-4999-8999-999999999999" })).rejects.toThrow("couldn't confirm permission to add this document");
  expect(api.rpc).toHaveBeenNthCalledWith(1, "can_edit_student", { _user_id: "99999999-9999-4999-8999-999999999999", _student_id: student });
});
it.each([
  { edit: false, partner: false }, { edit: null, partner: false }, { edit: "true", partner: false },
  { edit: true, partner: true }, { edit: true, partner: null }, { edit: true, partner: "false" },
  { edit: true, partner: false, error: "can_edit_student" }, { edit: true, partner: false, error: "is_partner_only" },
])("fails closed on uncertain preflight permission responses (%j)", async test => {
  api.rpc.mockImplementation(async (name: string) => ({ data: name === "can_edit_student" ? test.edit : test.partner, error: name === test.error ? { message: "PRIVATE permission detail" } : null }));
  await expect((assertCanUploadForStudent as any)({ data: { student_id: student, expected_viewer_id: "99999999-9999-4999-8999-999999999999" } })).rejects.toThrow("couldn't confirm permission to upload"); noProcessing();
});
it("confirms preflight only with current edit access and explicit non-partner status", async () => {
  api.rpc.mockImplementation(async (name: string) => ({ data: name === "can_edit_student", error: null }));
  expect(await (assertCanUploadForStudent as any)({ data: { student_id: student, expected_viewer_id: "99999999-9999-4999-8999-999999999999" } })).toEqual({ ok: true, duplicate: false });
  expect(api.rpc).toHaveBeenNthCalledWith(1, "can_edit_student", { _user_id: "99999999-9999-4999-8999-999999999999", _student_id: student });
  expect(api.rpc).toHaveBeenNthCalledWith(2, "is_partner_only", { _user_id: "99999999-9999-4999-8999-999999999999" }); noProcessing();
});
it("does not leak or retry a rejected preflight request", async () => {
  api.rpc.mockRejectedValue(new Error("PRIVATE permission detail"));
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  await expect((assertCanUploadForStudent as any)({ data: { student_id: student } })).rejects.toThrow("couldn't confirm permission to upload");
  expect(api.rpc).toHaveBeenCalledOnce(); expect(log).not.toHaveBeenCalled(); noProcessing(); log.mockRestore();
});

it("runs verified duplicate discovery only after both current permission checks", async () => {
  api.rpc.mockImplementation(async (name: string) => ({ data: name === "can_edit_student", error: null })); api.duplicate.mockResolvedValue(true);
  expect(await (assertCanUploadForStudent as any)({ data: { student_id: student, expected_viewer_id: "99999999-9999-4999-8999-999999999999", content_hash: "a".repeat(64) } })).toEqual({ ok: true, duplicate: true });
  expect(api.duplicate).toHaveBeenCalledExactlyOnceWith(api.context.supabase, "99999999-9999-4999-8999-999999999999", student, "a".repeat(64));
  expect(api.rpc.mock.invocationCallOrder[1]).toBeLessThan(api.duplicate.mock.invocationCallOrder[0]);
});
it("does not inspect duplicate candidates after permission denial", async () => {
  api.rpc.mockResolvedValue({ data: false, error: null });
  await expect((assertCanUploadForStudent as any)({ data: { student_id: student, content_hash: "a".repeat(64) } })).rejects.toThrow("couldn't confirm permission");
  expect(api.duplicate).not.toHaveBeenCalled();
});

it.each([reserveDocumentUpload,recoverDocumentUpload])("new reservation/recovery endpoints retain the upload and viewer gates",async fn=>{
  const data={...input,attempt_id:attempt,review_context_sha256:"b".repeat(64),expected_viewer_id:"88888888-8888-4888-8888-888888888888"};
  await expect((fn as any)({data})).rejects.toThrow("sign-in changed");expect(api.rpc).not.toHaveBeenCalled();
  api.gate.mockImplementation(()=>{throw new Error("Uploads remain paused");});await expect((fn as any)({data:{...data,expected_viewer_id:"99999999-9999-4999-8999-999999999999"}})).rejects.toThrow("Uploads remain paused");expect(api.rpc).not.toHaveBeenCalled();
});


it.each([undefined,"", "invalid"])("requires loaded viewer identity at registration before any work (%s)",async expected_viewer_id=>{
 await expect(register({expected_viewer_id})).rejects.toThrow();expect(api.rpc).not.toHaveBeenCalled();noProcessing();
});
it.each([undefined,0,1.5,21*1024*1024])("rejects unsupported registration size before any work (%s)",async size_bytes=>{
 await expect(register({size_bytes})).rejects.toThrow();expect(api.rpc).not.toHaveBeenCalled();noProcessing();
});


it("interrupted recovery requires the current loaded viewer and upload gate before metadata reads",async()=>{
 const data={student_id:student,attempt_id:attempt,expected_viewer_id:"88888888-8888-4888-8888-888888888888"};
 await expect((recoverInterruptedDocumentUpload as any)({data})).rejects.toThrow("sign-in changed");expect(api.from).not.toHaveBeenCalled();expect(api.rpc).not.toHaveBeenCalled();
 api.gate.mockImplementation(()=>{throw Error("Uploads remain paused");});await expect((recoverInterruptedDocumentUpload as any)({data:{...data,expected_viewer_id:"99999999-9999-4999-8999-999999999999"}})).rejects.toThrow("Uploads remain paused");expect(api.from).not.toHaveBeenCalled();expect(api.rpc).not.toHaveBeenCalled();
});

it.each(["private", "family", "student"])("rejects cached %s registration before permission, storage or provider work", async visibility => {
  await expect(register({ visibility })).rejects.toThrow();
  expect(api.rpc).not.toHaveBeenCalled(); noProcessing();
});

const controlData = { schema: "document-operation-drain-v1", revision: 5, paused: false };
it.each([
  { data: { ...controlData, paused: true }, error: null },
  { data: null, error: null },
  { data: { ...controlData, revision: 0 }, error: null },
  { data: { ...controlData, paused: "false" }, error: null },
  { data: { ...controlData, schema: "unknown" }, error: null },
  { data: controlData, error: "Private error" },
])("closes new uploads and retries without exposing control data for %j", async result => {
  api.control.mockResolvedValue(result);
  const data = { expected_viewer_id: api.context.userId };
  expect(await (checkDocumentIntake as any)({data})).toBe(false);
  expect(await (assertCanUploadForStudent as any)({data: {...data, student_id: student}})).toEqual({ok:false,paused:true});
  noProcessing();
});
it("only returns the current availability flag to the expected viewer", async () => {
  const data = { expected_viewer_id: api.context.userId };
  await expect((checkDocumentIntake as any)({data:{expected_viewer_id:other}})).rejects.toThrow();
  expect(api.control).not.toHaveBeenCalled();
  api.control.mockResolvedValueOnce({data:{...controlData, by_kind: ["private"]},error:null});
  expect(await (checkDocumentIntake as any)({data})).toBe(true);
  expect(api.control).toHaveBeenCalledWith("inspect_document_operation_drain");
  api.control.mockRejectedValueOnce(new Error("private network error"));
  expect(await (checkDocumentIntake as any)({data})).toBe(false);
  noProcessing();
});

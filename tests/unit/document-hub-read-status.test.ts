import { expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    middleware: () => ({
      handler: (fn: (arg: unknown) => unknown) => () => fn({ context: { supabase: db } }),
    }),
  }),
}));
import { listAllDocuments } from "../../src/lib/cross-docs.functions";

const doc = { id: "fictional", title: "Reference", parsed_summary: null };
function respond(files: unknown[], statuses: unknown[], failure?: string) {
  db.from.mockReset().mockImplementation((table: string) => {
    const read = async () => ({
      data: table === failure ? null : table === "documents" ? files : statuses,
      error: table === failure ? new Error("private metadata") : null,
    });
    return { select: () => ({ order: () => ({ limit: read }), in: read }) };
  });
}

it.each(["documents", "document_extractions"])("does not mislabel a failed %s lookup", async (table) => {
  respond([doc], [], table);
  await expect(listAllDocuments()).rejects.toThrow(
    table === "documents" ? "Unable to load documents." : "Unable to load document review status.",
  );
});
it("keeps an empty authorized list separate from an error", async () => {
  respond([], []);
  expect(await listAllDocuments()).toEqual({ documents: [] });
  expect(db.from).toHaveBeenCalledOnce();
});
it.each([
  [null, "uploaded"], ["needs_review", "ai_extracted"], ["in_review", "in_review"], ["complete", "linked"],
])("keeps the correct status for a successful %s lookup", async (status, expected) => {
  respond([doc], status ? [{ document_id: doc.id, status }] : []);
  const { documents } = await listAllDocuments();
  expect(documents[0].review_status).toBe(expected);
});

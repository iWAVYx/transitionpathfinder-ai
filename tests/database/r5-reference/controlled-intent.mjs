import { toJSONAsync } from "seroval";
import { documentUploadReviewHash } from "../../../src/lib/document-upload-intent.ts";
import { documentUploadFingerprint } from "../../../src/lib/document-upload-fingerprint.ts";

export const sample =
  "Fictional transition plan for practice only. Uses a picture checklist to pack supplies for the school store. Practise the bus route with a travel coach before going alone.";
const backend = "https://qgrertkqbwanerqqemph.supabase.co";
const guid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const need = (valid) => {
  if (!valid) throw Error("Stop and reconcile the controlled upload.");
};
const encode = async (data) => JSON.stringify(await toJSONAsync({ data }));
export async function controlledIntent(actor, student, deadline, clock = Date.now) {
  const start = clock();
  need(
    guid.test(actor) &&
      guid.test(student) &&
      actor !== student &&
      Number.isSafeInteger(deadline) &&
      deadline > start &&
      deadline <= start + 600000,
  );
  const blob = new Blob([sample], { type: "text/plain" });
  const digest = await documentUploadFingerprint(blob);
  let stage = "reserve",
    binding,
    expected;
  const once = async (from, to, check) => {
    const prior = stage;
    const token = Symbol();
    stage = token;
    need(prior === from && clock() >= start && clock() < deadline);
    const result = await check();
    need(stage === token && clock() >= start && clock() < deadline);
    stage = to;
    return result;
  };
  return {
    reserve(raw) {
      return once("reserve", "file", async () => {
        need(typeof raw === "string" && raw.length <= 4096);
        const fields = JSON.parse(raw).t.p.v[0].p;
        const attempt = fields.v[fields.k.indexOf("attempt_id")].s;
        need(guid.test(attempt) && attempt !== actor && attempt !== student);
        const data = {
          student_id: student,
          expected_viewer_id: actor,
          title: "Fictional Transition Plan",
          mime_type: blob.type,
          size_bytes: blob.size,
          doc_type: "transition-plan",
          visibility: "team",
          school_year: undefined,
          meeting_date: undefined,
          review_date: undefined,
          annual_review_date: undefined,
          reevaluation_date: undefined,
          notes: undefined,
          source: undefined,
          consent_acknowledged: true,
          content_hash: digest,
          attempt_id: attempt,
        };
        need(raw === (await encode(data)));
        const path = student + "/" + attempt + "-privacy-safe-document.txt";
        const review = await documentUploadReviewHash(actor, data);
        expected = await encode({
          ...data,
          storage_path: path,
          upload_attempt_id: attempt,
          upload_review_context_sha256: review,
        });
        binding = Object.freeze({ attempt, review, path, digest });
        return binding;
      });
    },
    file(request) {
      return once("file", "register", async () => {
        need(
          request.method === "POST" &&
            request.url === backend + "/storage/v1/object/student-documents/" + binding.path &&
            request.headers.get("x-upsert") === "false",
        );
        const form = await request.formData();
        const files = [...form.values()].filter((x) => typeof x !== "string");
        need(
          files.length === 1 &&
            files[0].type === blob.type &&
            files[0].size === blob.size &&
            (await documentUploadFingerprint(files[0])) === digest,
        );
      });
    },
    register(raw) {
      return once("register", "sent", async () => {
        need(expected === raw);
      });
    },
    sent: () => stage === "sent",
  };
}

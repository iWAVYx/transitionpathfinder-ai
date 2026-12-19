import { toJSONAsync } from "seroval";
import { documentUploadReviewHash } from "../../../src/lib/document-upload-intent.ts";
const guid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const digest = "a8f2d76ef2539b5a780da339e51d770bc7571bc338cd7b41c728112b030aa372";
const refuse = () => {
  throw Error("Unconfirmed staging upload. Stop and reconcile.");
};
export function singleReview(actor, student) {
  if (!guid.test(actor) || !guid.test(student) || actor === student) refuse();
  let used = false;
  return async (raw) => {
    if (used) refuse();
    used = true;
    if (typeof raw !== "string" || raw.length > 4096) refuse();
    let attempt;
    try {
      const fields = JSON.parse(raw).t.p.v[0].p;
      attempt = fields.v[fields.k.indexOf("attempt_id")].s;
    } catch {
      refuse();
    }
    if (typeof attempt !== "string" || !guid.test(attempt) || [actor, student].includes(attempt))
      refuse();
    const data = {
      student_id: student,
      expected_viewer_id: actor,
      title: "QA Document Reference",
      mime_type: "text/plain",
      size_bytes: 135,
      doc_type: "other",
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
    if (raw !== JSON.stringify(await toJSONAsync({ data }))) refuse();
    return Object.freeze({
      attempt,
      review: await documentUploadReviewHash(actor, data),
      path: student + "/" + attempt + "-privacy-safe-document.txt",
    });
  };
}

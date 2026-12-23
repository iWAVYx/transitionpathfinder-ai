import { resolveRegistered } from "./resolve-registered.mjs";
// Read-only check for the one isolated, synthetic, registered file before worker dispatch.
// The caller must first verify the reviewed publication pair and queued receipt.
import { createHash } from "node:crypto";
const base = "https://qgrertkqbwanerqqemph.supabase.co";
const hash = (b) => createHash("sha256").update(b).digest("hex");
const expect = (ok) => {
  if (!ok) throw Error("Registered file access unconfirmed");
};
export const roles = [
  "parent",
  "educator",
  "student",
  "schooladmin",
  "districtadmin",
  "partner",
  "owner",
];
const uuid = (s) =>
  typeof s === "string" &&
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(s);
export async function checkRegistered(options, pins) {
  return checkReader(options, pins, resolveRegistered);
}
export async function checkReader(
  { request, password, key, progress = () => {}, stage = () => {}, verifyEmptyRelated = false },
  pins,
  resolve,
) {
  expect(key && password);
  let h, doc, job, name, familyHeaders;
  const send = (route, options) =>
    request(base + route, {
      ...options,
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
  const actors = new Set();
  for (const role of roles) {
    const allowed = role === "parent",
      email = "e2e." + role + "@staging.transitionforwardct.test";
    stage(role + " sign-in");
    const auth = await send("/auth/v1/token?grant_type=password", {
      method: "POST",
      headers: { apikey: key, "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    expect(auth.status === 200);
    const session = await auth.json();
    expect(
      session.user.email === email &&
        uuid(session.user.id) &&
        !actors.has(session.user.id) &&
        session.access_token,
    );
    actors.add(session.user.id);
    const headers = { apikey: key, Authorization: "Bearer " + session.access_token };
    if (allowed) {
      stage("registered sample selection");
      familyHeaders = headers;
      ({
        held: h,
        doc,
        job,
      } = await resolve(session.user.id, (route) => send(route, { headers }), pins));
      name = h.student + "/" + h.attempt + "-privacy-safe-document.txt";
    }
    expect((session.user.id === h.actor) === allowed);
    for (const [table, id] of [
      ["students", h.student],
      ["document_upload_attempts", h.attempt],
      ["documents", doc],
      ["ai_jobs", job],
    ]) {
      stage(role + " " + table);
      const res = await send("/rest/v1/" + table + "?select=id&id=eq." + id, { headers });
      expect(res.status === 200);
      const rows = await res.json();
      expect(
        Array.isArray(rows) && rows.length === Number(allowed) && (!allowed || rows[0].id === id),
      );
    }
    for (const table of verifyEmptyRelated
      ? ["document_permissions", "document_extractions"]
      : []) {
      stage(role + " " + table);
      const response = await send(
        "/rest/v1/" + table + "?select=id&document_id=eq." + doc + "&limit=1",
        { headers },
      );
      expect(response.status === 200);
      const rows = await response.json();
      expect(Array.isArray(rows) && rows.length === 0);
    }
    stage(role + " registration receipt");
    const rec = await send("/rest/v1/rpc/read_document_upload_recovery", {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ _attempt_id: h.attempt, _review_context_sha256: h.review }),
    });
    const r = await rec.json();
    if (allowed) {
      const a = r.registration;
      expect(
        rec.status === 200 &&
          r.schema === "document-upload-recovery-v1" &&
          r.state === "registered" &&
          r.attempt_id === h.attempt &&
          r.actor_id === h.actor &&
          r.student_id === h.student &&
          r.metadata === null,
      );
      expect(
        a.schema === "document-upload-registration-v1" &&
          a.attempt_id === h.attempt &&
          a.document_id === doc &&
          a.actor_id === h.actor &&
          a.student_id === h.student &&
          a.storage_path === name &&
          a.scan_status === "clean" &&
          a.review_status === "pending_review" &&
          a.archived_at === null &&
          a.deleted_at === null,
      );
    } else expect(rec.status === 403 && r.code === "42501" && !r.registration && !r.metadata);
    const info = "/storage/v1/object/info/student-documents/" + name;
    const file = "/storage/v1/object/student-documents/" + name;
    for (const route of allowed ? [info, file, info] : [info, file]) {
      stage(role + (route === info ? " metadata" : " file access"));
      const res = await send(route, { headers });
      if (!allowed) {
        if (![400, 403, 404].includes(res.status)) {
          await res.body?.cancel();
          throw Error("File denial unconfirmed");
        }
        const denied = await res.json();
        expect(
          !denied.id &&
            !denied.version &&
            !denied.name &&
            !denied.metadata &&
            !denied.data &&
            /not found|does not exist|access denied|unauthorized|forbidden/i.test(
              [denied.error, denied.message, denied.code].join(" "),
            ),
        );
      } else if (route === info) {
        expect(res.status === 200);
        const o = await res.json();
        expect(
          o.id === h.object &&
            o.version === h.version &&
            o.size === 135 &&
            o.name === name &&
            (o.bucket_id ?? o.bucketId) === "student-documents",
        );
      } else {
        expect(
          res.status === 200 && res.headers.get("content-type")?.split(";")[0] === "text/plain",
        );
        const bytes = Buffer.from(await res.arrayBuffer());
        expect(
          bytes.length === 135 &&
            hash(bytes) === "a8f2d76ef2539b5a780da339e51d770bc7571bc338cd7b41c728112b030aa372",
        );
      }
    }
    progress(role);
  }
  stage("final job state");
  const last = await resolve(h.actor, (route) => send(route, { headers: familyHeaders }), pins);
  expect(last.job === job && last.doc === doc);
  return actors.size;
}

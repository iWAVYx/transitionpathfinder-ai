import { base, ref, checkSites } from "./boundary.mjs";
import { confirmWorker, stagingHeaders } from "../worker-identity.mjs";
import { resolveRegistered } from "../resolve-registered.mjs";
import { checkReader } from "../registered-reader.mjs";
import { digest, uuid } from "../gate.mjs";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
const pin = "e2f7610bd66d32ba303d09983b4e9f3fcfb81329ce4769e39a5cf8f51c1948e3";
const guards = "0269f2ccd79ace97196506f1af6a98c0";
const sha = (v) => createHash("sha256").update(v).digest("hex");
const verify = (ok) => {
  if (!ok) throw Error("Summary check refused");
};
const sql = (file) =>
  readFileSync(new URL(file, import.meta.url), "utf8")
    .trim()
    .replace(/;$/, "");
const drain = sql("../drain.sql");
const storage = sql("../../r3-window/check.sql.review")
  .split("SET LOCAL search_path=pg_catalog;")[1]
  .split("ROLLBACK")[0];
const proof = sql("result-proof.sql");
const email = "e2e.parent@staging.transitionforwardct.test";
export function permitted(env, p, cleanup = false, now = Date.now()) {
  verify(
    env.GITHUB_ACTIONS === "true" &&
      env.GITHUB_REPOSITORY === "iWAVYx/transitionpathfinder-ai" &&
      env.GITHUB_REF === "refs/heads/codex/ppt-output-quality-print" &&
      env.GITHUB_EVENT_NAME === "push" &&
      env.GITHUB_RUN_ATTEMPT === "1" &&
      env.BACKEND === base &&
      p.project === ref &&
      p.mode === "single-summary" &&
      p.job === pin &&
      p.guards === guards &&
      p.worker === "c71d4b7ea855b5c827dc6da737c57392608b483bcb045a71cfbc87699b12e905" &&
      Number.isSafeInteger(p.until) &&
      (cleanup || (p.until > now + 120000 && p.until <= now + 3600000)),
  );
}
export function checkCompleted(options, pins) {
  return checkReader(options, pins, (actor, read, ids) =>
    resolveRegistered(actor, read, ids, ids === undefined ? pin : ids[2]),
  );
}
const tx =
  "BEGIN;SET LOCAL search_path=pg_catalog;SET LOCAL lock_timeout='3s';SET LOCAL statement_timeout='10s';SET LOCAL idle_in_transaction_session_timeout='15s';";
const guardTable = "public.document_summary_operation_bindings";
const rule = "tf211_one_reference";
const swap = (expr) =>
  "ALTER TABLE " +
  guardTable +
  " DROP CONSTRAINT " +
  rule +
  ", ADD CONSTRAINT " +
  rule +
  " CHECK ((" +
  expr +
  ") IS TRUE) NOT VALID";
const state = async (db) => {
  const { rows } = await db.query(`select paused,revision::int rev,
 (select id from public.profiles where email='e2e.owner@staging.transitionforwardct.test') operator,
 (select md5(string_agg(pg_get_constraintdef(oid),',' order by oid)) from pg_constraint where conname='tf211_one_reference' and not convalidated) guards
 from public.document_operation_control where singleton and current_user='postgres' and session_user='postgres' and not (select rolsuper from pg_roles where rolname=current_user) for update`);
  verify(rows.length === 1);
  return rows[0];
};
async function change(db, s, paused) {
  const { rows } = await db.query(
    "select public.set_document_operation_pause($1,$2,$3,$4) as changed",
    [uuid(s.operator), s.rev, paused, paused ? "maintenance" : "resume"],
  );
  verify(rows[0].changed.revision === s.rev + 1 && rows[0].changed.paused === paused);
}
async function transaction(db, fn) {
  try {
    await db.query(tx);
    await fn();
    await db.query("COMMIT");
  } catch (e) {
    await db.query("ROLLBACK");
    throw e;
  }
}
export async function restore(db) {
  await transaction(db, async () => {
    const s = await state(db);
    if (!s.paused) {
      verify(s.rev === 4);
      const { rows } = await db.query(
        "select pg_get_constraintdef(oid) def from pg_constraint where conname=$1 and conrelid='public.document_summary_operation_bindings'::regclass and not convalidated",
        [rule],
      );
      verify(rows.length === 1 && rows[0].def.includes(pin));
      await change(db, s, true);
      await db.query(swap("false"));
    }
  });
  // A failed comparison must never roll back a restored pause.
  await transaction(db, async () => {
    const after = await state(db);
    verify(after.paused && [3, 5].includes(after.rev) && after.guards === guards);
  });
  await db.query("BEGIN READ ONLY; SET LOCAL search_path=pg_catalog;" + storage + "ROLLBACK;");
}
export function allow(h, end) {
  [h.actor, h.student, h.attempt, h.doc, h.job, h.object].forEach(uuid);
  verify(
    /^[0-9a-f]{64}$/.test(h.review) &&
      /^[a-zA-Z0-9._-]{1,128}$/.test(h.version) &&
      h.path === h.student + "/" + h.attempt + "-privacy-safe-document.txt",
  );
  return swap(
    `actor_id='${h.actor}' and student_id='${h.student}' and document_id='${h.doc}' and job_id='${h.job}' and object_id='${h.object}' and object_version='${h.version}' and storage_path='${h.path}' and content_sha256='${digest}' and claim_attempt=1 and claim_at<timestamptz '${new Date(end).toISOString()}' and encode(sha256(convert_to(actor_id::text||'|'||student_id::text||'|${h.attempt}|${h.review}|'||object_id::text||'|'||object_version||'|'||document_id::text||'|'||job_id::text,'UTF8')),'hex')='${pin}'`,
  );
}
const coords = (h) => [
  h.actor,
  h.student,
  h.attempt,
  h.doc,
  h.object,
  h.version,
  h.job,
  digest,
  h.review,
  h.path,
  pin,
];
export const before = `select 1 from public.document_registration_completion_receipts r
join public.ai_jobs j on j.id=r.summary_job_id
join public.documents d on d.id=r.document_id and d.student_id=r.student_id and d.uploaded_by=r.actor_id
join public.students s on s.id=r.student_id and s.owner_id=r.actor_id
join storage.objects o on o.id=r.object_id and o.version=r.object_version and o.name=r.storage_path and o.bucket_id='student-documents' and o.owner_id=r.actor_id::text
where r.actor_id=$1 and r.student_id=$2 and r.attempt_id=$3 and r.document_id=$4 and r.object_id=$5 and r.object_version=$6 and r.summary_job_id=$7 and r.content_sha256=$8 and r.review_context_sha256=$9 and r.storage_path=$10
and encode(sha256(convert_to(concat_ws('|',r.actor_id,r.student_id,r.attempt_id,r.review_context_sha256,r.object_id,r.object_version,r.document_id,j.id),'UTF8')),'hex')=$11
and r.disposition='clean_queued' and j.job_type='document_summary' and j.status='queued' and j.locked_at is null and j.attempts=0 and j.result_payload is null and j.student_id=s.id and j.triggered_by_user_id=s.owner_id
and j.input_source=jsonb_build_object('document_id',d.id,'storage_path',o.name)
and d.scan_status='clean' and d.review_status='pending_review' and d.archived_at is null and d.deleted_at is null and d.content_hash=r.content_sha256 and d.storage_object_id=o.id and d.storage_object_version=o.version and d.storage_path=o.name
and not exists(select from public.student_relationships where student_id=s.id)
and not exists(select from public.student_collaborators where student_id=s.id)
and not exists(select from public.student_team_members where student_id=s.id)
and (select count(*)=1 and bool_and(guardian_user_id=$1) from public.student_guardians where student_id=s.id)
and not exists(select from public.document_pipeline_runs where document_id=d.id and stage='extract')
and not exists(select from public.feed_events where ref_id=j.id)
and not exists(select from public.notifications where related_record_id=j.id)
and not exists(select from cron.job where active) and not exists(select from net.http_request_queue)
and (select count(*)=1 from public.ai_jobs where job_type='document_summary')
and (select md5(string_agg(version,',' order by version collate "C")) from supabase_migrations.schema_migrations)='bbf1474ccb53474737974d6fe84de32d'
and (select paused and remaining=1 and queued=1 and unfinished_jobs=1 from (${drain}) inv)`;
export async function open(db, h, end) {
  await transaction(db, async () => {
    const s = await state(db);
    verify(s.rev === 3 && s.paused && s.guards === guards);
    await db.query(storage);
    verify((await db.query(before, coords(h))).rows.length === 1);
    verify(end > Date.now() + 15000 && end <= Date.now() + 45000);
    await db.query(allow(h, end));
    await change(db, s, false);
  });
}

export async function once({ start, close, request, claimed, end, job, stage }) {
  let response;
  try {
    await start();
    verify(Date.now() + 10000 < end);
    stage("single worker request");
    response = request()
      .then(async (r) => {
        if (r.status !== 200) return false;
        const b = await r.json();
        return (
          b.count === 1 &&
          Array.isArray(b.processed) &&
          b.processed.length === 1 &&
          b.processed[0]?.id === job &&
          b.processed[0].ok === true
        );
      })
      .catch(() => false);
    while (Date.now() < end) {
      if (await claimed()) break;
      if (await Promise.race([response.then(() => true), sleep(250, false)])) break;
    }
  } finally {
    stage("restoring restrictions");
    await close();
    stage("restrictions restored");
  }
  verify(await response);
}
export const activity = `select 1 where
(select count(*)=1 and bool_and(student_id=$1 and actor_id=$2 and kind='ai.document_summary.completed' and ref_table='ai_jobs') from public.feed_events where ref_id=$3)
and (select count(*)=1 and bool_and(user_id=$2 and related_student_id=$1 and notification_type='ai_job_complete' and related_record_type='ai_jobs') from public.notifications where related_record_id=$3)
and (select count(*)=2 and count(distinct status)=2 and bool_and(status in ('running','succeeded') and student_id=$1 and attempt=1 and prompt_version='verified-document-summary-v1') from public.document_pipeline_runs where document_id=$4 and stage='extract')
and not exists(select from net.http_request_queue)
and not exists(select from public.email_notifications)
and (select paused and drained and remaining=0 from (${drain}) inv)`;
export async function run({ db, env, permit, stage }) {
  permitted(env, permit);
  const send = (url, opts = {}) =>
    fetch(url, {
      ...opts,
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
  stage("staging identity");
  await checkSites(send, permit);
  const auth = await send(base + "/auth/v1/token?grant_type=password", {
    method: "POST",
    headers: { apikey: env.PUBLIC_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: env.QA_PASSWORD }),
  });
  verify(auth.status === 200);
  const session = await auth.json();
  verify(session.user?.email === email && session.access_token);
  const headers = { apikey: env.PUBLIC_KEY, Authorization: "Bearer " + session.access_token };
  stage("registered source");
  const { held, job, doc } = await resolveRegistered(session.user.id, (path) =>
    send(base + path, { headers }),
  );
  const h = {
    ...held,
    job,
    doc,
    path: held.student + "/" + held.attempt + "-privacy-safe-document.txt",
  };
  verify(
    sha([h.actor, h.student, h.attempt, h.review, h.object, h.version, doc, job].join("|")) === pin,
  );
  stage("worker GET");
  verify((await confirmWorker(env.WORKER_TOKEN, fetch, session.access_token)) === "confirmed");
  const workerHeaders = {
    ...stagingHeaders(env.WORKER_TOKEN, session.access_token),
    "X-Document-Summary-Job": job,
  };
  permitted(env, permit);
  const end = Date.now() + 40000;
  stage("temporary first claim");
  await once({
    stage,
    end,
    job,
    start: () => open(db, h, end),
    close: () => restore(db),
    request: () =>
      fetch(base + "/functions/v1/ai-job-processor", {
        method: "POST",
        headers: workerHeaders,
        redirect: "error",
        signal: AbortSignal.timeout(110000),
      }),
    claimed: async () =>
      (await db.query("select 1 from public.ai_jobs where id=$1 and attempts=1", [job]))
        .rowCount === 1,
  });
  stage("result receipt");
  const verifyEnd = async () => {
    verify((await db.query(proof, coords(h))).rows[0].verified === 1);
    verify((await db.query(activity, [h.student, h.actor, job, doc])).rowCount === 1);
  };
  await verifyEnd();
  stage("completed summary privacy");
  verify(
    (await checkCompleted({
      request: fetch,
      key: env.PUBLIC_KEY,
      password: env.QA_PASSWORD,
      stage,
      progress: (role) => console.log(role + " verified"),
    })) === 7,
  );
  await verifyEnd();
  await checkSites(send, permit);
}

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { confirmWorker } from "../worker-identity.mjs";
import { oneRecovery } from "./recover.mjs";

export const ref = "qgrertkqbwanerqqemph";
export const base = "https://" + ref + ".supabase.co";
export const sites = [
  "transitionforward-staging.caysi101.workers.dev",
  "gentle-forward-reach.lovable.app",
];
const email = "e2e.parent@staging.transitionforwardct.test";
const expectedSource = "6360642d69bdba6fde28823e7dbcece558be852c348d2cf9eba3426cef8c83ee";
const pin = "c378a491141e7de8fd3fdcd5eca8733250fe8a2049c3a44ab866feaf0fac39dd";
const sha = (value) => createHash("sha256").update(value).digest("hex");
const requireMatch = (ok) => {
  if (!ok) throw Error("Recovery prerequisite not confirmed");
};
const dir = "tests/database/r5-reference/";
const holds = readFileSync("tests/database/r3-window/check.sql.review", "utf8")
  .split("SET LOCAL search_path=pg_catalog;")[1]
  .split("ROLLBACK;")[0];
const drain = readFileSync(dir + "drain.sql", "utf8")
  .trim()
  .replace(/;$/, "");
requireMatch(holds.includes("tf211_hold_insert") && holds.includes("tf211_hold_delete"));

// Repository revisions are independent from the build label reported by Lovable.
function approvedRelease(p) {
  return (
    p.cloudflare === "a855062ad716fa42405869eadbf63cb475412e60" &&
    p.lovable === "7d659065c6419007d2f431f87fa01707f3b37f9c" &&
    p.source === expectedSource &&
    (p.lovableBuild === p.lovable || p.lovableBuild === "dev")
  );
}

export function permitted(env, p, now = Date.now()) {
  requireMatch(
    env.GITHUB_ACTIONS === "true" &&
      env.GITHUB_REPOSITORY === "iWAVYx/transitionpathfinder-ai" &&
      env.GITHUB_REF === "refs/heads/codex/ppt-output-quality-print" &&
      env.GITHUB_EVENT_NAME === "push" &&
      env.GITHUB_RUN_ATTEMPT === "1" &&
      env.BACKEND === base &&
      p.project === ref &&
      approvedRelease(p) &&
      p.worker === "c71d4b7ea855b5c827dc6da737c57392608b483bcb045a71cfbc87699b12e905" &&
      p.mode === "one-scan-register-only" &&
      /^[0-9a-f]{64}$/.test(p.receipt) &&
      /^[0-9a-f]{32}$/.test(p.guards) &&
      Number.isSafeInteger(p.until) &&
      now < p.until &&
      p.until <= now + 3600000,
  );
  return Math.min(p.until, now + 600000);
}
export async function checkSites(send, p) {
  requireMatch(approvedRelease(p));
  for (const [i, host] of sites.entries()) {
    const res = await send("https://" + host + "/api/public/env-health");
    requireMatch(res.status === 200);
    const h = await res.json();
    requireMatch(
      h.hostname === host &&
        h.git_commit_sha === [p.cloudflare, p.lovableBuild][i] &&
        h.runtime_source_fingerprint_schema === "transitionforward-runtime-source-v1" &&
        h.runtime_source_fingerprint_algorithm === "sha256" &&
        h.ai_gateway_configured === (i === 1) &&
        h.ai_runtime === (i === 1 ? "lovable-managed" : "unconfigured") &&
        h.stripe_public_mode === "sandbox" &&
        h.stripe_server_mode === "sandbox" &&
        h.runtime_source_fingerprint === expectedSource &&
        h.runtime_source_file_count === 1283 &&
        h.supabase_project_ref === ref &&
        h.is_staging_target === true &&
        h.is_production_target === false &&
        h.is_production_hostname === false &&
        h.is_production_project === false &&
        h.app_env === "staging" &&
        h.vite_app_env === "staging" &&
        h.stripe_mode === "sandbox" &&
        h.stripe_livemode === false &&
        h.isolation?.ok === true &&
        Array.isArray(h.isolation.errors) &&
        h.isolation.errors.length === 0,
    );
  }
}
export async function snapshot(db, p) {
  const { rows } = await db.query(
    `select u.id attempt,u.actor_id actor,u.student_id student,u.review_context_sha256 review,
 u.storage_path path,u.claimed_content_sha256 hash,o.id object,o.version,l.operation_id operation,l.receipt_id receipt,
 encode(sha256(convert_to(jsonb_build_array(to_jsonb(u),to_jsonb(l),to_jsonb(r),to_jsonb(b),o.id,o.version,o.updated_at,o.metadata)::text,'UTF8')),'hex') fingerprint,
 (select md5(string_agg(pg_get_constraintdef(oid),',' order by oid)) from pg_constraint where conname='tf211_one_reference') guards
 from public.document_upload_attempts u join public.document_upload_operation_bindings b on b.attempt_id=u.id
 join public.document_operation_leases l on l.operation_id=b.operation_id
 join public.document_capacity_reservations r on r.operation_id=l.operation_id
 join storage.objects o on o.id=b.claimed_object_id and o.version=b.claimed_object_version
 join public.students s on s.id=u.student_id and s.owner_id=u.actor_id
 join public.profiles a on a.id=u.actor_id and a.primary_role='parent' and a.email=$1
 where current_user='postgres' and session_user='postgres' and not(select rolsuper from pg_roles where rolname=current_user)
 and s.first_name='QA Document Reference' and s.last_name='Synthetic' and s.student_user_id is null
 and not exists(select from public.student_relationships where student_id=s.id)
 and not exists(select from public.student_collaborators where student_id=s.id)
 and not exists(select from public.student_team_members where student_id=s.id)
 and (select count(*)=1 and bool_and(guardian_user_id=s.owner_id) from public.student_guardians where student_id=s.id)
 and o.bucket_id='student-documents' and o.owner_id=u.actor_id::text and o.name=u.storage_path
 and o.metadata->>'size'='135' and o.metadata->>'mimetype'='text/plain'
 and l.state='needs_review' and l.receipt_id is not null and u.state='reserved' and r.reserved_units=2
 and (select count(*)=1 from public.document_upload_attempts) and (select count(*)=1 from public.document_operation_leases)
 and (select count(*)=1 from public.document_capacity_reservations)
 and (select count(*)=1 from storage.objects where bucket_id='student-documents')
 and not exists(select from public.documents) and not exists(select from public.ai_jobs where job_type='document_summary')
 and not exists(select from public.document_pipeline_runs) and not exists(select from public.document_text_extraction_capacity)
 and not exists(select from public.document_operation_reconciliation_reviews)
 and not exists(select from cron.job where active) and not exists(select from net.http_request_queue)
 and (select paused and revision=3 from public.document_operation_control where singleton)
 and (select md5(string_agg(version,',' order by version collate "C")) from supabase_migrations.schema_migrations)='bbf1474ccb53474737974d6fe84de32d'
 and not exists(select from pg_trigger where tgrelid='public.audit_log'::regclass and not tgisinternal and tgenabled<>'D')
 and not exists(select from pg_trigger t join pg_proc fn on fn.oid=t.tgfoid where t.tgrelid in ('public.documents'::regclass,'public.document_operation_leases'::regclass,'public.document_upload_attempts'::regclass,'public.ai_jobs'::regclass) and not t.tgisinternal and fn.prosrc ~* '(net[.]http|http_request|webhook)')`,
    [email],
  );
  requireMatch(rows.length === 1);
  const h = rows[0];
  requireMatch(
    h.fingerprint === p.receipt &&
      h.guards === p.guards &&
      sha([h.actor, h.student, h.attempt, h.review, h.object, h.version].join("|")) === pin,
  );
  return { ...h, pin, project: ref, revision: 3 };
}
// One minimal dispatch record per original attempt.
// Unique primary key arbitrates concurrent runners, including after a lost reply.
export async function mark(db, h) {
  const hex = sha("tf211/staging/registration-scan/v1/" + h.attempt);
  const id = [
    hex.slice(0, 8),
    hex.slice(8, 12),
    "4" + hex.slice(13, 16),
    "8" + hex.slice(17, 20),
    hex.slice(20, 32),
  ].join("-");
  const result = await db.query(
    `insert into public.audit_log(id,action,entity_type)
 values($1,'document_recovery_scan_reserved','document_upload_attempt')
 on conflict(id) do nothing returning id`,
    [id],
  );
  return result.rowCount === 1 && result.rows[0]?.id === id;
}
export async function run({ env, permit, db, scan, request = fetch, stage = () => {} }) {
  const deadline = permitted(env, permit);
  const send = (url, options = {}) =>
    request(url, {
      ...options,
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
  stage("sites");
  await checkSites(send, permit);
  stage("inventory");
  const verifyHolds = () =>
    db.query("BEGIN READ ONLY; SET LOCAL search_path=pg_catalog;" + holds + "ROLLBACK;");
  await verifyHolds();
  const held = { ...(await snapshot(db, permit)), deadline };
  stage("authenticated reader");
  const auth = await send(base + "/auth/v1/token?grant_type=password", {
    method: "POST",
    headers: { apikey: env.PUBLIC_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: env.QA_PASSWORD }),
  });
  requireMatch(auth.status === 200);
  const session = await auth.json();
  requireMatch(
    session.user?.email === email && session.user.id === held.actor && session.access_token,
  );
  const headers = { apikey: env.PUBLIC_KEY, Authorization: "Bearer " + session.access_token };
  const file = "/student-documents/" + held.path;
  let reserved = false;
  const inspect = async () => {
    await verifyHolds();
    const h = await snapshot(db, permit);
    requireMatch(h.receipt === held.receipt && h.operation === held.operation);
    const response = await send(base + "/storage/v1/object/info" + file, { headers });
    requireMatch(response.status === 200);
    const o = await response.json();
    return (
      o.id === held.object &&
      o.version === held.version &&
      o.name === held.path &&
      (o.bucket_id ?? o.bucketId) === "student-documents" &&
      o.size === 135
    );
  };
  const recover = oneRecovery({
    db,
    held,
    inspect,
    verifyLocked: async (h) => {
      await db.query(holds);
      const locked = await snapshot(db, permit);
      requireMatch(locked.receipt === h.receipt && locked.operation === h.operation);
    },
    authenticate: async () => {
      stage("worker GET");
      return confirmWorker(env.WORKER_TOKEN, request, session.access_token);
    },
    readFile: async () => {
      stage("verified file");
      const res = await send(base + "/storage/v1/object" + file, { headers });
      requireMatch(
        res.status === 200 && res.headers.get("content-type")?.split(";")[0] === "text/plain",
      );
      return res.arrayBuffer();
    },
    reserveRun: async () => {
      stage("dispatch receipt");
      await checkSites(send, permit);
      requireMatch(!reserved && Date.now() < deadline);
      reserved = await mark(db, held);
      return reserved;
    },
    scan: async (...args) => {
      stage("single scan");
      requireMatch(reserved);
      const result = await scan(...args);
      stage("registration");
      return result;
    },
  });
  const saved = await recover();
  stage("paused handoff");
  await verifyHolds();
  const end = await db.query(
    `select 1 from (${drain}) d where d.paused and d.remaining=1 and d.queued=1 and d.unfinished_jobs=1
 and exists(select from public.ai_jobs where id=$1 and triggered_by_user_id=$2 and status='queued' and attempts=0 and input_source->>'document_id'=$3)
 and (select count(*)=5 from pg_constraint where conname='tf211_one_reference' and not convalidated)`,
    [saved.job, held.actor, saved.document],
  );
  requireMatch(end.rows.length === 1);
}

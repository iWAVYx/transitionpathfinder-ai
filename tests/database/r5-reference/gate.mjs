import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const sql = (name) => readFileSync("tests/database/r5-reference/" + name + ".sql", "utf8").trim();
const hold = readFileSync("tests/database/r3-window/check.sql.review", "utf8")
  .split("SET LOCAL search_path=pg_catalog;")[1]
  .split("ROLLBACK;")[0];
assert(hold.includes("tf211_hold_insert"));
export const digest = "a8f2d76ef2539b5a780da339e51d770bc7571bc338cd7b41c728112b030aa372";
export function uuid(v) {
  assert.equal(typeof v, "string");
  assert.match(v, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  return v;
}
const rule = "tf211_one_reference";
const tables = [
  "document_upload_attempts",
  "document_operation_leases",
  "document_text_extraction_capacity",
  "document_upload_operation_bindings",
  "document_summary_operation_bindings",
];
const block = (p) =>
  `DO $guard$ BEGIN IF (${p}) IS DISTINCT FROM TRUE THEN RAISE EXCEPTION 'Reference guard refused'; END IF; END;$guard$;`;
const count = (n) => block(`(select count(*) from pg_constraint where conname='${rule}')=${n}`);
const tx =
  `BEGIN;SET LOCAL search_path=pg_catalog;SET LOCAL row_security=off;SET LOCAL lock_timeout='3s';SET LOCAL statement_timeout='12s';SET LOCAL idle_in_transaction_session_timeout='15s';` +
  block(`current_user='postgres' AND session_user='postgres' AND NOT (SELECT rolsuper FROM pg_roles WHERE rolname=current_user)
 AND (select md5(string_agg(version,',' order by version collate "C")) from supabase_migrations.schema_migrations)='bbf1474ccb53474737974d6fe84de32d'`);
const control = (n, paused) =>
  block(
    `(select paused=${paused} and revision=${n} from public.document_operation_control where singleton for update)`,
  );
const drained = block(`(select drained AND paused from (${sql("drain")}) inventory)`);
const empty =
  block(`not exists(select from public.document_upload_attempts) and not exists(select from public.document_operation_leases)
 and not exists(select from public.document_capacity_reservations) and not exists(select from public.document_text_extraction_capacity)
 and not exists(select from public.documents) and not exists(select from public.ai_jobs where job_type='document_summary')
 and not exists(select from storage.objects where bucket_id='student-documents') and not exists(select from cron.job where active)
 and not exists(select from net.http_request_queue) and (select array[global_units,actor_units,student_units]::int[]=array[32,4,2] from public.document_capacity_policy where singleton)`);
const initial = tx + control(1, true) + hold + count(0) + empty + drained;
export const preflight = initial + "SELECT 'ok';ROLLBACK;";
const closeInsert =
  "ALTER POLICY tf211_hold_insert ON storage.objects WITH CHECK(bucket_id IS DISTINCT FROM 'student-documents');";
export function windowSql({ actor, student, operator, attempt, review, path, deadline }) {
  [actor, student, operator, attempt].forEach(uuid);
  assert.equal(new Set([actor, student, operator, attempt]).size, 4);
  assert.match(review, /^[a-f0-9]{64}$/);
  assert.equal(path, student + "/" + attempt + "-privacy-safe-document.txt");
  const cutoff = "timestamptz '" + new Date(deadline).toISOString() + "'";
  const timely = block(
    `${cutoff} > clock_timestamp() AND ${cutoff} <= clock_timestamp()+interval '15 minutes'`,
  );
  const who = `actor_id='${actor}' AND student_id='${student}' AND storage_path='${path}' AND content_sha256='${digest}'`;
  const filters = [
    `created_at<${cutoff} AND actor_id='${actor}' AND student_id='${student}' AND storage_path='${path}' AND id='${attempt}' AND claimed_content_sha256='${digest}' AND review_context_sha256='${review}'`,
    `actor_id='${actor}' AND operation_kind IN ('register','summary')`,
    "false",
    `${who} AND attempt_id='${attempt}' AND review_context_sha256='${review}' AND (registration_claimed_at IS NULL OR registration_claimed_at<${cutoff})`,
    "false",
  ];
  const add = (t, p) =>
    `ALTER TABLE public.${t} ADD CONSTRAINT ${rule} CHECK ((${p}) IS TRUE) NOT VALID;`;
  const drop = (t) => `ALTER TABLE public.${t} DROP CONSTRAINT ${rule};`;
  const bound =
    block(`exists(select from public.students where id='${student}' and owner_id='${actor}' and first_name='QA Document Reference' and student_user_id is null)
 and exists(select from public.profiles where id='${actor}' and email='e2e.parent@staging.transitionforwardct.test')
 and exists(select from public.profiles where id='${operator}' and email='e2e.owner@staging.transitionforwardct.test')
 and not exists(select from public.license_allocations where student_id='${student}')
 and not exists(select from public.student_relationships where student_id='${student}')
 and not exists(select from public.student_collaborators where student_id='${student}')
 and not exists(select from public.student_team_members where student_id='${student}')
 and (select count(*)=1 and bool_and(guardian_user_id='${actor}') from public.student_guardians where student_id='${student}')`);
  const open =
    initial +
    bound +
    timely +
    tables.map((t, i) => add(t, filters[i])).join("") +
    `ALTER POLICY tf211_hold_insert ON storage.objects WITH CHECK(bucket_id IS DISTINCT FROM 'student-documents' OR (clock_timestamp()<${cutoff} AND auth.uid()='${actor}' AND owner_id='${actor}' AND name='${path}'));` +
    count(5) +
    `SELECT public.set_document_operation_pause('${operator}',1,false,'resume')->>'revision';COMMIT;`;
  const active = tx + control(2, false) + count(5);
  const registered = `select r.document_id as doc,r.summary_job_id as job,r.object_id as obj,r.object_version as ver
 from public.document_registration_completion_receipts r join public.ai_jobs j on j.id=r.summary_job_id
 join storage.objects o on o.id=r.object_id and o.version=r.object_version and o.name=r.storage_path and o.owner_id=r.actor_id::text and o.bucket_id='student-documents'
 join public.documents d on d.id=r.document_id and d.student_id=r.student_id and d.uploaded_by=r.actor_id and d.content_hash=r.content_sha256 and d.scan_status='clean' and d.size_bytes=135 and d.deleted_at is null
 where r.actor_id='${actor}' and r.student_id='${student}' and r.attempt_id='${attempt}' and r.storage_path='${path}' and r.content_sha256='${digest}' and r.review_context_sha256='${review}' and r.disposition='clean_queued' and j.job_type='document_summary' and j.triggered_by_user_id=r.actor_id and j.attempts=0 and j.status='queued'`;
  function handoff({ doc, job, obj, ver }) {
    [doc, job, obj].forEach(uuid);
    assert.match(ver, /^[A-Za-z0-9._-]{1,128}$/);
    const allowed = `${who} AND document_id='${doc}' AND job_id='${job}' AND object_id='${obj}' AND object_version='${ver}' AND claim_attempt=1 AND claim_at<${cutoff}`;
    const check = block(
      `(select count(*)=1 from (${registered}) r where doc='${doc}' and job='${job}' and obj='${obj}' and ver='${ver}') and (select count(*)=1 from public.ai_jobs where job_type='document_summary')`,
    );
    return (
      active +
      bound +
      timely +
      check +
      closeInsert +
      hold +
      drop(tables[4]) +
      add(tables[4], allowed) +
      "SELECT 'bound';COMMIT;"
    );
  }
  const pause =
    active +
    closeInsert +
    hold +
    `SELECT public.set_document_operation_pause('${operator}',2,true,'maintenance')->>'revision';COMMIT;`;
  const restore =
    tx +
    control(3, true) +
    hold +
    count(5) +
    drained +
    tables.map(drop).join("") +
    count(0) +
    "SELECT 'restored';COMMIT;";
  return {
    open,
    registered,
    handoff,
    pause,
    restore,
    proof(row) {
      handoff(row);
      const vals = [
        actor,
        student,
        attempt,
        row.doc,
        row.obj,
        row.ver,
        row.job,
        digest,
        review,
        path,
      ];
      return sql("receipt").replace(/\$(\d+)/g, (_, i) => "'" + vals[Number(i) - 1] + "'");
    },
  };
}

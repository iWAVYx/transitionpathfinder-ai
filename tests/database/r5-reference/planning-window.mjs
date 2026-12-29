import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { uuid, digest } from "./gate.mjs";
export function need(x) {
  if (!x) throw Error("Controlled staging check failed");
}
const root = "tests/database/";
const file = (p) =>
  readFileSync(root + p, "utf8")
    .trim()
    .replace(/;$/, "");
const holds = file("r3-window/check.sql.review")
  .split("SET LOCAL search_path=pg_catalog;")[1]
  .split("ROLLBACK")[0];
const proof = file("r5-reference/recovery/result-proof.sql");
const drain = file("r5-reference/drain.sql");
const pin = "e2f7610bd66d32ba303d09983b4e9f3fcfb81329ce4769e39a5cf8f51c1948e3";
const checksum = "be7033fddbf45487f4face7633900b683e65f6625b3818cf05a8168d1bf998ad";
export const tables = [
  "document_upload_attempts",
  "document_operation_leases",
  "document_text_extraction_capacity",
  "document_upload_operation_bindings",
  "document_summary_operation_bindings",
];
export function signature(rows) {
  need(
    rows.length === 5 &&
      rows.every((r, i) => r.name === [...tables].sort()[i] && r.def.endsWith(" NOT VALID")),
  );
  return createHash("sha256")
    .update(rows.map((r) => r.name + ":" + r.def).join(","))
    .digest("hex");
}
export const definitions = async (db) =>
  (
    await db.query(
      `select c.relname as name,pg_get_constraintdef(k.oid) def from pg_constraint k join pg_class c on c.oid=k.conrelid where conname='tf211_one_reference' and not convalidated and c.relnamespace='public'::regnamespace order by c.relname collate "C"`,
    )
  ).rows;
const swap = (t, def) =>
  "ALTER TABLE public." +
  t +
  " DROP CONSTRAINT tf211_one_reference, ADD CONSTRAINT tf211_one_reference " +
  def +
  ";";
const check = (expr) => "CHECK ((" + expr + ") IS TRUE) NOT VALID";
export function scoped({ actor, student, attempt, path, digest: hash, review, end }, revision = 6) {
  [actor, student, attempt].forEach(uuid);
  need(
    new Set([actor, student, attempt]).size === 3 &&
      path === student + "/" + attempt + "-privacy-safe-document.txt",
  );
  need(
    [hash, review].every((h) => typeof h === "string" && /^[a-f0-9]{64}$/.test(h)) &&
      hash !== digest,
  );
  need(Number.isSafeInteger(end) && Number.isSafeInteger(revision) && revision > 0);
  const valid = "clock_timestamp()<timestamptz '" + new Date(end).toISOString() + "'";
  const who =
    "actor_id='" +
    actor +
    "' AND student_id='" +
    student +
    "' AND storage_path='" +
    path +
    "' AND review_context_sha256='" +
    review +
    "'";
  return [
    swap(
      tables[0],
      check(
        who + " AND id='" + attempt + "' AND claimed_content_sha256='" + hash + "' AND " + valid,
      ),
    ),
    swap(
      tables[1],
      check(
        "actor_id='" +
          actor +
          "' AND operation_kind='register' AND admitted_revision=" +
          revision +
          " AND " +
          valid,
      ),
    ),
    swap(
      tables[3],
      check(
        who + " AND attempt_id='" + attempt + "' AND content_sha256='" + hash + "' AND " + valid,
      ),
    ),
    "ALTER POLICY tf211_hold_insert ON storage.objects WITH CHECK (bucket_id IS DISTINCT FROM 'student-documents' OR (auth.uid()='" +
      actor +
      "' AND owner_id='" +
      actor +
      "' AND name='" +
      path +
      "' AND " +
      valid +
      "));",
  ].join("\n");
}
export async function transaction(db, fn) {
  await db.query(
    "BEGIN;SET LOCAL search_path=pg_catalog;SET LOCAL TIME ZONE 'UTC';SET LOCAL lock_timeout='3s';SET LOCAL statement_timeout='10s';SET LOCAL idle_in_transaction_session_timeout='20s';",
  );
  try {
    const v = await fn();
    await db.query("COMMIT");
    return v;
  } catch (e) {
    await db.query("ROLLBACK");
    throw e;
  }
}
export async function state(db) {
  const { rows } = await db.query(
    `select paused,revision::int rev,(select id from public.profiles where email='e2e.owner@staging.transitionforwardct.test') operator from public.document_operation_control where singleton and current_user='postgres' and session_user='postgres' and not (select rolsuper from pg_roles where rolname=current_user) for update`,
  );
  need(rows.length === 1);
  uuid(rows[0].operator);
  return rows[0];
}
export async function retained(db) {
  const { rows } = await db.query(
    `select r.* from public.document_registration_completion_receipts r join public.students s on s.id=r.student_id join public.profiles a on a.id=s.owner_id join public.documents d on d.id=r.document_id
 where r.content_sha256=$1 and d.content_hash=$1 and d.size_bytes=135 and d.doc_type='other' and d.review_status='pending_review' and d.scan_status='clean' and d.deleted_at is null and d.archived_at is null and s.owner_id=r.actor_id and s.student_user_id is null and s.first_name='QA Document Reference' and s.last_name='Synthetic' and a.email='e2e.parent@staging.transitionforwardct.test'
 and not exists(select from public.student_relationships where student_id=s.id)
 and not exists(select from public.student_collaborators where student_id=s.id)
 and not exists(select from public.student_team_members where student_id=s.id)
 and (select count(*)=1 and bool_and(guardian_user_id=a.id) from public.student_guardians where student_id=s.id)
 and not exists(select from public.document_permissions where document_id=d.id)
 and not exists(select from public.document_extractions where student_id=s.id)
 and not exists(select from cron.job where active) and not exists(select from net.http_request_queue)
 and (select array[global_units,actor_units,student_units]::int[]=array[32,4,2] from public.document_capacity_policy where singleton)
 and (select md5(string_agg(version,',' order by version collate "C")) from supabase_migrations.schema_migrations)='bbf1474ccb53474737974d6fe84de32d'`,
    [digest],
  );
  need(rows.length === 1);
  const r = rows[0];
  need(
    (
      await db.query(proof, [
        r.actor_id,
        r.student_id,
        r.attempt_id,
        r.document_id,
        r.object_id,
        r.object_version,
        r.summary_job_id,
        digest,
        r.review_context_sha256,
        r.storage_path,
        pin,
      ])
    ).rows[0].verified === 1,
  );
  return { actor: uuid(r.actor_id), student: uuid(r.student_id) };
}
const original = async (db) => {
  await db.query(holds);
  const defs = await definitions(db);
  need(signature(defs) === checksum);
  return defs;
};
export async function clean(db) {
  const row = (
    await db.query(
      `select drained and (select count(*)=1 from public.documents) and (select count(*)=1 from public.document_upload_attempts) and (select count(*)=1 from storage.objects where bucket_id='student-documents') and (select count(*)=1 from public.ai_jobs where job_type='document_summary') and (select count(*)=2 from public.document_operation_leases) and (select count(*)=1 from public.document_capacity_reservations) and not exists(select from public.document_text_extraction_capacity) as ok from (${drain}) i`,
    )
  ).rows[0];
  need(row.ok);
}
async function toggle(db, s, paused) {
  const r = (
    await db.query("select public.set_document_operation_pause($1,$2,$3,$4) result", [
      s.operator,
      s.rev,
      paused,
      paused ? "maintenance" : "resume",
    ])
  ).rows[0].result;
  need(r.paused === paused && r.revision === s.rev + 1);
}
export async function start(db, actor, save) {
  return transaction(db, async () => {
    const s = await state(db);
    need(s.paused && s.rev === 5);
    const defs = await original(db),
      h = await retained(db);
    need(h.actor === actor);
    await clean(db);
    save(defs);
    await db.query(tables.map((t) => swap(t, check("false"))).join("\n"));
    await toggle(db, s, false);
    return h;
  });
}
export async function bind(db, b) {
  return transaction(db, async () => {
    const s = await state(db);
    need(!s.paused && s.rev === 6);
    await db.query(holds);
    need(
      (await definitions(db)).every((r) => r.def === "CHECK ((false IS TRUE)) NOT VALID") &&
        (await definitions(db)).length === 5,
    );
    const h = await retained(db);
    need(h.actor === b.actor && h.student === b.student);
    await clean(db);
    need(
      (
        await db.query(
          "select $1::timestamptz between clock_timestamp()+interval '30 seconds' and clock_timestamp()+interval '10 minutes' as ok",
          [new Date(b.end)],
        )
      ).rows[0].ok,
    );
    await db.query(scoped(b));
  });
}
export async function restore(db, load) {
  await transaction(db, async () => {
    const s = await state(db);
    if (!s.paused) {
      need(s.rev === 6 && signature(load()) === checksum);
      await toggle(db, s, true);
      await db.query(
        "ALTER POLICY tf211_hold_insert ON storage.objects WITH CHECK(bucket_id IS DISTINCT FROM 'student-documents')",
      );
    }
  });
  await transaction(db, async () => {
    const s = await state(db);
    need(s.paused && [5, 7].includes(s.rev));
    await db.query(holds);
    if (signature(await definitions(db)) !== checksum) {
      need(s.rev === 7);
      const defs = load();
      need(signature(defs) === checksum);
      await db.query(tables.map((t) => swap(t, defs.find((row) => row.name === t).def)).join("\n"));
    }
    await original(db);
  });
}

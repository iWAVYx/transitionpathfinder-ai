// The protected caller must supply the verified held identity,
// exact scanner input, one-use grant and fresh preflight. No endpoint or credentials.
import { createHash } from "node:crypto";
const digest = (b) => createHash("sha256").update(b).digest("hex");
const check = (ok) => {
  if (!ok) throw Error("Stop and reconcile the original upload.");
};
const sample = "a8f2d76ef2539b5a780da339e51d770bc7571bc338cd7b41c728112b030aa372";
export function oneRecovery({
  db,
  held,
  inspect,
  readFile,
  scan,
  authenticate,
  reserveRun,
  verifyLocked,
  now = Date.now,
}) {
  const h = Object.freeze({ ...held });
  let used = false;
  return async function recover() {
    check(!used);
    used = true;
    const valid = () =>
      check(
        h.project === "qgrertkqbwanerqqemph" &&
          h.hash === sample &&
          h.deadline > now() &&
          h.deadline - now() <= 600000 &&
          h.path === h.student + "/" + h.attempt + "-privacy-safe-document.txt" &&
          h.pin ===
            digest([h.actor, h.student, h.attempt, h.review, h.object, h.version].join("|")),
      );
    async function checkPending() {
      const state = await db.query(
        `select 1 from public.document_operation_leases l
       join public.document_upload_operation_bindings b on b.operation_id=l.operation_id and b.actor_id=l.actor_id
       join public.document_upload_attempts u on u.id=b.attempt_id and u.actor_id=l.actor_id and u.student_id=b.student_id
       join public.document_capacity_reservations r on r.operation_id=l.operation_id and r.actor_id=l.actor_id and r.student_id=u.student_id
       join public.students s on s.id=u.student_id and s.owner_id=l.actor_id and s.student_user_id is null
       join storage.objects o on o.name=b.storage_path and o.bucket_id='student-documents' and o.owner_id=l.actor_id::text
       where l.operation_id=$1 and l.receipt_id=$2 and l.actor_id=$3 and l.state='needs_review' and l.operation_kind='register'
       and b.student_id=$4 and u.id=$5 and u.review_context_sha256=$6 and b.review_context_sha256=$6 and b.content_sha256=$7 and u.claimed_content_sha256=$7
       and u.storage_path=$8 and b.storage_path=$8 and o.id=$9 and b.claimed_object_id=$9 and o.version=$10 and b.claimed_object_version=$10
       and u.state='reserved' and u.registered_document_id is null and r.reserved_units=2 and r.summary_job_id is null
       and exists(select 1 from public.document_operation_control where singleton and paused and revision=$11)
       and (select count(*) from pg_constraint where conname='tf211_one_reference' and not convalidated)=5
       `,
        [
          h.operation,
          h.receipt,
          h.actor,
          h.student,
          h.attempt,
          h.review,
          h.hash,
          h.path,
          h.object,
          h.version,
          h.revision,
        ],
      );
      check(state.rows.length === 1);
      await db.query("BEGIN READ ONLY");
      try {
        await db.query(
          "select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true),set_config('request.jwt.claim.role','authenticated',true)",
          [h.actor, JSON.stringify({ sub: h.actor, role: "authenticated" })],
        );
        await db.query("SET LOCAL ROLE authenticated");
        const caller = await db.query(
          "select 1 where auth.uid()=$1 and public.can_edit_student($1,$2) and not public.is_partner_only($1) and row_security_active('public.documents'::regclass)",
          [h.actor, h.student],
        );
        check(caller.rows.length === 1);
      } finally {
        await db.query("ROLLBACK");
      }
    }
    valid();
    await checkPending();
    check((await inspect(h)) === true);
    check((await authenticate(h.actor)) === "confirmed");
    const bytes = Buffer.from(await readFile(h));
    check(bytes.length === 135 && digest(bytes) === sample && (await inspect(h)) === true);
    valid();
    await checkPending();
    // Persist the dispatch marker outside the transaction. Never replay a lost answer.
    check((await reserveRun(h)) === true);
    valid();
    const verdict = await scan(
      { storage_path: h.path, declared_mime: "text/plain", declared_size: 135 },
      new Blob([bytes], { type: "text/plain" }),
    );
    check(
      verdict?.provider === "cloudmersive" &&
        verdict.ok === true &&
        verdict.code === "clean" &&
        verdict.clean_result === true &&
        Array.isArray(verdict.threats) &&
        !verdict.threats.length &&
        Array.isArray(verdict.blocked_reasons) &&
        !verdict.blocked_reasons.length &&
        /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
          verdict.scan_id,
        ),
    );
    check((await inspect(h)) === true);
    valid();
    const query = (s, args) => db.query(s, args);
    const one = async (sql, args) => {
      const { rows } = await query(sql, args);
      check(rows.length === 1);
      return rows[0];
    };
    let committing = false;
    try {
      await query("BEGIN ISOLATION LEVEL READ COMMITTED");
      await query("SET LOCAL lock_timeout='2s'");
      await query("SET LOCAL statement_timeout='10s'");
      await query("SET LOCAL idle_in_transaction_session_timeout='12s'");
      await query("SET LOCAL search_path=pg_catalog");
      await query("SET LOCAL row_security=on");
      await one(
        "select 1 from public.document_operation_control where singleton and paused and revision=$1 for update",
        [h.revision],
      );
      await one(
        "select 1 from pg_constraint where conname='tf211_one_reference' and not convalidated and contype='c' group by conname having count(*)=5",
      );
      const params = [
        h.operation,
        h.receipt,
        h.actor,
        h.student,
        h.attempt,
        h.review,
        h.hash,
        h.path,
        h.object,
        h.version,
      ];
      await one(
        `select 1 from public.document_operation_leases l
        join public.document_upload_operation_bindings b on b.operation_id=l.operation_id and b.actor_id=l.actor_id
        join public.document_upload_attempts u on u.id=b.attempt_id and u.actor_id=l.actor_id and u.student_id=b.student_id
        join public.document_capacity_reservations r on r.operation_id=l.operation_id and r.actor_id=l.actor_id and r.student_id=u.student_id
        join public.students s on s.id=u.student_id and s.owner_id=l.actor_id and s.student_user_id is null
        join storage.objects o on o.name=b.storage_path and o.bucket_id='student-documents' and o.owner_id=l.actor_id::text
        where l.operation_id=$1 and l.receipt_id=$2 and l.actor_id=$3 and l.state='needs_review' and l.operation_kind='register'
        and b.registration_claimed_at between l.started_at and l.finished_at and u.student_id=$4 and u.id=$5
        and u.review_context_sha256=$6 and b.review_context_sha256=$6 and u.claimed_content_sha256=$7 and b.content_sha256=$7
        and u.storage_path=$8 and b.storage_path=$8 and o.id=$9 and b.claimed_object_id=$9 and o.version=$10 and b.claimed_object_version=$10
        and u.state='reserved' and u.registered_document_id is null and u.held_at is null and u.hold_reason is null
        and r.producer_kind='register' and r.reserved_units=2 and r.summary_job_id is null and r.summary_operation_id is null
        and not exists(select from public.documents where upload_attempt_id=u.id or storage_path=u.storage_path)
        and not exists(select from public.document_registration_completion_receipts where operation_id=l.operation_id)
        for update of l,b,u,r for share of s`,
        params,
      );
      await verifyLocked(h);
      valid();
      const fresh = await one(
        "update public.document_operation_leases set receipt_id=gen_random_uuid(),state='active',finished_at=null where operation_id=$1 and receipt_id=$2 and state='needs_review' returning receipt_id",
        params.slice(0, 2),
      );
      check(fresh.receipt_id && fresh.receipt_id !== h.receipt);
      const role = async (name) => {
        check(["authenticated", "service_role"].includes(name));
        await query("RESET ROLE");
        await query(
          "select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true),set_config('request.jwt.claim.role',$3,true)",
          [h.actor, JSON.stringify({ sub: h.actor, role: name }), name],
        );
        await query("SET LOCAL ROLE " + name);
      };
      await role("authenticated");
      await one(
        "select 1 where auth.uid()=$1 and public.can_edit_student($1,$2) and not public.is_partner_only($1) and row_security_active('public.documents'::regclass)",
        [h.actor, h.student],
      );
      const entry = [h.student, h.actor, h.attempt, h.review, h.path, h.hash];
      const insert = await query(
        `insert into public.documents(student_id,uploaded_by,upload_attempt_id,upload_review_context_sha256,storage_path,content_hash,title,mime_type,size_bytes,doc_type,visibility,review_status,consent_required,consent_acknowledged_at,uploaded_by_role)
        values($1,$2,$3,$4,$5,$6,'QA Document Reference','text/plain',135,'other','team','pending_review',false,clock_timestamp(),'parent')`,
        entry,
      );
      check(insert.rowCount === 1);
      const document = await one(
        `select id from public.documents where student_id=$1 and uploaded_by=$2 and upload_attempt_id=$3 and upload_review_context_sha256=$4 and storage_path=$5 and content_hash=$6 and storage_object_id=$7 and storage_object_version=$8 and scan_status='pending' and review_status='pending_review' and size_bytes=135 and mime_type='text/plain' and archived_at is null and deleted_at is null`,
        [...entry, h.object, h.version],
      );
      await role("service_role");
      const scanReceipt = {
        code: "clean",
        provider: verdict.provider,
        source: "registration_reviewed_copy",
        content_sha256: h.hash,
        clean_result: true,
        blocked_reasons: [],
      };
      await one(
        `update public.documents set scan_status='clean',scan_data_id=$1,scan_verdict=$2,scanned_at=clock_timestamp() where id=$3 and storage_object_id=$4 and storage_object_version=$5 and content_hash=$6 and scan_status='pending' returning id`,
        [verdict.scan_id, scanReceipt, document.id, h.object, h.version, h.hash],
      );
      await role("authenticated");
      await one(
        "select 1 from public.documents where id=$1 and scan_status='clean' and scan_data_id=$2 and scan_verdict=$3::jsonb and public.can_edit_student($4,$5)",
        [document.id, verdict.scan_id, scanReceipt, h.actor, h.student],
      );
      const input = { document_id: document.id, storage_path: h.path };
      const job = await one(
        "insert into public.ai_jobs(student_id,triggered_by_user_id,job_type,status,input_source) values($1,$2,'document_summary','queued',$3) returning id",
        [h.student, h.actor, input],
      );
      await one(
        "select 1 from public.ai_jobs where id=$1 and triggered_by_user_id=$2 and student_id=$3 and attempts=0 and status='queued' and job_type='document_summary' and input_source=$4::jsonb",
        [job.id, h.actor, h.student, input],
      );
      await role("service_role");
      const { receipt } = await one(
        "select public.finish_document_operation($1,$2,$3,'completed') receipt",
        [h.operation, h.actor, fresh.receipt_id],
      );
      check(receipt?.state === "completed" && receipt.operation_id === h.operation);
      await query("RESET ROLE");
      await one(
        "select 1 from public.document_capacity_reservations r join public.document_capacity_registration_settlements s using(operation_id) where operation_id=$1 and r.reserved_units=2 and s.released_units=1 and r.summary_job_id=$2 and r.summary_operation_id is null",
        [h.operation, job.id],
      );
      await one(
        "select 1 from public.document_registration_completion_receipts where operation_id=$1 and disposition='clean_queued' and summary_job_id=$2 and document_id=$3 and actor_id=$4 and student_id=$5 and object_id=$6 and object_version=$7 and content_sha256=$8 and review_context_sha256=$9 and attempt_id=$10",
        [
          h.operation,
          job.id,
          document.id,
          h.actor,
          h.student,
          h.object,
          h.version,
          h.hash,
          h.review,
          h.attempt,
        ],
      );
      await one(
        "select 1 from public.document_upload_attempts where id=$1 and registered_document_id=$2 and state='registered'",
        [h.attempt, document.id],
      );
      valid();
      committing = true;
      await query("COMMIT");
      return { document: document.id, job: job.id };
    } catch {
      if (!committing) await query("ROLLBACK");
      throw Error("Reconcile registration before any further processing.");
    }
  };
}

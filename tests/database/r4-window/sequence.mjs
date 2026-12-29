import assert from "node:assert/strict";
import { join } from "node:path";
import { prepareBundle } from "../r2-staging-bundle.mjs";
import { prepareOrder } from "../r3-ordered-review.mjs";
import { read, sha, source } from "../pr211-versioned-package.mjs";
import { verifyBoundary, verifyOrdinarySnapshot } from "../r34-staging-plan.mjs";
import { inspection, verify } from "../r3-window/writers.mjs";
export const receipt = read("tests/database/r34-staging-receipt.sql");
const catalog = read("tests/database/r3-staging-catalog.sql");
const hold = read("tests/database/r3-window/check.sql.review");
const proposal = (name) => read("docs/production-readiness/proposals/" + name + ".sql");
export function approved() {
  const pkg = prepareOrder(prepareBundle());
  assert.equal(
    pkg.order_sha256,
    "717206981b502d0e33c07da52d741a85271f12818afb47db79eebc42cbd327f7",
  );
  const list = JSON.parse(read(join(pkg.directory, "order.json")));
  assert.equal(list.project, "qgrertkqbwanerqqemph");
  return list.entries.map((entry, i) => {
    const text = read(join(pkg.directory, entry.file));
    assert.equal(sha(text), entry.transaction_sha256);
    assert.equal(entry.entry, i + 1);
    assert.doesNotMatch(text, /^\s*\\/m);
    return text;
  });
}
export function frozenReceipt(first, second) {
  verify(first.trim() + "\n" + second.trim());
  const a = JSON.parse(first.split("\n")[1]);
  const lines = second.split("\n");
  verifyOrdinarySnapshot(
    "freeze",
    a,
    JSON.parse(lines[1]),
    lines.slice(2, 8),
    JSON.parse(lines[0]),
  );
  return a;
}
export function inventory(kind, data) {
  assert.equal(data.schema, kind + "-preflight-v1");
  assert.ok(data.read_only === true && data.complete_relation_visibility === true);
  const upload = kind === "document-upload-chain";
  const keys = upload
    ? [
        "document_count",
        "duplicate_path_groups",
        "legacy_path_review_count",
        "missing_student_count",
        "missing_managed_object_count",
        "owner_metadata_review_count",
        "version_metadata_review_count",
        "quarantine_review_count",
        "summary_processing_or_claimed_count",
        "summary_unknown_state_count",
      ]
    : [
        "review_count",
        "unknown_state_count",
        "source_conflict_count",
        "unavailable_source_count",
        "malformed_review_count",
        "evidence_conflict_count",
      ];
  for (const key of keys) assert.equal(data[key], 0);
  const expected = ["20261023030000", "20261024010000", "20261026010000"];
  if (!upload) {
    expected.push("20261029010000");
    assert.equal(data.expected_project_label, "qgrertkqbwanerqqemph");
    assert.ok(
      data.revision_trigger?.enabled === "O" &&
        data.evidence_index?.valid &&
        data.evidence_index.unique,
    );
    assert.ok(
      data.routine?.definer === false &&
        data.routine.auth_execute === true &&
        data.routine.anon_execute === false &&
        data.routine.service_execute === false,
    );
    assert.equal(data.relations.length, 6);
    assert.ok(data.relations.every((r) => r.rls === true));
  }
  assert.deepEqual(
    (upload ? data.prerequisite_ledger : data.ledger).map((r) => r.version),
    expected,
  );
}
const idle = `BEGIN READ ONLY;
SET LOCAL search_path=pg_catalog;
SET LOCAL row_security=off;
SELECT NOT EXISTS(SELECT FROM public.ai_jobs WHERE status IS DISTINCT FROM 'completed' OR locked_at IS NOT NULL)
 AND NOT EXISTS(SELECT FROM net.http_request_queue)
 AND NOT EXISTS(SELECT FROM cron.job WHERE active)
 AND NOT EXISTS(SELECT FROM cron.job_run_details WHERE end_time IS NULL)
 AND NOT EXISTS(SELECT FROM storage.objects)
 AND NOT EXISTS(SELECT FROM public.documents)
 AND NOT EXISTS(SELECT FROM public.document_pipeline_runs)
 AND (SELECT relrowsecurity FROM pg_class WHERE oid='storage.objects'::regclass);
ROLLBACK;`;
export async function apply(entries, frozen, query, progress) {
  assert.equal(entries.length, 83);
  for (const [i, text] of entries.entries()) {
    progress("before", i + 1);
    if (i === 34)
      inventory(
        "atomic-extraction",
        JSON.parse(await query(proposal("atomic-extraction-preflight"))),
      );
    const before = await query(hold + "\n" + idle + "\n" + receipt);
    assert.ok(before.startsWith("t\n"));
    verifyBoundary(frozen, JSON.parse(before.slice(2)), i, "before", "ordinary");
    progress("submitting", i + 1);
    await query(text);
    const after = JSON.parse(await query(receipt));
    verifyBoundary(frozen, after, i + 1, "after", "ordinary");
    progress("verified", i + 1);
    if (i === 38 || i === 82) {
      const inv = JSON.parse(
        await query(
          proposal(
            i === 38
              ? "document-pause-drain-inventory"
              : "document-text-completion-drain-inventory",
          ),
        ),
      );
      assert.ok(
        inv.paused === true &&
          inv.complete_relation_visibility === true &&
          inv.database_work_clear === true &&
          inv.tracked_operations_clear === true &&
          inv.remaining_capacity_units === 0,
      );
    }
  }
}
export const finalCheck = `BEGIN READ ONLY;
SET LOCAL search_path=pg_catalog;
SET LOCAL row_security=off;
SELECT paused,global_units,actor_units,student_units FROM public.document_operation_control CROSS JOIN public.document_capacity_policy;
SELECT count(*) FROM pg_policy WHERE polrelid='storage.objects'::regclass AND polname IN ('student_document_no_client_replace','student_document_no_client_delete','student_document_no_blocked_read','student_document_reserved_insert','student_document_original_read_boundary','student_document_registered_delete_boundary');
SELECT count(*) FROM pg_trigger WHERE tgrelid='storage.objects'::regclass AND tgname='student_document_registered_delete_guard' AND tgenabled='O' AND NOT tgisinternal;
SELECT count(*) FROM pg_class WHERE relnamespace='public'::regnamespace AND relname IN ('document_operation_control','document_operation_control_events','document_operation_leases') AND relowner='postgres'::regrole AND relrowsecurity;
SELECT jsonb_agg(jsonb_build_object('schema','public','routine',p.proname,'arguments',pg_get_function_identity_arguments(p.oid),'result',pg_get_function_result(p.oid),'owner',pg_get_userbyid(p.proowner),'definer',p.prosecdef,'volatility',p.provolatile,'anon',has_function_privilege('anon',p.oid,'EXECUTE'),'authenticated',has_function_privilege('authenticated',p.oid,'EXECUTE'),'service_role',has_function_privilege('service_role',p.oid,'EXECUTE'),'sha256',encode(sha256(convert_to(replace(pg_get_functiondef(p.oid),E'\\r\\n',E'\\n'),'UTF8')),'hex')))
FROM pg_proc p WHERE pronamespace='public'::regnamespace AND prokind IN ('f','p') AND NOT EXISTS(SELECT FROM pg_depend d WHERE d.classid='pg_proc'::regclass AND d.objid=p.oid AND deptype='e');
ROLLBACK;`;
export function verifyFinal(raw) {
  const lines = raw.split("\n");
  assert.deepEqual(lines.slice(0, 4), ["t|32|4|2", "6", "1", "3"]);
  // The disposable reference also contains 31 pg_trgm members and four
  // platform Storage helpers. The public catalog excludes extension members.
  const reference = JSON.parse(read(source.routine_reference.path));
  const owners = [
    "begin_document_operation",
    "finish_document_operation",
    "inspect_document_operation_drain",
    "set_document_operation_pause",
  ];
  const expected = reference.filter(
    (x) => x.schema === "public" && (x.owner === "postgres" || owners.includes(x.routine)),
  );
  assert.equal(expected.length, 312);
  for (const r of expected) if (owners.includes(r.routine)) r.owner = "postgres";
  const index = (rows) => new Map(rows.map((r) => [JSON.stringify([r.routine, r.arguments]), r]));
  const actual = JSON.parse(lines.slice(4).join("\n"));
  assert.equal(actual.length, expected.length);
  assert.deepEqual(index(actual), index(expected));
}
export async function install({ entries, query, observe, wait, sites, progress }) {
  sites();
  const first = await observe(inspection);
  await wait();
  const frozen = frozenReceipt(first, await observe(inspection));
  inventory(
    "document-upload-chain",
    JSON.parse(await query(proposal("document-upload-chain-preflight"))),
  );
  sites();
  await apply(entries, frozen, query, progress);
  progress("final", 83);
  verifyOrdinarySnapshot(
    "installed",
    frozen,
    JSON.parse(await query(receipt)),
    (await query(catalog)).split("\n"),
  );
  assert.equal(await query(hold + "\n" + idle), "t");
  verifyFinal(await query(finalCheck));
  sites();
}

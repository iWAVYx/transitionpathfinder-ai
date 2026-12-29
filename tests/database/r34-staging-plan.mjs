// Offline staging review only. This module cannot connect, issue SQL or authorize a release.
import assert from "node:assert/strict";
import {pathToFileURL} from "node:url";
import {readFileSync} from "node:fs";
import {source, read, sha, lock} from "./pr211-versioned-package.mjs";
import {transactionDigest} from "./pr211-materialize-transactions.mjs";
import {beforeDependencyPatch,stagingRows, profilePath} from "./r3-staging-profile.mjs";

const evidence = JSON.parse(read("docs/production-readiness/evidence/r3-staging-verification-2026-12-15.json"));
const rows = stagingRows();
const project = "qgrertkqbwanerqqemph";
assert.equal(evidence.staging_database,project);
assert.equal(evidence.server,"170006");
assert.equal(evidence.ledger.versions,210);
assert.equal(evidence.ledger.version_digest,"fb890263fc76e96318d0c53c764e7ac6");
assert.equal(rows[35].paths.length,4);
assert.equal(rows[35].name,"document_apply_atomic");
const expected = rows.map(row => [row.version,row.name,sha(row.sql)]);
const proofPath="docs/production-readiness/evidence/r34-single-role-2026-12-16.json";
const permissionPath="docs/production-readiness/evidence/r34-storage-permissions-2026-12-16.json";
const restorePath="docs/production-readiness/evidence/r34-managed-restore-2026-12-16.json";
const permissions=JSON.parse(read(permissionPath));
const restored=JSON.parse(read(restorePath));
const checks = ["tests/database/pr211-materialize-transactions.mjs","tests/database/r3-ordered-review.mjs",
  "tests/database/r3-final-review.mjs",".github/workflows/pr211-staging-review.yml",permissionPath,restorePath,proofPath,"tests/database/run-pr211-offline-recovery.mjs","tests/database/r34-role-inspection.sql",
  ".github/workflows/pr211-staging-roles.yml","tests/database/r34-worker-review.lock","tests/database/r34-staging-plan.mjs","tests/database/r34-staging-receipt.sql","tests/database/r3-staging-catalog.sql",
  "tests/database/r3-staging-routines.sql",".github/workflows/deploy-staging.yml",
  "tests/database/r2-website-preflight.mjs","tests/database/r2-staging-bundle.mjs"];

export function plan() {
  const proof=JSON.parse(read(proofPath));
  const stagedHash=sha(JSON.stringify(lock(rows),null,2)+"\n");
  const priorLock={...lock(rows),candidate_sha256:sha(JSON.stringify(beforeDependencyPatch(source)))};
  const historicalHash=sha(JSON.stringify(priorLock,null,2)+"\n");
  assert.equal(proof.staging_manifest_sha256,historicalHash);
  assert.equal(proof.hosted_authorized,false);
  const comparison=proof.comparison;
  assert.deepEqual([comparison.entries,comparison.ledger,comparison.session,comparison.superuser],[83,293,"postgres",false]);
  const routines=JSON.parse(read(source.routine_reference.path));
  const mapped=routines.filter(r=>r.schema==="public" && comparison.ownerFunctions.includes(r.routine));
  assert.equal(mapped.length,4);
  for(const r of mapped) {
    assert.deepEqual([r.owner,r.definer,r.anon,r.authenticated,r.service_role],["supabase_admin",true,false,false,r.routine!=="begin_document_operation"]);
    r.owner="postgres";
  }
  assert.equal(sha(JSON.stringify(routines)),comparison.reference_sha256);
  assert.equal(permissions.project,project);
  assert.equal(permissions.release_authorized,false);
  assert.equal(permissions.hosted_ddl_tested,false);
  assert.equal(Object.keys(permissions.flags).length,20);
  for(const [key,value] of Object.entries(permissions.flags))
    assert.equal(value,!["storage_policy_owner","admin_session"].includes(key));
  assert.equal(restored.effective_manifest_sha256,historicalHash);
  assert.equal(restored.server,evidence.server);
  assert.deepEqual(restored.baseline_catalog,evidence.observed_catalog);
  assert.deepEqual(restored.singleRoleProof,{...comparison,managedOwner:true,versionVisible:false,
    delegationRollback:true,matchingFlags:19,storagePolicies:6,storageTriggers:1,postInstallRestore:true});
  assert.deepEqual([restored.staging_profile,restored.hosted_actions,restored.production_access,
    restored.release_authorization_granted,restored.ready_for_cutover],[true,false,false,false,false]);
  const transitions = [];
  for (const [i,row] of rows.entries()) {
    if (row.executor !== rows[i-1]?.executor) transitions.push({first:i+1,last:i+1,executor:row.executor});
    else transitions.at(-1).last++;
  }
  return {
    recommended_staging_profile:"ordinary",
    single_role_review:{permission_run:permissions.run,restore_run:49817032456,executor:"postgres",first:1,last:83,owner_tables:comparison.ownerTables,
      owner_functions:comparison.ownerFunctions,routine_digest:comparison.reference_sha256,hosted_authorized:false},
    project, hosted_authorized:false, ready_for_cutover:false,
    transaction_sha256:transactionDigest(rows), staging_manifest_sha256:stagedHash,previous_manifest_sha256:historicalHash,
    profile_sha256:sha(read(profilePath)), website:source.website,
    worker:source.worker, configuration:source.configuration,
    checks:checks.map(path=>({path,sha256:sha(read(path))})),
    inspections:source.inspections, routine_reference:source.routine_reference,
    rollback:{website:JSON.parse(read(source.inventory.path)).website.runtime_fingerprint,worker:"absent"},
    prefix:210, final:293, extraction_preflight_before:35, atomic_apply:36, transitions,
    paused:true, limits:[32,4,2]
  };
}

export function verifyPlan() {
  assert.deepEqual(plan(),JSON.parse(read("docs/production-readiness/proposals/r34-staging-plan.json")),
    "Staging plan changed. Reconcile before continuing.");
}

// Compare to the independently reviewed frozen receipt. The caller supplies the
// intended boundary, never infer a restart position from untrusted observations.
function verifyHistory(frozen,current,committed) {
  assert.ok(Number.isInteger(committed) && committed >= 0 && committed <= rows.length);
  for (const [r,n] of [[frozen,0],[current,committed]]) {
    assert.equal(r.server,evidence.server);
    assert.equal(r.total,210+n);
    assert.equal(r.versions,evidence.ledger.version_digest);
    assert.equal(typeof r.prefix,"string");
    assert.match(r.prefix,/^[a-f0-9]{64}$/);
    assert.deepEqual(r.missing,source.prefix.missing_statement_text);
    assert.deepEqual(r.suffix,expected.slice(0,n),"Unexpected ledger suffix");
    assert.equal(r.ledger_access,true);
  }
  assert.equal(frozen.role,rows[0].executor);
  assert.equal(current.prefix,frozen.prefix,"Frozen history changed");
}

// Require the three distinct rehearsed contexts before the first write.
// A valid receipt checks ledger visibility and INSERT only, never general DDL.
export function verifySessions(postgres,admin,delegated) {
  for (const [r,role] of [[postgres,"postgres"],[admin,"supabase_admin"],[delegated,"admin_as_postgres"]]) {
    verifyHistory(postgres,r,0);
    assert.equal(r.role,role,"Missing rehearsal session");
  }
  return {sessionChecks:3,ledgerEntries:210};
}

export function verifyBoundary(frozen, current, committed, phase, profile="original") {
  verifyHistory(frozen,current,committed);
  assert.ok(phase==="after" || phase==="before");
  const index = phase==="before" ? committed : committed-1;
  assert.ok(rows[index], "No entry at this boundary");
  assert.ok(profile==="original" || profile==="ordinary");
  if (profile==="ordinary") {
    assert.equal(frozen.ordinary,true);
    assert.equal(current.ordinary,true);
  }
  assert.equal(current.role,profile==="ordinary"?"postgres":rows[index].executor,"Unexpected database session");
  return {committed,phase,ledgerVerified:true};
}

// Compare independent snapshots at the freeze and after installation.
// No replay, repair or permissions can be triggered by this verifier.
export function verifyOrdinarySnapshot(phase,frozen,current,catalog,flags) {
  assert.ok(phase==="freeze" || phase==="installed");
  const first=phase==="freeze";
  verifyBoundary(frozen,current,first?0:83,first?"before":"after","ordinary");
  assert.deepEqual(catalog,first?restored.baseline_catalog:restored.singleRoleProof.catalog);
  if(first)assert.deepEqual(flags,permissions.flags);
  else assert.equal(flags,undefined);
  return {phase,ledgerEntries:current.total,catalogChecks:6,hosted_authorized:false};
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const args=process.argv.slice(2);
  if (args.length===1 && args[0]==="--print") console.log(JSON.stringify(plan(),null,2));
  else {
    verifyPlan();
    if (!args.length) console.log("Staging plan verified offline. No hosted action.");
    else {
      try {
        const receipt = path => JSON.parse(readFileSync(path,"utf8"));
        if (args[0]==="freeze" || args[0]==="installed") {
          const [phase,frozen,current,catalog,flags]=args;
          assert.equal(args.length,phase==="freeze"?5:4);
          const lines=readFileSync(catalog,"utf8").trim().split(/\r?\n/);
          console.log(verifyOrdinarySnapshot(phase,receipt(frozen),receipt(current),lines,
            flags===undefined?undefined:receipt(flags)));
        } else {
          const ordinary=args[0]==="--ordinary";
          if(ordinary)args.shift();
          assert.equal(args.length,4);
          const [phase,count,baseline,observed]=args;

          if (!ordinary && phase==="sessions") console.log(verifySessions(receipt(count),receipt(baseline),receipt(observed)));
          else {
            assert.match(count,/^(0|[1-9][0-9]?)$/);
            console.log(verifyBoundary(receipt(baseline),receipt(observed),Number(count),phase,ordinary?"ordinary":"original"));
          }
        }
      } catch {
        console.error("Stop. Staging ledger or session could not be confirmed. Do not retry a write.");
        process.exitCode=1;
      }
    }
  }
}

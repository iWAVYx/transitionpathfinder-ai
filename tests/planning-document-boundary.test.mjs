import { readFileSync, readdirSync } from "node:fs";
import { resolve, join } from "node:path";
import assert from "node:assert/strict";
import test from "node:test";

const root = resolve(import.meta.dirname, "..");
const read = path => readFileSync(join(root, path), "utf8");
const proposal = file => read("docs/production-readiness/proposals/" + file);
const documents = read("src/lib/documents.functions.ts");

test("literal goal and action table clients only read, and legacy dynamic writers have no runtime callers", () => {
  const seen = new Set();
  for (const dir of ["src", "supabase/functions"]) {
    for (const file of readdirSync(join(root, dir), {recursive:true})) {
      if (!/\.tsx?$/.test(file)) continue;
      const source = read(join(dir, file));
      if (file !== "lib/planning-records.server.ts")
        assert.doesNotMatch(source, /\b(?:createPlanningRecord|mutatePlanningRecord)\b/, file);
      for (const match of source.matchAll(/\.from\(\s*["'](goals|action_items)["']\s*\)/g)) {
        seen.add(match[1]);
        assert.match(source.slice(match.index + match[0].length), /^\s*\.select\(/, file);
      }
    }
  }
  assert.deepEqual([...seen].sort(), ["action_items", "goals"]);
});

test("reviewed Apply keeps current goals on the transition profile and leaves individual goal creation separate", () => {
  const sql = proposal("document-apply-bound-save.sql");
  assert.match(sql, /'current_goals','transition','education_training_goal'/);
  assert.match(sql, /INSERT INTO public\.transition_profiles/);
  assert.doesNotMatch(sql, /\b(?:insert into|update|delete from)\s+(?:public\.)?(goals|action_items)\b/i);
  const apply = read("src/lib/document-extraction-apply.server.ts");
  assert.match(apply, /metadata\.rpc\("begin_bound_document_apply"/);
  assert.match(apply, /await requestReviewedExtraction\(client, data\)/);
  assert.match(apply, /_outcome: "needs_review"/);
  assert.match(documents, /return saveGoalBatch\(context\.supabase, context\.userId, data\)/);
});

for (const name of ["reserveDocumentUpload", "recoverDocumentUpload", "recoverInterruptedDocumentUpload",
  "registerDocument", "assertCanUploadForStudent", "rescanDocument"]) {
  test(name + " enforces the upload policy before data access", () => {
    const body = documents.split("export const " + name + " =")[1].split("export const ")[0].split(".handler(")[1];
    const guard = body.indexOf("assertProtectedFileUploadsEnabled()");
    assert.ok(guard >= 0);
    assert.doesNotMatch(body.slice(0,guard), /\bawait\b|\.from\(|\.rpc\(|\.storage\b/);
  });
}

test("selected capacity limits and the separate worker's guarded summary claim remain in place", () => {
  assert.match(proposal("document-capacity-selected-policy.sql"), /global_units=32,actor_units=4,student_units=2/);
  const worker = read("supabase/functions/ai-job-processor/index.ts");
  const branch = worker.split('if (j.job_type === "document_summary") {')[1].split("} else {")[0];
  assert.match(branch, /await claimAdmittedSummaryOperation\(supabase, j\)/);
  assert.match(branch, /catch\s*\{[^}]*continue;/);
  assert.doesNotMatch(branch, /\.update\(|\.insert\(/);
  assert.match(worker, /status: isSummary \? "needs_review"/);
});

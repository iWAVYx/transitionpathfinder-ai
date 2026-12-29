import { confirmWorker, stagingHeaders } from "./worker-identity.mjs";
// One protected staging test. Never log a request, secret, student identifier or private response.
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { createClient } from "@supabase/supabase-js";
import { createStudentWithReceipt } from "../../../src/lib/student-lifecycle.server.ts";
import { digest, uuid, preflight, windowSql } from "./gate.mjs";
import { singleReview } from "./intent.mjs";

const env = process.env,
  ref = "qgrertkqbwanerqqemph",
  backend = "https://" + ref + ".supabase.co";
const site = "https://transitionforward-staging.caysi101.workers.dev",
  title = "QA Document Reference";
const hash = (b) => createHash("sha256").update(b).digest("hex");
const secret = env.WORKER_TOKEN,
  pass = env.QA_PASSWORD,
  dbpass = env.PGPASSWORD;
for (const k of ["WORKER_TOKEN", "QA_PASSWORD", "PGPASSWORD"]) delete env[k];
let stage = "preflight",
  browser,
  gate,
  opened = false,
  attempted = false,
  deadline,
  requestError = false;
const phase = (name) => {
  stage = name;
  console.log("Stage:", name);
};
function sql(input) {
  const run = spawnSync(
    "docker",
    [
      "run",
      "--pull=never",
      "--rm",
      "-i",
      "-v",
      env.RUNNER_TEMP + "/ca.crt:/ca.crt:ro",
      "-e",
      "PGPASSWORD",
      "-e",
      "PGSSLMODE=verify-full",
      "-e",
      "PGSSLROOTCERT=/ca.crt",
      "-e",
      "PGCONNECT_TIMEOUT=12",
      "-e",
      "PGHOST=aws-0-ca-central-1.pooler.supabase.com",
      "-e",
      "PGPORT=5432",
      "-e",
      "PGUSER=postgres." + ref,
      "-e",
      "PGDATABASE=postgres",
      "--entrypoint",
      "psql",
      "supabase/postgres@sha256:6291866b0f14119ba3c2e60231b9d893705b1d23b18607fd0738287cfeec8b39",
      "-XqAt",
      "-v",
      "ON_ERROR_STOP=1",
    ],
    {
      input,
      encoding: "utf8",
      timeout: 45000,
      env: { PATH: env.PATH, HOME: env.HOME, PGPASSWORD: dbpass },
    },
  );
  if (run.status !== 0) {
    console.log(
      "SQL stop",
      run.status,
      run.stderr
        ?.match(
          /ERROR:  (permission denied|must be owner|Reference guard refused|relation .* does not exist|syntax error|operator does not exist)/,
        )?.[1]
        ?.split(" ")[0] ?? "unconfirmed",
    );
    throw Error();
  }
  return run.stdout.trim();
}
const read = (s) =>
  sql(
    "BEGIN READ ONLY;SET LOCAL row_security=off;SET LOCAL statement_timeout='12s';" +
      s +
      ";ROLLBACK;",
  );
async function health() {
  for (const host of [site, "https://gentle-forward-reach.lovable.app"]) {
    const res = await fetch(host + "/api/public/env-health", {
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
    assert(res.ok);
    const h = await res.json();
    assert(
      h.hostname === new URL(host).hostname &&
        h.app_env === "staging" &&
        h.vite_app_env === "staging" &&
        h.supabase_project_ref === ref &&
        h.is_production_target === false &&
        h.is_staging_target === true &&
        h.stripe_mode === "sandbox" &&
        h.stripe_livemode === false &&
        h.isolation.ok === true &&
        h.isolation.errors.length === 0 &&
        h.runtime_source_fingerprint ===
          "bf23e0db46e0f11eda0eb4939f043b38c088b31dd6e932251ba8dc7e1d1639ef" &&
        h.runtime_source_file_count === 1283,
    );
    if (host === site) assert.equal(h.git_commit_sha, "f3a7905e8d1773bc5eea46fbab491069d5612e27");
  }
}
async function main() {
  assert(
    env.GITHUB_REPOSITORY === "iWAVYx/transitionpathfinder-ai" &&
      env.GITHUB_REF === "refs/heads/codex/ppt-output-quality-print" &&
      env.GITHUB_RUN_ATTEMPT === "1" &&
      env.GITHUB_ACTIONS === "true",
  );
  assert(env.BACKEND === backend && pass && dbpass && secret && env.PUBLIC_KEY);
  phase("fictional sample verification");
  const payload = JSON.parse(
    readFileSync("docs/production-readiness/proposals/document-storage-provider-probe-plan.json"),
  ).stage_a.payload;
  const bytes = Buffer.from(payload.text);
  assert.equal(hash(bytes), digest);
  assert.equal(bytes.length, 135);
  phase("matching staging sites and empty queue");
  await health();
  assert.equal(sql(preflight), "ok");
  phase("seven synthetic sign-ins");
  const roles = [];
  for (const role of [
    "parent",
    "educator",
    "student",
    "schooladmin",
    "districtadmin",
    "partner",
    "owner",
  ]) {
    const email = "e2e." + role + "@staging.transitionforwardct.test";
    const client = createClient(backend, env.PUBLIC_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: {
        fetch: (input, init) => {
          assert.equal(new URL(input).origin, backend);
          return fetch(input, { ...init, redirect: "error", signal: AbortSignal.timeout(20000) });
        },
      },
    });
    const { data, error } = await client.auth.signInWithPassword({ email, password: pass });
    assert(!error && data.user.email === email && data.session);
    roles.push({ role, id: uuid(data.user.id), client, session: data.session });
  }
  assert.equal(new Set(roles.map((r) => r.id)).size, 7);
  const { id: actor, session, client } = roles[0],
    operator = roles.at(-1).id,
    student = randomUUID();
  assert.equal(
    read(
      `select not exists(select from public.students where first_name='${title}' or id='${student}') and not exists(select from public.license_allocations where (beneficiary_user_id='${actor}' or beneficiary_email='e2e.parent@staging.transitionforwardct.test') and state in ('active','reserved') and license_type='pathway' and student_id is null) and exists(select from public.profiles where id='${actor}' and primary_role='parent' and email='e2e.parent@staging.transitionforwardct.test')`,
    ),
    "t",
  );
  // Temporary staging worker v2 must authenticate before creating the retained student.
  phase("worker identity");
  const worker = await confirmWorker(secret, fetch, session.access_token);
  phase("worker identity " + worker);
  assert.equal(worker, "confirmed");
  browser = await chromium.launch();
  const ctx = await browser.newContext({
    serviceWorkers: "block",
    storageState: {
      cookies: [],
      origins: [
        {
          origin: site,
          localStorage: [{ name: "sb-" + ref + "-auth-token", value: JSON.stringify(session) }],
        },
      ],
    },
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(45000);
  await page.goto(site + "/dashboard", { waitUntil: "domcontentloaded" });
  await page
    .getByRole("heading", { name: "Your Dashboard Widgets", exact: true })
    .first()
    .waitFor();
  phase("one retained student");
  const result = await createStudentWithReceipt(client, actor, {
    expected_viewer_id: actor,
    request_id: student,
    first_name: title,
    last_name: "Synthetic",
    notes: title,
    grade_band: "11-12",
  });
  assert.equal(result.id, student);
  phase("confirm automatic guardian and no seat");
  assert.equal(
    read(
      `select (select count(*)=1 and bool_and(guardian_user_id='${actor}') from public.student_guardians where student_id='${student}') and not exists(select from public.license_allocations where student_id='${student}')`,
    ),
    "t",
  );
  phase("file review");
  await page.goto(site + "/students/" + student + "?tab=documents", {
    waitUntil: "domcontentloaded",
  });
  const panel = page.getByTestId("student-document-section");
  await panel.locator("#doc-type").click();
  await page.getByRole("option", { name: /Something else/ }).click();
  await panel.locator("#doc-title").fill(title);
  await panel.getByRole("checkbox", { name: "Acknowledge privacy notice" }).click();
  await panel
    .locator("input[type=file]")
    .setInputFiles({ name: "fictional-reference.txt", mimeType: "text/plain", buffer: bytes });
  await page.locator("#privacy-review-text").waitFor();
  assert.equal(await page.locator("#privacy-review-text").inputValue(), payload.text);
  await page.getByRole("dialog").getByRole("checkbox").click();
  phase("ready for verified browser submission");
  const review = singleReview(actor, student);
  let reserved,
    upload = 0,
    register = 0;
  await ctx.route("**/*", async (route) => {
    const req = route.request(),
      u = new URL(req.url());
    try {
      if (
        req.method() === "POST" &&
        u.origin === site &&
        req.headers()["x-tsr-serverfn"] === "true"
      ) {
        const raw = req.postData() ?? "";
        if (
          raw.includes('"attempt_id"') &&
          !raw.includes('"upload_attempt_id"') &&
          !raw.includes('"review_context_sha256"')
        ) {
          phase("validate one browser reservation");
          reserved = await review(raw);
          assert(!attempted && !requestError);
          deadline = Date.now() + 14 * 60000;
          gate = windowSql({ ...reserved, student, actor, operator, deadline });
          phase("open restricted admission");
          attempted = true;
          assert.equal(sql(gate.open), "2");
          opened = true;
        }
        if (raw.includes('"upload_attempt_id"')) {
          assert(
            opened &&
              !requestError &&
              upload === 1 &&
              ++register === 1 &&
              Date.now() < deadline &&
              raw.includes(reserved.path) &&
              raw.includes(reserved.review) &&
              raw.includes(digest),
          );
          phase("single registration and scan");
        }
      }
      if (
        u.origin === backend &&
        u.pathname.startsWith("/storage/v1/object/") &&
        ["POST", "PUT", "PATCH", "DELETE"].includes(req.method()) &&
        !u.pathname.startsWith("/storage/v1/object/list/")
      ) {
        assert(
          opened &&
            !requestError &&
            Date.now() < deadline &&
            req.method() === "POST" &&
            ++upload === 1 &&
            u.pathname === "/storage/v1/object/student-documents/" + reserved.path,
        );
        const form = await new Response(req.postDataBuffer(), {
          headers: { "Content-Type": req.headers()["content-type"] },
        }).formData();
        const files = [...form.values()].filter((x) => typeof x !== "string");
        assert.equal(files.length, 1);
        assert.equal(hash(Buffer.from(await files[0].arrayBuffer())), digest);
        phase("one reviewed upload");
      }
      await route.continue();
    } catch {
      requestError = true;
      await route.abort().catch(() => {});
    }
  });
  await page.getByRole("button", { name: "Approve privacy-safe copy" }).click();
  await panel.getByText(title, { exact: true }).first().waitFor({ timeout: 150000 });
  assert(opened && !requestError && upload === 1 && register === 1);
  phase("verify provider handoff");
  const row = JSON.parse(read("select row_to_json(r) from (" + gate.registered + ") r"));
  assert.equal(sql(gate.handoff(row)), "bound");
  assert(Date.now() + 90000 < deadline);
  phase("single targeted summary");
  const res = await fetch(backend + "/functions/v1/ai-job-processor", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(110000),
    headers: {
      ...stagingHeaders(secret, session.access_token),
      "X-Document-Summary-Job": row.job,
    },
  });
  assert(res.ok);
  const receipt = await res.json();
  assert(
    receipt.count === 1 &&
      receipt.processed.length === 1 &&
      receipt.processed[0].id === row.job &&
      receipt.processed[0].ok === true,
  );
  phase("pause and verify receipts");
  assert.equal(sql(gate.pause), "3");
  opened = false;
  assert.equal(read(gate.proof(row)), "1");
  assert.equal(sql(gate.restore), "restored");
  phase("seven role privacy");
  for (const r of roles) {
    phase("private access " + r.role);
    const allowed = r.role === "parent";
    for (const [table, id] of [
      ["students", student],
      ["documents", row.doc],
      ["ai_jobs", row.job],
    ]) {
      const q = await r.client.from(table).select("id").eq("id", id);
      assert(!q.error && q.data.length === Number(allowed));
    }
    const info = await r.client.storage.from("student-documents").info(reserved.path);
    if (allowed) assert(!info.error && info.data.id === row.obj && info.data.version === row.ver);
    else
      assert(
        info.error &&
          ["400", "403", "404"].includes(String(info.error.statusCode ?? info.error.status)) &&
          !info.data,
      );
    const rec = await r.client.rpc("read_document_upload_recovery", {
      _attempt_id: reserved.attempt,
      _review_context_sha256: reserved.review,
    });
    if (allowed) assert(!rec.error && rec.data);
    else assert.equal(rec.error?.code, "42501");
    console.log("Verified", r.role);
  }
  await health();
  phase("completed; independent reconciliation required");
}
try {
  await main();
} catch {
  console.error("Stopped at", stage, "without retries. Reconcile before further actions.");
  process.exitCode = 1;
} finally {
  if (attempted && gate) {
    try {
      const control = read(
        "select revision||':'||paused::text from public.document_operation_control where singleton",
      );
      if (control === "2:false") {
        assert.equal(sql(gate.pause), "3");
        console.log("Paused after interruption; preserve remaining restrictions for review");
      } else assert(["1:true", "3:true"].includes(control));
    } catch {
      console.error("Pause not confirmed. Inspect immediately.");
      process.exitCode = 1;
    }
  }
  await browser?.close();
}

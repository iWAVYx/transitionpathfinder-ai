import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { chromium } from "playwright";
import { createClient } from "@supabase/supabase-js";
import { controlledIntent, sample } from "../controlled-intent.mjs";
import { need, start, bind, restore, retained } from "../planning-window.mjs";
import { checkPublishedPair } from "../completed-sites.mjs";
import pg from "pg";
const ref = "qgrertkqbwanerqqemph",
  backend = "https://" + ref + ".supabase.co",
  site = "https://transitionforward-staging.caysi101.workers.dev";
const env = process.env,
  folder = env.RUNNER_TEMP;
const hash = (v) => createHash("sha256").update(v).digest("hex");
const saved = folder + "/planning-holds.json";
const load = () => JSON.parse(readFileSync(saved, "utf8"));
const save = (rows) => writeFileSync(saved, JSON.stringify(rows), { flag: "wx", mode: 0o600 });
let db,
  browser,
  stage = "protected inputs",
  opened = false;
const step = (v) => {
  stage = v;
  console.log("Checking " + v);
};
const cleanup = process.argv.includes("--restore");
const verify = async () => checkPublishedPair(fetch);
const title = "Fictional Transition Plan";
async function run() {
  need(
    env.BACKEND === backend &&
      env.GITHUB_ACTIONS === "true" &&
      env.GITHUB_RUN_ATTEMPT === "1" &&
      env.GITHUB_EVENT_NAME === "push" &&
      env.GITHUB_REPOSITORY === "iWAVYx/transitionpathfinder-ai" &&
      env.GITHUB_REF === "refs/heads/codex/ppt-output-quality-print",
  );
  const ca = readFileSync(folder + "/ca.crt");
  need(
    hash(ca) === "700723581420dd1ac98fd7e9ac529f0ef210eadcaf87fc868a3ad7d114c2f3b7" &&
      env.PGPASSWORD,
  );
  const password = env.QA_PASSWORD,
    key = env.PUBLIC_KEY;
  db = new pg.Client({
    host: "aws-0-ca-central-1.pooler.supabase.com",
    port: 5432,
    database: "postgres",
    user: "postgres." + ref,
    password: env.PGPASSWORD,
    ssl: { ca, rejectUnauthorized: true },
    connectionTimeoutMillis: 12000,
    query_timeout: 18000,
  });
  delete env.PGPASSWORD;
  delete env.QA_PASSWORD;
  delete env.PUBLIC_KEY;
  db.on("error", () => {
    console.error("Connection interrupted. Reconcile the window.");
    process.exitCode = 1;
  });
  await db.connect();
  await db.query("SET TIME ZONE 'UTC'");
  if (cleanup) {
    await restore(db, load);
    await retained(db);
    console.log("Original restrictions and retained receipt confirmed");
    return;
  }
  need(password && key);
  step("published pair and original evidence");
  await verify();
  const client = createClient(backend, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: (input, init) => {
        need(new URL(input).origin === backend);
        return fetch(input, { ...init, redirect: "error", signal: AbortSignal.timeout(15000) });
      },
    },
  });
  const email = "e2e.parent@staging.transitionforwardct.test";
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  need(!error && data.user.email === email && data.session);
  const actor = data.user.id,
    h = await retained(db);
  need(actor === h.actor);
  const student = h.student;
  browser = await chromium.launch();
  const ctx = await browser.newContext({
    serviceWorkers: "block",
    storageState: {
      cookies: [],
      origins: [
        {
          origin: site,
          localStorage: [
            { name: "sb-" + ref + "-auth-token", value: JSON.stringify(data.session) },
          ],
        },
      ],
    },
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  const url = site + "/students/" + student + "?tab=documents";
  const panel = page.getByTestId("student-document-section");
  const reads = new Set();
  const observed = (req) => {
    const u = new URL(req.url());
    if (
      req.method() === "POST" &&
      ((u.origin === site && req.headers()["x-tsr-serverfn"] === "true") ||
        (u.origin === backend && u.pathname.startsWith("/rest/v1/rpc/")))
    )
      reads.add(u.origin + u.pathname);
  };
  page.on("request", observed);
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await panel.getByText("QA Document Reference", { exact: true }).first().waitFor();
  need((await panel.locator("input[type=file]").count()) === 0);
  page.off("request", observed);
  const end = Date.now() + 480000;
  const intent = await controlledIntent(actor, student, end);
  let bound,
    blocked = false;
  await ctx.route("**/*", async (route) => {
    const req = route.request(),
      u = new URL(req.url());
    try {
      if (!["GET", "HEAD", "OPTIONS"].includes(req.method())) {
        need(!blocked && Date.now() < end);
        if (
          u.origin === site &&
          req.method() === "POST" &&
          req.headers()["x-tsr-serverfn"] === "true"
        ) {
          const raw = req.postData() ?? "";
          if (raw.includes('"upload_attempt_id"')) {
            await intent.register(raw);
            step("one registration and scanner submission");
          } else if (raw.includes('"attempt_id"')) {
            need(!bound && opened);
            bound = await intent.reserve(raw);
            await bind(db, { actor, student, ...bound, end });
            step("one bound reservation");
          } else if (!reads.has(u.origin + u.pathname)) {
            await route.abort();
            return;
          }
        } else if (
          u.origin === backend &&
          u.pathname.startsWith("/storage/v1/object/") &&
          !u.pathname.startsWith("/storage/v1/object/list/")
        ) {
          await intent.file(
            new Request(req.url(), {
              method: req.method(),
              headers: req.headers(),
              body: req.postDataBuffer(),
            }),
          );
          step("exact reviewed copy");
        } else if (
          u.origin !== backend ||
          req.method() !== "POST" ||
          !reads.has(u.origin + u.pathname)
        ) {
          await route.abort();
          return;
        }
      }
      need(!blocked && Date.now() < end);
      await route.continue();
    } catch {
      blocked = true;
      await route.abort().catch(() => {});
    }
  });
  step("restricted picker");
  opened = true;
  try {
    await start(db, actor, save);
    await page.reload({ waitUntil: "domcontentloaded" });
    await panel.locator("#doc-type").click();
    await page.getByRole("option", { name: /Transition plan \/ SOP/i }).click();
    await panel.locator("#doc-title").fill(title);
    await panel.getByRole("checkbox", { name: "Acknowledge privacy notice" }).click();
    await panel.locator("input[type=file]").setInputFiles({
      name: "fictional-plan.txt",
      mimeType: "text/plain",
      buffer: Buffer.from(sample),
    });
    await page.locator("#privacy-review-text").waitFor();
    need((await page.locator("#privacy-review-text").inputValue()) === sample);
    await page.getByRole("dialog").getByRole("checkbox").click();
    await page.getByRole("button", { name: "Approve privacy-safe copy" }).click();
    await panel.getByText(title, { exact: true }).first().waitFor({ timeout: 125000 });
    need(bound && !blocked && intent.sent());
  } finally {
    blocked = true;
    await ctx.close().catch(() => {});
    await restore(db, load);
    opened = false;
  }
  step("paused handoff and exact source");
  await retained(db);
  const { rows } = await db.query(
    `select r.document_id from public.document_registration_completion_receipts r
 join public.documents d on d.id=r.document_id and d.uploaded_by=r.actor_id and d.student_id=r.student_id and d.storage_object_id=r.object_id and d.storage_object_version=r.object_version and d.content_hash=r.content_sha256
 join storage.objects o on o.id=r.object_id and o.version=r.object_version and o.name=r.storage_path and o.bucket_id='student-documents' and o.owner_id=r.actor_id::text
 join public.ai_jobs j on j.id=r.summary_job_id and j.job_type='document_summary' and j.status='queued' and j.attempts=0 and j.student_id=r.student_id
 where r.actor_id=$1 and r.student_id=$2 and r.attempt_id=$3 and r.review_context_sha256=$4 and r.content_sha256=$5 and r.storage_path=$6 and r.disposition='clean_queued'
 and d.scan_status='clean' and d.doc_type='transition-plan' and d.size_bytes=$7 and d.deleted_at is null and d.title=$8
 and (select count(*)=2 from public.documents) and (select count(*)=2 from public.document_upload_attempts)
 and (select count(*)=2 from storage.objects where bucket_id='student-documents')
 and (select paused and remaining=1 and queued=1 and unfinished_jobs=1 from (${readFileSync("tests/database/r5-reference/drain.sql", "utf8").trim().replace(/;$/, "")}) a)`,
    [
      actor,
      student,
      bound.attempt,
      bound.review,
      bound.digest,
      bound.path,
      Buffer.byteLength(sample),
      title,
    ],
  );
  need(rows.length === 1);
  const result = await client.storage.from("student-documents").download(bound.path);
  need(!result.error && hash(Buffer.from(await result.data.arrayBuffer())) === bound.digest);
  const reopened = await browser.newContext({
    serviceWorkers: "block",
    storageState: {
      cookies: [],
      origins: [
        {
          origin: site,
          localStorage: [
            { name: "sb-" + ref + "-auth-token", value: JSON.stringify(data.session) },
          ],
        },
      ],
    },
  });
  const tab = await reopened.newPage();
  await tab.goto(url, { waitUntil: "domcontentloaded" });
  const list = tab.getByTestId("student-document-section");
  for (const label of [title, "QA Document Reference"])
    await list.getByText(label, { exact: true }).first().waitFor();
  need((await list.locator("input[type=file]").count()) === 0);
  await verify();
  console.log("Two documents verified. Upload paused. One summary remains queued. No dispatch.");
}
try {
  await run();
} catch {
  console.error(
    "Stopped during " + stage + ". Do not repeat. Reconcile the original and new records.",
  );
  process.exitCode = 1;
} finally {
  await browser?.close().catch(() => {});
  await db?.end().catch(() => {});
}

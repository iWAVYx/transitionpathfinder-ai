import { activity, inspection, verify } from "./writers.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import { before, sql, pair } from "./pair.mjs";
const { read, sha, source } = await import(
  pathToFileURL(process.cwd() + "/tests/database/pr211-versioned-package.mjs")
);
const { PGlite } = await import(
  process.env.PATHWAY_HISTORY_PGLITE_MODULE
    ? pathToFileURL(process.env.PATHWAY_HISTORY_PGLITE_MODULE).href
    : "@electric-sql/pglite"
);
const baseline = JSON.parse(
  read("docs/production-readiness/evidence/r3-staging-verification-2026-12-15.json"),
);
const flags = JSON.parse(
  read("docs/production-readiness/evidence/r34-storage-permissions-2026-12-16.json"),
).flags;
test("Paired observations on disposable PostgreSQL with fictional ledger and work", async (t) => {
  const db = new PGlite();
  try {
    await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE SCHEMA storage; CREATE SCHEMA auth; CREATE SCHEMA supabase_migrations;
      CREATE TABLE supabase_migrations.schema_migrations(version text,name text,statements text[]);
      CREATE TABLE public.documents(id int,student_id int,uploaded_by int,consent_required boolean,
        consent_acknowledged_at timestamp,storage_path text,archived_at timestamp,deleted_at timestamp);
      CREATE TABLE public.document_pipeline_runs(document_id int,student_id int,stage text,prompt_version text);
      CREATE TABLE public.students(id int PRIMARY KEY);
      GRANT SELECT ON public.students TO authenticated;
      CREATE POLICY fixture ON public.students FOR SELECT USING (false);
      CREATE FUNCTION public.fixture() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN RETURN NEW; END';
      CREATE TRIGGER fixture BEFORE INSERT ON public.students FOR EACH ROW EXECUTE FUNCTION public.fixture(); CREATE TABLE auth.users(id int);
      CREATE TABLE storage.objects(id int,bucket_id text,name text);
      CREATE TABLE public.ai_jobs(job_type text,status text,locked_at timestamp);`);
    await db.query(
      `INSERT INTO supabase_migrations.schema_migrations
      SELECT v,'fiction',CASE WHEN v=ANY($2::text[]) THEN NULL ELSE ARRAY['fictional'] END FROM unnest($1::text[]) v`,
      [source.canonical.slice(0, 210).map((x) => x.version), baseline.ledger.missing],
    );
    await db.exec(`CREATE SCHEMA net; CREATE SCHEMA cron; ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;CREATE TABLE net.http_request_queue(id int);
      CREATE TABLE cron.job(jobname text, schedule text,command text,active boolean);
      INSERT INTO cron.job VALUES
       ('channel-retention-purge','15 3 * * *',' SELECT public.channel_retention_purge(); ',true),
       ('release-expired-license-allocations','17 * * * *',' SELECT public.release_expired_license_allocations(); ',true);`);
    await db.exec(
      "CREATE TABLE cron.job_run_details(end_time timestamp); UPDATE cron.job SET active=false",
    );
    const hold = read("tests/database/r3-window/hold.sql.review");
    const policies = hold.slice(hold.indexOf("CREATE POLICY"), hold.indexOf("DO $verify$"));
    const pre = async () =>
      (await db.exec(before)).flatMap((x) => x.rows).map((x) => Object.values(x)[0]);
    const start = await pre();
    assert.equal(start.length, 11);
    assert.equal(start[10].no_prior_hold, true);
    assert.equal(start[10].known_schedules, true);
    const capture = async () =>
      (await db.exec(sql)).flatMap((x) => x.rows).map((x) => Object.values(x)[0]);
    assert.equal(sql.match(/BEGIN ISOLATION/g).length, 1);
    assert.doesNotMatch(sql, /\b(COMMIT|ALTER|UPDATE|DELETE|COPY|CALL|SET ROLE)\b/i);
    await assert.rejects(capture, /temporary policies/);
    await db.exec("ROLLBACK;" + policies);
    const fixture = async () => {
      const a = await capture();
      assert.equal(a.length, 12);
      a[0] = flags;
      a[1] = { ...a[1], server: baseline.server, ordinary: true, role: "postgres" };
      a.splice(2, 6, ...baseline.observed_catalog);
      return a;
    };
    const fmt = (a) => a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join("\n");
    const one = await fixture(),
      two = await fixture();
    const a = fmt(one),
      b = fmt(two);
    assert.ok(pair(a, b).matched);
    await t.test("post-checkpoint writer observation", async () => {
      const rows = (await db.exec(inspection))
        .flatMap((x) => x.rows)
        .map((x) => Object.values(x)[0]);
      assert.equal(rows.length, 13);
      assert.equal(rows[12].idle, true);
      assert.equal(rows[12].visible, true);
      assert.ok(inspection.startsWith("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;"));
      assert.match(inspection, /ROLLBACK;\s*$/);
      const stamp = async () => (await db.query(activity)).rows[0].json_build_object.stamp;
      await db.exec("SELECT pg_stat_force_next_flush()");
      const prior = await stamp();
      await db.exec("INSERT INTO auth.users VALUES (77); SELECT pg_stat_force_next_flush()");
      assert.notEqual(await stamp(), prior);
      await db.exec("DELETE FROM auth.users");
      assert.match(rows[12].stamp, /^[a-f0-9]{32}$/);
      assert.doesNotMatch(inspection, /\b(COMMIT|ALTER|UPDATE|DELETE|COPY|CALL|SET ROLE)\b/i);
      const w = read(".github/workflows/pr211-staging-freeze-inspection.yml");
      for (const item of [
        sha(inspection),
        "sleep 35",
        "PGSSLMODE=verify-full",
        "env -u PGPASSWORD node tests/database/r3-window/writers.mjs compare",
      ])
        assert.ok(w.includes(item));
      const sample = (changes = {}, elapsed = 35) => {
        const next = structuredClone(two);
        next[11].checked_at = one[11].checked_at + elapsed;
        const ok = { visible: true, idle: true, stamp: rows[12].stamp };
        return fmt([...one, ok, ...next, { ...ok, ...changes }]);
      };
      assert.deepEqual(verify(sample()), {
        matched: true,
        external_activity_confirmed: false,
        ready_for_cutover: false,
        observed_seconds: 35,
        write_counters_stable: true,
      });
      for (const change of [
        { visible: false },
        { idle: false },
        { stamp: "a".repeat(32) },
        { idle: null },
      ])
        assert.throws(() => verify(sample(change)));
      for (const seconds of [2, 200]) assert.throws(() => verify(sample({}, seconds)));
      assert.throws(() => verify(sample().split("\n").slice(1).join("\n")));
    });
    const cli = (mode, input) =>
      spawnSync(process.execPath, ["tests/database/r3-window/pair.mjs", mode], {
        input,
        encoding: "utf8",
      });
    const prepared = one.slice(0, 10).concat(start[10]);
    assert.equal(cli("precheck", fmt(prepared)).status, 0);
    assert.equal(cli("compare", a + "\n" + b).status, 0);
    assert.equal(cli("compare", a + "\n" + a).status, 1);
    const after = await pre();
    assert.equal(after[10].no_prior_hold, false);
    assert.equal(cli("precheck", fmt(one.slice(0, 10).concat(after[10]))).status, 1);
    const bad = cli("precheck", fmt(prepared) + "\nprivate-canary");
    assert.equal(bad.status, 1);
    assert.doesNotMatch(bad.stdout + bad.stderr, /private-canary/);
    for (const [name, i, patch] of [
      ["different prefix", 1, { prefix: "a".repeat(64) }],
      ["missing history", 1, { missing: [] }],
      ["new upload", 9, { objects_empty: false }],
      ["job", 10, { jobs_idle: false }],
      ["http", 10, { http_idle: false }],
      ["schedule", 10, { known_schedules: false }],
      ["visibility", 10, { visibility: false }],
      ["storage RLS", 11, { storage_rls: false }],
      ["hold", 11, { hold_checked: false }],
      ["duplicate timestamp", 11, { checked_at: one[11].checked_at }],
    ])
      await t.test("reject " + name, () => {
        const changed = structuredClone(two);
        Object.assign(changed[i], patch);
        assert.throws(() => pair(a, fmt(changed)));
      });
    assert.throws(() => pair(b, a));
    assert.throws(() => pair(a, b + "\n{}"));
    for (const [what, cmd] of [
      ["reactivated schedule", "UPDATE cron.job SET active=true"],
      ["unfinished schedule", "INSERT INTO cron.job_run_details VALUES(NULL)"],
      ["unexpected schedule", "INSERT INTO cron.job VALUES('other','0 0 * * *','SELECT 1',false)"],
    ]) {
      await t.test("reject " + what, async () => {
        await db.exec(cmd);
        const changed = await fixture();
        assert.equal(changed[10].known_schedules, false);
        assert.throws(() => pair(a, fmt(changed)));
        await db.exec(
          "DELETE FROM cron.job WHERE jobname='other'; UPDATE cron.job SET active=false; DELETE FROM cron.job_run_details",
        );
      });
    }
    await db.exec(
      "UPDATE supabase_migrations.schema_migrations SET name='changed' WHERE statements IS NOT NULL",
    );
    const last = await fixture();
    assert.throws(() => pair(a, fmt(last)));
    await db.exec("DROP POLICY tf211_hold_delete ON storage.objects");
    await assert.rejects(capture, /temporary policies/);
  } finally {
    await db.close();
  }
});

test("Only one protected staging hold with exact SQL and no exported receipts", () => {
  const w = read(".github/workflows/pr211-staging-upload-hold.yml");
  for (const text of [
    sha(before),
    sha(sql),
    sha(read("tests/database/r3-window/hold.sql.review")),
    "environment: staging",
    "github.run_attempt == 1",
    "PGUSER=postgres.qgrertkqbwanerqqemph",
    "PGSSLMODE=verify-full",
    "ON_ERROR_STOP=1",
    "set -euo pipefail",
  ])
    assert.ok(w.includes(text));
  assert.deepEqual(w.match(/secrets\.\w+/g), ["secrets.STAGING_DB_PASSWORD"]);
  assert.doesNotMatch(w, /upload-artifact|workflow_dispatch|pull_request|tee /);
  assert.equal(w.match(/cat "\$dir\/hold.sql.review"/g).length, 1);
  assert.equal(w.match(/staging_psql < "\$RUNNER_TEMP\/post.sql"/g).length, 2);
  assert.ok(w.indexOf(" precheck") < w.indexOf("SET tf.reviewed_phase"));
  assert.ok(w.indexOf("SET tf.reviewed_phase") < w.indexOf('post.sql" || exit'));
});

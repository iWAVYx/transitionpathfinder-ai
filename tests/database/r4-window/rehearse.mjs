import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { randomUUID } from "node:crypto";
import { schemaStages } from "../run-document-grant-full-schema.mjs";
import { read, source } from "../pr211-versioned-package.mjs";
import { verifyOrdinarySnapshot } from "../r34-staging-plan.mjs";
import { approved, apply, receipt, inventory, finalCheck, verifyFinal } from "./sequence.mjs";
import { session, options } from "./session.mjs";
assert.equal(process.env.PGPASSWORD, undefined);
const entries = approved();
const name = "pr211-" + randomUUID();
const docker = (args, input) =>
  execFileSync("docker", args, { input, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();
const base = [
  "exec",
  "-i",
  "-e",
  "PGPASSWORD=postgres",
  "-e",
  "PGHOST=127.0.0.1",
  "-e",
  "PGDATABASE=postgres",
  name,
];
const sql = (input, user = "supabase_admin") =>
  docker([...base, "psql", ...options, "-U", user], input);
let client;
docker([
  "run",
  "--rm",
  "-d",
  "--network",
  "none",
  "--name",
  name,
  "-e",
  "POSTGRES_USER=supabase_admin",
  "-e",
  "POSTGRES_DB=postgres",
  "-e",
  "POSTGRES_PASSWORD=postgres",
  "supabase/postgres:17.6.1.011",
]);
try {
  assert.equal(docker(["inspect", "--format", "{{.HostConfig.NetworkMode}}", name]), "none");
  for (let i = 0; i < 75; i++) {
    try {
      if (sql("SELECT 1;") === "1") break;
    } catch {
      await delay(1000);
    }
  }
  docker(
    [...base, "bash", "-eu"],
    schemaStages(read(".github/workflows/migration-replay.yml"))[0].run,
  );
  const prefix = source.canonical.slice(0, 210);
  for (const row of prefix) sql(read(row.path), "postgres");
  sql(`CREATE SCHEMA IF NOT EXISTS supabase_migrations;
 CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations(version text PRIMARY KEY,name text,statements text[]);
 GRANT USAGE ON SCHEMA supabase_migrations TO postgres;
 GRANT SELECT,INSERT ON supabase_migrations.schema_migrations TO postgres;
 CREATE SCHEMA IF NOT EXISTS net;
 CREATE TABLE IF NOT EXISTS net.http_request_queue(id integer);
 CREATE SCHEMA IF NOT EXISTS cron;
 CREATE TABLE IF NOT EXISTS cron.job(active boolean);
 CREATE TABLE IF NOT EXISTS cron.job_run_details(end_time timestamptz);
 UPDATE cron.job SET active=false;
 GRANT USAGE ON SCHEMA net,cron TO postgres;
 GRANT SELECT ON net.http_request_queue,cron.job,cron.job_run_details TO postgres;
 ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
 ALTER TABLE storage.objects OWNER TO supabase_storage_admin;
 GRANT TRIGGER,SELECT ON storage.objects TO postgres;`);
  const quote = (s) => "'" + s.replaceAll("'", "''") + "'";
  sql(
    prefix
      .map(
        (r) =>
          "INSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES (" +
          quote(r.version) +
          "," +
          quote(r.path.split("/").pop().slice(15, -4)) +
          "," +
          (source.prefix.missing_statement_text.includes(r.version)
            ? "NULL"
            : "ARRAY[" + quote(read(r.path)) + "]") +
          ");",
      )
      .join("\n"),
  );
  sql(String.raw`SET search_path=pg_catalog;
      DO $fixture$
      DECLARE r record;
      BEGIN
        FOR r IN SELECT * FROM (
          SELECT row_number() OVER (ORDER BY p.oid::regprocedure::text COLLATE "C")-1 AS i,
            pg_get_functiondef(p.oid) AS ddl, prosrc
          FROM pg_proc p WHERE pronamespace='public'::regnamespace AND prokind='f'
          AND NOT EXISTS(SELECT FROM pg_depend d WHERE d.classid='pg_proc'::regclass AND d.objid=p.oid AND deptype='e')
        ) f WHERE i IN(0,4,13,29,30,34,50,52,53,55,56,57,58,59,63,64,74,82,83,91,97)
        LOOP
          EXECUTE replace(r.ddl,r.prosrc,replace(r.prosrc,E'\n',E'\r\n'));
        END LOOP;
      END $fixture$;`);
  const hold = read("tests/database/r3-window/hold.sql.review");
  sql(hold.slice(hold.indexOf("CREATE POLICY"), hold.indexOf("DO $verify$")));
  client = session(
    [...base, "psql", ...options, "-U", "postgres", "-v", "VERBOSITY=verbose"],
    process.env,
  );
  const { query } = client;
  const frozen = JSON.parse(await query(receipt));
  inventory(
    "document-upload-chain",
    JSON.parse(
      await query(read("docs/production-readiness/proposals/document-upload-chain-preflight.sql")),
    ),
  );
  await apply(entries, frozen, query, (phase, n) => {
    if (phase === "submitting") console.log("Disposable entry", n);
  });
  verifyOrdinarySnapshot(
    "installed",
    frozen,
    JSON.parse(await query(receipt)),
    (await query(read("tests/database/r3-staging-catalog.sql"))).split("\n"),
  );
  verifyFinal(await query(finalCheck));
  console.log("Disposable installation and verification passed.");
} finally {
  client?.close();
  docker(["rm", "-f", name]);
}

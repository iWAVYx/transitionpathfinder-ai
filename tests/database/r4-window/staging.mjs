import { execFileSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";
import { session, options } from "./session.mjs";
import { approved, install } from "./sequence.mjs";

const {
  GITHUB_ACTIONS,
  GITHUB_REPOSITORY,
  GITHUB_REF,
  GITHUB_RUN_ATTEMPT,
  RUNNER_TEMP,
  PGPASSWORD,
} = process.env;
delete process.env.PGPASSWORD;
assert.ok(
  GITHUB_ACTIONS === "true" &&
    GITHUB_REPOSITORY === "iWAVYx/transitionpathfinder-ai" &&
    GITHUB_REF === "refs/heads/codex/ppt-output-quality-print" &&
    GITHUB_RUN_ATTEMPT === "1" &&
    process.env.R4_WINDOW === "50100594585" &&
    PGPASSWORD?.trim(),
);
const args = [
  "run",
  "--rm",
  "-i",
  "-v",
  RUNNER_TEMP + "/ca.crt:/ca.crt:ro",
  "-e",
  "PGPASSWORD",
  "-e",
  "PGSSLMODE=verify-full",
  "-e",
  "PGSSLROOTCERT=/ca.crt",
  "-e",
  "PGCONNECT_TIMEOUT=15",
  "-e",
  "PGHOST=aws-0-ca-central-1.pooler.supabase.com",
  "-e",
  "PGPORT=5432",
  "-e",
  "PGUSER=postgres.qgrertkqbwanerqqemph",
  "-e",
  "PGDATABASE=postgres",
  "--entrypoint",
  "psql",
  "sha256:6291866b0f14119ba3c2e60231b9d893705b1d23b18607fd0738287cfeec8b39",
  ...options,
  "-v",
  "VERBOSITY=verbose",
];
const env = { ...process.env, PGPASSWORD };
let connection,
  stage = "freeze",
  entry = 0;
try {
  const entries = approved();
  await install({
    entries,
    sites: () =>
      execFileSync(process.execPath, ["tests/database/r3-window/sites.mjs"], { stdio: "inherit" }),
    observe: (input) =>
      execFileSync("docker", args, {
        input,
        encoding: "utf8",
        timeout: 90000,
        env,
        stdio: ["pipe", "pipe", "ignore"],
      }).trim(),
    wait: () => delay(35000),
    query: (sql) => (connection ??= session(args, env)).query(sql),
    progress: (phase, n) => {
      stage = phase;
      entry = n;
      console.log(phase, n);
    },
  });
  console.log(
    "Verified 293 ledger entries, paused 32/4/2 limits, catalog, public routines, storage and drains. Keep staging paused.",
  );
} catch {
  console.error("STOP. Reconcile independently. No retry.", stage, entry, connection?.code() || "");
  process.exitCode = 1;
} finally {
  connection?.close();
}

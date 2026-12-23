import pg from "pg";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

import { createRuntimeSourceFingerprint } from "../../../../scripts/runtime-source-fingerprint.mjs";
import { ref } from "./boundary.mjs";
import { run, permitted, restore } from "./summary.mjs";
const env = process.env;
let phase = "protected inputs";
let client;
function stop() {
  console.error(
    "Stopped during " +
      phase +
      ". Verify the original receipt and dispatch record before proceeding.",
  );
  process.exitCode = 1;
}
try {
  const permit = JSON.parse(
    readFileSync(new URL("./summary-permit.json", import.meta.url), "utf8"),
  );
  const cleanup = process.argv[2] === "restore";
  permitted(env, permit, cleanup);
  if (
    !(cleanup ? ["PGPASSWORD"] : ["QA_PASSWORD", "PGPASSWORD", "WORKER_TOKEN", "PUBLIC_KEY"]).every(
      (k) => env[k]?.trim(),
    )
  )
    throw Error();
  const source = createRuntimeSourceFingerprint();
  if (source.fingerprint !== permit.source || source.fileCount !== 1283) throw Error();
  const ca = readFileSync(env.RUNNER_TEMP + "/ca.crt");
  if (
    createHash("sha256").update(ca).digest("hex") !==
    "700723581420dd1ac98fd7e9ac529f0ef210eadcaf87fc868a3ad7d114c2f3b7"
  )
    throw Error();
  client = new pg.Client({
    host: "aws-0-ca-central-1.pooler.supabase.com",
    database: "postgres",
    port: 5432,
    user: "postgres." + ref,
    password: env.PGPASSWORD,
    ssl: { ca, rejectUnauthorized: true },
    connectionTimeoutMillis: 12000,
    query_timeout: 15000,
  });
  delete env.PGPASSWORD;
  client.on("error", () => {
    stop();
    process.exit(1);
  });
  phase = "isolated database connection";
  await client.connect();
  await client.query("SET TIME ZONE 'UTC'");
  if (cleanup) {
    await restore(client);
    console.log("Original restrictions confirmed");
  } else {
    await run({
      env,
      permit,
      db: client,

      stage: (name) => {
        phase = name;
        console.log("Checking " + name);
      },
    });
    console.log("Summary, settlement, activity, guard restoration and seven roles verified.");
  }
} catch {
  stop();
} finally {
  try {
    await client?.end();
  } catch {
    stop();
  }
}

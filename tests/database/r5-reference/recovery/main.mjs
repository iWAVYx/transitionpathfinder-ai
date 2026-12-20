import pg from "pg";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { scanUploadedDocument } from "../../../../src/lib/document-av-scan.server.ts";
import { createRuntimeSourceFingerprint } from "../../../../scripts/runtime-source-fingerprint.mjs";
import { ref, run, permitted } from "./boundary.mjs";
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
  const permit = JSON.parse(readFileSync(new URL("./approved-run.json", import.meta.url), "utf8"));
  permitted(env, permit);
  if (
    !["QA_PASSWORD", "PGPASSWORD", "WORKER_TOKEN", "PUBLIC_KEY", "CLOUDMERSIVE_API_KEY"].every(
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
  await run({
    env,
    permit,
    db: client,
    scan: scanUploadedDocument,
    stage: (name) => {
      phase = name;
      console.log("Checking " + name);
    },
  });
  console.log(
    "Registration and one queued summary verified. Processing remains paused. Independent reconciliation required.",
  );
} catch {
  stop();
} finally {
  try {
    await client?.end();
  } catch {
    stop();
  }
}

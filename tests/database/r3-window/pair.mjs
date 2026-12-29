import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
const mod = (name) => import(pathToFileURL(resolve("tests/database/" + name + ".mjs")));
const { compare } = await mod("r3-final-review");
const { query } = await mod("r3-freeze-inspection");
const digest = (v) => createHash("sha256").update(v).digest("hex");
const hold = readFileSync(new URL("./check.sql.review", import.meta.url), "utf8");
assert.equal(digest(hold), "e25faed89a53e6f6298633f983ae35a0410b5ca65465b428cdac7dc047a6ff38");
assert.equal(digest(query()), "2be0e2be51056981f35ef2c29b292d131f4c299f4ca34e16032b950a0a106dc7");
// The two pre-flight jobs must still exist, disabled, with no running or unknown jobs.
export const before = query()
  .replace(
    "SELECT count(*)=2 AND",
    "SELECT count(*)=2 AND count(*) FILTER (WHERE active IS FALSE)=2 AND",
  )
  .replace(
    "FROM cron.job WHERE active)",
    `FROM cron.job) AND NOT EXISTS(SELECT FROM cron.job_run_details WHERE end_time IS NULL) AND NOT row_security_active('cron.job_run_details'::regclass)`,
  );
export const sql = before
  .replace("'no_prior_hold',NOT EXISTS", "'hold_present',EXISTS")
  .replace(/ROLLBACK;\s*$/, () =>
    hold.replace("BEGIN READ ONLY;", "").replace(
      "ROLLBACK;",
      `
SELECT json_build_object('checked_at',extract(epoch FROM clock_timestamp()),
  'storage_rls',(SELECT relrowsecurity FROM pg_class WHERE oid='storage.objects'::regclass),
  'hold_checked',true);
ROLLBACK;`,
    ),
  );
export function pair(first, second) {
  let last = 0,
    hash;
  for (const raw of [first, second]) {
    const rows = raw.trim().split(/\r?\n/);
    assert.equal(rows.length, 12);
    const { checked_at, storage_rls, hold_checked } = JSON.parse(rows.pop());
    assert.ok(
      storage_rls === true &&
        hold_checked === true &&
        Number.isFinite(checked_at) &&
        checked_at > last,
    );
    last = checked_at;
    assert.deepEqual(JSON.parse(rows[10]), {
      jobs_idle: true,
      http_idle: true,
      known_schedules: true,
      hold_present: true,
      client_roles: true,
      visibility: true,
    });
    assert.ok(Object.values(compare(rows.slice(0, 10).join("\n"))).every(Boolean));
    const current = digest(rows.join("\n"));
    if (hash) assert.ok(hash === current);
    hash = current;
  }
  return { matched: true, external_activity_confirmed: false, ready_for_cutover: false };
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    if (process.argv[2] === "before") process.stdout.write(before);
    else if (process.argv[2] === "precheck") {
      const rows = readFileSync(0, "utf8").trim().split(/\r?\n/);
      assert.equal(rows.length, 11);
      const flags = JSON.parse(rows.pop());
      const { verifyActivity } = await mod("r3-freeze-inspection");
      verifyActivity(flags);
      assert.ok(Object.values(compare(rows.join("\n"))).every(Boolean));
      console.log("Pre-hold inspection passed with both schedules disabled.");
    } else if (process.argv[2] === "sql") process.stdout.write(sql);
    else {
      assert.equal(process.argv[2], "compare");
      const lines = readFileSync(0, "utf8").trim().split(/\r?\n/);
      assert.equal(lines.length, 24);
      console.log(JSON.stringify(pair(lines.slice(0, 12).join("\n"), lines.slice(12).join("\n"))));
    }
  } catch {
    console.error("Stop. Incomplete or changed staging observations.");
    process.exitCode = 1;
  }
}

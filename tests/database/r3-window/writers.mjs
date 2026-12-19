import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { sql, pair } from "./pair.mjs";

// Statistics include service-role DML. Locks include blocked and prepared writers.
// This is an observation interval, never a guarantee against future connections.
export const activity = `
WITH tracked AS (
  SELECT c.oid, n.nspname, c.relfilenode
  FROM pg_class c JOIN pg_namespace n ON c.relnamespace=n.oid
  WHERE n.nspname IN ('public','storage','auth','supabase_migrations')
    AND c.relkind IN ('r','p','m')
)
SELECT json_build_object(
  'visible',current_setting('track_counts')='on' AND count(DISTINCT nspname)=4
     AND count(t.oid)=count(s.relid)
     AND bool_and(s.n_tup_ins IS NOT NULL AND s.n_tup_upd IS NOT NULL AND s.n_tup_del IS NOT NULL),
  'idle',NOT EXISTS (
    SELECT FROM pg_locks l JOIN tracked x ON x.oid=l.relation
    WHERE l.database=(SELECT oid FROM pg_database WHERE datname=current_database())
      AND l.locktype='relation' AND l.pid IS DISTINCT FROM pg_backend_pid()
      AND l.mode IN ('RowExclusiveLock','ShareRowExclusiveLock','ExclusiveLock','AccessExclusiveLock')
  ),
  'stamp',md5(jsonb_build_array(pg_postmaster_start_time(),
    (SELECT stats_reset FROM pg_stat_database WHERE datname=current_database()),
    jsonb_agg(jsonb_build_array(t.oid,t.relfilenode,s.n_tup_ins,s.n_tup_upd,s.n_tup_del)
      ORDER BY t.oid))::text)
) FROM tracked t LEFT JOIN pg_stat_all_tables s ON t.oid=s.relid;
`;
export const inspection = sql.replace(/ROLLBACK;\s*$/, activity + "ROLLBACK;\n");

export function verify(text) {
  const lines = text.trim().split(/\r?\n/);
  assert.equal(lines.length, 26);
  const first = lines.slice(0, 13),
    second = lines.slice(13);
  const [a, b] = [first, second].map((rows) => JSON.parse(rows.pop()));
  const result = pair(first.join("\n"), second.join("\n"));
  const elapsed = JSON.parse(second[11]).checked_at - JSON.parse(first[11]).checked_at;
  assert.ok(elapsed >= 30 && elapsed <= 150, "interval");
  assert.ok(a.visible === true && b.visible === true, "visibility");
  assert.ok(a.idle === true && b.idle === true, "locks");
  assert.match(a.stamp, /^[a-f0-9]{32}$/);
  assert.equal(a.stamp, b.stamp, "activity");
  return { ...result, observed_seconds: Math.floor(elapsed), write_counters_stable: true };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    if (process.argv[2] === "sql") process.stdout.write(inspection);
    else {
      assert.equal(process.argv[2], "compare");
      console.log(JSON.stringify(verify(readFileSync(0, "utf8"))));
    }
  } catch (error) {
    const reason = ["interval", "visibility", "locks", "activity"].includes(error.message)
      ? error.message
      : "baseline or incomplete observations";
    console.error("Stop before entry 1. Check " + reason + ".");
    process.exitCode = 1;
  }
}

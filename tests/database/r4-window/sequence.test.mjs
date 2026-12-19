import test from "node:test";
import assert from "node:assert/strict";
import { read, source, sha } from "../pr211-versioned-package.mjs";
import { stagingRows } from "../r3-staging-profile.mjs";
import { apply, approved, receipt, verifyFinal } from "./sequence.mjs";
const entries = approved(),
  rows = stagingRows();
const evidence = JSON.parse(
  read("docs/production-readiness/evidence/r3-staging-verification-2026-12-15.json"),
);
function snapshot(n) {
  return {
    total: 210 + n,
    server: evidence.server,
    ordinary: true,
    role: "postgres",
    ledger_access: true,
    versions: evidence.ledger.version_digest,
    prefix: "0".repeat(64),
    missing: evidence.ledger.missing,
    suffix: rows.slice(0, n).map((r) => [r.version, r.name, sha(r.sql)]),
  };
}
for (const stop of ["lost", "wrong ledger", "freeze drift", "before write", "extraction"]) {
  test("No retry or later submission on " + stop, async () => {
    let n = 0;
    await assert.rejects(
      apply(
        entries,
        snapshot(0),
        async (sql) => {
          if (sql === receipt) return JSON.stringify(snapshot(stop === "wrong ledger" ? 0 : n));
          if (sql.endsWith(receipt))
            return (
              (stop === "freeze drift" ? "f" : "t") +
              "\n" +
              JSON.stringify(snapshot(stop === "before write" ? 1 : n))
            );
          if (sql.includes("atomic-extraction-preflight-v1")) {
            assert.equal(n, 34);
            return "{}";
          }
          assert.equal(sql, entries[n]);
          n++;
          if (stop === "lost") throw Error("unconfirmed");
          return "";
        },
        () => {},
      ),
    );
    assert.equal(
      n,
      { lost: 1, "wrong ledger": 1, "freeze drift": 0, "before write": 0, extraction: 34 }[stop],
    );
  });
}
test("Check reviewed public routines and paused limits", () => {
  const records = JSON.parse(read(source.routine_reference.path))
    .filter(
      (r) =>
        r.schema === "public" &&
        (r.owner === "postgres" ||
          [
            "begin_document_operation",
            "finish_document_operation",
            "inspect_document_operation_drain",
            "set_document_operation_pause",
          ].includes(r.routine)),
    )
    .map((r) => ({ ...r, owner: "postgres" }));
  const output = () => "t|32|4|2\n6\n1\n3\n" + JSON.stringify(records);
  verifyFinal(output());
  assert.throws(() => verifyFinal(output().replace("t|32", "f|32")));
  records[0].anon = !records[0].anon;
  assert.throws(() => verifyFinal(output()));
});
test("Protected database-only job", () => {
  const w = read(".github/workflows/pr211-staging-install.yml");
  assert.match(w, /needs: rehearsal/);
  assert.match(w, /environment: staging/);
  assert.deepEqual(w.match(/secrets\.\w+/g), ["secrets.STAGING_DB_PASSWORD"]);
  assert.doesNotMatch(w, /workflow_dispatch|upload-artifact|pull_request|wrangler/);
});

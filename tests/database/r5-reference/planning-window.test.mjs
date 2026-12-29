import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { tables, scoped, restore, start, signature } from "./planning-window.mjs";
import { digest } from "./gate.mjs";
const student = randomUUID(),
  attempt = randomUUID(),
  actor = randomUUID();
const b = {
  actor,
  student,
  attempt,
  path: student + "/" + attempt + "-privacy-safe-document.txt",
  digest: "a".repeat(64),
  review: "b".repeat(64),
  end: Date.now() + 480000,
};
test("Only the reservation, registration and storage insert are opened", () => {
  const sql = scoped(b);
  assert.equal(sql.split("ALTER TABLE").length, 4);
  for (const i of [0, 1, 3]) assert.ok(sql.includes("public." + tables[i] + " "));
  for (const i of [2, 4]) assert.ok(!sql.includes(tables[i]));
  assert.ok(sql.includes("operation_kind='register' AND admitted_revision=6"));
  assert.equal(sql.split("clock_timestamp()").length, 5);
});
for (const [i, patch] of [
  { student: actor },
  { actor: attempt },
  { attempt: randomUUID() },
  { path: b.path + "x" },
  { digest },
  { digest: "" },
  { review: "x" },
  { end: NaN },
].entries())
  test("Reject mismatched upload " + i, () => assert.throws(() => scoped({ ...b, ...patch })));
const rows = tables
  .slice()
  .sort()
  .map((name) => ({ name, def: "CHECK ((false IS TRUE)) NOT VALID" }));
test("Reject incomplete or reordered restoration records", () => {
  assert.throws(() => signature(rows.slice(1)));
  assert.throws(() => signature(rows.slice().reverse()));
});
for (const [rev, paused] of [
  [5, false],
  [6, false],
  [6, true],
  [7, false],
  [8, false],
])
  test("Refuse unrelated revision or missing original guard " + rev + " " + paused, async () => {
    const seen = [];
    const db = {
      async query(q) {
        seen.push(q);
        return { rows: [{ paused, rev, operator: actor }] };
      },
    };
    await assert.rejects(restore(db, () => rows));
    assert.ok(!seen.some((q) => /set_document_operation_pause|alter table|alter policy/i.test(q)));
    assert.equal(seen.at(-1), "ROLLBACK");
  });
test("Never resume a second time", async () => {
  const db = {
    async query() {
      return { rows: [{ paused: true, rev: 7, operator: actor }] };
    },
  };
  await assert.rejects(start(db, actor, () => assert.fail()));
});

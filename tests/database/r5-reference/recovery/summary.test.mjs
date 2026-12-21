import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { permitted, once, restore, allow } from "./summary.mjs";
const env = {
  GITHUB_ACTIONS: "true",
  GITHUB_REPOSITORY: "iWAVYx/transitionpathfinder-ai",
  GITHUB_REF: "refs/heads/codex/ppt-output-quality-print",
  GITHUB_EVENT_NAME: "push",
  GITHUB_RUN_ATTEMPT: "1",
  BACKEND: "https://qgrertkqbwanerqqemph.supabase.co",
};
const p = {
  project: "qgrertkqbwanerqqemph",
  mode: "single-summary",
  job: "e2f7610bd66d32ba303d09983b4e9f3fcfb81329ce4769e39a5cf8f51c1948e3",
  guards: "0269f2ccd79ace97196506f1af6a98c0",
  worker: "c71d4b7ea855b5c827dc6da737c57392608b483bcb045a71cfbc87699b12e905",
  until: Date.now() + 300000,
};
test("expected scope", () => permitted(env, p));
for (const field of Object.keys(env))
  test("reject " + field, () => assert.throws(() => permitted({ ...env, [field]: "other" }, p)));
for (const field of Object.keys(p))
  test("reject " + field, () => assert.throws(() => permitted(env, { ...p, [field]: "other" })));
test("expired permit permits restoration only", () => {
  const old = { ...p, until: 0 };
  assert.throws(() => permitted(env, old));
  permitted(env, old, true);
});
const job = randomUUID();
for (const fault of [
  "normal",
  "start",
  "expired",
  "refused",
  "missing",
  "network",
  "claim-check",
  "wrong-job",
  "duplicate",
  "failed",
  "close",
  "in-flight",
]) {
  test("single dispatch and restore " + fault, async () => {
    let sends = 0,
      closes = 0,
      finish;
    const run = once({
      stage: () => {},
      job,
      end: Date.now() + (fault === "expired" ? 0 : 30000),
      start: async () => {
        if (fault === "start") throw Error();
      },
      close: async () => {
        closes++;
        if (fault === "close") throw Error();
        finish?.();
      },
      claimed: async () => {
        if (fault === "claim-check") throw Error();
        return true;
      },
      request: async () => {
        sends++;
        if (fault === "network") throw Error();
        if (fault === "in-flight")
          await new Promise((done) => {
            finish = done;
          });
        if (fault === "missing") return new Response("bad");
        const item = { id: fault === "wrong-job" ? randomUUID() : job, ok: fault !== "failed" };
        return Response.json(
          { count: 1, processed: fault === "duplicate" ? [item, item] : [item] },
          { status: fault === "refused" ? 409 : 200 },
        );
      },
    });
    if (["normal", "in-flight"].includes(fault)) await run;
    else await assert.rejects(run);
    assert.equal(sends, ["start", "expired"].includes(fault) ? 0 : 1);
    assert.equal(closes, 1);
  });
}
for (const mode of ["untouched", "open", "closed", "unrelated", "changed"]) {
  test("cleanup " + mode, async () => {
    let paused = mode !== "open" && mode !== "unrelated",
      rev = mode === "untouched" ? 3 : paused ? 5 : 4,
      ddl = 0;
    const db = {
      query: async (q) => {
        if (q.includes("as changed")) {
          rev++;
          paused = true;
          return { rows: [{ changed: { revision: rev, paused } }] };
        }
        if (q.includes("select paused,revision"))
          return {
            rows: [
              {
                rev,
                paused,
                guards: mode === "changed" ? "other" : p.guards,
                operator: randomUUID(),
              },
            ],
          };
        if (q.includes("pg_get_constraintdef(oid) def"))
          return { rows: [{ def: mode === "unrelated" ? "unknown" : p.job }] };
        if (q.startsWith("ALTER TABLE")) {
          assert.match(q, /false\) IS TRUE/);
          ddl++;
        }
      },
    };
    if (mode === "unrelated" || mode === "changed") await assert.rejects(restore(db));
    else await restore(db);
    assert.equal(ddl, mode === "open" ? 1 : 0);
  });
}
test("reject unexpected SQL inputs", () => {
  const h = {
    actor: randomUUID(),
    student: randomUUID(),
    doc: randomUUID(),
    attempt: randomUUID(),
    object: randomUUID(),
    job,
    review: "a".repeat(64),
    version: "v1",
  };
  h.path = h.student + "/" + h.attempt + "-privacy-safe-document.txt";
  assert.ok(allow(h, Date.now()).includes(job));
  for (const name of Object.keys(h)) assert.throws(() => allow({ ...h, [name]: "'" }, Date.now()));
});

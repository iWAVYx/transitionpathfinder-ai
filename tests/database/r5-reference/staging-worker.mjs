// Build only the isolated staging worker. No deploy, config change or network.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, basename } from "node:path";
import assert from "node:assert/strict";
const sha = data => createHash("sha256").update(data).digest("hex");
const { worker } = JSON.parse(readFileSync("docs/production-readiness/proposals/pr211-release-candidate.json"));
assert.equal(worker.length, 4);
const files = worker.map(({ path, sha256 }) => {
  const src = readFileSync(path, "utf8");
  assert.equal(sha(src), sha256);
  if (basename(path) !== "index.ts") return [basename(path), src];
  assert.equal(sha256, "76b082c241342cd45c6d70561a1d884c40cd9b97ff4fcf5a35aa810fb8c2a307");
  const guard = readFileSync("tests/database/r5-reference/staging-auth.ts.inc", "utf8");
  const updated = 'import { timingSafeEqual } from "node:crypto";\n' +
    src.replace('  // Require service-role bearer token.', guard + '\n  // Require service-role bearer token.')
      .replace('if (authHeader !== expected)', 'if (authHeader !== expected && !selectedActor)')
      .replace('jobs[0].attempts !== 0', 'jobs[0].attempts !== 0 || (selectedActor && jobs[0].triggered_by_user_id !== selectedActor)');
  assert.equal(sha(updated), "e15a05e0927a7d157cccfd27ba4e5d84c1b7266429c24bb02b4ea43c823d71e9");
  return [basename(path), updated];
});
const dest = process.argv[2];
assert(dest && dest.startsWith("/") && !dest.includes(".."));
mkdirSync(dest, { recursive: false, mode: 0o700 });
for (const [name, src] of files) {
  writeFileSync(join(dest, name), src, { flag:"wx", mode:0o600 });
  console.log(name, sha(src));
}

import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { randomUUID } from "node:crypto";

export const options = ["-XqAt", "-v", "ON_ERROR_STOP=1"];
// One session. Do not resubmit on EOF, a lost acknowledgement or a SQL error.
export function session(args, env) {
  const child = spawn("docker", args, { env, stdio: ["pipe", "pipe", "pipe"] });
  let state = "";
  child.stderr.on("data", (chunk) => {
    const match = chunk.toString().match(/ERROR:\s+([0-9A-Z]{5}):/);
    if (match) state = match[1];
  });
  child.stdin.on("error", () => child.kill());
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity })[
    Symbol.asyncIterator
  ]();
  const query = async (sql) => {
    const marker = randomUUID();
    const timer = setTimeout(() => child.kill(), 120000);
    try {
      child.stdin.write(sql + "\nSELECT '" + marker + "';\n");
      const result = [];
      for (;;) {
        const { value, done } = await lines.next();
        if (done) throw Error("lost acknowledgement");
        if (value === marker) return result.join("\n").trim();
        result.push(value);
      }
    } finally {
      clearTimeout(timer);
    }
  };
  return { query, close: () => child.stdin.end(), code: () => state };
}

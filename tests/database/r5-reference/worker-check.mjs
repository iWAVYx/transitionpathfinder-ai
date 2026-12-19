import { confirmWorker } from "./worker-identity.mjs";
const { GITHUB_ACTIONS, GITHUB_REPOSITORY, GITHUB_REF, GITHUB_RUN_ATTEMPT, WORKER_TOKEN } = process.env;
delete process.env.WORKER_TOKEN;
if (GITHUB_ACTIONS !== "true" || GITHUB_REPOSITORY !== "iWAVYx/transitionpathfinder-ai" ||
    GITHUB_REF !== "refs/heads/codex/ppt-output-quality-print" || GITHUB_RUN_ATTEMPT !== "1")
  throw Error("Protected staging only");
const result = await confirmWorker(WORKER_TOKEN);
console.log("Staging worker preflight:", result);
if (result !== "confirmed") process.exitCode = 1;

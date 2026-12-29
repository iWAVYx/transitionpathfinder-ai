import { checkSites } from "./recovery/boundary.mjs";
import { confirmWorker } from "./worker-identity.mjs";
const { GITHUB_ACTIONS, GITHUB_REPOSITORY, GITHUB_REF, GITHUB_RUN_ATTEMPT, WORKER_TOKEN } = process.env;
delete process.env.WORKER_TOKEN;
if (GITHUB_ACTIONS !== "true" || GITHUB_REPOSITORY !== "iWAVYx/transitionpathfinder-ai" ||
    GITHUB_REF !== "refs/heads/codex/ppt-output-quality-print" || GITHUB_RUN_ATTEMPT !== "1")
  throw Error("Protected staging only");
// Stop before sign-in if either staging publication changes after local review.
await checkSites(
  (url) => fetch(url, { redirect: "error", cache: "no-store", signal: AbortSignal.timeout(15000) }),
  {
    cloudflare: "a855062ad716fa42405869eadbf63cb475412e60",
    lovable: "7d659065c6419007d2f431f87fa01707f3b37f9c",
    lovableBuild: "dev",
    source: "6360642d69bdba6fde28823e7dbcece558be852c348d2cf9eba3426cef8c83ee",
  },
);
async function verify() {
  try {
    const email = "e2e.parent@staging.transitionforwardct.test";
    if (!process.env.PUBLIC_KEY || !process.env.QA_PASSWORD) return "incomplete sign-in settings";
    const response = await fetch("https://qgrertkqbwanerqqemph.supabase.co/auth/v1/token?grant_type=password", {
      method:"POST", redirect:"error", signal:AbortSignal.timeout(15000),
      headers:{apikey:process.env.PUBLIC_KEY,"Content-Type":"application/json"},
      body:JSON.stringify({email,password:process.env.QA_PASSWORD}),
    });
    if (!response.ok) return "staging sign-in refused";
    const data = await response.json();
    if (data.user?.email !== email || !data.access_token) return "staging sign-in incomplete";
    return await confirmWorker(WORKER_TOKEN, fetch, data.access_token);
  } catch { return "staging sign-in inconclusive"; }
}
const result = await verify();
console.log("Staging worker preflight:", result);
if (result !== "confirmed") process.exitCode = 1;

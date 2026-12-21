// Keep the original reservation checks for regression tests. The protected
// entry point now checks only the independently reconciled registered sample.
import { checkRegistered } from "./registered-reader.mjs";
import { checkSites } from "./recovery/boundary.mjs";
// Never log response data, identifiers, request paths, credentials or file content.
import { createHash } from "node:crypto";
import { strict as assert } from "node:assert";
import { pathToFileURL } from "node:url";

const ref = "qgrertkqbwanerqqemph";
const backend = "https://" + ref + ".supabase.co";
const sites = [
  ["transitionforward-staging.caysi101.workers.dev", "7e449bbc8b1d1ddf69d5ffb7d0f2a67a4b860158"],
  ["gentle-forward-reach.lovable.app", "e8af8b3d4b2682405d675fcce3ed330acb217c54"],
];
const runtime = "8afe4aef6918185f914412470e3788afd52399d753847c21142b3ff42e0591fc";
const digest = "a8f2d76ef2539b5a780da339e51d770bc7571bc338cd7b41c728112b030aa372";
const pinned = [
  "5f5c6caac09d76fc3d146c6c5ef8f417646e86bad972a928ca7764828216b05b",
  "c378a491141e7de8fd3fdcd5eca8733250fe8a2049c3a44ab866feaf0fac39dd",
];
const hash = (value) => createHash("sha256").update(value).digest("hex");
const uuid = (value) => {
  assert.match(value, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  return value;
};

export async function inspect(request, key, password, log, expected = pinned) {
  const send = (url, options = {}) =>
    request(url, {
      ...options,
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
    });
  async function health() {
    for (const [host, sha] of sites) {
      const response = await send("https://" + host + "/api/public/env-health");
      assert(response.ok);
      const h = await response.json();
      assert(
        h.hostname === host &&
          h.git_commit_sha === sha &&
          h.runtime_source_fingerprint === runtime &&
          h.runtime_source_file_count === 1283 &&
          h.is_staging_target === true &&
          h.is_production_target === false &&
          h.is_production_project === false &&
          h.is_production_hostname === false &&
          h.supabase_project_ref === ref &&
          h.app_env === "staging" &&
          h.vite_app_env === "staging" &&
          h.stripe_mode === "sandbox" &&
          h.stripe_livemode === false &&
          h.isolation.ok === true &&
          h.isolation.errors.length === 0,
      );
    }
  }
  log("staging identity");
  await health();
  const actors = new Set();
  let attempt, path, pin;
  for (const role of [
    "parent",
    "educator",
    "student",
    "schooladmin",
    "districtadmin",
    "partner",
    "owner",
  ]) {
    const family = role === "parent";
    const email = "e2e." + role + "@staging.transitionforwardct.test";
    log(role + " sign-in");
    const auth = await send(backend + "/auth/v1/token?grant_type=password", {
      method: "POST",
      headers: { apikey: key, "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    assert(auth.ok);
    const session = await auth.json();
    assert(
      session.user.email === email && session.access_token && !actors.has(uuid(session.user.id)),
    );
    actors.add(session.user.id);
    const headers = { apikey: key, Authorization: "Bearer " + session.access_token };
    async function rows(query) {
      const res = await send(backend + "/rest/v1/" + query, { headers });
      assert(res.status === 200);
      const data = await res.json();
      assert(Array.isArray(data));
      return data;
    }
    log(role + " student and reservation");
    if (family) {
      const students = await rows(
        "students?select=id&first_name=eq.QA%20Document%20Reference&last_name=eq.Synthetic&owner_id=eq." +
          session.user.id +
          "&limit=2",
      );
      assert.equal(students.length, 1);
      const student = uuid(students[0].id);
      const found = await rows(
        "document_upload_attempts?select=id,review_context_sha256,storage_path,claimed_content_sha256,state,registered_document_id&student_id=eq." +
          student +
          "&actor_id=eq." +
          session.user.id +
          "&limit=2",
      );
      assert.equal(found.length, 1);
      attempt = found[0];
      assert(
        attempt.state === "reserved" &&
          attempt.registered_document_id === null &&
          attempt.claimed_content_sha256 === digest,
      );
      path = student + "/" + uuid(attempt.id) + "-privacy-safe-document.txt";
      assert.equal(attempt.storage_path, path);
      pin = [session.user.id, student, attempt.id, attempt.review_context_sha256].join("|");
      assert.equal(hash(pin), expected[0]);
    } else {
      assert.deepEqual(await rows("students?select=id&id=eq." + path.split("/")[0]), []);
      assert.deepEqual(await rows("document_upload_attempts?select=id&id=eq." + attempt.id), []);
    }
    log(role + " unregistered recovery");
    assert.deepEqual(await rows("documents?select=id&upload_attempt_id=eq." + attempt.id), []);
    // A reserved attempt is neither registered nor review_required, even for its creator.
    const recovery = await send(backend + "/rest/v1/rpc/read_document_upload_recovery", {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({
        _attempt_id: attempt.id,
        _review_context_sha256: attempt.review_context_sha256,
      }),
    });
    assert(recovery.status === 403 && (await recovery.json()).code === "42501");
    log(role + " file access");
    const info = async () => {
      const res = await send(backend + "/storage/v1/object/info/student-documents/" + path, {
        headers,
      });
      if (!family) {
        assert([400, 403, 404].includes(res.status));
        const denial = await res.json();
        assert(!denial.id && !denial.version && !denial.metadata && !denial.name);
        assert(
          /not found|does not exist|access denied|unauthorized|forbidden/i.test(
            [denial.error, denial.message, denial.code].join(" "),
          ),
        );
        return;
      }
      assert.equal(res.status, 200);
      const item = await res.json();
      assert(
        item.name === path &&
          (item.bucket_id ?? item.bucketId) === "student-documents" &&
          item.size === 135,
      );
      assert.equal(hash([pin, item.id, item.version].join("|")), expected[1]);
    };
    await info();
    if (family) {
      log("parent fictional byte comparison");
      const file = await send(backend + "/storage/v1/object/student-documents/" + path, {
        headers,
      });
      assert(
        file.status === 200 && file.headers.get("content-type")?.split(";")[0] === "text/plain",
      );
      const bytes = Buffer.from(await file.arrayBuffer());
      assert(bytes.length === 135 && hash(bytes) === digest);
      await info();
    }
    log(role + " verified");
  }
  assert.equal(actors.size, 7);
  log("final staging identity");
  await health();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const env = process.env;
  let stage = "protected setup";
  try {
    assert(
      env.GITHUB_REPOSITORY === "iWAVYx/transitionpathfinder-ai" &&
        env.GITHUB_REF === "refs/heads/codex/ppt-output-quality-print" &&
        env.GITHUB_ACTIONS === "true" &&
        env.GITHUB_RUN_ATTEMPT === "1" &&
        env.BACKEND === backend &&
        env.PUBLIC_KEY &&
        env.QA_PASSWORD,
    );
    const release = {
      cloudflare: "a855062ad716fa42405869eadbf63cb475412e60",
      lovable: "7d659065c6419007d2f431f87fa01707f3b37f9c",
      lovableBuild: "dev",
      source: "6360642d69bdba6fde28823e7dbcece558be852c348d2cf9eba3426cef8c83ee",
    };
    const health = () =>
      checkSites(
        (url) =>
          fetch(url, { redirect: "error", cache: "no-store", signal: AbortSignal.timeout(15000) }),
        release,
      );
    stage = "initial site check";
    await health();
    assert.equal(
      await checkRegistered({
        request: fetch,
        key: env.PUBLIC_KEY,
        password: env.QA_PASSWORD,
        progress: (role) => console.log(role + " verified"),
        stage: (name) => {
          stage = name;
        },
      }),
      7,
    );
    stage = "final site check";
    await health();
    console.log("Seven roles verified against the registered sample. Summary still queued.");
  } catch {
    console.error("Stopped during " + stage + ". No retry.");
    process.exitCode = 1;
  }
}

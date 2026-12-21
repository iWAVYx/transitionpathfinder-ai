// Native loopback only. The shared fixture creates and drops a private test database.
// Use --test-name-pattern='^Reviewed planning' to select these journeys.
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import { createGuardedCompositeFixture } from "./document-guarded-composite-fixture.mjs";
if (
  process.env.PATHWAY_HISTORY_POSTGRES !== "1" ||
  !["localhost", "127.0.0.1"].includes(process.env.PGHOST) ||
  !process.env.PATHWAY_HISTORY_PG_MODULE
)
  throw Error("Disposable PostgreSQL required");
const roles = [
  "family",
  "educator",
  "student",
  "school",
  "district",
  "owner",
  "partner",
  "duplicate",
];
const role = process.env.TF_PLANNING_ROLE;
if (!role) {
  const { execFile } = await import("node:child_process");
  const { promisify } = await import("node:util");
  const { fileURLToPath } = await import("node:url");
  for (const key of roles)
    test("Reviewed planning for " + key, async () => {
      const env = { ...process.env, TF_PLANNING_ROLE: key, LOVABLE_API_KEY: "fake-local-only" };
      delete env.NODE_TEST_CONTEXT;
      const { stdout } = await promisify(execFile)(
        process.execPath,
        [
          "--experimental-strip-types",
          "--test",
          "--experimental-test-isolation=none",
          "--test-name-pattern=^Reviewed planning",
          fileURLToPath(import.meta.url),
        ],
        { env, timeout: 12000, killSignal: "SIGKILL" },
      ).catch((err) => {
        throw new Error(err.stdout?.slice(0, 1800) || err.message);
      });
      assert.match(stdout, /^ok 1 - Reviewed planning/m);
      assert.match(stdout, /^# pass 1$/m);
    });
} else {
  assert.ok(roles.includes(role));
  const f = await import("./document-path-exclusivity.test.mjs");
  globalThis.fetch = async () => {
    throw Error("Network disabled during synthetic verification");
  };
  const { requests, duringNextResponse } = await import("./reviewed-planning-provider.fixture.mjs");
  async function loadHandlers() {
    const hook = registerHooks({
      resolve(name, context, next) {
        if (context.parentURL?.includes("/src/lib/")) {
          if (name === "zod" && process.env.PATHWAY_HISTORY_ZOD_MODULE)
            return {
              url: new URL("file://" + process.env.PATHWAY_HISTORY_ZOD_MODULE).href,
              shortCircuit: true,
            };
          if (
            [
              "@tanstack/react-start",
              "ai",
              "@/integrations/supabase/auth-middleware",
              "./ai-gateway.server",
              "./pathway-v2",
            ].includes(name)
          )
            return {
              url: new URL("./reviewed-planning-provider.fixture.mjs", import.meta.url).href,
              shortCircuit: true,
            };
          if (name === "@/lib/structured-output-system")
            return next("./structured-output-system.ts", context);
        }
        if (
          context.parentURL?.includes("/src/lib/") &&
          [
            "./readiness-sources.server",
            "./planning-source-grounding",
            "./viewer-intent",
            "./report-query-pages",
            "./student-summary.server",
            "./student-summary-contract",
            "./document-operation-admission.server",
            "./evidence-writers.functions",
          ].includes(name)
        )
          return next(name + ".ts", context);
        return next(name, context);
      },
    });
    const { applyReviewedExtractionWithAdmission } =
      await import("../../src/lib/document-extraction-apply.server.ts");
    const { loadReadinessDocumentSources, assertReadinessStudentAccess } =
      await import("../../src/lib/readiness-sources.server.ts");
    const { generateReadinessInsights } =
      await import("../../src/lib/readiness-insights.functions.ts");
    hook.deregister();
    return {
      generateReadinessInsights,
      applyReviewedExtractionWithAdmission,
      loadReadinessDocumentSources,
      assertReadinessStudentAccess,
    };
  }
  const { setup, state } = createGuardedCompositeFixture({
    ...f,
    get db() {
      return f.db;
    },
    async drainedApplyQuotaFixture(policy) {
      const x = await f.drainedApplyQuotaFixture(policy);
      if (role !== "duplicate") {
        await f.db.exec("RESET ROLE");
        await f.db.query("DELETE FROM public.document_extractions WHERE id=$1 AND document_id=$2", [
          x.extra,
          x.document,
        ]);
        await f.db.exec("ALTER TABLE public.document_extractions ADD UNIQUE(document_id)");
      }
      return x;
    },
  });
  const sections = {
    strengths: {
      state: "accepted",
      value: "Uses a picture checklist to pack supplies for the school store.",
    },
    supports: {
      state: "edited",
      value: "Practise the bus route with a travel coach before going alone.",
    },
    needs: { state: "rejected", value: "Rejected claim about independent travel" },
  };
  async function projection() {
    const read = (path) => readFileSync("docs/database-proposals/" + path + ".review.sql", "utf8");
    const privacy = read("document-legacy-privacy/restrict-legacy-document-visibility");
    const scope = read("document-summary-scope/separate-reviewed-summary-access");
    await f.db.exec(
      "RESET ROLE; ALTER TABLE public.documents ADD COLUMN IF NOT EXISTS visibility text DEFAULT 'team', ADD COLUMN IF NOT EXISTS doc_type text DEFAULT 'current-iep', ADD COLUMN IF NOT EXISTS created_at timestamptz DEFAULT now(); ALTER TABLE public.document_permissions ADD COLUMN IF NOT EXISTS student_id uuid, ADD COLUMN IF NOT EXISTS context_bound boolean, ADD COLUMN IF NOT EXISTS retired_at timestamptz, ADD COLUMN IF NOT EXISTS granted_by uuid;",
    );
    await f.db.exec(
      privacy.slice(
        privacy.indexOf("CREATE FUNCTION public.document_visibility_allows"),
        privacy.indexOf("DO $readers$"),
      ),
    );
    const query = scope.slice(
      scope.indexOf("CREATE FUNCTION public.read_reviewed_student_document_summaries"),
      scope.lastIndexOf("COMMIT;"),
    );
    await f.db.exec(
      query.replace(
        "  WHERE d.student_id=_student_id AND",
        "  WHERE public.document_visibility_allows(actor,d.id) AND d.student_id=_student_id AND",
      ),
    );
  }
  function client(actor, service = false, connection = f.db) {
    return {
      async rpc(name, args) {
        const allowed = service
          ? ["begin_bound_document_apply", "finish_document_operation"]
          : [
              "can_access_student",
              "can_edit_student",
              "can_view_document",
              "is_partner_only",
              "apply_reviewed_document_extraction",
              "read_reviewed_student_document_summaries",
            ];
        assert.ok(allowed.includes(name));
        await f.as(service ? "" : actor, service ? "service_role" : "authenticated", connection);
        const params = Object.keys(args)
          .map((k, i) => {
            assert.match(k, /^_[a-z_]+$/);
            return k + "=> $" + (i + 1);
          })
          .join(",");
        const call = "public." + name + "(" + params + ")";
        const list = name === "read_reviewed_student_document_summaries";
        const rows = (
          await connection.query(
            list ? "SELECT to_jsonb(t) value FROM " + call + " t" : "SELECT " + call + " value",
            Object.values(args),
          )
        ).rows;
        return { data: list ? rows.map((r) => r.value) : rows[0].value, error: null };
      },
      from(table) {
        assert.ok(["documents", "document_extractions"].includes(table));
        return {
          select(columns) {
            assert.match(columns, /^[a-z_,]+$/);
            return {
              eq(column, id) {
                assert.equal(column, "id");
                return {
                  async maybeSingle() {
                    await f.as(actor, "authenticated", connection);
                    const rows = (
                      await connection.query(
                        "SELECT to_jsonb(t) value FROM (SELECT " +
                          columns +
                          " FROM public." +
                          table +
                          " WHERE id=$1) t",
                        [id],
                      )
                    ).rows;
                    return { data: rows[0]?.value ?? null, error: null };
                  },
                };
              },
            };
          },
        };
      },
    };
  }

  test("Reviewed planning Apply and Readiness for " + role, async (t) => {
    const {
      generateReadinessInsights,
      applyReviewedExtractionWithAdmission,
      loadReadinessDocumentSources,
      assertReadinessStudentAccess,
    } = await loadHandlers();
    const old = process.env.EVIDENCE_GRAPH_WRITES;
    process.env.EVIDENCE_GRAPH_WRITES = "true";
    t.after(() => {
      if (old === undefined) delete process.env.EVIDENCE_GRAPH_WRITES;
      else process.env.EVIDENCE_GRAPH_WRITES = old;
    });
    const x = await setup();
    await projection();
    if (role === "duplicate") {
      await assert.rejects(
        loadReadinessDocumentSources(client(f.actors.family), f.actors.family, f.student),
      );
      return;
    }
    const actor = f.actors[role];
    if (["school", "district"].includes(role))
      await f.db.query(
        "INSERT INTO public.student_relationships(student_id,related_user_id,consent_status,permission_level) VALUES($1,$2,'approved','manage_plan')",
        [f.student, actor],
      );
    await f.as(f.actors.family);
    const saved = (
      await f.db.query(
        "UPDATE public.document_extractions e SET sections=$2,review_notes='Private reviewer note',status='in_review' WHERE id=$1 RETURNING to_jsonb(e) value",
        [f.applyId, sections],
      )
    ).rows[0].value;
    const input = {
      expected_viewer_id: actor,
      student_id: f.student,
      document_id: x.document,
      extraction_id: f.applyId,
      expected_updated_at: saved.updated_at,
      expected_sections: sections,
    };
    let admissions = 0;
    const save = (changes = {}) =>
      applyReviewedExtractionWithAdmission(
        client(actor),
        actor,
        { ...input, ...changes },
        async () => {
          admissions++;
          return client(actor, true);
        },
      );
    // The reviewed projection and access checks use the actual PostgreSQL functions.
    // Supply the saved profile and empty unrelated sources without a live backend.
    const generate = (profile) =>
      generateReadinessInsights({
        data: { student_id: f.student, expected_viewer_id: actor },
        context: {
          userId: actor,
          supabase: {
            rpc: client(actor).rpc,
            from(table) {
              assert.ok(
                [
                  "students",
                  "goals",
                  "student_voice_responses",
                  "student_intakes",
                  "readiness_scores",
                ].includes(table),
              );
              const query = {
                select: () => query,
                eq: () => query,
                order: () => query,
                neq: () => query,
                limit: () => query,
                range: async () => ({ data: [], error: null, count: 0 }),
                maybeSingle: async () => ({
                  data: table === "students" ? { ...profile, first_name: "Sample" } : null,
                  error: null,
                }),
                then: (resolve) => resolve({ data: [], error: null }),
              };
              return query;
            },
          },
        },
      });
    const before = await state();
    if (["owner", "partner"].includes(role)) {
      await assert.rejects(save());
      await assert.rejects(assertReadinessStudentAccess(client(actor), actor, f.student));
      await assert.rejects(loadReadinessDocumentSources(client(actor), actor, f.student));
      await assert.rejects(generate(before.student[0]));
      assert.equal(requests.length, 0);
      assert.equal(admissions, 0);
      assert.deepEqual(await state(), before);
      return;
    }
    await assert.rejects(
      save({
        expected_sections: { ...sections, supports: { state: "edited", value: "Unsaved change" } },
      }),
    );
    assert.equal(admissions, 0);
    assert.deepEqual(await state(), before);
    const receipt = await save();
    assert.equal(receipt.ok, true);
    const after = await state();
    assert.equal(after.units, 0);
    assert.equal(after.evidence.length, 1);
    assert.equal(after.student[0].strengths_summary, sections.strengths.value);
    assert.equal(after.profiles[0].current_services_summary, sections.supports.value);
    assert.equal(after.extraction.find((e) => e.id === f.applyId).status, "complete");
    await assert.rejects(save());
    assert.equal(admissions, 1);
    const { pathToFileURL } = await import("node:url");
    const pg = await import(pathToFileURL(process.env.PATHWAY_HISTORY_PG_MODULE).href);
    const name = (await f.db.query("SELECT current_database() name")).rows[0].name;
    assert.match(name, /^tf_doc_path_[a-f0-9]{32}$/);
    const connection = new (pg.default ?? pg).Client({
      host: "127.0.0.1",
      database: name,
      statement_timeout: 10000,
    });
    await connection.connect();
    t.after(() => connection.end());
    const caller = client(actor, false, {
      query: connection.query.bind(connection),
      exec: (s) => connection.query(s),
    });
    await assertReadinessStudentAccess(caller, actor, f.student);
    const sources = await loadReadinessDocumentSources(caller, actor, f.student);
    assert.equal(sources.reviewed?.document_id, x.document);
    assert.deepEqual(
      sources.reviewed.sections.map((s) => s.value),
      [sections.strengths.value, sections.supports.value],
    );
    assert.doesNotMatch(
      JSON.stringify(sources),
      /Rejected claim|Private reviewer note|Unsaved change/,
    );
    await sources.assertCurrent();
    assert.deepEqual(await state(), after);
    const insights = await generate(after.student[0]);
    assert.equal(requests.length, 1);
    const reviewed = JSON.parse(
      requests[0].split(
        "REVIEWED SECTIONS FROM THE NEWEST PLANNING DOCUMENT (not independent verification):",
      )[1],
    );
    assert.deepEqual(reviewed, sources.reviewed);
    assert.doesNotMatch(
      requests[0],
      /Private reviewer note|Rejected claim|Unsaved change|Fictional completed registration summary/,
    );
    assert.ok(
      insights.sources.some(
        (s) => s.kind === "iep_extraction" && s.label === "Reviewed document sections",
      ),
    );
    assert.equal(insights.pillar_callouts.length, 2);
    assert.ok(
      insights.pillar_callouts.every((p) => p.score === null && p.status === "not_assessed"),
    );
    assert.deepEqual(await state(), after);
    if (["educator", "school", "district"].includes(role)) {
      duringNextResponse(async () => {
        await f.db.exec("RESET ROLE");
        if (role === "educator")
          await f.db.query(
            "DELETE FROM public.student_collaborators WHERE student_id=$1 AND user_id=$2",
            [f.student, actor],
          );
        else
          await f.db.query(
            "DELETE FROM public.student_relationships WHERE student_id=$1 AND related_user_id=$2",
            [f.student, actor],
          );
      });
      await assert.rejects(generate(after.student[0]));
      assert.equal(requests.length, 2);
      await assert.rejects(sources.assertCurrent());
      await assert.rejects(assertReadinessStudentAccess(caller, actor, f.student));
      await assert.rejects(generate(after.student[0]));
      assert.equal(requests.length, 2);
    }
  });
}

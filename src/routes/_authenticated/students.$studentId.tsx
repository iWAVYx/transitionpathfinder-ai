import { readGoalBatch, beginGoalBatch, confirmGoalBatch } from "@/lib/extracted-goal-batch-intent";
import { goalBatchOutcome } from "@/lib/extracted-goal-batch-outcome";
import {planningReadIntent,confirmPlanningCreation} from "@/lib/planning-creation-intent";
import { MyIepSummaryCard } from "@/components/dashboard/MyIepSummaryCard";
import { useReviewedGoalSave } from "@/hooks/use-reviewed-goal-save";
import { useAuth } from "@/hooks/use-auth";
import { formatGradeBand } from "@/lib/grade-band-label";
import { z } from "zod";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { createFileRoute, Link } from "@tanstack/react-router";
import { withRoleGuard } from "@/components/withRoleGuard";
import { Component, Suspense, lazy, useEffect, useRef, useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  FileText,
  Target,
  Users as UsersIcon,
  Compass,
  Activity,
  MessageSquare,
  Calendar,
  ClipboardList,
} from "lucide-react";

import { SiteShell } from "@/components/site/SiteShell";
import { Breadcrumbs } from "@/components/site/Breadcrumbs";
import {
  FamilyDocumentUpload,
  StandardDocActions,
} from "@/components/students/FamilyDocumentUpload";
import { Button } from "@/components/ui/button";
import {
  getStudent,
  listGoals,
  canEditStudent,
  type Student,
  type Goal,
} from "@/lib/students.functions";
import {
  listDocuments,
  deleteDocument,
  getDocumentSignedUrl,
  extractGoalsFromText,
  saveExtractedGoals,
  checkExtractedGoalBatch,
  type DocumentRow,
  type ExtractedGoal,
} from "@/lib/documents.functions";
import { extractPdfText } from "@/lib/browser-only-libs";

const StudentProfileSupport = lazy(() =>
  import("@/components/students/StudentProfileSupport").then((module) => ({
    default: module.StudentProfileSupport,
  })),
);
const StudentPathwayReportPanel = lazy(() =>
  import("@/components/students/StudentPathwayReportPanel").then((module) => ({
    default: module.StudentPathwayReportPanel,
  })),
);
const StudentPlanningTools = lazy(() =>
  import("@/components/students/StudentPlanningTools").then((module) => ({
    default: module.StudentPlanningTools,
  })),
);

export const Route = createFileRoute("/_authenticated/students/$studentId")({
  head: () => ({ meta: [{ title: "Student — TransitionForward" }] }),
  validateSearch: z.object({ tab: z.enum(["overview", "documents", "plan", "resources", "team", "partners", "opportunities"]).default("overview").catch("overview") }),
  component: withRoleGuard(["family", "educator", "admin"], StudentDetailPage),
});

type StudentPanelName = "profile-support" | "pathway-report" | "planning-tools";

class StudentPanelBoundary extends Component<
  { children: ReactNode; name: StudentPanelName },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    // Deliberately omit the thrown value: server errors can contain private
    // student context. The panel name is enough for privacy-safe diagnostics.
    console.error(`[StudentPanelBoundary:${this.props.name}]`);
  }

  render() {
    if (this.state.failed) {
      return (
        <div
          role="status"
          data-testid={`student-panel-boundary-${this.props.name}`}
          className="mt-4 rounded-2xl border border-amber-200/70 bg-amber-50/60 p-4 text-sm text-amber-950 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-100"
        >
          This section is temporarily unavailable. The rest of the student workspace is still
          available.
        </div>
      );
    }
    return this.props.children;
  }
}

function StudentPanelLoading() {
  return (
    <div
      aria-live="polite"
      className="mt-4 rounded-2xl border border-border/60 bg-muted/30 p-4 text-sm text-muted-foreground"
    >
      Loading this section…
    </div>
  );
}

function StudentDetailPage() {
  const { user, loading } = useAuth();
  const { studentId } = Route.useParams();
  if (loading || !user) return <StudentPanelLoading />;
  return <StudentDetailSession key={`${user.id}:${studentId}`} viewerId={user.id} />;
}

function StudentDetailSession({ viewerId }: { viewerId: string }) {
  const active = useRef(false);
  const parsePending = useRef(false);
  const savePending = useRef(false);
  const archivePending = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  const { studentId } = Route.useParams();
  const { tab } = Route.useSearch();
  const navigate = Route.useNavigate();
  const activeTab = tab === "partners" || tab === "opportunities" ? "resources" : tab;

  const fetchStudent = useServerFn(getStudent);
  const fetchDocs = useServerFn(listDocuments);
  const fetchGoals = useServerFn(listGoals);
  const fetchCanEdit = useServerFn(canEditStudent);
  const remove = useServerFn(deleteDocument);
  const sign = useServerFn(getDocumentSignedUrl);
  const downloadPending = useRef(false);
  const extractGoals = useServerFn(extractGoalsFromText);
  const saveGoals = useServerFn(saveExtractedGoals);

  const [student, setStudent] = useState<Student | null>(null);
  const [docs, setDocs] = useState<DocumentRow[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [goalsUnavailable,setGoalsUnavailable]=useState(false);
  const [canEdit, setCanEdit] = useState<boolean>(false);
  const [parsing, setParsing] = useState<string | null>(null);
  const [proposed, setProposed] = useState<{ docId: string; goals: ExtractedGoal[] } | null>(null);
  const goalSave = useReviewedGoalSave();
  const saving = goalSave.saving;
  const checkGoals = useServerFn(checkExtractedGoalBatch);
  const [earlierBatch, setEarlierBatch] = useState<string | null>(() => { try { return readGoalBatch(viewerId, studentId); } catch { return "unavailable"; } });
  const [checkingGoals, setCheckingGoals] = useState(false);
  const checkingGoalRef = useRef(false);
  async function checkEarlierGoals() {
    if (!earlierBatch || earlierBatch === "unavailable" || checkingGoalRef.current || saving || !canEdit) return;
    checkingGoalRef.current = true; setCheckingGoals(true);
    try {
      const result = goalBatchOutcome.parse(await checkGoals({ data: { student_id: studentId, request_id: earlierBatch, expected_viewer_id: viewerId } }));
      if (!active.current) return;
      if (result.actor_id !== viewerId || result.student_id !== studentId || result.request_id !== earlierBatch) throw new Error();
      confirmGoalBatch(viewerId, studentId, earlierBatch);
      goalSave.confirmOutcome(); setEarlierBatch(null);
      if (result.state === "committed") {
        setProposed(null);
        toast.success(`The earlier batch was saved. ${result.remaining_count} of its ${result.saved_count} goals are still available.`);
        await reload();
      } else toast.info("The earlier batch was not saved. Review your selection before saving again.");
    } catch { if (active.current) toast.error("We couldn't check the earlier goal save. Please try checking again."); }
    finally { checkingGoalRef.current = false; if (active.current) setCheckingGoals(false); }
  }

  async function reload() {
    const [s, d, g, e] = await Promise.all([
      fetchStudent({ data: { id: studentId,expected_viewer_id:viewerId } }).catch(() => null),
      fetchDocs({ data: { student_id: studentId } }).catch(() => ({ documents: [] })),
      Promise.resolve().then(()=>fetchGoals({ data: planningReadIntent("goals",viewerId,studentId) })).then(result=>{confirmPlanningCreation("goals",viewerId,studentId,result.confirmed_request_id);return {...result,loadFailed:false};}).catch(() => ({goals:[],loadFailed:true})),
      fetchCanEdit({ data: { student_id: studentId,expected_viewer_id:viewerId } }).catch(() => ({ canEdit: false })),
    ]);
    if (!active.current) return;
    setStudent(s);
    setDocs(d.documents);
    setGoals(g.goals);setGoalsUnavailable(g.loadFailed);
    setCanEdit(e.canEdit);
  }

  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studentId]);

  async function handleDownload(doc: DocumentRow) {
    if (!active.current || downloadPending.current) return;
    downloadPending.current = true;
    try {
      const { url } = await sign({ data: { id: doc.id, student_id: studentId, expected_viewer_id: viewerId, expected_updated_at: doc.updated_at } });
      if (!active.current) return;
      window.open(url, "_blank", "noopener,noreferrer");
    } catch {
      if (active.current) toast.error("We couldn't open this file. Refresh the document list to check your access and its current status.");
    } finally {
      downloadPending.current = false;
    }
  }

  async function handleDelete(doc: DocumentRow) {
    if (!active.current || archivePending.current || !canEdit) return;
    if (!confirm(`Archive "${doc.title}"? It will be hidden from active document lists. The file is retained.`)) return;
    archivePending.current = true;
    try {
      await remove({ data: { id: doc.id, student_id: studentId, expected_viewer_id: viewerId, expected_updated_at: doc.updated_at } });
      if (!active.current) return;
      toast.success("Document archived.");
    } catch {
      if (active.current) toast.error("We couldn't confirm this change. Refresh the document list to see its current status before trying again.");
    } finally {
      if (active.current) await reload();
      archivePending.current = false;
    }
  }

  async function handleParse(doc: DocumentRow) {
    if (!active.current || parsePending.current || savePending.current || (goalSave.unconfirmed || !!earlierBatch) || !canEdit) return;
    parsePending.current = true;
    setParsing(doc.id);
    try {
      const { url } = await sign({ data: { id: doc.id, student_id: studentId, expected_viewer_id: viewerId, expected_updated_at: doc.updated_at } });
      if (!active.current) return;
      const res = await fetch(url);
      if (!res.ok) throw new Error("Document download failed.");
      const blob = await res.blob();
      const file = new File([blob], doc.title, { type: doc.mime_type ?? blob.type });
      let text = "";
      if ((doc.mime_type ?? "").includes("pdf") || doc.title.toLowerCase().endsWith(".pdf")) {
        text = await extractPdfText(file);
      } else {
        text = await file.text();
      }
      if (!active.current) return;
      if (!text.trim()) {
        toast.error("Couldn't read text from this file.");
        return;
      }
      const out = await extractGoals({ data: { text, expected_viewer_id: viewerId } });
      if (!active.current) return;
      if (!out.goals.length) {
        toast.info("No goals detected in this document.");
        return;
      }
      setProposed({ docId: doc.id, goals: out.goals });
    } catch (err) {
      if (active.current) toast.error(
        err instanceof Error && err.message === "This PDF is too long to read in one request. Please use a shorter document or paste the relevant pages."
          ? "This PDF is too long to read in one request. Please use a shorter document or paste the relevant pages."
          : "We couldn't read goals from that document. Please try again.",
      );
    } finally {
      parsePending.current = false;
      if (active.current) setParsing(null);
    }
  }

  async function handleSaveGoals() {
    if (!proposed || !active.current || savePending.current || parsePending.current || (goalSave.unconfirmed || !!earlierBatch) || !canEdit) return;
    savePending.current = true;
    const review = proposed;
    try {
      const requestId = beginGoalBatch(viewerId, studentId);
      setEarlierBatch(requestId);
      const outcome = await goalSave.run(async () => {
        const result = await saveGoals({ data: { student_id: studentId, request_id: requestId, goals: review.goals, expected_viewer_id: viewerId } });
        if (result.request_id !== requestId || result.student_id !== studentId || result.inserted !== review.goals.length) throw new Error();
        if (active.current) confirmGoalBatch(viewerId, studentId, requestId);
        return result;
      }, review.goals.length);
      if (!active.current) return;
      if (outcome === "saved") {
        toast.success(`Added ${review.goals.length} goal${review.goals.length === 1 ? "" : "s"}.`);
        setEarlierBatch(null); setProposed(null);
        await reload();
      } else if (outcome === "uncertain") {
        toast.error("We couldn't confirm the save. Use Check Earlier Goal Save before trying again.");
      }
    } catch {
      if (active.current) {
        try { setEarlierBatch(readGoalBatch(viewerId, studentId)); } catch { setEarlierBatch("unavailable"); }
        toast.error("Save recovery is unavailable. Please check the earlier save before trying again.");
      }
    } finally {
      savePending.current = false;
    }
  }

  function toggleProposed(idx: number) {
    if (!proposed || saving || (goalSave.unconfirmed || !!earlierBatch)) return;
    setProposed({
      ...proposed,
      goals: proposed.goals.filter((_, i) => i !== idx),
    });
  }

  return (
    <SiteShell>
      <div className="mx-auto max-w-5xl px-4 pt-6 sm:px-6 sm:pt-8 lg:px-8 lg:pt-10">
        <Breadcrumbs
          trail={[
            { label: "Dashboard", to: "/dashboard" },
            { label: "Students", to: "/students" },
            { label: student ? student.first_name : "…" },
          ]}
        />
      </div>

      {earlierBatch && <div className="mx-auto max-w-5xl px-4 pt-4" aria-live="polite">
        <p>An earlier goal save needs to be checked before another batch can be saved.</p>
        <Button onClick={checkEarlierGoals} disabled={checkingGoals || saving || !canEdit || earlierBatch === "unavailable"}>{checkingGoals ? "Checking Earlier Save…" : "Check Earlier Goal Save"}</Button>
      </div>}
      <section className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
        <header className="rounded-3xl border bg-card p-6 shadow-soft sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div className="flex items-center gap-4">
              <div
                aria-hidden
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-primary/10 font-display text-xl font-medium text-primary ring-1 ring-primary/20 sm:h-16 sm:w-16 sm:text-2xl"
              >
                {(student?.first_name?.[0] ?? "?").toUpperCase()}
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">
                  Student dashboard
                </p>
                <h1 className="mt-1 font-display text-2xl font-medium tracking-tight sm:text-4xl">
                  {student ? `${student.first_name} ${student.last_name ?? ""}` : "Loading…"}
                </h1>
                {student && (
                  <p className="mt-1 text-sm text-muted-foreground">
                    {formatGradeBand(student.grade_band)}
                    {student.school ? ` · ${student.school}` : ""}
                  </p>
                )}
              </div>
            </div>
            <Link
              to="/students"
              className="text-sm text-muted-foreground underline-offset-4 hover:underline"
            >
              ← All students
            </Link>
          </div>
          <p className="mt-5 max-w-2xl text-sm leading-relaxed text-foreground/75">
            One place for {student?.first_name ?? "this student"}'s documents, goals, transition
            progress, and the people supporting the plan. Private by default — only people you
            invite can see it.
          </p>

          {/* Stats row */}
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <StatTile
              icon={<Target className="h-4 w-4" />}
              label="Active goals"
              value={goalsUnavailable?"Unavailable":String(goals.length)}
            />
            <StatTile
              icon={<FileText className="h-4 w-4" />}
              label="Documents"
              value={String(docs.length)}
            />
            <StatTile
              icon={<Compass className="h-4 w-4" />}
              label="Grade"
              value={formatGradeBand(student?.grade_band, "Not set")}
              small
            />
            <StatTile
              icon={<UsersIcon className="h-4 w-4" />}
              label="Privacy"
              value="Invite-only"
              small
            />
          </div>

        </header>

        <Tabs value={activeTab} onValueChange={(tab) => navigate({ search: { tab: tab as typeof activeTab }, resetScroll: false })} className="mt-5">
          <TabsList className="flex h-auto flex-wrap justify-start gap-1">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="documents">Documents</TabsTrigger>
            <TabsTrigger value="plan">Goals & Actions</TabsTrigger>
            <TabsTrigger value="resources">Resources & Partners</TabsTrigger>
            <TabsTrigger value="team">Team & Access</TabsTrigger>
          </TabsList>
          <TabsContent value="overview">
            <details className="mt-4 rounded-xl border p-4">
              <summary className="cursor-pointer text-sm font-semibold">Profile completeness & support</summary>
          <StudentPanelBoundary name="profile-support">
            <Suspense fallback={<StudentPanelLoading />}>
              <StudentProfileSupport
                student={student}
                studentId={studentId}
                goals={goals}
                docs={docs}
              />
            </Suspense>
          </StudentPanelBoundary>
            </details>

        {/* PATHWAY REPORT — single CTA loop */}
        <StudentPanelBoundary name="pathway-report">
          <Suspense fallback={<StudentPanelLoading />}>
            <StudentPathwayReportPanel
              studentId={studentId}
              studentFirstName={student?.id === studentId ? student.first_name : null}
              canCreateReport={student?.id === studentId && canEdit === true}
            />
          </Suspense>
        </StudentPanelBoundary>

          </TabsContent>
          <TabsContent value="documents">
        {/* DOCUMENTS */}
        <div className="mt-10" data-testid="student-document-section">
          {student?.id === studentId && canEdit === false && (
            <div className="mb-4"><MyIepSummaryCard studentId={studentId} audience="team" /></div>
          )}
          <FamilyDocumentUpload
            viewerId={viewerId}
            studentId={studentId}
            studentFirstName={student?.first_name ?? null}
            studentLastName={student?.last_name ?? null}
            studentSchool={student?.school ?? null}
            studentDateOfBirth={student?.date_of_birth ?? null}
            docs={docs}
            onChange={reload}
            canEdit={canEdit}
            renderRowActions={(d) => (
              <StandardDocActions
                doc={d}
                parsing={parsing}
                onExtract={canEdit ? handleParse : undefined}
                extractionDisabled={saving || (goalSave.unconfirmed || !!earlierBatch)}
                onDownload={handleDownload}
                onDelete={canEdit ? handleDelete : undefined}
              />
            )}
          />
        </div>

        {/* PROPOSED GOALS */}
        {proposed && (
          <div className="mt-6 rounded-2xl border border-primary/30 bg-primary/5 p-6 shadow-soft">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-xl">Goals We Found</h3>
                <p className="mt-1 text-sm text-muted-foreground" role={(goalSave.unconfirmed || !!earlierBatch) ? "alert" : undefined}>
                  {(goalSave.unconfirmed || !!earlierBatch)
                    ? "We couldn't confirm the save. Use Check Earlier Goal Save before trying again."
                    : "Review and remove any you don't want before saving. Nothing is added until you click Save."}
                </p>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setProposed(null)} disabled={saving || (goalSave.unconfirmed || !!earlierBatch)}>
                Cancel
              </Button>
            </div>
            <ul className="mt-4 space-y-3">
              {proposed.goals.map((g, i) => (
                <li
                  key={`${g.title}-${i}`}
                  className="flex items-start justify-between gap-3 rounded-xl border bg-background p-4"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{g.title}</p>
                    <p className="mt-1 text-xs uppercase tracking-wider text-muted-foreground">
                      {g.category}
                    </p>
                    {g.description && (
                      <p className="mt-2 text-sm text-muted-foreground">{g.description}</p>
                    )}
                    {g.measurable_criteria && (
                      <p className="mt-1 text-xs italic text-muted-foreground">
                        How we'll measure: {g.measurable_criteria}
                      </p>
                    )}
                  </div>
                  <Button size="sm" variant="ghost" onClick={() => toggleProposed(i)} disabled={saving || (goalSave.unconfirmed || !!earlierBatch)}>
                    Remove
                  </Button>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex justify-end">
              <Button onClick={handleSaveGoals} disabled={saving || !!parsing || (goalSave.unconfirmed || !!earlierBatch) || !canEdit || proposed.goals.length === 0}>
                {saving
                  ? "Saving…"
                  : `Save ${proposed.goals.length} goal${proposed.goals.length === 1 ? "" : "s"}`}
              </Button>
            </div>
          </div>
        )}

          </TabsContent>
          {(["plan", "resources", "team"] as const).map((section) => (
            <TabsContent key={section} value={section}>
              <StudentPanelBoundary name="planning-tools">
                <Suspense fallback={<StudentPanelLoading />}>
                  <StudentPlanningTools canEdit={canEdit} goalsUnavailable={goalsUnavailable} section={section} student={student} studentId={studentId} goals={goals} onChange={reload} />
                </Suspense>
              </StudentPanelBoundary>
            </TabsContent>
          ))}
        </Tabs>
      </section>
    </SiteShell>
  );
}

function StatTile({
  icon,
  label,
  value,
  small = false,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  small?: boolean;
}) {
  return (
    <div className="rounded-2xl border border-border/60 bg-background p-4">
      <div className="flex items-center gap-2 text-primary">
        {icon}
        <span className="text-[10px] font-semibold uppercase tracking-[0.16em]">{label}</span>
      </div>
      <p
        className={
          small
            ? "mt-2 text-sm font-medium text-foreground"
            : "mt-1 font-display text-2xl font-medium text-foreground"
        }
      >
        {value}
      </p>
    </div>
  );
}

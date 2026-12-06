import {usePlanningLifetime} from "@/hooks/use-planning-lifetime";
import { ContextualBackLink } from "@/components/navigation/NavigationOriginProvider";
import { MeetingDocumentStyles } from "@/components/documents/MeetingDocumentStyles";
import { toTitleCase } from "@/lib/title-case";
import { PrintedFieldValue } from "@/components/documents/PrintedFieldValue";
import { DocumentWatermark } from "@/components/documents/DocumentWatermark";
import { DocumentViewStyles } from "@/components/documents/DocumentViewStyles";
import { DocumentPrintHeader } from "@/components/documents/DocumentPrintHeader";
import { DocumentPrintStyles } from "@/components/documents/DocumentPrintStyles";
import { createFileRoute, Link } from "@tanstack/react-router";
import { withRoleGuard } from "@/components/withRoleGuard";
import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Plus, Printer, Sparkles, CheckSquare, ClipboardList, MessageSquare, Wand2, Target, ShieldAlert, Trash2 } from "lucide-react";
import {
  listMeetingTemplates,
  applyMeetingTemplate,
  setAgendaItemCompleted,
  deleteAgendaItem,
  type MeetingTemplate,
} from "@/lib/meeting-templates.functions";

import { SiteShell } from "@/components/site/SiteShell";
import { ExtractEvidenceButton } from "@/components/pathway/ExtractEvidenceButton";
import { Breadcrumbs } from "@/components/site/Breadcrumbs";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { getStudent } from "@/lib/students.functions";
import {
  getMeeting,
  updateMeeting,
  completeMeeting,
  addAgendaItem,
  addQuestion,
  addActionItem,
  setActionStatus,
  type Meeting,
  type AgendaItem,
  type MeetingQuestion,
  type ActionItem,
} from "@/lib/meetings.functions";

export const Route = createFileRoute("/_authenticated/meetings/$meetingId")({
  head: () => ({ meta: [{ title: "Meeting Prep — TransitionForward" }] }),
  component: withRoleGuard(["family", "educator", "admin"], MeetingDetailPage),
});

function MeetingDetailPage() {
  const { meetingId } = Route.useParams();
  const lifetime=usePlanningLifetime(meetingId);
  const [saving,setSaving]=useState(false);
  const [canEdit,setCanEdit]=useState(false);
  const [writeError,setWriteError]=useState<string|null>(null);
  const get = useServerFn(getMeeting);
  const update = useServerFn(updateMeeting);
  const complete = useServerFn(completeMeeting);
  const addAg = useServerFn(addAgendaItem);
  const addQ = useServerFn(addQuestion);
  const addAction = useServerFn(addActionItem);
  const setStatus = useServerFn(setActionStatus);
  const fetchStudent = useServerFn(getStudent);
  const [pulling, setPulling] = useState(false);
  const listTpl = useServerFn(listMeetingTemplates);
  const applyTpl = useServerFn(applyMeetingTemplate);
  const toggleAg = useServerFn(setAgendaItemCompleted);
  const removeAg = useServerFn(deleteAgendaItem);
  const [templateLoadError,setTemplateLoadError]=useState(false);
  const [templates, setTemplates] = useState<MeetingTemplate[]>([]);
  const [applying, setApplying] = useState(false);

  const [meeting, setMeeting] = useState<Meeting | null>(null);
  const [agenda, setAgenda] = useState<AgendaItem[]>([]);
  const [questions, setQuestions] = useState<MeetingQuestion[]>([]);
  const [actions, setActions] = useState<ActionItem[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const printRef = useRef<HTMLDivElement | null>(null);
  const loadSequence = useRef(0);
  const loadedViewer=useRef<string|undefined>(undefined);
  const activeMeetingId = useRef(meetingId);
  activeMeetingId.current = meetingId;

  const reload = () => {
    // A completed action from the previous page must not reload its old record.
    if (meetingId !== activeMeetingId.current || !lifetime.current()) return Promise.resolve();
    const sequence = ++loadSequence.current;
    return get({ data: { id: meetingId,expected_viewer_id:lifetime.viewerId } })
      .then((r) => {
        if (sequence !== loadSequence.current || meetingId !== activeMeetingId.current || !lifetime.current()) return;
        if (r.meeting.id !== meetingId) throw new Error("The meeting returned does not match this page. Please reopen it.");
        loadedViewer.current=lifetime.viewerId;
        setMeeting(r.meeting);
        setCanEdit(r.canEdit===true);
        setAgenda(r.agenda);
        setQuestions(r.questions);
        setActions(r.actions);
        setLoadError(null);
        setWriteError(null);
        lifetime.confirmRead();
        void listTpl().then(t=>{if(lifetime.current()){setTemplates(t.templates);setTemplateLoadError(false);}}).catch(()=>{if(lifetime.current()){setTemplates([]);setTemplateLoadError(true);}});
      })
      .catch((err) => {
        if (sequence !== loadSequence.current || meetingId !== activeMeetingId.current || !lifetime.current()) return;
        setCanEdit(false);
        setLoadError(err instanceof Error ? err.message : "Couldn't load this meeting.");
      });
  };

  useEffect(() => {
    let cancelled = false;
    setMeeting(null);
    setAgenda([]);
    setQuestions([]);
    setActions([]);
    setLoadError(null);
    setPulling(false);
    setSaving(false);
    setWriteError(null);
    reload();
    listTpl()
      .then((r) => { if (!cancelled){setTemplates(r.templates);setTemplateLoadError(false);} })
      .catch(() => {if(!cancelled)setTemplateLoadError(true);});
    return () => { cancelled = true; loadSequence.current += 1; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meetingId,lifetime.viewerId,lifetime.available]);

  const savePatch=async(patch:Record<string,unknown>)=>{
    if(!meeting||!canEdit||meeting.id!==activeMeetingId.current||!lifetime.begin())return false;
    setSaving(true);setWriteError(null);
    try{const result=await update({data:{id:meeting.id,student_id:meeting.student_id,expected_updated_at:meeting.updated_at,expected_viewer_id:lifetime.viewerId,...patch} as never});
      if(!lifetime.current()||meeting.id!==activeMeetingId.current)return false;
      setMeeting(current=>current?.id===meeting.id?{...current,updated_at:result.meeting.updated_at,status:result.meeting.status}:current);return true;
    }catch(err){if(lifetime.current()){lifetime.markUncertain();setWriteError(err instanceof Error?err.message:"Meeting update could not be confirmed.");}return false;}
    finally{lifetime.finish();if(lifetime.current())setSaving(false);}
  };
  const saveField=async(field:"student_voice"|"family_concerns"|"teacher_notes"|"summary"|"decisions"|"documents_to_update",value:string)=>{await savePatch({[field]:value});};
  const saveNextMeetingDate=async(value:string)=>{if(!meeting)return;const next=value||null;setMeeting({...meeting,next_meeting_date:next});await savePatch({next_meeting_date:next});};
  async function handleComplete(){
    if(!meeting||!canEdit||meeting.id!==activeMeetingId.current||!lifetime.begin())return;
    setSaving(true);setWriteError(null);
    try{const result=await complete({data:{id:meeting.id,student_id:meeting.student_id,expected_updated_at:meeting.updated_at,expected_viewer_id:lifetime.viewerId}});
      if(!lifetime.current()||meeting.id!==activeMeetingId.current)return;
      setMeeting(result.meeting);toast.success(result.promoted?`Meeting completed. ${result.promoted} follow-up${result.promoted===1?"":"s"} added to action items.`:"Meeting completed.");await reload();
    }catch(err){if(lifetime.current()){lifetime.markUncertain();setWriteError(err instanceof Error?err.message:"Meeting completion could not be confirmed.");}}
    finally{lifetime.finish();if(lifetime.current())setSaving(false);}
  }

  async function saveChild(fn:(input:any)=>Promise<any>,patch:Record<string,unknown>){
    if(!meeting||!canEdit||meeting.status!=='upcoming'||meeting.id!==activeMeetingId.current||!lifetime.begin())return false;
    setSaving(true);setWriteError(null);
    try{const result=await fn({data:{...patch,meeting_id:meeting.id,student_id:meeting.student_id,expected_updated_at:meeting.updated_at,expected_viewer_id:lifetime.viewerId}});
      if(!lifetime.current()||meeting.id!==activeMeetingId.current)return false;
      setMeeting(current=>current?.id===meeting.id?{...current,updated_at:result.meeting.updated_at}:current);
      await reload();return true;
    }catch(err){if(lifetime.current()){lifetime.markUncertain();setWriteError(err instanceof Error?err.message:'Meeting change could not be confirmed.');}return false;}
    finally{lifetime.finish();if(lifetime.current())setSaving(false);}
  }
  function handlePrint() {
    if(!saving&&!lifetime.uncertain)window.print();
  }

  async function pullFromProfile() {
    if (!meeting || meeting.id !== activeMeetingId.current) return;
    const sequence = loadSequence.current;
    setPulling(true);
    try {
      const s = await fetchStudent({ data: { id: meeting.student_id } });
      const extra = s as unknown as {
        student_voice_statement?: string | null;
        family_priorities?: string | null;
        support_needs_summary?: string | null;
      };
      if (meeting.id !== activeMeetingId.current || sequence !== loadSequence.current || !lifetime.current()) return;
      const patch: Partial<Pick<Meeting, "student_voice" | "family_concerns" | "teacher_notes">> = {};
      if (!meeting.student_voice && extra.student_voice_statement) {
        patch.student_voice = extra.student_voice_statement;
      }
      if (!meeting.family_concerns && extra.family_priorities) {
        patch.family_concerns = extra.family_priorities;
      }
      if (!meeting.teacher_notes && extra.support_needs_summary) {
        patch.teacher_notes = extra.support_needs_summary;
      }
      if (Object.keys(patch).length === 0) {
        toast.info("Nothing new to pull — fields already filled or profile is empty.");
        return;
      }
      if(!await savePatch(patch))return;
      if (meeting.id !== activeMeetingId.current || sequence !== loadSequence.current || !lifetime.current()) return;
      setMeeting(current=>current?.id===meeting.id?{...current,...patch}:current);
      toast.success("Pulled from student profile.");
    } catch (err) {
      if (meeting.id !== activeMeetingId.current || sequence !== loadSequence.current || !lifetime.current()) return;
      toast.error(err instanceof Error ? err.message : "Could not pull from profile.");
    } finally {
      if (meeting.id === activeMeetingId.current && sequence === loadSequence.current) setPulling(false);
    }
  }

  if (loadError) {
    return (
      <SiteShell>
        <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:px-8">
          <h1 className="font-display text-2xl">We couldn't open this meeting</h1>
          <p className="mt-2 text-sm text-muted-foreground">{loadError}</p>
          <ContextualBackLink to="/meetings" label="← Back to Meetings"
            className="mt-6 inline-flex items-center rounded-full border px-4 py-2 text-sm font-medium hover:bg-muted" />
        </div>
      </SiteShell>
    );
  }

  if (!meeting || meeting.id !== meetingId || loadedViewer.current!==lifetime.viewerId) {
    return (
      <SiteShell>
        <p className="mx-auto max-w-3xl p-10 text-sm text-muted-foreground">Loading…</p>
      </SiteShell>
    );
  }

  return (
    <SiteShell>
      <div className="mx-auto max-w-5xl px-4 pt-6 sm:px-6 sm:pt-8 lg:px-8 lg:pt-10">
        <Breadcrumbs
          trail={[
            { label: "Dashboard", to: "/dashboard" },
            { label: "Meetings", to: "/meetings" },
            { label: meeting.title },
          ]}
        />
      </div>

      <section data-meeting-document data-generated-document data-print-document ref={printRef} className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:px-8">
        <DocumentWatermark />
        <DocumentViewStyles />
        <DocumentPrintStyles />
        <MeetingDocumentStyles />
        <DocumentPrintHeader title="Meeting notes" />
        <div data-document-title-block className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">
              {meeting.kind} Meeting · {meeting.status}
            </p>
            <h1 className="mt-2 font-display text-3xl font-medium tracking-tight">{toTitleCase(meeting.title)}</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {meeting.scheduled_at ? new Date(meeting.scheduled_at).toLocaleString() : "Unscheduled"}
              {meeting.location ? ` · ${meeting.location}` : ""}
            </p>
          </div>
          <div className="print:hidden flex flex-wrap gap-2">
            <Button variant="outline" onClick={pullFromProfile} disabled={pulling||saving||lifetime.uncertain||!lifetime.available||!canEdit}>
              <Wand2 className="h-4 w-4" />
              {pulling ? "Pulling…" : "Pull from profile"}
            </Button>
            <Button variant="outline" onClick={handlePrint} disabled={saving||lifetime.uncertain||!lifetime.available||!!loadError}>
              <Printer className="h-4 w-4" />
              Export summary
            </Button>
            {meeting.status === "upcoming" && (
              <Button
                onClick={handleComplete}
                disabled={saving||lifetime.uncertain||!lifetime.available||!canEdit}
              >
                <CheckSquare className="h-4 w-4" />
                Complete & promote follow-ups
              </Button>
            )}
          </div>
        </div>

        {saving && <p role="status" className="mt-4 text-sm">Saving meeting…</p>}
        {writeError && <div role="alert" className="mt-4 text-sm text-destructive">{writeError}<Button variant="outline" onClick={()=>void reload()}>Reload saved meeting and discard unsaved changes</Button></div>}
        <fieldset className="min-w-0 border-0 p-0" disabled={saving||lifetime.uncertain||!lifetime.available||!canEdit||!!loadError}>
        <div data-meeting-content className="mt-8 grid gap-6 lg:grid-cols-3">
          {/* Agenda */}
          <div className="lg:col-span-2 rounded-2xl border bg-card p-5 shadow-soft">
            <header className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 font-display text-lg">
                <ClipboardList className="h-4 w-4 text-primary" />
                Agenda & Checklist
              </h2>
              <div className="flex flex-wrap items-center gap-2 print:hidden">
                {templateLoadError ? <div role="alert" className="text-sm">Templates could not be loaded.<Button variant="outline" onClick={()=>void reload()}>Reload Templates</Button></div> : templates.length > 0 ? (
                  <div className="flex items-center gap-1">
                    <select
                      aria-label="Apply template"
                      defaultValue=""
                      disabled={applying||meeting.status!=="upcoming"}
                      onChange={async (e) => {
                        const tplId = e.target.value;
                        e.currentTarget.value = "";
                        if (!tplId) return;
                        const selected=templates.find(t=>t.id===tplId);
                        if(!selected||!canEdit||!lifetime.begin())return;
                        setApplying(true);setSaving(true);setWriteError(null);
                        try{const result=await applyTpl({data:{meeting_id:meeting.id,student_id:meeting.student_id,expected_updated_at:meeting.updated_at,expected_viewer_id:lifetime.viewerId,template_id:tplId,template_updated_at:selected.updated_at}});
                          if(!lifetime.current())return;setMeeting(current=>current?.id===meeting.id?{...current,updated_at:result.meeting.updated_at}:current);toast.success(`Added ${result.inserted} agenda items.`);await reload();
                        }catch{if(lifetime.current()){lifetime.markUncertain();setWriteError('The template application could not be confirmed. Reload the saved meeting before trying again.');}}
                        finally{lifetime.finish();if(lifetime.current()){setApplying(false);setSaving(false);}}

                      }}
                      className="rounded-md border bg-background px-2 py-1.5 text-xs"
                    >
                      <option value="">Apply template…</option>
                      {templates.map((t) => (
                        <option key={t.id} value={t.id}>{t.name}</option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <Link
                    to="/meeting-templates"
                    className="text-xs text-primary hover:underline"
                  >
                    Create templates →
                  </Link>
                )}
                <AddInline
                  disabled={meeting.status!=="upcoming"}
                  label="Add item"
                  placeholder="Agenda item"
                  onAdd={async (v) => {
                    return saveChild(addAg,{id:crypto.randomUUID(),title:v});
                  }}
                />
              </div>
            </header>
            <ol className="mt-4 space-y-2">
              {agenda.map((a, i) => (
                <li
                  key={a.id}
                  className={cn(
                    "rounded-xl border bg-background p-3 text-sm",
                    a.completed && "opacity-60",
                  )}
                >
                  <div className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      checked={a.completed}
                      aria-label={`Mark "${a.title}" complete`}
                      disabled={meeting.status!=="upcoming"}
                      onChange={async (e) => {
                        const next = e.target.checked;

                        try {
                          await saveChild(toggleAg,{id:a.id,completed:next});
                        } catch (err) {
                          toast.error(err instanceof Error ? err.message : "Couldn't update.");
                        }
                      }}
                      className="mt-0.5 h-4 w-4 shrink-0 rounded border-input"
                    />
                    <div className="min-w-0 flex-1">
                      <p className={cn("font-medium", a.completed && "line-through")}>
                        <span className="text-muted-foreground">{i + 1}.</span> {a.title}
                        <span data-meeting-agenda-status className="ml-2 text-xs text-muted-foreground">{a.completed ? "Completed" : "To Discuss"}</span>
                      </p>
                      {a.notes ? (
                        <p className="mt-0.5 text-xs text-muted-foreground">{a.notes}</p>
                      ) : null}
                      <div className="mt-1 flex flex-wrap gap-1">
                        {a.linked_goal_id ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
                            <Target className="h-3 w-3" /> Goal
                          </span>
                        ) : null}
                        {a.linked_compliance_key ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-900">
                            <ShieldAlert className="h-3 w-3" /> Compliance
                          </span>
                        ) : null}
                        {a.template_id ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                            From template
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label="Remove item"
                      disabled={meeting.status!=="upcoming"}
                      onClick={async () => {
                        if (!confirm("Remove this agenda item?")) return;
                        try {
                          await saveChild(removeAg,{id:a.id});
                        } catch (err) {
                          toast.error(err instanceof Error ? err.message : "Couldn't remove.");
                        }
                      }}
                      className="shrink-0 rounded p-1 text-muted-foreground hover:bg-muted print:hidden"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              ))}
              {agenda.length === 0 && (
                <p className="text-sm text-muted-foreground">
                  No agenda yet. Apply a template to seed agenda items and pull in this student's open transition goals plus due compliance milestones.
                </p>
              )}
            </ol>


            <h3 className="mt-8 flex items-center gap-2 font-display text-base">
              <Sparkles className="h-4 w-4 text-primary" />
              Student Voice
            </h3>
            <textarea
                disabled={saving||lifetime.uncertain||!lifetime.available||!canEdit}
              rows={3}
              aria-label="Student voice"
              value={meeting.student_voice ?? ""}
              onChange={(e) => setMeeting({ ...meeting, student_voice: e.target.value })}
              onBlur={(e) => saveField("student_voice", e.target.value)}
              placeholder="What the student wants the team to know — in their own words."
              className="print:hidden mt-2 w-full rounded-lg border bg-background px-3 py-2 text-sm"
            />
              <PrintedFieldValue value={meeting.student_voice} />

            <h3 className="mt-6 font-display text-base">Family Concerns</h3>
            <textarea
                disabled={saving||lifetime.uncertain||!lifetime.available||!canEdit}
              rows={3}
              aria-label="Family concerns"
              value={meeting.family_concerns ?? ""}
              onChange={(e) => setMeeting({ ...meeting, family_concerns: e.target.value })}
              onBlur={(e) => saveField("family_concerns", e.target.value)}
              placeholder="What the family most wants the team to hear."
              className="print:hidden mt-2 w-full rounded-lg border bg-background px-3 py-2 text-sm"
            />
              <PrintedFieldValue value={meeting.family_concerns} />

            <h3 className="mt-6 font-display text-base">Educator Notes</h3>
            <textarea
                disabled={saving||lifetime.uncertain||!lifetime.available||!canEdit}
              rows={3}
              aria-label="Educator Notes"
              value={meeting.teacher_notes ?? ""}
              onChange={(e) => setMeeting({ ...meeting, teacher_notes: e.target.value })}
              onBlur={(e) => saveField("teacher_notes", e.target.value)}
              placeholder="Observations and progress to share with the team."
              className="print:hidden mt-2 w-full rounded-lg border bg-background px-3 py-2 text-sm"
            />
              <PrintedFieldValue value={meeting.teacher_notes} />
          </div>

          {/* Side rail */}
          <div data-meeting-followups className="space-y-6">
            <div data-meeting-short-section className="rounded-2xl border bg-card p-5 shadow-soft">
              <header className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-display text-lg">
                  <MessageSquare className="h-4 w-4 text-primary" />
                  Questions to Discuss
                </h2>
                <AddInline
                  disabled={meeting.status!=="upcoming"}
                  label="Add"
                  placeholder="Add a family question"
                  onAdd={async (v) => {
                    return saveChild(addQ,{id:crypto.randomUUID(),question:v,asker_role:"family"});
                  }}
                />
              </header>
              <ul className="mt-3 space-y-2">
                {questions.map((q) => (
                  <li key={q.id} className="rounded-xl border bg-background p-3 text-sm">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-primary">
                      {q.asker_role}
                    </span>
                    <p className="mt-1">{q.question}</p>
                    {q.answer?.trim() && <p className="mt-2 text-sm"><strong>Team Response: </strong>{q.answer}</p>}
                  </li>
                ))}
                {questions.length === 0 && (
                  <p className="text-sm text-muted-foreground">No questions yet.</p>
                )}
              </ul>
            </div>

            <div data-meeting-short-section className="rounded-2xl border bg-card p-5 shadow-soft">
              <header className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-display text-lg">
                  <CheckSquare className="h-4 w-4 text-primary" />
                  Next Steps
                </h2>
                <AddInline
                  disabled={meeting.status!=="upcoming"}
                  label="Add"
                  placeholder="Add action item"
                  onAdd={async (v) => {
                    return saveChild(addAction,{id:crypto.randomUUID(),title:v});
                  }}
                />
              </header>
              <ul className="mt-3 space-y-2">
                {actions.map((a) => (
                  <li
                    key={a.id}
                    className={cn(
                      "rounded-xl border bg-background p-3 text-sm",
                      a.status === "done" && "opacity-60",
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className={cn(a.status === "done" && "line-through")}>{a.title}</p>
                      <select
                        aria-label={`Status for ${a.title}`}
                        disabled={meeting.status!=="upcoming"}
                        value={a.status}
                        onChange={async (e) => {
                          await saveChild(setStatus,{id:a.id,status:e.target.value as ActionItem["status"]});
                        }}
                        className="rounded-full border bg-card px-2 py-0.5 text-[11px] print:hidden"
                      >
                        <option value="open">Open</option>
                        <option value="in-progress">In progress</option>
                        <option value="done">Done</option>
                      </select>
                      <span data-meeting-action-status className="hidden print:inline text-xs">{a.status === "in-progress" ? "In progress" : a.status === "done" ? "Done" : "Open"}</span>
                    </div>
                    {(a.assignee_role || a.due_date) && <p className="mt-1 text-xs text-muted-foreground">
                      {a.assignee_role ? `Who: ${toTitleCase(a.assignee_role)}` : "Who: Not assigned"}
                      {a.due_date ? ` · Due: ${a.due_date}` : " · Due date not set"}
                    </p>}
                  </li>
                ))}
                {actions.length === 0 && (
                  <p className="text-sm text-muted-foreground">No actions yet.</p>
                )}
              </ul>
            </div>
          </div>
        </div>

        {/* Post-meeting capture */}
        <div className="mt-8 rounded-2xl border bg-card p-5 shadow-soft">
          <h2 className="flex items-center gap-2 font-display text-lg">
            <CheckSquare className="h-4 w-4 text-primary" />
            Meeting Summary
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Keep a shared record of the discussion, decisions and next steps.
          </p>
          <div data-meeting-summary-fields className="mt-4 grid gap-4 sm:grid-cols-2">
            <label data-meeting-summary-field className="text-sm sm:col-span-2">
              <span className="mb-1 block font-medium">What We Discussed</span>
              <textarea
                disabled={saving||lifetime.uncertain||!lifetime.available||!canEdit}
                rows={3}
                value={meeting.summary ?? ""}
                onChange={(e) => setMeeting({ ...meeting, summary: e.target.value })}
                onBlur={(e) => saveField("summary", e.target.value)}
                placeholder="What was discussed, who attended, key context."
                className="print:hidden w-full rounded-lg border bg-background px-3 py-2 text-sm"
              />
              <PrintedFieldValue value={meeting.summary} />
            </label>
            <label data-meeting-summary-field className="text-sm">
              <span className="mb-1 block font-medium">Decisions Made</span>
              <textarea
                disabled={saving||lifetime.uncertain||!lifetime.available||!canEdit}
                rows={3}
                value={meeting.decisions ?? ""}
                onChange={(e) => setMeeting({ ...meeting, decisions: e.target.value })}
                onBlur={(e) => saveField("decisions", e.target.value)}
                placeholder="Services agreed to, placement changes, accommodations confirmed."
                className="print:hidden w-full rounded-lg border bg-background px-3 py-2 text-sm"
              />
              <PrintedFieldValue value={meeting.decisions} />
            </label>
            <label data-meeting-summary-field className="text-sm">
              <span className="mb-1 block font-medium">Documents to Update</span>
              <textarea
                disabled={saving||lifetime.uncertain||!lifetime.available||!canEdit}
                rows={3}
                value={meeting.documents_to_update ?? ""}
                onChange={(e) => setMeeting({ ...meeting, documents_to_update: e.target.value })}
                onBlur={(e) => saveField("documents_to_update", e.target.value)}
                placeholder="e.g. IEP draft, transition plan, consent form."
                className="print:hidden w-full rounded-lg border bg-background px-3 py-2 text-sm"
              />
              <PrintedFieldValue value={meeting.documents_to_update} />
            </label>
            <label data-meeting-summary-field className="text-sm">
              <span className="mb-1 block font-medium">Next Meeting Date</span>
              <input
                type="date"
                disabled={saving||lifetime.uncertain||!lifetime.available||!canEdit}
                value={meeting.next_meeting_date ?? ""}
                onChange={(e) => saveNextMeetingDate(e.target.value)}
                className="print:hidden w-full rounded-lg border bg-background px-3 py-2 text-sm"
              />
              <PrintedFieldValue value={meeting.next_meeting_date} />
              <span className="print:hidden mt-1 block text-xs text-muted-foreground">
                Shown on the calendar so nothing slips.
              </span>
            </label>
          </div>

          {meeting.student_id && (
            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 px-4 py-3 print:hidden">
              <p className="text-xs text-muted-foreground max-w-md">
                Pull the meeting notes, decisions, and family/teacher context
                into the Pathway Report as grounded evidence.
              </p>
              <ExtractEvidenceButton
                mode="text"
                studentId={meeting.student_id}
                sourceKind="meeting"
                sourceId={meeting.id}
                sourceLabel={meeting.title ? `Meeting: ${meeting.title}` : "Meeting notes"}
                contextHint="Team meeting for a student. Focus on decisions, family/teacher input, and follow-ups."
                getText={() =>
                  [
                    meeting.summary,
                    meeting.decisions,
                    meeting.family_concerns,
                    meeting.teacher_notes,
                    meeting.student_voice,
                    meeting.documents_to_update,
                  ]
                    .filter((s) => typeof s === "string" && s.trim().length > 0)
                    .join("\n\n")
                }
                label="Extract evidence from meeting notes"
              />
            </div>
          )}
        </div>
        </fieldset>
      </section>


      <style>{`
        @media print {
          @page { size: Letter; margin: 0.5in; }
          .print\\:hidden { display: none !important; }
          body { background: white !important; }
        }
      `}</style>
    </SiteShell>
  );
}

function AddInline({
  label,
  placeholder,
  onAdd,
  disabled=false,
}: {
  disabled?:boolean;
  label: string;
  placeholder: string;
  onAdd: (v: string) => Promise<void|boolean> | void;
}) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState("");
  if (!open) {
    return (
      <Button disabled={disabled} size="sm" variant="ghost" onClick={() => setOpen(true)}>
        <Plus className="h-3.5 w-3.5" />
        {label}
      </Button>
    );
  }
  return (
    <div className="flex gap-1 print:hidden">
      <input
        aria-label={placeholder}
        disabled={disabled}
        autoFocus
        value={v}
        onChange={(e) => setV(e.target.value)}
        placeholder={placeholder}
        className="w-44 rounded-lg border bg-background px-2 py-1 text-xs"
      />
      <Button
        size="sm"
        disabled={disabled}
        onClick={async () => {
          if (!v.trim()) return;
          if(await onAdd(v.trim())===false)return;
          setV("");
          setOpen(false);
        }}
      >
        Add
      </Button>
    </div>
  );
}

import {useAuth} from "@/hooks/use-auth";
import {usePlanningLifetime} from "@/hooks/use-planning-lifetime";
import {pendingMeetingCreation,beginMeetingCreation,confirmMeetingCreation} from "@/lib/meeting-creation-intent";
import { RoutePageOutlet } from "@/components/RoutePageOutlet";
import { createFileRoute, Link } from "@tanstack/react-router";
import { RoleGuard } from "@/components/RoleGuard";
import { useEffect, useState, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Calendar, Plus, ArrowRight } from "lucide-react";

import { SiteShell } from "@/components/site/SiteShell";
import { Breadcrumbs } from "@/components/site/Breadcrumbs";
import { InfoBox } from "@/components/site/InfoBox";
import { Button } from "@/components/ui/button";
import {
  listMeetings,
  createMeeting,
  checkMeetingCreation,
  MEETING_KINDS,
  type Meeting,
  type MeetingKind,
} from "@/lib/meetings.functions";
import { listStudents, type Student } from "@/lib/students.functions";

export const Route = createFileRoute("/_authenticated/meetings")({
  head: () => ({
    meta: [
      { title: "Meeting Center — TransitionForward" },
      {
        name: "description",
        content:
          "Prep, run, and follow up on PPT/IEP meetings — agendas, student voice, family concerns, and action items in one place.",
      },
    ],
  }),
  component: () => (<RoutePageOutlet><RoleGuard path="/meetings"><MeetingCenterForAccount /></RoleGuard></RoutePageOutlet>),
});

function MeetingCenterForAccount(){const {user}=useAuth();return <MeetingsPage key={user?.id??"signed-out"}/>;}

function MeetingsPage() {
  const lifetime=usePlanningLifetime('meeting-center');
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState<string|null>(null);
  const [pending,setPending]=useState<ReturnType<typeof pendingMeetingCreation>>(null);
  const check=useServerFn(checkMeetingCreation);
  const fetchMeetings = useServerFn(listMeetings);
  const create = useServerFn(createMeeting);
  const fetchStudents = useServerFn(listStudents);
  const [meetings, setMeetings] = useState<Meeting[] | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [showForm, setShowForm] = useState(false);

  async function reload(){
    const sequence=lifetime.nextRead();
    try{const r=await fetchMeetings({data:{expected_viewer_id:lifetime.viewerId}});if(lifetime.currentRead(sequence)){setMeetings(r.meetings);setError(null);}}
    catch{if(lifetime.currentRead(sequence))setError('Meetings could not be loaded. Please try again.');}
  }
  useEffect(()=>{
    setMeetings(null);setStudents([]);setPending(null);setError(null);setSaving(false);
    if(!lifetime.available)return;
    try{setPending(pendingMeetingCreation(lifetime.viewerId!));}catch{setError('The earlier meeting request needs review before another meeting can be created.');}
    void reload();
    fetchStudents().then(r=>{if(lifetime.current()){if(r.loadFailed)throw Error();setStudents(r.students);}}).catch(()=>{if(lifetime.current())setError('Student choices could not be loaded. Please refresh.');});
  },[lifetime.viewerId,lifetime.available]);
  async function checkPending(){
    if(!pending||!lifetime.available||saving)return;
    setSaving(true);
    try{const r=await check({data:{...pending,expected_viewer_id:lifetime.viewerId}});if(!lifetime.current())return;
      confirmMeetingCreation(lifetime.viewerId!,r);setPending(null);lifetime.confirmRead();if(r.state==='committed')setShowForm(false);await reload();
    }catch{if(lifetime.current())setError('The earlier meeting could not be checked. Please try again.');}
    finally{if(lifetime.current())setSaving(false);}
  }
  async function handleCreate(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(pending||error||!lifetime.begin())return;
    const fd=new FormData(e.currentTarget);setSaving(true);setError(null);
    try{const intent=beginMeetingCreation(lifetime.viewerId!,String(fd.get('student_id')));setPending(intent);
      const scheduledRaw=String(fd.get('scheduled_at')||'');
      await create({data:{...intent,expected_viewer_id:lifetime.viewerId,kind:String(fd.get('kind'))as MeetingKind,title:String(fd.get('title')),location:String(fd.get('location')||'')||undefined,scheduled_at:scheduledRaw?new Date(scheduledRaw).toISOString():undefined}});
      if(!lifetime.current())return;confirmMeetingCreation(lifetime.viewerId!,intent);setPending(null);setShowForm(false);await reload();
    }catch{if(lifetime.current()){lifetime.markUncertain();setError('The meeting save could not be confirmed. Check the saved meeting before trying again.');}}
    finally{lifetime.finish();if(lifetime.current())setSaving(false);}
  }

  const studentName = (id: string) => students.find((s) => s.id === id)?.first_name ?? "—";

  const upcoming = (meetings ?? []).filter((m) => m.status === "upcoming");
  const past = (meetings ?? []).filter((m) => m.status !== "upcoming");

  return (
    <SiteShell>
      <div className="demo-shell">
      <div className="mx-auto max-w-5xl px-4 pt-6 sm:px-6 sm:pt-8 lg:px-8 lg:pt-10">
        <Breadcrumbs trail={[{ label: "Dashboard", to: "/dashboard" }, { label: "Meetings" }]} />
      </div>
      <section className="tf-cover mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="tf-eyebrow">Meeting Center</p>
            <h1 className="mt-2 font-display text-3xl font-medium tracking-tight sm:text-4xl">
              Walk Into Every PPT Prepared.
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
              One workspace for upcoming meetings, agendas, student voice, family concerns, teacher
              notes, questions to ask, and follow-up action items.
            </p>
          </div>
          <Button onClick={() => setShowForm((s) => !s)} disabled={students.length === 0}>
            <Plus className="h-4 w-4" />
            {showForm ? "Close" : "Schedule meeting"}
          </Button>
        </div>

        {students.length === 0 && (
          <InfoBox label="Add a student to start" defaultOpen className="mt-6 max-w-2xl">
            Meetings are tied to a student. Add a student first, then schedule.
          </InfoBox>
        )}

        {error&&<p role="alert" className="mx-auto max-w-5xl px-4 text-sm text-destructive">{error}<Button variant="outline" onClick={()=>void reload()}>Reload Meetings</Button></p>}
      {pending&&<div className="mx-auto max-w-5xl px-4"><Button disabled={saving} onClick={()=>void checkPending()}>Check Saved Meeting</Button></div>}
      {showForm && (
          <form
            onSubmit={handleCreate}
            className="mt-6 grid gap-4 rounded-2xl border bg-card p-5 shadow-soft sm:grid-cols-2"
          >
          <fieldset disabled={saving||!!pending||!!error||lifetime.uncertain||!lifetime.available} className="contents">
            <label className="text-sm">
              <span className="mb-1 block font-medium">Student *</span>
              <select required name="student_id" className="w-full rounded-lg border bg-background px-3 py-2">
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.first_name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              <span className="mb-1 block font-medium">Meeting type *</span>
              <select required name="kind" defaultValue="PPT" className="w-full rounded-lg border bg-background px-3 py-2">
                {MEETING_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </label>
            <label className="sm:col-span-2 text-sm">
              <span className="mb-1 block font-medium">Title *</span>
              <input
                required
                name="title"
                maxLength={200}
                placeholder="e.g. Daniel's Spring PPT"
                className="w-full rounded-lg border bg-background px-3 py-2"
              />
            </label>
            <label className="text-sm">
              <span className="mb-1 block font-medium">Date & time</span>
              <input
                type="datetime-local"
                name="scheduled_at"
                className="w-full rounded-lg border bg-background px-3 py-2"
              />
            </label>
            <label className="text-sm">
              <span className="mb-1 block font-medium">Location / link</span>
              <input
                name="location"
                maxLength={200}
                className="w-full rounded-lg border bg-background px-3 py-2"
              />
            </label>
            <div className="sm:col-span-2 flex gap-2">
              <Button type="submit">Schedule</Button>
            </div>
          </fieldset></form>
        )}

        <h2 className="mt-10 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Upcoming
        </h2>
        {meetings === null ? (
          <p className="mt-3 text-sm text-muted-foreground">Loading…</p>
        ) : upcoming.length === 0 ? (
          <div className="mt-3 rounded-2xl border border-dashed bg-muted/30 p-5 text-sm text-muted-foreground">
            No upcoming meetings.{" "}
            {students.length > 0 && (
              <button
                type="button"
                onClick={() => setShowForm(true)}
                className="font-medium text-primary underline-offset-2 hover:underline"
              >
                Schedule one
              </button>
            )}
          </div>
        ) : (
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {upcoming.map((m) => (
              <MeetingCard key={m.id} m={m} student={studentName(m.student_id)} />
            ))}
          </ul>
        )}

        {past.length > 0 && (
          <>
            <h2 className="mt-10 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Past
            </h2>
            <ul className="mt-3 grid gap-3 sm:grid-cols-2">
              {past.map((m) => (
                <MeetingCard key={m.id} m={m} student={studentName(m.student_id)} />
              ))}
            </ul>
          </>
        )}
      </section>
      </div>
    </SiteShell>
  );
}

function MeetingCard({ m, student }: { m: Meeting; student: string }) {
  return (
    <li className="rounded-2xl border bg-card p-5 shadow-soft transition-shadow hover:shadow-lift">
      <Link to="/meetings/$meetingId" params={{ meetingId: m.id }} className="block">
        <div className="flex items-center gap-2">
          <Calendar className="h-4 w-4 text-primary" />
          <span className="text-xs font-semibold uppercase tracking-wider text-primary">
            {m.kind} · {student}
          </span>
        </div>
        <h3 className="mt-2 font-display text-lg">{m.title}</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          {m.scheduled_at ? new Date(m.scheduled_at).toLocaleString() : "Unscheduled"}
          {m.location ? ` · ${m.location}` : ""}
        </p>
        <span className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-primary">
          Open prep <ArrowRight className="h-3.5 w-3.5" />
        </span>
      </Link>
    </li>
  );
}

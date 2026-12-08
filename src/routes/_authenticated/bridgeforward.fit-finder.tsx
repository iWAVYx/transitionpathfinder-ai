import {beginBridgeWrite,bridgeReadIntent,confirmBridgeRequest} from "@/lib/bridgeforward-write-intent";
import {useAuth} from "@/hooks/use-auth";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, useRef, useMemo } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Loader2, Plus, Trash2 } from "lucide-react";

import { SiteShell } from "@/components/site/SiteShell";
import { RoleGuard } from "@/components/RoleGuard";
import { Breadcrumbs } from "@/components/site/Breadcrumbs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { listStudents, type Student } from "@/lib/students.functions";
import {
  listHighSchoolOptions,
  upsertHighSchoolOption,
  deleteHighSchoolOption,
  getFitReview,
  upsertFitReview,
} from "@/lib/bridgeforward.functions";

export const Route = createFileRoute(
  "/_authenticated/bridgeforward/fit-finder",
)({
  head: () => ({ meta: [{ title: "High School Fit Finder — BridgeForward" }] }),
  component: () => (
    <RoleGuard path="/bridgeforward">
      <FitFinderPage />
    </RoleGuard>
  ),
});

type Option = {
  updated_at?: string;
  id?: string;
  student_id: string;
  school_name: string;
  option_type: string;
  pros?: string | null;
  cons?: string | null;
  support_services_notes?: string | null;
  transportation_notes?: string | null;
  notes?: string | null;
  rank?: number | null;
};

const OPTION_TYPES = [
  { v: "neighborhood", l: "Neighborhood" },
  { v: "magnet", l: "Magnet" },
  { v: "technical", l: "Technical" },
  { v: "charter", l: "Charter" },
  { v: "specialized", l: "Specialized" },
  { v: "alternative", l: "Alternative" },
  { v: "private_ood", l: "Private / Out-of-District" },
  { v: "district_program", l: "District Program" },
];

function FitFinderPage() {const {user,loading}=useAuth();if(loading||!user)return <SiteShell><p>Loading BridgeForward…</p></SiteShell>;return <FitFinderPageSession key={user.id} viewerId={user.id}/>;}
function FitFinderPageSession({viewerId}:{viewerId:string}) {
  const loadStudents = useServerFn(listStudents);
  const loadOptions = useServerFn(listHighSchoolOptions);
  const saveOption = useServerFn(upsertHighSchoolOption);
  const removeOption = useServerFn(deleteHighSchoolOption);
  const loadReview = useServerFn(getFitReview);
  const saveReview = useServerFn(upsertFitReview);

  const [students, setStudents] = useState<Student[]>([]);
  const [studentId, setStudentId] = useState("");
  const [uncertain,setUncertain]=useState(false);
  function intent(row:{id:string;updated_at:string}|null){const result=beginBridgeWrite(viewerId,studentId,row);setUncertain(true);return result;}
  function confirmed(id:string|null|undefined){setUncertain(confirmBridgeRequest(viewerId,studentId,id));}
  const [failed,setFailed]=useState(false),[retry,setRetry]=useState(0),[loadedStudent,setLoadedStudent]=useState('');
  const scope=useMemo(()=>({studentId}),[studentId]),scopeRef=useRef(scope),alive=useRef(false);scopeRef.current=scope;
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);

  const [options, setOptions] = useState<Option[]>([]);
  const [loadedReview,setLoadedReview]=useState<{id:string;updated_at:string}|null>(null);
  const [review, setReview] = useState({
    family_priorities: "",
    student_voice: "",
    questions_for_team: "",
  });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled=false;setLoading(true);setFailed(false);
    loadStudents({data:{expected_viewer_id:viewerId}}).then(result=>{
      if(cancelled)return;if(result.loadFailed)throw Error();setStudents(result.students);
      setStudentId(previous=>result.students.some(s=>s.id===previous)?previous:result.students[0]?.id??'');
      if(!result.students.length)setLoading(false);
    }).catch(()=>{if(!cancelled){setFailed(true);setLoading(false);}});
    return()=>{cancelled=true;};
  }, [loadStudents,viewerId,retry]);

  useEffect(() => {
    if (!studentId) return;
    let cancelled=false;setFailed(false);setLoading(true);setLoadedStudent('');setBusy(false);
    Promise.resolve().then(()=>Promise.all([
      loadOptions({ data: bridgeReadIntent(viewerId,studentId) }),
      loadReview({ data: bridgeReadIntent(viewerId,studentId) }),
    ]))
      .then(([{ options,confirmed_request_id }, { review }]) => {
        if(cancelled)return;confirmed(confirmed_request_id);setLoadedReview(review);
        setOptions((options ?? []) as Option[]);
        setReview({
          family_priorities: review?.family_priorities ?? "",
          student_voice: review?.student_voice ?? "",
          questions_for_team: review?.questions_for_team ?? "",
        });
      })
      .then(()=>{if(!cancelled)setLoadedStudent(studentId);})
      .catch(()=>{if(!cancelled)setFailed(true);})
      .finally(() => {if(!cancelled)setLoading(false);});
    return()=>{cancelled=true;};
  }, [studentId,viewerId,retry, loadOptions, loadReview]);

  function addBlankOption() {
    setOptions((p) => [
      ...p,
      { student_id: studentId, school_name: "", option_type: "neighborhood" },
    ]);
  }

  async function persistOption(idx: number) {
    if(loading||failed||uncertain||loadedStudent!==studentId)return;const operationScope=scope;

    const o = options[idx];
    if (!o.school_name.trim()) {
      toast.error("Add a school name first");
      return;
    }
    setBusy(true);
    try {
      const result = await saveOption({
        data: {
          ...o,
          ...intent(o.id?{id:o.id,updated_at:o.updated_at!}:null),
          student_id: studentId,
          school_name: o.school_name.trim(),
          option_type: o.option_type as never,
        },
      });
      if(!alive.current||scopeRef.current!==operationScope)return;
      confirmed(result.receipt.request_id);setRetry(value=>value+1);
      toast.success("School option saved");
    } catch (err) {
      if(!alive.current||scopeRef.current!==operationScope)return;
      toast.error(err instanceof Error ? err.message : "Could not save");
    } finally {
      if(alive.current&&scopeRef.current===operationScope)setBusy(false);
    }
  }

  async function deleteOption(idx:number){
    if(loading||failed||uncertain||busy||loadedStudent!==studentId)return;const operationScope=scope;const option=options[idx];
    if(!option.id){setOptions(p=>p.filter((_,i)=>i!==idx));return;}
    setBusy(true);try{const result=await removeOption({data:{id:option.id,student_id:studentId,...intent({id:option.id,updated_at:option.updated_at!})}});if(!alive.current||scopeRef.current!==operationScope)return;confirmed(result.receipt.request_id);setRetry(value=>value+1);}catch(error){if(alive.current&&scopeRef.current===operationScope)toast.error(error instanceof Error?error.message:"Removal was not confirmed. Check current records.");}finally{if(alive.current&&scopeRef.current===operationScope)setBusy(false);}
  }

  async function saveReviewNow() {
    if(loading||failed||uncertain||loadedStudent!==studentId)return;const operationScope=scope;

    setBusy(true);
    try {
      const result=await saveReview({
        data: {
          student_id: studentId,
          ...intent(loadedReview),
          family_priorities: review.family_priorities || null,
          student_voice: review.student_voice || null,
          questions_for_team: review.questions_for_team || null,
        },
      });
      if(!alive.current||scopeRef.current!==operationScope)return;
      confirmed(result.receipt.request_id);setRetry(value=>value+1);
      toast.success("Fit review saved");
    } catch (err) {
      if(!alive.current||scopeRef.current!==operationScope)return;
      toast.error(err instanceof Error ? err.message : "Could not save");
    } finally {
      if(alive.current&&scopeRef.current===operationScope)setBusy(false);
    }
  }

  if(uncertain&&!loading)return <SiteShell><div role="alert" className="mx-auto max-w-3xl px-4 py-8"><p>The previous change needs confirmation before another save.</p><Button onClick={()=>setRetry(value=>value+1)}>Check Current Records</Button></div></SiteShell>;
  if(failed)return <SiteShell><div role="alert" className="mx-auto max-w-3xl px-4 py-8"><p>BridgeForward records could not be loaded. Please try again.</p><Button onClick={()=>setRetry(value=>value+1)}>Try Again</Button></div></SiteShell>;
  if(loading||(studentId&&loadedStudent!==studentId))return <SiteShell><p className="mx-auto max-w-3xl px-4 py-8">Loading BridgeForward…</p></SiteShell>;
  if (students.length === 0 && !loading) {
    return (
      <SiteShell>
        <div className="mx-auto max-w-3xl px-4 pb-20 pt-6 sm:px-6 lg:px-8">
          <Breadcrumbs
            trail={[
              { label: "BridgeForward", to: "/bridgeforward" },
              { label: "Fit Finder" },
            ]}
          />
          <p className="mt-6 text-sm text-muted-foreground">
            Add a student first to compare high school options.
          </p>
        </div>
      </SiteShell>
    );
  }

  return (
    <SiteShell>
      <div className="mx-auto max-w-4xl px-4 pb-20 pt-6 sm:px-6 sm:pt-8 lg:px-8 lg:pt-10">
        <Breadcrumbs
          trail={[
            { label: "BridgeForward", to: "/bridgeforward" },
            { label: "Fit Finder" },
          ]}
        />
        <h1 className="mt-6 font-display text-3xl font-medium tracking-tight sm:text-4xl">
          High School Fit Finder
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Add the schools you're considering. Compare what matters, then save
          what the family wants the team to know.
        </p>

        {students.length > 1 && (
          <div className="mt-6 max-w-xs">
            <Label htmlFor="student">Student</Label>
            <Select value={studentId} onValueChange={setStudentId}>
              <SelectTrigger id="student" className="mt-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {students.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.first_name} {s.last_name ?? ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        {loading ? (
          <div className="mt-10 flex items-center justify-center text-sm text-muted-foreground">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading…
          </div>
        ) : (
          <>
            <div className="mt-6 space-y-4">
              {options.map((o, idx) => (
                <Card key={o.id ?? `new-${idx}`}>
                  <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
                    <CardTitle className="text-base">
                      Option #{idx + 1}
                    </CardTitle>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Remove ${o.school_name || `option ${idx + 1}`}`}
                      disabled={busy||uncertain}
                      onClick={() => deleteOption(idx)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </CardHeader>
                  <CardContent className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <Label>School name</Label>
                      <Input
                        className="mt-1"
                        value={o.school_name}
                        onChange={(e) =>
                          setOptions((p) =>
                            p.map((x, i) =>
                              i === idx
                                ? { ...x, school_name: e.target.value }
                                : x,
                            ),
                          )
                        }
                      />
                    </div>
                    <div>
                      <Label>Type</Label>
                      <Select
                        value={o.option_type}
                        onValueChange={(v) =>
                          setOptions((p) =>
                            p.map((x, i) =>
                              i === idx ? { ...x, option_type: v } : x,
                            ),
                          )
                        }
                      >
                        <SelectTrigger className="mt-1">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {OPTION_TYPES.map((t) => (
                            <SelectItem key={t.v} value={t.v}>
                              {t.l}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="sm:col-span-2">
                      <Label>Pros</Label>
                      <Textarea
                        className="mt-1 min-h-[60px]"
                        value={o.pros ?? ""}
                        onChange={(e) =>
                          setOptions((p) =>
                            p.map((x, i) =>
                              i === idx ? { ...x, pros: e.target.value } : x,
                            ),
                          )
                        }
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <Label>Cons / concerns</Label>
                      <Textarea
                        className="mt-1 min-h-[60px]"
                        value={o.cons ?? ""}
                        onChange={(e) =>
                          setOptions((p) =>
                            p.map((x, i) =>
                              i === idx ? { ...x, cons: e.target.value } : x,
                            ),
                          )
                        }
                      />
                    </div>
                    <div>
                      <Label>Support services</Label>
                      <Textarea
                        className="mt-1 min-h-[48px]"
                        value={o.support_services_notes ?? ""}
                        onChange={(e) =>
                          setOptions((p) =>
                            p.map((x, i) =>
                              i === idx
                                ? {
                                    ...x,
                                    support_services_notes: e.target.value,
                                  }
                                : x,
                            ),
                          )
                        }
                      />
                    </div>
                    <div>
                      <Label>Transportation</Label>
                      <Textarea
                        className="mt-1 min-h-[48px]"
                        value={o.transportation_notes ?? ""}
                        onChange={(e) =>
                          setOptions((p) =>
                            p.map((x, i) =>
                              i === idx
                                ? { ...x, transportation_notes: e.target.value }
                                : x,
                            ),
                          )
                        }
                      />
                    </div>
                    <div className="sm:col-span-2 flex justify-end">
                      <Button
                        size="sm"
                        onClick={() => persistOption(idx)}
                        disabled={busy||uncertain}
                      >
                        Save option
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}

              <Button variant="outline" onClick={addBlankOption}>
                <Plus className="mr-1.5 h-4 w-4" /> Add a school
              </Button>
            </div>

            <Card className="mt-8">
              <CardHeader>
                <CardTitle className="text-base">Fit review</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div>
                  <Label>What matters most to the family</Label>
                  <Textarea
                    className="mt-1 min-h-[64px]"
                    value={review.family_priorities}
                    onChange={(e) =>
                      setReview((p) => ({
                        ...p,
                        family_priorities: e.target.value,
                      }))
                    }
                  />
                </div>
                <div>
                  <Label>What the student is saying</Label>
                  <Textarea
                    className="mt-1 min-h-[64px]"
                    value={review.student_voice}
                    onChange={(e) =>
                      setReview((p) => ({
                        ...p,
                        student_voice: e.target.value,
                      }))
                    }
                  />
                </div>
                <div>
                  <Label>Questions for the receiving school team</Label>
                  <Textarea
                    className="mt-1 min-h-[64px]"
                    value={review.questions_for_team}
                    onChange={(e) =>
                      setReview((p) => ({
                        ...p,
                        questions_for_team: e.target.value,
                      }))
                    }
                  />
                </div>
                <div className="flex justify-end">
                  <Button onClick={saveReviewNow} disabled={busy||uncertain}>
                    Save review
                  </Button>
                </div>
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </SiteShell>
  );
}

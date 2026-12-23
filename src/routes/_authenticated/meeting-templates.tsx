import {useAuth} from "@/hooks/use-auth";
import {usePlanningLifetime} from "@/hooks/use-planning-lifetime";
import {beginP3,pendingP3,confirmP3} from "@/lib/membership-sharing-pending";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Plus, Trash2, Save, ClipboardList, Loader2, Target, ShieldAlert } from "lucide-react";

import { SiteShell } from "@/components/site/SiteShell";
import { RoleGuard } from "@/components/RoleGuard";
import { Breadcrumbs } from "@/components/site/Breadcrumbs";
import { PageContainer } from "@/components/layout/PageContainer";
import { PageHeader } from "@/components/layout/PageHeader";
import { Section } from "@/components/layout/Section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  listMeetingTemplates,
  getMeetingTemplate,
  createMeetingTemplate,
  checkTemplateCreation,
  updateMeetingTemplate,
  deleteMeetingTemplate,
  upsertTemplateItem,
  deleteTemplateItem,
  type MeetingTemplate,
  type MeetingTemplateItem,
} from "@/lib/meeting-templates.functions";

export const Route = createFileRoute("/_authenticated/meeting-templates")({
  head: () => ({
    meta: [
      { title: "Meeting Templates — TransitionForward" },
      {
        name: "description",
        content:
          "Build reusable IEP meeting agendas and compliance checklists tied to transition goals.",
      },
    ],
  }),
  component: Page,
});

const BANDS = [
  { value: "", label: "Any" },
  { value: "early", label: "Pre-transition" },
  { value: "age_14", label: "Age 14+" },
  { value: "age_16", label: "Age 16+" },
  { value: "age_17", label: "Age 17 (rights notice)" },
  { value: "age_18_plus", label: "Age 18+" },
  { value: "exit_year", label: "Exit year" },
];

const KINDS = ["PPT", "IEP", "transition", "other"];
const COMPLIANCE_KEYS = [
  { value: "ct_age_14_planning", label: "CT — Age 14 transition planning" },
  { value: "ct_age_17_notice", label: "CT — Age 17 rights notice" },
  { value: "ct_age_18_decision_making", label: "CT — Age 18 decision-making" },
  { value: "ct_exit_summary", label: "CT — Exit year summary" },
];

function Page() {
  const {user}=useAuth();
  return (
    <RoleGuard path="/meeting-templates" allow={["educator", "admin"]}>
      <SiteShell>
        <PageContainer>
          <Breadcrumbs trail={[{ label: "Meeting Templates" }]} />
          <PageHeader
            eyebrow="Educator"
            title="Meeting Templates"
            description="Build reusable PPT/IEP agendas and checklists. Apply them to any meeting to auto-pull in that student's transition goals and Connecticut compliance milestones."
          />
          <Body key={user?.id??"signed-out"}/>
        </PageContainer>
      </SiteShell>
    </RoleGuard>
  );
}

function Body() {
  const scope=usePlanningLifetime('template-library');
  const check=useServerFn(checkTemplateCreation);
  const [pending,setPending]=useState<string|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState<string|null>(null);
  const pendingKey=`tf:template-create:${scope.viewerId}`;

  const list = useServerFn(listMeetingTemplates);
  const create = useServerFn(createMeetingTemplate);

  const [templates, setTemplates] = useState<MeetingTemplate[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newName, setNewName] = useState("");

  async function reload(){const sequence=scope.nextRead();try{const r=await list();if(scope.currentRead(sequence)){setTemplates(r.templates);setError(null);}}catch{if(scope.currentRead(sequence))setError('The template library could not be loaded. Please try again.');}}
  useEffect(()=>{if(!scope.available)return;try{setPending(pendingP3(pendingKey));}catch{setError('This browser cannot track template saves safely.');}void reload();},[scope.viewerId,scope.available]);
  async function handleCreate(e:React.FormEvent){e.preventDefault();if(!newName.trim()||pending||error||!scope.begin())return;setBusy(true);
    try{const request_id=beginP3(pendingKey);setPending(request_id);const {template}=await create({data:{request_id,expected_viewer_id:scope.viewerId,name:newName.trim(),kind:'PPT',is_shared:true}});if(!scope.current())return;confirmP3(pendingKey,request_id,template.id);if(pendingP3(pendingKey))throw Error();setPending(null);setNewName('');await reload();if(scope.current())setSelectedId(template.id);
    }catch{if(scope.current()){scope.markUncertain();setError('The template save could not be confirmed. Check saved templates before trying again.');}}
    finally{scope.finish();if(scope.current())setBusy(false);}
  }
  async function checkPending(){if(!pending||busy||!scope.current())return;setBusy(true);try{const result=await check({data:{request_id:pending,expected_viewer_id:scope.viewerId}});if(!scope.current())return;confirmP3(pendingKey,pending,result.request_id);if(pendingP3(pendingKey))throw Error();setPending(null);scope.confirmRead();await reload();if(result.state==='committed'&&scope.current())setNewName('');}catch{if(scope.current())setError('The earlier template could not be checked. Please try again.');}finally{if(scope.current())setBusy(false);}}

  if (templates === null && error) return <div role="alert">{error}<Button onClick={()=>void reload()}>Reload Templates</Button></div>;
  if (templates === null) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading templates…
      </p>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
      <aside className="space-y-4">
        {error&&<div role="alert">{error}<Button variant="outline" onClick={()=>void reload()}>Reload Templates</Button></div>}
        {pending&&<Button disabled={busy} onClick={()=>void checkPending()}>Check Saved Templates</Button>}
        <form onSubmit={handleCreate} className="rounded-2xl border bg-card p-4 shadow-soft">
          <label className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            New template
          </label>
          <div className="mt-2 flex gap-2">
            <Input
              disabled={busy||!!pending||!!error||scope.uncertain}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Age 14 Transition PPT"
              maxLength={120}
            />
            <Button disabled={busy||!!pending||!!error||scope.uncertain} type="submit" size="icon" aria-label="Create template">
              <Plus className="h-4 w-4" />
            </Button>
          </div>
        </form>

        <Section title="Library" description={`${templates.length} template${templates.length === 1 ? "" : "s"}`}>
          {templates.length === 0 ? (
            <p className="text-sm text-muted-foreground">No templates yet.</p>
          ) : (
            <ul className="space-y-2">
              {templates.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(t.id)}
                    className={`w-full rounded-xl border p-3 text-left text-sm shadow-soft transition hover:bg-muted ${
                      selectedId === t.id ? "border-primary bg-primary/5" : "bg-card"
                    }`}
                  >
                    <p className="font-medium">{t.name}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {t.kind}
                      {t.recommended_band ? ` · ${BANDS.find(b=>b.value===t.recommended_band)?.label??t.recommended_band.replace(/_/g," ")}` : ""}
                      {t.is_shared ? "" : " · Private"}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </aside>

      <div>
        {selectedId ? (
          <Editor key={selectedId} templateId={selectedId} onDeleted={() => { setSelectedId(null); reload(); }} onSaved={reload} />
        ) : (
          <div className="rounded-2xl border bg-card p-8 text-center shadow-soft">
            <ClipboardList className="mx-auto h-8 w-8 text-muted-foreground" />
            <p className="mt-3 font-display text-lg">Pick a template to edit</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Or create a new one to start building your agenda and compliance checklist.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function Editor({
  templateId,
  onDeleted,
  onSaved,
}: {
  templateId: string;
  onDeleted: () => void;
  onSaved: () => void;
}) {
  const scope=usePlanningLifetime(templateId);
  const [error,setError]=useState<string|null>(null);
  const [canEdit,setCanEdit]=useState(false);
  const [reset,setReset]=useState(0);
  const get = useServerFn(getMeetingTemplate);
  const update = useServerFn(updateMeetingTemplate);
  const del = useServerFn(deleteMeetingTemplate);
  const upsertItem = useServerFn(upsertTemplateItem);
  const delItem = useServerFn(deleteTemplateItem);

  const [template, setTemplate] = useState<MeetingTemplate | null>(null);
  const [items, setItems] = useState<MeetingTemplateItem[]>([]);
  const [busy, setBusy] = useState(false);

  async function reload(){const sequence=scope.nextRead();try{const r=await get({data:{id:templateId,expected_viewer_id:scope.viewerId}});if(!scope.currentRead(sequence))return;setTemplate(r.template);setItems(r.items);setCanEdit(r.canEdit===true);setError(null);scope.confirmRead();}catch{if(scope.currentRead(sequence)){setCanEdit(false);setError('The saved template could not be loaded. Please reload.');}}}
  useEffect(()=>{void reload();},[templateId,scope.viewerId]);
  async function runWrite(fn:(input:any)=>Promise<any>,patch:Record<string,unknown>){if(!template||!canEdit||!scope.begin())return false;setBusy(true);setError(null);try{const result=await fn({data:{...patch,template_id:template.id,expected_updated_at:template.updated_at,expected_viewer_id:scope.viewerId}});if(!scope.current())return false;setTemplate(result.template);if(fn===del){onDeleted();return true;}await reload();if(scope.current())onSaved();return true;}catch{if(scope.current()){scope.markUncertain();setError('The template change could not be confirmed. Reload the saved template before trying again.');}return false;}finally{scope.finish();if(scope.current())setBusy(false);}}
  if(!template)return <div>{error?<div role="alert">{error}<Button onClick={()=>void reload()}>Reload Template</Button></div>:<p>Loading template…</p>}</div>;
  async function saveMeta(patch:Partial<MeetingTemplate>){if(!template)return;setTemplate({...template,...patch});await runWrite(update,{...patch,id:template.id});}
  async function handleDelete(){if(!template||!confirm(`Delete template "${template.name}"? Saved meeting references may prevent deletion.`))return;await runWrite(del,{id:template.id});}

  return (
    <div className="space-y-6">
      {error&&<div role="alert">{error}<Button onClick={()=>{setReset(v=>v+1);void reload();}}>Reload Saved Template And Discard Unsaved Changes</Button></div>}
      {!canEdit&&!error&&<p className="text-sm text-muted-foreground">This shared template is read-only. You can apply it to a meeting you can edit.</p>}
      <fieldset disabled={busy||scope.uncertain||!canEdit} className="min-w-0 space-y-6 border-0 p-0">
      <div className="rounded-2xl border bg-card p-5 shadow-soft">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex-1">
            <Input
              value={template.name}
              maxLength={120}
              onChange={(e) => setTemplate({ ...template, name: e.target.value })}
              onBlur={(e) => saveMeta({ name: e.target.value })}
              className="text-lg font-display"
            />
          </div>
          <Button variant="outline" size="sm" onClick={handleDelete} disabled={busy}>
            <Trash2 className="h-4 w-4" /> Delete
          </Button>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <label className="text-xs">
            <span className="block font-medium text-muted-foreground">Meeting kind</span>
            <select
              value={template.kind}
              onChange={(e) => saveMeta({ kind: e.target.value })}
              className="mt-1 w-full rounded-md border bg-background px-2 py-2 text-sm"
            >
              {KINDS.map((k) => (
                <option key={k} value={k}>{k}</option>
              ))}
            </select>
          </label>
          <label className="text-xs">
            <span className="block font-medium text-muted-foreground">Recommended band</span>
            <select
              value={template.recommended_band ?? ""}
              onChange={(e) => saveMeta({ recommended_band: e.target.value || null })}
              className="mt-1 w-full rounded-md border bg-background px-2 py-2 text-sm"
            >
              {BANDS.map((b) => (
                <option key={b.value} value={b.value}>{b.label}</option>
              ))}
            </select>
          </label>
          <label className="text-xs">
            <span className="block font-medium text-muted-foreground">Sharing</span>
            <select
              value={template.is_shared ? "shared" : "private"}
              onChange={(e) => saveMeta({ is_shared: e.target.value === "shared" })}
              className="mt-1 w-full rounded-md border bg-background px-2 py-2 text-sm"
            >
              <option value="shared">Shared Template Library</option>
              <option value="private">Private Template</option>
            </select>
          </label>
        </div>

        <label className="mt-4 block text-xs">
          <span className="block font-medium text-muted-foreground">Description</span>
          <Textarea
            value={template.description ?? ""}
            maxLength={2000}
            onChange={(e) => setTemplate({ ...template, description: e.target.value })}
            onBlur={(e) => saveMeta({ description: e.target.value || null })}
            placeholder="When to use this template, who should attend, special notes…"
            className="mt-1"
            rows={2}
          />
        </label>
      </div>

      <Section
        title="Agenda & checklist items"
        description="Each item becomes a checkbox on the meeting. Link an item to a compliance milestone so the checklist follows the student's age band."
      >
        <ul className="space-y-2">
          {items.map((it, i) => (
            <ItemRow
              key={`${it.id}:${reset}`}
              item={it}
              index={i}
              onSave={async(patch)=>{await runWrite(upsertItem,{...patch,id:it.id});}}
              onDelete={async()=>{await runWrite(delItem,{id:it.id});}}
            />
          ))}
        </ul>

        <NewItemForm
          onAdd={async(payload)=>runWrite(upsertItem,{...payload,request_id:crypto.randomUUID()})}
        />
      </Section>
      </fieldset>
    </div>
  );
}

function ItemRow({
  item,
  index,
  onSave,
  onDelete,
}: {
  item: MeetingTemplateItem;
  index: number;
  onSave: (patch: {
    title: string;
    notes: string | null;
    links_to: "custom" | "goal" | "compliance";
    compliance_key: string | null;
  }) => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const [title, setTitle] = useState(item.title);
  const [notes, setNotes] = useState(item.notes ?? "");
  const [linksTo, setLinksTo] = useState(item.links_to);
  const [complianceKey, setComplianceKey] = useState(item.compliance_key ?? "");

  useEffect(()=>{setTitle(item.title);setNotes(item.notes??'');setLinksTo(item.links_to);setComplianceKey(item.compliance_key??'');},[item.title,item.notes,item.links_to,item.compliance_key]);
  const dirty =
    title !== item.title ||
    (notes || "") !== (item.notes || "") ||
    linksTo !== item.links_to ||
    (complianceKey || "") !== (item.compliance_key || "");

  return (
    <li className="rounded-xl border bg-card p-3 shadow-soft">
      <div className="flex items-start gap-2">
        <span className="mt-2 w-6 shrink-0 text-center text-xs font-semibold text-muted-foreground">
          {index + 1}.
        </span>
        <div className="min-w-0 flex-1 space-y-2">
          <Input
            value={title}
            maxLength={240}
            onChange={(e) => setTitle(e.target.value)}
            className="font-medium"
          />
          <Textarea
            rows={2}
            value={notes}
            maxLength={2000}
            placeholder="Optional notes for the team"
            onChange={(e) => setNotes(e.target.value)}
          />
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={linksTo}
              onChange={(e) => setLinksTo(e.target.value as typeof linksTo)}
              className="rounded-md border bg-background px-2 py-1 text-xs"
              aria-label="Linked to"
            >
              <option value="custom">No link</option>
              <option value="goal">Tied to a transition goal (auto-resolved per student)</option>
              <option value="compliance">Tied to a compliance milestone</option>
            </select>
            {linksTo === "compliance" ? (
              <select
                value={complianceKey}
                onChange={(e) => setComplianceKey(e.target.value)}
                className="rounded-md border bg-background px-2 py-1 text-xs"
                aria-label="Compliance milestone"
              >
                <option value="">Select milestone…</option>
                {COMPLIANCE_KEYS.map((c) => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
              </select>
            ) : null}
            {linksTo === "compliance" ? (
              <Badge variant="secondary" className="gap-1 text-[10px]">
                <ShieldAlert className="h-3 w-3" /> Compliance
              </Badge>
            ) : linksTo === "goal" ? (
              <Badge variant="secondary" className="gap-1 text-[10px]">
                <Target className="h-3 w-3" /> Goal review
              </Badge>
            ) : null}

            <div className="ml-auto flex gap-1">
              <Button
                size="sm"
                variant="outline"
                disabled={!dirty || !title.trim()}
                onClick={() =>
                  onSave({
                    title: title.trim(),
                    notes: notes.trim() || null,
                    links_to: linksTo,
                    compliance_key: linksTo === "compliance" ? complianceKey || null : null,
                  })
                }
              >
                <Save className="h-3.5 w-3.5" /> Save
              </Button>
              <Button size="sm" variant="ghost" onClick={onDelete} aria-label="Delete item">
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </div>
      </div>
    </li>
  );
}

function NewItemForm({
  onAdd,
}: {
  onAdd: (p: {
    title: string;
    notes: string | null;
    links_to: "custom" | "goal" | "compliance";
    compliance_key: string | null;
  }) => Promise<boolean>;
}) {
  const [title, setTitle] = useState("");
  const [linksTo, setLinksTo] = useState<"custom" | "goal" | "compliance">("custom");
  const [complianceKey, setComplianceKey] = useState("");

  return (
    <form
      className="mt-3 rounded-xl border border-dashed bg-background p-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!title.trim()) return;
        const saved=await onAdd({
          title: title.trim(),
          notes: null,
          links_to: linksTo,
          compliance_key: linksTo === "compliance" ? complianceKey || null : null,
        });
        if(!saved)return;
        setTitle("");
        setLinksTo("custom");
        setComplianceKey("");
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Add agenda item or checklist entry"
          maxLength={240}
          className="min-w-[200px] flex-1"
        />
        <select
          value={linksTo}
          onChange={(e) => setLinksTo(e.target.value as typeof linksTo)}
          className="rounded-md border bg-background px-2 py-2 text-xs"
        >
          <option value="custom">No link</option>
          <option value="goal">Goal review</option>
          <option value="compliance">Compliance</option>
        </select>
        {linksTo === "compliance" ? (
          <select
            value={complianceKey}
            onChange={(e) => setComplianceKey(e.target.value)}
            className="rounded-md border bg-background px-2 py-2 text-xs"
          >
            <option value="">Select milestone…</option>
            {COMPLIANCE_KEYS.map((c) => (
              <option key={c.value} value={c.value}>{c.label}</option>
            ))}
          </select>
        ) : null}
        <Button type="submit" size="sm" disabled={!title.trim()}>
          <Plus className="h-4 w-4" /> Add
        </Button>
      </div>
    </form>
  );
}

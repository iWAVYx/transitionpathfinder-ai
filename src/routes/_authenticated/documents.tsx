import { useDocumentIntake } from "@/hooks/use-document-intake";
import { useAuth } from "@/hooks/use-auth";
import { RoutePageOutlet } from "@/components/RoutePageOutlet";
import { createFileRoute, Link } from "@tanstack/react-router";
import { RoleGuard } from "@/components/RoleGuard";
import { ensureRoleAccess } from "@/lib/route-role-guard";
import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  FileText,
  FolderOpen,
  Search,
  Sparkles,
  CheckCircle2,
  UploadCloud,
  Eye,
  ShieldAlert,
  RefreshCw,
} from "lucide-react";

import { SiteShell } from "@/components/site/SiteShell";
import { IllustratedEmptyState } from "@/components/empty/IllustratedEmptyState";
import { Breadcrumbs } from "@/components/site/Breadcrumbs";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { MissingDocumentsChecklist } from "@/components/documents/MissingDocumentsChecklist";
import { DocumentReadinessMeter } from "@/components/documents/DocumentReadinessMeter";
import { buildLiveDocumentReadiness } from "@/lib/document-readiness";
import {
  listAllDocuments,
  type CrossDocumentRow,
  type DocumentReviewStatus,
} from "@/lib/cross-docs.functions";
import { rescanDocument } from "@/lib/documents.functions";
import {
  PROTECTED_FILE_UPLOADS_ENABLED,
} from "@/lib/protected-file-uploads";



export const Route = createFileRoute("/_authenticated/documents")({
  beforeLoad: () => ensureRoleAccess(["family", "educator", "admin"]),
  head: () => ({ meta: [{ title: "Documents — TransitionForward" }] }),
  component: () => (
    <RoutePageOutlet><RoleGuard path="/documents">
      <DocumentsHubPage />
    </RoleGuard></RoutePageOutlet>
  ),
});

type FilterKey = "all" | DocumentReviewStatus;

const STATUS_META: Record<
  DocumentReviewStatus,
  { label: string; tone: string; icon: React.ComponentType<{ className?: string }>; description: string }
> = {
  uploaded: {
    label: "Uploaded",
    tone: "bg-muted text-muted-foreground",
    icon: UploadCloud,
    description: "These files are saved. No draft is available for review yet.",
  },
  ai_extracted: {
    label: "AI Drafted",
    tone: "bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-300",
    icon: Sparkles,
    description: "These drafts need someone to check each section.",
  },
  in_review: {
    label: "In Review",
    tone: "bg-blue-100 text-blue-900 dark:bg-blue-500/15 dark:text-blue-300",
    icon: Eye,
    description: "Someone has started reviewing these documents.",
  },
  linked: {
    label: "Linked",
    tone: "bg-primary/10 text-primary",
    icon: CheckCircle2,
    description: "These files have a saved summary or reviewed information linked to a student.",
  },
};

function DocumentsHubPage() {
  const fetchAll = useServerFn(listAllDocuments);
  const rescan = useServerFn(rescanDocument);
  const { user, loading: authLoading } = useAuth();
  const scopeKey = !authLoading && user?.id ? user.id : null;
  const intakeOpen = useDocumentIntake(PROTECTED_FILE_UPLOADS_ENABLED ? scopeKey : null);
  type Scope = { key: string | null; serial: number };
  const scope = useRef<Scope>({ key: scopeKey, serial: 0 });
  if (scope.current.key !== scopeKey) scope.current = { key: scopeKey, serial: 0 };
  const current = (request: Scope) => request.key !== null && scope.current === request;
  useEffect(() => () => { scope.current = { ...scope.current }; }, []);
  const [loadedScope, setLoadedScope] = useState<Scope | null>(null);
  const [failedScope, setFailedScope] = useState<Scope | null>(null);
  const [storedRows, setRows] = useState<CrossDocumentRow[] | null>(null);
  const rows = loadedScope && current(loadedScope) ? storedRows : null;
  const [filter, setFilter] = useState<FilterKey>("all");
  const [q, setQ] = useState("");
  const [rescanning, setRescanning] = useState<Record<string, boolean>>({});

  const reload = () => {
    const request = scope.current;
    if (!request.key) return;
    const serial = ++request.serial;
    setFailedScope(null);
    fetchAll()
      .then((r) => { if (current(request) && request.serial === serial) { setRows(r.documents); setLoadedScope(request); } })
      .catch(() => {
        if (current(request) && request.serial === serial) {
          setRows(null);
          setLoadedScope(null);
          setFailedScope(request);
        }
      });
  };

  useEffect(() => {
    setRows(null); setLoadedScope(null); setRescanning({}); setFilter("all"); setQ("");
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchAll, scopeKey]);

  const handleRescan = async (id: string) => {
    const request = scope.current;
    if (!PROTECTED_FILE_UPLOADS_ENABLED || !intakeOpen || rescanning[id] || !current(request) || loadedScope !== request || !rows?.some(row => row.id === id && row.scan_status === "failed")) return;
    setRescanning((s) => ({ ...s, [id]: true }));
    try {
      const res = await rescan({ data: { id, expected_viewer_id: request.key! } });
      if (!current(request)) return;
      if (res.ok) {
        toast.success("Scan clean — summary review queued.");
      } else {
        toast.error(res.code === "infected"
          ? "Threat detected. The file is quarantined; removal has not been confirmed."
          : "The scan could not clear this file. It remains quarantined.");
      }
      reload();
    } catch (err) {
      if (!current(request)) return;
      toast.error(err instanceof Error ? err.message : "Could not rescan document.");
      reload();
    } finally {
      if (current(request)) setRescanning((s) => {
        const next = { ...s }; delete next[id]; return next;
      });
    }
  };


  const filtered = useMemo(() => {
    if (!rows) return [];
    return rows.filter((d) => {
      if (filter !== "all" && d.review_status !== filter) return false;
      if (q && !`${d.title} ${d.student_first_name}`.toLowerCase().includes(q.toLowerCase()))
        return false;
      return true;
    });
  }, [rows, filter, q]);

  const counts = useMemo(() => {
    const base: Record<DocumentReviewStatus, number> = {
      uploaded: 0,
      ai_extracted: 0,
      in_review: 0,
      linked: 0,
    };
    (rows ?? []).forEach((d) => {
      base[d.review_status] += 1;
    });
    return base;
  }, [rows]);

  const readinessItems = useMemo(() => buildLiveDocumentReadiness(rows ?? []), [rows]);

  if (failedScope && current(failedScope)) {
    return (
      <SiteShell>
        <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
          <h1 className="font-display text-3xl">Your Documents</h1>
          <p role="alert" className="my-4">We couldn’t load your documents. Try again to see your files.</p>
          <Button type="button" onClick={reload}>Try again</Button>
        </section>
      </SiteShell>
    );
  }

  return (
    <SiteShell>
      <div className="demo-shell">
      <div className="mx-auto max-w-6xl px-4 pt-6 sm:px-6 sm:pt-8 lg:px-8 lg:pt-10">
        <Breadcrumbs trail={[{ label: "Dashboard", to: "/dashboard" }, { label: "Documents" }]} />
        <div className="mt-4">
          <DocumentReadinessMeter items={readinessItems} loading={rows === null} />
        </div>
      </div>

      <section className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
        <header className="tf-cover px-6 py-10 sm:px-10 sm:py-12">
          <p className="tf-eyebrow">Your Documents</p>
          <h1 className="mt-3 max-w-3xl font-display text-3xl font-medium leading-[1.05] tracking-tight sm:text-4xl lg:text-5xl">
            Every IEP, Evaluation, and Plan — in One Calm Place.
          </h1>
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            Each document moves through four steps: <strong>Uploaded</strong> →{" "}
            <strong>AI Drafted</strong> → <strong>In Review</strong> →{" "}
            <strong>Linked</strong>. You see exactly where every file stands and
            who still needs to look at it.
          </p>
        </header>

        {(!PROTECTED_FILE_UPLOADS_ENABLED || !intakeOpen) && (
          <div
            role="status"
            className="mt-6 flex items-start gap-3 rounded-2xl border border-amber-200/70 bg-amber-50/60 p-4 text-sm leading-relaxed text-amber-950 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-100"
          >
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
            <p>
              <strong>New document uploads are temporarily paused.</strong>{" "}
              You can’t retry a failed scan while uploads are paused. Documents already here remain available according to
              their existing permissions.
            </p>
          </div>
        )}


        {/* Status pipeline */}
        <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <StatChip
            label="All documents"
            value={rows?.length ?? 0}
            active={filter === "all"}
            onClick={() => setFilter("all")}
            icon={<FolderOpen className="h-4 w-4" />}
          />
          {(Object.keys(STATUS_META) as DocumentReviewStatus[]).map((key) => {
            const meta = STATUS_META[key];
            const Icon = meta.icon;
            return (
              <StatChip
                key={key}
                label={meta.label}
                value={counts[key]}
                active={filter === key}
                onClick={() => setFilter(key)}
                icon={<Icon className="h-4 w-4" />}
              />
            );
          })}
        </div>

        {filter !== "all" && (
          <p className="mt-3 text-xs text-muted-foreground">
            {STATUS_META[filter].description}
          </p>
        )}

        {rows && (
          <MissingDocumentsChecklist
            rows={rows}
            className="mt-6"
            ctaLabel={PROTECTED_FILE_UPLOADS_ENABLED && intakeOpen ? "Upload from a student" : "View students"}
          />
        )}

        <div className="mt-6 flex items-center gap-3">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Search by title or student"
              placeholder="Search by title or student…"
              className="pl-9"
            />
          </div>
        </div>

        <div className="mt-5 rounded-2xl border bg-card shadow-soft">
          {rows === null ? (
            <p className="p-8 text-center text-sm text-muted-foreground">Loading documents…</p>
          ) : rows.length > 0 && filtered.length === 0 ? (
            <div className="p-6 text-center">
              <p role="status">No documents match your filters.</p>
              <Button variant="outline" className="mt-3" onClick={() => { setQ(""); setFilter("all"); }}>
                Show all documents
              </Button>
            </div>
          ) : filtered.length === 0 ? (
            <EmptyState intakeOpen={intakeOpen} />
          ) : (
            <ul className="divide-y">
              {filtered.map((d) => (
                <li
                  key={d.id}
                  className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <FileText className="h-5 w-5 shrink-0 text-muted-foreground" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{d.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {d.student_first_name} ·{" "}
                        <span className="capitalize">{d.doc_type}</span> ·{" "}
                        {new Date(d.created_at).toLocaleDateString()}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="rounded-full border px-2 py-0.5 text-[11px] text-muted-foreground"
                      title="Document access follows your current student access and explicit document sharing."
                    >
                      Access Controlled
                    </span>
                    <StatusBadge status={d.review_status} />
                    <ScanStatusBadge scan={d.scan_status} />
                    {PROTECTED_FILE_UPLOADS_ENABLED && intakeOpen && d.scan_status === "failed" && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!!rescanning[d.id]}
                        onClick={() => handleRescan(d.id)}
                      >
                        <RefreshCw
                          className={`mr-1.5 h-3.5 w-3.5 ${rescanning[d.id] ? "animate-spin" : ""}`}
                        />
                        {rescanning[d.id] ? "Rescanning…" : "Retry scan"}
                      </Button>
                    )}
                    {d.scan_status === "deleted" || d.scan_status === "infected" ? (
                      <span className="text-xs text-muted-foreground">
                        This file is blocked for your safety.
                      </span>
                    ) : d.review_status === "uploaded" || d.review_status === "linked" ? (
                      <Button asChild size="sm" variant="outline">
                        <Link
                          to="/students/$studentId"
                          params={{ studentId: d.student_id }}
                        >
                          Open student
                        </Link>
                      </Button>
                    ) : (
                      <Button asChild size="sm">
                        <Link
                          to="/documents/$documentId/review"
                          params={{ documentId: d.id }}
                        >
                          Continue review
                        </Link>
                      </Button>
                    )}
                  </div>

                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
      </div>
    </SiteShell>
  );
}


function StatChip({
  label,
  value,
  active,
  onClick,
  icon,
}: {
  label: string;
  value: number;
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`flex items-center justify-between rounded-2xl border p-4 text-left shadow-soft transition-colors ${
        active ? "border-primary bg-primary/5" : "border-border bg-card hover:bg-muted/40"
      }`}
    >
      <div>
        <p className="text-xs uppercase tracking-wider text-muted-foreground">{label}</p>
        <p className="mt-1 font-display text-2xl">{value}</p>
      </div>
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-muted text-muted-foreground">
        {icon}
      </span>
    </button>
  );
}

function StatusBadge({ status }: { status: DocumentReviewStatus }) {
  const meta = STATUS_META[status];
  const Icon = meta.icon;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider ${meta.tone}`}
    >
      <Icon className="h-3 w-3" /> {meta.label}
    </span>
  );
}

function ScanStatusBadge({ scan }: { scan: string | null }) {
  if (!scan || scan === "clean") return null;
  const meta: Record<string, { label: string; tone: string }> = {
    pending: { label: "Scanning…", tone: "bg-muted text-muted-foreground" },
    failed: {
      label: "Scan failed",
      tone: "bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-300",
    },
    infected: { label: "Threat detected", tone: "bg-destructive/10 text-destructive" },
    deleted: {
      label: "Blocked",
      tone: "bg-destructive/10 text-destructive",
    },
  };
  const m = meta[scan] ?? {
    label: "Review needed",
    tone: "bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-300",
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider ${m.tone}`}
    >
      <ShieldAlert className="h-3 w-3" /> {m.label}
    </span>
  );
}



function EmptyState({ intakeOpen }: { intakeOpen: boolean }) {
  return (
    <div className="p-6">
      <IllustratedEmptyState
        kind="documents"
        title="No Documents Yet"
        description={
          PROTECTED_FILE_UPLOADS_ENABLED && intakeOpen
            ? "Open a student’s profile to see which files you can add. Access depends on your permissions."
            : "You can continue pathway planning without attaching a document."
        }
        action={
          <Button asChild>
            <Link to="/students">Go to my students</Link>
          </Button>
        }
      />
    </div>
  );
}

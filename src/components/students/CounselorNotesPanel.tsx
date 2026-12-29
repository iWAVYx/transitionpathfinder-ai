import { useAuth } from "@/hooks/use-auth";
import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ShieldCheck, ChevronDown, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import {
  listCounselorNotes,
  createCounselorNote,
  type CounselorNoteRow,
} from "@/lib/counselor-notes.functions";

export function CounselorNotesPanel({ studentId }: { studentId: string }) {
  const { user, loading } = useAuth();
  if (loading || !user?.id) return null;
  return <NotesSession key={`${user.id}:${studentId}`} studentId={studentId} actor={user.id} />;
}
function NotesSession({ studentId, actor }: { studentId: string; actor: string }) {
  const fetchNotes = useServerFn(listCounselorNotes);
  const addNote = useServerFn(createCounselorNote);

  const alive = useRef(false),
    busy = useRef(false),
    read = useRef(0);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const storageKey = `tf:private-note-pending:${actor}:${studentId}`;
  const pending = useRef<string | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    try {
      pending.current = sessionStorage.getItem(storageKey);
      setUncertain(!!pending.current);
    } catch {
      setUncertain(true);
    }
  }, [storageKey]);
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notes, setNotes] = useState<CounselorNoteRow[]>([]);
  const [note, setNote] = useState("");
  const [focus, setFocus] = useState("");

  useEffect(() => {
    if (!open || loaded) return;
    const ticket = ++read.current;
    setLoading(true);
    setFailed(false);
    setNotes([]);
    fetchNotes({ data: { student_id: studentId, expected_viewer_id: actor } })
      .then((result) => {
        if (!alive.current || ticket !== read.current) return;
        if (result.actor_id !== actor || result.student_id !== studentId) throw Error();
        setNotes(result.notes);
        if (
          pending.current &&
          result.notes.some((row) => row.id === pending.current && row.contributor_id === actor)
        ) {
          sessionStorage.removeItem(storageKey);
          pending.current = null;
          setUncertain(false);
          setNote("");
          setFocus("");
        }
      })
      .catch(() => {
        if (alive.current && ticket === read.current) setFailed(true);
      })
      .finally(() => {
        if (alive.current && ticket === read.current) {
          setLoaded(true);
          setLoading(false);
        }
      });
    return () => {
      ++read.current;
    };
  }, [open, loaded, studentId, actor, fetchNotes, attempt, storageKey]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!note.trim() || busy.current || uncertain || !alive.current || !loaded || loading || failed)
      return;
    busy.current = true;
    setSaving(true);
    const submitted = {
      request_id: crypto.randomUUID(),
      expected_viewer_id: actor,
      student_id: studentId,
      note: note.trim(),
      focus: focus.trim() || null,
    };
    try {
      // Persist only intent identity, never private note text. Uncertain requests cannot auto-repeat.
      if (sessionStorage.getItem(storageKey)) throw Error();
      sessionStorage.setItem(storageKey, submitted.request_id);
      if (sessionStorage.getItem(storageKey) !== submitted.request_id) throw Error();
      pending.current = submitted.request_id;
      const result = await addNote({ data: submitted });
      if (!alive.current) return;
      if (
        result.actor_id !== actor ||
        result.student_id !== studentId ||
        result.request_id !== submitted.request_id ||
        result.note.id !== submitted.request_id ||
        result.note.student_id !== studentId ||
        result.note.contributor_id !== actor ||
        result.note.note !== submitted.note ||
        result.note.focus !== submitted.focus
      )
        throw Error();
      sessionStorage.removeItem(storageKey);
      pending.current = null;
      setNotes((prev) => [result.note, ...prev]);
      setNote("");
      setFocus("");
      toast.success("Private counselor note saved.");
    } catch {
      if (alive.current) {
        setUncertain(true);
        toast.error("Your note was not confirmed saved. Check saved notes before continuing.");
      }
    } finally {
      busy.current = false;
      if (alive.current) setSaving(false);
    }
  }

  return (
    <section
      data-testid="counselor-notes-panel"
      className="rounded-2xl border border-border/70 bg-card shadow-soft"
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="counselor-notes-body"
        className="flex w-full items-center justify-between gap-3 rounded-2xl px-5 py-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <span className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <ShieldCheck className="h-4 w-4" aria-hidden />
          </span>
          <span>
            <span className="block font-display text-base">Private Counselor Notes</span>
            <span className="mt-0.5 block text-xs text-muted-foreground">
              Private to the author and authorized platform administrators who have student access.
              Other team members cannot read these notes.
            </span>
          </span>
        </span>
        <ChevronDown
          aria-hidden
          className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <div id="counselor-notes-body" className="border-t px-5 py-5">
          {uncertain && (
            <div role="alert" className="mb-4 text-sm">
              <p>
                A previous save needs confirmation. Check saved notes; if it remains unconfirmed,
                contact support before creating another copy.
              </p>
              <Button
                type="button"
                variant="outline"
                disabled={loading || saving}
                onClick={() => {
                  setLoaded(false);
                  setAttempt((n) => n + 1);
                }}
              >
                Check Saved Notes
              </Button>
            </div>
          )}
          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label
                htmlFor="counselor-note-focus"
                className="text-xs font-medium uppercase tracking-wider text-muted-foreground"
              >
                Focus (optional)
              </label>
              <Input
                id="counselor-note-focus"
                disabled={saving || uncertain}
                value={focus}
                onChange={(e) => setFocus(e.target.value)}
                placeholder="e.g. Post-secondary planning, mental-health check-in"
                maxLength={120}
                className="mt-1"
              />
            </div>
            <div>
              <label
                htmlFor="counselor-note-body"
                className="text-xs font-medium uppercase tracking-wider text-muted-foreground"
              >
                Note
              </label>
              <Textarea
                id="counselor-note-body"
                disabled={saving || uncertain}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Write a private note for your authorized record."
                rows={4}
                maxLength={4000}
                className="mt-1"
                required
              />
            </div>
            <div className="flex items-center justify-end">
              <Button
                type="submit"
                size="sm"
                disabled={saving || uncertain || loading || failed || !loaded || !note.trim()}
                data-testid="counselor-note-submit"
              >
                {saving ? "Saving…" : "Save private note"}
              </Button>
            </div>
          </form>

          <div className="mt-6">
            <h4 className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              Your notes for this student
            </h4>
            {loading ? (
              <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                Loading…
              </p>
            ) : failed ? (
              <div role="alert">
                <p>Private notes could not be loaded. Please try again.</p>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setLoaded(false);
                    setAttempt((n) => n + 1);
                  }}
                >
                  Try Again
                </Button>
              </div>
            ) : notes.length === 0 ? (
              <p data-testid="counselor-notes-empty" className="mt-3 text-sm text-muted-foreground">
                No private notes visible to you yet. Notes you write here appear for you and
                authorized platform administrators with student access.
              </p>
            ) : (
              <ul data-testid="counselor-notes-list" className="mt-3 space-y-3">
                {notes.map((n) => (
                  <li
                    key={n.id}
                    data-testid="counselor-note-item"
                    className="rounded-xl border bg-background p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium uppercase tracking-wider text-primary">
                        {n.focus ?? "Counselor note"}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {new Date(n.created_at).toLocaleString()}
                      </span>
                    </div>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-foreground/90">
                      {n.note}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

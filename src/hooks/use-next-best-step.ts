import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import { useServerFn } from "@tanstack/react-start";

import {
  listStudentWorkflowDrafts,
  type StudentWorkflowDraft,
} from "@/lib/student-workflow/drafts.functions";
import { labelForStudentTask, safeStudentDraftReturnTo } from "@/lib/student-workflow/task-keys";

/**
 * Workstream 5 — Student navigation contract.
 *
 * Resolves the single "Next Best Step" for a signed-in student:
 *
 *   1. The most recently saved workflow draft (Resume where you left off).
 *   2. A safe fallback pointing at Student Voice, so the loop
 *      "Dashboard → Next Best Step → Task → Dashboard" never dead-ends.
 *
 * The hook is intentionally read-only and never mutates route history.
 * Callers render whatever CTA fits their surface (card, row, button).
 */

export type NextBestStep = {
  /** Short, plain-language label. */
  label: string;
  /** Where the CTA sends the student. */
  to: string;
  /** True when the step comes from a saved draft (Resume). */
  isResume: boolean;
  /** Underlying draft, when the step comes from `student_workflow_drafts`. */
  draft: StudentWorkflowDraft | null;
};

const FALLBACK: NextBestStep = {
  label: "Open Student Voice",
  to: "/student-voice",
  isResume: false,
  draft: null,
};

export function useNextBestStep(): {
  step: NextBestStep;
  loading: boolean;
  refresh: () => void;
  error: string | null;
} {
  const { user, loading: authLoading } = useAuth();
  const actor = user?.id;
  const [resolvedActor, setResolvedActor] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const loadDrafts = useServerFn(listStudentWorkflowDrafts);
  const [step, setStep] = useState<NextBestStep>(FALLBACK);
  const [loading, setLoading] = useState<boolean>(true);
  const [tick, setTick] = useState(0);

  const refresh = useCallback(() => setTick((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setStep(FALLBACK);
    setResolvedActor(undefined);
    if (!actor || authLoading) {
      setLoading(false);
      return;
    }
    loadDrafts({ data: { limit: 1, expectedActorId: actor } })
      .then((result) => {
        if (cancelled) return;
        if (result.actorId !== actor) throw new Error("Account changed");
        setResolvedActor(actor);
        const drafts = result.drafts;
        const draft = drafts[0] ?? null;
        if (!draft) {
          setStep(FALLBACK);
          return;
        }
        setStep({
          label: `Resume ${labelForStudentTask(draft.task_key)}`,
          to: safeStudentDraftReturnTo(draft.task_key, draft.return_to),
          isResume: true,
          draft,
        });
      })
      .catch(() => {
        if (!cancelled) {
          setStep(FALLBACK);
          setResolvedActor(actor);
          setError("Your saved work could not be loaded. Please try again.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loadDrafts, tick, actor, authLoading]);

  return {
    step: !authLoading && actor && resolvedActor === actor ? step : FALLBACK,
    loading: authLoading || loading,
    refresh,
    error: !authLoading && actor && resolvedActor === actor ? error : null,
  };
}

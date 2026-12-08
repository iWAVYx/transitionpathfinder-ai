import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useAuth } from "@/hooks/use-auth";
import { getProgramEligibility } from "@/lib/bridgeforward.functions";
export function useProgramEligibility() {
  const { user } = useAuth(),
    actor = user?.id;
  const fetchEligibility = useServerFn(getProgramEligibility);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{
    actor: string;
    attempt: number;
    data?: { hasMiddleSchoolStudent: boolean; isPartner: boolean };
    error?: boolean;
  }>();
  useEffect(() => {
    if (!actor) return;
    let active = true;
    fetchEligibility({ data: { expected_viewer_id: actor } })
      .then((data) => {
        if (active) setState({ actor, attempt, data });
      })
      .catch(() => {
        if (active) setState({ actor, attempt, error: true });
      });
    return () => {
      active = false;
    };
  }, [actor, attempt, fetchEligibility]);
  const current = state?.actor === actor && state?.attempt === attempt ? state : undefined;
  return {
    eligibility: current?.data ?? null,
    error: current?.error ?? false,
    retry: () => setAttempt((n) => n + 1),
  };
}

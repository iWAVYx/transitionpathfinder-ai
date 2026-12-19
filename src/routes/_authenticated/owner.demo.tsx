import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { OwnerShell } from "@/components/owner/OwnerShell";
import { Button } from "@/components/ui/button";
import { listDemoAccounts, type DemoAccount } from "@/lib/owner/demo-seed.functions";
export const Route = createFileRoute("/_authenticated/owner/demo")({
  head: () => ({ meta: [{ title: "Demo Mode — Owner Hub" }] }),
  component: OwnerDemoPage,
});
function OwnerDemoPage() {
  const list = useServerFn(listDemoAccounts),
    [attempt, setAttempt] = useState(0);
  const [accounts, setAccounts] = useState<DemoAccount[] | null>(null),
    [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    setAccounts(null);
    setError(false);
    list()
      .then((r) => {
        if (active) setAccounts(r.accounts);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [list, attempt]);
  return (
    <OwnerShell
      title="Demo Mode"
      description="Explore sample dashboards and review existing demo accounts."
      actions={
        <Button asChild>
          <Link to="/demo">Open Demo Mode</Link>
        </Button>
      }
    >
      <section className="rounded-lg border p-4 space-y-3">
        <h2 className="text-base font-semibold">Demo Account Management</h2>
        <p className="text-sm text-muted-foreground">
          Creating and resetting demo accounts is paused while saved-record retention is reviewed.
          Existing accounts are unchanged. The public demo remains available.
        </p>
        {error ? (
          <div role="status">
            We couldn't load the demo account list.{" "}
            <Button variant="outline" onClick={() => setAttempt((n) => n + 1)}>
              Try Again
            </Button>
          </div>
        ) : accounts ? (
          <ul className="space-y-2">
            {accounts.map((account) => (
              <li key={account.role} className="flex justify-between gap-4 border-b py-2 text-sm">
                <span>{account.label}</span>
                <span>{account.user_id ? "Existing Account" : "Not Set Up"}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p role="status">Loading demo accounts…</p>
        )}
      </section>
    </OwnerShell>
  );
}

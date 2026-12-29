import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Phase 1 — Demo Readiness System
 *
 * Read-only inventory of previously provisioned demo accounts.
 * Legacy creation and reset endpoints are restricted during release preparation.
 *
 * Platform-admin inventory uses the privileged client only to list existing
 * accounts. Creation and reset stop before any privileged client is loaded.
 */

export type DemoAccountRole =
  | "parent"
  | "educator"
  | "school_admin"
  | "district_admin"
  | "partner"
  | "platform_admin";

export type DemoAccount = {
  role: DemoAccountRole;
  label: string;
  email: string;
  password: string;
  first_name: string;
  last_name: string;
  user_id?: string | null;
};

export const DEMO_ACCOUNTS: DemoAccount[] = [
  { role: "parent",         label: "Demo Parent / Guardian",  email: "demo.parent@transitionforward.demo",   password: "DemoParent2026!",   first_name: "Maya",   last_name: "Rivera (Demo)" },
  { role: "educator",       label: "Demo Educator / CM",      email: "demo.educator@transitionforward.demo", password: "DemoEducator2026!", first_name: "Sam",    last_name: "Patel (Demo)" },
  { role: "school_admin",   label: "Demo School Admin",       email: "demo.school@transitionforward.demo",   password: "DemoSchool2026!",   first_name: "Lena",   last_name: "Brooks (Demo)" },
  { role: "district_admin", label: "Demo District Admin",     email: "demo.district@transitionforward.demo", password: "DemoDistrict2026!", first_name: "Marcus", last_name: "Holt (Demo)" },
  { role: "partner",        label: "Demo Partner Org",        email: "demo.partner@transitionforward.demo",  password: "DemoPartner2026!",  first_name: "Dana",   last_name: "Kim (Demo)" },
  // NOTE: A demo "platform_admin" account is intentionally NOT seeded.
  // Demo credentials must never grant platform management access.
  // Real platform-admin access is provisioned outside
  // of demo seeding via `admin_roles` / `user_roles`.
];

const PRIMARY_ROLE: Record<DemoAccountRole, string> = {
  parent: "parent",
  educator: "case_manager",
  school_admin: "school_admin",
  district_admin: "district_admin",
  partner: "partner",
  platform_admin: "admin",
};

const APP_ROLE: Record<DemoAccountRole, string> = {
  parent: "parent",
  educator: "case_manager",
  school_admin: "school_admin",
  district_admin: "district_admin",
  partner: "partner",
  platform_admin: "admin",
};

type AdminClient = {
  auth: {
    admin: {
      listUsers: (opts: { page?: number; perPage?: number }) => Promise<{ data: { users: Array<{ id: string; email?: string | null }> }; error: { message: string } | null }>;
      createUser: (attrs: { email: string; password: string; email_confirm: boolean; user_metadata?: Record<string, unknown> }) => Promise<{ data: { user: { id: string } | null }; error: { message: string } | null }>;
      updateUserById: (id: string, attrs: { password?: string }) => Promise<{ data: unknown; error: { message: string } | null }>;
      deleteUser: (id: string) => Promise<{ data: unknown; error: { message: string } | null }>;
    };
  };
  from: (table: string) => {
    upsert: (rows: unknown, opts?: { onConflict?: string }) => {
      select?: () => Promise<{ data: unknown[] | null; error: { message: string } | null }>;
    } & Promise<{ data: unknown; error: { message: string } | null }>;
    insert: (rows: unknown) => {
      select: () => { single: () => Promise<{ data: unknown; error: { message: string } | null }> };
    } & Promise<{ data: unknown; error: { message: string } | null }>;
    update: (patch: unknown) => {
      eq: (col: string, val: unknown) => Promise<{ data: unknown; error: { message: string } | null }>;
    };
    delete: () => {
      eq: (col: string, val: unknown) => Promise<{ data: unknown; error: { message: string } | null }>;
    };
    select: (cols: string) => {
      eq: (col: string, val: unknown) => {
        maybeSingle: () => Promise<{ data: { id?: string; user_id?: string } | null; error: { message: string } | null }>;
        limit?: (n: number) => Promise<{ data: unknown[] | null; error: { message: string } | null }>;
      };
    };
  };
};

async function assertPlatformAdmin(supabase: unknown, userId: string) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sb = supabase as any;
  const { data: adminRow } = await sb.from("admin_roles").select("role").eq("user_id", userId).maybeSingle();
  if (adminRow) return;
  const { data: legacy } = await sb.from("user_roles").select("role").eq("user_id", userId).eq("role", "admin").maybeSingle();
  if (!legacy) throw new Error("Forbidden — platform admin only");
}

export const listDemoAccounts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    await assertPlatformAdmin(supabase, userId);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as unknown as AdminClient;

    const { data: list, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    if (error) throw new Error(error.message);
    const byEmail = new Map<string, string>(list.users.map((u) => [(u.email ?? "").toLowerCase(), u.id]));
    return {
      accounts: DEMO_ACCOUNTS.map((a) => ({
        ...a,
        password: "",
        user_id: byEmail.get(a.email.toLowerCase()) ?? null,
      })) as DemoAccount[],
    };
  });

/** These legacy mutations bypass reviewed student/relationship/retention flows.
 * Keep old clients fail-closed before loading any privileged client or changing accounts. */
export const seedDemoData = createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .handler(async()=>{throw new Error("Demo account creation is paused. Use Demo Mode to explore the sample dashboards.");});
export const resetDemoData = createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .handler(async()=>{throw new Error("Demo account reset is paused while retained records are reviewed. Existing accounts have not changed.");});

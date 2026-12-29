import { z } from "zod";

const control = z.object({
  schema: z.literal("document-operation-drain-v1"),
  revision: z.number().int().positive().safe(),
  paused: z.boolean(),
});

// Advisory only. Reservation and rescan still take the database admission lock.
// Never return operator information or lease counts to a browser.
export async function documentIntakeOpen(): Promise<boolean> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const client = supabaseAdmin as unknown as {
      rpc(name: "inspect_document_operation_drain"): PromiseLike<{ data: unknown; error: unknown }>;
    };
    const result = await client.rpc("inspect_document_operation_drain");
    const parsed = control.safeParse(result.data);
    return result.error === null && parsed.success && !parsed.data.paused;
  } catch {
    return false;
  }
}

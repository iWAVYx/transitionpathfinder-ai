import { z } from "zod";
export const privateViewerIntent = z.object({ expected_viewer_id: z.string().min(1) });
export function assertPrivateViewer(data: { expected_viewer_id: string }, actor: string) {
  if (!actor || data.expected_viewer_id !== actor)
    throw new Error("Your account changed. Please reload before continuing.");
}
export async function assertPrivateStudent(
  context: { supabase: any; userId: string },
  student: string,
  write = false,
) {
  try {
    const read = await context.supabase.rpc("can_access_student", {
      _user_id: context.userId,
      _student_id: student,
    });
    if (read.error !== null || read.data !== true)
      throw new Error(
        "This student's records are not available to you. Please refresh to check your access.",
      );
    if (write) {
      const edit = await context.supabase.rpc("can_edit_student", {
        _user_id: context.userId,
        _student_id: student,
      });
      const partner = await context.supabase.rpc("is_partner_only", { _user_id: context.userId });
      if (
        edit.error !== null ||
        edit.data !== true ||
        partner.error !== null ||
        partner.data !== false
      )
        throw new Error("You do not have permission to save notes for this student.");
    }
  } catch {
    throw new Error(
      "This student's records are not available to you. Please refresh to check your access.",
    );
  }
}

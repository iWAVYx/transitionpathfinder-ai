export async function applyMembershipSharingChange(
  context: { supabase: any; userId: string },
  data: {
    request_id: string;
    expected_viewer_id: string;
    student_id: string | null;
    expected: Record<string, unknown>;
  },
  operation: string,
  target: string,
  patch: Record<string, unknown>,
  history?: string,
) {
  const failure = "This change was not confirmed. Check the current records before trying again.";
  if (data.expected_viewer_id !== context.userId)
    throw new Error("Your account changed. Reload before continuing.");
  try {
    const { data: receipt, error } = await context.supabase.rpc("apply_membership_sharing_change", {
      _request: data.request_id,
      _actor: context.userId,
      _operation: operation,
      _student: data.student_id,
      _target: target,
      _expected: data.expected,
      _patch: patch,
      _history: history ?? null,
    });
    if (
      error ||
      !receipt ||
      receipt.confirmed !== true ||
      receipt.request_id !== data.request_id ||
      receipt.actor_id !== context.userId ||
      receipt.student_id !== data.student_id ||
      receipt.target_id !== target ||
      receipt.operation !== operation
    )
      throw Error();
    return { ok: true as const, receipt };
  } catch {
    throw new Error(failure);
  }
}
export async function readMembershipSharingReceipt(
  context: { supabase: any; userId: string },
  request: string | undefined,
  scope: { student?: string; report?: string },
) {
  if (!request) return null;
  try {
  const { data, error } = await context.supabase.rpc("read_membership_sharing_receipt", {
    _request: request,
    _actor: context.userId,
  });
  if (error) throw new Error("The previous change could not be checked. Please try again.");
  if (!data) return null;
  if (data.request_id === request && data.actor_id === context.userId && data.cancelled === true)
    return request;
  if (
    data.request_id !== request ||
    data.actor_id !== context.userId ||
    data.confirmed !== true ||
    (scope.student !== undefined && data.student_id !== scope.student) ||
    (scope.report !== undefined && data.target_id !== scope.report)
  )
    throw new Error("The previous change could not be checked.");
  return request;
  } catch { throw new Error("The previous change could not be checked. Please try again."); }
}

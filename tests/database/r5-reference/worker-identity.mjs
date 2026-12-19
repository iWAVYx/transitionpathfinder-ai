// Local eligibility only. Only the deployed worker can authenticate a credential.
export function eligibility(token, now = Date.now()) {
  if (typeof token !== "string" || !token) return "missing";
  if (token.trim() !== token) return "unexpected whitespace";
  if (token.startsWith("sb_secret_")) return "opaque key incompatible with JWT worker";
  if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) return "unsupported format";
  let claims;
  try {
    claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
  } catch {
    return "invalid claims";
  }
  if (claims?.ref !== "qgrertkqbwanerqqemph") return "staging project mismatch";
  if (claims.role !== "service_role") return "role mismatch";
  if (!Number.isSafeInteger(claims.exp) || claims.exp * 1000 <= now + 1800000)
    return "expiry missing or insufficient";
  return "eligible";
}

export async function confirmWorker(token, send = fetch) {
  const status = eligibility(token);
  if (status !== "eligible") return status;
  // The frozen worker checks credentials, then refuses GET before reading its queue.
  try {
    const response = await send("https://qgrertkqbwanerqqemph.supabase.co/functions/v1/ai-job-processor", {
      method: "GET",
      headers: { Authorization: "Bearer " + token },
      redirect: "error",
      signal: AbortSignal.timeout(12000),
    });
    if (response.status === 401 || response.status === 403) return "worker refused credentials";
    if (response.status === 503) return "worker unavailable";
    if (response.status !== 405) return "unexpected worker response";
    const body = await response.json();
    if (body?.error !== "The requested job could not be confirmed.") return "unexpected worker reply";
    return "confirmed";
  } catch {
    return "worker check inconclusive";
  }
}

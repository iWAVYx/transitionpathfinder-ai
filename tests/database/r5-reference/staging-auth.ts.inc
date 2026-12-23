  // Isolated acceptance only. Keep the gateway JWT check and require a
  // separate named server key plus a verified session belonging to the job actor.
  if (SUPABASE_URL !== "https://qgrertkqbwanerqqemph.supabase.co") {
    return new Response(null, { status: 403 });
  }
  let selectedActor: string | undefined;
  if (req.headers.get("Authorization") !== "Bearer " + SERVICE_ROLE) {
    const denied = () => new Response(null, { status: 401 });
    try {
      const configured = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}")?.supabase;
      const supplied = req.headers.get("apikey");
      const bearer = req.headers.get("Authorization");
      if (typeof configured !== "string" || !/^sb_secret_[A-Za-z0-9_-]{20,}$/.test(configured) ||
          !supplied || !timingSafeEqual(new TextEncoder().encode(configured), new TextEncoder().encode(supplied)) ||
          !bearer?.startsWith("Bearer ")) return denied();
      const identity = await fetch(SUPABASE_URL + "/auth/v1/user", {
        headers: { apikey: SERVICE_ROLE, Authorization: bearer },
        redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10000),
      });
      if (!identity.ok) return denied();
      const account = await identity.json();
      if (account.email !== "e2e.parent@staging.transitionforwardct.test" ||
          account.role !== "authenticated" || typeof account.id !== "string" ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(account.id))
        return denied();
      selectedActor = account.id;
    } catch { return denied(); }
  }

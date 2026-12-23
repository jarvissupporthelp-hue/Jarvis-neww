type Role = "student" | "lecturer" | "admin";

type Authorization =
  | { ok: true; userId: string; email?: string; role: Role; displayName?: string }
  | { ok: false; status: 401 | 403 | 503; mfaRequired?: true };

export async function authorize(
  request: Request,
  allowedRoles: readonly Role[],
  { includeDisplayName = false }: { includeDisplayName?: boolean } = {},
): Promise<Authorization> {
  const token = request.headers.get("authorization");
  if (!token || !/^Bearer [^\s]+$/i.test(token)) {
    return { ok: false, status: 401 };
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return { ok: false, status: 503 };

  const options = {
    headers: { apikey: key, authorization: token },
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
  } as const;

  try {
    const identity = await fetch(new URL("/auth/v1/user", url), options);
    if (identity.status === 401 || identity.status === 403) {
      return { ok: false, status: 401 };
    }
    if (!identity.ok) return { ok: false, status: 503 };

    const user = await identity.json();
    if (typeof user?.id !== "string" || !user.id) return { ok: false, status: 503 };

    const membershipUrl = new URL("/rest/v1/memberships", url);
    membershipUrl.search = new URLSearchParams({
      // /api/me needs the caller’s own display name. Embed the existing
      // profile FK so it does not require a third sequential request.
      select: includeDisplayName ? "role,profile:profiles!memberships_user_id_fkey(display_name)" : "role",
      user_id: `eq.${user.id}`,
      status: "eq.active",
    }).toString();

    const membership = await fetch(membershipUrl, options);
    if (membership.status === 401) return { ok: false, status: 401 };
    if (membership.status === 403) {
      const denial = await membership.json();
      if (denial.code === "PT403" && denial.message === "JARVIS_ADMIN_MFA_REQUIRED") {
        return { ok: false, status: 403, mfaRequired: true };
      }
      return { ok: false, status: 403 };
    }
    if (!membership.ok) return { ok: false, status: 503 };

    const rows = await membership.json();
    if (!Array.isArray(rows)) return { ok: false, status: 503 };
    const role = allowedRoles.find((candidate) => candidate === rows[0]?.role);
    if (!role) return { ok: false, status: 403 };

    if (role === "admin") {
      // Supabase Auth already validated this exact bearer token above.
      let assurance: unknown;
      try { assurance = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()).aal; }
      catch { /* Missing or malformed assurance fails closed. */ }
      if (assurance !== "aal2") return { ok: false, status: 403, mfaRequired: true };
    }
    const displayName = rows[0]?.profile?.display_name;
    return { ok: true, userId: user.id, ...(typeof user.email === "string" && user.email_confirmed_at ? { email: user.email } : {}), role,
      ...(includeDisplayName && typeof displayName === "string" ? { displayName } : {}) };
  } catch {
    return { ok: false, status: 503 };
  }
}

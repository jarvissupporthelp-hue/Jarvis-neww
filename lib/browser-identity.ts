// Share overlapping browser identity lookups for the same access token.
// Authorization remains server-side; a completed lookup is never cached.
export type IdentityRole = "student" | "lecturer" | "admin";
export type IdentityBody = { role?: unknown; displayName?: unknown; code?: unknown; userId?: unknown };
export type IdentityResponse = { ok: boolean; status: number; body: IdentityBody | null };

const inFlight = new Map<string, Promise<IdentityResponse>>();

export function isIdentityRole(value: unknown): value is IdentityRole {
  return value === "student" || value === "lecturer" || value === "admin";
}

export function requestIdentity(token: string): Promise<IdentityResponse> {
  const existing = inFlight.get(token);
  if (existing) return existing;

  const request = fetch("/api/me", {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  }).then(async (response) => {
    const body: unknown = response.ok || response.status === 403
      ? await response.json().catch(() => null) : null;
    return {
      ok: response.ok,
      status: response.status,
      body: body !== null && typeof body === "object" ? body as IdentityBody : null,
    };
  }).finally(() => {
    // Never retain a token, result, denial or error once the request settles.
    inFlight.delete(token);
  });

  inFlight.set(token, request);
  return request;
}

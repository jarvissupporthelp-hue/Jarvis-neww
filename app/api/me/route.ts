import { authorize } from "@/lib/authorization";

export async function GET(request: Request) {
  const result = await authorize(request, ["student", "lecturer", "admin"], { includeDisplayName: true });
  const headers = { "Cache-Control": "private, no-store" };

  if (result.ok) {
    if (typeof result.displayName !== "string") return Response.json({ error: "Identity unavailable" }, { status: 503, headers });
    return Response.json({ userId: result.userId, role: result.role, displayName: result.displayName }, { headers });
  }

  if (result.mfaRequired) return Response.json({ code: "MFA_REQUIRED" }, { status: 403, headers });
  const message = {
    401: "Sign in required",
    403: "Active membership required",
    503: "Authorization service unavailable",
  }[result.status];

  return Response.json({ error: message }, { status: result.status, headers });
}

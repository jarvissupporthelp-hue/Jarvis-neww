import { parseJsonRequest } from "@/lib/api-json";
import { listNotifications, markNotificationRead } from "@/lib/foundation/notifications";
import { isNoticeId, readNotificationConfirmation } from "@/lib/foundation/notification-payloads";
import { requireRole } from "@/lib/foundation/roles";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  const identity = await requireRole(request);
  if (!identity.ok) return Response.json(null, { status: identity.status, headers });
  try {
    return Response.json(await listNotifications(identity.userId), { headers });
  } catch {
    return Response.json(null, { status: 503, headers });
  }
}

export async function PATCH(request: Request) {
  const identity = await requireRole(request);
  if (!identity.ok) return Response.json(null, { status: identity.status, headers });
  const parsed = await parseJsonRequest(request, 8 * 1024, error => Response.json(null, { status: error.status, headers }));
  if (!parsed.ok) return parsed.response;
  const input = parsed.input;
  const id = input?.id;
  if (!isNoticeId(id)) {
    return Response.json(null, { status: 400, headers });
  }
  try {
    const saved = await markNotificationRead(identity.userId, id);
    if (!saved) return Response.json(null, { status: 404, headers });
    const confirmed = readNotificationConfirmation({ id: saved.id, readAt: saved.readAt?.toISOString() }, id);
    return confirmed ? Response.json(confirmed, { headers }) : Response.json(null, { status: 503, headers });
  } catch {
    return Response.json(null, { status: 503, headers });
  }
}

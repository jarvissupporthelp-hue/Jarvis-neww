export type Notice = { id: string; type: string; readAt: string | null };
export type ReadNotice = { id: string; readAt: string };
type Row = Record<string, unknown>;
const object = (value: unknown): value is Row => value !== null && typeof value === "object" && !Array.isArray(value);
export const isNoticeId = (value: unknown): value is string => typeof value === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
const timestamp = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) && Number.isFinite(Date.parse(value));

export function readNotificationList(value: unknown): Notice[] | null {
  if (!Array.isArray(value) || value.length > 20) return null;
  const ids = new Set<string>();
  const notices: Notice[] = [];
  for (const item of value) {
    if (!object(item) || !isNoticeId(item.id) || typeof item.type !== "string" || !item.type.trim()
      || !(item.readAt === null || timestamp(item.readAt)) || ids.has(item.id.toLowerCase())) return null;
    ids.add(item.id.toLowerCase());
    notices.push({ id: item.id, type: item.type, readAt: item.readAt });
  }
  return notices;
}

export function readNotificationConfirmation(value: unknown, expectedId: string): ReadNotice | null {
  return object(value) && isNoticeId(value.id) && value.id.toLowerCase() === expectedId.toLowerCase() && timestamp(value.readAt)
    ? { id: value.id, readAt: value.readAt } : null;
}

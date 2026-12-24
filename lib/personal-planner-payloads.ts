export type PersonalTask = { id: string; title: string; due_on: string | null; completed: boolean };
export type PersonalEvent = { id: string; title: string; event_date: string; starts_at: string; ends_at: string };
export type ConfirmedSession = { id: string; title: string; session_date: string; starts_at: string; ends_at: string; completed_at: string | null };
type Row = Record<string, unknown>;
const row = (value: unknown): value is Row => value !== null && typeof value === "object" && !Array.isArray(value);
const uuid = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const title = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;
function date(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
function time(value: unknown): value is string {
  return typeof value === "string" && /^(?:(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d|24:00:00)$/.test(value);
}
function timeRange(value: Row) {
  return time(value.starts_at) && time(value.ends_at) && value.starts_at < value.ends_at;
}
export function confirmsPlannerWrite(value: unknown, expectedId?: string): value is { id: string } {
  return row(value) && uuid(value.id) && (expectedId === undefined || value.id === expectedId);
}
export function isTaskList(value: unknown): value is PersonalTask[] {
  return Array.isArray(value) && value.every(item => row(item) && uuid(item.id) && title(item.title)
    && (item.due_on === null || date(item.due_on)) && typeof item.completed === "boolean");
}
export function isPersonalEventList(value: unknown): value is PersonalEvent[] {
  return Array.isArray(value) && value.every(item => row(item) && uuid(item.id) && title(item.title)
    && date(item.event_date) && timeRange(item));
}
export function isStudySessionList(value: unknown): value is ConfirmedSession[] {
  return Array.isArray(value) && value.every(item => row(item) && uuid(item.id) && typeof item.title === "string"
    && date(item.session_date) && timeRange(item) && (item.completed_at === null || typeof item.completed_at === "string"));
}

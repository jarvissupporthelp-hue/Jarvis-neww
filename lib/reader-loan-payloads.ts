export type ReaderLoan = {
  id: string; title: string; borrowed_at: string | null;
  due_on: string; returned_at: string | null; renewable: boolean;
};

type Row = Record<string, unknown>;
const row = (value: unknown): value is Row => !!value && typeof value === "object" && !Array.isArray(value);
const uuid = (value: unknown): value is string => typeof value === "string" && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value);
function calendarDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
function nullableTimestamp(value: unknown) {
  return value === null || (typeof value === "string" && calendarDate(value.slice(0, 10))
    && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/i.test(value)
    && Number.isFinite(Date.parse(value)));
}
export function isReaderLoanList(value: unknown): value is ReaderLoan[] {
  if (!Array.isArray(value)) return false;
  const ids = new Set<string>();
  for (const item of value) {
    if (!row(item) || !uuid(item.id) || ids.has(item.id) || typeof item.title !== "string" || !item.title.trim()
      || !calendarDate(item.due_on) || !nullableTimestamp(item.borrowed_at) || !nullableTimestamp(item.returned_at)
      || typeof item.renewable !== "boolean" || (item.returned_at !== null && item.renewable)) return false;
    ids.add(item.id);
  }
  return true;
}
export function confirmsRenewalAck(value: unknown): value is { ok: true } {
  return row(value) && value.ok === true;
}
export function confirmsRefreshedLoan(before: ReaderLoan, rows: ReaderLoan[]) {
  const after = rows.find(item => item.id === before.id);
  return !!after && (after.returned_at !== null || after.due_on > before.due_on);
}

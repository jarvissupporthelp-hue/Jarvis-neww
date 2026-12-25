type Row = Record<string, unknown>;
const record = (value: unknown): value is Row => value !== null && typeof value === "object" && !Array.isArray(value);
const integer = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max;
const id = (value: unknown): value is string => typeof value === "string" && /^[a-z0-9-]{1,48}$/i.test(value);
const uuid = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
const sameUuid = (value: unknown, expected: unknown) => uuid(value) && uuid(expected) && value.toLowerCase() === expected.toLowerCase();
const date = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value));

export type CampusResource = { id: string; title: string; kind: string; capacity: number; building: string; floor: number; position: number; accessible: boolean; features: string[]; opens: number; closes: number };
type CampusLoan = { id: string; resourceId: string; dueAt: string; renewals: number; returnedAt: string | null };
export type StaffSnapshot = { resources: CampusResource[]; loans: CampusLoan[]; staff: boolean };

function resource(value: unknown): value is CampusResource {
  return record(value) && id(value.id) && typeof value.title === "string" && !!value.title.trim()
    && ["room","book","equipment"].some(kind => kind === value.kind) && typeof value.building === "string"
    && integer(value.capacity, 1, 500) && integer(value.floor, 1, 20) && integer(value.position, 0, 30)
    && typeof value.accessible === "boolean" && Array.isArray(value.features) && value.features.every(feature => typeof feature === "string")
    && integer(value.opens, 0, 1439) && integer(value.closes, value.opens + 1, 1440);
}
function loan(value: unknown): value is CampusLoan {
  return record(value) && uuid(value.id) && id(value.resourceId) && date(value.dueAt)
    && integer(value.renewals, 0, 2) && (value.returnedAt === null || date(value.returnedAt));
}
export function readStaffSnapshot(value: unknown): StaffSnapshot | null {
  if (!record(value) || typeof value.staff !== "boolean" || !Array.isArray(value.resources) || !value.resources.every(resource)
    || !Array.isArray(value.loans) || !value.loans.every(loan)
    || new Set(value.resources.map(item => item.id)).size !== value.resources.length
    || new Set(value.loans.map(item => item.id.toLowerCase())).size !== value.loans.length) return null;
  return { staff: value.staff, resources: value.resources, loans: value.loans };
}

export function confirmsStaffUpdate(value: unknown, submitted: Record<string, unknown>) {
  if (!record(value) || value.ok !== true || value.action !== submitted.action) return false;
  if (submitted.action === "return") return sameUuid(value.id, submitted.id) && date(value.returnedAt);
  if (submitted.action === "staff-borrow") return uuid(value.id) && value.resourceId === submitted.id && sameUuid(value.ownerId, submitted.borrower) && date(value.dueAt);
  if (submitted.action === "resource") return id(value.id) && value.id === submitted.id && value.kind === submitted.kind
    && typeof submitted.title === "string" && value.title === submitted.title.trim();
  return false;
}

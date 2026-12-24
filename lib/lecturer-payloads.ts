import { hasPdfMarkers, maxPdfBytes } from "./course-resources.ts";

type Row = Record<string, unknown>;
const row = (value: unknown): value is Row => value !== null && typeof value === "object" && !Array.isArray(value);
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const id = (value: unknown): value is string => typeof value === "string" && uuid.test(value);
export const sameId = (value: unknown, expected: string) => id(value) && value.toLowerCase() === expected.toLowerCase();
const strings = (value: unknown, ...keys: string[]) => row(value) && keys.every(key => typeof value[key] === "string");
export const validRows = (value: unknown, valid: (item: unknown) => boolean) => Array.isArray(value) && value.every(valid);

export const profileFields = ["professor_name", "course_plan", "teaching_style", "explanation_preferences", "assessment_style", "course_rules"] as const;

export function isOffering(value: unknown, expected?: string) {
  return row(value) && id(value.id) && (!expected || sameId(value.id, expected))
    && strings(value.course, "name", "code") && strings(value.group, "name") && strings(value.semester, "name");
}

export function isAssignment(value: unknown, offeringId: string, assignmentId?: string) {
  return row(value) && id(value.id) && (!assignmentId || sameId(value.id, assignmentId))
    && sameId(value.offering_id, offeringId) && strings(value, "title", "brief", "due_on", "due_at")
    && /^\d{4}-\d{2}-\d{2}$/.test(value.due_on as string)
    && /^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(value.due_at as string);
}

export function isTeachingProfile(value: unknown, offeringId: string) {
  return row(value) && sameId(value.offering_id, offeringId) && strings(value, ...profileFields);
}

export function isPrivateNote(value: unknown) {
  return row(value) && id(value.id) && strings(value, "title", "content", "updated_at");
}
export function isPrivateFile(value: unknown) {
  return row(value) && id(value.id) && strings(value, "title", "filename", "created_at");
}
export function isLecturerAssignment(value: unknown, userId: string) {
  return row(value) && sameId(value.lecturer_id, userId);
}
export function isRemoval(value: unknown, expected: string) {
  return Array.isArray(value) && value.length === 1 && row(value[0]) && sameId(value[0].id, expected);
}

// PostgreSQL encode(bytea, 'base64') wraps lines. Reject malformed or oversized
// data before decoding and avoid sending a corrupt attachment as a successful PDF.
export function decodePrivatePdf(value: unknown): Uint8Array | null {
  if (typeof value !== "string" || value.length > Math.ceil(maxPdfBytes / 3) * 4 * 1.04) return null;
  const encoded = value.replace(/[\r\n]/g, "");
  if (!encoded || encoded.length > Math.ceil(maxPdfBytes / 3) * 4 || encoded.length % 4
    || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) return null;
  const bytes = Buffer.from(encoded, "base64");
  if (!bytes.length || bytes.length > maxPdfBytes || bytes.toString("base64") !== encoded || !hasPdfMarkers(bytes)) return null;
  return new Uint8Array(bytes);
}

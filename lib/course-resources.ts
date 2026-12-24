export const maxPdfBytes = 4 * 1024 * 1024;

export type CourseResource = {
  id: string;
  offering_id: string;
  title: string;
  filename: string;
  size_bytes: number;
  index_status: "pending" | "indexed" | "unsearchable";
};

export function hasPdfMarkers(bytes: Uint8Array) {
  const decoder = new TextDecoder();
  return /^%PDF-[12]\.\d[\r\n]/.test(decoder.decode(bytes.subarray(0, 16)))
    && /%%EOF[\t\r\n ]*$/.test(decoder.decode(bytes.subarray(-1024)));
}

type Row = Record<string, unknown>;
const isRow = (value: unknown): value is Row => value !== null && typeof value === "object" && !Array.isArray(value);
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const isId = (value: unknown): value is string => typeof value === "string" && uuid.test(value);
export const matchingResourceId = (value: unknown, expected: string) => isId(value) && value.toLowerCase() === expected.toLowerCase();

export type ResourceOffering = { id: string; course: { name: string }; group: { name: string }; semester: { name: string } };
function hasName(value: unknown): value is { name: string } {
  return isRow(value) && typeof value.name === "string" && !!value.name.trim();
}
function isResourceOffering(value: unknown): value is ResourceOffering {
  return isRow(value) && isId(value.id) && hasName(value.course) && hasName(value.group) && hasName(value.semester);
}
export function readResourceOfferings(value: unknown): ResourceOffering[] | null {
  if (!Array.isArray(value) || !value.every(isResourceOffering) || new Set(value.map(item => item.id.toLowerCase())).size !== value.length) return null;
  return value;
}
export function isIndexStatus(value: unknown): value is CourseResource["index_status"] {
  return value === "pending" || value === "indexed" || value === "unsearchable";
}
export function isCourseResource(value: unknown, offeringId: string): value is CourseResource {
  return isRow(value) && isId(value.id) && matchingResourceId(value.offering_id, offeringId)
    && typeof value.title === "string" && !!value.title.trim() && value.title.length <= 120
    && typeof value.filename === "string" && value.filename.length <= 180 && /\.pdf$/i.test(value.filename)
    && typeof value.size_bytes === "number" && Number.isInteger(value.size_bytes) && value.size_bytes > 0 && value.size_bytes <= maxPdfBytes
    && isIndexStatus(value.index_status);
}
export function readCourseResources(value: unknown, offeringId: string): CourseResource[] | null {
  if (!Array.isArray(value) || !value.every(item => isCourseResource(item, offeringId))
    || new Set(value.map(item => item.id.toLowerCase())).size !== value.length) return null;
  return value;
}
export function confirmsCoursePublication(value: unknown, expected: { id: string; offeringId: string; title: string; filename: string; size: number }): value is CourseResource {
  return isCourseResource(value, expected.offeringId) && matchingResourceId(value.id, expected.id)
    && value.title === expected.title.trim() && value.filename === expected.filename && value.size_bytes === expected.size;
}

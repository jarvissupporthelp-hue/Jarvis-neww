// Database RPCs return untyped JSON. Validate the fields the client actually
// renders so a partial or unexpected successful response cannot crash a workspace.
type Row = Record<string, unknown>;
const row = (value: unknown): value is Row => value !== null && typeof value === "object" && !Array.isArray(value);
const strings = (value: unknown, ...keys: string[]) => row(value) && keys.every(key => typeof value[key] === "string");
const rows = (value: unknown, valid: (item: unknown) => boolean) => Array.isArray(value) && value.every(valid);

function date(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
const count = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

function lesson(value: unknown) {
  return row(value) && strings(value, "id", "course", "starts_at", "ends_at")
    && date(value.lesson_date) && (value.room === null || typeof value.room === "string");
}

export function isDashboardPayload(value: unknown): value is Row {
  return row(value) && typeof value.name === "string" && date(value.date)
    && rows(value.today, lesson) && (value.next === null || lesson(value.next))
    && rows(value.courses, item => strings(item, "id", "code", "name", "semester"))
    && (value.studyProgress == null || rows(value.studyProgress, item => row(item)
      && strings(item, "id", "course_name") && date(item.exam_date)
      && count(item.scheduled) && count(item.completed)));
}

export function isDeadlinePayload(value: unknown) {
  return rows(value, item => row(item) && strings(item, "id", "offering_id", "title", "brief", "due_at")
    && date(item.due_on) && row(item.offering) && strings(item.offering.course, "name"));
}

export function isTimetablePayload(value: unknown) {
  return rows(value, item => lesson(item) && strings(item, "offering_id", "lecturer_id", "student_group", "lecturer"));
}

export function isAdminPayload(value: unknown): value is Row {
  return row(value)
    && rows(value.users, item => row(item) && strings(item, "id", "display_name", "email", "role", "status")
      && (item.student_group_id === null || typeof item.student_group_id === "string"))
    && rows(value.groups, item => row(item) && strings(item, "id", "name", "code", "program_id") && count(item.academic_year))
    && rows(value.programs, item => strings(item, "id", "name"))
    && rows(value.semesters, item => row(item) && strings(item, "id", "name", "code") && date(item.starts_on) && date(item.ends_on))
    && rows(value.courses, item => strings(item, "id", "name", "code"))
    && rows(value.offerings, item => strings(item, "id", "label"))
    && rows(value.assignments, item => strings(item, "user_id", "offering_id"))
    && rows(value.audit, item => strings(item, "id", "actor_id", "action", "resource_id", "created_at"));
}

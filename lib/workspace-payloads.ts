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

export type AdminOption = { id: string; name: string };
type AdminCatalogItem = AdminOption & { code: string };
type AdminGroup = AdminCatalogItem & { program_id: string; academic_year: number };
type AdminSemester = AdminCatalogItem & { starts_on: string; ends_on: string };
export type AdminUser = { id: string; display_name: string; email: string; role: string; status: string; student_group_id: string | null };
export type AdminWorkspacePayload = {
  actor: string;
  users: AdminUser[];
  groups: AdminGroup[];
  programs: AdminOption[];
  semesters: AdminSemester[];
  courses: AdminCatalogItem[];
  offerings: { id: string; label: string }[];
  assignments: { user_id: string; offering_id: string }[];
  audit: { id: string; actor_id: string; action: string; resource_id: string; created_at: string }[];
};
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const isId = (value: unknown): value is string => typeof value === "string" && uuid.test(value);
const sameId = (a: unknown, b: unknown) => isId(a) && isId(b) && a.toLowerCase() === b.toLowerCase();
const uniqueIds = (items: {id: string}[]) => items.every(item => isId(item.id)) && new Set(items.map(item => item.id.toLowerCase())).size === items.length;

export function readAdminWorkspace(value: unknown, expectedActor?: string): AdminWorkspacePayload | null {
  if (!isAdminPayload(value) || !isId(value.actor) || (expectedActor && !sameId(value.actor, expectedActor))) return null;
  const snapshot = value as unknown as AdminWorkspacePayload;
  if (![snapshot.users, snapshot.groups, snapshot.programs, snapshot.semesters, snapshot.courses, snapshot.offerings, snapshot.audit].every(uniqueIds) ||
      !snapshot.users.every(u => ["admin", "student", "lecturer"].includes(u.role) && ["active", "pending", "disabled"].includes(u.status)
        && (u.student_group_id === null || isId(u.student_group_id))) ||
      !snapshot.groups.every(g => isId(g.program_id)) ||
      !snapshot.assignments.every(a => isId(a.user_id) && isId(a.offering_id)) ||
      !snapshot.audit.every(a => isId(a.actor_id) && isId(a.resource_id) && Number.isFinite(Date.parse(a.created_at)))) return null;
  return snapshot;
}

// A successful RPC must identify precisely the requested account or record.
// An insert receives its new UUID; all other actions already have a target.
export function adminChangeId(value: unknown, action: string, fields: Row, before?: AdminWorkspacePayload): string | null {
  if (!row(value) || !isId(value.id)) return null;
  const creating = action === "offering" || ((action === "group" || action === "course") && (fields.id == null || fields.id === ""));
  if (creating) {
    const existing = action === "offering" ? before?.offerings : action === "group" ? before?.groups : before?.courses;
    return existing?.some(item => sameId(item.id, value.id)) ? null : value.id;
  }
  return sameId(value.id, fields.id) ? value.id : null;
}

export function adminChangeVisible(snapshot: AdminWorkspacePayload, action: string, fields: Row, id: string): boolean {
  const user = snapshot.users.find(item => sameId(item.id, id));
  switch (action) {
    case "user_role":
      return !!user && user.role === fields.role && user.status === fields.expectedStatus &&
        (fields.role === "student" ? sameId(user.student_group_id, fields.groupId) : user.student_group_id === null);
    case "user_status": case "admin_status":
      return !!user && user.status === fields.status && (fields.expectedRole == null || user.role === fields.expectedRole);
    case "user_group":
      return !!user && sameId(user.student_group_id, fields.groupId);
    case "assign": case "unassign":
      return !!user && snapshot.offerings.some(item => sameId(item.id, fields.offeringId)) &&
        snapshot.assignments.some(item => sameId(item.user_id, id) && sameId(item.offering_id, fields.offeringId)) === (action === "assign");
    case "course": case "group": {
      const record = (action === "course" ? snapshot.courses : snapshot.groups).find(item => sameId(item.id, id));
      if (!record || typeof fields.name !== "string" || typeof fields.code !== "string" ||
          record.name !== fields.name.replace(/^ +| +$/g, "") || record.code !== fields.code.trim().toUpperCase()) return false;
      return action === "course" || ("program_id" in record && "academic_year" in record && sameId(record.program_id, fields.programId) && record.academic_year === Number(fields.year));
    }
    case "offering": {
      const course = snapshot.courses.find(item => sameId(item.id, fields.courseId));
      const group = snapshot.groups.find(item => sameId(item.id, fields.groupId));
      const semester = snapshot.semesters.find(item => sameId(item.id, fields.semesterId));
      return !!course && !!group && !!semester && snapshot.offerings.some(item => sameId(item.id, id) && item.label === course.name + " / " + group.code + " / " + semester.code);
    }
    default: return false;
  }
}

export type TimetableLesson = {
  id: string; lesson_date: string; starts_at: string; ends_at: string; room: string;
  offering_id: string; lecturer_id: string; course: string; student_group: string; lecturer: string;
};
export const validTimetableDate = (value: unknown): value is string => date(value);
function timeSeconds(value: unknown): number | null {
  if (typeof value !== "string" || !/^\d{2}:\d{2}(?::\d{2})?$/.test(value)) return null;
  const [h,m,s=0] = value.split(":").map(Number);
  return h <= 23 && m <= 59 && s <= 59 ? h*3600+m*60+s : h===24 && m===0 && s===0 ? 86400 : null;
}

export function readTimetable(value: unknown, week: string): TimetableLesson[] | null {
  if (!validTimetableDate(week) || !isTimetablePayload(value)) return null;
  const list = value as TimetableLesson[];
  const end = new Date(week+"T00:00:00Z");
  end.setUTCDate(end.getUTCDate()+7);
  const until = end.toISOString().slice(0,10);
  if (!uniqueIds(list) || !list.every(item => {
    const start = timeSeconds(item.starts_at), finish = timeSeconds(item.ends_at);
    return isId(item.offering_id) && isId(item.lecturer_id) && item.lesson_date >= week && item.lesson_date < until &&
      typeof item.room === "string" && !!item.room.trim() && start !== null && finish !== null && start < finish;
  })) return null;
  return list;
}

export function timetableChangeId(value: unknown, action: "save" | "remove", fields: Row, before?: TimetableLesson[]): string | null {
  if (!row(value) || !isId(value.id)) return null;
  if (action === "save" && (fields.id === "" || fields.id == null)) {
    return before?.some(item => sameId(item.id,value.id)) ? null : value.id;
  }
  return sameId(value.id, fields.id) ? value.id : null;
}

export function timetableChangeVisible(list: TimetableLesson[], action: "save" | "remove", fields: Row, id: string): boolean {
  const lesson = list.find(item => sameId(item.id,id));
  if (action === "remove") return !lesson;
  return !!lesson && sameId(lesson.offering_id, fields.offeringId) && sameId(lesson.lecturer_id, fields.lecturerId) &&
    lesson.lesson_date === fields.date && timeSeconds(lesson.starts_at) === timeSeconds(fields.start) &&
    timeSeconds(lesson.ends_at) === timeSeconds(fields.end) &&
    typeof fields.room === "string" && lesson.room === fields.room.replace(/^ +| +$/g,"").replace(/\s+/g," ");
}

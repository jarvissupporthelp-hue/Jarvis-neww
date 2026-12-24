import type { CourseAssignment } from "@/lib/course-assignments";

export const offeringIdPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export type PortalOffering = {
  id: string;
  course: { code: string; name: string };
  semester: { name: string };
  group: { name: string } | null;
};

export type PortalSnapshot = {
  role: "student" | "lecturer" | "admin";
  courses: PortalOffering[];
  assignments: CourseAssignment[] | null;
};

type Row = Record<string, unknown>;
const row = (v: unknown): v is Row => !!v && typeof v==="object" && !Array.isArray(v);
const id = (v: unknown): v is string => typeof v==="string" && offeringIdPattern.test(v);
const str = (v: unknown): v is string => typeof v==="string";
const named = (v: unknown): v is {name:string} => row(v)&&str(v.name)&&v.name.trim().length>0;
function calendarDate(value: unknown) {
  if (!str(value)||!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed=new Date(value+"T00:00:00Z");
  return Number.isFinite(+parsed)&&parsed.toISOString().slice(0,10)===value;
}
export function readPortalCourses(value: unknown, offeringId?: string | null): PortalOffering[] | null {
  if(!Array.isArray(value))return null;
  const seen=new Set<string>();
  for(const item of value){
    if(!row(item)||!id(item.id)||seen.has(item.id.toLowerCase())||!named(item.course)||!str((item.course as Row).code)
      ||!named(item.semester)||(item.group!==null&&!named(item.group)))return null;
    if(offeringId&&item.id.toLowerCase()!==offeringId.toLowerCase())return null;
    seen.add(item.id.toLowerCase());
  }
  return value as PortalOffering[];
}
export function readPortalAssignments(value: unknown, courses: PortalOffering[]): CourseAssignment[] | null {
  if(!Array.isArray(value))return null;
  const allowed=new Set(courses.map(c=>c.id.toLowerCase())),seen=new Set<string>();
  for(const item of value){
    if(!row(item)||!id(item.id)||seen.has(item.id.toLowerCase())||!id(item.offering_id)||!allowed.has(item.offering_id.toLowerCase())
      ||!str(item.title)||!str(item.brief)||!calendarDate(item.due_on)||!str(item.due_at)
      ||!/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,6})?)?$/.test(item.due_at))return null;
    seen.add(item.id.toLowerCase());
  }
  return value as CourseAssignment[];
}
export function readPortalSnapshot(value: unknown, offeringId?: string): PortalSnapshot | null {
  if(!row(value)||!(value.role==="student"||value.role==="lecturer"||value.role==="admin"))return null;
  const courses=readPortalCourses(value.courses,offeringId);
  if(!courses||(offeringId&&courses.length!==1))return null;
  return {role:value.role,courses,assignments:value.role==="admin"?null:readPortalAssignments(value.assignments,courses)};
}

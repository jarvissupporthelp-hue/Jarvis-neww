import { displayLabel } from "../../lib/display-label.ts";
import { teachingMatches } from "../../lib/teaching-workspace.ts";
import type { CourseAssignment } from "../../lib/course-assignments";
import type { PortalOffering } from "./portal-types";

export type DeadlineFilter = "all" | "upcoming" | "past";
export function courseLabel(offering: PortalOffering) {
  return [offering.course.name, offering.course.code, offering.group?.name, displayLabel(offering.semester.name)].filter(Boolean).join(" - ");
}
export function filterPortalCourses(courses: PortalOffering[], search: string, semester: string, group: string, locale: string) {
  return courses.filter(item => (!semester || item.semester.name === semester) && (!group || item.group?.name === group)
    && teachingMatches(search, courseLabel(item))).sort((a,b) => a.course.name.localeCompare(b.course.name, locale) || courseLabel(a).localeCompare(courseLabel(b), locale) || a.id.localeCompare(b.id));
}
export function assignmentDateTime(item: Pick<CourseAssignment,"due_on"|"due_at">) {
  return `${item.due_on}T${item.due_at.length === 5 ? item.due_at + ":00" : item.due_at}+04:00`;
}
export function filterPortalAssignments(assignments: CourseAssignment[], courses: PortalOffering[], search: string, offering: string, deadline: DeadlineFilter, now: number) {
  const byId = new Map(courses.map(item => [item.id.toLowerCase(), item]));
  const upcoming: CourseAssignment[] = [], past: CourseAssignment[] = [];
  for (const item of assignments) {
    const course = byId.get(item.offering_id.toLowerCase());
    if (!course || (offering && course.id !== offering) || !teachingMatches(search, item.title, item.brief, courseLabel(course))) continue;
    const elapsed = Date.parse(assignmentDateTime(item)) < now;
    if (deadline === "all" || (deadline === "past") === elapsed) (elapsed ? past : upcoming).push(item);
  }
  const time = (a: CourseAssignment, b: CourseAssignment) => Date.parse(assignmentDateTime(a)) - Date.parse(assignmentDateTime(b));
  upcoming.sort((a,b) => time(a,b) || a.id.localeCompare(b.id));
  past.sort((a,b) => time(b,a) || a.id.localeCompare(b.id));
  return {upcoming,past};
}

import { teachingMatches } from "../../lib/teaching-workspace.ts";
import type { CampusResource } from "./staff-payloads.ts";
import type { Meeting, Person } from "./meeting-payloads.ts";

export function filterCampusResources(resources: CampusResource[], search: string, kind = "", building = "", floor = "", seats = "", accessible = false) {
  return resources.filter(r => (!kind || r.kind === kind) && (!building || r.building === building)
    && (!floor || String(r.floor) === floor) && (!seats || r.capacity >= Number(seats)) && (!accessible || r.accessible)
    && teachingMatches(search,r.title,r.id,r.building,r.kind,...r.features)).sort((a,b)=>a.title.localeCompare(b.title)||a.id.localeCompare(b.id));
}
export function campusMinute(value: number) {
  return `${String(Math.floor(value/60)).padStart(2,"0")}:${String(value%60).padStart(2,"0")}`;
}
export function parseCampusClock(value: unknown, allowMidnightEnd = false) {
  if (typeof value !== "string") return null;
  if (allowMidnightEnd && value === "24:00") return 1440;
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) return null;
  const [hours,minutes]=value.split(":").map(Number);
  return hours*60+minutes;
}
export function filterCampusMeetings(meetings: Meeting[], people: Person[], search: string, status: string, now: number) {
  const names=new Map(people.map(p=>[p.id,p.name]));
  const matches=meetings.filter(m=>(!status||m.status===status)&&teachingMatches(search,m.topic,m.agenda,names.get(m.studentId)??"",names.get(m.lecturerId)??""));
  const current=(m:Meeting)=>["pending","accepted"].includes(m.status)&&Date.parse(m.startAt)>now;
  return {upcoming:matches.filter(current).sort((a,b)=>Date.parse(a.startAt)-Date.parse(b.startAt)),history:matches.filter(m=>!current(m)).sort((a,b)=>Date.parse(b.startAt)-Date.parse(a.startAt))};
}

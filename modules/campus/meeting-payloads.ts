import { lessonPeriods, lessonMinutes } from "./lesson-periods.ts";

export type Person = { id: string; name: string; role: "student" | "lecturer" };
export type Meeting = { id: string; studentId: string; lecturerId: string; topic: string; agenda: string; startAt: string; durationMinutes: number; status: "pending" | "accepted" | "declined" | "cancelled"; response: string; participants: string[] };
export type MeetingData = { people: Person[]; meetings: Meeting[]; viewer: string; role: "student" | "lecturer" };

type Row = Record<string, unknown>;
const row = (v: unknown): v is Row => v !== null && typeof v === "object" && !Array.isArray(v);
const uuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
const str = (v: unknown): v is string => typeof v === "string";
const role = (v: unknown) => v === "student" || v === "lecturer";
const status = (v: unknown) => ["pending","accepted","declined","cancelled"].some(s=>v===s);
const ids = (v: unknown): v is string[] => Array.isArray(v) && v.every(uuid) && new Set(v).size===v.length;
function calendarDate(v: unknown): v is string {
  if (!str(v) || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(v+"T00:00:00Z");
  return Number.isFinite(+d) && d.toISOString().slice(0,10)===v;
}
const date = (v: unknown): v is string => str(v) && calendarDate(v.slice(0,10)) && Number.isFinite(Date.parse(v));
export function readMeetingData(v: unknown): MeetingData | null {
  if (!row(v) || !uuid(v.viewer) || !role(v.role) || !Array.isArray(v.people) || !Array.isArray(v.meetings)) return null;
  if (!v.people.every(p=>row(p)&&uuid(p.id)&&str(p.name)&&p.name.trim()&&role(p.role))
    || new Set(v.people.map(p=>p.id)).size!==v.people.length) return null;
  if (!v.meetings.every(m=>row(m)&&uuid(m.id)&&uuid(m.studentId)&&uuid(m.lecturerId)&&str(m.topic)&&str(m.agenda)
    && date(m.startAt)&&typeof m.durationMinutes==="number"&&Number.isInteger(m.durationMinutes)&&m.durationMinutes>0&&m.durationMinutes<=1440
    && status(m.status)&&str(m.response)&&ids(m.participants))
    || new Set(v.meetings.map(m=>m.id)).size!==v.meetings.length) return null;
  return v as MeetingData;
}
export function confirmsMeetingAck(v: unknown) { return row(v) && v.ok===true; }
export function confirmsMeetingAction(before: MeetingData, after: MeetingData, input: Row) {
  if (before.viewer!==after.viewer || before.role!==after.role) return false;
  if (input.action==="request") {
    const existing=new Set(before.meetings.map(m=>m.id)), participants=input.participants;
    if (!str(input.topic)||!str(input.agenda)||!date(input.startAt)||!ids(participants)) return false;
    const topic=input.topic.trim(),agenda=input.agenda.trim(),start=Date.parse(input.startAt);
    return after.meetings.some(m=>!existing.has(m.id)&&m.studentId===before.viewer&&m.lecturerId===input.lecturerId
      && m.topic===topic&&m.agenda===agenda&&Date.parse(m.startAt)===start&&m.durationMinutes===lessonMinutes
      && m.participants.length===participants.length&&participants.every(id=>m.participants.includes(id)));
  }
  const m=after.meetings.find(m=>m.id===input.id), prior=before.meetings.find(m=>m.id===input.id);
  if (!m||!prior) return false;
  if (input.action==="cancel") return m.status==="cancelled"&&prior.status!=="cancelled";
  if (input.action==="accept"||input.action==="decline") return prior.status==="pending"
    && m.status===(input.action==="accept"?"accepted":"declined") && m.response===(str(input.response)?input.response.trim():"");
  return false;
}
const yerevanDate=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Yerevan",year:"numeric",month:"2-digit",day:"2-digit"});
export function meetingDateBounds(now=Date.now()) {
  return {min:yerevanDate.format(now),max:yerevanDate.format(now+90*86400000)};
}
export function meetingStart(day: unknown, period: unknown, now=Date.now()) {
  if (!calendarDate(day)||!str(period)||!lessonPeriods.some(p=>p.start===period))return null;
  const d=new Date(day+"T"+period+":00+04:00");
  return Number.isFinite(+d)&&+d>now&&+d<=now+90*86400000?d.toISOString():null;
}

import type { StudySchedule, ProposedSession } from "./study-scheduler";
import type { RebalanceMove } from "./study-rebalance";

type VisibleSession = ProposedSession & {
  id?: string; completedAt?: string | null; confidenceAfter?: number | null;
};
export type VisibleSchedule = Omit<StudySchedule, "sessions"> & { confirmed?: boolean; sessions: VisibleSession[] };
export type RebalanceView = { moves: RebalanceMove[]; unplaced: string[] };
export type SessionChange =
  | { kind: "confirm"; sessions: ProposedSession[] }
  | { kind: "complete"; id: string; confidence: number | null; timestamp?: string }
  | { kind: "rebalance"; moves: RebalanceMove[] };

type Row = Record<string, unknown>;
const row = (v: unknown): v is Row => !!v && typeof v === "object" && !Array.isArray(v);
const uuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
const int = (v: unknown,min:number,max:number): v is number => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
const text = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;
const unique = (items: unknown[]) => new Set(items).size === items.length;
export const completionTimestamp = (v: unknown): v is string =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(v) && date(v.slice(0,10)) && Number.isFinite(Date.parse(v));
function date(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(v+"T00:00:00Z");
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0,10) === v;
}
function time(v: unknown): v is string {
  return typeof v === "string" && /^(?:(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,6})?)?|24:00(?::00(?:\.0{1,6})?)?)$/.test(v);
}
function secs(v: string) {
  const [h,m,s=0] = v.split(":").map(Number);
  return h*3600+m*60+s;
}
const slot = (d:unknown,s:unknown,e:unknown) => date(d) && time(s) && time(e) && secs(s)<secs(e);
const sameSlot = (a:{date:string;start:string;end:string}, b:{date:string;start:string;end:string}) =>
  a.date===b.date && secs(a.start)===secs(b.start) && secs(a.end)===secs(b.end);
const position = (v:unknown) => v === null || int(v,1,10);
export function readVisibleSchedule(v: unknown): VisibleSchedule | null {
  if (!row(v) || (v.confirmed !== undefined && typeof v.confirmed !== "boolean") || !Array.isArray(v.sessions) || v.sessions.length>11
    || !Array.isArray(v.unscheduled) || v.unscheduled.length>10
    || !v.unscheduled.every(t => row(t) && int(t.position,1,10) && text(t.name) && int(t.confidence,1,5))
    || !v.sessions.every(s => row(s) && position(s.topicPosition) && text(s.title) && slot(s.date,s.start,s.end)
      && (v.confirmed === true
        ? uuid(s.id) && (s.completedAt === null || completionTimestamp(s.completedAt))
          && (s.confidenceAfter === null || (s.topicPosition !== null && completionTimestamp(s.completedAt) && int(s.confidenceAfter,1,5)))
        : s.id === undefined && s.completedAt === undefined && s.confidenceAfter === undefined))
    || !unique(v.sessions.map(s=>s.topicPosition)) || !unique(v.unscheduled.map(t=>t.position))
    || v.unscheduled.some(t=>v.sessions instanceof Array && v.sessions.some(s=>s.topicPosition===t.position))
    || (v.confirmed === true && (!v.sessions.length || v.unscheduled.length || !unique(v.sessions.map(s=>s.id.toLowerCase()))))) return null;
  return v as unknown as VisibleSchedule;
}
export function readRebalanceView(v: unknown, schedule: VisibleSchedule): RebalanceView | null {
  if (!schedule.confirmed || !row(v) || !Array.isArray(v.moves) || v.moves.length>11 || !Array.isArray(v.unplaced)
    || v.unplaced.length>11 || !v.unplaced.every(text)
    || !v.moves.every(m=>row(m) && uuid(m.id) && text(m.title) && slot(m.oldDate,m.oldStart,m.oldEnd) && slot(m.date,m.start,m.end))
    || !unique(v.moves.map(m=>m.id.toLowerCase()))) return null;
  const result=v as unknown as RebalanceView;
  return result.moves.every(m=>schedule.sessions.some(s=>s.id===m.id && !s.completedAt && s.title===m.title
    && sameSlot(s,{date:m.oldDate,start:m.oldStart,end:m.oldEnd}) && secs(m.end)-secs(m.start)===secs(s.end)-secs(s.start))) ? result : null;
}
export function sessionChangeVisible(schedule: VisibleSchedule, change: SessionChange): boolean {
  if (!schedule.confirmed) return false;
  switch(change.kind) {
    case "confirm":
      return schedule.sessions.length===change.sessions.length && change.sessions.every(p=>schedule.sessions.some(s=>s.topicPosition===p.topicPosition && s.title===p.title && sameSlot(s,p)));
    case "complete":
      return schedule.sessions.some(s=>s.id===change.id && completionTimestamp(s.completedAt) && s.confidenceAfter===change.confidence
        && (!change.timestamp || Date.parse(s.completedAt)===Date.parse(change.timestamp)));
    case "rebalance":
      return change.moves.every(m=>schedule.sessions.some(s=>s.id===m.id && s.title===m.title && sameSlot(s,m)));
  }
}
export function verifiesSessionCount(v: unknown, expected: number): boolean {
  return row(v) && int(v.saved,1,11) && v.saved===expected;
}
export const hasMoved = (m: RebalanceMove) => !sameSlot(m,{date:m.oldDate,start:m.oldStart,end:m.oldEnd});

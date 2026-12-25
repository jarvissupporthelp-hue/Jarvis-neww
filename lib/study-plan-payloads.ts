export type Topic = { name: string; confidence: number };
export type Course = { id: string; name: string; code: string; semester: string };
export type StudyPlanDraft = {
  id: string; offeringId: string; course: string; examDate: string; target: string;
  minutes: number; start: string; end: string; studyDays: number[]; topics: Topic[];
};
export type SavedPlan = {
  id: string; offering_id: string; course_name: string; exam_date: string; target_outcome: string;
  session_minutes: number; study_start: string; study_end: string; study_days: number[];
  study_plan_topics: (Topic & { position: number })[];
  study_sessions: { id: string; completed_at: string | null }[];
};
type Row = Record<string, unknown>;
const row = (v: unknown): v is Row => !!v && typeof v === "object" && !Array.isArray(v);
const uuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
const sameId = (a: unknown, b: unknown) => uuid(a) && uuid(b) && a.toLowerCase() === b.toLowerCase();
const unique = (v: unknown[]) => new Set(v).size === v.length;
const text = (v: unknown, max = Infinity): v is string => typeof v === "string" && v.trim().length > 0 && [...v].length <= max;
const int = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi;
function date(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const parsed = new Date(v + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === v;
}
function time(v: unknown): v is string {
  return typeof v === "string" && /^(?:(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?|24:00(?::00)?)$/.test(v);
}
function seconds(v: string) {
  const [h, m, s = 0] = v.split(":").map(Number);
  return h * 3600 + m * 60 + s;
}
const timestamp = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v) && Number.isFinite(Date.parse(v));
export function isStudyPlanCourseList(v: unknown): v is Course[] {
  return Array.isArray(v) && v.every(c => row(c) && uuid(c.id) && text(c.name) && text(c.code) && text(c.semester))
    && unique(v.map(c => c.id.toLowerCase()));
}
export function isSavedPlanList(v: unknown): v is SavedPlan[] {
  return Array.isArray(v) && v.every(p => row(p) && uuid(p.id) && uuid(p.offering_id) && text(p.course_name)
    && date(p.exam_date) && text(p.target_outcome, 240) && int(p.session_minutes, 15, 180)
    && time(p.study_start) && time(p.study_end) && seconds(p.study_end) - seconds(p.study_start) >= p.session_minutes * 60
    && Array.isArray(p.study_days) && p.study_days.length >= 1 && p.study_days.length <= 7
    && p.study_days.every(d => int(d, 1, 7)) && unique(p.study_days)
    && Array.isArray(p.study_plan_topics) && p.study_plan_topics.length >= 1 && p.study_plan_topics.length <= 10
    && p.study_plan_topics.every(t => row(t) && int(t.position, 1, 10) && text(t.name, 120) && int(t.confidence, 1, 5))
    && unique(p.study_plan_topics.map(t => t.position))
    && Array.isArray(p.study_sessions) && p.study_sessions.length <= 11
    && p.study_sessions.every(s => row(s) && uuid(s.id) && (s.completed_at === null || timestamp(s.completed_at)))
    && unique(p.study_sessions.map(s => s.id.toLowerCase()))) && unique(v.map(p => p.id.toLowerCase()));
}
export const confirmsStudyPlanDraft = (value: unknown, draftId: string) => sameId(value, draftId);
// The RPC is idempotent for a client-supplied ID. A replay can return an existing
// record, so verify the actual persisted fields rather than trusting HTTP success.
export function savedDraftState(plans: SavedPlan[], draft: StudyPlanDraft): "missing" | "match" | "different" {
  const p = plans.find(p => sameId(p.id, draft.id));
  if (!p) return "missing";
  const topics = [...p.study_plan_topics].sort((a,b) => a.position-b.position);
  return sameId(p.offering_id, draft.offeringId) && p.exam_date === draft.examDate
    && p.target_outcome === draft.target && p.session_minutes === draft.minutes
    && seconds(p.study_start) === seconds(draft.start) && seconds(p.study_end) === seconds(draft.end)
    && p.study_days.length === draft.studyDays.length && draft.studyDays.every(d => p.study_days.includes(d))
    && topics.length === draft.topics.length
    && topics.every((t,i) => t.position === i+1 && t.name === draft.topics[i].name && t.confidence === draft.topics[i].confidence)
    ? "match" : "different";
}

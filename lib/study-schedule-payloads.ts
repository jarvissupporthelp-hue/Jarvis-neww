import type { ScheduleInput } from "./study-scheduler";
import type { RebalanceInput } from "./study-rebalance";
import { completionTimestamp } from "./study-session-view.ts";

type Row = Record<string, unknown>;
const row = (value: unknown): value is Row => value !== null && typeof value === "object" && !Array.isArray(value);
const integer = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
const text = (value: unknown): value is string => typeof value === "string" && value.length > 0;
const list = (value: unknown, valid: (item: unknown) => boolean) => Array.isArray(value) && value.every(valid);
const uuid = (value: unknown) => typeof value === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
function date(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

// PostgreSQL time values can include fractional seconds and midnight as 24:00:00.
function time(value: unknown): value is string {
  return typeof value === "string" &&
    /^(?:(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,6})?)?|24:00(?::00(?:\.0{1,6})?)?)$/.test(value);
}
function seconds(value: string) {
  const [h, m, s = 0] = value.split(":").map(Number);
  return h * 3600 + m * 60 + s;
}
function slot(dateValue: unknown, start: unknown, end: unknown) {
  return date(dateValue) && time(start) && time(end) && seconds(start) < seconds(end);
}
const topicPosition = (value: unknown) => value === null || integer(value, 1, 10);

export function isScheduleInput(value: unknown): value is ScheduleInput {
  return row(value) && date(value.today) && date(value.examDate) && time(value.currentTime)
    && integer(value.minutes, 15, 180)
    && time(value.start) && time(value.end) && seconds(value.end) - seconds(value.start) >= value.minutes * 60
    && Array.isArray(value.studyDays) && value.studyDays.length >= 1 && value.studyDays.length <= 7
    && value.studyDays.every(day => integer(day, 1, 7))
    && Array.isArray(value.topics) && value.topics.length <= 10
    && value.topics.every(topic => row(topic) && integer(topic.position, 1, 10) && text(topic.name) && integer(topic.confidence, 1, 5))
    && new Set(value.topics.map(topic=>topic.position)).size===value.topics.length
    && list(value.busy, item => row(item) && slot(item.date, item.start, item.end))
    && (value.includeReview === undefined || typeof value.includeReview === "boolean");
}

export function isRebalanceInput(value: unknown): value is RebalanceInput {
  return row(value) && Array.isArray(value.saved) && value.saved.length <= 11
    && value.saved.every(item => row(item) && uuid(item.id) && topicPosition(item.topicPosition)
      && text(item.title) && slot(item.date, item.start, item.end) && typeof item.movable === "boolean")
    && new Set(value.saved.map(item=>item.id.toLowerCase())).size===value.saved.length
    && new Set(value.saved.map(item=>item.topicPosition)).size===value.saved.length
    && isScheduleInput(value);
}

type ConfirmedSession = { id: string; topic_position: number | null; title: string; session_date: string; starts_at: string; ends_at: string; completed_at: string | null; confidence_after: number | null };

export function isConfirmedSessionList(value: unknown): value is ConfirmedSession[] {
  return Array.isArray(value) && value.length <= 11
    && value.every(item => row(item) && uuid(item.id) && topicPosition(item.topic_position)
      && text(item.title) && slot(item.session_date, item.starts_at, item.ends_at)
      && (item.completed_at === null || completionTimestamp(item.completed_at))
      && (item.confidence_after === null || (item.topic_position !== null && completionTimestamp(item.completed_at) && integer(item.confidence_after, 1, 5))))
    && new Set(value.map(item=>item.id.toLowerCase())).size===value.length
    && new Set(value.map(item=>item.topic_position)).size===value.length;
}

export function isSavedSessionCount(value: unknown, expected?: number) {
  return integer(value, 1, 11) && (expected === undefined || value === expected);
}

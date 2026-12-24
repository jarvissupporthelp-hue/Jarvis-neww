export type FocusMode = "focus" | "break";
export type FocusAction = "read" | "start" | "pause" | "resume" | "reset";

export type ActiveFocusTimer = {
  id: string;
  mode: FocusMode;
  state: "running" | "paused";
  label: string;
  ends_at: string | null;
  duration_minutes: number;
  remaining_seconds: number | null;
};

type FocusHistoryRow = { id: string; label: string; duration_minutes: number; completed_at: string };
export type FocusSnapshot = {
  server_now: string;
  active: ActiveFocusTimer | null;
  today_minutes: number;
  week_minutes: number;
  history: FocusHistoryRow[];
};

type Row = Record<string, unknown>;
const row = (value: unknown): value is Row => value !== null && typeof value === "object" && !Array.isArray(value);
const uuid = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
const date = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) && Number.isFinite(Date.parse(value));
const integer = (value: unknown, min: number, max = Number.MAX_SAFE_INTEGER): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max;
const label = (value: unknown): value is string => typeof value === "string" && [...value].length <= 120;

function activeTimer(value: unknown): value is ActiveFocusTimer {
  return row(value) && uuid(value.id) && (value.mode === "focus" || value.mode === "break") && label(value.label)
    && integer(value.duration_minutes, 1, 90)
    && ((value.state === "running" && date(value.ends_at) && value.remaining_seconds === null)
      || (value.state === "paused" && value.ends_at === null && integer(value.remaining_seconds, 1, value.duration_minutes * 60)));
}
function historyRow(value: unknown): value is FocusHistoryRow {
  return row(value) && uuid(value.id) && label(value.label) && integer(value.duration_minutes, 1, 90) && date(value.completed_at);
}

export function readFocusSnapshot(value: unknown): FocusSnapshot | null {
  if (!row(value) || !date(value.server_now) || !(value.active === null || activeTimer(value.active))
    || !integer(value.today_minutes, 0) || !integer(value.week_minutes, value.today_minutes)
    || !Array.isArray(value.history) || value.history.length > 10 || !value.history.every(historyRow)
    || new Set(value.history.map(item => item.id.toLowerCase())).size !== value.history.length) return null;
  const active = value.active;
  if (active && (value.history.some(item => item.id.toLowerCase() === active.id.toLowerCase())
    || (active.state === "running" && Math.abs(Date.parse(active.ends_at!) - Date.parse(value.server_now)) > active.duration_minutes * 60_000 + 1000))) return null;
  return value as FocusSnapshot;
}

export function confirmsFocusAction(snapshot: FocusSnapshot, action: FocusAction, options: Record<string, string | number>) {
  const active = snapshot.active;
  if (action === "read") return true;
  if (action === "reset") return active === null;
  if (active?.id !== options.p_id) return false;
  if (action === "start") return active.state === "running" && active.mode === options.p_mode
    && active.label === options.p_label && active.duration_minutes === options.p_minutes;
  return active.state === (action === "pause" ? "paused" : "running");
}

// Use elapsed monotonic time since the last server snapshot, not the local wall clock.
export function focusServerTime(serverNowMs: number, anchorMs: number, monotonicMs: number) {
  return serverNowMs + Math.max(0, monotonicMs - anchorMs);
}

export function focusSeconds(timer: ActiveFocusTimer, now: number) {
  if (timer.state === "paused") return timer.remaining_seconds ?? 0;
  const remaining = Math.ceil((Date.parse(timer.ends_at ?? "") - now) / 1000);
  return Number.isFinite(remaining) ? Math.max(0, Math.min(timer.duration_minutes * 60, remaining)) : 0;
}

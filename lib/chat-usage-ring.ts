export type RingMode = "closed" | "hover" | "focus" | "pinned";
export type RingEvent = "enter" | "leave" | "focus" | "blur" | "toggle" | "dismiss";

// Hover is transient; a click/tap pins the disclosure. Escape and outside
// clicks dismiss it without requiring the pointer to move.
export function nextRingMode(mode: RingMode, event: RingEvent): RingMode {
  switch (event) {
    case "enter": return mode === "closed" ? "hover" : mode;
    case "leave": return mode === "hover" ? "closed" : mode;
    case "focus": return mode === "pinned" ? mode : "focus";
    case "blur": return "closed";
    case "toggle": return mode === "pinned" ? "closed" : "pinned";
    case "dismiss": return "closed";
  }
}

export function ringArcPercent(remaining: number, limit: number): number {
  if (!Number.isFinite(remaining) || !Number.isFinite(limit) || limit <= 0) return 0;
  return Math.min(100, Math.max(0, remaining / limit * 100));
}

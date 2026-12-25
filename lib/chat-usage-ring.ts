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

export function ringPopupPosition(
  anchor: { top: number; bottom: number; right: number },
  viewport: { width: number; height: number },
  desiredHeight: number,
) {
  const margin = 8;
  const width = Math.max(0, Math.min(250, viewport.width - 36));
  const left = Math.max(margin, Math.min(anchor.right - width, viewport.width - width - margin));
  const below = Math.max(0, viewport.height - margin - anchor.bottom);
  const above = Math.max(0, anchor.top - margin);
  // Prefer directly underneath the ring. Only flip when there is not enough
  // room and the opposite side provides more usable space.
  const flip = below < Math.min(desiredHeight, 120) && above > below;
  const maxHeight = flip ? above : below;
  const top = flip ? anchor.top - Math.min(desiredHeight, maxHeight) : anchor.bottom;
  return { left, top, width, maxHeight };
}

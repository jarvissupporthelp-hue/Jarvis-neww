type Row = Record<string, unknown>;
const object = (value: unknown): value is Row => value !== null && typeof value === "object" && !Array.isArray(value);
const integer = (value: unknown, min: number, max = Number.MAX_SAFE_INTEGER): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max;
export const isRankedSessionId = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
export const isRankedFinishedAt = (value: unknown): value is string | null =>
  value === null || (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value)));

export type RankedResult = { score: number; xp: number };
export function readRankedResult(value: unknown): RankedResult | null {
  // The current SQL contract awards a verified clear, not a client score.
  return object(value) && value.score === 1000 && integer(value.xp, 0, 150) ? { score: value.score, xp: value.xp } : null;
}
export function readRankedStart(value: unknown): { sessionId: string } | null {
  return object(value) && isRankedSessionId(value.sessionId) ? { sessionId: value.sessionId } : null;
}

type Standing = { rank: number; alias: string; mine: boolean; xp: number };
type Rankings = { totalXp: number; leaders: Standing[] };
export type ArenaSnapshot = Rankings & { canPlayRanked: boolean };

export function readRankings(value: unknown): Rankings | null {
  if (!object(value) || !integer(value.totalXp, 0) || !Array.isArray(value.leaders) || value.leaders.length > 50) return null;
  const leaders: Standing[] = [];
  const aliases = new Set<string>();
  let mine = false;
  for (const item of value.leaders) {
    if (!object(item) || !integer(item.rank, 1, 50) || typeof item.alias !== "string" || !/^Scholar [0-9A-F]{10}$/.test(item.alias)
      || typeof item.mine !== "boolean" || !integer(item.xp, 1) || aliases.has(item.alias)
      || (item.mine && (mine || item.xp > value.totalXp))) return null;
    const previous = leaders.at(-1);
    if ((!previous && item.rank !== 1) || (previous && (item.xp > previous.xp
      || item.rank !== (item.xp === previous.xp ? previous.rank : leaders.length + 1)))) return null;
    if (item.mine) mine = true;
    aliases.add(item.alias);
    // Do not forward any unrecognized fields from the service-role response.
    leaders.push({ rank: item.rank, alias: item.alias, mine: item.mine, xp: item.xp });
  }
  return { totalXp: value.totalXp, leaders };
}

export function readArenaSnapshot(value: unknown): ArenaSnapshot | null {
  const rankings = readRankings(value);
  if (!rankings || !object(value) || typeof value.canPlayRanked !== "boolean") return null;
  return { ...rankings, canPlayRanked: value.canPlayRanked };
}

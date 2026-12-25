export const memoryFields = ["learning_preferences", "current_goal", "topics_to_practice", "preferred_color", "interest"] as const;
export type Memory = Record<(typeof memoryFields)[number], string>;
export type MemoryPatch = Partial<Memory>;
export const blankMemory: Memory = { learning_preferences: "", current_goal: "", topics_to_practice: "", preferred_color: "", interest: "" };

const object = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === "object" && !Array.isArray(value));
const memoryValue = (value: unknown): value is string => typeof value === "string" && Array.from(value).length <= 1000;

export function readMemory(value: unknown): Memory | null {
  if (!object(value) || !memoryFields.every(key => memoryValue(value[key]))) return null;
  return Object.fromEntries(memoryFields.map(key => [key, value[key]])) as Memory;
}

export function readMemoryPatch(value: unknown): MemoryPatch | null {
  if (!object(value)) return null;
  const keys = Object.keys(value);
  if (!keys.length || !keys.every(key => (memoryFields as readonly string[]).includes(key) && memoryValue(value[key]))) return null;
  return Object.fromEntries(keys.map(key => [key, value[key]])) as MemoryPatch;
}

export function changedMemory(saved: Memory, draft: Memory): MemoryPatch {
  return Object.fromEntries(memoryFields.filter(key => saved[key] !== draft[key]).map(key => [key, draft[key]]));
}

export function confirmsMemory(value: unknown, expected: MemoryPatch): value is Memory {
  const actual = readMemory(value);
  return actual !== null && memoryFields.every(key => !Object.hasOwn(expected, key) || actual[key] === expected[key]);
}

export type UsageWindow = { limit: number; used: number; remaining: number; inputTokens: number; outputTokens: number; estimatedTokens: number; pendingTokens: number; unclassifiedTokens: number; resetsAt: string };
export type Usage = UsageWindow & { weekly: UsageWindow };

function readUsageWindow(value: unknown): UsageWindow | null {
  if (!object(value)) return null;
  const { limit, used, remaining, inputTokens, outputTokens, estimatedTokens, pendingTokens, unclassifiedTokens, resetsAt } = value;
  const count = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
  if (!count(limit) || limit === 0 || !count(used) || !count(remaining) ||
      !count(inputTokens) || !count(outputTokens) || !count(estimatedTokens) || !count(pendingTokens) || !count(unclassifiedTokens) ||
      !Number.isSafeInteger(inputTokens + outputTokens + unclassifiedTokens) ||
      used !== inputTokens + outputTokens + unclassifiedTokens ||
      estimatedTokens > used || unclassifiedTokens > estimatedTokens ||
      !Number.isSafeInteger(used + pendingTokens) || remaining !== Math.max(0, limit - used - pendingTokens) ||
      typeof resetsAt !== "string" || !Number.isFinite(Date.parse(resetsAt))) return null;
  return { limit, used, remaining, inputTokens, outputTokens, estimatedTokens, pendingTokens, unclassifiedTokens, resetsAt };
}

export function readChatUsage(value: unknown): Usage | null {
  const daily = readUsageWindow(value);
  if (!daily || !object(value)) return null;
  const weekly = readUsageWindow(value.weekly);
  if (!weekly || weekly.limit < daily.limit || weekly.used < daily.used ||
      weekly.inputTokens < daily.inputTokens || weekly.outputTokens < daily.outputTokens ||
      weekly.pendingTokens < daily.pendingTokens || weekly.estimatedTokens < daily.estimatedTokens ||
      weekly.unclassifiedTokens < daily.unclassifiedTokens ||
      Date.parse(weekly.resetsAt) < Date.parse(daily.resetsAt)) return null;
  return { ...daily, weekly };
}

export function usagePercentRemaining(window: UsageWindow): number {
  const percentage = window.remaining / window.limit * 100;
  return window.remaining === 0 ? 0 : Math.max(1, Math.floor(percentage));
}

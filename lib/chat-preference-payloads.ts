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

export type Usage = { limit: number; used: number; remaining: number; inputTokens: number; outputTokens: number; tokenReportedAttempts: number; resetsAt: string };
export function readChatUsage(value: unknown): Usage | null {
  if (!object(value)) return null;
  const { limit, used, remaining, inputTokens, outputTokens, tokenReportedAttempts, resetsAt } = value;
  const count = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
  if (!count(limit) || limit === 0 || !count(used) || !count(remaining) || used + remaining !== limit ||
      !count(inputTokens) || !count(outputTokens) || !Number.isSafeInteger(inputTokens + outputTokens) ||
      !count(tokenReportedAttempts) || tokenReportedAttempts > limit ||
      typeof resetsAt !== "string" || !Number.isFinite(Date.parse(resetsAt))) return null;
  return { limit, used, remaining, inputTokens, outputTokens, tokenReportedAttempts, resetsAt };
}

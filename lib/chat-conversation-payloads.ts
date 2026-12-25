import { separateConversationTitle } from "./chat-title.ts";
export type Thread = { id: string; title: string };
export type Turn = { id: string; prompt: string; answer: string };
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const isConversationId = (value: unknown): value is string => typeof value === "string" && uuid.test(value);
export const matchingConversationId = (value: unknown, expected: unknown) => isConversationId(value) && isConversationId(expected) && value.toLowerCase() === expected.toLowerCase();
const text = (value: unknown, max?: number): value is string => typeof value === "string" && !!value.trim() && (max === undefined || Array.from(value).length <= max);

export function readThread(value: unknown): Thread | null {
  if (!object(value) || !isConversationId(value.id) || !text(value.title, 100)) return null;
  return { id: value.id, title: value.title };
}
export function readThreads(value: unknown): Thread[] | null {
  if (!Array.isArray(value)) return null;
  const rows = value.map(readThread);
  if (!rows.every((item): item is Thread => item !== null) || new Set(rows.map(item => item.id.toLowerCase())).size !== rows.length) return null;
  return rows;
}
export function confirmedThread(value: unknown, title: string, expectedId: string | undefined, existing: Thread[]): Thread | null {
  const row = readThread(value);
  if (!row || row.title !== title || (expectedId ? !matchingConversationId(row.id, expectedId) : existing.some(item => matchingConversationId(item.id, row.id)))) return null;
  return row;
}

export function readTurn(value: unknown): Turn | null {
  if (!object(value) || !isConversationId(value.id) || !text(value.prompt, 2000) || !text(value.answer)) return null;
  return { id: value.id, prompt: value.prompt, answer: value.answer };
}
export function readTurnHistory(value: unknown, conversationId: string): Turn[] | null {
  if (!Array.isArray(value) || value.length > 100 || !value.every(item => object(item) && matchingConversationId(item.conversation_id, conversationId))) return null;
  const rows = value.map(readTurn);
  if (!rows.every((item): item is Turn => item !== null) || new Set(rows.map(item => item.id.toLowerCase())).size !== rows.length) return null;
  return rows.map(cleanDisplayTurn);
}

export function cleanDisplayTurn(turn:Turn):Turn {
  const answer=separateConversationTitle(turn.answer).answer;
  return {...turn,answer:answer||"Reply unavailable. Ask JARVIS again."};
}
export function confirmedTurn(value: unknown, prompt: string, existing: Turn[] = [], answer?: string): Turn | null {
  const row = readTurn(value);
  if (!row || row.prompt !== prompt || (answer !== undefined && row.answer !== answer) || existing.some(item => matchingConversationId(item.id, row.id))) return null;
  return row;
}


/** The optional title acknowledgement cannot replace another selected chat. */
export function confirmedAutoTitle(value:unknown, expectedId:string, currentTitle:string):Thread|null {
  const row=readThread(value);
  return currentTitle==="New conversation"&&row&&matchingConversationId(row.id,expectedId)&&row.title!=="New conversation"
    && Array.from(row.title).length<=64 && !/[\p{Cc}\p{Cf}\u00b7]/u.test(row.title)?row:null;
}

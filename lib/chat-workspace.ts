import type { Thread } from "./chat-conversation-payloads.ts";
import { teachingMatches } from "./teaching-workspace.ts";

export function filterConversations(threads: Thread[], query: string, newConversationLabel: string) {
  return threads.filter(thread => teachingMatches(query, thread.title,
    thread.title === "New conversation" ? newConversationLabel : ""));
}

export function conversationAfterDeletion(threads: Thread[], deletedId: string, selectedId?: string) {
  const index = threads.findIndex(thread => thread.id === deletedId);
  const remaining = threads.filter(thread => thread.id !== deletedId);
  if (deletedId !== selectedId) return { remaining, selected: remaining.find(thread => thread.id === selectedId) ?? null };
  return { remaining, selected: remaining[Math.min(Math.max(index,0), remaining.length - 1)] ?? null };
}

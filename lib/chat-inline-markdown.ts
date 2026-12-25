export type ChatInlinePart =
  | { kind: "text" | "bold" | "emphasis" | "bold-emphasis" | "code"; text: string }
  | { kind: "reference"; text: string; section: string };

// Render only the small, safe subset used by JARVIS messages. Plain text
// (including raw HTML, unmatched delimiters and arithmetic) stays literal.
export function readChatInline(text: string): ChatInlinePart[] {
  const parts: ChatInlinePart[] = [];
  const pattern = /\[UFAR §(\d+[A-H]?)\]\(\/ufar-reference#section-\1\)|`[^`\n]+`|(?<![\\*])\*\*\*[^*\n]+\*\*\*(?!\*)|(?<![\\*])\*\*[^*\n]+\*\*(?!\*)|(?<![\\*\p{L}\p{N}])\*(?![\s*])[^*\n]+?(?<!\s)\*(?![\p{L}\p{N}*])/gu;
  let offset = 0;
  for (const match of text.matchAll(pattern)) {
    const index = match.index;
    const raw = match[0];
    if (offset < index) parts.push({ kind: "text", text: text.slice(offset, index) });
    if (match[1]) {
      parts.push({ kind: "reference", section: match[1], text: "UFAR §" + match[1] });
    } else if (raw.startsWith("`")) {
      parts.push({ kind: "code", text: raw.slice(1, -1) });
    } else if (raw.startsWith("***")) {
      parts.push({ kind: "bold-emphasis", text: raw.slice(3, -3) });
    } else if (raw.startsWith("**")) {
      parts.push({ kind: "bold", text: raw.slice(2, -2) });
    } else {
      const value = raw.slice(1, -1);
      const lineStart = text.lastIndexOf("\n", index - 1) + 1;
      const next = text.slice(index + raw.length).split("\n", 1)[0].trim();
      const label = /^quick check(?: question)?[:?]?$/i.test(value.trim()) ||
        (!text.slice(lineStart, index).trim() && (!next || next.startsWith(":") || value.endsWith(":")));
      parts.push({ kind: label ? "bold" : "emphasis", text: value });
    }
    offset = index + raw.length;
  }
  if (offset < text.length) parts.push({ kind: "text", text: text.slice(offset) });
  return parts;
}

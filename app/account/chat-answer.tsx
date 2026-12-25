import type { ReactNode } from "react";
import { FileText } from "lucide-react";
import { readChatInline } from "@/lib/chat-inline-markdown";
import { readPdfSearchAnswer } from "@/lib/chat-pdf-results";
import { useInterfaceCopy } from "@/app/components/interface-language";

function inline(text: string): ReactNode[] {
  return readChatInline(text).map((part, index) => {
    if (part.kind === "reference") return <a key={index} className="underline" href={`/ufar-reference#section-${part.section}`}>{part.text}</a>;
    if (part.kind === "bold") return <strong key={index} className="font-semibold text-[var(--text)]">{part.text}</strong>;
    if (part.kind === "bold-emphasis") return <strong key={index} className="font-semibold text-[var(--text)]"><em>{part.text}</em></strong>;
    if (part.kind === "emphasis") return <em key={index}>{part.text}</em>;
    if (part.kind === "code") return <code key={index} className="rounded bg-[var(--panel-raised)] px-1 py-0.5 font-mono text-[0.9em]">{part.text}</code>;
    return part.text;
  });
}

export function ChatAnswer({ text }: { text: string }) {
  const t = useInterfaceCopy();
  const displayed = text==="Reply unavailable. Ask JARVIS again." ? t(text) : text;
  const lines = displayed.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index].trim();
    if (!line) { index++; continue; }

    if (line.startsWith("```")) {
      const language = line.slice(3).trim();
      const code: string[] = [];
      index++;
      while (index < lines.length && !lines[index].trim().startsWith("```")) code.push(lines[index++]);
      if (index < lines.length) index++;
      blocks.push(<div key={blocks.length} className="overflow-hidden rounded-xl border border-[var(--stroke)] bg-[#101522] text-white">
        {language && <p className="border-b border-white/15 px-4 py-1.5 text-xs uppercase tracking-wide text-[#c4cfea]">{language}</p>}
        <div className="jarvis-scroll-region" role="region" aria-label={t("Scrollable code example")} tabIndex={0}><pre className="p-4 text-sm leading-6"><code>{code.join("\n")}</code></pre></div>
      </div>);
      continue;
    }

    if (/^#{1,3}\s+/.test(line)) {
      blocks.push(<h3 key={blocks.length} className="pt-1 text-base font-semibold text-[var(--text)]">{inline(line.replace(/^#{1,3}\s+/, ""))}</h3>);
      index++;
      continue;
    }

    const ordered = /^\d+[.)]\s+/.test(line);
    const unordered = /^[-*]\s+/.test(line);
    if (ordered || unordered) {
      const items: string[] = [];
      const marker = ordered ? /^\d+[.)]\s+/ : /^[-*]\s+/;
      while (index < lines.length && marker.test(lines[index].trim())) items.push(lines[index++].trim().replace(marker, ""));
      const children = items.map((item, itemIndex) => <li key={itemIndex}>{inline(item)}</li>);
      blocks.push(ordered
        ? <ol key={blocks.length} className="list-decimal space-y-1 pl-5 marker:font-semibold marker:text-[var(--violet)]">{children}</ol>
        : <ul key={blocks.length} className="list-disc space-y-1 pl-5 marker:text-[var(--violet)]">{children}</ul>);
      continue;
    }

    const paragraph: string[] = [];
    while (index < lines.length && lines[index].trim() && !/^(?:```|#{1,3}\s+|[-*]\s+|\d+[.)]\s+)/.test(lines[index].trim())) {
      paragraph.push(lines[index++].trim());
    }
    blocks.push(<p key={blocks.length} className="leading-7">{inline(paragraph.join("\n"))}</p>);
  }

  return <div className="space-y-3 break-words text-[15px] text-[var(--text)] sm:text-base">{blocks}</div>;
}


export function CoursePdfAnswer({ text }: { text: string }) {
  const t=useInterfaceCopy();
  const data=readPdfSearchAnswer(text);
  if(!data)return <ChatAnswer text={text}/>;
  return <div className="space-y-3">
    <p className="text-sm text-[var(--chat-secondary)]">{t(data.passages.length?"Matching passages from course PDFs":"No matching passages in searchable course PDFs.")}</p>
    {data.passages.map((passage,index)=><article className="jarvis-chat-source-card" key={index}>
      <div className="jarvis-chat-source-heading"><FileText size={18} aria-hidden="true"/><h3>{passage.title}</h3><span>{t("Page")} {passage.page}</span></div>
      <blockquote>{passage.excerpt}</blockquote>
    </article>)}
    {data.unavailable>0&&<p className="jarvis-status-warning rounded-lg p-3 text-sm">{data.unavailable} {t(data.unavailable===1?"course PDF has not been indexed. You can still open it in Course resources.":"course PDFs have not been indexed. You can still open them in Course resources.")}</p>}
  </div>;
}

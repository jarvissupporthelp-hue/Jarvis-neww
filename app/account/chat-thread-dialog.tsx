"use client";
import { useEffect, useRef } from "react";
import { MessageSquare, Pencil, Trash2, X } from "lucide-react";
import { useInterfaceCopy } from "@/app/components/interface-language";
import type { Thread } from "@/lib/chat-conversation-payloads";

export type ThreadAction = { kind: "rename" | "delete"; thread: Thread };

export function ChatThreadDialog({ action, title, setTitle, busy, onCancel, onConfirm }: {
  action: ThreadAction; title: string; setTitle: (title: string) => void;
  busy: boolean; onCancel: () => void; onConfirm: () => void;
}) {
  const t=useInterfaceCopy(), dialog=useRef<HTMLDialogElement>(null), field=useRef<HTMLInputElement>(null), cancel=useRef<HTMLButtonElement>(null);
  const deleting=action.kind==="delete";
  useEffect(()=>{
    const node=dialog.current;
    node?.showModal();
    if(deleting)cancel.current?.focus();else {field.current?.focus();field.current?.select();}
    return ()=>{if(node?.open)node.close();};
  },[deleting]);
  return <dialog ref={dialog} className="jarvis-chat-action-dialog" aria-labelledby="chat-action-title" aria-describedby="chat-action-description"
    onCancel={event=>{event.preventDefault();if(!busy)onCancel();}}>
    <div className="jarvis-chat-action-heading">
      <span className={deleting?"jarvis-chat-action-icon danger":"jarvis-chat-action-icon"}>{deleting?<Trash2 size={21} aria-hidden="true"/>:<Pencil size={21} aria-hidden="true"/>}</span>
      <h2 id="chat-action-title">{t(deleting?"Delete conversation":"Rename conversation")}</h2>
      <button type="button" className="jarvis-chat-icon-button" aria-label={t("Close")} disabled={busy} onClick={onCancel}><X size={18} aria-hidden="true"/></button>
    </div>
    <p id="chat-action-description">{t(deleting?"This permanently deletes the conversation and its saved messages. This cannot be undone.":"Choose a name that makes this conversation easy to find.")}</p>
    <form onSubmit={event=>{event.preventDefault();if(!busy&&(deleting||title.trim()&&title.trim()!==action.thread.title))onConfirm();}}>
      {deleting?<div className="jarvis-chat-delete-preview"><MessageSquare size={17} aria-hidden="true"/><span>{action.thread.title==="New conversation"?t("New conversation"):action.thread.title}</span></div>:<label className="jarvis-chat-action-label">{t("Conversation title")}
        <input ref={field} value={title} onChange={event=>setTitle(event.target.value)} maxLength={100} required disabled={busy}/>
      </label>}
      <div className="jarvis-chat-action-footer">
        <button ref={cancel} type="button" className="ui-action-secondary" disabled={busy} onClick={onCancel}>{t("Cancel")}</button>
        <button type="submit" className={deleting?"jarvis-chat-danger-button":"jarvis-primary-button jarvis-chat-confirm-button"} disabled={busy||(!deleting&&(!title.trim()||title.trim()===action.thread.title))}>{t(busy?"Working…":deleting?"Delete conversation":"Save name")}</button>
      </div>
    </form>
  </dialog>;
}

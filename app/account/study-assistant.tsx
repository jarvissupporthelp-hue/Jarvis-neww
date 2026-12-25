"use client";
import { Maximize2, Minimize2, MessageSquare, Plus, Search, MoreHorizontal, Pencil, Trash2, FileText, Sparkles, Check, ChevronDown, X, ArrowUp, Copy, PanelLeft } from "lucide-react";
import styles from "./study-assistant.module.css";
import {UiText, useInterfaceCopy} from "@/app/components/interface-language";


import Link from "next/link";
import { ChatAnswer, CoursePdfAnswer } from "./chat-answer";
import { ChatThreadDialog, type ThreadAction } from "./chat-thread-dialog";
import { filterConversations, conversationAfterDeletion } from "@/lib/chat-workspace";
import { ChatPlanStarter } from "./chat-plan-starter";
import { StudyContextSummary } from "./study-context-summary";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { getAccessToken, getClient } from "@/lib/browser-supabase";
import { requestIdentity } from "@/lib/browser-identity";
import { MAX_STUDY_PROMPT } from "@/lib/study-chat-limits";
import { blankMemory, changedMemory, confirmsMemory, readChatUsage, readMemory, readMemoryPatch, type Memory, type Usage } from "@/lib/chat-preference-payloads";

import { confirmedAutoTitle, confirmedThread, confirmedTurn, matchingConversationId, readThreads, readTurnHistory, type Thread, type Turn } from "@/lib/chat-conversation-payloads";

const button = "min-h-11 rounded-xl bg-[#6142c5] px-4 py-2 font-semibold text-white shadow-sm transition hover:bg-[#5032ac] disabled:cursor-not-allowed";
const field = "w-full rounded-xl border border-[var(--stroke)] bg-[var(--panel)] p-3 text-[var(--text)] placeholder:text-[var(--chat-secondary)]";

export function StudyAssistant({ offeringId, initialPdfMode = false }: { offeringId?: string; initialPdfMode?: boolean }) {
  const panel = useRef<HTMLDialogElement>(null);
  const expandButton = useRef<HTMLButtonElement>(null);
  const [expanded, setExpanded] = useState(false);
  const translate = useInterfaceCopy();
  const screenLabel = translate(expanded ? "Exit full screen" : "Full screen");

  function setPanelExpanded(next: boolean) {
    const dialog = panel.current;
    if (!dialog) return;
    dialog.close();
    if (next) dialog.showModal();
    else dialog.show();
    setExpanded(next);
    setActionMenu(null);
    expandButton.current?.focus({ preventScroll: true });
  }

  const [threads, setThreads] = useState<Thread[] | null>(null);
  const [selected, setSelected] = useState<Thread | null>(null);
  const [turns, setTurns] = useState<Turn[] | null>(null);
  const selectedRef = useRef<Thread | null>(null);
  const [threadsLoading, setThreadsLoading] = useState(true);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [turnsError, setTurnsError] = useState(false);
  const [turnsLoading, setTurnsLoading] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [query, setQuery] = useState("");
  const [navOpen, setNavOpen] = useState(false);
  const mobileToggle=useRef<HTMLButtonElement>(null);
  const [toolsVisited,setToolsVisited]=useState(false);
  const [actionMenu, setActionMenu] = useState<string|null>(null);
  const [threadAction, setThreadAction] = useState<ThreadAction|null>(null);
  const [renameDrafts, setRenameDrafts] = useState<Record<string,string>>({});
  const [manageNotice, setManageNotice] = useState("");
  const [copied, setCopied] = useState<string|null>(null);
  const [copyFailed, setCopyFailed] = useState(false);
  const actionTrigger = useRef<HTMLElement|null>(null);
  const operation = useRef(false);
  const [pdfTurnIds,setPdfTurnIds] = useState<string[]>([]);
  const [coursePdfSearch, setCoursePdfSearch] = useState(initialPdfMode);
  const [error, setError] = useState("");
  const [threadsAttempt, setThreadsAttempt] = useState(0);
  const [turnsAttempt, setTurnsAttempt] = useState(0);
  const [sendStatus, setSendStatus] = useState("");
  const composer = useRef<HTMLHeadingElement>(null);
  const history = useRef<HTMLOListElement>(null);
  const newAnswer = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [memory, setMemory] = useState<Memory | null>(null);
  const [savedMemory, setSavedMemory] = useState<Memory | null>(null);
  const [memoryLoading, setMemoryLoading] = useState(true);
  const [memoryBusy, setMemoryBusy] = useState(false);
  const [memoryStatus, setMemoryStatus] = useState("");
  const [usageLoading, setUsageLoading] = useState(true);
  const usageRequest = useRef(0);
  const [usageError, setUsageError] = useState(false);
  const [pendingPrompt, setPendingPrompt] = useState("");
  const [failedPrompt, setFailedPrompt] = useState("");
  const [newTurnId, setNewTurnId] = useState<string | null>(null);

  const selectedId = selected?.id;
  const controlsLocked = busy || needsRefresh || threadsLoading;
  const filteredThreads = threads ? filterConversations(threads,query,translate("New conversation")) : [];
  const threadLabel = (thread: Thread) => thread.title === "New conversation" ? translate("New conversation") : thread.title;
  const draft = selectedId ? drafts[selectedId] ?? "" : "";

  const refreshUsage = useCallback(async () => {
    const request = ++usageRequest.current;
    setUsageLoading(true);
    setUsageError(false);
    try {
      const token = await getAccessToken();
      if (request !== usageRequest.current) return;
      if (!token) { setNeedsSignIn(true); return; }
      const response = await fetch("/api/chat/usage", { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(12000) });
      if (request !== usageRequest.current) return;
      if (response.status === 401 || response.status === 403) { setNeedsSignIn(true); return; }
      const next = response.ok ? readChatUsage(await response.json()) : null;
      if (!next) throw new Error();
      if (request === usageRequest.current) setUsage(next);
    } catch { if (request === usageRequest.current) { setUsage(null); setUsageError(true); } }
    finally { if (request === usageRequest.current) setUsageLoading(false); }
  }, []);

  const refreshMemory = useCallback(async (signal?: AbortSignal) => {
    try {
      const token = await getAccessToken();
      if (signal?.aborted) return;
      if (!token) { setNeedsSignIn(true); return; }
      const response = await fetch("/api/chat/memory", { headers: { Authorization: `Bearer ${token}` },
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(12000)]) : AbortSignal.timeout(12000) });
      if (signal?.aborted) return;
      if (response.status === 401 || response.status === 403) { setNeedsSignIn(true); return; }
      const next = response.ok ? readMemory((await response.json())?.memory) : null;
      if (!next) throw new Error();
      if (!signal?.aborted) { setMemory(next); setSavedMemory(next); }
    } catch {
      if (!signal?.aborted) setMemoryStatus("Memory unavailable.");
    } finally {
      if (!signal?.aborted) setMemoryLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void Promise.resolve().then(() => { if (!controller.signal.aborted) return refreshMemory(controller.signal); });
    return () => controller.abort();
  }, [refreshMemory]);

  function editMemory(key: keyof Memory, value: string) {
    setMemory(current => current && { ...current, [key]: value });
    setMemoryStatus("");
  }

  async function updateMemory(action: "save" | "clear") {
    if (!memory || !savedMemory || memoryBusy || busy || memoryLoading) return;
    const expected = action === "clear" ? blankMemory : changedMemory(savedMemory, memory);
    if (action === "save" && !Object.keys(expected).length) return;
    setMemoryBusy(true);
    setMemoryStatus(action === "save" ? "Saving…" : "Clearing memory…");
    try {
      const token = await getAccessToken();
      if (!token) { setNeedsSignIn(true); return; }
      const response = await fetch("/api/chat/memory", {
        method: action === "save" ? "PUT" : "DELETE",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: action === "save" ? JSON.stringify(expected) : undefined,
        signal: AbortSignal.timeout(12000),
      });
      if (response.status === 401 || response.status === 403) { setNeedsSignIn(true); return; }
      const next = response.ok ? readMemory((await response.json())?.memory) : null;
      if (!confirmsMemory(next, expected)) throw new Error();
      setMemory(next);
      setSavedMemory(next);
      setMemoryStatus(action === "save" ? "Saved for your future JARVIS conversations." : "Memory cleared.");
    } catch {
      setMemoryStatus(action === "save" ? "Could not save preferences." : "Could not clear memory.");
    } finally { setMemoryBusy(false); }
  }

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const token = await getAccessToken();
        if (!token) { if (!controller.signal.aborted) setNeedsSignIn(true); return; }
        if (controller.signal.aborted) return;
        const response = await requestIdentity(token);
        if (controller.signal.aborted) return;
        if (!response.ok && response.status !== 401 && response.status !== 403) throw new Error();
        if (!response.ok || response.body?.role !== "student") {
          if (!controller.signal.aborted) setNeedsSignIn(true);
          return;
        }
        const { data, error, status } = await getClient().from("study_conversations")
          .select("id,title").order("created_at", { ascending: false }).order("id")
          .abortSignal(AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]));
        if (controller.signal.aborted) return;
        if (status === 401 || status === 403) { setNeedsSignIn(true); return; }
        const list = error ? null : readThreads(data);
        if (!list) throw new Error();
        const previous = selectedRef.current;
        const next = (previous ? list.find(item => item.id === previous.id) : undefined) ?? list[0] ?? null;
        setThreads(list);
        selectedRef.current = next;
        setSelected(next);
        if (next?.id !== previous?.id) {
          setTurns(null);
          setTurnsError(false);
          setTurnsLoading(Boolean(next));
          setFailedPrompt("");
          setNewTurnId(null);
        }
        setNeedsRefresh(false);
        setError("");
        void refreshUsage().catch(() => {});
      } catch {
        if (!controller.signal.aborted) setError("Could not load conversations.");
      } finally {
        if (!controller.signal.aborted) setThreadsLoading(false);
      }
    })();
    return () => controller.abort();
  }, [threadsAttempt, refreshUsage]);

  useEffect(() => {
    if (!selectedId) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const { data, error, status } = await getClient().from("study_turns")
          .select("id,conversation_id,prompt,answer").eq("conversation_id", selectedId)
          .order("created_at", { ascending: false }).order("id", { ascending: false })
          .limit(100).abortSignal(AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]));
        if (controller.signal.aborted) return;
        if (status === 401 || status === 403) { setNeedsSignIn(true); return; }
        const list = error ? null : readTurnHistory(data, selectedId);
        if (!list) throw new Error();
        setTurns(list.reverse());
        setTurnsError(false);
      } catch {
        if (!controller.signal.aborted) setTurnsError(true);
      } finally {
        if (!controller.signal.aborted) setTurnsLoading(false);
      }
    })();
    return () => controller.abort();
  }, [selectedId, turnsAttempt]);

  useEffect(() => {
    const messages = history.current;
    if (messages) messages.scrollTop = turns?.length || pendingPrompt || failedPrompt ? messages.scrollHeight : 0;
  }, [turns, pendingPrompt, failedPrompt]);

  useEffect(() => {
    if (newTurnId) newAnswer.current?.focus({ preventScroll: true });
  }, [newTurnId]);

  function open(thread: Thread) {
    if(navOpen)requestAnimationFrame(()=>composer.current?.focus({preventScroll:true}));
    setNavOpen(false);
    setActionMenu(null);
    if (thread.id === selectedId) return;
    setTurns(null);
    setTurnsError(false);
    setTurnsLoading(true);
    selectedRef.current = thread;
    setSelected(thread);
    setError("");
    setSendStatus("");
    setNewTurnId(null);
    setFailedPrompt("");
    setCopied(null);
    setCopyFailed(false);
  }

  function promptAction(kind: ThreadAction["kind"], thread: Thread, trigger: HTMLElement) {
    if (controlsLocked || memoryBusy) return;
    actionTrigger.current = trigger;
    setActionMenu(null);
    setManageNotice("");
    setThreadAction({kind,thread});
  }

  function closeAction(focus = true) {
    setThreadAction(null);
    if (focus) requestAnimationFrame(()=>{
      if(actionTrigger.current?.isConnected) actionTrigger.current.focus({preventScroll:true});
      else composer.current?.focus({preventScroll:true});
    });
  }

  async function manage(action: "create" | "rename" | "delete", target?: Thread, name?: string) {
    if (operation.current || controlsLocked || memoryBusy || !threads || (action !== "create" && (!target || !threads.some(item=>item.id===target.id)))) return;
    const requestedTitle = action==="create" ? "New conversation" : name?.trim() ?? "";
    if (action==="rename" && (!requestedTitle || requestedTitle===target?.title || Array.from(requestedTitle).length>100)) return;
    operation.current = true;
    setBusy(true);
    setError("");
    setManageNotice("");
    try {
      const table = getClient().from("study_conversations");
      if (action === "delete" && target) {
        const { data, error, status } = await table.delete().eq("id", target.id).select("id").abortSignal(AbortSignal.timeout(12000)).single();
        if (status === 401 || status === 403) { setNeedsSignIn(true); return; }
        if (error || !matchingConversationId(data?.id, target.id)) throw new Error();
        const {remaining,selected:next}=conversationAfterDeletion(threads,target.id,selectedId);
        setThreads(remaining);
        if(target.id===selectedId){
          selectedRef.current=next;
          setSelected(next);
          setTurns(null);
          setTurnsError(false);
          setTurnsLoading(Boolean(next));
          setFailedPrompt("");
          setNewTurnId(null);
          setSendStatus("");
        }
        setDrafts(items => Object.fromEntries(Object.entries(items).filter(([key]) => key !== target.id)));
        setRenameDrafts(items => Object.fromEntries(Object.entries(items).filter(([key]) => key !== target.id)));
        setManageNotice("Conversation deleted.");
        closeAction(target.id!==selectedId);
        if(target.id===selectedId)requestAnimationFrame(()=>composer.current?.focus({preventScroll:true}));
        return;
      }
      const query = action === "create"
        ? table.insert({ title: requestedTitle })
        : table.update({ title: requestedTitle }).eq("id", target!.id);
      const { data, error, status } = await query.select("id,title").abortSignal(AbortSignal.timeout(12000)).single();
      if (status === 401 || status === 403) { setNeedsSignIn(true); return; }
      const confirmed = error ? null : confirmedThread(data, requestedTitle, action === "create" ? undefined : target?.id, threads);
      if (!confirmed) throw new Error();
      setThreads(items => action === "create" ? [confirmed, ...(items ?? [])] : (items ?? []).map(item=>item.id===confirmed.id?confirmed:item));
      if(action==="create"){
        setQuery("");
        open(confirmed);
        requestAnimationFrame(()=>document.getElementById("study-question")?.focus({preventScroll:true}));
      }else{
        if(confirmed.id===selectedId){selectedRef.current=confirmed;setSelected(confirmed);}
        setRenameDrafts(items=>Object.fromEntries(Object.entries(items).filter(([key])=>key!==confirmed.id)));
        setManageNotice("Conversation renamed.");
        closeAction();
      }
    } catch {
      setNeedsRefresh(true);
      setError("Could not confirm the conversation change. Refresh before retrying.");
      closeAction(false);
      requestAnimationFrame(()=>composer.current?.focus({preventScroll:true}));
    } finally {
      operation.current=false;
      setBusy(false);
    }
  }

  async function copyAnswer(turn: Turn) {
    try { await navigator.clipboard.writeText(turn.answer); setCopied(turn.id); setCopyFailed(false); }
    catch { setCopyFailed(true); setCopied(turn.id); }
  }

  async function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (operation.current || controlsLocked || memoryBusy || turnsLoading || turnsError || !selectedId || !turns || !draft.trim()) return;
    operation.current=true;
    const question = draft.trim();
    setDrafts((items) => ({ ...items, [selectedId]: "" }));
    setSendStatus(coursePdfSearch ? "Searching course PDFs…" : "Waiting for JARVIS…");
    setPendingPrompt(question);
    setFailedPrompt("");
    setNewTurnId(null);
    setBusy(true);
    setError("");
    try {
      const token = await getAccessToken();
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { Authorization: `Bearer ${token ?? ""}`, "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId: selectedId, prompt: question, offeringId, mode: coursePdfSearch ? "course-pdfs" : "general" }),
        signal: AbortSignal.timeout(70000),
      });
      if (response.status === 401 || response.status === 403) {
        setDrafts(items => ({ ...items, [selectedId]: items[selectedId] || draft }));
        setNeedsSignIn(true);
        return;
      }
      const result = await response.json();
      if (!response.ok) {
        setSendStatus("");
        setError(typeof result?.error === "string" ? result.error : "Could not get a reply. Your draft is still here.");
        if (result?.error === "Could not confirm the saved reply. Your draft is still here.") setTurnsError(true);
        setFailedPrompt(question);
      setDrafts((items) => ({ ...items, [selectedId]: items[selectedId] || draft }));
        return;
      }
      const confirmed = confirmedTurn(result?.turn, question, turns);
      if (!confirmed) throw new Error("Invalid chat response");
      if(coursePdfSearch)setPdfTurnIds(ids=>[...ids,confirmed.id].slice(-100));
      setTurns((items) => [...(items ?? []), confirmed].slice(-100));
      setNewTurnId(confirmed.id);
      // Only display the name after the server confirms the stored record.
      const named=selectedRef.current?.id===selectedId ? confirmedAutoTitle(result.conversation,selectedId,selectedRef.current.title) : null;
      if(named){
        setThreads(items=>items?.map(item=>item.id===named.id&&item.title==="New conversation"?named:item)??null);
        selectedRef.current=named;
        setSelected(named);
      }
      const patch = readMemoryPatch(result.memoryPatch);
      if (patch && savedMemory) {
        // Preserve unsaved explicit edits while adopting only confirmed automatic changes.
        setMemory(current => current && { ...current, ...patch, ...changedMemory(savedMemory, current) });
        setSavedMemory(current => current && { ...current, ...patch });
      }
      setSendStatus("Reply ready.");
    } catch {
      setTurnsError(true);
      setSendStatus("");
      setError("Could not get a reply. Your draft is still here.");
      setFailedPrompt(question);
      setDrafts((items) => ({ ...items, [selectedId]: items[selectedId] || draft }));
    } finally {
      setPendingPrompt("");
      operation.current=false;
      setBusy(false);
      void refreshUsage().catch(() => {});
    }
  }

  if (needsSignIn) return <div className="mx-auto max-w-xl rounded-2xl border border-[var(--stroke)] bg-[var(--panel)] p-8 text-center shadow-sm">
    <div className="mx-auto mb-4 flex size-14 items-center justify-center rounded-2xl bg-[var(--highlight)] text-2xl text-[var(--violet)]">✦</div>
    <h2 className="text-2xl font-semibold">{translate("Your study space is ready")}</h2>
    <p className="mt-2 text-[var(--chat-secondary)]">{translate("Sign in with an active student account to see your conversations and ask JARVIS a question.")}</p>
    <Link className={button + " mt-6 inline-flex items-center"} href="/account"><UiText value={"Sign in to JARVIS"}/></Link>
  </div>;
  if (!threads) return error ? (
    <div className="rounded-2xl border border-[var(--stroke)] bg-[var(--panel)] p-6">
      <p role="alert" className="mb-4 text-[var(--chat-danger)]"><UiText value={error}/></p>
      <button type="button" className={button} onClick={() => {
        setError("");
        setThreadsLoading(true);
        setThreadsAttempt((value) => value + 1);
      }}><UiText value="Retry loading conversations"/></button>
    </div>
  ) : <p role="status" className="rounded-2xl bg-[var(--panel)] p-6 text-[var(--chat-secondary)]">{translate("Loading your study space…")}</p>;

  const navigation = <div className="jarvis-chat-navigation">
    <div className="jarvis-chat-navigation-heading"><div><p>{translate("Your workspace")}</p><h2><UiText value="Conversations"/></h2></div>
      <button type="button" className="jarvis-chat-icon-button jarvis-chat-nav-close" aria-label={translate("Close conversations")} onClick={()=>{setNavOpen(false);requestAnimationFrame(()=>mobileToggle.current?.focus());}}><X size={18} aria-hidden="true"/></button></div>
    <button type="button" className={button + " jarvis-new-chat"} disabled={controlsLocked || memoryBusy} onClick={() => void manage("create")}><Plus size={18} aria-hidden="true"/>{translate("New conversation")}</button>
    <label className="jarvis-chat-search"><Search size={17} aria-hidden="true"/><input type="search" aria-label={translate("Search conversations")} placeholder={translate("Search conversations")} value={query} onChange={e=>setQuery(e.target.value)}/>{query&&<button type="button" className="jarvis-chat-icon-button" aria-label={translate("Clear search")} onClick={()=>setQuery("")}><X size={15} aria-hidden="true"/></button>}</label>
    <nav aria-label={translate("Saved conversations")} className="jarvis-chat-thread-list">
      <p className="jarvis-chat-count" role="status">{filteredThreads.length} / {threads.length} <UiText value="Conversations"/></p>
      {!threads.length?<p className="jarvis-portal-empty"><UiText value="No conversations yet. Start one above."/></p>:!filteredThreads.length?<p className="jarvis-portal-empty"><UiText value="No conversations match your search."/></p>:<ul>{filteredThreads.map(thread=><li key={thread.id} className="jarvis-chat-thread" data-active={thread.id===selectedId}>
        <div className="jarvis-chat-thread-row"><button type="button" className="jarvis-chat-thread-title" disabled={controlsLocked} aria-current={thread.id===selectedId?"page":undefined} onClick={()=>open(thread)}><MessageSquare size={16} aria-hidden="true"/><span>{threadLabel(thread)}</span></button>
          <button type="button" className="jarvis-chat-icon-button jarvis-chat-thread-more" disabled={controlsLocked||memoryBusy} aria-expanded={actionMenu===thread.id} aria-label={translate("Conversation actions")+": "+threadLabel(thread)} title={translate("Conversation actions")} onClick={()=>setActionMenu(actionMenu===thread.id?null:thread.id)} onKeyDown={event=>{if(event.key==="Escape"){event.preventDefault();event.stopPropagation();setActionMenu(null);}}}><MoreHorizontal size={19} aria-hidden="true"/></button></div>
        {actionMenu===thread.id&&!controlsLocked&&<div className="jarvis-chat-thread-actions" onKeyDown={event=>{if(event.key==="Escape"){event.preventDefault();event.stopPropagation();setActionMenu(null);event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(".jarvis-chat-thread-more")?.focus();}}}>
          <button type="button" disabled={controlsLocked||memoryBusy} onClick={event=>promptAction("rename",thread,event.currentTarget.parentElement?.parentElement?.querySelector<HTMLButtonElement>(".jarvis-chat-thread-more")??event.currentTarget)}><Pencil size={15} aria-hidden="true"/>{translate("Rename")}</button>
          <button type="button" className="jarvis-chat-delete-action" disabled={controlsLocked||memoryBusy} onClick={event=>promptAction("delete",thread,event.currentTarget.parentElement?.parentElement?.querySelector<HTMLButtonElement>(".jarvis-chat-thread-more")??event.currentTarget)}><Trash2 size={15} aria-hidden="true"/>{translate("Delete conversation")}</button>
        </div>}
      </li>)}</ul>}
    </nav>
    <div aria-label={translate("Daily AI usage")} className="jarvis-chat-usage">
      <p className="text-sm font-semibold text-[var(--text)]">{translate("Daily AI messages")}</p>
      {usage && !usageLoading && !usageError ? <>
        <p className="mt-1 text-lg font-bold text-[var(--text)]">{usage.remaining} <span className="text-sm font-normal text-[var(--chat-secondary)]">/ {usage.limit} <UiText value="left"/></span></p>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--stroke)]">
          <div className="h-full rounded-full bg-[var(--violet)]" style={{ width: String((usage.remaining / usage.limit) * 100) + "%" }} />
        </div>
        <p className="mt-2 text-xs text-[var(--chat-secondary)]"><UiText value="Resets at 00:00 UTC"/> - {usage.used} <UiText value="used"/></p>
        <details className="mt-2"><summary className="cursor-pointer text-xs font-medium">{translate("Token usage")}</summary>
        <p className="mt-3 border-t border-[var(--stroke)] pt-2 text-xs text-[var(--chat-secondary)]">
          {usage.inputTokens + usage.outputTokens} {"tokens reported ("}{usage.inputTokens} {"in -"} {usage.outputTokens} {"out)"}
        </p>
        {usage.tokenReportedAttempts < usage.used && <p className="mt-1 text-xs text-[var(--chat-secondary)]"><UiText value="Some replies have no token report."/></p>}
        </details>
      </> : <p className="mt-2 text-sm text-[var(--chat-secondary)]"><UiText value={usageError ? "Usage is unavailable. Try reloading." : "Checking usage…"}/></p>}
      {usageError && <button type="button" disabled={usageLoading || busy} className="mt-2 text-sm font-semibold underline" onClick={() => void refreshUsage()}>{translate("Retry")}</button>}
    </div>
    <details className="shrink-0 rounded-xl border border-[var(--stroke)] bg-[var(--panel)] p-3">
      <summary className="cursor-pointer text-sm font-semibold">{translate("My study memory")}</summary>
      <p className="mt-2 text-xs text-[var(--chat-secondary)]"><UiText value="Only your account can edit this. JARVIS uses it only to personalize your account."/></p>
      {memory && savedMemory ? <form className="mt-3" onSubmit={event => { event.preventDefault(); void updateMemory("save"); }}>
        <fieldset className="min-w-0 space-y-3" disabled={memoryBusy || busy || memoryLoading}>
        <label className="block text-xs font-medium">{translate("How I learn best")}<textarea className={field} rows={2} maxLength={1000} value={memory.learning_preferences} onChange={(event) => editMemory("learning_preferences", event.target.value)} /></label>
        <label className="block text-xs font-medium">{translate("Current goal")}<textarea className={field} rows={2} maxLength={1000} value={memory.current_goal} onChange={(event) => editMemory("current_goal", event.target.value)} /></label>
        <label className="block text-xs font-medium">{translate("Topics to practice")}<textarea className={field} rows={2} maxLength={1000} value={memory.topics_to_practice} onChange={(event) => editMemory("topics_to_practice", event.target.value)} /></label>
        <label className="block text-xs font-medium">{translate("Favorite color")}<input className={field} maxLength={1000} value={memory.preferred_color} onChange={event => editMemory("preferred_color", event.target.value)} /></label>
        <label className="block text-xs font-medium">{translate("Interest")}<input className={field} maxLength={1000} value={memory.interest} onChange={event => editMemory("interest", event.target.value)} /></label>
        <div className="flex flex-wrap items-center gap-3">
          <button className={button} disabled={!Object.keys(changedMemory(savedMemory, memory)).length}>{translate("Save memory")}</button>
          <button type="button" className="text-sm underline" onClick={() => void updateMemory("clear")}>{translate("Clear")}</button>
        </div>
        </fieldset>
      </form> : memoryLoading ? <p className="mt-2 text-sm">{translate("Loading memory…")}</p> :
        <button type="button" className="mt-2 text-sm font-semibold underline" onClick={() => { setMemoryLoading(true); setMemoryStatus(""); void refreshMemory(); }}>{translate("Retry")}</button>}
      {memoryStatus && <p role="status" className="mt-2 text-xs">{translate(memoryStatus)}</p>}
    </details>
  </div>;

  return <div className="jarvis-chat-layout" data-nav-open={navOpen}>
    <button ref={mobileToggle} type="button" className="jarvis-chat-mobile-toggle ui-action-secondary" aria-expanded={navOpen} aria-controls="chat-conversation-sidebar" onClick={()=>setNavOpen(value=>!value)}><PanelLeft size={18} aria-hidden="true"/>{translate("Conversations")} <span className="jarvis-chat-mobile-count">{threads.length}</span><ChevronDown size={16} aria-hidden="true"/></button>
    <aside id="chat-conversation-sidebar" aria-label={translate("Conversations and usage")} className="jarvis-chat-sidebar">{navigation}</aside>
    <div className="jarvis-chat-main">
      <dialog open ref={panel} aria-label={translate("Study conversation")} onCancel={event => { event.preventDefault(); setPanelExpanded(false); }} className={styles.panel + " jarvis-chat-panel jarvis-chat-panel-modern flex min-w-0 flex-col rounded-2xl border border-[var(--stroke)] bg-[var(--panel)]"}>
        <header className="jarvis-chat-header flex shrink-0 items-center justify-between gap-3 border-b border-[var(--stroke)] bg-[var(--panel)] px-4 py-3 sm:px-6">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-[var(--violet)]"><span className="size-2 rounded-full bg-[var(--violet)]" /> JARVIS AI</p>
            <h2 ref={composer} tabIndex={-1} className="mt-1 truncate text-lg font-semibold sm:text-xl">{selected ? (selected.title === "New conversation" ? translate("New conversation") : selected.title) : translate("Your new conversation")}</h2>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {usage && !usageLoading && !usageError && <span className="jarvis-chat-header-quota rounded-full bg-[var(--highlight)] px-3 py-1 text-xs font-semibold text-[var(--text)]">{usage.remaining} <UiText value="messages left"/></span>}
            {selected&&<div className="jarvis-chat-header-actions">
              <button type="button" className="jarvis-chat-icon-button" aria-label={translate("Current conversation actions")} aria-expanded={actionMenu==="header"} disabled={controlsLocked||memoryBusy} onClick={()=>setActionMenu(actionMenu==="header"?null:"header")} onKeyDown={event=>{if(event.key==="Escape"){event.preventDefault();event.stopPropagation();setActionMenu(null);}}}><MoreHorizontal size={21} aria-hidden="true"/></button>
              {actionMenu==="header"&&!controlsLocked&&<div className="jarvis-chat-header-menu jarvis-chat-thread-actions" onKeyDown={event=>{if(event.key==="Escape"){event.preventDefault();event.stopPropagation();setActionMenu(null);event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(":scope > button")?.focus();}}}>
                <button type="button" onClick={event=>promptAction("rename",selected,event.currentTarget.parentElement?.parentElement?.querySelector<HTMLButtonElement>(":scope > button")??event.currentTarget)}><Pencil size={16} aria-hidden="true"/>{translate("Rename")}</button>
                <button type="button" className="jarvis-chat-delete-action" onClick={event=>promptAction("delete",selected,event.currentTarget.parentElement?.parentElement?.querySelector<HTMLButtonElement>(":scope > button")??event.currentTarget)}><Trash2 size={16} aria-hidden="true"/>{translate("Delete conversation")}</button>
              </div>}
            </div>}
            <button ref={expandButton} type="button" className={styles.expand} title={screenLabel} aria-label={screenLabel} onClick={() => setPanelExpanded(!expanded)}>
              {expanded ? <Minimize2 size={18} aria-hidden="true" /> : <Maximize2 size={18} aria-hidden="true" />}
              <span>{screenLabel}</span>
            </button>
          </div>
        </header>
        {selected && <details onToggle={event=>{if(event.currentTarget.open)setToolsVisited(true);}} className="shrink-0 border-b border-[var(--stroke)] bg-[var(--panel)] px-4 py-2 text-sm sm:px-6">
          <summary className="cursor-pointer font-medium text-[var(--chat-secondary)]">{translate("Study context and tools")}</summary>
          <div className="grid gap-3 py-3 md:grid-cols-2">
            {toolsVisited&&<><StudyContextSummary />
            <ChatPlanStarter /></>}
          </div>
        </details>}
        {manageNotice&&<p role="status" className="jarvis-chat-manage-notice">{translate(manageNotice)}</p>}
        {error && !failedPrompt && <p role="alert" className="mx-4 mt-3 shrink-0 rounded-xl border border-[var(--stroke)] bg-[var(--panel-raised)] px-4 py-3 text-sm text-[var(--chat-danger)] sm:mx-6"><UiText value={error}/></p>}
        {needsRefresh && <button type="button" className={button + " mx-4 mt-2 self-start"} disabled={threadsLoading || busy}
          onClick={() => { setThreadsLoading(true); setError(""); setThreadsAttempt(value => value + 1); }}><UiText value="Refresh conversations"/></button>}
        <ol ref={history} role="log" aria-label="Conversation messages" aria-live="polite" aria-relevant="additions" tabIndex={0}
          className="jarvis-chat-history min-h-0 flex-1 space-y-6 overflow-y-auto px-4 py-6 sm:px-6">
          {!selected && <li className="mx-auto flex h-full max-w-md flex-col items-center justify-center text-center">
            <div className="mb-5 flex size-16 items-center justify-center rounded-2xl bg-[var(--highlight)] text-3xl text-[var(--violet)]">✦</div>
            <h3 className="text-2xl font-semibold">{translate("Learn with JARVIS")}</h3>
            <p className="mt-2 text-[var(--chat-secondary)]">{translate("Ask about your courses, prepare for an exam, or work through a difficult concept step by step.")}</p>
            <button type="button" className={button + " mt-6"} disabled={controlsLocked||memoryBusy} onClick={() => void manage("create")}>{translate("Start a conversation")}</button>
          </li>}
          {selected && !turns && !turnsError && <li role="status" className="text-center text-sm text-[var(--chat-secondary)]">{translate("Loading conversation…")}</li>}
          {selected && turnsLoading && turns && <li role="status" className="text-center text-sm text-[var(--chat-secondary)]"><UiText value="Loading conversation…"/></li>}
          {selected && turnsError && <li className="text-center"><button type="button" className={button} onClick={() => {
            setTurnsError(false);
            setTurnsLoading(true);
            setFailedPrompt("");
            setTurnsAttempt((value) => value + 1);
          }}><UiText value="Retry loading messages"/></button></li>}
          {selected && turns?.length === 0 && !pendingPrompt && <li className="jarvis-chat-empty-message mx-auto max-w-md py-5 text-center">
            <p className="text-lg font-semibold">{translate("What would you like to study?")}</p>
            <p className="mt-2 text-sm text-[var(--chat-secondary)]">{translate("Try a course question or ask for an exam preparation plan.")}</p>
          </li>}
          {turns?.map((turn) => <li key={turn.id} className="space-y-4">
            <div className="ml-auto w-fit max-w-[92%] rounded-2xl rounded-br-md bg-[#6142c5] px-4 py-3 text-[15px] leading-6 text-white shadow-sm sm:max-w-[78%]">
              <p className="mb-1 text-xs font-semibold text-white"><UiText value="You"/></p>
              <p className="whitespace-pre-wrap break-words">{turn.prompt}</p>
            </div>
            <div ref={newTurnId === turn.id ? newAnswer : undefined} tabIndex={newTurnId === turn.id ? -1 : undefined}
              className="jarvis-chat-answer mr-auto max-w-full rounded-2xl rounded-bl-md border border-[var(--stroke)] bg-[var(--panel)] px-4 py-4 sm:max-w-[92%] sm:px-5">
              <div className="jarvis-chat-answer-heading"><p className="flex items-center gap-2 text-sm font-bold text-[var(--violet)]"><span className="flex size-7 items-center justify-center rounded-lg bg-[var(--highlight)]">{pdfTurnIds.includes(turn.id)?<FileText size={17} aria-hidden="true"/>:<Sparkles size={17} aria-hidden="true"/>}</span>{pdfTurnIds.includes(turn.id)?translate("PDF search results"):"JARVIS"}</p>
              <button type="button" className="jarvis-chat-icon-button" aria-label={translate("Copy answer")} title={translate("Copy answer")} onClick={()=>void copyAnswer(turn)}>{copied===turn.id&&!copyFailed?<Check size={17} aria-hidden="true"/>:<Copy size={17} aria-hidden="true"/>}</button></div>
              {pdfTurnIds.includes(turn.id)?<CoursePdfAnswer text={turn.answer}/>:<ChatAnswer text={turn.answer}/>}
              {copied===turn.id&&<p className="text-xs text-[var(--chat-secondary)] mt-2" role="status">{translate(copyFailed?"Could not copy answer.":"Answer copied.")}</p>}
            </div>
          </li>)}
          {pendingPrompt && <li className="space-y-4">
            <div className="ml-auto w-fit max-w-[92%] rounded-2xl rounded-br-md bg-[#6142c5] px-4 py-3 text-[15px] text-white sm:max-w-[78%]">
              <p className="mb-1 text-xs font-semibold text-white"><UiText value="You"/></p>
              <p className="whitespace-pre-wrap break-words">{pendingPrompt}</p>
            </div>
            <div role="status" className="mr-auto w-fit rounded-2xl border border-[var(--stroke)] bg-[var(--panel)] px-5 py-4 text-sm text-[var(--chat-secondary)] shadow-sm">
              <span className="mr-2 inline-block size-2 animate-pulse rounded-full bg-[var(--violet)]" /><UiText value={coursePdfSearch ? "Searching your course PDFs…" : "JARVIS is preparing your answer…"}/>
            </div>
          </li>}
          {failedPrompt && !pendingPrompt && <li className="space-y-4">
            <div className="ml-auto w-fit max-w-[92%] rounded-2xl rounded-br-md bg-[#6142c5] px-4 py-3 text-[15px] text-white sm:max-w-[78%]">
              <p className="mb-1 text-xs font-semibold text-white"><UiText value="You"/></p>
              <p className="whitespace-pre-wrap break-words">{failedPrompt}</p>
            </div>
            <div role="alert" className="mr-auto max-w-full rounded-2xl border border-[var(--stroke)] bg-[var(--panel-raised)] px-5 py-4 text-sm text-[var(--chat-danger)] shadow-sm">
              <p className="font-semibold"><UiText value="JARVIS could not answer yet"/></p>
              <p className="mt-1">{translate(error || "The model connection failed. Your question is still in the box below.")}</p>
              <p className="mt-2 text-xs"><UiText value="Your draft is still here. Check the conversation before sending it again."/></p>
            </div>
          </li>}
        </ol>
        {selected ? <form className="jarvis-chat-composer shrink-0 space-y-3 border-t px-4 py-3 sm:px-6" onSubmit={ask} aria-busy={busy}>
          <fieldset className="jarvis-chat-mode" disabled={controlsLocked||memoryBusy}>
            <legend className="sr-only">{translate("Response mode")}</legend>
            <label data-active={!coursePdfSearch}><input className="sr-only" type="radio" name="response-mode" checked={!coursePdfSearch} onChange={()=>setCoursePdfSearch(false)}/><Sparkles size={16} aria-hidden="true"/><span>{translate("General AI")}</span>{!coursePdfSearch&&<Check size={15} aria-hidden="true"/>}</label>
            <label data-active={coursePdfSearch}><input className="sr-only" type="radio" name="response-mode" checked={coursePdfSearch} onChange={()=>setCoursePdfSearch(true)}/><FileText size={16} aria-hidden="true"/><span>{translate("Course PDFs")}</span>{coursePdfSearch&&<Check size={15} aria-hidden="true"/>}</label>
          </fieldset>
          <p className="jarvis-chat-mode-description">{coursePdfSearch?<><UiText value="Search published PDFs with page references. No AI quota used; results are not saved."/> <Link href="/resources" className="underline"><UiText value="View course resources"/></Link></>:<UiText value="Ask JARVIS for explanations and study help. Uses your daily AI messages."/>}</p>
          <label className="sr-only" htmlFor="study-question">{translate("Study question")}</label>
          <textarea id="study-question" className={field + " jarvis-chat-input block max-h-40 min-h-20 resize-y"} rows={2} maxLength={MAX_STUDY_PROMPT} required
            placeholder={translate(coursePdfSearch ? "Search your course material…" : "Ask JARVIS anything about your studies…")}
            value={draft}
            onChange={(event) => {
              const value = event.currentTarget.value;
              setDrafts((items) => ({ ...items, [selected.id]: value }));
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }} />
          <div className="jarvis-chat-compose-footer">
            <p className="min-w-0 flex-1 text-xs text-[var(--chat-secondary)]">{translate("Enter to send - Shift + Enter for a new line")}</p>
            <button className={button + " jarvis-chat-send min-w-28"} disabled={controlsLocked || memoryBusy || turnsLoading || turnsError || !turns || !draft.trim()}>
              {translate(busy ? "Working…" : coursePdfSearch ? "Search PDFs" : "Send")}
              {!busy && <ArrowUp size={18} aria-hidden="true"/>}
            </button>
          </div>
          <p role="status" className="sr-only">{sendStatus}</p>
        </form> : <p className="shrink-0 border-t border-[var(--stroke)] px-5 py-4 text-center text-sm text-[var(--chat-secondary)]">{translate("Create a conversation to start chatting.")}</p>}
      </dialog>
    </div>
    {threadAction&&<ChatThreadDialog action={threadAction} title={renameDrafts[threadAction.thread.id]??threadAction.thread.title} setTitle={name=>setRenameDrafts(items=>({...items,[threadAction.thread.id]:name}))} busy={busy} onCancel={()=>{setRenameDrafts(items=>Object.fromEntries(Object.entries(items).filter(([key])=>key!==threadAction.thread.id)));closeAction();}} onConfirm={()=>void manage(threadAction.kind,threadAction.thread,renameDrafts[threadAction.thread.id]??threadAction.thread.title)}/>}
  </div>;
}

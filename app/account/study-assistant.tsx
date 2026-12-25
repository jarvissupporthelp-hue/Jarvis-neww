"use client";
import { Maximize2, Minimize2 } from "lucide-react";
import styles from "./study-assistant.module.css";
import {UiText, useInterfaceCopy} from "@/app/components/interface-language";


import Link from "next/link";
import { ChatAnswer } from "./chat-answer";
import { ChatPlanStarter } from "./chat-plan-starter";
import { StudyContextSummary } from "./study-context-summary";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { getAccessToken, getClient } from "@/lib/browser-supabase";
import { requestIdentity } from "@/lib/browser-identity";
import { MAX_STUDY_PROMPT } from "@/lib/study-chat-limits";
import { blankMemory, changedMemory, confirmsMemory, readChatUsage, readMemory, readMemoryPatch, type Memory, type Usage } from "@/lib/chat-preference-payloads";

import { confirmedThread, confirmedTurn, matchingConversationId, readThreads, readTurnHistory, type Thread, type Turn } from "@/lib/chat-conversation-payloads";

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
  const [title, setTitle] = useState("");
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
        const next = previous ? list.find(item => item.id === previous.id) ?? null : list[0] ?? null;
        setThreads(list);
        selectedRef.current = next;
        setSelected(next);
        if (next?.id !== previous?.id) {
          setTurns(null);
          setTurnsError(false);
          setTurnsLoading(Boolean(next));
          setTitle(next?.title ?? "");
          setFailedPrompt("");
          setNewTurnId(null);
        } else if (next) setTitle(current => current === previous?.title ? next.title : current);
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
    if (selectedId) composer.current?.focus();
  }, [selectedId]);

  useEffect(() => {
    const messages = history.current;
    if (messages) messages.scrollTop = messages.scrollHeight;
  }, [turns, pendingPrompt, failedPrompt]);

  useEffect(() => {
    if (newTurnId) newAnswer.current?.focus({ preventScroll: true });
  }, [newTurnId]);

  function open(thread: Thread) {
    if (thread.id !== selectedId) { setTurns(null); setTurnsError(false); setTurnsLoading(true); }
    selectedRef.current = thread;
    setSelected(thread);
    setTitle(thread.title);
    setError("");
    setSendStatus("");
    setNewTurnId(null);
    setFailedPrompt("");
  }

  async function manage(action: "create" | "rename" | "delete") {
    if (controlsLocked || !threads || (action !== "create" && !selectedId)) return;
    if (action === "delete" && !window.confirm("Delete this conversation and its messages?")) return;
    setBusy(true);
    setError("");

    try {
      const table = getClient().from("study_conversations");
      if (action === "delete") {
        const { data, error, status } = await table.delete().eq("id", selectedId).select("id").abortSignal(AbortSignal.timeout(12000)).single();
        if (status === 401 || status === 403) { setNeedsSignIn(true); return; }
        if (error || !matchingConversationId(data?.id, selectedId)) throw new Error();
        setThreads((items) => items?.filter((item) => item.id !== selectedId) ?? []);
        selectedRef.current = null;
        setSelected(null);
        setTitle("");
        setTurns(null);
        setTurnsError(false);
        setTurnsLoading(false);
        setFailedPrompt("");
        setDrafts(items => Object.fromEntries(Object.entries(items).filter(([key]) => key !== selectedId)));
        return;
      }

      const query = action === "create"
        ? table.insert({ title: "New conversation" })
        : table.update({ title: title.trim() }).eq("id", selectedId);
      const { data, error, status } = await query.select("id,title").abortSignal(AbortSignal.timeout(12000)).single();
      if (status === 401 || status === 403) { setNeedsSignIn(true); return; }
      const confirmed = error ? null : confirmedThread(data, action === "create" ? "New conversation" : title.trim(), action === "create" ? undefined : selectedId, threads);
      if (!confirmed) throw new Error();
      setThreads((items) => action === "create" ? [confirmed, ...(items ?? [])]
        : (items ?? []).map((item) => item.id === confirmed.id ? confirmed : item));
      open(confirmed);
    } catch {
      setNeedsRefresh(true);
      setError("Could not confirm the conversation change. Refresh before retrying.");
    } finally {
      setBusy(false);
    }
  }

  async function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (controlsLocked || memoryBusy || turnsLoading || turnsError || !selectedId || !turns || !draft.trim()) return;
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
      setTurns((items) => [...(items ?? []), confirmed].slice(-100));
      setNewTurnId(confirmed.id);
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

  const navigation = <div className="flex h-full min-h-0 flex-col gap-4">
    <div>
      <p className="text-xs font-bold uppercase tracking-[0.2em] text-[var(--chat-secondary)]">{translate("Your workspace")}</p>
      <h2 className="mt-1 text-xl font-semibold"><UiText value={"Conversations"}/></h2>
    </div>
    <button type="button" className={button + " w-full"} disabled={controlsLocked} onClick={() => void manage("create")}>+ {translate("New conversation")}</button>
    <div aria-label="Daily AI usage" className="rounded-2xl border border-[var(--stroke)] bg-[var(--panel-raised)] p-4">
      <p className="text-sm font-semibold text-[var(--text)]">{translate("Daily AI messages")}</p>
      {usage && !usageLoading && !usageError ? <>
        <p className="mt-1 text-2xl font-bold text-[var(--text)]">{usage.remaining} <span className="text-sm font-normal text-[var(--chat-secondary)]">/ {usage.limit} {"left"}</span></p>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--stroke)]">
          <div className="h-full rounded-full bg-[var(--violet)]" style={{ width: String((usage.remaining / usage.limit) * 100) + "%" }} />
        </div>
        <p className="mt-2 text-xs text-[var(--chat-secondary)]">{"Resets at 00:00 UTC -"} {usage.used} {"used"}</p>
        <details className="mt-2"><summary className="cursor-pointer text-xs font-medium">{translate("Token usage")}</summary>
        <p className="mt-3 border-t border-[var(--stroke)] pt-2 text-xs text-[var(--chat-secondary)]">
          {usage.inputTokens + usage.outputTokens} {"tokens reported ("}{usage.inputTokens} {"in -"} {usage.outputTokens} {"out)"}
        </p>
        {usage.tokenReportedAttempts < usage.used && <p className="mt-1 text-xs text-[var(--chat-secondary)]">Some replies have no token report.</p>}
        </details>
      </> : <p className="mt-2 text-sm text-[var(--chat-secondary)]"><UiText value={usageError ? "Usage is unavailable. Try reloading." : "Checking usage…"}/></p>}
      {usageError && <button type="button" disabled={usageLoading || busy} className="mt-2 text-sm font-semibold underline" onClick={() => void refreshUsage()}>{translate("Retry")}</button>}
    </div>
    <nav aria-label="Saved conversations" className="min-h-0 flex-1 overflow-y-auto">
      {threads.length === 0 ? <p className="rounded-xl border border-dashed border-[var(--stroke)] p-3 text-sm text-[var(--chat-secondary)]">No conversations yet. Start one above.</p>
        : <ul className="space-y-1">{threads.map((thread) => <li key={thread.id}>
          <button type="button" disabled={controlsLocked} aria-current={thread.id === selectedId ? "page" : undefined}
            className="w-full rounded-xl px-3 py-3 text-left text-sm break-words transition hover:bg-[var(--panel-raised)] aria-[current=page]:bg-[var(--highlight)] aria-[current=page]:font-semibold disabled:opacity-60"
            onClick={() => open(thread)}>{thread.title === "New conversation" ? translate("New conversation") : thread.title}</button>
        </li>)}</ul>}
    </nav>
    <details className="shrink-0 rounded-xl border border-[var(--stroke)] bg-[var(--panel)] p-3">
      <summary className="cursor-pointer text-sm font-semibold">{translate("My study memory")}</summary>
      <p className="mt-2 text-xs text-[var(--chat-secondary)]">Only your account can edit this. JARVIS uses it only to personalize your account.</p>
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

  return <div className="jarvis-chat-layout grid gap-4 lg:h-[calc(100dvh-10rem)] lg:min-h-[580px] lg:grid-cols-[17rem_minmax(0,1fr)]">
    <aside aria-label="Conversations and usage" className="hidden min-h-0 rounded-2xl border border-[var(--stroke)] bg-[var(--panel)] p-5 shadow-sm lg:block">{navigation}</aside>
    <div className="flex min-w-0 flex-col gap-3 lg:min-h-0">
      <details className="rounded-2xl border border-[var(--stroke)] bg-[var(--panel)] p-3 shadow-sm lg:hidden">
        <summary className="cursor-pointer font-semibold">{translate("Conversations, usage & memory")}</summary>
        <div className="mt-4 max-h-[60dvh] overflow-y-auto">{navigation}</div>
      </details>
      <dialog open ref={panel} aria-label="Study conversation" onCancel={event => { event.preventDefault(); setPanelExpanded(false); }} className={styles.panel + " jarvis-chat-panel flex h-[min(78dvh,820px)] min-h-[540px] min-w-0 flex-col rounded-2xl border border-[var(--stroke)] bg-[var(--panel)] shadow-[0_18px_45px_rgba(30,51,40,0.08)] lg:h-full lg:min-h-0"}>
        <header className="jarvis-chat-header flex shrink-0 items-center justify-between gap-3 border-b border-[var(--stroke)] bg-[var(--panel)] px-4 py-3 sm:px-6">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-[var(--violet)]"><span className="size-2 rounded-full bg-[var(--violet)]" /> JARVIS AI</p>
            <h2 className="mt-1 truncate text-lg font-semibold sm:text-xl">{selected ? (selected.title === "New conversation" ? translate("New conversation") : selected.title) : translate("Your new conversation")}</h2>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {usage && !usageLoading && !usageError && <span className="hidden rounded-full bg-[var(--highlight)] px-3 py-1 text-xs font-semibold text-[var(--text)] sm:block">{usage.remaining} {"messages left"}</span>}
            <button ref={expandButton} type="button" className={styles.expand} title={screenLabel} aria-label={screenLabel} onClick={() => setPanelExpanded(!expanded)}>
              {expanded ? <Minimize2 size={18} aria-hidden="true" /> : <Maximize2 size={18} aria-hidden="true" />}
              <span>{screenLabel}</span>
            </button>
          </div>
        </header>
        {selected && <details className="shrink-0 border-b border-[var(--stroke)] bg-[var(--panel)] px-4 py-2 text-sm sm:px-6">
          <summary className="cursor-pointer font-medium text-[var(--chat-secondary)]">{translate("Course context, study plans & chat settings")}</summary>
          <div className="grid gap-3 py-3 md:grid-cols-2">
            <StudyContextSummary />
            <ChatPlanStarter />
            <form className="flex flex-col gap-2 rounded-xl bg-[var(--panel-raised)] p-3 md:col-span-2" onSubmit={(event) => { event.preventDefault(); void manage("rename"); }}>
              <label className="text-sm font-medium">{translate("Conversation title")}<input className={field} required maxLength={100} value={title} disabled={controlsLocked} onChange={(event) => setTitle(event.target.value)} /></label>
              <div className="flex items-center gap-4">
                <button type="submit" className="font-semibold text-[var(--violet)] underline disabled:cursor-not-allowed" disabled={controlsLocked || !title.trim() || title.trim() === selected.title}>{translate("Rename")}</button>
                <button type="button" className="text-[var(--chat-danger)] underline disabled:cursor-not-allowed" disabled={controlsLocked} onClick={() => void manage("delete")}>{translate("Delete conversation")}</button>
              </div>
            </form>
          </div>
        </details>}
        {error && !failedPrompt && <p role="alert" className="mx-4 mt-3 shrink-0 rounded-xl border border-[var(--stroke)] bg-[var(--panel-raised)] px-4 py-3 text-sm text-[var(--chat-danger)] sm:mx-6"><UiText value={error}/></p>}
        {needsRefresh && <button type="button" className={button + " mx-4 mt-2 self-start"} disabled={threadsLoading || busy}
          onClick={() => { setThreadsLoading(true); setError(""); setThreadsAttempt(value => value + 1); }}><UiText value="Refresh conversations"/></button>}
        <ol ref={history} role="log" aria-label="Conversation messages" aria-live="polite" aria-relevant="additions" tabIndex={0}
          className="jarvis-chat-history min-h-0 flex-1 space-y-6 overflow-y-auto px-4 py-6 sm:px-6">
          {!selected && <li className="mx-auto flex h-full max-w-md flex-col items-center justify-center text-center">
            <div className="mb-5 flex size-16 items-center justify-center rounded-2xl bg-[var(--highlight)] text-3xl text-[var(--violet)]">✦</div>
            <h3 className="text-2xl font-semibold">{translate("Learn with JARVIS")}</h3>
            <p className="mt-2 text-[var(--chat-secondary)]">{translate("Ask about your courses, prepare for an exam, or work through a difficult concept step by step.")}</p>
            <button type="button" className={button + " mt-6"} disabled={controlsLocked} onClick={() => void manage("create")}>{translate("Start a conversation")}</button>
          </li>}
          {selected && !turns && !turnsError && <li role="status" className="text-center text-sm text-[var(--chat-secondary)]">{translate("Loading conversation…")}</li>}
          {selected && turnsLoading && turns && <li role="status" className="text-center text-sm text-[var(--chat-secondary)]"><UiText value="Loading conversation…"/></li>}
          {selected && turnsError && <li className="text-center"><button type="button" className={button} onClick={() => {
            setTurnsError(false);
            setTurnsLoading(true);
            setFailedPrompt("");
            setTurnsAttempt((value) => value + 1);
          }}><UiText value="Retry loading messages"/></button></li>}
          {selected && turns?.length === 0 && !pendingPrompt && <li className="mx-auto max-w-md py-10 text-center">
            <p className="text-lg font-semibold">{translate("What would you like to study?")}</p>
            <p className="mt-2 text-sm text-[var(--chat-secondary)]">{translate("Try a course question or ask for an exam preparation plan.")}</p>
          </li>}
          {turns?.map((turn) => <li key={turn.id} className="space-y-4">
            <div className="ml-auto w-fit max-w-[92%] rounded-2xl rounded-br-md bg-[#6142c5] px-4 py-3 text-[15px] leading-6 text-white shadow-sm sm:max-w-[78%]">
              <p className="mb-1 text-xs font-semibold text-white"><UiText value="You"/></p>
              <p className="whitespace-pre-wrap break-words">{turn.prompt}</p>
            </div>
            <div ref={newTurnId === turn.id ? newAnswer : undefined} tabIndex={newTurnId === turn.id ? -1 : undefined}
              className="mr-auto max-w-full rounded-2xl rounded-bl-md border border-[var(--stroke)] bg-[var(--panel)] px-4 py-4 shadow-sm sm:max-w-[92%] sm:px-5">
              <p className="mb-3 flex items-center gap-2 text-sm font-bold text-[var(--violet)]"><span className="flex size-7 items-center justify-center rounded-lg bg-[var(--highlight)]">✦</span> JARVIS</p>
              <ChatAnswer text={turn.answer} />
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
              <p className="font-semibold">JARVIS could not answer yet</p>
              <p className="mt-1">{error || "The model connection failed. Your question is still in the box below."}</p>
              <p className="mt-2 text-xs">Your draft is still here. Check the conversation before sending it again.</p>
            </div>
          </li>}
        </ol>
        {selected ? <form className="jarvis-chat-composer shrink-0 space-y-3 border-t px-4 py-3 sm:px-6" onSubmit={ask} aria-busy={busy}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className={"jarvis-pdf-mode " + (coursePdfSearch ? "is-active" : "")}>
              <input className="sr-only" type="checkbox" checked={coursePdfSearch} disabled={busy}
                onChange={(event) => setCoursePdfSearch(event.target.checked)} />
              <span className="jarvis-pdf-icon" aria-hidden="true">PDF</span>
              <span><strong><UiText value={"Course sources"}/></strong><small><UiText value={coursePdfSearch ? "Search PDFs only" : "Use general AI"}/></small></span>
              <span className="jarvis-mode-switch" aria-hidden="true"><i /></span>
            </label>
            {coursePdfSearch && <span className="text-xs text-[var(--chat-secondary)]">Cited pages - no AI message used</span>}
          </div>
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
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="min-w-0 flex-1 text-xs text-[var(--chat-secondary)]">
              {coursePdfSearch ? <>Answers include source pages. <Link href="/resources" className="underline"><UiText value={"View course resources"}/></Link></>
                : <>{translate("Enter to send - Shift + Enter for a new line")}</>}
            </p>
            <button className={button + " jarvis-chat-send min-w-28"} disabled={controlsLocked || memoryBusy || turnsLoading || turnsError || !turns || !draft.trim()}>
              {translate(busy ? "Working…" : coursePdfSearch ? "Search PDFs" : "Send")}
              {!busy && <span aria-hidden="true">↗</span>}
            </button>
          </div>
          <p role="status" className="sr-only">{sendStatus}</p>
        </form> : <p className="shrink-0 border-t border-[var(--stroke)] px-5 py-4 text-center text-sm text-[var(--chat-secondary)]">{translate("Create a conversation to start chatting.")}</p>}
      </dialog>
    </div>
  </div>;
}

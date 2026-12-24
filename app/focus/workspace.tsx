"use client";
import {UiText} from "@/app/components/interface-language";


import {Countdown} from "../components/countdown";
import {useInterfaceCopy} from "../components/interface-language";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { getClient } from "@/lib/browser-supabase";
import { focusSeconds, focusServerTime, readFocusSnapshot, confirmsFocusAction, type FocusSnapshot, type FocusAction, type FocusMode } from "@/lib/focus-timer";

const card = "space-y-3 rounded-xl border border-[#afbeb3] bg-white p-4 sm:p-5";
const button = "rounded jarvis-primary-button px-4 py-2 text-white disabled:opacity-50";
const field = "block w-full rounded border border-[#789181] bg-white p-2";
const historyDate = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Yerevan",
});

export function FocusWorkspace({ courseLabel }: { courseLabel?: string }) {
  const t=useInterfaceCopy();
  const [snapshot, setSnapshot] = useState<FocusSnapshot | null>(null);
  const [mode, setMode] = useState<FocusMode>("focus");
  const [minutes, setMinutes] = useState({ focus: 25, break: 5 });
  const [seconds, setSeconds] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [signIn, setSignIn] = useState(false);
  const inFlight = useRef(false);
  const pendingStart = useRef<string | null>(null);
  const attemptedCompletion = useRef<string | null>(null);
  const clock = useRef({ server: 0, anchor: 0 });
  const needsRefresh = useRef(false);
  const active = snapshot?.active;

  const update = useCallback(async (action: FocusAction, options: Record<string, string | number> = {}) => {
    if (inFlight.current || (action !== "read" && needsRefresh.current)) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      const client = getClient();
      const { data: session, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      if (!session.session) { setSignIn(true); setSnapshot(null); pendingStart.current = null; return; }
      const { data, error: failure, status } = await client.rpc("focus_timer", { p_action: action, ...options }).abortSignal(AbortSignal.timeout(15_000));
      if (failure?.code === "42501" || status === 401 || status === 403) { setSignIn(true); setSnapshot(null); pendingStart.current = null; return; }
      if (failure) throw failure;
      const state = readFocusSnapshot(data);
      if (!state) throw new Error("Invalid focus timer snapshot");
      const confirmed = confirmsFocusAction(state, action, options);
      if (action === "start" || (pendingStart.current && (state.active || state.history.some(item => item.id === pendingStart.current)))) pendingStart.current = null;
      clock.current = { server: Date.parse(state.server_now), anchor: performance.now() };
      setSeconds(state.active ? focusSeconds(state.active, clock.current.server) : 0);
      setSignIn(false);
      needsRefresh.current = !confirmed;
      if (!confirmed) setError("Could not confirm the timer change. Refresh before trying again.");
      if (state.active) setMode(state.active.mode);
      setSnapshot(state);
    } catch {
      needsRefresh.current = true;
      setError(action === "read" ? "Could not sync your focus timer. Try again." : "Could not confirm the timer change. Refresh before trying again.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    const request = window.setTimeout(() => void update("read"), 0);
    const visible = () => { if (document.visibilityState === "visible") void update("read"); };
    document.addEventListener("visibilitychange", visible);
    return () => { window.clearTimeout(request); document.removeEventListener("visibilitychange", visible); };
  }, [update]);

  useEffect(() => {
    if (active?.state !== "running") return;
    const tick = () => setSeconds(focusSeconds(active, focusServerTime(clock.current.server, clock.current.anchor, performance.now())));
    const interval = window.setInterval(tick, 250);
    return () => window.clearInterval(interval);
  }, [active]);

  useEffect(() => {
    if (active?.state === "paused" || seconds > 0) attemptedCompletion.current = null;
    if (active?.state === "running" && seconds === 0 && !busy && !error && attemptedCompletion.current !== active.id) {
      attemptedCompletion.current = active.id;
      void update("read");
    }
  }, [active, seconds, busy, error, update]);

  function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || needsRefresh.current) return;
    const fields = new FormData(event.currentTarget);
    pendingStart.current ??= crypto.randomUUID();
    void update("start", {
      p_id: pendingStart.current, p_mode: mode, p_minutes: minutes[mode],
      p_label: mode === "focus" ? String(fields.get("label") ?? "").trim() : "",
    });
  }

  return (
    <>
      {error && <p role="alert">{t(error)}</p>}
      <section className={card} aria-label="Focus timer">
        <Countdown seconds={active ? seconds : Math.max(0,minutes[mode])*60} total={active ? Math.max(seconds, active.duration_minutes*60) : minutes[mode]*60} label={mode==="focus"?"Focus":"Break"} running={active?.state==="running"}/>
        {signIn && <p><UiText value="Sign in with an active student account."/> <Link href="/account" className="underline"><UiText value="Sign in"/></Link></p>}
        {!signIn && !snapshot && !error && <p role="status"><UiText value="Loading your focus timer…"/></p>}
        {active ? (
          <>
            <p className="font-semibold">{active.mode === "focus" ? t("Focus") : t("Break")} - {active.state === "paused" ? t("Paused") : t("Running")}</p>
            {active.label && <p className="break-words">{active.label}</p>}
            <div className="flex flex-wrap gap-3">
              <button type="button" className={button} disabled={busy || !!error || seconds === 0}
                onClick={() => void update(active.state === "paused" ? "resume" : "pause", { p_id: active.id })}>
                {active.state === "paused" ? t("Resume") : t("Pause")}
              </button>
              <button type="button" className="underline disabled:opacity-50" disabled={busy || !!error || seconds === 0}
                onClick={() => void update("reset", { p_id: active.id })}><UiText value="Reset timer"/></button>
            </div>
          </>
        ) : snapshot && (
          <form className="space-y-3" onSubmit={start} onChange={() => { pendingStart.current = null; }}>
            <label><UiText value="Timer type"/>
              <select className={field} value={mode} disabled={busy || !!error}
                onChange={(event) => setMode(event.target.value as FocusMode)}>
                <option value="focus"><UiText value="Focus"/></option><option value="break"><UiText value="Break"/></option>
              </select>
            </label>
            <label><UiText value="Duration in minutes"/>
              <input className={field} type="number" min={1} max={90} required value={minutes[mode] || ""} disabled={busy || !!error}
                onChange={(event) => setMinutes({ ...minutes, [mode]: Number(event.target.value) })} />
            </label>
            {mode === "focus" && <label><UiText value="Task or study topic (optional)"/>
              <input className={field} name="label" defaultValue={courseLabel} maxLength={120} disabled={busy || !!error} />
            </label>}
            <button className={button} disabled={busy || !!error}>{mode === "focus" ? t("Start focus session") : t("Start break")}</button>
          </form>
        )}
        <button type="button" className="text-sm underline disabled:opacity-50" disabled={busy}
          onClick={() => void update("read")}><UiText value="Refresh timer and history"/></button>
      </section>
      {snapshot && <section className={card}>
        <h2 className="text-xl font-semibold"><UiText value="Focus history"/></h2>
        <p role="status">{snapshot.today_minutes} {t("min today")} - {snapshot.week_minutes} {t("min this week")}</p>
        {snapshot.history.length ? (
          <ul className="space-y-2">{snapshot.history.map((item) => (
            <li key={item.id} className="break-words">
              <strong>{item.label || t("Focus session")}</strong>
              <p className="text-sm">{item.duration_minutes} {"min -"} {historyDate.format(new Date(item.completed_at))} {"Yerevan"}</p>
            </li>
          ))}</ul>
        ) : <p><UiText value="No completed focus sessions yet."/></p>}
      </section>}
    </>
  );
}

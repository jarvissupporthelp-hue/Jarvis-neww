"use client";
import { displayLabel } from "@/lib/display-label";
import { matchesSavedPlan, orderedSavedPlans, studyPlanCounts } from "@/lib/study-plan-directory";
import {UiText, useInterfaceCopy} from "@/app/components/interface-language";


import Link from "next/link";
import { studyPlanHandoffKey, type QuizPlanHandoff, type StudyPlanHandoff } from "@/lib/study-plan-handoff";
import { SchedulePreview } from "./schedule-preview";
import { useEffect, useState, type FormEvent } from "react";
import { getAccessToken, getClient } from "@/lib/browser-supabase";

import { confirmsStudyPlanDraft, isSavedPlanList, isStudyPlanCourseList, savedDraftState,
  type Topic, type Course, type StudyPlanDraft as Draft, type SavedPlan } from "@/lib/study-plan-payloads";

class StudyPlanAccessError extends Error {}
const accessDenied = (status: number, code?: string) => status === 401 || status === 403 || code === "42501";
const bounded = (signal?: AbortSignal) => signal
  ? AbortSignal.any([signal, AbortSignal.timeout(15000)]) : AbortSignal.timeout(15000);

const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const field = "jarvis-professional-field mt-1 block w-full";
const card = "jarvis-console-section space-y-3";
const button = "min-h-11 rounded jarvis-primary-button px-4 py-2 text-white disabled:opacity-50";

function minutesAt(time: string) {
  const [hour, minute] = time.split(":").map(Number);
  return hour * 60 + minute;
}

function PlanDetails({ plan }: { plan: Pick<Draft, "course" | "examDate" | "target" | "minutes" | "start" | "end" | "studyDays" | "topics"> }) {
  const t = useInterfaceCopy();
  return (
    <div className="space-y-2">
      <p><strong>{plan.course}</strong> - <UiText value="Exam date"/>: {plan.examDate}</p>
      <p className="break-words"><strong><UiText value="Goal"/>:</strong> {plan.target}</p>
      <p>{plan.minutes} <UiText value="min per session"/> - {plan.start.slice(0, 5)}–{plan.end.slice(0, 5)} <UiText value="Yerevan time"/></p>
      <p><strong><UiText value="Study days"/>:</strong> {plan.studyDays.map((day) => t(days[day - 1])).join(", ")}</p>
      <ol className="list-decimal space-y-1 pl-5">{plan.topics.map((topic, index) => (
        <li key={index} className="break-words">{topic.name} - <UiText value="Confidence"/> {topic.confidence}/5</li>
      ))}</ol>
    </div>
  );
}

async function readPlans(signal?: AbortSignal) {
  const query = getClient().from("study_plans").select(
    "id,offering_id,course_name,exam_date,target_outcome,session_minutes,study_start,study_end,study_days,study_plan_topics(position,name,confidence),study_sessions(id,completed_at)",
  ).order("created_at", { ascending: false });
  const result = await query.abortSignal(bounded(signal));
  if (accessDenied(result.status, result.error?.code)) throw new StudyPlanAccessError();
  if (result.error || !isSavedPlanList(result.data)) throw new Error("Invalid saved plans");
  return result.data;
}

export function StudyPlanWorkspace() {
  const t = useInterfaceCopy();
  const [planQuery, setPlanQuery] = useState("");
  const [planFilter, setPlanFilter] = useState("all");
  const [courses, setCourses] = useState<Course[] | null>(null);
  const [plans, setPlans] = useState<SavedPlan[]>([]);
  const [topics, setTopics] = useState<Topic[]>([{ name: "", confidence: 3 }]);
  const [prefill, setPrefill] = useState<StudyPlanHandoff | null>(null);
  const [quizFeedback, setQuizFeedback] = useState<QuizPlanHandoff | null>(null);
  const [revisionSource, setRevisionSource] = useState<SavedPlan | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [showForm, setShowForm] = useState(true);
  const [busy, setBusy] = useState(false);
  const [uncertainDraft, setUncertainDraft] = useState(false);
  const [retryBlocked, setRetryBlocked] = useState(false);
  const [summaryStale, setSummaryStale] = useState(false);
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [revision, setRevision] = useState(0);
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Yerevan", dateStyle: "short" }).format(new Date());

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const token = await getAccessToken();
        if (!token) { if (!controller.signal.aborted) setNeedsSignIn(true); return; }
        const response = await fetch("/api/dashboard", {
          headers: { Authorization: `Bearer ${token}` }, signal: bounded(controller.signal),
        });
        if (response.status === 401 || response.status === 403) {
          if (!controller.signal.aborted) setNeedsSignIn(true);
          return;
        }
        if (!response.ok) throw new Error();
        const [dashboard, saved] = await Promise.all([response.json(), readPlans(controller.signal)]);
        if (!isStudyPlanCourseList(dashboard?.courses)) throw new Error("Invalid courses");
        if (controller.signal.aborted) return;
        try {
          const handoff = sessionStorage.getItem(studyPlanHandoffKey);
          if (handoff) {
            const suggested: StudyPlanHandoff | QuizPlanHandoff = JSON.parse(handoff);
            sessionStorage.removeItem(studyPlanHandoffKey);
            if ("kind" in suggested) {
              if (suggested.kind === "quiz" && dashboard.courses.some((course: Course) => course.id === suggested.offeringId)
                && Array.isArray(suggested.topics) && suggested.topics.length > 0 && suggested.topics.length <= 10
                && suggested.topics.every((name) => typeof name === "string" && name.trim() && name.length <= 120)) {
                setQuizFeedback(suggested);
                setTopics(suggested.topics.map((name) => ({ name, confidence: 2 })));
              }
            } else {
              setPrefill(suggested);
              setTopics([{ name: suggested.topic, confidence: 3 }]);
            }
          }
        } catch {
          // The standard form still works when browser storage is unavailable.
        }
        setCourses(dashboard.courses);
        setPlans(saved);
      } catch (error) {
        if (!controller.signal.aborted) {
          if (error instanceof StudyPlanAccessError) setNeedsSignIn(true);
          else setError("Could not load your study plans.");
        }
      }
    })();
    return () => controller.abort();
  }, [loadAttempt]);

  useEffect(() => {
    if (!showForm) document.getElementById("study-plan-preview-heading")?.focus();
  }, [showForm]);

  useEffect(() => {
    if (courses && window.location.hash === "#saved-plans") {
      document.getElementById("saved-plans")?.scrollIntoView();
    }
  }, [courses]);

  function clearAccess() {
    setCourses(null);
    setPlans([]);
    setDraft(null);
    setTopics([{ name: "", confidence: 3 }]);
    setPrefill(null);
    setQuizFeedback(null);
    setRevisionSource(null);
    setNeedsSignIn(true);
  }

  function finishDraft() {
    setDraft(null);
    setUncertainDraft(false);
    setRetryBlocked(false);
    setPrefill(null);
    setQuizFeedback(null);
    setRevisionSource(null);
    setTopics([{ name: "", confidence: 3 }]);
    setRevision(value => value + 1);
    setShowForm(true);
    setError("");
    setMessage("Study plan draft saved.");
  }

  async function refreshPlans() {
    setError("");
    try {
      const saved = await readPlans();
      setPlans(saved);
      setSummaryStale(false);
      if (draft && uncertainDraft) {
        const state = savedDraftState(saved, draft);
        if (state === "match") finishDraft();
        else {
          setRetryBlocked(state === "different");
          setError(state === "different"
            ? "The saved plan differs from your draft. Refresh to verify it."
            : "Draft not found yet. You can retry saving the same draft.");
        }
      }
    } catch (error) {
      if (error instanceof StudyPlanAccessError) clearAccess();
      else {
        setSummaryStale(true);
        setError("Could not load your saved plans. Please retry.");
      }
    }
  }

  async function refreshDraft() {
    if (busy) return;
    setBusy(true);
    try { await refreshPlans(); }
    finally { setBusy(false); }
  }

  function reviseFromQuiz(plan: SavedPlan) {
    if (!quizFeedback || busy || uncertainDraft) return;
    const practice = quizFeedback.topics.map((name) => ({ name, confidence: 2 }));
    const practiceNames = new Set(practice.map((topic) => topic.name.trim().toLowerCase()));
    const otherTopics = [...plan.study_plan_topics].sort((a, b) => a.position - b.position)
      .filter((topic) => !practiceNames.has(topic.name.trim().toLowerCase()))
      .map(({ name, confidence }) => ({ name, confidence }));
    setTopics([...practice, ...otherTopics]);
    setRevisionSource(plan);
    setRevision((value) => value + 1);
    setDraft(null);
    setShowForm(true);
    setError("");
    setMessage("");
    requestAnimationFrame(() => document.getElementById("study-plan-form-heading")?.focus());
  }

  function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || uncertainDraft || summaryStale) return;
    setError("");
    setMessage("");
    const values = new FormData(event.currentTarget);
    const course = courses?.find((item) => item.id === values.get("course"));
    const examDate = String(values.get("examDate"));
    const start = String(values.get("start"));
    const end = String(values.get("end"));
    const minutes = Number(values.get("minutes"));
    const studyDays = values.getAll("studyDays").map(Number);
    const target = String(values.get("target")).trim();
    const cleanTopics = topics.map((topic) => ({ ...topic, name: topic.name.trim() }));
    if (cleanTopics.length > 10) {
      setError("Keep at most ten topics in your revised draft.");
      return;
    }
    if (!course || examDate < today || !target || !studyDays.length || cleanTopics.some((topic) => !topic.name)
      || minutesAt(end) - minutesAt(start) < minutes) {
      setError("Choose an enrolled course, an upcoming exam, study days, and a study window long enough for your session. Fill in the goal and topic names.");
      return;
    }
    setDraft({ id: crypto.randomUUID(), offeringId: course.id, course: course.name, examDate, target, minutes, start, end, studyDays, topics: cleanTopics });
    setShowForm(false);
  }

  async function save() {
    if (!draft || busy || retryBlocked || summaryStale) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await getClient().rpc("save_study_plan_draft", { p_plan: draft }).abortSignal(bounded());
      if (accessDenied(result.status, result.error?.code)) { clearAccess(); return; }
      if (!uncertainDraft && result.error && (result.error.code?.startsWith("22") || ["23502", "23514"].includes(result.error.code))) {
        setError("Could not save the draft. Your preview is still here.");
        return;
      }
      if (result.error || !confirmsStudyPlanDraft(result.data, draft.id)) throw new Error("Unverified draft");
      const saved = await readPlans();
      setPlans(saved);
      setSummaryStale(false);
      if (savedDraftState(saved, draft) !== "match") throw new Error("Draft not verified in saved list");
      finishDraft();
    } catch (error) {
      if (error instanceof StudyPlanAccessError) clearAccess();
      else {
        setUncertainDraft(true);
        setRetryBlocked(true);
        setSummaryStale(true);
        setError("Could not confirm the draft. Refresh saved plans before retrying.");
      }
    } finally {
      setBusy(false);
    }
  }

  if (needsSignIn) return <p><UiText value="Sign in with an active student account."/> <Link className="underline" href="/account"><UiText value="Sign in"/></Link></p>;
  if (!courses) return error ? (
    <div className="space-y-2">
      <p role="alert"><UiText value={error}/></p>
      <button type="button" className={button} onClick={() => {
        setError("");
        setLoadAttempt((value) => value + 1);
      }}><UiText value="Retry loading study plans"/></button>
    </div>
  ) : <p role="status"><UiText value={"Loading your study plans…"}/></p>;

  const counts = studyPlanCounts(plans,today);
  const matches = (plan: SavedPlan) => matchesSavedPlan(plan,planQuery,planFilter,today);
  const sortedPlans = orderedSavedPlans(plans,today);
  return (
    <div className="space-y-4">
      <div className="jarvis-portal-metrics">
        {([["Saved study plans",counts.plans],["Upcoming plans",counts.upcoming],["Study sessions",counts.sessions],["Sessions completed",counts.completed]] as const).map(([label,count])=><div className="jarvis-console-metric" key={label}><span>{t(label)}</span><strong>{count}</strong></div>)}
      </div>
      {summaryStale&&<p className="jarvis-status-warning rounded-lg p-3 text-sm"><UiText value="Showing the last loaded plans. Refresh before making changes."/></p>}
      <div className="jarvis-study-layout">
      <div className="space-y-3 min-w-0">
      {!courses.length && <p className={card}>You need an enrolled course before creating a plan.</p>}
      {courses.length > 0 && (
        <form key={revision} hidden={!showForm} className={`${card} jarvis-professional-tab`} onSubmit={preview}>
          <div className="jarvis-portal-heading"><div><h2 id="study-plan-form-heading" tabIndex={-1}><UiText value={revisionSource ? "Revised study plan draft" : "New study plan"}/></h2><p><UiText value="Set a goal, choose your availability, then preview before saving."/></p></div></div>
          {quizFeedback && <p className="text-sm">Quiz feedback prefilled the topics that need practice. Review their confidence ratings before saving.</p>}
          {revisionSource && <p className="text-sm">This draft is a copy. Your existing sessions and progress stay with the original plan.</p>}
          {topics.length > 10 && <p role="status">Remove topics until ten or fewer remain.</p>}
          <div className="jarvis-study-fields">
          <label className="block"><UiText value="Course"/>
            <select name="course" defaultValue={quizFeedback?.offeringId ?? (prefill && courses.length === 1 ? courses[0].id : "")} required className={field}>
              <option value="" disabled>{t("Choose course")}</option>
              {courses.map((course) => <option key={course.id} value={course.id}>{course.name} - {displayLabel(course.semester)}</option>)}
            </select>
          </label>
          <label className="block"><UiText value="Exam date"/><input className={field} name="examDate" type="date" min={today} defaultValue={revisionSource?.exam_date ?? prefill?.examDate} required /></label>
          <label className="block"><UiText value={"Target outcome"}/><input className={field} name="target" maxLength={240} defaultValue={revisionSource?.target_outcome} required /></label>
          <label className="block"><UiText value="Session duration in minutes"/><input className={field} name="minutes" type="number" min={15} max={180} defaultValue={revisionSource?.session_minutes ?? prefill?.minutes ?? 45} required /></label>
          </div>
          <fieldset className="jarvis-study-fields jarvis-study-step">
            <legend className="font-semibold"><UiText value="Daily study window (Yerevan time)"/></legend>
            <label className="block"><UiText value="Available from"/><input className={field} name="start" type="time" defaultValue={revisionSource?.study_start.slice(0, 5) ?? "17:00"} required /></label>
            <label className="block"><UiText value="Available until"/><input className={field} name="end" type="time" defaultValue={revisionSource?.study_end.slice(0, 5) ?? "20:00"} required /></label>
          </fieldset>
          <fieldset className="jarvis-study-step flex flex-wrap gap-2">
            <legend className="font-semibold"><UiText value="Available days"/></legend>
            {days.map((day, index) => (
              <label key={day} className="jarvis-study-day"><input name="studyDays" type="checkbox" value={index + 1} defaultChecked={revisionSource?.study_days.includes(index + 1) ?? true} />{t(day)}</label>
            ))}
          </fieldset>
          <fieldset className="jarvis-study-step space-y-2">
            <legend className="font-semibold"><UiText value="Topics and current confidence"/></legend>
            {topics.map((topic, index) => (
              <div key={index} className="jarvis-study-topic">
                <label><UiText value="Topic"/> {index + 1}<input className={field} maxLength={120} required value={topic.name}
                  onChange={(event) => setTopics((items) => items.map((item, i) => i === index ? { ...item, name: event.target.value } : item))} /></label>
                <label><UiText value="Confidence"/>
                  <select className={field} value={topic.confidence}
                    onChange={(event) => setTopics((items) => items.map((item, i) => i === index ? { ...item, confidence: Number(event.target.value) } : item))}>
                    <option value={1}>1 - {t("Very low")}</option><option value={2}>2 - {t("Low")}</option><option value={3}>3 - {t("Medium")}</option>
                    <option value={4}>4 - {t("High")}</option><option value={5}>5 - {t("Very high")}</option>
                  </select>
                </label>
                {topics.length > 1 && <button type="button" className="self-end ui-action-secondary" onClick={() => setTopics((items) => items.filter((_, i) => i !== index))}><UiText value="Remove topic"/> {index + 1}</button>}
              </div>
            ))}
            <button type="button" className="underline" disabled={topics.length >= 10} onClick={() => setTopics((items) => [...items, { name: "", confidence: 3 }])}><UiText value="Add another topic"/></button>
          </fieldset>
          <button className={button} disabled={busy || summaryStale}><UiText value={"Preview study plan"}/></button>
        </form>
      )}
      {!showForm && draft && (
        <section className={card} aria-label="Draft preview">
          <div className="jarvis-portal-heading"><div><h2 id="study-plan-preview-heading" tabIndex={-1}><UiText value="Review your study plan"/></h2></div></div>
          <PlanDetails plan={draft} />
          <div className="flex flex-wrap gap-3">
            <button type="button" className={button} disabled={busy || retryBlocked || summaryStale} onClick={() => void save()}><UiText value={busy ? "Saving…" : "Save draft"}/></button>
            <button type="button" className="underline" disabled={busy || uncertainDraft} onClick={() => { setShowForm(true); setError(""); requestAnimationFrame(() => document.getElementById("study-plan-form-heading")?.focus()); }}><UiText value="Edit inputs"/></button>
          </div>
        </section>
      )}
      {error && <p role="alert"><UiText value={error}/></p>}
      {message && <p role="status"><UiText value={message}/></p>}
      </div>
      <section id="saved-plans" className={card}>
        <div className="jarvis-portal-heading"><div><h2><UiText value="Saved study plans"/></h2><p><UiText value="Open a plan to view details, generate or manage sessions."/></p></div></div>
        <div className="jarvis-portal-filters">
          <label><UiText value="Search study plans"/><input type="search" value={planQuery} onChange={e=>setPlanQuery(e.target.value)}/></label>
          <label><UiText value="Status"/><select value={planFilter} onChange={e=>setPlanFilter(e.target.value)}><option value="all">{t("All")}</option><option value="upcoming">{t("Upcoming")}</option><option value="past">{t("Past")}</option><option value="draft">{t("No sessions yet")}</option></select></label>
          {(planQuery||planFilter!=="all")&&<button type="button" className="ui-action-secondary" onClick={()=>{setPlanQuery("");setPlanFilter("all");}}><UiText value="Clear filters"/></button>}
        </div>
        <p role="status" className="jarvis-portal-count">{plans.filter(matches).length} / {plans.length} <UiText value="Saved study plans"/></p>
        {(summaryStale || uncertainDraft) && <button type="button" className={button} disabled={busy}
          onClick={() => void refreshDraft()}><UiText value={busy ? "Refreshing saved plans…" : "Refresh saved plans"}/></button>}
        {plans.length === 0 && !summaryStale && <p><UiText value="No study plans saved yet."/></p>}
        {plans.length>0&&!plans.some(matches)&&<p className="jarvis-portal-empty"><UiText value="No study plans match your filters."/></p>}
        {sortedPlans.map((plan) => (
          <details key={plan.id} hidden={!matches(plan)} className="jarvis-professional-tab jarvis-study-plan">
            <summary className="cursor-pointer break-words py-2">
              <span className="font-semibold">{plan.course_name}</span>
              <span className="block text-xs text-[var(--muted)] mt-1"><UiText value="Exam date"/>: <time dateTime={plan.exam_date}>{plan.exam_date}</time> - {t(plan.exam_date>=today?"Upcoming":"Past")}</span>
              <span className="block text-xs text-[var(--muted)] mt-1">{plan.study_sessions.length? <>{plan.study_sessions.filter(session=>session.completed_at).length}/{plan.study_sessions.length} <UiText value="Sessions completed"/></>:<UiText value="No sessions yet"/>}</span>
              {plan.study_sessions.length>0&&<progress className="jarvis-study-progress" aria-label={t("Sessions completed")} max={plan.study_sessions.length} value={plan.study_sessions.filter(session=>session.completed_at).length}/>}
            </summary>
            <div className="mt-2"><PlanDetails plan={{
              course: plan.course_name, examDate: plan.exam_date, target: plan.target_outcome,
              minutes: plan.session_minutes, start: plan.study_start, end: plan.study_end,
              studyDays: plan.study_days, topics: [...plan.study_plan_topics].sort((a, b) => a.position - b.position),
            }} /></div>
            {quizFeedback?.offeringId === plan.offering_id && plan.exam_date >= today && (
              <button type="button" className="mt-2 font-semibold underline" disabled={busy || uncertainDraft || summaryStale}
                onClick={() => reviseFromQuiz(plan)}>Revise a copy using quiz feedback</button>
            )}
            <SchedulePreview planId={plan.id} hasSessions={plan.study_sessions.length > 0}
              practiceTopics={quizFeedback?.offeringId === plan.offering_id ? quizFeedback.topics : undefined}
              refreshPlans={refreshPlans} />
          </details>
        ))}
      </section>
      </div>
    </div>
  );
}

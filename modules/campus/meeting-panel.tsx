"use client";
import {UiText, useInterfaceCopy} from "@/app/components/interface-language";


import { useEffect, useState, type FormEvent } from "react";
import { lessonPeriods } from "./lesson-periods";
import Link from "next/link";
import { computerScienceTimetable } from "@/modules/academics/demo";
import { getClient } from "@/lib/browser-supabase";

import { confirmsMeetingAck, confirmsMeetingAction, meetingDateBounds, meetingStart, readMeetingData, type MeetingData } from "./meeting-payloads";

const field = "block w-full rounded-lg border border-slate-300 p-2";
const button = "rounded-lg bg-[#1e3328] px-4 py-2 font-medium text-white disabled:opacity-50";
const displayTime = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Yerevan", dateStyle: "medium", timeStyle: "short" });

const timetableLecturers = new Map(
  computerScienceTimetable.flatMap(({ lecturer, title }) => lecturer ? [[lecturer, title] as const] : []),
);
// The previous timetable sheet lists the Computer Architecture lecturer.
timetableLecturers.set("Armelle Bonenfant", "Computer Architecture");
const normalizeName = (name: string) => name.normalize("NFKD").replace(/\p{M}/gu, "").trim().toLowerCase().replace(/\s+/g, " ");

class MeetingGuestError extends Error {}
class MeetingInputError extends Error {}
async function load(payload?: Record<string, unknown>) {
  const {data:{session},error} = await getClient().auth.getSession();
  if (error) throw error;
  if (!session) throw new MeetingGuestError();
  const response = await fetch("/api/campus/meetings", {
    method: payload ? "POST" : "GET",
    headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
    body: payload ? JSON.stringify(payload) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    if (response.status===400 || response.status===413) {
      const result=await response.json().catch(()=>null);
      if (typeof result?.error==="string" && result.error.length<=500) throw new MeetingInputError(result.error);
    }
    throw new Error();
  }
  const result: unknown = await response.json();
  return result;
}

export function MeetingPanel() {
  const t=useInterfaceCopy();
  const [data, setData] = useState<MeetingData>();
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [loading,setLoading]=useState(true);
  const [failed,setFailed]=useState(false);
  const [guest,setGuest]=useState(false);
  const [needsRefresh,setNeedsRefresh]=useState(false);
  const [attempt,setAttempt]=useState(0);
  const [now,setNow]=useState(()=>Date.now());
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),60_000);return()=>clearInterval(timer);},[]);
  useEffect(() => {
    let alive = true;
    load().then((result) => {
      const updated=readMeetingData(result);
      if (!updated) throw new Error();
      if (alive) {
        setData(updated);setNow(Date.now());setMessage("");setFailed(false);setNeedsRefresh(false);setGuest(false);
      }
    }).catch((error) => {
      if (!alive) return;
      if (error instanceof MeetingGuestError) {
        setData(undefined);setGuest(true);setNeedsRefresh(false);setMessage("Sign in to request a meeting.");
      } else {
        setMessage("Could not load meeting requests. Please retry.");setFailed(true);setNeedsRefresh(true);
      }
    }).finally(()=>{if(alive)setLoading(false)});
    return () => { alive = false; };
  }, [attempt]);
  function retry(){
    setLoading(true);setFailed(false);setMessage("");setAttempt(value=>value+1);
  }
  async function save(payload: Record<string, unknown>) {
    if (!data||pending||loading||needsRefresh) return false;
    setPending(true);
    setFailed(false);
    setMessage("");
    try {
      if (!confirmsMeetingAck(await load(payload))) throw new Error();
      const updated=readMeetingData(await load());
      if (!updated||!confirmsMeetingAction(data,updated,payload)) throw new Error();
      setData(updated);
      setMessage(payload.action === "request" ? "Meeting request sent." : "Meeting updated.");
      return true;
    } catch (error) {
      setFailed(true);
      if(error instanceof MeetingInputError) setMessage(error.message);
      else {
        setNeedsRefresh(true);
        setMessage(error instanceof MeetingGuestError ? "Sign in to request a meeting." : "Could not confirm this meeting update. Refresh before trying again.");
      }
      return false;
    } finally {
      setPending(false);
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const startAt = meetingStart(values.get("date"),values.get("period"));
    const participants=values.getAll("participants");
    if(!startAt||participants.length>8){
      setFailed(true);
      setMessage(!startAt?"Choose a future lesson period within 90 days.":"Choose up to eight classmates.");
      return;
    }
    const question = String(values.get("agenda") ?? "").trim();
    const context = String(values.get("context") ?? "").trim();
    const agenda = context ? question + "\n\nAdditional context: " + context : question;
    void save({ action: "request", lecturerId: values.get("lecturerId"), topic: values.get("topic"),
      agenda, startAt, participants })
      .then((saved) => { if (saved) form.reset(); });
  }
  const blocked=pending||loading||needsRefresh;
  const bounds=meetingDateBounds(now);
  const lecturers = data?.people.filter(({ role }) => role === "lecturer") ?? [];
  const lecturerByName = new Map(lecturers.map((person) => [normalizeName(person.name), person]));
  const timetableNames = new Set([...timetableLecturers.keys()].map(normalizeName));
  const otherLecturers = lecturers.filter(({ name }) => !timetableNames.has(normalizeName(name)));
  const students = data?.people.filter(({ role, id }) => role === "student" && id !== data.viewer) ?? [];
  const name = (id: string, fallback: string) => data?.people.find((person) => person.id === id)?.name ?? fallback;
  return <section className="space-y-5">
    <div><h2 className="text-xl font-semibold">Academic meetings</h2><p className="text-[var(--muted)]"><UiText value="Book one 80-minute lesson period with a lecturer."/></p></div>
    {message && <p role={failed?"alert":"status"} className="rounded-lg bg-slate-100 p-3">{t(message)} {message.startsWith("Sign in") && <Link href="/account" className="underline"><UiText value="Open account"/></Link>}</p>}
    {loading && <p role="status">{t("Loading meeting requests…")}</p>}
    {!guest && needsRefresh && !loading && <button type="button" className="ui-action-secondary min-h-11" onClick={retry}>{t(data?"Refresh meetings":"Retry")}</button>}
    {data?.role === "student" && <form className="grid gap-4 rounded-xl border bg-white p-5 sm:grid-cols-2" onSubmit={submit}>
      <h3 className="text-lg font-semibold sm:col-span-2">Request a meeting</h3>
      <label><UiText value="Lecturer"/> <select required disabled={pending} name="lecturerId" className={field}>
        <option value="">Choose a lecturer</option>
        <optgroup label="From your timetable">
          {[...timetableLecturers].map(([name, course]) => {
            const account = lecturerByName.get(normalizeName(name));
            return <option key={name} value={account?.id ?? ""} disabled={!account}>
              {name} - {course}{!account && " (account unavailable)"}
            </option>;
          })}
        </optgroup>
        {otherLecturers.length > 0 && <optgroup label="Other lecturers">
          {otherLecturers.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </optgroup>}
      </select></label>
      <label><UiText value="Meeting date (Yerevan)"/> <input required disabled={pending} name="date" type="date" min={bounds.min} max={bounds.max} className={field} /></label>
      <label><UiText value="Class period"/> <select required disabled={pending} name="period" className={field} defaultValue="">
        <option value="" disabled>—</option>
        {lessonPeriods.map(period => <option key={period.start} value={period.start}>{period.label}</option>)}
      </select></label>
      <label className="sm:col-span-2"><UiText value="Topic"/> <input required disabled={pending} maxLength={100} name="topic" className={field} placeholder="e.g. Questions about the Networks assignment" /></label>
      <label className="sm:col-span-2">Question or agenda <textarea required disabled={pending} maxLength={700} name="agenda" className={field} rows={3} placeholder="What would you like to discuss?" /></label>
      <label className="sm:col-span-2">Additional context (optional) <textarea disabled={pending} maxLength={275} name="context" className={field} rows={2} placeholder="Course, assignment, deadline, or what you have already tried" /></label>
      {students.length > 0 && <fieldset className="space-y-2 sm:col-span-2"><legend>Invite classmates (optional)</legend>
        {students.map((person) => <label key={person.id} className="mr-4 inline-flex items-center gap-2"><input type="checkbox" disabled={pending} name="participants" value={person.id} />{person.name}</label>)}
      </fieldset>}
      <button className={`${button} w-fit`} disabled={blocked || !lecturers.length}><UiText value={pending ? "Sending…" : "Send request"}/></button>
      {data && !lecturers.length && <p>No active lecturers are available in the directory.</p>}
    </form>}
    {data && <div className="space-y-3"><h3 className="font-semibold"><UiText value={data.role === "lecturer" ? "Incoming requests" : "My meetings"}/></h3>
      {!data.meetings.length && <p>No meetings yet.</p>}
      {data.meetings.map((meeting) => <article key={meeting.id} className="space-y-2 rounded-xl border bg-white p-4">
        <h4 className="font-semibold">{meeting.topic} <span className="rounded bg-slate-100 px-2 py-1 text-sm capitalize">{meeting.status}</span></h4>
        <p className="text-sm">{displayTime.formatRange(new Date(meeting.startAt), new Date(Date.parse(meeting.startAt) + meeting.durationMinutes * 60_000))} - {data.role === "lecturer" ? name(meeting.studentId, "Student") : name(meeting.lecturerId, "Lecturer")}</p>
        <p className="whitespace-pre-wrap break-words">{meeting.agenda}</p>
        {meeting.response && <p className="whitespace-pre-wrap break-words text-sm">{"Lecturer reply:"} {meeting.response}</p>}
        {data.role === "lecturer" && meeting.status === "pending" && Date.parse(meeting.startAt)>now && <form className="space-y-2" onSubmit={(event) => {
          event.preventDefault();
          const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
          void save({ action: submitter?.value, id: meeting.id, response: new FormData(event.currentTarget).get("response") });
        }}>
          <label>Reply or meeting location <textarea name="response" disabled={pending} className={field} maxLength={1000} /></label>
          <div className="flex gap-2"><button className={button} value="accept" disabled={blocked}>Accept</button>
            <button className="rounded-lg border px-4 py-2" value="decline" disabled={blocked}>Decline</button></div>
        </form>}
        {meeting.studentId === data.viewer && ["pending", "accepted"].includes(meeting.status) && Date.parse(meeting.startAt)>now && <button className="rounded-lg border px-4 py-2" disabled={blocked} onClick={() => void save({ action: "cancel", id: meeting.id })}>Cancel request</button>}
      </article>)}
    </div>}
  </section>;
}

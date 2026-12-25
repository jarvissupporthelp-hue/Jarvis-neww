"use client";
import {useInterfaceCopy,InterfaceLanguage} from "@/app/components/interface-language";


import { useContext,useEffect, useState, type FormEvent } from "react";
import { lessonPeriods } from "./lesson-periods";
import Link from "next/link";
import { CalendarDays, ClipboardList } from "lucide-react";
import {filterCampusMeetings} from "./directory";
import {teachingMatches} from "@/lib/teaching-workspace";
import { getClient } from "@/lib/browser-supabase";

import { confirmsMeetingAck, confirmsMeetingAction, meetingDateBounds, meetingStart, readMeetingData, type MeetingData } from "./meeting-payloads";

const field="jarvis-campus-input";
const button="jarvis-primary-button min-h-11";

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
  const t=useInterfaceCopy(), locale=useContext(InterfaceLanguage);
  const displayTime=new Intl.DateTimeFormat(locale,{timeZone:"Asia/Yerevan",dateStyle:"medium",timeStyle:"short"});
  const [search,setSearch]=useState("");
  const [statusFilter,setStatusFilter]=useState("");
  const [classmateSearch,setClassmateSearch]=useState("");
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
      .then((saved) => { if (saved) { form.reset(); setClassmateSearch(""); } });
  }
  const blocked=pending||loading||needsRefresh;
  const bounds=meetingDateBounds(now);
  const lecturers = data?.people.filter(({ role }) => role === "lecturer") ?? [];
  const directory=[...lecturers].sort((a,b)=>a.name.localeCompare(b.name,locale));
  const students = data?.people.filter(({ role, id }) => role === "student" && id !== data.viewer) ?? [];
  const name = (id: string, fallback: string) => data?.people.find((person) => person.id === id)?.name ?? t(fallback);
  const filtered=filterCampusMeetings(data?.meetings??[],data?.people??[],search,statusFilter,now);
  const meetingStatus={pending:"Pending",accepted:"Accepted",declined:"Declined",cancelled:"Cancelled"} as const;
  const pendingCount=data?.meetings.filter(m=>m.status==="pending"&&Date.parse(m.startAt)>now).length??0;
  const acceptedCount=data?.meetings.filter(m=>m.status==="accepted"&&Date.parse(m.startAt)>now).length??0;
  return <section className="space-y-5" aria-label={t("Academic meetings")}>
    <div className="jarvis-portal-heading"><div><h2>{t("Academic meetings")}</h2><p>{t("Book one 80-minute lesson period with a lecturer.")}</p></div><span className="jarvis-role-chip"><CalendarDays size={15}/>{t("Yerevan time")}</span></div>
    {message&&<p role={failed?"alert":"status"} className="jarvis-portal-empty">{t(message)} {message.startsWith("Sign in")&&<Link href="/account" className="underline">{t("Open account")}</Link>}</p>}
    {loading&&<p role="status">{t("Loading meeting requests…")}</p>}
    {!guest&&needsRefresh&&!loading&&<button type="button" className="ui-action-secondary min-h-11" onClick={retry}>{t(data?"Refresh meetings":"Retry")}</button>}
    {data&&<div className="jarvis-portal-metrics">{[["My meetings",data.meetings.length],["Pending upcoming",pendingCount],["Accepted upcoming",acceptedCount]].map(([label,value])=><div className="jarvis-console-metric" key={label}><span>{t(String(label))}</span><strong>{value}</strong></div>)}</div>}
    <div className={`jarvis-campus-meeting-grid${data?.role==="student"?" has-request":""}`}>
    {data?.role==="student"&&<section className="jarvis-console-section jarvis-campus-panel"><div className="jarvis-portal-heading"><div><h2>{t("Request a meeting")}</h2><p>{t("Choose an active lecturer and a future lesson period.")}</p></div></div>
    <form className="jarvis-campus-form-grid" onSubmit={submit}>
      <label className="jarvis-campus-form-wide">{t("Lecturer")}<select required disabled={pending} name="lecturerId" className={field}><option value="">{t("Choose a lecturer")}</option>{directory.map(({id,name})=><option key={id} value={id}>{name}</option>)}</select></label>
      <label>{t("Meeting date (Yerevan)")}<input required disabled={pending} name="date" type="date" min={bounds.min} max={bounds.max} className={field}/></label>
      <label>{t("Class period")}<select required disabled={pending} name="period" className={field} defaultValue=""><option value="" disabled>—</option>{lessonPeriods.map(period=><option key={period.start} value={period.start}>{period.label}</option>)}</select></label>
      <label className="jarvis-campus-form-wide">{t("Topic")}<input required disabled={pending} maxLength={100} name="topic" className={field}/></label>
      <label className="jarvis-campus-form-wide">{t("Question or agenda")}<textarea required disabled={pending} maxLength={700} name="agenda" className={field} rows={3}/></label>
      <label className="jarvis-campus-form-wide">{t("Additional context (optional)")}<textarea disabled={pending} maxLength={275} name="context" className={field} rows={2}/></label>
      {students.length>0&&<fieldset className="jarvis-campus-form-wide jarvis-campus-classmate-box"><legend>{t("Invite classmates (optional)")}</legend><label>{t("Search classmates")}<input type="search" className={field} value={classmateSearch} onChange={e=>setClassmateSearch(e.target.value)}/></label><div className="jarvis-campus-classmates">{students.map(person=><label key={person.id} className="jarvis-campus-check" hidden={!teachingMatches(classmateSearch,person.name)}><input type="checkbox" disabled={pending} name="participants" value={person.id}/>{person.name}</label>)}</div><p className="text-xs text-[var(--muted)]">{t("Choose up to eight classmates.")}</p></fieldset>}
      <button className={`${button} justify-self-start`} disabled={blocked||!lecturers.length}>{t(pending?"Sending…":"Send request")}</button>
      {!lecturers.length&&<p>{t("No active lecturers are available in the directory.")}</p>}
    </form></section>}
    {data&&<section className="jarvis-console-section jarvis-campus-panel"><div className="jarvis-portal-heading"><div><h2>{t(data.role==="lecturer"?"Incoming requests":"My meetings")}</h2><p>{t("Review requests, replies and scheduled meetings.")}</p></div><ClipboardList size={20}/></div>
      <div className="jarvis-portal-filters"><label>{t("Search meetings")}<input type="search" value={search} onChange={e=>setSearch(e.target.value)}/></label><label>{t("Status")}<select value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="">{t("All statuses")}</option>{Object.entries(meetingStatus).map(([value,label])=><option value={value} key={value}>{t(label)}</option>)}</select></label></div>
      <p role="status" className="jarvis-portal-count">{filtered.upcoming.length+filtered.history.length} / {data.meetings.length}</p>
      {!data.meetings.length?<p className="jarvis-portal-empty">{t("No meetings yet.")}</p>:!filtered.upcoming.length&&!filtered.history.length?<p className="jarvis-portal-empty">{t("No meetings match the filters.")}</p>:([ ["Upcoming meetings",filtered.upcoming],["Meeting history",filtered.history] ] as const).map(([label,meetings])=>meetings.length>0&&<div className="jarvis-campus-meeting-group" key={label}><h3>{t(label)} <span>{meetings.length}</span></h3>{meetings.map(meeting=><article key={meeting.id} className="jarvis-campus-meeting-card">
        <header><div><h4>{meeting.topic}</h4><p>{data.role==="lecturer"?name(meeting.studentId,"Student"):name(meeting.lecturerId,"Lecturer")}</p><time dateTime={meeting.startAt}>{displayTime.formatRange(new Date(meeting.startAt),new Date(Date.parse(meeting.startAt)+meeting.durationMinutes*60_000))}</time></div><span className="jarvis-campus-meeting-status" data-status={meeting.status}>{t(meetingStatus[meeting.status])}</span></header>
        <p className="whitespace-pre-wrap break-words text-sm">{meeting.agenda}</p>
        {meeting.response&&<p className="jarvis-campus-reply whitespace-pre-wrap break-words text-sm"><strong>{t("Lecturer reply:")}</strong> {meeting.response}</p>}
        {data.role==="lecturer"&&meeting.status==="pending"&&Date.parse(meeting.startAt)>now&&<form className="space-y-2" onSubmit={event=>{event.preventDefault();const submitter=(event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement|null;void save({action:submitter?.value,id:meeting.id,response:new FormData(event.currentTarget).get("response")})}}><label>{t("Reply or meeting location")}<textarea name="response" disabled={pending} className={field} maxLength={1000}/></label><div className="flex flex-wrap gap-2"><button className={button} value="accept" disabled={blocked}>{t("Accept")}</button><button className="ui-action-secondary" value="decline" disabled={blocked}>{t("Decline")}</button></div></form>}
        {meeting.studentId===data.viewer&&["pending","accepted"].includes(meeting.status)&&Date.parse(meeting.startAt)>now&&<button type="button" className="ui-action-secondary" disabled={blocked} onClick={()=>void save({action:"cancel",id:meeting.id})}>{t("Cancel request")}</button>}
      </article>)}</div>)}
    </section>}
    </div>
  </section>;
}

"use client";
import { UiText } from "@/app/components/interface-language";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { getAccessToken, getClient } from "@/lib/browser-supabase";
import { RebalancePreview } from "./rebalance-preview";
import { SessionCompletion } from "./session-completion";
import { completionTimestamp, readVisibleSchedule, sessionChangeVisible, verifiesSessionCount,
  type VisibleSchedule, type SessionChange } from "@/lib/study-session-view";
import type { RebalanceMove } from "@/lib/study-rebalance";

class SessionAccessError extends Error {}
const accessDenied = (status:number, code?:string) => status===401 || status===403 || code==="42501";
const notices = {confirm:"Schedule confirmed.",complete:"Study session completed.",rebalance:"Rebalance saved to your calendar."};

async function request(planId:string, action:"schedule"|"rebalance", body?:object) {
  const token=await getAccessToken();
  if (!token) throw new SessionAccessError();
  const response=await fetch(`/api/study-plans/${planId}/${action}`, {
    method:body?"POST":"GET", cache:"no-store", signal:AbortSignal.timeout(15000),
    headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"},
    ...(body?{body:JSON.stringify(body)}:{}),
  });
  if (accessDenied(response.status)) throw new SessionAccessError();
  if (!response.ok) throw new Error("Failed session request");
  return response.json() as Promise<unknown>;
}

export function SchedulePreview({ planId, hasSessions, practiceTopics, refreshPlans }: {
  planId: string; hasSessions: boolean; practiceTopics?: string[]; refreshPlans: () => Promise<void>;
}) {
  const resultHeading=useRef<HTMLHeadingElement>(null);
  const inFlight=useRef(false);
  const [schedule,setSchedule]=useState<VisibleSchedule|null>(null);
  const [busy,setBusy]=useState(false);
  const [stale,setStale]=useState(false);
  const [pending,setPending]=useState<SessionChange|null>(null);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [revision,setRevision]=useState(0);
  const confirmed=schedule?.confirmed===true;
  const locked=busy||stale||pending!==null;

  useEffect(()=>{if(schedule)resultHeading.current?.focus()},[schedule]);

  async function readSchedule() {
    const result=readVisibleSchedule(await request(planId,"schedule"));
    if (!result || ((confirmed||hasSessions)&&!result.confirmed)) throw new Error("Invalid schedule");
    return result;
  }
  function clearAccess() {
    setSchedule(null);setPending(null);setStale(true);setNotice("");
    setError("Study sessions are unavailable. Sign in again or refresh.");
  }
  function accept(result:VisibleSchedule, change?:SessionChange|null) {
    setSchedule(result);setStale(false);setPending(null);setRevision(v=>v+1);
    if(change) {
      if(sessionChangeVisible(result,change)) setNotice(notices[change.kind]);
      else setError("The latest sessions are loaded, but the previous change was not confirmed.");
    }
  }

  async function generate() {
    if(inFlight.current)return;
    inFlight.current=true;setBusy(true);setError("");setNotice("");
    try {
      const result=await readSchedule();
      accept(result,pending);
      if(pending||stale||Boolean(result.confirmed)!==hasSessions) await refreshPlans();
    } catch(e) {
      if(e instanceof SessionAccessError)clearAccess();
      else {setStale(true);setError("Could not load study sessions. Please retry.");}
    } finally {inFlight.current=false;setBusy(false);}
  }

  async function changeSession(change:SessionChange) {
    if(locked||inFlight.current)return;
    inFlight.current=true;setBusy(true);setError("");setNotice("");
    try {
      if(change.kind==="complete") {
        const result=await getClient().rpc("complete_study_session",{p_session_id:change.id,p_confidence:change.confidence}).abortSignal(AbortSignal.timeout(15000));
        if(accessDenied(result.status,result.error?.code))throw new SessionAccessError();
        if(result.error||!completionTimestamp(result.data))throw new Error("Unverified completion");
        change={...change,timestamp:result.data};
      } else {
        const result=change.kind==="confirm"
          ? await request(planId,"schedule",{confirmed:true,sessions:change.sessions})
          : await request(planId,"rebalance",{confirmed:true,moves:change.moves});
        const count=change.kind==="confirm"?change.sessions.length:change.moves.length;
        if(!verifiesSessionCount(result,count))throw new Error("Unverified save");
      }
      const result=await readSchedule();
      if(!sessionChangeVisible(result,change))throw new Error("Unverified saved state");
      accept(result,change);
      await refreshPlans();
    } catch(e) {
      if(e instanceof SessionAccessError)clearAccess();
      else {
        setPending(change);setStale(true);
        setError("Could not confirm the session change. Refresh sessions before retrying.");
      }
    } finally {inFlight.current=false;setBusy(false);}
  }

  function confirm() {
    if(!schedule?.sessions.length||confirmed)return;
    void changeSession({kind:"confirm",sessions:schedule.sessions});
  }

  function rebalance(moves:RebalanceMove[]) {
    return changeSession({kind:"rebalance",moves});
  }

  return (
    <section className="mt-3 space-y-2 border-t border-[#afbeb3] pt-3" aria-label="Schedule preview">
      <button type="button" disabled={busy} onClick={()=>void generate()}
        className="min-h-11 rounded jarvis-primary-button px-4 py-2 text-white disabled:opacity-50">
        <UiText value={busy?"Loading schedule…":schedule&&stale?"Refresh study sessions":hasSessions||confirmed?"View study sessions":"Generate schedule preview"}/>
      </button>
      {error&&<p role="alert"><UiText value={error}/></p>}
      {notice&&<p role="status"><UiText value={notice}/></p>}
      {schedule&&(
        <div className="space-y-2">
          <h3 ref={resultHeading} tabIndex={-1} className="font-semibold"><UiText value={confirmed?"Confirmed sessions":"Proposed sessions"}/> {"- Yerevan time"}</h3>
          {stale&&<p className="text-sm"><UiText value="Showing the last loaded sessions. Refresh before making changes."/></p>}
          {schedule.sessions.length?(
            <ol className="list-decimal space-y-1 pl-5">{schedule.sessions.map(session=>(
              <li key={session.id??session.topicPosition??"review"} className="break-words">
                <strong>{session.title}</strong> - {session.date} - {session.start}–{session.end}
                {session.completedAt&&<p className="text-sm font-semibold"><UiText value="Completed"/>{session.confidenceAfter?` - Confidence ${session.confidenceAfter}/5`:""}</p>}
                {confirmed&&session.id&&!session.completedAt&&(
                  <SessionCompletion disabled={locked} topic={session.topicPosition===null?null:session.title}
                    onComplete={confidence=>changeSession({kind:"complete",id:session.id!,confidence})}/>
                )}
              </li>
            ))}</ol>
          ):<p>No sessions fit before the exam.</p>}
          {schedule.unscheduled.length>0&&(
            <p><strong>Topics that didn’t fit:</strong> {schedule.unscheduled.map(topic=>topic.name).join(", ")}.
              {" "}{"Try widening your availability or shortening sessions."}</p>
          )}
          {confirmed?(
            <>
              <p className="text-sm"><UiText value={stale?"Last loaded calendar sessions.":"Saved to your calendar."}/> <Link href="/account#student-timetable" className="underline"><UiText value="Open calendar"/></Link></p>
              <RebalancePreview key={revision} planId={planId} schedule={schedule} disabled={locked}
                practiceTopics={practiceTopics} onAccessLost={clearAccess} onApply={rebalance}/>
            </>
          ):(
            <>
              <p className="text-sm">Preview only. Sessions haven’t been saved to your calendar.</p>
              {schedule.sessions.length>0&&<button type="button" disabled={locked} onClick={confirm}
                className="min-h-11 rounded jarvis-primary-button px-4 py-2 text-white disabled:opacity-50"><UiText value={busy?"Confirming…":"Confirm schedule"}/></button>}
            </>
          )}
        </div>
      )}
    </section>
  );
}

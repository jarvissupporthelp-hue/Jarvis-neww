"use client";
import { UiText } from "@/app/components/interface-language";
import { useState } from "react";
import { getAccessToken } from "@/lib/browser-supabase";
import type { RebalanceMove } from "@/lib/study-rebalance";
import { hasMoved, readRebalanceView, type RebalanceView, type VisibleSchedule } from "@/lib/study-session-view";

function slot(date: string, start: string, end: string) {
  return `${date} - ${start.slice(0, 5)}–${end.slice(0, 5)}`;
}

export function RebalancePreview({ planId, practiceTopics, schedule, disabled, onAccessLost, onApply }: {
  planId: string; practiceTopics?: string[]; schedule: VisibleSchedule; disabled:boolean; onAccessLost:()=>void; onApply:(moves:RebalanceMove[])=>Promise<void>;
}) {
  const [preview,setPreview]=useState<RebalanceView|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const changed=preview?.moves.filter(hasMoved)??[];
  const canApply=preview&&!preview.unplaced.length&&changed.length>0;

  async function generate(useFeedback=false) {
    if(disabled||busy)return;
    setBusy(true);setError("");setPreview(null);
    try {
      const token=await getAccessToken();
      if(!token){onAccessLost();return;}
      const response=await fetch(`/api/study-plans/${planId}/rebalance`,{
        method:useFeedback?"POST":"GET",cache:"no-store",signal:AbortSignal.timeout(15000),
        headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"},
        ...(useFeedback?{body:JSON.stringify({practiceTopics})}:{}),
      });
      if(response.status===401||response.status===403){onAccessLost();return;}
      if(!response.ok)throw new Error();
      const result=readRebalanceView(await response.json(),schedule);
      if(!result)throw new Error();
      setPreview(result);
    }catch{setError("Could not load a rebalance preview. Please retry.");}
    finally{setBusy(false);}
  }

  return (
    <section className="space-y-2 rounded border border-[#afbeb3] p-3" aria-label="Rebalance study sessions">
      <p className="text-sm">Rebalance missed and upcoming unfinished sessions around your latest calendar. Completed sessions and sessions in progress stay in place.</p>
      <button type="button" disabled={disabled||busy} onClick={()=>void generate()}
        className="min-h-11 rounded border border-[#1e3328] px-3 py-2 disabled:opacity-50"><UiText value="Preview rebalance"/></button>
      {!!practiceTopics?.length&&(
        <button type="button" disabled={disabled||busy} onClick={()=>void generate(true)}
          className="ml-2 min-h-11 rounded border border-[#1e3328] px-3 py-2 disabled:opacity-50"><UiText value="Preview with quiz feedback"/></button>
      )}
      {error&&<p role="alert"><UiText value={error}/></p>}
      {preview&&(
        <div className="space-y-2" aria-live="polite">
          {preview.unplaced.length>0?(
            <p>{"No changes can be applied because these sessions don’t fit before the exam:"} {preview.unplaced.join(", ")}.</p>
          ):changed.length?(
            <ul className="list-disc space-y-1 pl-5">
              {changed.map(move=>(
                <li key={move.id} className="break-words">
                  <strong>{move.title}</strong><br/>
                  <span className="text-sm">{"From"} {slot(move.oldDate,move.oldStart,move.oldEnd)} {"to"} {slot(move.date,move.start,move.end)}</span>
                </li>
              ))}
            </ul>
          ):<p><UiText value={preview.moves.length?"Your current schedule already fits.":"No unfinished sessions are eligible to move."}/></p>}
          {canApply&&<button type="button" disabled={disabled||busy} onClick={()=>void onApply(preview.moves)}
              className="min-h-11 rounded jarvis-primary-button px-4 py-2 text-white disabled:opacity-50"><UiText value="Apply rebalance"/></button>}
        </div>
      )}
    </section>
  );
}

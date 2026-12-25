"use client";
import { UiText } from "@/app/components/interface-language";
import type { FormEvent } from "react";

export function SessionCompletion({ disabled, topic, onComplete }: {
  disabled: boolean; topic: string | null; onComplete: (confidence:number|null)=>Promise<void>;
}) {
  function complete(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(disabled)return;
    const rating=new FormData(event.currentTarget).get("confidence");
    void onComplete(rating?Number(rating):null);
  }

  return (
    <form onSubmit={complete} className="mt-2 flex flex-wrap items-end gap-2">
      {topic&&(
        <label className="min-w-0 break-words text-sm">{"Confidence after"} {topic}
          <select name="confidence" defaultValue="" disabled={disabled}
            className="block min-h-11 max-w-full rounded border border-[#789181] bg-white p-1.5">
            <option value="">Skip rating</option>
            {[1,2,3,4,5].map(value=><option key={value} value={value}>{value}/5</option>)}
          </select>
        </label>
      )}
      <button type="submit" disabled={disabled} aria-label={topic?`Mark complete: ${topic}`:"Mark complete: Mixed review"} className="min-h-11 rounded jarvis-primary-button px-3 py-1.5 text-sm text-white disabled:opacity-50">
        <UiText value="Mark complete"/>
      </button>
    </form>
  );
}

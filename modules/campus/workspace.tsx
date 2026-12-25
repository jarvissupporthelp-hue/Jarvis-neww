"use client";
import {UiText} from "@/app/components/interface-language";



import { useEffect, useRef, useState, type FormEvent } from "react";
import { getAccessToken } from "@/lib/browser-supabase";
import { RoomSimulation } from "./discovery";
import { readStaffSnapshot, confirmsStaffUpdate, type StaffSnapshot, type CampusResource } from "./staff-payloads";
import { MeetingPanel } from "./meeting-panel";

const input = "block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";
const button = "rounded-lg bg-[#1e3328] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50";
const panel = "rounded-2xl border border-slate-200 bg-white p-5";
const tabs = ["Rooms & map", "Team booking"] as const;
type Tab = typeof tabs[number] | "Staff";
const format = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Yerevan", dateStyle: "medium", timeStyle: "short" });
class CampusAccessError extends Error {}
class CampusRejectedError extends Error { constructor(message: string, readonly status: number) { super(message); } }
async function request(params: URLSearchParams, payload?: Record<string, unknown>, signal?: AbortSignal) {
  const token = await getAccessToken().catch(() => undefined);
  if (!token) throw new CampusAccessError();
  const response = await fetch(`/api/campus?${params}`, {
    method: payload ? "POST" : "GET", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: payload ? JSON.stringify(payload) : undefined, cache: "no-store",
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15_000)]) : AbortSignal.timeout(15_000),
  });
  if (response.status === 401 || response.status === 403) throw new CampusAccessError();
  const result = await response.json();
  if (!response.ok) {
    const message = typeof result?.error === "string" ? result.error : "Campus request failed.";
    if ([400, 404, 409].includes(response.status)) throw new CampusRejectedError(message, response.status);
    throw new Error(message);
  }
  return result;
}

export function CampusWorkspace() {
  const [tab, setTab] = useState<Tab>("Rooms & map");
  const [data, setData] = useState<StaffSnapshot | null>(null);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const busy = useRef(false);
  const [editing, setEditing] = useState<CampusResource>();
  useEffect(() => {
    const controller = new AbortController();
    void request(new URLSearchParams(), undefined, controller.signal).then((value) => {
      if (controller.signal.aborted) return;
      const snapshot = readStaffSnapshot(value);
      if (!snapshot) throw new Error("Invalid campus data");
      setData(snapshot);
    }).catch(error => {
      if (controller.signal.aborted || error instanceof CampusAccessError) return;
      setNeedsRefresh(true); setMessage("Could not load campus staff data. Please retry.");
    });
    return () => controller.abort();
  }, []);
  const resources = data?.resources ?? [];
  const title = (id: string) => resources.find((item) => item.id === id)?.title ?? id;
  async function act(payload?: Record<string, unknown>) {
    if (busy.current || (payload && needsRefresh)) return;
    busy.current = true;
    setPending(true);
    setMessage("");
    let confirmed = false;
    try {
      if (payload) {
        const result = await request(new URLSearchParams(), payload);
        if (!confirmsStaffUpdate(result, payload)) throw new Error("Unconfirmed campus write");
        confirmed = true;
      }
      const snapshot = readStaffSnapshot(await request(new URLSearchParams()));
      if (!snapshot) throw new Error("Invalid campus data");
      setData(snapshot);
      setNeedsRefresh(false);
      if (!snapshot.staff) { setEditing(undefined); setTab("Rooms & map"); }
      if (payload) setMessage("Saved.");
    } catch (error) {
      if (error instanceof CampusAccessError) {
        setData(null); setEditing(undefined); setTab("Rooms & map");
        setNeedsRefresh(false); setMessage("Sign in to browse and book campus resources.");
      } else if (payload && !confirmed && error instanceof CampusRejectedError) {
        setNeedsRefresh(error.status !== 400);
        setMessage(error.message);
      } else {
        setNeedsRefresh(true);
        setMessage(confirmed ? "Saved. Refresh staff data before making another change."
          : payload ? "Could not confirm campus update. Refresh before trying again."
          : "Could not load campus staff data. Please retry.");
      }
    } finally { busy.current = false; setPending(false); }
  }
  function submit(event: FormEvent<HTMLFormElement>, action: string) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    void act({ ...values, action });
  }
  return <div className="mt-7 space-y-5">
    <nav aria-label="Campus tools" className="jarvis-section-nav">
      {[...tabs, ...(data?.staff ? ["Staff" as const] : [])].map((item) => <button type="button" key={item}
        aria-pressed={tab === item} disabled={pending} onClick={() => setTab(item)}>
        <UiText value={item}/>
      </button>)}
    </nav>
    {tab === "Rooms & map" && <RoomSimulation />}
    {tab === "Team booking" && <MeetingPanel />}
    {message && <p role={needsRefresh ? "alert" : "status"}><UiText value={message}/></p>}
    {needsRefresh && <button type="button" className={button} disabled={pending} onClick={() => void act()}><UiText value="Retry"/></button>}
    {data?.staff && tab === "Staff" && <>
      <div className={panel}>
        <h2 className="font-semibold">Manage catalog and room hours</h2>
        <label>Edit existing resource <select className={input} value={editing?.id ?? ""} disabled={pending || needsRefresh} onChange={(e) => setEditing(resources.find(({ id }) => id === e.target.value))}>
          <option value="">New resource</option>{resources.map((item) => <option value={item.id} key={item.id}>{item.title}</option>)}
        </select></label>
        <form key={editing?.id ?? "new"} className="mt-3" onSubmit={(event) => submit(event, "resource")}>
          <fieldset className="grid min-w-0 gap-3 sm:grid-cols-2" disabled={pending || needsRefresh}>
            <label>ID <input className={input} required name="id" defaultValue={editing?.id} readOnly={!!editing} /></label>
            <label><UiText value="Title"/> <input className={input} required name="title" defaultValue={editing?.title} /></label>
            <label><UiText value="Type"/> <select className={input} name="kind" defaultValue={editing?.kind ?? "room"}><option value="room"><UiText value="Room"/></option><option value="book"><UiText value="Book"/></option><option value="equipment">Equipment</option></select></label>
            <label><UiText value="Building"/> <input className={input} name="building" defaultValue={editing?.building} /></label>
            {(["capacity", "floor", "position", "opens", "closes"] as const).map((name, index) => <label key={name}>{["Seats / copies / units", "Floor", "Map position", "Opens (minutes after midnight)", "Closes (minutes after midnight)"][index]} <input required type="number" className={input} name={name} defaultValue={editing?.[name] ?? [1, 1, 0, 480, 1200][index]} /></label>)}
            <label>Features <input className={input} name="features" defaultValue={editing?.features.join(", ")} /></label>
            <label><input type="checkbox" name="accessible" defaultChecked={editing?.accessible} /> Accessible</label>
            <button className={`${button} w-fit`} disabled={pending || needsRefresh}>Save resource</button>
          </fieldset>
        </form>
      </div>
      <div className={panel}><h2 className="font-semibold">Manage loans</h2>
        <form className="my-3" onSubmit={(event) => submit(event, "staff-borrow")}>
          <fieldset className="grid min-w-0 gap-3 sm:grid-cols-2" disabled={pending || needsRefresh}>
            <label><UiText value="Book"/> <select className={input} name="id">{resources.filter(({ kind }) => kind === "book").map((item) => <option value={item.id} key={item.id}>{item.title}</option>)}</select></label>
            <label>Student account ID <input required className={input} name="borrower" /></label>
            <button className={`${button} w-fit`} disabled={pending || needsRefresh}>Record loan</button>
          </fieldset>
        </form>
        {data.loans.map((item) => <div key={item.id} className="flex justify-between gap-3 border-t py-3"><p className="min-w-0 break-words">{title(item.resourceId)} - {item.returnedAt ? "Returned" : `Due ${format.format(new Date(item.dueAt))}`}</p>
          {!item.returnedAt && <button className={`${button} shrink-0`} disabled={pending || needsRefresh} onClick={() => void act({ action: "return", id: item.id })}>Mark returned</button>}
        </div>)}
      </div>
    </>}
  </div>;
}

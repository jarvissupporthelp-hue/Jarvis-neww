"use client";
import {UiText,useInterfaceCopy,InterfaceLanguage} from "@/app/components/interface-language";
import { Building2, CalendarDays, Settings2, Plus, BookOpen } from "lucide-react";
import { RoomDirectory } from "./room-directory";
import { campusMinute,filterCampusResources,parseCampusClock } from "./directory";



import { useContext, useEffect, useRef, useState, type FormEvent } from "react";
import { getAccessToken } from "@/lib/browser-supabase";
import { RoomSimulation } from "./discovery";
import { readStaffSnapshot, confirmsStaffUpdate, type StaffSnapshot, type CampusResource } from "./staff-payloads";
import { MeetingPanel } from "./meeting-panel";

const input = "jarvis-campus-input";
const button = "jarvis-primary-button min-h-11";
const panel = "jarvis-console-section jarvis-campus-panel";
const tabs = ["Rooms & map", "Team booking"] as const;
type Tab = typeof tabs[number] | "Staff";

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
  const t=useInterfaceCopy(), locale=useContext(InterfaceLanguage);
  const format=new Intl.DateTimeFormat(locale,{timeZone:"Asia/Yerevan",dateStyle:"medium",timeStyle:"short"});
  const [meetingMounted,setMeetingMounted]=useState(false);
  const [loading,setLoading]=useState(true);
  const [guest,setGuest]=useState(false);
  const [resourceSearch,setResourceSearch]=useState("");
  const [resourceKind,setResourceKind]=useState("");
  const [loanView,setLoanView]=useState("active");
  const [editorVersion,setEditorVersion]=useState(0);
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
      if (controller.signal.aborted) return;
      if(error instanceof CampusAccessError){setGuest(true);return;}
      setNeedsRefresh(true); setMessage("Could not load campus staff data. Please retry.");
    }).finally(()=>{if(!controller.signal.aborted)setLoading(false)});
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
      setGuest(false);
      setNeedsRefresh(false);
      if(payload?.action==="resource"){setEditing(snapshot.resources.find(r=>r.id===payload.id));setEditorVersion(v=>v+1)}
      if (!snapshot.staff) { setEditing(undefined); setTab("Rooms & map"); }
      if (payload) setMessage("Saved.");
      return true;
    } catch (error) {
      if (error instanceof CampusAccessError) {
        setData(null); setGuest(true); setEditing(undefined); setTab("Rooms & map");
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
    return false;
    } finally { busy.current = false; setPending(false); }
  }
  function submit(event: FormEvent<HTMLFormElement>, action: string) {
    event.preventDefault();
    const form=event.currentTarget;
    const values=Object.fromEntries(new FormData(form));
    if(action==="resource"){
      const opens=parseCampusClock(values.opens),closes=parseCampusClock(values.closes,true);
      if(opens===null||closes===null||opens>=closes){setMessage("Enter valid opening and closing times in HH:MM format.");return;}
      void act({...values,opens,closes,action});
    }else void act({...values,action}).then(saved=>{if(saved&&action==="staff-borrow")form.reset()});
  }
  const visible=filterCampusResources(resources,resourceSearch,resourceKind);
  const bookOptions=resources.filter(r=>r.kind==="book");
  const activeLoans=data?.loans.filter(l=>!l.returnedAt)??[];
  const shownLoans=(data?.loans??[]).filter(l=>loanView==="all"||(loanView==="active"?!l.returnedAt:!!l.returnedAt));
  return <div className="jarvis-campus-workspace space-y-5">
    <nav aria-label={t("Campus tools")} className="jarvis-portal-nav">
      {[...tabs,...(data?.staff?["Staff" as const]:[])].map((item)=>{const Icon=item==="Rooms & map"?Building2:item==="Team booking"?CalendarDays:Settings2;return <button type="button" key={item} aria-pressed={tab===item} disabled={pending} onClick={()=>{setTab(item);if(item==="Team booking")setMeetingMounted(true)}}><Icon size={17} aria-hidden="true"/>{t(item==="Team booking"?"Academic meetings":item)}</button>})}
    </nav>
    <div hidden={tab!=="Rooms & map"} className="jarvis-campus-tab space-y-5"><RoomDirectory resources={data?.resources} loading={loading||pending} guest={guest} failed={needsRefresh} retry={()=>void act()}/><RoomSimulation /></div>
    {meetingMounted&&<div hidden={tab!=="Team booking"} className="jarvis-campus-tab"><MeetingPanel /></div>}
    {(tab==="Staff"||(!data&&tab!=="Rooms & map"))&&message&&<p role={needsRefresh?"alert":"status"} className="jarvis-portal-empty"><UiText value={message}/></p>}
    {needsRefresh&&tab==="Staff"&&<button type="button" className="ui-action-secondary" disabled={pending} onClick={()=>void act()}>{t("Retry")}</button>}
    {data?.staff&&<div hidden={tab!=="Staff"} className="jarvis-campus-tab space-y-5">
      <div className="jarvis-portal-metrics">{[["Resource catalog",resources.length],["Rooms",resources.filter(r=>r.kind==="room").length],["Books",bookOptions.length],["Active loans",activeLoans.length]].map(([label,count])=><div className="jarvis-console-metric" key={label}><span>{t(String(label))}</span><strong>{count}</strong></div>)}</div>
      <div className="jarvis-campus-staff-grid">
        <section className={panel} aria-labelledby="campus-catalog"><div className="jarvis-portal-heading"><div><h2 id="campus-catalog">{t("Resource catalog")}</h2><p>{t("Search and select a resource to edit its details.")}</p></div><button className="ui-action-secondary" type="button" disabled={pending||needsRefresh} onClick={()=>{setEditing(undefined);setEditorVersion(v=>v+1)}}><Plus size={16}/>{t("New resource")}</button></div>
          <div className="jarvis-portal-filters"><label>{t("Search resources")}<input type="search" value={resourceSearch} onChange={e=>setResourceSearch(e.target.value)}/></label><label>{t("Type")}<select value={resourceKind} onChange={e=>setResourceKind(e.target.value)}><option value="">{t("All types")}</option>{[["room","Room"],["book","Book"],["equipment","Equipment"]].map(([value,label])=><option key={value} value={value}>{t(label)}</option>)}</select></label></div>
          <p className="jarvis-portal-count" role="status">{visible.length} / {resources.length}</p>
          {!visible.length?<p className="jarvis-portal-empty">{t("No resources match the filters.")}</p>:<ul className="jarvis-campus-resource-list">{visible.map(item=><li key={item.id}><button type="button" disabled={pending||needsRefresh} aria-pressed={editing?.id===item.id} onClick={()=>{setEditing(item);setEditorVersion(v=>v+1)}}><span><strong>{item.title}</strong><small>{item.id} - {t(item.kind==="room"?"Room":item.kind==="book"?"Book":"Equipment")}{item.building&&` - ${item.building}`}</small></span><span aria-hidden="true">→</span></button></li>)}</ul>}
        </section>
        <section className={panel} aria-labelledby="campus-editor"><div className="jarvis-portal-heading"><div><h2 id="campus-editor">{editing?t("Edit resource"):t("New resource")}</h2><p>{editing?editing.title:t("Manage catalog and room hours")}</p></div></div>
        <form key={`${editing?.id??"new"}-${editorVersion}`} onSubmit={event=>submit(event,"resource")}>
          <fieldset className="jarvis-campus-form-grid" disabled={pending||needsRefresh}>
            <label>ID<input className={input} required name="id" defaultValue={editing?.id} readOnly={!!editing} maxLength={48}/></label>
            <label>{t("Title")}<input className={input} required name="title" maxLength={120} defaultValue={editing?.title}/></label>
            <label>{t("Type")}<select className={input} name={editing?undefined:"kind"} defaultValue={editing?.kind??"room"} disabled={!!editing}><option value="room">{t("Room")}</option><option value="book">{t("Book")}</option><option value="equipment">{t("Equipment")}</option></select>{editing&&<input type="hidden" name="kind" value={editing.kind}/>}</label>
            <label>{t("Building")}<input className={input} name="building" maxLength={80} defaultValue={editing?.building}/></label>
            {(["capacity","floor","position"] as const).map((name,index)=><label key={name}>{t(["Seats / copies / units","Floor","Map position"][index])}<input required type="number" min={[1,1,0][index]} max={[500,20,30][index]} className={input} name={name} defaultValue={editing?.[name]??[1,1,0][index]}/></label>)}
            <label>{t("Opening time (HH:MM)")}<input className={input} name="opens" required maxLength={5} placeholder="08:00" defaultValue={campusMinute(editing?.opens??480)}/></label>
            <label>{t("Closing time (HH:MM)")}<input className={input} name="closes" required maxLength={5} placeholder="20:00" defaultValue={campusMinute(editing?.closes??1200)}/></label>
            <label className="jarvis-campus-form-wide">{t("Features")}<input className={input} name="features" defaultValue={editing?.features.join(", ")}/></label>
            <label className="jarvis-campus-check"><input type="checkbox" name="accessible" defaultChecked={editing?.accessible}/>{t("Accessible")}</label>
            <button className={`${button} justify-self-start`} disabled={pending||needsRefresh}>{t("Save resource")}</button>
          </fieldset>
        </form></section>
      </div>
      <section className={panel} aria-labelledby="campus-loans"><div className="jarvis-portal-heading"><div><h2 id="campus-loans">{t("Manage loans")}</h2><p>{t("Record a loan and review its return status.")}</p></div><BookOpen size={21}/></div>
        <form className="jarvis-campus-form-grid mb-5" onSubmit={event=>submit(event,"staff-borrow")}><fieldset className="contents" disabled={pending||needsRefresh}>
          <label>{t("Book")}<select className={input} required name="id"><option value="">{t("Choose a book")}</option>{bookOptions.map(item=><option value={item.id} key={item.id}>{item.title}</option>)}</select></label>
          <label>{t("Student account ID")}<input required className={input} name="borrower"/></label>
          <button className={`${button} justify-self-start`} disabled={pending||needsRefresh||!bookOptions.length}>{t("Record loan")}</button>
        </fieldset></form>
        <nav className="jarvis-portal-nav" aria-label={t("Loan status")}>{[["active","Active loans"],["returned","Returned"],["all","All loans"]].map(([value,label])=><button type="button" key={value} aria-pressed={loanView===value} onClick={()=>setLoanView(value)}>{t(label)}</button>)}</nav>
        <p className="jarvis-portal-count" role="status">{shownLoans.length} / {data.loans.length}</p>
        {!shownLoans.length?<p className="jarvis-portal-empty">{t("No loans match this status.")}</p>:<ul className="jarvis-campus-loan-list">{shownLoans.map(item=><li key={item.id}><div><strong>{title(item.resourceId)}</strong><p>{item.returnedAt?t("Returned"):t("Due date")} - {format.format(new Date(item.returnedAt??item.dueAt))}</p></div>{!item.returnedAt&&<button type="button" className="ui-action-secondary" disabled={pending||needsRefresh} onClick={()=>void act({action:"return",id:item.id})}>{t("Mark returned")}</button>}</li>)}</ul>}
      </section>
    </div>}
  </div>;
}

"use client";
import { Accessibility, Building2, Clock, Users } from "lucide-react";
import { useState } from "react";
import Link from "next/link";
import { useInterfaceCopy } from "@/app/components/interface-language";
import { campusMinute, filterCampusResources } from "./directory";
import type { CampusResource } from "./staff-payloads";

export function RoomDirectory({resources,loading,guest,failed,retry}:{resources:CampusResource[]|undefined;loading:boolean;guest:boolean;failed:boolean;retry:()=>void}){
  const t=useInterfaceCopy(),[search,setSearch]=useState(""),[building,setBuilding]=useState(""),[floor,setFloor]=useState(""),[seats,setSeats]=useState(""),[accessible,setAccessible]=useState(false);
  const rooms=(resources??[]).filter(r=>r.kind==="room"),buildings=[...new Set(rooms.map(r=>r.building))].filter(Boolean).sort();
  const floors=[...new Set(rooms.filter(r=>!building||r.building===building).map(r=>r.floor))].sort((a,b)=>a-b);
  const filtered=filterCampusResources(rooms,search,"room",building,floor,seats,accessible);
  return <section className="jarvis-console-section jarvis-campus-panel" aria-labelledby="campus-room-directory">
    <div className="jarvis-portal-heading"><div><h2 id="campus-room-directory">{t("Campus room directory")}</h2><p>{t("Catalog details and opening hours only. Live occupancy is not available here.")}</p></div><span className="jarvis-role-chip">{t("Resource catalog")}</span></div>
    {loading&&!resources?<p role="status">{t("Loading campus resources…")}</p>:guest?<div className="jarvis-portal-empty"><p>{t("Sign in to browse and book campus resources.")}</p><Link className="ui-action-secondary mt-3" href="/account">{t("Sign in")}</Link></div>:failed?<div role="alert" className="jarvis-portal-empty">{t("Could not load campus staff data. Please retry.")} <button type="button" onClick={retry} className="ui-action-secondary">{t("Retry")}</button></div>:resources&&<>
      <div className="jarvis-portal-filters">
        <label>{t("Search rooms")}<input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder={t("Search rooms")}/></label>
        <label>{t("Building")}<select value={building} onChange={e=>{setBuilding(e.target.value);setFloor("")}}><option value="">{t("All buildings")}</option>{buildings.map(b=><option key={b}>{b}</option>)}</select></label>
        <label>{t("Floor")}<select value={floor} onChange={e=>setFloor(e.target.value)}><option value="">{t("All floors")}</option>{floors.map(n=><option key={n} value={n}>{n}</option>)}</select></label>
        <label>{t("Minimum seats")}<select value={seats} onChange={e=>setSeats(e.target.value)}><option value="">{t("Any capacity")}</option>{[5,10,20,30,50,100].map(n=><option key={n}>{n}</option>)}</select></label>
      </div>
      <div className="jarvis-campus-filter-actions"><label><input type="checkbox" checked={accessible} onChange={e=>setAccessible(e.target.checked)}/>{t("Accessible rooms only")}</label><button className="ui-action-secondary" type="button" disabled={!search&&!building&&!floor&&!seats&&!accessible} onClick={()=>{setSearch("");setBuilding("");setFloor("");setSeats("");setAccessible(false)}}>{t("Clear filters")}</button><p role="status">{t("Rooms")}: {filtered.length} / {rooms.length}</p></div>
      {!filtered.length?<p className="jarvis-portal-empty">{t("No rooms match the filters.")}</p>:<ul className="jarvis-campus-room-grid">{filtered.map(r=><li key={r.id} className="jarvis-campus-room-card"><div className="jarvis-campus-room-title"><span className="jarvis-console-icon"><Building2 size={19}/></span><div><h3>{r.title}</h3><p>{r.building} - {t("Floor")} {r.floor}</p></div></div><div className="jarvis-campus-room-meta"><span><Users size={15}/>{r.capacity} {t("Seats")}</span><span><Clock size={15}/>{campusMinute(r.opens)} - {campusMinute(r.closes)}</span>{r.accessible&&<span><Accessibility size={15}/>{t("Accessible")}</span>}</div>{r.features.length>0&&<div className="jarvis-campus-tags">{r.features.map((f,i)=><span className="jarvis-role-chip" key={`${f}-${i}`}>{f}</span>)}</div>}</li>)}</ul>}
    </>}
  </section>;
}

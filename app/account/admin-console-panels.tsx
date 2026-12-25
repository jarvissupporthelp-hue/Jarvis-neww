"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, ArrowRight, ArrowUpDown, ShieldCheck, UsersRound, GraduationCap, BookOpen, ClipboardList, CalendarDays, Layers3, UserRoundCheck, KeyRound } from "lucide-react";
import { UiText, useInterfaceCopy } from "@/app/components/interface-language";
import { displayLabel } from "@/lib/display-label";
import { adminCounts, auditActionKey, auditActionLabel, auditRecordNames, filterAudit, matchesAdminText, pageSlice, roleLabel, sortAdminUsers, statusLabel, type UserSort } from "@/lib/admin-console";
import type { AdminWorkspacePayload as Workspace, AdminUser } from "@/lib/workspace-payloads";

export function AdminStatus({status}:{status:string}) {
  return <span className="jarvis-person-state" data-status={status}><UiText value={statusLabel(status)}/></span>;
}
export function AdminPeopleMetrics({data}:{data:Workspace}) {
  const c=adminCounts(data.users);
  return <div className="jarvis-console-metrics" aria-label="Account overview">
    {([["Total members",c.total,"neutral"],["Active",c.active,"active"],["Pending",c.pending,"pending"],["Disabled",c.disabled,"disabled"]] as const).map(([label,n,tone])=>
      <div key={label} className="jarvis-console-metric" data-tone={tone}><span><UiText value={label}/></span><strong>{n}</strong></div>)}
  </div>;
}
function Pagination({length,page,pages,from,to,size,onPage,onSize}:{length:number;page:number;pages:number;from:number;to:number;size:number;onPage:(p:number)=>void;onSize:(s:number)=>void}) {
  const t=useInterfaceCopy();
  return <div className="jarvis-admin-pagination">
    <span role="status">{from}–{to} / {length} <UiText value="results"/></span>
    <div>
      <label><UiText value="Rows per page"/><select aria-label={t("Rows per page")} value={size} onChange={e=>onSize(Number(e.target.value))}><option value={25}>25</option><option value={50}>50</option><option value={100}>100</option></select></label>
      <button type="button" className="jarvis-secondary-button" aria-label={t("Previous page")} disabled={page===0} onClick={()=>onPage(page-1)}><ArrowLeft size={16}/></button>
      <span>{page+1} / {pages}</span>
      <button type="button" className="jarvis-secondary-button" aria-label={t("Next page")} disabled={page>=pages-1} onClick={()=>onPage(page+1)}><ArrowRight size={16}/></button>
    </div>
  </div>;
}

export function AdminPeopleTable({users,groups,actor,language,selected,onSelect,page,size,onPage,onSize}:{users:AdminUser[];groups:Workspace["groups"];actor:string;language:string;selected:string;onSelect:(id:string)=>void;page:number;size:number;onPage:(p:number)=>void;onSize:(s:number)=>void}) {
  const t=useInterfaceCopy();
  const [sort,setSort]=useState<UserSort>("name"),[descending,setDescending]=useState(false);
  const sorted=sortAdminUsers(users,groups,sort,descending,language);
  const visible=pageSlice(sorted,page,size);
  const groupNames=new Map(groups.map(g=>[g.id,g.name]));
  function changeSort(key:UserSort){setDescending(sort===key?!descending:false);setSort(key);onPage(0)}
  const sortable=([["name","Account"],["role","Role"],["status","Status"],["group","Student group"]] as const);
  return <>
    <div className="jarvis-admin-table-region" tabIndex={0} role="region" aria-label={t("User directory")}>
      <table className="jarvis-admin-table jarvis-people-table"><thead><tr>
        {sortable.map(([key,label],index)=><th key={key} scope="col" className={index===0?"":"jarvis-people-wide-cell"} aria-sort={sort===key?descending?"descending":"ascending":"none"}>
          <button type="button" onClick={()=>changeSort(key)}><UiText value={label}/><ArrowUpDown size={13} aria-hidden="true"/></button>
        </th>)}
      </tr></thead><tbody>
      {visible.items.map(person=><tr key={person.id} data-selected={selected===person.id}>
        <td><button type="button" className="jarvis-directory-person" aria-pressed={selected===person.id} onClick={()=>onSelect(person.id)}>
          <span className="jarvis-person-avatar" aria-hidden="true">{(person.display_name||person.email).slice(0,1).toUpperCase()}</span>
          <span className="jarvis-directory-person-text"><strong>{person.display_name||person.email}{person.id===actor&&<small className="jarvis-account-you"><UiText value="You"/></small>}</strong><small>{person.email}</small>
            <span className="jarvis-people-compact-meta"><span><UiText value={roleLabel(person.role)}/></span><AdminStatus status={person.status}/></span>
          </span><ArrowRight className="jarvis-admin-row-arrow" size={16} aria-hidden="true"/>
        </button></td>
        <td className="jarvis-people-wide-cell"><span className="jarvis-role-chip" data-role={person.role}><UiText value={roleLabel(person.role)}/></span></td>
        <td className="jarvis-people-wide-cell"><AdminStatus status={person.status}/></td>
        <td className="jarvis-people-wide-cell">{groupNames.get(person.student_group_id??"")??"—"}</td>
      </tr>)}
      </tbody></table>
    </div>
    <Pagination length={users.length} page={visible.page} pages={visible.pages} from={visible.from} to={visible.to} size={size} onPage={onPage} onSize={onSize}/>
  </>;
}

export function AdminCatalogList({data,kind,selected,onSelect,onCreate}:{data:Workspace;kind:"group"|"course"|"offering";selected:string;onSelect:(id:string)=>void;onCreate:()=>void}) {
  const t=useInterfaceCopy(),[query,setQuery]=useState(""),[page,setPage]=useState(0),[size,setSize]=useState(25);
  const programs=new Map(data.programs.map(p=>[p.id,p.name]));
  const counts=new Map<string,number>();
  if(kind==="group")for(const u of data.users)if(u.student_group_id)counts.set(u.student_group_id,(counts.get(u.student_group_id)??0)+1);
  if(kind==="offering")for(const a of data.assignments)counts.set(a.offering_id,(counts.get(a.offering_id)??0)+1);
  const rows=kind==="group"?data.groups.map(g=>({id:g.id,name:g.name,code:g.code,program:programs.get(g.program_id)??"—",year:g.academic_year,count:counts.get(g.id)??0})):
    kind==="course"?data.courses.map(c=>({id:c.id,name:c.name,code:c.code,program:"",year:0,count:0})):
    data.offerings.map(o=>({id:o.id,name:o.label,code:"",program:"",year:0,count:counts.get(o.id)??0}));
  const matched=rows.filter(r=>matchesAdminText(query,r.name,r.code,r.program,String(r.year))).sort((a,b)=>a.name.localeCompare(b.name));
  const visible=pageSlice(matched,page,size);
  return <div className="jarvis-admin-catalog-list">
    <div className="jarvis-admin-list-toolbar"><label><UiText value="Search records"/><input type="search" value={query} placeholder={t("Search records")} onChange={e=>{setQuery(e.target.value);setPage(0)}}/></label>
      <button type="button" className="jarvis-primary-button" onClick={onCreate}>+ <UiText value={kind==="group"?"New group":kind==="course"?"New course":"Create offering"}/></button>
    </div>
    {matched.length?<div className="jarvis-admin-table-region" role="region" aria-label={t("Academic records")} tabIndex={0}>
      <table className="jarvis-admin-table"><thead><tr><th scope="col"><UiText value={kind==="offering"?"Course offering":"Name"}/></th>
        {kind!=="offering"&&<th scope="col"><UiText value="Code"/></th>}
        {kind==="group"&&<><th scope="col"><UiText value="Program"/></th><th scope="col"><UiText value="Academic year"/></th></>}
        {kind!=="course"&&<th scope="col"><UiText value={kind==="group"?"Members":"Course assignments"}/></th>}
      </tr></thead><tbody>
      {visible.items.map(r=><tr key={r.id} data-selected={selected===r.id}>
        <td>{kind==="offering"?r.name:<button type="button" className="jarvis-admin-record-link" onClick={()=>onSelect(r.id)} aria-pressed={selected===r.id}>{r.name}<ArrowRight size={14} aria-hidden="true"/></button>}</td>
        {kind!=="offering"&&<td><span className="jarvis-admin-code">{r.code}</span></td>}
        {kind==="group"&&<><td>{r.program}</td><td>{r.year}</td></>}
        {kind!=="course"&&<td>{r.count}</td>}
      </tr>)}</tbody></table></div>:<p className="jarvis-empty-state"><UiText value={query?"No matching records":"No records yet"}/></p>}
    <Pagination length={matched.length} page={visible.page} pages={visible.pages} from={visible.from} to={visible.to} size={size} onPage={setPage} onSize={s=>{setSize(s);setPage(0)}}/>
  </div>;
}

export function AdminAuditPanel({data,language,compact=false}:{data:Workspace;language:string;compact?:boolean}) {
  const t=useInterfaceCopy(),[query,setQuery]=useState(""),[action,setAction]=useState(""),[actor,setActor]=useState(""),[descending,setDescending]=useState(true);
  const names=auditRecordNames(data),items=filterAudit(data,query,action,actor,descending);
  const visible=compact?items.slice(0,5):items;
  const actions=[...new Set(data.audit.map(a=>auditActionKey(a.action)))].sort();
  const actors=[...new Set(data.audit.map(a=>a.actor_id))];
  const timeFormat=new Intl.DateTimeFormat(language,{timeZone:"Asia/Yerevan",dateStyle:"medium",timeStyle:"short"});
  return <div className="jarvis-console-audit">
    {!compact&&<div className="jarvis-admin-audit-toolbar">
      <label><UiText value="Search activity"/><input type="search" value={query} placeholder={t("Search activity")} onChange={e=>setQuery(e.target.value)}/></label>
      <label><UiText value="Action"/><select value={action} onChange={e=>setAction(e.target.value)}><option value="">{t("All actions")}</option>{actions.map(a=><option key={a} value={a}>{t(auditActionLabel(a))}</option>)}</select></label>
      <label><UiText value="Actor"/><select value={actor} onChange={e=>setActor(e.target.value)}><option value="">{t("All actors")}</option>{actors.map(a=><option value={a} key={a}>{names.get(a)??a}</option>)}</select></label>
    </div>}
    <p className="jarvis-console-caption">{visible.length} / {data.audit.length} <UiText value="recent recorded changes"/> <span><UiText value="Yerevan time"/></span></p>
    {visible.length?<div className="jarvis-admin-table-region" role="region" tabIndex={0} aria-label={t("Audit history")}>
      <table className="jarvis-admin-table jarvis-audit-table"><thead><tr><th scope="col" aria-sort={descending?"descending":"ascending"}><button type="button" onClick={()=>setDescending(!descending)}><UiText value="Time"/><ArrowUpDown size={13}/></button></th><th scope="col"><UiText value="Action"/></th><th scope="col"><UiText value="Actor"/></th><th scope="col"><UiText value="Record"/></th></tr></thead>
      <tbody>{visible.map(entry=><tr key={entry.id}>
        <td><time dateTime={entry.created_at}>{timeFormat.format(new Date(entry.created_at))}</time></td>
        <td><strong>{t(auditActionLabel(entry.action))}</strong><small>{displayLabel(entry.action.replaceAll("_"," "))}</small></td>
        <td>{names.get(entry.actor_id)??entry.actor_id}</td>
        <td>{names.get(entry.resource_id)??entry.resource_id}</td>
      </tr>)}</tbody></table>
    </div>:<p className="jarvis-empty-state"><UiText value={data.audit.length?"No matching activity":"No admin changes recorded yet."}/></p>}
  </div>;
}

export function AdminOverview({data,language}:{data:Workspace;language:string}) {
  const c=adminCounts(data.users),dest=(path:string)=>path+"?lang="+language;
  const links=[
    ["/account/admin/users","Users & access","Manage membership, invitations and access.",UsersRound,c.total],
    ["/account/admin/group","Student groups","Organize students by program and year.",GraduationCap,data.groups.length],
    ["/account/admin/course","Courses","Maintain the university course catalog.",BookOpen,data.courses.length],
    ["/account/admin/offering","Course offerings","Connect courses, groups and fixed semesters.",Layers3,data.offerings.length],
    ["/account/admin/timetable","Timetable","Manage official teaching schedules.",CalendarDays,null],
    ["/account/admin/audit","Audit history","Review recorded administrative changes.",ClipboardList,data.audit.length],
  ] as const;
  return <div className="jarvis-console-overview">
    <AdminPeopleMetrics data={data}/>
    <div className="jarvis-console-quick-grid">
      {links.map(([path,title,description,Icon,count])=><Link href={dest(path)} key={path} className="jarvis-console-link-card"><span className="jarvis-console-icon"><Icon size={20}/></span><div><h4><UiText value={title}/></h4><p><UiText value={description}/></p></div>{count!==null&&<strong>{count}</strong>}<ArrowRight size={17} aria-hidden="true"/></Link>)}
    </div>
    <section className="jarvis-console-section">
      <div className="jarvis-console-section-heading"><div><h4><UiText value="Role-based access"/></h4><p><UiText value="Fixed roles with separate library editing permissions."/></p></div><ShieldCheck size={21}/></div>
      <div className="jarvis-console-role-grid">
        {([["student","Student","Personal academic workspace and enrolled courses."],["lecturer","Lecturer","Teaching tools and assigned courses."],["admin","Administrator","University administration with mandatory MFA."]] as const).map(([role,title,description])=>
          <div key={role}><span className="jarvis-role-chip" data-role={role}><UiText value={title}/></span><strong>{c[role]}</strong><p><UiText value={description}/></p></div>)}
      </div>
      <Link href={dest("/library/digital")+"#library-access"} className="jarvis-console-secondary-link"><KeyRound size={17}/><span><UiText value="Library requests & editors"/></span><ArrowRight size={16}/></Link>
      <p className="jarvis-console-caption"><UserRoundCheck size={15}/><UiText value="Library editing is granted individually; it is not an administrator role."/></p>
    </section>
    <section className="jarvis-console-section">
      <div className="jarvis-console-section-heading"><div><h4><UiText value="Recent activity"/></h4><p><UiText value="Latest recorded administrative changes."/></p></div><Link href={dest("/account/admin/audit")} className="jarvis-secondary-button"><UiText value="View audit history"/> <ArrowRight size={15}/></Link></div>
      <AdminAuditPanel data={data} language={language} compact/>
    </section>
  </div>;
}

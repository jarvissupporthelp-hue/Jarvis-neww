"use client";

import { ArrowRight, BookOpen, CalendarDays, ClipboardList, FileText, GraduationCap, LayoutDashboard, ListChecks, Search, Sparkles, Users } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CourseResources } from "@/app/resources/workspace";
import { getClient } from "@/lib/browser-supabase";
import type { CourseAssignment } from "@/lib/course-assignments";
import { displayLabel } from "@/lib/display-label";
import { academicPortal, academicPortalDesign } from "@/lib/locales";
import { workspaceText, type WorkspaceLanguage } from "@/lib/workspace-language";
import { readPortalSnapshot, type PortalOffering, type PortalSnapshot } from "./portal-types";
import { assignmentDateTime, courseLabel, filterPortalAssignments, filterPortalCourses, type DeadlineFilter } from "./portal-directory";

type Page = "overview" | "courses" | "assignments";
type Localized = { locale: WorkspaceLanguage };
const panel = "jarvis-console-section jarvis-portal-panel";
const PAGE_SIZE = 12;

function CourseCard({ item, locale }: Localized & {item: PortalOffering}) {
  const copy=academicPortal[locale];
  return <li className="jarvis-portal-course-card">
    <div className="jarvis-portal-course-top"><span className="jarvis-console-icon"><BookOpen size={20}/></span><span className="jarvis-role-chip">{displayLabel(item.semester.name)}</span></div>
    <div><h3>{item.course.name}</h3><p>{[item.course.code,item.group?.name].filter(Boolean).join(" - ")}</p></div>
    <Link href={`/academics/courses/${item.id}?lang=${locale}`} prefetch={false} className="jarvis-portal-open" aria-label={`${copy.open}: ${courseLabel(item)}`}>{copy.open}<ArrowRight size={16} aria-hidden="true"/></Link>
  </li>;
}

function CourseDirectory({ courses, locale, preview=false }: Localized & {courses:PortalOffering[];preview?:boolean}) {
  const copy=academicPortal[locale], d=academicPortalDesign[locale];
  const [search,setSearch]=useState(""); const [semester,setSemester]=useState(""); const [group,setGroup]=useState(""); const [limit,setLimit]=useState(PAGE_SIZE);
  const semesters=useMemo(()=>[...new Set(courses.map(c=>c.semester.name))].sort((a,b)=>a.localeCompare(b,locale)),[courses,locale]);
  const groups=useMemo(()=>[...new Set(courses.flatMap(c=>c.group?[c.group.name]:[]))].sort((a,b)=>a.localeCompare(b,locale)),[courses,locale]);
  const filtered=useMemo(()=>filterPortalCourses(courses,search,semester,group,locale),[courses,search,semester,group,locale]);
  const visible=filtered.slice(0,preview?4:limit);
  return <section className={panel} aria-labelledby="portal-courses">
    <div className="jarvis-portal-heading"><div><h2 id="portal-courses">{preview?copy.courses:d.courseDirectory}</h2><p>{d.courseHelp}</p></div>{preview&&<Link className="ui-action-secondary" href={`/academics/courses?lang=${locale}`}>{d.viewCourses}<ArrowRight size={15} aria-hidden="true"/></Link>}</div>
    {!preview&&courses.length>0&&<div className="jarvis-portal-filters">
      <label>{d.searchCourses}<input type="search" value={search} onChange={e=>{setSearch(e.target.value);setLimit(PAGE_SIZE)}} placeholder={d.searchCourses}/></label>
      <label>{d.semester}<select value={semester} onChange={e=>{setSemester(e.target.value);setLimit(PAGE_SIZE)}}><option value="">{d.allSemesters}</option>{semesters.map(value=><option key={value} value={value}>{displayLabel(value)}</option>)}</select></label>
      <label>{d.group}<select value={group} onChange={e=>{setGroup(e.target.value);setLimit(PAGE_SIZE)}}><option value="">{d.allGroups}</option>{groups.map(value=><option key={value} value={value}>{value}</option>)}</select></label>
      <button className="ui-action-secondary" type="button" disabled={!search&&!semester&&!group} onClick={()=>{setSearch("");setSemester("");setGroup("");setLimit(PAGE_SIZE)}}>{d.clear}</button>
    </div>}
    {!preview&&<p className="jarvis-portal-count" role="status">{d.count}: {visible.length} / {filtered.length}</p>}
    {!courses.length?<p className="jarvis-portal-empty">{copy.empty}</p>:!visible.length?<p className="jarvis-portal-empty">{d.noCourses}</p>:<ul className="jarvis-portal-courses">{visible.map(item=><CourseCard key={item.id} item={item} locale={locale}/>)}</ul>}
    {!preview&&visible.length<filtered.length&&<button className="ui-action-secondary mt-4" type="button" onClick={()=>setLimit(n=>n+PAGE_SIZE)}>{d.more}</button>}
  </section>;
}

function AssignmentRow({ item, course, past, locale }:Localized & {item:CourseAssignment;course?:PortalOffering;past:boolean}) {
  const d=academicPortalDesign[locale];
  const datetime=assignmentDateTime(item);
  const formatted = new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Yerevan"}).format(Date.parse(datetime));
  return <li className="jarvis-portal-assignment">
    <div className="jarvis-portal-assignment-head"><span className="jarvis-console-icon"><ClipboardList size={18}/></span><div><h3>{item.title}</h3>{course&&<p>{course.course.name}</p>}<time dateTime={datetime}>{formatted}</time></div><span className="jarvis-teaching-deadline-chip" data-past={past}>{past?d.pastOnly:d.upcomingOnly}</span></div>
    <details><summary>{d.showBrief}</summary><p className="whitespace-pre-wrap break-words">{item.brief||"—"}</p>{course&&<Link href={`/academics/courses/${course.id}?lang=${locale}`} className="jarvis-portal-assignment-link">{academicPortal[locale].open}<ArrowRight size={14} aria-hidden="true"/></Link>}</details>
  </li>;
}
function AssignmentTimeline({ data, locale, now, preview=false, offering, refreshing, retry }: Localized & {data:PortalSnapshot;now:number;preview?:boolean;offering?:PortalOffering;refreshing:boolean;retry:()=>void}) {
  const d=academicPortalDesign[locale], copy=academicPortal[locale];
  const [search,setSearch]=useState(""); const [course,setCourse]=useState(""); const [deadline,setDeadline]=useState<DeadlineFilter>("all");
  const [limit,setLimit]=useState(PAGE_SIZE);
  const result=useMemo(()=>filterPortalAssignments(data.assignments??[],data.courses,search,course,preview?"upcoming":deadline,now),[data.assignments,data.courses,search,course,deadline,now,preview]);
  const byId=useMemo(()=>new Map(data.courses.map(c=>[c.id.toLowerCase(),c])),[data.courses]);
  const courseChoices=useMemo(()=>filterPortalCourses(data.courses,"","","",locale),[data.courses,locale]);
  const total=result.upcoming.length+result.past.length;
  const upcoming=result.upcoming.slice(0,preview?4:limit), past=result.past.slice(0,Math.max(0,limit-upcoming.length));
  const count=upcoming.length+past.length;
  const group=(items:CourseAssignment[],elapsed:boolean)=><div className="jarvis-portal-deadline-group"><h3>{elapsed?d.past:d.upcoming} <span>{elapsed?result.past.length:result.upcoming.length}</span></h3><ul>{items.map(item=><AssignmentRow key={item.id} item={item} course={offering?undefined:byId.get(item.offering_id.toLowerCase())} locale={locale} past={elapsed}/>)}</ul></div>;
  return <section className={panel} aria-labelledby="portal-assignments">
    <div className="jarvis-portal-heading"><div><h2 id="portal-assignments">{preview?d.nextDeadlines:copy.assignments}</h2><p>{preview?d.dateZone:`${d.deadlineHelp} ${d.dateZone}.`}</p></div>{preview&&<Link href={`/academics/assignments?lang=${locale}`} className="ui-action-secondary">{d.viewAssignments}<ArrowRight size={15} aria-hidden="true"/></Link>}</div>
    {data.assignments===null?<div role="status" className="jarvis-portal-empty"><p>{refreshing?copy.loading:d.unavailable}</p><button type="button" className="ui-action-secondary mt-3" disabled={refreshing} onClick={retry}>{copy.retry}</button></div>:<>
      {!preview&&data.assignments.length>0&&<div className="jarvis-portal-filters">
        <label>{d.searchAssignments}<input type="search" value={search} placeholder={d.searchAssignments} onChange={e=>{setSearch(e.target.value);setLimit(PAGE_SIZE)}}/></label>
        {!offering&&<label>{d.course}<select value={course} onChange={e=>{setCourse(e.target.value);setLimit(PAGE_SIZE)}}><option value="">{d.allCourses}</option>{courseChoices.map(item=><option value={item.id} key={item.id}>{courseLabel(item)}</option>)}</select></label>}
        <label>{d.deadline}<select value={deadline} onChange={e=>{setDeadline(e.target.value as DeadlineFilter);setLimit(PAGE_SIZE)}}><option value="all">{d.allDeadlines}</option><option value="upcoming">{d.upcomingOnly}</option><option value="past">{d.pastOnly}</option></select></label>
        <button className="ui-action-secondary" type="button" disabled={!search&&!course&&deadline==="all"} onClick={()=>{setSearch("");setCourse("");setDeadline("all");setLimit(PAGE_SIZE)}}>{d.clear}</button>
      </div>}
      {!preview&&<p className="jarvis-portal-count" role="status">{d.count}: {count} / {total}</p>}
      {!data.assignments.length?<p className="jarvis-portal-empty">{copy.noAssignments}</p>:!total?<p className="jarvis-portal-empty">{preview?d.noUpcoming:d.noMatches}</p>:<div className="jarvis-portal-timeline">{upcoming.length>0&&group(upcoming,false)}{past.length>0&&group(past,true)}</div>}
      {!preview&&count<total&&<button className="ui-action-secondary mt-4" type="button" onClick={()=>setLimit(n=>n+PAGE_SIZE)}>{d.more}</button>}
    </>}
  </section>;
}

export function AcademicPortal({ locale, page, offeringId }: Localized & {page:Page;offeringId?:string}) {
  const copy=academicPortal[locale],d=academicPortalDesign[locale];
  const [response,setResponse]=useState<{data?:PortalSnapshot;status:number}>();
  const [attempt,setAttempt]=useState(0);
  const [refreshing,setRefreshing]=useState(false);
  const [now,setNow]=useState(()=>Date.now());
  const lang=`lang=${locale}`;
  const title=page==="overview"?copy.title:page==="courses"?copy.courses:copy.assignments;
  const data=response?.data, offering=offeringId?data?.courses[0]:undefined;
  useEffect(()=>{
    const tick=()=>setNow(Date.now());const timer=window.setInterval(tick,30_000);
    window.addEventListener("focus",tick);return()=>{window.clearInterval(timer);window.removeEventListener("focus",tick)};
  },[]);
  useEffect(()=>{
    const controller=new AbortController();
    void (async()=>{
      try {
        const {data:{session},error:authError}=await getClient().auth.getSession();
        if(authError)throw authError;
        if(!session){if(!controller.signal.aborted)setResponse({status:401});return;}
        const query=offeringId?`?offering=${encodeURIComponent(offeringId)}`:page==="assignments"?"?view=assignments":page==="overview"?"?view=overview":"";
        const result=await fetch(`/api/academic-portal${query}`,{cache:"no-store",signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15_000)]),headers:{Authorization:`Bearer ${session.access_token}`}});
        const parsed=result.ok?readPortalSnapshot(await result.json(),offeringId):null;
        if(!controller.signal.aborted){setResponse(parsed?{status:200,data:parsed}:{status:[401,403,404].includes(result.status)?result.status:503});setNow(Date.now());}
      } catch {if(!controller.signal.aborted)setResponse({status:503});}
      finally {if(!controller.signal.aborted)setRefreshing(false);}
    })();
    return()=>controller.abort();
  },[attempt,offeringId,page]);
  function retry(){setRefreshing(true);setAttempt(n=>n+1);}
  const metrics=data&&[
    ...(offering?[]:[{label:d.accessibleCourses,value:data.courses.length},{label:d.semesters,value:new Set(data.courses.map(c=>c.semester.name)).size}]),
    ...(data.role==="admin"||page==="courses"&&!offering?[{label:d.groups,value:new Set(data.courses.flatMap(c=>c.group?[c.group.name]:[])).size}]:[
      {label:d.published,value:data.assignments?.length??null},
      {label:d.upcoming,value:data.assignments?.filter(a=>Date.parse(assignmentDateTime(a))>=now).length??null}]),
  ];
  const shortcuts=data?.role==="admin"?[
    {href:"/account/admin/group",label:workspaceText(locale,"Student groups"),icon:Users},{href:"/account/admin/offering",label:workspaceText(locale,"Course offerings"),icon:BookOpen},{href:"/account/admin/timetable",label:copy.calendar,icon:CalendarDays}
  ]:data?.role==="lecturer"?[
    {href:"/lecturer",label:copy.lecturer,icon:GraduationCap},{href:"/account/calendar",label:copy.calendar,icon:CalendarDays},{href:"/resources",label:d.allResources,icon:FileText}
  ]:[{href:"/account/calendar",label:d.openCalendar,icon:CalendarDays},{href:"/account/tasks",label:workspaceText(locale,"My tasks"),icon:ListChecks},{href:"/study-plans",label:copy.plans,icon:BookOpen},{href:"/resources",label:d.allResources,icon:FileText}];
  const nav=[{href:"/academics",name:copy.overview,key:"overview",icon:LayoutDashboard},{href:"/academics/courses",name:copy.courses,key:"courses",icon:BookOpen},...(data?.role!=="admin"?[{href:"/academics/assignments",name:copy.assignments,key:"assignments",icon:ClipboardList}]:[])];
  return <main className="jarvis-academic-portal space-y-5" lang={locale}>
    <header className="jarvis-console-header">
      <div><p className="jarvis-console-breadcrumb"><Link href={data?`/account?${lang}`:`/?${lang}`}>{data?workspaceText(locale,data.role==="admin"?"Administration":"My day"):copy.home}</Link><span aria-hidden="true">/</span><span>{copy.title}</span>{offering&&<><span aria-hidden="true">/</span><Link href={`/academics/courses?${lang}`}>{copy.courses}</Link></>}</p><h1>{offering?.course.name??title}</h1><p>{offering?[offering.course.code,offering.group?.name,displayLabel(offering.semester.name)].filter(Boolean).join(" - "):copy.description}</p></div>
      {data&&<div className="jarvis-console-header-actions"><button type="button" disabled={refreshing} className="ui-action-secondary" onClick={retry}>{refreshing?copy.loading:d.refresh}</button>{offering&&<Link href={`/academics/courses?${lang}`} className="ui-action-secondary">{d.backCourses}</Link>}</div>}
    </header>
    {!response&&<div role="status" className={panel}>{copy.loading}</div>}
    {response?.status===401&&<section className={panel}><p>{copy.signedOut}</p><Link href={`/account?${lang}`} className="ui-action-secondary mt-3">{copy.signIn}</Link></section>}
    {response?.status===403&&<p role="status" className={panel}>{copy.denied}</p>}
    {response?.status===404&&<p role="status" className={panel}>{copy.missing}</p>}
    {response&&response.status>=500&&<div role="status" className={panel}><p>{refreshing?copy.loading:copy.failed}</p><button type="button" className="ui-action-secondary mt-3" disabled={refreshing} onClick={retry}>{copy.retry}</button></div>}
    {data&&<>
      <nav className="jarvis-portal-nav" aria-label={copy.title}>{nav.map(({href,name,key,icon:Icon})=><Link key={key} href={`${href}?${lang}`} aria-current={page===key?"page":undefined}><Icon size={17} aria-hidden="true"/>{name}</Link>)}</nav>
      {metrics&&metrics.length>0&&<div className="jarvis-portal-metrics">{metrics.map(({label,value})=><div className="jarvis-console-metric" key={label}><span>{label}</span><strong>{value??"—"}</strong></div>)}</div>}
      {page==="overview"&&<>
        <section className={panel} aria-label={d.quickAccess}><div className="jarvis-portal-heading"><h2>{d.quickAccess}</h2></div><div className="jarvis-portal-shortcuts">{shortcuts.map(({href,label,icon:Icon})=><Link key={href} href={`${href}?${lang}`} className="jarvis-console-link-card" prefetch={false}><span className="jarvis-console-icon"><Icon size={19}/></span><div><h3>{label}</h3></div><ArrowRight size={16} aria-hidden="true"/></Link>)}</div></section>
        <div className={`jarvis-portal-overview${data.role==="admin"?" is-admin":""}`}><CourseDirectory courses={data.courses} locale={locale} preview/>{data.role!=="admin"&&<AssignmentTimeline data={data} locale={locale} now={now} preview refreshing={refreshing} retry={retry}/>}</div>
      </>}
      {page==="courses"&&!offering&&<CourseDirectory courses={data.courses} locale={locale}/>}
      {offering&&data.role!=="admin"&&<>
        <nav className="jarvis-portal-shortcuts" aria-label={d.courseNavigation}>
          <a className="jarvis-console-link-card" href="#portal-assignments"><span className="jarvis-console-icon"><ClipboardList size={19}/></span><div><h3>{copy.assignments}</h3><p>{d.assignmentHelp}</p></div><ArrowRight size={16} aria-hidden="true"/></a>
          <a className="jarvis-console-link-card" href="#portal-resources"><span className="jarvis-console-icon"><FileText size={19}/></span><div><h3>{copy.resources}</h3><p>{d.materialsHelp}</p></div><ArrowRight size={16} aria-hidden="true"/></a>
          {data.role==="student"?<><Link className="jarvis-console-link-card" href={`/chat?${lang}&offering=${offering.id}`}><span className="jarvis-console-icon"><Sparkles size={19}/></span><div><h3>{copy.ask}</h3></div><ArrowRight size={16} aria-hidden="true"/></Link><Link className="jarvis-console-link-card" href={`/chat?${lang}&offering=${offering.id}&mode=course-pdfs`}><span className="jarvis-console-icon"><Search size={19}/></span><div><h3>{copy.search}</h3></div><ArrowRight size={16} aria-hidden="true"/></Link></>:<Link className="jarvis-console-link-card" href={`/lecturer/${offering.id}?${lang}`}><span className="jarvis-console-icon"><GraduationCap size={19}/></span><div><h3>{d.goToTeaching}</h3></div><ArrowRight size={16} aria-hidden="true"/></Link>}
        </nav>
      </>}
      {data.role!=="admin"&&(page==="assignments"||offering)&&<AssignmentTimeline locale={locale} data={data} now={now} offering={offering} refreshing={refreshing} retry={retry}/>}
      {offering&&data.role!=="admin"&&<section className={panel} aria-labelledby="portal-resources"><div className="jarvis-portal-heading"><div><h2 id="portal-resources">{copy.resources}</h2><p>{d.materialsHelp}</p></div></div><CourseResources offeringId={offering.id}/></section>}
    </>}
  </main>;
}

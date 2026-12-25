"use client";
import { displayLabel } from "@/lib/display-label";
import {UiText, useInterfaceCopy, InterfaceLanguage} from "@/app/components/interface-language";
import {BookOpen, CalendarDays, ClipboardList, FileText, LockKeyhole, ArrowRight, GraduationCap} from "lucide-react";
import {teachingSectionFromHash, teachingMatches, yerevanTimestamp, isPastDeadline, type TeachingSection} from "@/lib/teaching-workspace";


import Link from "next/link";
import { useContext, useEffect, useRef, useState, type FormEvent } from "react";
import { getAccessToken } from "@/lib/browser-supabase";
import type { CourseAssignment } from "@/lib/course-assignments";
import { CourseResources } from "../resources/workspace";
import { Timetable } from "../account/timetable";
import { LecturerPrivateVault } from "./private-vault";

type Offering = {
  id: string;
  course: { name: string; code: string };
  group: { name: string };
  semester: { name: string };
};
type WorkspaceData = { courses: Offering[] } | { course: Offering; assignments: CourseAssignment[] };

const field = "block w-full rounded border border-[#789181] bg-white p-2";
const card = "jarvis-panel space-y-3";
const teachingTabs: {id:TeachingSection;label:string;hash:string;icon:typeof BookOpen}[]=[{id:"overview",label:"Course overview",hash:"#overview",icon:GraduationCap},{id:"assignments",label:"Assignments",hash:"#assignments",icon:ClipboardList},{id:"resources",label:"Course PDFs",hash:"#course-pdf-resources",icon:FileText},{id:"profile",label:"Teaching profile",hash:"#teaching-profile",icon:BookOpen},{id:"private",label:"Private materials",hash:"#private-materials",icon:LockKeyhole}];

function CoursePage({ offering, initialAssignments }: { offering: Offering; initialAssignments: CourseAssignment[] }) {
  const t=useInterfaceCopy();
  const [activeTab,setActiveTab]=useState<TeachingSection>("overview");
  const [assignmentSearch,setAssignmentSearch]=useState("");
  const [deadlineFilter,setDeadlineFilter]=useState<"all"|"upcoming"|"past">("all");
  const [assignments, setAssignments] = useState(initialAssignments);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [profile, setProfile] = useState({ professor_name: "", course_plan: "", teaching_style: "", explanation_preferences: "", assessment_style: "", course_rules: "" });
  const [profileStatus, setProfileStatus] = useState<"loading" | "ready" | "error">("loading");
  const [profileRetry, setProfileRetry] = useState(0);
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileMessage, setProfileMessage] = useState("");
  const [profileError, setProfileError] = useState("");
  const pending = useRef<{ id: string; details: string } | null>(null);
  const now=yerevanTimestamp();
  const today=now.slice(0,10);
  const upcoming=assignments.filter(item=>!isPastDeadline(item,now));
  const filteredAssignments=assignments.filter(item=>teachingMatches(assignmentSearch,item.title,item.brief)
    &&(deadlineFilter==="all"||(deadlineFilter==="past")===isPastDeadline(item,now)));
  useEffect(()=>{
    let active=true;
    const sync=()=>{if(active)setActiveTab(teachingSectionFromHash(window.location.hash))};
    queueMicrotask(sync);window.addEventListener("hashchange",sync);
    return()=>{active=false;window.removeEventListener("hashchange",sync)};
  },[]);
  function activate(id:TeachingSection) {
    setActiveTab(id);
    const hash=teachingTabs.find(tab=>tab.id===id)?.hash??"#overview";
    window.history.replaceState(window.history.state,"",hash);
  }

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const token = await getAccessToken();
        const response = await fetch(`/api/lecturer/profile?course=${encodeURIComponent(offering.id)}`, {
          headers: { Authorization: `Bearer ${token ?? ""}` },
        });
        const result = await response.json();
        if (!active) return;
        if (!response.ok) {
          setProfileStatus("error");
          setProfileError(result.error ?? "Could not load the teaching profile.");
          return;
        }
        setProfile({
          professor_name: result.profile.professor_name ?? "",
          course_plan: result.profile.course_plan ?? "",
          teaching_style: result.profile.teaching_style ?? "",
          explanation_preferences: result.profile.explanation_preferences ?? "",
          assessment_style: result.profile.assessment_style ?? "",
          course_rules: result.profile.course_rules ?? "",
        });
        setProfileStatus("ready");
      } catch { if (active) { setProfileStatus("error"); setProfileError("Could not load the teaching profile."); } }
    })();
    return () => { active = false; };
  }, [offering.id, profileRetry]);

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (profileBusy || profileStatus !== "ready") return;
    setProfileBusy(true); setProfileError(""); setProfileMessage("");
    try {
      const token = await getAccessToken();
      const response = await fetch("/api/lecturer/profile", {
        method: "PUT", headers: { Authorization: `Bearer ${token ?? ""}`, "Content-Type": "application/json" },
        body: JSON.stringify({ ...profile, offeringId: offering.id }),
      });
      const result = await response.json();
      if (!response.ok) { setProfileError(result.error ?? "Could not save the teaching profile."); return; }
      setProfileMessage("Teaching profile saved. JARVIS will use it for enrolled students in this course.");
    } catch { setProfileError("Could not save the teaching profile. Try again."); }
    finally { setProfileBusy(false); }
  }

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    const details = JSON.stringify(fields);
    if (pending.current?.details !== details) pending.current = { id: crypto.randomUUID(), details };
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const token = await getAccessToken();
      const response = await fetch("/api/lecturer", {
        method: "POST",
        headers: { Authorization: `Bearer ${token ?? ""}`, "Content-Type": "application/json" },
        body: JSON.stringify({ ...fields, offeringId: offering.id, id: pending.current.id }),
      });
      const result = await response.json();
      if (!response.ok) {
        setError(result.error ?? "Could not publish the assignment.");
        return;
      }
      setAssignments((items) => [...items.filter((item) => item.id !== result.id), result]
        .sort((a, b) => a.due_on.localeCompare(b.due_on) || a.due_at.localeCompare(b.due_at) || a.id.localeCompare(b.id)));
      pending.current = null;
      form.reset();
      setMessage("Assignment published to enrolled students.");
    } catch {
      setError("Could not confirm publication. Retry with the same details.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="jarvis-lecturer-workspace jarvis-teaching-console">
      <header className="jarvis-console-header">
        <div><p className="jarvis-console-breadcrumb"><UiText value="Lecturer workspace"/> <span aria-hidden="true">/</span> <UiText value="Course workspace"/></p>
          <h1>{offering.course.name}</h1>
          <p>{offering.course.code} - {offering.group.name} - {displayLabel(offering.semester.name)}</p>
        </div>
        <span className="jarvis-console-security"><GraduationCap size={17}/><UiText value="Assigned teaching course"/></span>
      </header>
      <nav className="jarvis-teaching-nav" aria-label={t("Course workspace sections")}>
        {teachingTabs.map(({id,label,icon:Icon})=><button type="button" key={id} aria-pressed={activeTab===id} data-teaching-tab={id} onClick={()=>activate(id)}><Icon size={17}/><UiText value={label}/></button>)}
      </nav>
      <div hidden={activeTab!=="overview"} className="jarvis-teaching-tab">
        <div className="jarvis-teaching-metrics" aria-label={t("Course overview")}>
          <div className="jarvis-console-metric"><span><UiText value="Published assignments"/></span><strong>{assignments.length}</strong></div>
          <div className="jarvis-console-metric" data-tone="active"><span><UiText value="Upcoming deadlines"/></span><strong>{upcoming.length}</strong></div>
          <div className="jarvis-console-metric"><span><UiText value="Past deadlines"/></span><strong>{assignments.length-upcoming.length}</strong></div>
        </div>
        <div className="jarvis-teaching-quick-grid">
          {teachingTabs.filter(tab=>tab.id!=="overview").map(({id,label,icon:Icon})=><button type="button" key={id} className="jarvis-console-link-card" onClick={()=>activate(id)}>
            <span className="jarvis-console-icon"><Icon size={20}/></span><div><h3><UiText value={label}/></h3><p><UiText value={id==="assignments"?"Publish and review deadlines.":id==="resources"?"Share PDFs with enrolled students.":id==="profile"?"Set student-visible teaching guidance.":"Manage your own confidential materials."}/></p></div><ArrowRight size={16}/>
          </button>)}
        </div>
        <section className={card}>
          <div className="jarvis-console-section-heading"><div><h2 className="text-lg font-semibold"><UiText value="Upcoming deadlines"/></h2><p><UiText value="Yerevan time"/></p></div><button type="button" className="jarvis-secondary-button" onClick={()=>activate("assignments")}><UiText value="View assignments"/></button></div>
          {upcoming.length?<ul className="jarvis-teaching-agenda">{upcoming.slice(0,5).map(item=><li key={item.id}><CalendarDays size={18}/><div><strong>{item.title}</strong><small>{item.due_on} - {item.due_at.slice(0,5)}</small></div></li>)}</ul>:<p className="jarvis-empty-state"><UiText value="No upcoming assignment deadlines."/></p>}
        </section>
      </div>
      <div hidden={activeTab!=="profile"} className="jarvis-teaching-tab" id="teaching-profile">
      <form className={card} onSubmit={saveProfile}>
        <div className="jarvis-console-section-heading"><div><h2 className="text-xl font-semibold"><UiText value="Student-visible teaching profile"/></h2><p><UiText value="Configure how JARVIS supports this course."/></p></div></div>
        <div className="jarvis-teaching-visibility"><BookOpen size={18}/><p><UiText value="Visible to enrolled students and available in their JARVIS answers. Keep confidential drafts in Private materials."/></p></div>
        {profileStatus === "loading" && <p role="status"><UiText value="Loading teaching profile…"/></p>}
        {profileStatus === "error" && <button type="button" className="jarvis-secondary-button" onClick={() => { setProfileStatus("loading"); setProfileError(""); setProfileRetry(n => n + 1); }}><UiText value="Retry loading profile"/></button>}
        <fieldset className="jarvis-teaching-profile-grid" disabled={profileBusy || profileStatus !== "ready"}>
          <label className="block jarvis-teaching-full"><UiText value="Professor name"/><input className={field} maxLength={160} value={profile.professor_name} onChange={(event) => setProfile({ ...profile, professor_name: event.target.value })} placeholder="Name as students will ask for it" /></label>
          <label className="block jarvis-teaching-full"><UiText value="Course plan and exam or project requirements"/><textarea className={field} rows={5} maxLength={5000} value={profile.course_plan} onChange={(event) => setProfile({ ...profile, course_plan: event.target.value })} placeholder="Topics, assessment format, deliverables, evaluation criteria, and preparation strategy from approved course materials." /></label>
          <label className="block"><UiText value="Teaching approach"/><textarea className={field} rows={3} maxLength={2000} value={profile.teaching_style} onChange={(event) => setProfile({ ...profile, teaching_style: event.target.value })} placeholder="For example: start with intuition, then define terms and derive the formula." /></label>
          <label className="block"><UiText value="How to explain and solve exercises"/><textarea className={field} rows={3} maxLength={2000} value={profile.explanation_preferences} onChange={(event) => setProfile({ ...profile, explanation_preferences: event.target.value })} placeholder="Preferred steps, notation, examples, and common mistakes to point out." /></label>
          <label className="block"><UiText value="Assessment expectations"/><textarea className={field} rows={3} maxLength={2000} value={profile.assessment_style} onChange={(event) => setProfile({ ...profile, assessment_style: event.target.value })} placeholder="Question types, expected answer format, and what earns credit." /></label>
          <label className="block"><UiText value="Course-specific rules"/><textarea className={field} rows={3} maxLength={2000} value={profile.course_rules} onChange={(event) => setProfile({ ...profile, course_rules: event.target.value })} placeholder="Verified course rules JARVIS should follow. Avoid private student information." /></label>
          <button className="jarvis-primary-button jarvis-teaching-full" disabled={profileBusy}><UiText value={profileBusy ? "Saving…" : "Save teaching profile"}/></button>
        </fieldset>
        {profileError && <p role="alert"><UiText value={profileError}/></p>}{profileMessage && <p role="status"><UiText value={profileMessage}/></p>}
      </form>
      </div>
      <div hidden={activeTab!=="private"} className="jarvis-teaching-tab" id="private-materials"><LecturerPrivateVault offeringId={offering.id}/></div>
      <div hidden={activeTab!=="assignments"} className="jarvis-teaching-tab" id="assignments">
      <div className="jarvis-teaching-assignment-layout">
      <form id="publish-assignment" className={card} onSubmit={publish}>
        <div className="jarvis-section-heading"><div><span className="jarvis-eyebrow"><UiText value="Publish to students"/></span><h2 className="text-xl font-semibold"><UiText value={"Create an assignment"}/></h2></div></div>
        <p><UiText value="Enrolled students in"/> {offering.group.name} <UiText value="can read the brief and see the deadline on their dashboard and calendar."/></p>
        <fieldset className="space-y-3" disabled={busy}>
          <label className="block"><UiText value="Title"/><input className={field} name="title" maxLength={120} required /></label>
          <label className="block"><UiText value={"Brief and submission instructions"}/><textarea className={field} name="brief" rows={4} maxLength={4000} required /></label>
          <div className="grid gap-2 sm:grid-cols-2">
            <label><UiText value="Due date"/><input className={field} type="date" name="dueOn" min={today} required /></label>
            <label><UiText value="Due time (Yerevan)"/><input className={field} type="time" name="dueAt" defaultValue="23:59" required /></label>
          </div>
          <button className="rounded jarvis-primary-button px-4 py-2 text-white disabled:opacity-50">
            <UiText value={busy ? "Publishing…" : "Publish assignment"}/>
          </button>
        </fieldset>
        {error && <p role="alert"><UiText value={error}/></p>}
        {message && <p role="status"><UiText value={message}/></p>}
      </form>
      <section className={card} id="published-assignments">
        <div className="jarvis-section-heading"><div><span className="jarvis-eyebrow"><UiText value="Coursework"/></span><h2 className="text-xl font-semibold"><UiText value="Published assignments"/></h2></div><span className="jarvis-counter">{assignments.length}</span></div>
        <div className="jarvis-teaching-filter"><label><UiText value="Search assignments"/><input className={field} type="search" value={assignmentSearch} onChange={e=>setAssignmentSearch(e.target.value)}/></label>
          <label><UiText value="Deadline"/><select className={field} value={deadlineFilter} onChange={e=>setDeadlineFilter(e.target.value as typeof deadlineFilter)}><option value="all">{t("All deadlines")}</option><option value="upcoming">{t("Upcoming")}</option><option value="past">{t("Past")}</option></select></label></div>
        <p className="jarvis-console-caption" role="status">{filteredAssignments.length} / {assignments.length} <UiText value="results"/></p>
        {filteredAssignments.length?<div className="jarvis-teaching-assignment-list">{filteredAssignments.map(item=><details key={item.id} className="jarvis-teaching-assignment">
          <summary><span><strong>{item.title}</strong><small>{item.due_on} - {item.due_at.slice(0,5)} <UiText value="Yerevan time"/></small></span><span className="jarvis-teaching-deadline-chip" data-past={isPastDeadline(item,now)}><UiText value={isPastDeadline(item,now)?"Past deadline":"Upcoming"}/></span></summary><p className="whitespace-pre-wrap break-words">{item.brief}</p>
        </details>)}</div>:<p className="jarvis-empty-state"><UiText value={assignments.length?"No matching assignments.":"No assignments published for this group yet."}/></p>}
      </section>
      </div>
      </div>
      <div hidden={activeTab!=="resources"} className="jarvis-teaching-tab" id="course-pdf-resources"><CourseResources offeringId={offering.id} canPublish /></div>
    </div>
  );
}

export function LecturerWorkspace({ offeringId }: { offeringId?: string }) {
  const language=useContext(InterfaceLanguage),t=useInterfaceCopy();
  const [indexTab,setIndexTab]=useState<"courses"|"schedule">("courses");
  const [courseSearch,setCourseSearch]=useState("");
  const [semesterFilter,setSemesterFilter]=useState("");
  const [groupFilter,setGroupFilter]=useState("");
  const [data, setData] = useState<WorkspaceData | null>(null);
  const [error, setError] = useState("");
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const token = await getAccessToken();
        if (controller.signal.aborted) return;
        if (!token) { setNeedsSignIn(true); return; }
        const query = offeringId ? `?course=${encodeURIComponent(offeringId)}` : "";
        const response = await fetch(`/api/lecturer${query}`, {
          headers: { Authorization: `Bearer ${token}` }, signal: controller.signal,
        });
        const result = await response.json();
        if (controller.signal.aborted) return;
        if (response.status === 401 || response.status === 403) setNeedsSignIn(true);
        else if (!response.ok) setError(result.error ?? "Could not load the lecturer workspace.");
        else setData(result);
      } catch {
        if (!controller.signal.aborted) setError("Could not load the lecturer workspace. Reload to try again.");
      }
    })();
    return () => controller.abort();
  }, [offeringId, retry]);

  if (needsSignIn) return <p><UiText value="Sign in with an active lecturer account."/> <Link href="/account" className="underline"><UiText value="Sign in"/></Link></p>;
  if (error) return <div className="jarvis-empty-state" role="alert"><strong><UiText value="Could not load your courses."/></strong><p>{error}</p><button className="jarvis-secondary-button" type="button" onClick={() => {setError(""); setRetry(n => n+1);}}><UiText value="Try again"/></button></div>;
  if (!data) return <p role="status"><UiText value="Loading lecturer workspace…"/></p>;
  if ("course" in data) return <CoursePage key={data.course.id} offering={data.course} initialAssignments={data.assignments} />;

  const visible=data.courses.filter(item=>teachingMatches(courseSearch,item.course.name,item.course.code,item.group.name,item.semester.name)&&(!semesterFilter||item.semester.name===semesterFilter)&&(!groupFilter||item.group.name===groupFilter));
  return (
    <div className="jarvis-lecturer-workspace jarvis-teaching-console">
      <header className="jarvis-console-header"><div><p className="jarvis-console-breadcrumb"><UiText value="Academic workspace"/> <span aria-hidden="true">/</span> <UiText value="Lecturer workspace"/></p>
        <h1><UiText value="Lecturer workspace"/></h1><p><UiText value="Manage your assigned courses, student groups and teaching schedule."/></p></div><span className="jarvis-console-security"><GraduationCap size={17}/><UiText value="Lecturer"/></span></header>
      <div className="jarvis-teaching-metrics" aria-label={t("Teaching summary")}>
        <div className="jarvis-console-metric"><span><UiText value="Assigned courses"/></span><strong>{data.courses.length}</strong></div>
        <div className="jarvis-console-metric"><span><UiText value="Student groups"/></span><strong>{new Set(data.courses.map(item=>item.group.name)).size}</strong></div>
        <div className="jarvis-console-metric"><span><UiText value="Semesters"/></span><strong>{new Set(data.courses.map(item=>item.semester.name)).size}</strong></div>
      </div>
      <nav className="jarvis-teaching-nav" aria-label={t("Lecturer workspace sections")}><button type="button" aria-pressed={indexTab==="courses"} data-index-tab="courses" onClick={()=>setIndexTab("courses")}><BookOpen size={17}/><UiText value="Assigned courses"/></button><button type="button" data-index-tab="schedule" aria-pressed={indexTab==="schedule"} onClick={()=>setIndexTab("schedule")}><CalendarDays size={17}/><UiText value="Teaching schedule"/></button></nav>
      <section hidden={indexTab!=="courses"} className={card+" jarvis-teaching-tab"}>
        <div className="jarvis-console-section-heading"><div><h2 className="text-xl font-semibold"><UiText value="Assigned course groups"/></h2><p><UiText value="Open a course to manage assignments and teaching materials."/></p></div></div>
        <div className="jarvis-teaching-filter jarvis-teaching-filter-three">
          <label><UiText value="Search courses"/><input className={field} type="search" value={courseSearch} onChange={e=>setCourseSearch(e.target.value)} placeholder={t("Name or course code")}/></label>
          <label><UiText value="Student group"/><select className={field} value={groupFilter} onChange={e=>setGroupFilter(e.target.value)}><option value="">{t("All groups")}</option>{[...new Set(data.courses.map(c=>c.group.name))].sort().map(g=><option key={g} value={g}>{g}</option>)}</select></label>
          <label><UiText value="Semester"/><select className={field} value={semesterFilter} onChange={e=>setSemesterFilter(e.target.value)}><option value="">{t("All semesters")}</option>{[...new Set(data.courses.map(c=>c.semester.name))].sort().map(s=><option key={s} value={s}>{displayLabel(s)}</option>)}</select></label>
        </div>
        <p className="jarvis-console-caption" role="status">{visible.length} / {data.courses.length} <UiText value="results"/></p>
        {visible.length?<div className="jarvis-admin-table-region" tabIndex={0} role="region" aria-label={t("Assigned courses")}><table className="jarvis-admin-table jarvis-teaching-course-table"><thead><tr><th scope="col"><UiText value="Course"/></th><th scope="col"><UiText value="Student group"/></th><th scope="col"><UiText value="Semester"/></th><th scope="col"><UiText value="Open course"/></th></tr></thead><tbody>
          {visible.map(item=><tr key={item.id}><td><strong>{item.course.name}</strong><small>{item.course.code}</small></td><td data-label={t("Student group")}>{item.group.name}</td><td data-label={t("Semester")}>{displayLabel(item.semester.name)}</td><td><Link className="jarvis-secondary-button" href={`/lecturer/${item.id}?lang=${language}`}><UiText value="Open course"/><ArrowRight size={15}/></Link></td></tr>)}
        </tbody></table></div>:<p className="jarvis-empty-state"><UiText value={data.courses.length?"No matching courses.":"No courses assigned yet."}/></p>}
      </section>
      <div hidden={indexTab!=="schedule"} className="jarvis-teaching-tab"><Timetable getToken={getAccessToken}/></div>
    </div>
  );
}

"use client";
import {UiText, useInterfaceCopy} from "@/app/components/interface-language";


import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useLearningData } from "@/modules/learning/storage";
import { pathways } from "./pathways";
import { teachingMatches } from "@/lib/teaching-workspace";
import { matchesOpportunity } from "./directory";
import { ClipboardList, FileText, GraduationCap, Search, ShieldCheck } from "lucide-react";
import { getAccessToken, getClient } from "@/lib/browser-supabase";
import { confirmsCareerReview, confirmsCareerSave, readCareerSnapshot, type CareerSnapshot } from "./payloads";
import { mentors, postings, skills } from "./catalog";
import { cvFields, newProfile, portfolioScore, sampleCv, stages,
  type Cv, type Profile, type Project } from "./rules";

const panel = "jarvis-console-section min-w-0";
const field = "jarvis-professional-field mt-1 block w-full text-sm";
const primary = "jarvis-primary-button inline-block min-h-11 rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-50";
const secondary = "ui-action-secondary";
const sections = ["Opportunities", "Applications", "CV builder", "Skill portfolio"] as const;
type Section = typeof sections[number] | "Review";
type Posting = typeof postings[number];
type Save = (values: Record<string, unknown>) => Promise<boolean>;
const date = (value: string) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(value));
const docs = ["Agreement", "Learning objectives", "Supervisor evaluation"];

class CareerValidationError extends Error {}

async function api(payload?: Record<string, unknown>) {
  const {data:{session}, error} = await getClient().auth.getSession();
  if (error) throw error;
  if (!session) return null;
  const token = session.access_token;
  const response = await fetch("/api/career", { method: payload ? "POST" : "GET",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: payload ? JSON.stringify(payload) : undefined, signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    if (response.status === 400 || response.status === 413) {
      const data = await response.json().catch(() => null);
      if (typeof data?.error === "string" && data.error.length <= 500) throw new CareerValidationError(data.error);
    }
    throw new Error("Career request failed.");
  }
  const data: unknown = await response.json();
  if (data === null) throw new Error("Missing Career response.");
  return data;
}

function formValues(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  return Object.fromEntries(new FormData(event.currentTarget));
}

const sampleProject: Project = {
  id: "sample", skill: "SQL", title: "University library inventory", level: 2, link: "", verified: false,
};

function WorkSample({ project }: { project: Project }) {
  function download() {
    if (!project.file) return;
    const bytes = Uint8Array.from(atob(project.file.data), (character) => character.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" }));
    const a = document.createElement("a");
    a.href = url; a.download = project.file.name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <div className="flex flex-wrap items-center gap-2 text-sm">
    {project.link && <a className="underline" href={project.link} target="_blank" rel="noreferrer">Open work sample ↗</a>}
    {project.file && <button type="button" className="underline" onClick={download}><UiText value="Download"/> {project.file.name}</button>}
    <span className="text-[var(--muted)]"><UiText value={project.verified ? "Verified" : "Unverified"}/></span>
  </div>;
}

function Opportunities({ profile, save, pending }: { profile: Profile; save: Save; pending: boolean }) {
  const t = useInterfaceCopy();
  const [type, setType] = useState("");
  const [location, setLocation] = useState("");
  const [skill, setSkill] = useState("");
  const [deadline, setDeadline] = useState("");
  const [query, setQuery] = useState("");
  const [boardOnly, setBoardOnly] = useState(false);
  const [limit, setLimit] = useState(8);
  const filtered = !!(query || type || location || skill || deadline || boardOnly);
  const filters = { type, location, skill, deadline, query, boardOnly };
  const items = postings.filter(job => matchesOpportunity(job, filters, !!profile.applications[job.id]));
  const reset = () => { setType(""); setLocation(""); setSkill(""); setDeadline(""); setQuery(""); setBoardOnly(false); setLimit(8); };
  return <section className={panel}>
    <div className="jarvis-portal-heading"><div><h2><UiText value="Opportunity directory"/></h2><p><UiText value="Practice with sample listings only. These are not verified live vacancies, and saving does not submit an application."/></p></div>
      <span className="jarvis-status-warning rounded-full px-3 py-1 text-xs font-semibold"><UiText value="Sample catalog"/></span></div>
    <div className="jarvis-portal-filters">
      <label><UiText value="Search opportunities"/><input type="search" value={query} placeholder={t("Title, employer or skill")} onChange={(e) => { setQuery(e.target.value); setLimit(8); }} /></label>
      <label><UiText value="Type"/><select value={type} onChange={(e) => { setType(e.target.value); setLimit(8); }}><option value="">{t("All types")}</option><option value="Job">{t("Job")}</option><option value="Internship">{t("Internship")}</option></select></label>
      <label><UiText value="Location"/><select value={location} onChange={(e) => { setLocation(e.target.value); setLimit(8); }}><option value="">{t("All locations")}</option>{["Yerevan", "Remote", "Hybrid"].map((item) => <option value={item} key={item}>{t(item)}</option>)}</select></label>
      <label><UiText value="Deadline by"/><input type="date" value={deadline} onChange={(e) => { setDeadline(e.target.value); setLimit(8); }} /></label>
      <label><UiText value="Skill"/><select value={skill} onChange={(e) => { setSkill(e.target.value); setLimit(8); }}><option value="">{t("All skills")}</option>{skills.map(([name]) => <option key={name}>{name}</option>)}</select></label>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-3 py-3">
      <p role="status" className="jarvis-portal-count !my-0">{items.length} / {postings.length} <UiText value="Sample opportunities"/></p>
      <div className="flex flex-wrap items-center gap-3"><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={boardOnly} onChange={e=>{setBoardOnly(e.target.checked);setLimit(8);}}/><UiText value="On your board"/></label>
      {filtered && <button type="button" className={secondary} onClick={reset}><UiText value="Clear filters"/></button>}</div>
    </div>
    <ul className="jarvis-portal-courses">{items.slice(0,limit).map((job) => <li className="jarvis-portal-course-card" key={job.id}>
      <div className="jarvis-portal-course-top"><span className="jarvis-role-chip" data-role="student">{t(job.type)}</span><span className="text-xs text-[var(--muted)]">{t(job.location)}</span></div>
      <div><h3><Link href={`/career/${job.id}`} className="hover:underline">{job.title}</Link></h3>
      <p>{job.employer}</p><p><UiText value="Due date"/>: <time dateTime={job.deadline}>{date(job.deadline)}</time></p></div>
      <div className="flex flex-wrap gap-2">{job.requirements.map((item) => <span key={item} className="rounded-full bg-[var(--highlight)] px-2 py-1 text-xs text-[var(--text)]">{item}</span>)}</div>
      <Link className="jarvis-portal-open" href={`/career/${job.id}`}><UiText value="View opportunity"/><span aria-hidden="true">→</span></Link>
      <button className={secondary} disabled={pending || !!profile.applications[job.id]} onClick={() => void save({ action: "application", id: job.id, stage: "saved" })}>
        <UiText value={profile.applications[job.id] ? "On your board" : "Save opportunity"}/>
      </button>
    </li>)}</ul>
    {!items.length && <p className="jarvis-portal-empty"><UiText value="No opportunities match your filters."/></p>}
    {items.length>limit && <div className="mt-4 flex flex-wrap items-center justify-center gap-3"><p className="text-xs text-[var(--muted)]">{t("Showing")} {Math.min(items.length,limit)} / {items.length}</p><button className={secondary} type="button" onClick={()=>setLimit(value=>value+8)}>{t("Show more opportunities")}</button></div>}
  </section>;
}

function Job({ job, profile, save, pending }: { job: Posting; profile: Profile; save: Save; pending: boolean }) {
  const checklist = profile.internship[job.id];
  return <section className="space-y-4">
    <Link className={secondary} href="/career"><UiText value="All opportunities"/></Link>
    <article className={panel}>
      <p className="text-sm font-semibold text-[var(--success-text)]">{job.type} - {job.location} {"- "}<UiText value="Sample posting"/></p><p className="mt-2 text-sm text-[var(--muted)]"><UiText value="Practice with sample listings only. These are not verified live vacancies, and saving does not submit an application."/></p>
      <h2 className="mt-2 text-3xl font-semibold">{job.title}</h2><p>{job.employer} {"- Due"} {date(job.deadline)}</p>
      <p className="my-4">{job.description}</p>
      <h3 className="font-semibold">Requirements</h3><ul className="my-2 list-disc pl-5">{job.requirements.map((item) => <li key={item}>{item}</li>)}</ul>
      <div className="mt-4 flex flex-wrap gap-2"><button className={primary} disabled={pending || !!profile.applications[job.id]} onClick={() => void save({ action: "application", id: job.id, stage: "saved" })}>
        <UiText value={profile.applications[job.id] ? "On your board" : "Save opportunity"}/></button></div>
    </article>
    {job.type === "Internship" && <form className={`${panel} space-y-3`} key={job.id} onSubmit={(event) => {
      event.preventDefault(); const form = new FormData(event.currentTarget);
      void save({ action: "internship", id: job.id, documents: form.getAll("documents"), report: form.get("report") });
    }}>
      <h3 className="font-semibold">Internship documents and report</h3>
      <fieldset className="space-y-2"><legend className="mb-2">Document checklist</legend>
        {docs.map((item) => <label key={item} className="block"><input type="checkbox" name="documents" value={item} defaultChecked={checklist?.documents.includes(item)} /> {item}</label>)}
      </fieldset>
      <label className="block">Internship report<textarea name="report" className={field} rows={5} maxLength={6000} defaultValue={checklist?.report} /></label>
      <button className={primary} disabled={pending}>Save internship progress</button>
    </form>}
  </section>;
}

function Board({ profile, save, pending }: { profile: Profile; save: Save; pending: boolean }) {
  const t = useInterfaceCopy();
  const [filter, setFilter] = useState("");
  const [query, setQuery] = useState("");
  const entries = Object.entries(profile.applications);
  const count = entries.filter(([id,value]) => (!filter || value.stage===filter) && teachingMatches(query, postings.find(j=>j.id===id)?.title ?? "", postings.find(j=>j.id===id)?.employer ?? "")).length;
  return <section className={panel}>
    <div className="jarvis-portal-heading"><div><h2><UiText value="Application board"/></h2><p><UiText value="Track your own practice applications and notes. JARVIS does not send them to employers."/></p></div></div>
    <div className="jarvis-portal-metrics mb-4">{stages.map(stage=><button type="button" key={stage} aria-pressed={filter===stage} className="jarvis-console-metric jarvis-professional-metric text-left" onClick={()=>setFilter(filter===stage?"":stage)}><span className="capitalize">{t(stage)}</span><strong>{entries.filter(([,value])=>value.stage===stage).length}</strong></button>)}</div>
    <div className="jarvis-portal-filters"><label><UiText value="Search applications"/><input type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label><label><UiText value="Stage"/><select value={filter} onChange={e=>setFilter(e.target.value)}><option value="">{t("All stages")}</option>{stages.map(stage=><option value={stage} key={stage}>{t(stage)}</option>)}</select></label><button type="button" className={secondary} onClick={()=>{setFilter("");setQuery("");}}><UiText value="Clear filters"/></button></div>
    <p role="status" className="jarvis-portal-count">{count} / {entries.length} <UiText value="Applications"/></p>
    <div className="jarvis-professional-board">{stages.map(stage=><section key={stage} hidden={!!filter && filter!==stage} className="jarvis-professional-tab min-w-0 rounded-xl border border-[var(--stroke)] bg-[var(--panel)] p-3">
      <h3 className="mb-3 flex items-center justify-between gap-2 font-semibold capitalize">{t(stage)} <span className="rounded bg-[var(--highlight)] px-2 py-1 text-xs">{entries.filter(([,value])=>value.stage===stage).length}</span></h3>
      {entries.filter(([,value])=>value.stage===stage).map(([id,value])=>{
        const job=postings.find(j=>j.id===id);
        return <form hidden={!teachingMatches(query,job?.title ?? "",job?.employer ?? "")} key={id} className="jarvis-professional-tab mb-3 min-w-0 space-y-2 rounded-lg border border-[var(--stroke)] bg-[var(--panel-raised)] p-3" onSubmit={event=>void save({...formValues(event),action:"application",id})}>
          <Link href={`/career/${id}`} className="font-semibold underline">{job?.title}</Link><p className="text-xs text-[var(--muted)]">{job?.employer}</p>
          <label className="block"><UiText value="Stage"/><select name="stage" className={field} defaultValue={value.stage}>{stages.map(item=><option value={item} key={item}>{t(item)}</option>)}</select></label>
          <label className="block"><UiText value="Notes"/><textarea name="notes" className={field} rows={2} maxLength={2500} defaultValue={value.notes}/></label>
          <button className={secondary} disabled={pending}><UiText value="Save update"/></button>
          <details><summary className="cursor-pointer text-sm"><UiText value="Stage history"/></summary><ul className="text-sm">{value.history.map(({stage,at},index)=><li key={index} className="capitalize">{t(stage)} - {date(at)}</li>)}</ul></details>
        </form>;
      })}
      {!entries.some(([id,value])=>value.stage===stage&&teachingMatches(query,postings.find(j=>j.id===id)?.title??"",postings.find(j=>j.id===id)?.employer??""))&&<p className="text-sm text-[var(--muted)]"><UiText value="No matching applications"/></p>}
    </section>)}</div>
    {!entries.length && <p className="jarvis-portal-empty mt-3"><UiText value="Save an opportunity to start your board."/></p>}
  </section>;
}

function CvBuilder({ initial, uploaded, save, pending }: { initial: Cv; uploaded?: Profile["uploadedCv"]; save: Save; pending: boolean }) {
  const [cv, setCv] = useState(initial);
  const [exportMessage, setExportMessage] = useState("");
  const [exporting, setExporting] = useState(false);
  async function exportPdf() {
    setExporting(true); setExportMessage("");
    try {
      const token = await getAccessToken().catch(() => undefined);
      if (!token) throw new Error("Sign in to export your CV. You can download the sample PDF below.");
      const response = await fetch("/api/career/pdf", { method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(cv) });
      if (!response.ok) throw new Error(await response.text());
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement("a");
      anchor.href = url; anchor.download = "jarvis-cv.pdf"; anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) { setExportMessage(error instanceof Error ? error.message : "Could not export PDF."); }
    finally { setExporting(false); }
  }
  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const file = new FormData(form).get("cv");
    setExportMessage("");
    if (!(file instanceof File) || !file.size || file.size > 1048576 || !file.name.toLowerCase().endsWith(".pdf")) {
      setExportMessage("Choose a PDF file up to 1 MB.");
      return;
    }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let binary = "";
      for (const byte of bytes) binary += String.fromCharCode(byte);
      if (await save({ action: "upload-cv", name: file.name, data: btoa(binary) })) form.reset();
    } catch {
      setExportMessage("Could not read this PDF.");
    }
  }
  function downloadUpload() {
    if (!uploaded) return;
    const bytes = Uint8Array.from(atob(uploaded.data), (letter) => letter.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
    const anchor = document.createElement("a");
    anchor.href = url; anchor.download = uploaded.name; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <section className="space-y-4">
    <form className={`${panel} space-y-3`} onSubmit={(event) => void upload(event)}>
      <h2 className="text-xl font-semibold"><UiText value="Upload an existing CV"/></h2>
      <label className="block max-w-md"><UiText value="CV PDF (up to 1 MB)"/><input required name="cv" type="file" accept=".pdf,application/pdf" className={field} /></label>
      <button className={primary} disabled={pending}><UiText value={uploaded ? "Replace PDF" : "Upload PDF"}/></button>
      {uploaded && <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="break-all">{uploaded.name}</span>
        <button type="button" className={secondary} onClick={downloadUpload}><UiText value="Download"/></button>
        <button type="button" className={secondary} disabled={pending} onClick={() => void save({ action: "remove-cv" })}><UiText value="Remove PDF"/></button>
      </div>}
    </form>
    {exportMessage && <p role="status">{exportMessage}</p>}
    <div className="grid gap-4 lg:grid-cols-2">

    <form className={`${panel} space-y-3`} onSubmit={(event) => { event.preventDefault(); void save({ action: "cv", cv }); }}>
      <h2 className="text-xl font-semibold"><UiText value="CV builder"/></h2>
      {cvFields.map((name) => <label key={name} className="block capitalize"><UiText value={name}/><textarea className={field} maxLength={2200} rows={2} disabled={pending} value={cv[name]} onChange={(e) => setCv({ ...cv, [name]: e.target.value })} /></label>)}
      <div className="flex flex-wrap gap-2"><button className={primary} disabled={pending}><UiText value="Save CV"/></button><button type="button" className={secondary} disabled={pending} onClick={() => setCv(sampleCv)}><UiText value="Use sample"/></button>
      <button type="button" className={secondary} disabled={exporting} onClick={() => void exportPdf()}><UiText value={exporting ? "Exporting…" : "Export PDF"}/></button>
      <Link className={secondary} href="/api/career/pdf" prefetch={false}><UiText value="Sample PDF"/></Link></div>
    </form>
    <article className={`${panel} space-y-4`}><h2 className="text-xl font-semibold"><UiText value="Live preview"/></h2>
      {cvFields.map((name) => cv[name] && <div key={name}><h3 className="font-semibold capitalize"><UiText value={name}/></h3><p className="whitespace-pre-wrap break-words">{cv[name]}</p></div>)}
    </article>
    </div>
  </section>;
}

function Portfolio({ profile, completed, save, pending, demo }: { profile: Profile; completed: string[]; save: Save; pending: boolean; demo: boolean }) {
  const [profession, setProfession] = useState<string>(pathways[0].title);
  const [selectedSkill, setSelectedSkill] = useState<string>(pathways[0].requirements[0][0]);
  const pathway = pathways.find(({ title }) => title === profession) ?? pathways[0];
  const skill = selectedSkill;
  const [guestSkills, setGuestSkills] = useLearningData<string[]>("career-completed-skills", []);
  const tracked = new Set(demo ? guestSkills : profile.completedSkills ?? []);
  const count = pathway.requirements.filter(([name]) => tracked.has(name)).length;
  const recommendations = pathways.filter(({ title }) => title !== profession).map((item) => ({
    item, shared: item.requirements.map(([name]) => name).filter((name) => tracked.has(name)),
  })).filter(({ shared }) => shared.length).sort((a, b) => b.shared.length - a.shared.length || a.item.title.localeCompare(b.item.title));
  function chooseProfession(title: string) {
    const next = pathways.find((item) => item.title === title);
    if (next) { setProfession(next.title); setSelectedSkill(next.requirements[0][0]); setMessage(""); }
  }
  function toggleSkill(name: string, complete: boolean) {
    if (demo) {
      setGuestSkills(complete ? [...new Set([...guestSkills, name])] : guestSkills.filter((item) => item !== name));
    } else void save({ action: "skill-completion", skill: name, complete });
  }
  const projects = demo ? [sampleProject] : profile.projects;
  const requirements = pathway.requirements.map(([name, description, priority]) => ({
    name, description, priority, evidence: portfolioScore(name, completed, projects),
  }));
  const evidenced = requirements.filter(({ evidence }) => evidence.courses.length || evidence.work.length).length;
  const [message, setMessage] = useState("");
  const result = portfolioScore(skill, completed, projects);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const file = values.get("sample");
    setMessage("");
    if (file instanceof File && file.size > 200_000) { setMessage("Choose a file up to 200 KB."); return; }
    let sample;
    if (file instanceof File && file.size) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let binary = "";
      for (const byte of bytes) binary += String.fromCharCode(byte);
      sample = { name: file.name, data: btoa(binary) };
    }
    if (await save({ action: "project", skill, title: values.get("title"), level: values.get("level"), link: values.get("link"), file: sample })) form.reset();
  }
  return <section className="space-y-4">
    <div className={panel}>
      <h2 className="text-xl font-semibold"><UiText value="Skill portfolio"/></h2>
      <p className="mt-2 text-sm text-[var(--muted)]"><UiText value="Choose a profession, review its requirements, and attach evidence of your skills."/></p>
      <label className="mt-5 block max-w-md text-sm font-semibold"><UiText value="Target profession"/>
        <select className={`${field} text-[var(--text)]`} value={profession} onChange={(event) => chooseProfession(event.target.value)}>
          {pathways.map(({ title }) => <option key={title}>{title}</option>)}
        </select>
      </label>
    </div>
    <section className={`${panel} space-y-4`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><h3 className="text-xl font-semibold">{pathway.title}</h3><p className="text-sm text-[var(--muted)]">{pathway.description}</p></div>
        <p className="jarvis-status-success rounded-full px-3 py-1 text-sm font-semibold">{count} {"of"} {requirements.length} {"complete -"} {evidenced} {"with evidence"}</p>
      </div>
      {"qualifications" in pathway && <p className="rounded-xl jarvis-theme-surface p-3 text-sm">{pathway.qualifications}</p>}
      {demo && <p className="text-sm text-[var(--muted)]">Your checklist is saved in this browser. The project evidence shown is an example. Sign in to track your own skills.</p>}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {requirements.map(({ name, description, priority, evidence }) => <li key={name} className={`rounded-xl border p-4 ${skill === name ? "jarvis-theme-selected" : "border-slate-200"}`}>
          <p className="text-xs font-semibold text-[var(--muted)]">{priority} - {evidence.score}{"% evidence"}</p>
          <h4 className="mt-1 font-semibold">{name}</h4><p className="mt-1 text-sm">{description}</p>
          <label className="mt-3 flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={tracked.has(name)} disabled={pending} onChange={(event) => toggleSkill(name, event.target.checked)} /><UiText value={tracked.has(name) ? "Complete" : "Mark complete"}/></label>
          <button type="button" aria-pressed={skill === name} className={`${secondary} mt-3`} onClick={() => { setSelectedSkill(name); setMessage(""); }}>View evidence</button>
        </li>)}
      </ul>
      <div className="rounded-xl bg-slate-100 p-4"><h4 className="font-semibold">Suggested portfolio project</h4><p className="mt-1 text-sm">{pathway.project}</p></div>
    </section>
    <div className={`${panel} space-y-3`}>
      <h3 className="text-xl font-semibold">{skill} {"evidence"}</h3>
      <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={tracked.has(skill)} disabled={pending} onChange={(event) => toggleSkill(skill, event.target.checked)} /><UiText value={tracked.has(skill) ? "Complete" : "Mark skill complete"}/></label>
      <p className="text-sm text-[var(--muted)]">{"Completion is self-reported. Evidence score:"} {result.score}%.</p>
      <p className="text-sm text-[var(--muted)]">Course evidence 40% - Project 30% - Verified sample 30%</p>
      <div className="grid gap-3 md:grid-cols-3">
        <div><h3 className="font-semibold">Course → Skill</h3><p>{result.courses.join(", ") || "No completed course evidence"}</p><p>{skill}</p></div>
        <div><h3 className="font-semibold">Skill → Project</h3>{result.work.map((project) => <p key={project.id}>{project.title} {"- Level"} {project.level}</p>)}</div>
        <div><h3 className="font-semibold">Project → Work sample</h3>{result.work.map((project) => <WorkSample key={project.id} project={project} />)}</div>
      </div>
      {result.missing.length > 0 && <ul className="list-disc pl-5 text-sm">{result.missing.map((item) => <li key={item}>{item}</li>)}</ul>}
    </div>
    <section className={`${panel} space-y-3`}>
      <h3 className="text-lg font-semibold">Related professions</h3>
      {!recommendations.length && <p className="text-sm text-[var(--muted)]">Mark a skill complete to see professions that use it.</p>}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{recommendations.map(({ item, shared }) => <li className="rounded-xl border p-4" key={item.title}>
        <h4 className="font-semibold">{item.title}</h4><p className="text-sm">{shared.length} {"of"} {item.requirements.length} {"skills complete"}</p>
        <p className="mt-1 text-sm text-[var(--muted)]">{shared.join(", ")}</p>
        <button type="button" className={`${secondary} mt-3`} onClick={() => chooseProfession(item.title)}>{"Explore"} {item.title}</button>
      </li>)}</ul>
    </section>
    <form key={skill} className={`${panel} grid gap-3 sm:grid-cols-2`} onSubmit={(event) => void submit(event)}>
      <h3 className="font-semibold sm:col-span-2">{"Add a project using"} {skill}</h3>
      <label>Project title<input className={field} required name="title" maxLength={120} /></label>
      <label>Skill level<select className={field} name="level" defaultValue="2"><option value="1">1 - Learning</option><option value="2">2 - Can apply</option><option value="3">3 - Can work independently</option></select></label>
      <label>Work sample or repository URL<input className={field} name="link" type="url" maxLength={500} /></label>
      <label>Work sample file (up to 200 KB)<input className={field} name="sample" type="file" /></label>
      <button className={`${primary} w-fit`} disabled={pending}>Add project</button>
      {message && <p role="status">{message}</p>}
    </form>
  </section>;
}

export function CareerWorkspace({ initialJob }: { initialJob?: string }) {
  const [section, setSection] = useState<Section>(initialJob ? "Opportunities" : "Review");
  const [reviewQuery, setReviewQuery] = useState("");
  const [reviewStatus, setReviewStatus] = useState("all");
  const [visited, setVisited] = useState<Section[]>(["Opportunities"]);
  const [selected, setSelected] = useState(initialJob ?? "");
  const t = useInterfaceCopy();
  const [snapshot, setSnapshot] = useState<CareerSnapshot>();
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [saveFailed, setSaveFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    api().then((value) => {
      if (!alive) return;
      if (value === null) { setSnapshot(undefined); return; }
      const loaded = readCareerSnapshot(value);
      if (!loaded) throw new Error();
      setSnapshot(loaded);
    }).catch(() => { if (alive) setLoadFailed(true); }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [loadAttempt]);
  async function save(values: Record<string, unknown>) {
    if (loading || loadFailed || pending) return false;
    setNotice(""); setSaveFailed(false);
    if (!snapshot) { setNotice("Sign in to save your Career work."); return false; }
    setPending(true);
    try {
      const result = await api(values);
      if (result === null) { setNotice("Sign in to save your Career work."); return false; }
      if (snapshot.role === "student") {
        if (!confirmsCareerSave(result, snapshot.profile, values)) throw new Error();
        setSnapshot({ role: "student", profile: result.profile, completed: snapshot.completed });
      } else {
        if (!confirmsCareerReview(result)) throw new Error();
        const updated = readCareerSnapshot(await api());
        if (!updated || updated.role !== snapshot.role) throw new Error();
        setSnapshot(updated);
      }
      setNotice("Saved.");
      return true;
    } catch (error) {
      setNotice(error instanceof CareerValidationError ? error.message : "Could not confirm your Career update. Your draft is still here.");
      setSaveFailed(true);
      return false;
    } finally { setPending(false); }
  }
  const actionsBlocked = pending || loading || loadFailed;
  const profile = snapshot?.role === "student" ? snapshot.profile : newProfile();
  const completed = snapshot?.role === "student" ? snapshot.completed : [];
  const review = snapshot && snapshot.role !== "student" ? snapshot.review : undefined;
  const job = postings.find(({ id }) => id === selected);
  const active = section === "Review" && !review ? "Opportunities" : section;
  const tabs = review ? ["Review", "Opportunities"] as const : sections;
  const icons = { Opportunities: Search, Applications: ClipboardList, "CV builder": FileText, "Skill portfolio": GraduationCap, Review: ShieldCheck };
  const student = snapshot?.role === "student";
  const visibleReview = review?.map(item=>({...item,
    projects:item.projects.filter(project=>(reviewStatus==="all" || reviewStatus==="unverified"&&!project.verified)&&teachingMatches(reviewQuery,project.title,project.skill)),
    requests:item.requests.filter(request=>(reviewStatus==="all" || reviewStatus==="pending"&&request.status==="pending")&&teachingMatches(reviewQuery,request.message,mentors.find(m=>m.id===request.mentorId)?.name??"")),
  })).filter(item=>item.projects.length||item.requests.length);
  return <div className="space-y-5">
    {student && <div className="jarvis-portal-metrics">
      {([["Sample opportunities",postings.length],["Applications",Object.keys(profile.applications).length],["Projects",profile.projects.length],["Verified samples",profile.projects.filter(p=>p.verified).length]] as const).map(([label,count])=><div key={label} className="jarvis-console-metric"><span>{t(label)}</span><strong>{count}</strong></div>)}
    </div>}
    <nav aria-label={t("Career tools")} className="jarvis-portal-nav">{tabs.map(tab=>{
      const Icon = icons[tab];
      return <button key={tab} aria-pressed={active===tab} type="button" disabled={pending} onClick={()=>{setSection(tab);setVisited(value=>value.includes(tab)?value:[...value,tab]);if(tab==="Opportunities")setSelected("");}}><Icon size={17} aria-hidden="true"/>{t(tab)}</button>;
    })}</nav>
    {notice && <p role={saveFailed ? "alert" : "status"} className="rounded-lg bg-slate-100 p-3">{t(notice)} {notice.startsWith("Sign in") && <Link href="/account" className="underline"><UiText value="Open account"/></Link>}</p>}
    {loadFailed && <div className="jarvis-panel space-y-2"><p role="alert">{t("Could not load your Career workspace. Please retry.")}</p>
      <button type="button" className={secondary} onClick={() => { setLoading(true); setLoadFailed(false); setLoadAttempt(value => value + 1); }}>{t("Retry")}</button></div>}
    {loading && <p role="status">{t("Loading…")}</p>}
    {!loading && !loadFailed && !snapshot && !notice && <p className="text-sm text-[var(--muted)]">Browse sample opportunities, or <Link href="/account" className="underline">sign in</Link> to save your work.</p>}
    <div hidden={active!=="Opportunities"} className="jarvis-professional-tab">{job ? <Job key={job.id} job={job} profile={profile} save={save} pending={actionsBlocked || !!review}/> :
      <Opportunities profile={profile} save={save} pending={actionsBlocked || !!review}/>}</div>
    {!review&&!loading&&!loadFailed&&visited.includes("Applications")&&<div hidden={active!=="Applications"} className="jarvis-professional-tab"><Board profile={profile} save={save} pending={pending}/></div>}
    {!review&&!loading&&!loadFailed&&visited.includes("CV builder")&&<div hidden={active!=="CV builder"} className="jarvis-professional-tab"><CvBuilder initial={profile.cv} uploaded={profile.uploadedCv} save={save} pending={pending}/></div>}
    {!review&&!loading&&!loadFailed&&visited.includes("Skill portfolio")&&<div hidden={active!=="Skill portfolio"} className="jarvis-professional-tab"><Portfolio profile={profile} completed={completed} save={save} pending={pending} demo={!snapshot}/></div>}
    {active === "Review" && review && <section className="space-y-3"><div className="jarvis-portal-heading"><div><h2><UiText value="Review work samples and mentoring requests"/></h2><p><UiText value="Review only the samples and requests assigned to your role."/></p></div></div>
      <div className="jarvis-portal-metrics">
        <div className="jarvis-console-metric"><span>{t("Review records")}</span><strong>{review.length}</strong></div>
        <div className="jarvis-console-metric"><span>{t("Unverified samples")}</span><strong>{review.reduce((sum,item)=>sum+item.projects.filter(p=>!p.verified).length,0)}</strong></div>
        <div className="jarvis-console-metric"><span>{t("Pending requests")}</span><strong>{review.reduce((sum,item)=>sum+item.requests.filter(r=>r.status==="pending").length,0)}</strong></div>
      </div>
      <div className={panel}><div className="jarvis-portal-filters"><label>{t("Search review items")}<input type="search" value={reviewQuery} onChange={e=>setReviewQuery(e.target.value)}/></label><label>{t("Status")}<select value={reviewStatus} onChange={e=>setReviewStatus(e.target.value)}><option value="all">{t("All")}</option><option value="unverified">{t("Unverified samples")}</option><option value="pending">{t("Pending requests")}</option></select></label><button className={secondary} onClick={()=>{setReviewQuery("");setReviewStatus("all");}}>{t("Clear filters")}</button></div></div>
      {!visibleReview?.length && <p className="jarvis-portal-empty"><UiText value="Nothing to review."/></p>}
      {visibleReview?.map(({ userId, projects, requests }) => <div className={`${panel} space-y-3`} key={userId}>
        {projects.map((project) => <article key={project.id} className="space-y-2 border-b pb-3"><h3 className="font-semibold">{project.title} - {project.skill}</h3>
          <WorkSample project={project} /><button className={primary} disabled={pending || project.verified || !(project.link || project.file)} onClick={() => void save({ action: "verify", userId, id: project.id })}><UiText value={project.verified ? "Verified" : "Verify sample"}/></button>
        </article>)}
        {requests.map((item) => <article key={item.id} className="space-y-2"><h3 className="font-semibold">{mentors.find(({ id }) => id === item.mentorId)?.name} - {item.status}</h3><p className="whitespace-pre-wrap break-words">{item.message}</p>
          {item.status === "pending" && <div className="flex gap-2">{(["accepted", "declined"] as const).map((status) => <button key={status} className={secondary} disabled={pending} onClick={() => void save({ action: "respond", userId, id: item.id, status })}><UiText value={status === "accepted" ? "Accept" : "Decline"}/></button>)}</div>}
        </article>)}
      </div>)}
    </section>}
  </div>;
}

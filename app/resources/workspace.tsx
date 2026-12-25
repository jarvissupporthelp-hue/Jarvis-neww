"use client";
import { displayLabel } from "@/lib/display-label";
import {UiText, useInterfaceCopy} from "@/app/components/interface-language";
import {BookOpen, FileText, ArrowRight, Download, UploadCloud} from "lucide-react";
import {teachingMatches} from "@/lib/teaching-workspace";


import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { getAccessToken } from "@/lib/browser-supabase";
import { maxPdfBytes, hasPdfMarkers, readResourceOfferings, readCourseResources, confirmsCoursePublication, isIndexStatus, type CourseResource, type ResourceOffering } from "@/lib/course-resources";

const field = "block w-full rounded border border-[#789181] bg-white p-2";
const indexLabels = { pending: "Awaiting indexing", indexed: "Available in course PDF search", unsearchable: "Text could not be indexed" };
const button = "jarvis-primary-button disabled:opacity-50";

async function resourceRequest(query: string, options: RequestInit = {}) {
  const token = await getAccessToken();
  return fetch(`/api/resources${query}`, {
    ...options, cache: "no-store", signal: options.signal ? AbortSignal.any([options.signal, AbortSignal.timeout(15_000)]) : AbortSignal.timeout(options.method === "POST" || options.method === "PATCH" ? 45_000 : 15_000), headers: { ...options.headers, Authorization: `Bearer ${token ?? ""}` },
  });
}

export function CourseResources({ offeringId, canPublish = false }: { offeringId: string; canPublish?: boolean }) {
  const [resources, setResources] = useState<CourseResource[] | null>(null);
  const [search, setSearch] = useState("");
  const [loadError, setLoadError] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [uploading, setUploading] = useState(false);
  const [indexing, setIndexing] = useState<string | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [opened, setOpened] = useState<{ id: string; url: string } | null>(null);
  const pending = useRef<string | null>(null);
  const filter = search.trim().toLocaleLowerCase();
  const visible = resources?.filter((item) => teachingMatches(search,item.title,item.filename));

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await resourceRequest(`?course=${encodeURIComponent(offeringId)}`, { signal: controller.signal });
        const result = await response.json();
        if (controller.signal.aborted) return;
        const rows = readCourseResources(result?.resources, offeringId);
        if (response.ok && rows) setResources(rows);
        else setLoadError("Could not load the resources.");
      } catch {
        if (!controller.signal.aborted) setLoadError("Could not load the resources.");
      }
    })();
    return () => controller.abort();
  }, [offeringId, loadAttempt]);

  useEffect(() => {
    return () => { if (opened) URL.revokeObjectURL(opened.url); };
  }, [opened]);

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (uploading) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const file = data.get("pdf");
    if (!(file instanceof File) || !/\.pdf$/i.test(file.name) || !file.size || file.size > maxPdfBytes) {
      setError("Choose a nonempty PDF up to 4 MB.");
      return;
    }
    pending.current ??= crypto.randomUUID();
    data.set("id", pending.current);
    data.set("offeringId", offeringId);
    setUploading(true);
    setMessage("");
    setError("");
    try {
      const response = await resourceRequest("", { method: "POST", body: data });
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 409) pending.current = null;
        setError(result.error ?? "Could not publish the PDF.");
        return;
      }
      if (!confirmsCoursePublication(result, { id: pending.current!, offeringId, title: String(data.get("title")), filename: file.name, size: file.size })) {
        setError("Could not confirm publication. Retry with the same file and title.");
        return;
      }
      setResources((items) => [result, ...(items ?? []).filter((item) => item.id !== result.id)]);
      pending.current = null;
      form.reset();
      setMessage("PDF published to enrolled students.");
    } catch {
      setError("Could not confirm publication. Retry with the same file and title.");
    } finally {
      setUploading(false);
    }
  }

  async function indexPdf(id: string) {
    setIndexing(id);
    setError("");
    try {
      const response = await resourceRequest("", {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }),
      });
      const result = await response.json();
      if (!response.ok || !isIndexStatus(result?.index_status) || result.index_status === "pending") setError("Could not index the PDF. Try again.");
      else setResources((items) => items?.map((item) => item.id === id ? { ...item, index_status: result.index_status } : item) ?? null);
    } catch {
      setError("Could not index the PDF. Try again.");
    } finally {
      setIndexing(null);
    }
  }

  async function openPdf(item: CourseResource) {
    if (opening) return;
    setOpening(item.id);
    setOpened(null);
    setError("");
    try {
      const response = await resourceRequest(`?file=${encodeURIComponent(item.id)}`);
      if (!response.ok) {
        const result = await response.json();
        setError(result.error ?? "Could not open the PDF.");
        return;
      }
      const blob = await response.blob();
      if (blob.type !== "application/pdf" || blob.size !== item.size_bytes || blob.size > maxPdfBytes || !hasPdfMarkers(new Uint8Array(await blob.arrayBuffer()))) {
        setError("Could not open the PDF. Try again.");
        return;
      }
      setOpened({ id: item.id, url: URL.createObjectURL(blob) });
    } catch {
      setError("Could not open the PDF. Try again.");
    } finally {
      setOpening(null);
    }
  }

  return (
    <section className="jarvis-panel jarvis-resource-panel" aria-label="Course resources">
      <div className="jarvis-console-section-heading"><div><h2 className="text-xl font-semibold"><UiText value="Course resources"/></h2><p><UiText value="PDFs shared with enrolled students."/></p></div><span className="jarvis-role-chip">{resources===null?"—":resources.length} <UiText value="PDFs"/></span></div>
      <div className={`jarvis-resource-content${canPublish?" can-publish":""}`}>
      {canPublish && (
        <form className="jarvis-resource-upload" onSubmit={publish} onChange={() => { pending.current = null; }}>
          <fieldset className="space-y-2" disabled={uploading || resources === null}>
            <legend className="font-semibold"><UploadCloud size={17}/><UiText value="Publish a PDF"/></legend>
            <label><UiText value={"Resource title"}/><input className={field} name="title" maxLength={120} required /></label>
            <label><UiText value={"PDF file (up to 4 MB)"}/><input className={field} name="pdf" type="file" accept=".pdf,application/pdf" required /></label>
            <button className={button}><UiText value={uploading ? "Publishing…" : "Publish PDF"}/></button>
          </fieldset>
        </form>
      )}
      <div className="jarvis-resource-list">
      {message && <p role="status" className="jarvis-feedback"><UiText value={message}/></p>}
      {error && <p role="alert"><UiText value={error}/></p>}
      {loadError && <div><p role="alert"><UiText value={loadError}/></p><button type="button" className={button} onClick={() => { setLoadError(""); setLoadAttempt(attempt => attempt + 1); }}><UiText value="Retry"/></button></div>}
      {resources === null ? !loadError && <p role="status"><UiText value={"Loading PDFs…"}/></p> : (
        <>
          <label className="jarvis-resource-search"><UiText value="Search PDFs"/><input className={field} type="search" value={search} onChange={(event) => setSearch(event.target.value)}/></label>
          <p className="jarvis-console-caption" role="status">{visible?.length??0} / {resources.length} <UiText value="results"/></p>
          {visible?.length ? (
            <ul className="jarvis-resource-items">
              {visible.map((item) => (
                <li key={item.id} className="jarvis-resource-item">
                  <div className="jarvis-resource-identity"><span className="jarvis-console-icon"><FileText size={20}/></span><div><strong className="break-words">{item.title}</strong>
                  <small className="break-words">{item.filename} - {Math.ceil(item.size_bytes / 1024)} KB</small>
                  <span className="jarvis-resource-index" data-state={item.index_status}><UiText value={indexLabels[item.index_status]}/></span></div></div>
                  <div className="jarvis-resource-actions">
                  {canPublish && item.index_status !== "indexed" && (
                    <button type="button" className="mr-3 underline" disabled={indexing !== null}
                      onClick={() => void indexPdf(item.id)}>
                      <UiText value={indexing === item.id ? "Indexing…" : item.index_status === "pending" ? "Index PDF" : "Retry indexing"}/>
                    </button>
                  )}
                  {opened?.id === item.id ? (
                    <div className="flex flex-wrap gap-3">
                      <a className="font-semibold underline" href={opened.url} target="_blank" rel="noopener noreferrer"><UiText value={"View PDF"}/></a>
                      <a className="jarvis-secondary-button" href={opened.url} download={item.filename}><Download size={15}/><UiText value="Download PDF"/></a>
                    </div>
                  ) : <button type="button" disabled={opening !== null} className="font-semibold underline disabled:opacity-50"
                    aria-label={`Open PDF: ${item.title}`} onClick={() => void openPdf(item)}><UiText value={opening === item.id ? "Opening…" : "Open PDF"}/></button>}
                  </div>
                </li>
              ))}
            </ul>
          ) : <p className="jarvis-empty-state"><UiText value={filter ? "No PDFs match your search." : "No PDFs published for this course yet."}/></p>}
        </>
      )}
      </div>
      </div>
    </section>
  );
}

export function ResourceWorkspace() {
  const t=useInterfaceCopy();
  const [courseSearch,setCourseSearch]=useState("");
  const courseHeading=useRef<HTMLHeadingElement>(null);
  const courseSearchField=useRef<HTMLInputElement>(null);
  const [courses, setCourses] = useState<ResourceOffering[] | null>(null);
  const [selected, setSelected] = useState("");
  const [error, setError] = useState("");
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await resourceRequest("", { signal: controller.signal });
        const result = await response.json();
        if (controller.signal.aborted) return;
        const rows = readResourceOfferings(result?.courses);
        if (response.status === 401 || response.status === 403) setNeedsSignIn(true);
        else if (!response.ok || !rows) setError("Could not load your courses.");
        else {
          setCourses(rows);
          if (rows.length === 1) setSelected(rows[0].id);
        }
      } catch {
        if (!controller.signal.aborted) setError("Could not load your courses.");
      }
    })();
    return () => controller.abort();
  }, [loadAttempt]);

  if (needsSignIn) return <p><UiText value="Sign in with an active student or lecturer account."/> <Link href="/account" className="underline"><UiText value="Sign in"/></Link></p>;
  if (error) return <div><p role="alert"><UiText value={error}/></p><button type="button" className={button} onClick={() => { setError(""); setLoadAttempt(attempt => attempt + 1); }}><UiText value="Retry"/></button></div>;
  if (!courses) return <p role="status"><UiText value={"Loading your courses…"}/></p>;
  if (!courses.length) return <p><UiText value="No courses available."/></p>;
  const visible=courses.filter(item=>teachingMatches(courseSearch,item.course.name,item.group.name,item.semester.name));
  const course=courses.find(item=>item.id===selected);
  return (
    <div className={`jarvis-resource-directory${course?" has-course":""}`}>
      <div className="jarvis-resource-directory-grid">
      <section className="jarvis-panel jarvis-resource-course-list">
        <div className="jarvis-console-section-heading"><div><h2 className="text-xl font-semibold"><UiText value="My courses"/></h2><p><UiText value="Choose a course to browse its PDFs."/></p></div><span className="jarvis-role-chip">{courses.length}</span></div>
        <label className="jarvis-resource-search"><UiText value="Search courses"/><input ref={courseSearchField} type="search" className={field} value={courseSearch} onChange={e=>setCourseSearch(e.target.value)} placeholder={t("Search courses")}/></label>
        <p className="jarvis-console-caption" role="status">{visible.length} / {courses.length} <UiText value="results"/></p>
        {visible.length?<div className="jarvis-resource-course-rows">{visible.map(item=><button type="button" key={item.id} aria-pressed={selected===item.id} onClick={()=>{setSelected(item.id);requestAnimationFrame(()=>courseHeading.current?.focus())}}><span className="jarvis-console-icon"><BookOpen size={18}/></span><span><strong>{item.course.name}</strong><small>{item.group.name} - {displayLabel(item.semester.name)}</small></span><ArrowRight size={15}/></button>)}</div>:<p className="jarvis-empty-state"><UiText value="No matching courses."/></p>}
      </section>
      {course&&<div className="jarvis-resource-course-detail"><div className="jarvis-resource-course-header"><div><span className="jarvis-eyebrow">{course.group.name}</span><h2 ref={courseHeading} tabIndex={-1}>{course.course.name}</h2></div><button type="button" className="jarvis-secondary-button" onClick={()=>{setSelected("");requestAnimationFrame(()=>courseSearchField.current?.focus())}}>← <UiText value="Back to courses"/></button></div><CourseResources key={selected} offeringId={selected}/></div>}
    </div>
    </div>
  );
}

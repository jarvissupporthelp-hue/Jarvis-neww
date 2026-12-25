"use client";
import {UiText, useInterfaceCopy} from "@/app/components/interface-language";


import Link from "next/link";
import { CodeTrace } from "./code-trace";
import { useState, type FormEvent } from "react";
import { buildExamPlan, type Slot } from "./planner";
import { reviewFlashcard } from "./practice";
import { courseResources } from "./resources";
import { learningCourses } from "./seed";
import { button, field, useLearningData } from "./storage";
import { CoursePicker } from "./study-tools";

const pages = [
  ["materials", "Materials"], ["flashcards", "Flashcards"],
  ["code-trace", "Code Trace"], ["exam-plan", "Exam Plan"],
];
type Course = (typeof learningCourses)[number];
type Exam = { id: string; title: string; course: string; start: number };
type Material = { id: string; title: string; type: string; content: string; tags: string[]; fileName?: string; description?: string };

function Materials({ course }: { course: Course }) {
  const t = useInterfaceCopy();
  const [items, setItems] = useLearningData<Material[]>(`materials:${course.code}`, [
    { id: "seed", title: course.material, type: "note", content: course.questions.map((question) => question.why).join("\n"), tags: ["revision"] },
  ]);
  const [showForm, setShowForm] = useState(false);
  const [kind, setKind] = useState("note");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [tag, setTag] = useState("all");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const title = String(data.get("title")).trim();
    let content = String(data.get("content") ?? "").trim();
    let fileName: string | undefined;
    if (!title) return;
    setBusy(true);
    setMessage("");
    try {
      if (kind === "link" && !["https:", "http:"].includes(new URL(content).protocol)) throw new Error("Use an HTTP or HTTPS link.");
      if (kind === "file") {
        const file = data.get("file");
        if (!(file instanceof File) || !file.size || file.size > 1_000_000) throw new Error("Choose a file up to 1 MB.");
        fileName = file.name;
        content = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error("Could not read the file."));
          reader.readAsDataURL(file);
        });
      }
      if (!content) throw new Error("Add material content.");
      const tags = String(data.get("tags") ?? "").split(",").map((value) => value.trim()).filter(Boolean);
      setItems([...items, { id: crypto.randomUUID(), title, type: kind, content, tags, fileName }]);
      form.reset();
      setShowForm(false);
    } catch (error) {
      setMessage(error instanceof Error && ["Choose a file up to 1 MB.", "Use an HTTP or HTTPS link.", "Add material content."].includes(error.message)
        ? error.message : "Could not save. Check the link or available browser storage.");
    } finally { setBusy(false); }
  }
  const materials: Material[] = [...(courseResources[course.code] ?? []), ...items];
  const tags = [...new Set(materials.flatMap((item) => item.tags))].sort();
  const found = materials.filter((item) => (filter === "all" || item.type === filter)
    && (tag === "all" || item.tags.includes(tag))
    && [item.title, item.description ?? "", item.type === "note" ? item.content : "", ...item.tags].join(" ").toLowerCase().includes(query.toLowerCase()));
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 className="text-lg font-semibold"><UiText value={"Course materials"}/></h3>
        <p className="text-sm text-[var(--muted)]"><UiText value="Study resources and your saved materials."/></p>
      </div>
      <button type="button" className={button} aria-expanded={showForm} aria-controls={showForm ? "add-learning-material" : undefined} onClick={() => setShowForm(!showForm)}>
        <UiText value={showForm ? "Close form" : "Add material"}/>
      </button>
    </div>
    {showForm && <form id="add-learning-material" className="grid gap-3 rounded-xl border bg-[var(--panel-raised)] p-4 sm:grid-cols-2" onSubmit={add}>
      <label><UiText value="Title"/> <input className={`block w-full ${field}`} name="title" required maxLength={100} /></label>
      <label><UiText value="Type"/> <select className={`block w-full ${field}`} value={kind} onChange={(event) => setKind(event.target.value)}>
        <option value="note"><UiText value="Note"/></option><option value="link"><UiText value="Link"/></option><option value="file"><UiText value="File"/></option>
      </select></label>
      {kind === "file" ? <label><UiText value="File"/> <input name="file" type="file" required /></label> : <label><UiText value={kind === "link" ? "URL" : "Note"}/>
        <textarea className={`block w-full ${field}`} name="content" required maxLength={10000} /></label>}
      <label><UiText value="Tags (comma-separated)"/> <input className={`block w-full ${field}`} name="tags" maxLength={250} /></label>
      <button className={`w-fit ${button}`} disabled={busy}><UiText value={"Add material"}/></button>
      {message && <p role="alert">{message}</p>}
    </form>}
    <div className="flex flex-wrap gap-3">
      <label><UiText value="Search"/> <input className={field} type="search" placeholder={t("Find a resource or topic")} value={query} onChange={(event) => setQuery(event.target.value)} /></label>
      <label><UiText value="Type"/> <select className={field} value={filter} onChange={(event) => setFilter(event.target.value)}>
        <option value="all"><UiText value="All"/></option><option value="note"><UiText value="Note"/></option><option value="link"><UiText value="Link"/></option><option value="file"><UiText value="File"/></option>
      </select></label>
      <label><UiText value="Tag"/> <select className={field} value={tag} onChange={(event) => setTag(event.target.value)}>
        <option value="all"><UiText value="All tags"/></option>{tags.map((item) => <option key={item}>{item}</option>)}
      </select></label>
    </div>
    <p className="text-sm text-[var(--muted)]" aria-live="polite">{found.length} <UiText value={found.length === 1 ? "material" : "materials"}/></p>
    {found.length ? <ul className="grid gap-3 lg:grid-cols-2">{found.map((item) => <li key={item.id} className="min-w-0 rounded-xl border border-slate-200 bg-white p-4">
      <p className="mb-1 text-xs font-medium text-[var(--muted)]"><UiText value={item.description ? "Recommended resource" : item.type === "note" ? "Note" : item.type === "file" ? "File" : "Link"}/></p>
      <h4 className="font-semibold text-[var(--text)]">{item.title}</h4>
      {item.description && <p className="mt-1 text-sm text-[var(--muted)]">{item.description}</p>}
      <div className="my-2 flex flex-wrap gap-1.5">{item.tags.map((label, index) => <span key={index} className="rounded-full bg-[var(--panel-raised)] px-2 py-0.5 text-xs text-[var(--muted)]">{label}</span>)}</div>
      {item.type === "note" ? <p className="whitespace-pre-wrap break-words">{item.content}</p>
        : item.type === "link" ? <a className="inline-block font-medium text-[var(--violet)] underline underline-offset-4" href={item.content} target="_blank" rel="noreferrer" aria-label={`Open ${item.title} (new tab)`}><UiText value="Open resource"/> ↗</a>
          : <a className="underline" href={item.content} download={item.fileName}><UiText value="Download"/> {item.fileName}</a>}
    </li>)}</ul> : <p className="rounded-xl border border-dashed p-4 text-sm text-[var(--muted)]"><UiText value="No materials match. Try a different search or clear the filters."/></p>}
  </div>;
}

function Flashcards({ course }: { course: Course }) {
  const [reviews, setReviews] = useLearningData<Record<string, { box: number; due: number }>>(`deck-v2:${course.code}`, {});
  const [topic, setTopic] = useState("");
  const [mode, setMode] = useState<"due" | "browse">("due");
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [now] = useState(Date.now);
  const deck = course.questions.filter((card) => !topic || card.topic === topic);
  const due = deck.filter((card) => (reviews[card.id]?.due ?? 0) <= now);
  const card = mode === "due" ? due[0] : deck[index % deck.length];
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-3">
      <label><UiText value="Topic"/> <select className={field} value={topic} onChange={(event) => { setTopic(event.target.value); setIndex(0); setRevealed(false); }}>
        <option value=""><UiText value={"All topics"}/></option>{[...new Set(course.questions.map(({ topic }) => topic))].map((name) => <option key={name}>{name}</option>)}
      </select></label>
      <button className={mode === "due" ? button : field} onClick={() => { setMode("due"); setRevealed(false); }}><UiText value="Due review"/></button>
      <button className={mode === "browse" ? button : field} onClick={() => { setMode("browse"); setRevealed(false); }}><UiText value="Browse deck"/></button>
    </div>
    <p>{deck.length} {"cards -"} {due.length} {"due"}</p>
    {card ? <div className="space-y-3 rounded-xl border bg-[var(--panel-raised)] p-5">
      <p className="text-sm">{card.topic} {"- Box"} {reviews[card.id]?.box ?? 1} {"of 5"}{mode === "browse" ? ` - ${index % deck.length + 1}/${deck.length}` : ""}</p>
      <p className="text-lg font-semibold">{card.text}</p>
      {revealed ? <><p>{card.choices[card.answer]}</p>
        {mode === "due" && <div className="flex gap-3">{[false, true].map((correct) => (
          <button className={correct ? button : field} key={String(correct)} onClick={() => {
            setReviews({ ...reviews, [card.id]: reviewFlashcard(reviews[card.id]?.box ?? 1, correct, Date.now()) }); setRevealed(false);
          }}><UiText value={correct ? "Got it" : "Review again"}/></button>
        ))}</div>}
      </> : <button className={button} onClick={() => setRevealed(true)}><UiText value="Flip card"/></button>}
      {mode === "browse" && <button className={field} onClick={() => { setIndex(index + 1); setRevealed(false); }}><UiText value="Next card"/></button>}
    </div> : <p><UiText value="No cards are due for this topic. Browse the deck to keep practicing."/></p>}
  </div>;
}

const time = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Yerevan", dateStyle: "medium", timeStyle: "short" });
const day = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Yerevan", dateStyle: "full" });
const duration = (minutes: number) => [Math.floor(minutes / 60) ? `${Math.floor(minutes / 60)}h` : "", minutes % 60 ? `${minutes % 60}m` : ""].filter(Boolean).join(" ");

function ExamPlan({ exams, slots }: { exams: Exam[]; slots: Slot[] }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [values, setValues] = useState<Record<string, { confidence: number; weight: number }>>({});
  const [plan, setPlan] = useState<ReturnType<typeof buildExamPlan> | null>(null);
  const inputs = exams.filter((exam) => selected.includes(exam.id)).map((exam) => {
    const topics = [...new Set(learningCourses.find(({ code }) => code === exam.course)?.questions.map(({ topic }) => topic) ?? ["Core concepts", "Practice problems"])];
    return { ...exam, topics: topics.map((title) => ({ title, ...(values[`${exam.id}:${title}`] ?? { confidence: 0.5, weight: 3 }) })) };
  });
  const dates = [...new Set(plan?.blocks.map((block) => day.format(block.start)) ?? [])];
  return <div className="space-y-4">
    <p className="jarvis-status-warning rounded-lg p-3 text-sm"><UiText value="This planner uses sample exams and availability, not your personal calendar."/></p><Link href="/study-plans" className="ui-action-secondary"><UiText value="Create your own study plan"/></Link><p><UiText value="Choose exams and set topic confidence and weight. Times use Asia/Yerevan and free slots from Academics."/></p>
    {exams.length ? exams.map((exam) => <label className="block" key={exam.id}>
      <input type="checkbox" checked={selected.includes(exam.id)} onChange={(event) => {
        setSelected(event.target.checked ? [...selected, exam.id] : selected.filter((id) => id !== exam.id)); setPlan(null);
      }} /> {exam.title} - {time.format(exam.start)}
    </label>) : <p><UiText value="No upcoming sample exams."/></p>}
    {inputs.map((exam) => <fieldset className="space-y-3 rounded border p-3" key={exam.id}><legend className="font-semibold">{exam.title}</legend>
      {exam.topics.map((topic) => <div className="flex flex-wrap items-center gap-3" key={topic.title}>
        <span className="font-medium">{topic.title}</span>
        <label><UiText value="Confidence"/> <input className={field} type="range" min="0" max="1" step="0.05" value={topic.confidence}
          onChange={(event) => { setValues({ ...values, [`${exam.id}:${topic.title}`]: { weight: topic.weight, confidence: Number(event.target.value) } }); setPlan(null); }} /> {topic.confidence}</label>
        <label><UiText value="Weight"/> <select className={field} value={topic.weight} onChange={(event) => {
          setValues({ ...values, [`${exam.id}:${topic.title}`]: { confidence: topic.confidence, weight: Number(event.target.value) } }); setPlan(null);
        }}>{[1, 2, 3, 4, 5].map((weight) => <option key={weight}>{weight}</option>)}</select></label>
      </div>)}
    </fieldset>)}
    <button className={button} disabled={!inputs.length} onClick={() => setPlan(buildExamPlan(inputs, slots))}><UiText value="Build study plan"/></button>
    {plan && <div className="space-y-3" aria-live="polite">
      {plan.warnings.map((warning) => <p className="rounded bg-[var(--highlight)] p-2" key={warning.examId}>{"Short by"} {duration(warning.minutes)} {"for"} {warning.title}.</p>)}
      {!dates.length && <p><UiText value="No study blocks fit the available time."/></p>}
      {dates.map((date) => <section key={date} className="rounded border p-3"><h3 className="font-semibold">{date}</h3>
        <ul>{plan.blocks.filter((block) => day.format(block.start) === date).map((block) => <li key={block.start} className="mt-2">
          <strong><UiText value={block.kind === "revision" ? "Revision - " : ""}/>{block.title}</strong>
          <p>{time.format(block.start)} – {time.format(block.end)}</p><p className="text-sm">{block.why}</p>
        </li>)}</ul>
      </section>)}
    </div>}
  </div>;
}

type TimetableLesson = { course: string; title: string; start: string; status: string };

function DailyStudy({ lessons, date }: { lessons: TimetableLesson[]; date: string }) {
  const [day, setDay] = useState(date);
  const scheduled = [...new Set(lessons.filter((lesson) => lesson.start.startsWith(day) && lesson.status !== "Cancelled").map(({ course }) => course))];
  const available = learningCourses.filter(({ code }) => scheduled.includes(code));
  return <section className="jarvis-console-section space-y-3">
    <div className="jarvis-portal-heading"><div><h2><UiText value="Practice from a sample timetable"/></h2><p><UiText value="This example is not your personal timetable. Open your dashboard for your actual classes."/></p></div><Link href="/account/calendar" className="ui-action-secondary"><UiText value="Open calendar"/></Link></div>
    <label><UiText value="Class date"/> <input className={field} type="date" value={day} onChange={(event) => setDay(event.target.value)} /></label>
    {available.length ? <ul className="space-y-2">{available.map(({ code, title }) => (
      <li key={code} className="flex flex-wrap items-center gap-3">
        <strong>{title}</strong>
        <Link className="underline" href={`/quizzes?course=${encodeURIComponent(code)}#topic-review`}><UiText value="Topic quizzes"/></Link>
        <Link className="underline" href={`/learning/flashcards?course=${code}`}><UiText value={"Flashcards"}/></Link>
        <Link className="underline" href={`/focus?course=${encodeURIComponent(code)}`}><UiText value="Focus session"/></Link>
      </li>
    ))}</ul> : <p><UiText value="No subjects with practice decks on this date. Choose a date or open Quizzes to practice."/></p>}
  </section>;
}

export function Learning({ page, exams, slots, lessons, date, initialCourse }: {
  page: string; exams: Exam[]; slots: Slot[]; lessons: TimetableLesson[]; date: string; initialCourse?: string;
}) {
  const [preferred, setPreferred] = useLearningData("course", learningCourses[0].code);
  const [selection, setSelection] = useState(initialCourse);
  const code = selection ?? preferred;
  const setCode = (value: string) => { setSelection(value); setPreferred(value); };
  const course = learningCourses.find((entry) => entry.code === code) ?? learningCourses[0];
  const title = pages.find(([key]) => key === page)?.[1];
  const content = {
    materials: <Materials course={course} />,
    flashcards: <Flashcards course={course} />,
    "code-trace": <CodeTrace />,
    "exam-plan": <ExamPlan exams={exams} slots={slots} />,
  }[page];
  return <main className="jarvis-professional-workspace mx-auto space-y-5 px-4 py-6 sm:px-6">
    <header className="jarvis-console-header"><div><p className="jarvis-console-breadcrumb"><Link href="/account"><UiText value="Back to dashboard"/></Link><span aria-hidden="true">/</span><UiText value="Learning tools"/></p>
      <h1 id="learning-title"><UiText value="Learning tools"/></h1>
      <p><UiText value="Practice course topics, organize materials and prepare for exams."/></p></div>
      <div className="jarvis-console-header-actions"><Link href="/study-plans" className="ui-action-secondary"><UiText value="Study Plans"/></Link><Link href="/quizzes" className="ui-action-secondary"><UiText value="Practice quizzes"/></Link></div>
    </header>
    <nav aria-labelledby="learning-title" className="jarvis-portal-nav">
      <Link href="/learning" aria-current={page === "overview" ? "page" : undefined}><UiText value="Overview"/></Link>
      {pages.map(([key, label]) => <Link key={key} href={`/learning/${key}`} aria-current={page === key ? "page" : undefined}><UiText value={label}/></Link>)}
    </nav>
    {title ? <section className="jarvis-console-section space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="flex items-center gap-2 text-2xl font-semibold"><UiText value={title}/></h2>
        {page !== "exam-plan" && page !== "code-trace" && <CoursePicker course={course.code} onChange={setCode} />}
      </div>
      <div key={`${page}:${course.code}`}>{content}</div>
    </section> : <DailyStudy lessons={lessons} date={date} />}
  </main>;
}

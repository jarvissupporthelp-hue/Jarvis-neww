"use client";
import {UiText, useInterfaceCopy} from "@/app/components/interface-language";


import { lessonPeriods } from "./lesson-periods";
import { CatalogTools, useCatalog } from "./catalog-tools";
import { BookOpen, Building2, Info } from "lucide-react";
import { useState } from "react";
import { labels, useLibrary, LibraryLoadFeedback } from "./library-personal";
import { digitalLibrary, type Locale } from "@/lib/locales";
import { bookCategories, bookLanguages, filterBooks, libraryFaculties } from "./books";

const input = "block min-w-0 max-w-full w-full truncate rounded-lg border border-slate-300 bg-white px-3 py-2";
const panel = "jarvis-console-section jarvis-campus-panel";
const subjects = ["Computer Networks", "Applied Mathematics", "Algorithms", "French", "Computer Architecture", "English"];
const floorLabels = ["First floor", "Second floor", "Third floor", "Fourth floor", "Fifth floor", "Sixth floor"];
const imaRoomCounts = [4, 5, 4];

export function RoomSimulation() {
  const t = useInterfaceCopy();
  const [building, setBuilding] = useState("main");
  const [floor, setFloor] = useState(1);
  const [weekday, setWeekday] = useState(0);
  const [slot, setSlot] = useState(1);
  const isIma = building === "ima";
  const rooms = Array.from({ length: isIma ? imaRoomCounts[floor - 1] : 6 }, (_, index) => {
    const rotation = weekday + index + floor + (isIma ? 1 : 0);
    const roomNumber = floor * 100 + index + 1;
    const isHall = isIma && roomNumber === 301;
    const office = isIma
      ? roomNumber === 304 ? "Dean’s office" : null
      : floor === 1 ? "Administrative and dean’s offices" : null;
    return {
      label: isHall ? "IAPI HALL" : String(roomNumber),
      isHall,
      office,
      busy: (rotation + slot) % 3 !== 0,
      subject: subjects[(rotation + slot) % subjects.length],
    };
  });

  return <section className="space-y-4" aria-label={t("Classroom simulation")}>
    <div className={panel}>
      <div className="jarvis-portal-heading"><div><h2>{t("Classroom simulation")}</h2><p>{t("Classroom availability is simulated. Times are shown in Asia/Yerevan.")}</p></div><span className="jarvis-campus-demo-label"><Info size={16}/>{t("Simulation only")}</span></div>
      <div className="jarvis-portal-filters">
        <label className="min-w-0">{t("Building")}
          <select className={input} value={building} onChange={e => {
            const next = e.target.value;
            setBuilding(next);
            if (next === "ima" && floor > imaRoomCounts.length) setFloor(1);
          }}>
            <option value="main">{t("Main Building")}</option>
            <option value="ima">{t("IMA Faculty Building")}</option>
          </select>
        </label>
        <label className="min-w-0">{t("Floor")}
          <select className={input} value={floor} onChange={e => setFloor(Number(e.target.value))}>
            {floorLabels.slice(0, isIma ? imaRoomCounts.length : floorLabels.length).map((label, index) =>
              <option key={label} value={index + 1}>{t(label)}</option>)}
          </select>
        </label>
        <label className="min-w-0">{t("Day")}
          <select className={input} value={weekday} onChange={e => setWeekday(Number(e.target.value))}>
            {["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"].map((day, index) =>
              <option key={day} value={index}>{t(day)}</option>)}
          </select>
        </label>
        <label className="min-w-0">{t("Class period")}
          <select className={input} value={slot} onChange={e => setSlot(Number(e.target.value))}>
            {lessonPeriods.map((period, index) => <option key={period.start} value={index}>{period.label}</option>)}
          </select>
        </label>
      </div>
    </div>
    <div className={panel}>
      <div className="jarvis-portal-heading"><div><h2>{t("Floor plan")}</h2><p>{t("Simulation only - not actual room availability.")}</p></div><span className="jarvis-role-chip">{rooms.length} {t("Rooms")}</span></div>
      <ul className="mt-4 grid auto-rows-fr grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label={t("Floor plan")}>
        {rooms.map(({ label, isHall, office, busy, subject }) => {
          const status = office ?? (busy ? "Busy" : "Free");
          const color = office || busy
            ? "jarvis-status-danger"
            : "jarvis-status-success";
          return <li key={label} className={`min-w-0 rounded-xl border p-4 ${color} ${isHall ? "min-h-32 sm:col-span-2" : ""}`}>
            <h4 className="flex items-center gap-2 text-lg font-semibold"><Building2 size={17} aria-hidden="true"/>{label}</h4>
            <p className="mt-1 text-sm font-medium">{t(status)}</p>
            {!office && <p className="mt-1 text-sm">{t(busy ? subject : "No class scheduled")}</p>}
          </li>;
        })}
      </ul>
    </div>
  </section>;
}

export function DigitalLibrary({ locale }: { locale: Locale }) {
  const ui=useInterfaceCopy();
  const [limit,setLimit]=useState(12);
  const profile = useLibrary(locale);
  const controls = useCatalog(locale);
  const copy = digitalLibrary[profile.language];
  const t = labels[profile.language];
  const [shelf,setShelf] = useState("");
  const saved = new Map(profile.entries.map(entry => [entry.book_id,entry]));
  const [faculty, setFaculty] = useState("");
  const [language, setLanguage] = useState("");
  const [category, setCategory] = useState("");
  const [query, setQuery] = useState("");
  const [format, setFormat] = useState("");
  const matches = filterBooks({ query, faculty, language, category, format }, controls.catalog).filter(book => !shelf || (shelf === "liked" ? saved.get(book.id)?.liked : saved.get(book.id)?.status === shelf));

  const visible=matches.slice(0,limit);
  function clearFilters() {
    setLimit(12);
    setFaculty("");
    setLanguage("");
    setCategory("");
    setQuery("");
    setFormat("");
    setShelf("");
  }

  return <section aria-labelledby="digital-library-heading" className="space-y-4">
    <div className={panel}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="digital-library-heading" className="flex items-center gap-3 text-xl font-semibold tracking-tight"><BookOpen className="size-7 text-[var(--success-text)]" aria-hidden="true"/><UiText value={copy.title}/></h2>
          <p className="mt-1 text-sm text-[var(--muted)]"><UiText value={copy.description}/></p>
        </div>
      </div>
      <div className="jarvis-library-search mt-4">
        <label className="min-w-0"><UiText value={copy.search}/>
          <input type="search" className={input} value={query} onChange={(event) => {setQuery(event.target.value);setLimit(12)}} />
        </label>
        <label className="min-w-0"><UiText value={copy.faculty}/>
          <select className={input} value={faculty} onChange={(event) => {setFaculty(event.target.value);setLimit(12)}}>
            <option value=""><UiText value={copy.allFaculties}/></option>
            {libraryFaculties.map((value) => <option key={value} value={value}>{value === "informatics" ? "IMA" : copy.faculties[value]}</option>)}
          </select>
        </label>
        <label className="min-w-0"><UiText value={copy.language}/>
          <select className={input} value={language} onChange={(event) => {setLanguage(event.target.value);setLimit(12)}}>
            <option value=""><UiText value={copy.allLanguages}/></option>
            {bookLanguages.map((value) => <option key={value} value={value}>{copy.languages[value]}</option>)}
          </select>
        </label>
        <label className="min-w-0"><UiText value={copy.category}/>
          <select className={input} value={category} onChange={(event) => {setCategory(event.target.value);setLimit(12)}}>
            <option value=""><UiText value={copy.allCategories}/></option>
            {bookCategories.map((value) => <option key={value} value={value}>{copy.categories[value]}</option>)}
          </select>
        </label>
        <label className="min-w-0"><UiText value={copy.format}/>
          <select className={input} value={format} onChange={(event) => {setFormat(event.target.value);setLimit(12)}}>
            <option value=""><UiText value={copy.allFormats}/></option>
            <option value="PDF">PDF</option>
            <option value="EPUB">EPUB</option>
            <option value="online"><UiText value={copy.read}/></option>
          </select>
        </label>
      </div>
    </div>
    <CatalogTools controls={controls}/>
    {profile.user && <nav aria-label={t[0]} className="jarvis-section-nav">{["","later","reading","read","liked"].map((v,i)=><button key={v} aria-pressed={shelf===v} onClick={()=>{setShelf(v);setLimit(12)}}>{i?t[i]:t[5]}</button>)}</nav>}
    <LibraryLoadFeedback status={profile.status} retry={profile.retry}/>
    {profile.notice && <p role="status"><UiText value={profile.notice}/></p>}
    <div className="flex items-center justify-between gap-3 text-sm">
      <p role="status" className="text-[var(--muted)]">{copy.books(matches.length)}{matches.length>visible.length&&` (${ui("Shown")}: ${visible.length})`}</p>
      {(faculty || language || category || query || format || shelf) && <button type="button" onClick={clearFilters} className="font-semibold text-[var(--success-text)] underline"><UiText value={copy.reset}/></button>}
    </div>
    <ul className="jarvis-library-book-grid">
      {visible.map(({ id, title, author, language, category, faculties, source, download }) => <li className="jarvis-library-book-card" key={id}>
        <p className="text-xs font-semibold text-[var(--success-text)]">{copy.languages[language]} - {copy.categories[category]}</p>
        <h3 lang={language} className="mb-1 mt-2 break-words font-serif text-xl font-semibold leading-tight">{title}</h3>
        <p lang={language} className="text-sm text-[var(--muted)]">{author}</p>
        {faculties.length > 0 && <p className="mt-1 text-xs text-[var(--muted)]">{faculties.map((value) => copy.faculties[value]).join(" - ")}</p>}
        <div className="jarvis-library-book-actions">
          {(!download || download.url !== source) && <a href={source} target="_blank" rel="noreferrer" className="ui-action-secondary" aria-label={`${copy.read} — ${title}`}><UiText value={copy.read}/> ↗</a>}
          {download && <a href={download.url} download={download.hosted || undefined} target={download.hosted ? undefined : "_blank"} rel="noreferrer" className="ui-action-secondary" aria-label={`${copy.download} ${download.format} — ${title}`}><UiText value={copy.download}/> {download.format}<UiText value={download.hosted ? "" : " ↗"}/></a>}
        </div>
        {(controls.data?.manager || controls.data?.state === "approved") && <button type="button" className="mt-3 self-start text-sm font-semibold text-[var(--text)] underline" disabled={controls.busy}
          onClick={() => { if (window.confirm((controls.hy ? "Հեռացնե՞լ գրադարանից։ " : "Remove from the library? ") + title)) void controls.act("remove", {id}); }}>
          {controls.hy ? "Հեռացնել գիրքը" : "Remove book"}
        </button>}
        {profile.user && <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t pt-3">
          <select aria-label={t[13]+" — "+title} disabled={profile.busy} value={saved.get(id)?.status??""} onChange={e=>void profile.saveBook(id,{status:e.target.value})}>
            {["","later","reading","read"].map((v,i)=><option key={v} value={v}>{i?t[i]:t[13]}</option>)}
          </select>
          <button disabled={profile.busy} aria-label={(saved.get(id)?.liked?t[15]:t[14])+" — "+title} aria-pressed={!!saved.get(id)?.liked} onClick={()=>void profile.saveBook(id,{liked:!saved.get(id)?.liked})} className="rounded-full border px-3 py-1 aria-pressed:text-[var(--danger-text)]"><UiText value={saved.get(id)?.liked?"♥":"♡"}/> {saved.get(id)?.liked?t[4]:t[14]}</button>
        </div>}
      </li>)}
    </ul>
    {visible.length<matches.length&&<button type="button" className="ui-action-secondary" onClick={()=>setLimit(n=>n+12)}>{ui("Show more books")}</button>}
    {controls.data && !matches.length && <p><UiText value={copy.empty}/></p>}
  </section>;
}

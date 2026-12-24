"use client";
import { displayLabel } from "@/lib/display-label";
import { InterfaceLanguage, UiText, useInterfaceCopy } from "@/app/components/interface-language";


import type { AssignmentDeadline } from "@/lib/course-assignments";
import { BookOpen, CalendarDays, CheckCircle2, ClipboardList, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useContext, useEffect, useState, type ReactNode } from "react";

type Lesson = {
  id: string; course: string; lesson_date: string; starts_at: string; ends_at: string; room: string;
};
type Dashboard = {
  name: string;
  date: string;
  today: Lesson[];
  next: Lesson | null;
  courses: { id: string; code: string; name: string; semester: string }[];
  assignmentDeadlines?: AssignmentDeadline[] | null;
  studyProgress?: { id: string; course_name: string; exam_date: string; scheduled: number; completed: number }[];
};

const dateLocales: Record<string, string> = { en: "en-GB", hy: "hy-AM", fr: "fr-FR", ru: "ru-RU" };

function dateLabel(date: string, language: string, weekday = true) {
  return new Intl.DateTimeFormat(dateLocales[language] ?? "en-GB", {
    ...(weekday ? { weekday: "long" as const } : {}),
    day: "numeric", month: "long", timeZone: "UTC",
  }).format(new Date(date + "T00:00:00Z"));
}

function Metric({ icon: Icon, tone, label, value, detail }: {
  icon: LucideIcon; tone: "violet" | "blue" | "amber" | "green";
  label: string; value: ReactNode; detail: string;
}) {
  return <div className="ui-overview-metric" data-tone={tone}>
    <span className="ui-metric-icon" aria-hidden="true"><Icon size={19} strokeWidth={1.9}/></span>
    <div className="ui-metric-copy">
      <span>{label}</span><strong>{value}</strong><small>{detail}</small>
    </div>
  </div>;
}

export function StudentDashboard({ getToken }: { getToken: () => Promise<string | undefined> }) {
  const language = useContext(InterfaceLanguage);
  const t = useInterfaceCopy();
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const token = await getToken();
        const response = await fetch("/api/dashboard", {
          signal: controller.signal,
          headers: { Authorization: "Bearer " + (token ?? "") },
        });
        if (!response.ok) throw new Error();
        const result = await response.json();
        if (!controller.signal.aborted) { setData(result); setError(""); }
      } catch {
        if (!controller.signal.aborted) setError("We could not load your dashboard. Check your connection and retry.");
      }
    })();
    return () => controller.abort();
  }, [getToken, retry]);

  if (!data) return <section className="ui-empty-block" role={error ? "alert" : "status"}>
    <strong><UiText value={error ? "Dashboard unavailable" : "Getting your dashboard ready…"}/></strong>
    <p>{t(error || "Loading classes, deadlines, and courses.")}</p>
    {error && <button type="button" className="ui-action-secondary" onClick={() => { setError(""); setRetry((n) => n + 1); }}><UiText value="Try again"/></button>}
  </section>;

  const plans = data.studyProgress ?? [];
  const totalSessions = plans.reduce((n, p) => n + p.scheduled, 0);
  const doneSessions = plans.reduce((n, p) => n + p.completed, 0);
  const deadlines = data.assignmentDeadlines;
  const firstName = data.name.trim().split(/\s+/)[0] || t("Student");
  const firstClass = data.today[0];

  return <section className="ui-overview" aria-labelledby="student-dashboard-heading">
    <header className="ui-overview-header">
      <div>
        <span className="ui-kicker">{t("YOUR WORKSPACE")} <span className="ui-kicker-dot">-</span> {dateLabel(data.date, language)}</span>
        <h2 id="student-dashboard-heading">{t("Good to see you,")} {firstName}<span className="ui-title-dot">.</span></h2>
        <p>{t("Here is what is happening across your studies.")}</p>
      </div>
      <nav aria-label={t("Quick actions")} className="ui-overview-actions">
        <Link href="/account/tasks" className="ui-action-secondary"><UiText value="My tasks"/></Link>
        <Link href="/account/calendar" className="ui-action-primary"><UiText value="Open calendar"/> <span aria-hidden="true">↗</span></Link>
      </nav>
    </header>

    <div className="ui-overview-metrics" role="group" aria-label={t("Academic snapshot")}>
      <Metric icon={CalendarDays} tone="violet" label={t("Classes today")} value={data.today.length} detail={t("Your schedule")}/>
      <Metric icon={BookOpen} tone="blue" label={t("Current courses")} value={data.courses.length} detail={t("Enrolled subjects")}/>
      <Metric icon={ClipboardList} tone="amber" label={t("Deadlines")} value={deadlines === null ? "—" : deadlines?.length ?? 0} detail={t("Upcoming work")}/>
      <Metric icon={CheckCircle2} tone="green" label={t("Study sessions")} value={<>{doneSessions}<em> / {totalSessions}</em></>} detail={t("Completed")}/>
    </div>

    <div className="ui-overview-primary">
      <section className="ui-focus-card" aria-labelledby="ui-today-title">
        <div className="ui-focus-card-header">
          <div><span className="ui-kicker">{t("DAILY AGENDA")}</span><h3 id="ui-today-title">{t("Today’s schedule")}</h3></div>
          <span className="ui-soft-pill">{data.today.length} <UiText value={data.today.length === 1 ? "class" : "classes"}/></span>
        </div>
        {data.today.length ? <ol className="ui-timeline">
          {data.today.map((lesson) => <li key={lesson.id}>
            <time>{lesson.starts_at.slice(0, 5)}</time>
            <div className="ui-timeline-marker" aria-hidden="true" />
            <div className="ui-timeline-content">
              <strong>{lesson.course}</strong>
              <span>{lesson.starts_at.slice(0,5)} – {lesson.ends_at.slice(0,5)}</span>
              <small>{lesson.room || t("Room not assigned")}</small>
            </div>
          </li>)}
        </ol> : <div className="ui-empty-block">
          <span className="ui-empty-symbol" aria-hidden="true">☀</span>
          <strong>{t("A clear day ahead")}</strong>
          <p>{t("No university classes scheduled today.")}</p>
        </div>}
        <Link href="/account/calendar" className="ui-panel-footer-link">{t("Explore weekly calendar")} <span aria-hidden="true">→</span></Link>
      </section>

      <aside className="ui-next-panel" aria-labelledby="ui-next-title">
        <span className="ui-kicker">{t("UP NEXT")}</span>
        <h3 id="ui-next-title">{t("Your next class")}</h3>
        {data.next ? <div className="ui-next-content">
          <span className="ui-next-date">{dateLabel(data.next.lesson_date, language, false)}</span>
          <strong>{data.next.course}</strong>
          <span>{data.next.starts_at.slice(0, 5)} – {data.next.ends_at.slice(0, 5)}</span>
          <span>{data.next.room || t("Room not assigned")}</span>
        </div> : <div className="ui-next-content">
          <strong>{t("Nothing scheduled yet")}</strong>
          <span>{t("Your upcoming classes will appear here.")}</span>
        </div>}
        {firstClass && <div className="ui-next-note"><span aria-hidden="true">✦</span><span><UiText value={data.today.length === 1 ? "One class on your schedule today." : "Your full schedule is ready in the calendar."}/></span></div>}
        <Link href="/focus" className="ui-action-secondary">{t("Start a focus session")} <span aria-hidden="true">↗</span></Link>
      </aside>
    </div>

    <div className="ui-overview-secondary">
      <section className="ui-overview-panel" aria-labelledby="ui-deadlines-title">
        <div className="ui-overview-panel-head"><div><span className="ui-kicker">{t("COURSEWORK")}</span><h3 id="ui-deadlines-title">{t("Upcoming deadlines")}</h3></div>
          <span className="ui-soft-pill">{deadlines === null ? t("Unavailable") : `${deadlines?.length ?? 0} ${t("Deadlines")}`}</span></div>
        {deadlines === null ? <div className="ui-empty-block"><strong>{t("Deadlines unavailable")}</strong><p>{t("Try the calendar again later.")}</p></div>
        : deadlines?.length ? <ul className="ui-overview-deadlines">{deadlines.map((item) => (
          <li key={item.id}>
            <div className="ui-date-chip">
              <strong>{item.due_on.slice(8,10)}</strong>
              <span>{new Intl.DateTimeFormat(dateLocales[language] ?? "en-GB", {month:"short",timeZone:"UTC"}).format(new Date(item.due_on+"T00:00:00Z"))}</span>
            </div>
            <div className="ui-deadline-copy">
              <details><summary>{item.title}</summary><p>{item.brief}</p></details>
              <span>{item.offering.course.name} - {item.due_at.slice(0,5)}</span>
            </div>
          </li>
        ))}</ul> : <div className="ui-empty-block"><strong>{t("All caught up")}</strong><p>{t("No published deadlines coming up.")}</p></div>}
      </section>

      <section className="ui-overview-panel" aria-labelledby="ui-progress-title">
        <div className="ui-overview-panel-head"><div><span className="ui-kicker">{t("YOUR PROGRESS")}</span><h3 id="ui-progress-title">{t("Study plans")}</h3></div>
          <Link href="/study-plans">{t("Open plans")} ↗</Link></div>
        {plans.length ? <ul className="ui-overview-plans">{plans.map((plan) => {
          const percentage = plan.scheduled ? Math.min(100, Math.max(0, Math.round(plan.completed / plan.scheduled * 100))) : 0;
          return <li key={plan.id}>
            <div><strong>{plan.course_name}</strong><span>{plan.completed} / {plan.scheduled} {t("sessions")}</span></div>
            <div className="ui-progress-meter" role="progressbar" aria-label={`${plan.course_name} - ${t("Completed")}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percentage}>
              <span style={{width: percentage + "%"}} />
            </div>
            <small>{t("Exam")} {dateLabel(plan.exam_date, language, false)}</small>
          </li>;
        })}</ul> : <div className="ui-empty-block"><strong>{t("No plans yet")}</strong><p>{t("Plan your revision and track your study sessions.")}</p><Link href="/study-plans" className="ui-action-secondary">{t("Create study plan")}</Link></div>}
      </section>
    </div>

    <section id="student-courses" className="ui-overview-panel" aria-labelledby="ui-courses-title">
      <div className="ui-overview-panel-head"><div><span className="ui-kicker">{t("MY UNIVERSITY")}</span><h3 id="ui-courses-title"><UiText value={"Courses"}/></h3></div>
        <Link href="/resources">{t("Course resources")} ↗</Link></div>
      {data.courses.length ? <ul className="ui-course-tiles">
        {data.courses.map((course) => <li key={course.id}>
          <span className="ui-course-avatar" aria-hidden="true">{course.code.slice(0,2).toUpperCase()}</span>
          <span><strong><Link href={`/academics/courses/${course.id}`}>{course.name}</Link></strong><small>{course.code} - {displayLabel(course.semester)}</small></span>
        </li>)}
      </ul> : <div className="ui-empty-block"><strong>{t("No courses enrolled")}</strong><p>{t("Contact your university administrator about course access.")}</p></div>}
    </section>
  </section>;
}

"use client";

import { useContext } from "react";
import { ArrowRight, BookOpen, BriefcaseBusiness, CalendarDays, CheckCircle2, GraduationCap, LayoutDashboard, MapPin, Sparkles, Swords, Timer, ListChecks, ShieldCheck } from "lucide-react";
import { InterfaceLanguage, useInterfaceCopy } from "./components/interface-language";
import Link from "next/link";

const modules = [
  { href: "/academics", title: "Academic records", description: "Courses, grades and assignments", icon: GraduationCap },
  { href: "/learning", title: "Learning tools", description: "Practice, revise and plan your studies", icon: BookOpen },
  { href: "/arena", title: "Arena", description: "Learn through academic challenges", icon: Swords },
  { href: "/campus", title: "Campus resources", description: "Library, spaces and campus services", icon: MapPin },
  { href: "/career", title: "Career", description: "Explore your next steps", icon: BriefcaseBusiness },
  { href: "/chat", title: "AI Agent", description: "Study with an AI assistant", icon: Sparkles },
] as const;

export default function Home() {
  const language = useContext(InterfaceLanguage);
  const t = useInterfaceCopy();
  const localized = (href: string) => `${href}?lang=${language}`;
  return (
    <main className="jarvis-landing">
      <section className="jarvis-landing-hero" aria-labelledby="jarvis-hero-title">
        <div className="jarvis-hero-copy">
          <p className="jarvis-landing-eyebrow">{t("THE NEW WAY TO STUDY SMARTER")}</p>
          <h1 id="jarvis-hero-title">{t("Everything academic.")}<br/><span>{t("One workspace.")}</span></h1>
          <p className="jarvis-landing-description">{t("Your classes, course materials, tasks, and study time in one place.")}</p>
          <div className="jarvis-landing-actions">
            <Link className="jarvis-landing-primary" href={localized("/account")}>{t("Open your workspace")} <ArrowRight size={18} aria-hidden="true"/></Link>
            <span className="jarvis-landing-secondary"><ShieldCheck size={16} aria-hidden="true"/>{t("Invitation-only access · UFAR pilot")}</span>
          </div>
        </div>
        <div className="jarvis-preview" aria-label={t("Illustration of the JARVIS academic dashboard")}>
          <div className="jarvis-preview-bar"><i/><i/><i/><strong>{t("JARVIS. Academic workspace")}</strong><span className="jarvis-preview-demo">{t("Preview")}</span></div>
          <div className="jarvis-preview-content">
            <div className="jarvis-preview-nav" aria-hidden="true">
              <span><LayoutDashboard/>{t("Dashboard")}</span><span><CalendarDays/>{t("Calendar")}</span><span><BookOpen/>{t("Courses")}</span><span><ListChecks/>{t("Tasks")}</span><span><Timer/>{t("Focus")}</span>
            </div>
            <div className="jarvis-preview-main">
              <h2>{t("Good morning.")}</h2>
              <p>{t("Your academic week, organized.")}</p>
              <div className="jarvis-preview-banner"><span>{t("YOUR WORKSPACE")}</span><strong>{t("Make today count.")}</strong><Sparkles size={24} aria-hidden="true"/></div>
              <div className="jarvis-preview-stats">
                <div className="jarvis-preview-stat"><CalendarDays size={17} aria-hidden="true"/><strong>03</strong><span>{t("Classes today")}</span></div>
                <div className="jarvis-preview-stat"><CheckCircle2 size={17} aria-hidden="true"/><strong>05</strong><span>{t("Tasks to do")}</span></div>
              </div>
            </div>
          </div>
        </div>
      </section>
      <section className="jarvis-landing-explore" aria-labelledby="jarvis-explore-title">
        <h2 id="jarvis-explore-title">{t("Explore JARVIS modules")}</h2>
        <nav className="jarvis-integrated-tools" aria-labelledby="jarvis-explore-title">
          {modules.map(({ href, title, description, icon: ModuleIcon }) => (
            <Link key={href} href={localized(href)} prefetch={false}>
              <span className="jarvis-module-icon"><ModuleIcon size={21} aria-hidden="true"/></span>
              <span className="jarvis-module-copy"><strong>{t(title)}</strong><small>{t(description)}</small></span>
              <ArrowRight className="jarvis-module-arrow" size={17} aria-hidden="true"/>
            </Link>
          ))}
        </nav>
      </section>
      <section className="jarvis-landing-features" aria-label={t("Why JARVIS")}>
        <article className="jarvis-landing-feature"><CalendarDays aria-hidden="true"/><strong>{t("Academic calendar")}</strong><p>{t("See classes, assignments, study sessions, and your personal time in one place.")}</p></article>
        <article className="jarvis-landing-feature"><BookOpen aria-hidden="true"/><strong>{t("Course resources")}</strong><p>{t("Find your lecturer's materials, assignment details, and study resources.")}</p></article>
        <article className="jarvis-landing-feature"><ShieldCheck aria-hidden="true"/><strong>{t("Role-based workspace")}</strong><p>{t("A focused experience for students, lecturers, and university administrators.")}</p></article>
      </section>
    </main>
  );
}

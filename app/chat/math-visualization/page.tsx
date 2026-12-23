
import type { Metadata } from "next";
import Link from "next/link";
import { isMathLocale, mathVisualization, type MathLocale } from "@/lib/locales";
import { mathTopics } from "@/lib/math-visualizations";
import { MathLabFrame } from "./math-lab-frame";

export const metadata: Metadata = {
  title: "Math visualizations | JARVIS",
  description: "Interactive mathematics lab in JARVIS.",
};

export default async function MathVisualizationPage({ searchParams }: PageProps<"/chat/math-visualization">) {
  const query = await searchParams;
  const locale = isMathLocale(query.lang) ? query.lang : "hy";
  const requested = typeof query.module === "string" ? query.module : "";
  const selected = mathTopics.find((topic) => topic.id === requested);
  const copy = mathVisualization[locale];
  const labUrl = "/math-lab/index.html" + (selected ? "?module=" + selected.id : "");
  const href = (module?: string, lang: MathLocale = locale) => "/chat/math-visualization?lang=" + lang + (module ? "&module=" + module : "");

  return <main className="math-page" lang={locale}>
    <div className="math-page-header">
      <div>
        <p className="math-page-kicker">{copy.eyebrow}</p>
        <h1>{copy.title}<span aria-hidden="true">.</span></h1>
        <p className="math-page-description">{copy.description}</p>
      </div>
      <nav className="math-page-language" aria-label={copy.language}>
        {([["hy", "Հայերեն"], ["en", "English"], ["fr", "Français"], ["ru", "Русский"]] as const).map(([lang, label]) =>
          <Link key={lang} href={href(selected?.id, lang)} hrefLang={lang} lang={lang} aria-current={locale === lang ? "page" : undefined}>{label}</Link>
        )}
      </nav>
    </div>

    <div className="math-page-topics">
      <div className="math-page-topics-heading"><h2>{copy.topics}</h2><Link href={`/chat?lang=${locale}`}>← {copy.back}</Link></div>
      <nav aria-label={copy.topics} className="jarvis-section-nav">
        <Link aria-current={!selected ? "page" : undefined} href={href()}>{copy.all}</Link>
        {mathTopics.map((topic) => <Link key={topic.id} href={href(topic.id)} aria-current={selected?.id === topic.id ? "page" : undefined}>
          <span aria-hidden="true">{topic.symbol}</span>{topic[locale]}
        </Link>)}
      </nav>
    </div>
    <MathLabFrame labUrl={labUrl} locale={locale} copy={copy} />
    <p className="math-page-note">{copy.note}</p>
  </main>;
}

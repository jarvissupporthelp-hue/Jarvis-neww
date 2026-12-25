
import {UiText} from "@/app/components/interface-language";
import Link from "next/link";
import { digitalLibrary } from "@/lib/locales";
import { ResourceWorkspace } from "./workspace";

export default async function ResourcesPage({ searchParams }: PageProps<"/resources">) {
  const { lang } = await searchParams;
  const locale = lang === "hy" ? "hy" : "en";
  const library = digitalLibrary[locale];
  const address = `/library/digital?lang=${lang==="fr"||lang==="ru"?lang:locale}`;
  return (
    <main className="jarvis-teaching-page space-y-4">
      <Link href="/account" className="font-semibold underline"><UiText value="Back to account"/></Link>
      <h1 className="text-3xl font-semibold"><UiText value="Course PDF library"/></h1>
      <aside className="rounded-xl border border-[#dbe6dc] jarvis-theme-surface p-4">
        <Link href={address} className="font-semibold underline">{library.title}</Link>
        <p className="mt-1 text-sm text-[var(--muted)]">{library.courseLibraryHelp}</p>
      </aside>
      <ResourceWorkspace />
    </main>
  );
}

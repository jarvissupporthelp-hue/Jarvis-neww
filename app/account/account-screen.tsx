
import { AccountForm, type AccountView } from "./account-form";
import type { AdminSection } from "./admin-workspace";
import type { Locale } from "@/lib/locales";
import { UiText } from "@/app/components/interface-language";

export function AccountScreen({ view = "dashboard", adminSection, locale = "en" }: {
  view?: AccountView;
  adminSection?: AdminSection;
  locale?: Locale;
}) {
  const name = adminSection ? "Administration" : view === "calendar" ? "Calendar" : view === "tasks" ? "My tasks" : "JARVIS account";
  const subtitle = adminSection
    ? "Manage academic records and user access in one place."
    : view === "calendar" ? "Your university schedule and personal events."
    : view === "tasks" ? "Stay organized and make progress one task at a time."
    : "Your academic tools, lessons and university information.";

  return <main className="w-full jarvis-account-page">
    <div className="jarvis-account-page-heading">
      <span className="jarvis-eyebrow">JARVIS. <UiText value="ACADEMIC WORKSPACE"/></span>
      <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl"><UiText value={name}/></h1>
      <p className="mt-2 text-sm" style={{color:"var(--muted)"}}><UiText value={subtitle}/></p>
    </div>
    <AccountForm view={view} adminSection={adminSection} locale={locale} />
  </main>;
}

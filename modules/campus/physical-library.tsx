"use client";

import { useCallback, useContext, useEffect, useState } from "react";
import { Heart } from "lucide-react";
import { useLibrary, LibraryLoadFeedback } from "./library-personal";
import Link from "next/link";
import { InterfaceLanguage, useInterfaceCopy } from "@/app/components/interface-language";
import { getClient } from "@/lib/browser-supabase";
import { digitalLibrary } from "@/lib/locales";
import { bookLanguages, libraryFaculties, type BookCategory, type BookLanguage, type LibraryFaculty } from "./books";

export type PhysicalBook = {
  id: string;
  title: string;
  author: string;
  category: BookCategory;
  language: BookLanguage;
  faculties: LibraryFaculty[];
  shelf: string;
  expected_return: string | null;
};

type WaitlistEntry = { id: string; book_id: string; notified_at: string | null; read_at: string | null };
const availabilityOptions = [["", "All availability"], ["available", "Available"], ["loaned", "On loan"]] as const;
const normalize = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function PhysicalLibrary({ initialBooks }: { initialBooks: PhysicalBook[] | null }) {
  const t = useInterfaceCopy();
  const [books, setBooks] = useState(initialBooks);
  const [waitlist, setWaitlist] = useState<WaitlistEntry[]>([]);
  const [role, setRole] = useState("");
  const [query, setQuery] = useState("");
  const [availability, setAvailability] = useState("");
  const [language, setLanguage] = useState("");
  const [faculty, setFaculty] = useState("");
  const [category, setCategory] = useState("");
  const [limit, setLimit] = useState(12);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const locale = useContext(InterfaceLanguage);
  const date = new Intl.DateTimeFormat(locale === "en" ? "en-GB" : locale, {
    dateStyle: "medium", timeZone: "UTC",
  });
  const today = new Intl.DateTimeFormat("sv-SE", { dateStyle: "short", timeZone: "Asia/Yerevan" }).format(new Date());
  const shelf = useLibrary(locale === "hy" || locale === "ru" || locale === "fr" ? locale : "en");
  const liked = new Set(shelf.entries.filter(entry => entry.liked).map(entry => entry.book_id));
  const waiting = new Set(waitlist.filter(entry => !entry.notified_at).map(entry => entry.book_id));
  const [view, setView] = useState("All books");
  const categories = [...new Set(books?.map(book => book.category))].sort();
  const search = normalize(query.trim());
  const matches = books?.filter(book => (view !== "My waitlist" || waiting.has(book.id))
    && (view !== "Liked books" || liked.has(book.id)) && normalize(`${book.title} ${book.author} ${book.shelf}`).includes(search)
    && (!language || book.language === language) && (!category || book.category === category)
    && (!faculty || book.faculties.some(value => value === faculty))
    && (!availability || (availability === "loaned") === Boolean(book.expected_return))) ?? [];
  const alerts = waitlist.filter(entry => entry.notified_at)
    .sort((first, second) => Number(Boolean(first.read_at)) - Number(Boolean(second.read_at)));
  const bookById = new Map(books?.map(book => [book.id, book]));

  const refresh = useCallback(async (signal?: AbortSignal) => {
    const db = getClient();
    const { data: { session } } = await db.auth.getSession();
    const [catalog, membership, entries] = await Promise.all([
      db.from("physical_library_books").select("id,title,author,category,language,faculties,shelf,expected_return")
        .order("title").returns<PhysicalBook[]>(),
      session ? db.from("memberships").select("role").eq("user_id", session.user.id).eq("status", "active").maybeSingle() : null,
      session ? db.from("physical_library_waitlist").select("id,book_id,notified_at,read_at")
        .eq("user_id", session.user.id).order("notified_at", { ascending: false, nullsFirst: true }).returns<WaitlistEntry[]>() : null,
    ]);
    if (signal?.aborted) return;
    if (!catalog.error) setBooks(catalog.data);
    setRole(membership?.data?.role ?? "");
    if (!entries?.error) setWaitlist(entries?.data ?? []);
    if (catalog.error || membership?.error || entries?.error) throw new Error("Could not refresh the library.");
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    function update() {
      if (document.visibilityState === "hidden") return;
      void refresh(controller.signal).catch(() => {
        if (!controller.signal.aborted) setMessage("Could not refresh the library.");
      });
    }
    update();
    const timer = window.setInterval(update, 30_000);
    window.addEventListener("focus", update);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus", update);
    };
  }, [refresh]);

  async function act(action: () => PromiseLike<{ error: unknown; data?: unknown }>, notice: string) {
    if (pending) return;
    setPending(true);
    setMessage("");
    try {
      const { error, data } = await action();
      if (error) throw error;
      await refresh();
      setMessage(data === false ? "This book is already available or was removed." : notice);
    } catch {
      setMessage("Could not update the library. Please try again.");
    } finally {
      setPending(false);
    }
  }

  function setReturnDate(id: string, expectedReturn: string | null) {
    return act(() => getClient().from("physical_library_books").update({ expected_return: expectedReturn })
      .eq("id", id).select("id").single(), "Book status updated.");
  }

  return <section className="space-y-5" aria-labelledby="physical-library-heading">
    <header className="jarvis-panel space-y-2">
      <h2 id="physical-library-heading" className="text-2xl font-semibold">{t("Physical Library")}</h2>
      <p className="text-sm text-[var(--muted)]">{t("Add a book to your waitlist to get an alert when it is returned.")}</p>
      <nav aria-label={t("Physical Library")} className="jarvis-section-nav flex-wrap">
        {["All books", "My waitlist", "Liked books"].map(label => <button key={label} type="button" aria-pressed={view === label}
          disabled={label === "Liked books" && (shelf.status === "loading" || shelf.status === "error")}
          onClick={() => { setView(label); setQuery(""); setLanguage(""); setCategory(""); setFaculty(""); setAvailability(""); setLimit(12); }}>
          {t(label)}{role && label !== "All books" && (label !== "Liked books" || shelf.status === "ready") ? ` (${label === "My waitlist" ? waiting.size : books?.filter(book => liked.has(book.id)).length ?? 0})` : ""}
        </button>)}
      </nav>
      <div className="jarvis-library-search pt-2">
        <label className="grid min-w-0 gap-1 text-sm">{t("Search")}
          <input className="w-full min-w-0 max-w-full" type="search" value={query} placeholder={t("Title, author, or shelf")} onChange={event => { setQuery(event.target.value); setLimit(12); }}/>
        </label>
        <label className="grid min-w-0 gap-1 text-sm">{t("Availability")}
          <select className="w-full min-w-0 max-w-full truncate" value={availability} onChange={event => { setAvailability(event.target.value); setLimit(12); }}>
            {availabilityOptions.map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
          </select>
        </label>
        <label className="grid min-w-0 gap-1 text-sm">{t("Category")}
          <select className="w-full min-w-0 max-w-full truncate" value={category} onChange={event => { setCategory(event.target.value); setLimit(12); }}>
            <option value="">{t("All categories")}</option>
            {categories.map(value => <option key={value} value={value}>{t(digitalLibrary.en.categories[value])}</option>)}
          </select>
        </label>
        <label className="grid min-w-0 gap-1 text-sm">{t("Language")}
          <select className="w-full min-w-0 max-w-full truncate" value={language} onChange={event => { setLanguage(event.target.value); setLimit(12); }}>
            <option value="">{t("All languages")}</option>
            {bookLanguages.map(value => <option key={value} value={value}>{t(digitalLibrary.en.languages[value])}</option>)}
          </select>
        </label>
        <label className="grid min-w-0 gap-1 text-sm">{t("Faculty")}
          <select className="w-full min-w-0 max-w-full truncate" value={faculty} onChange={event => { setFaculty(event.target.value); setLimit(12); }}>
            <option value="">{t("All faculties")}</option>
            {libraryFaculties.map(value => <option key={value} value={value}>{value === "informatics" ? "IMA" : t(digitalLibrary.en.faculties[value])}</option>)}
          </select>
        </label>
      </div>
      {(query||language||category||faculty||availability)&&<button type="button" className="ui-action-secondary" onClick={()=>{setQuery("");setLanguage("");setCategory("");setFaculty("");setAvailability("");setLimit(12)}}>{t("Clear filters")}</button>}
    </header>
    <LibraryLoadFeedback status={shelf.status} retry={shelf.retry}/>
    {shelf.notice && <p role="status">{t(shelf.notice)}</p>}
    {message && <p role="status" className="jarvis-panel text-sm">{t(message)}</p>}
    {role && alerts.length > 0 && <section id="availability-alerts" className="jarvis-panel scroll-mt-20 space-y-3">
      <h3 className="font-semibold">{t("Library alerts")}</h3>
      <ul className="divide-y divide-[var(--stroke)]">
        {alerts.slice(0, 10).map(entry => <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
          <p><strong>{bookById.get(entry.book_id)?.title}</strong> - {t("Returned to the library")}</p>
          {entry.read_at ? <span className="text-sm text-[var(--muted)]">{t("Read")}</span>
            : <button type="button" className="ui-action-secondary" disabled={pending} onClick={() => void act(() =>
              getClient().from("physical_library_waitlist").update({ read_at: new Date().toISOString() }).eq("id", entry.id),
              "Alert marked as read.")}>{t("Mark as read")}</button>}
        </li>)}
      </ul>
    </section>}
    {books ? <p role="status" className="text-sm text-[var(--muted)]">{matches.length} / {books.length} {t("books")}</p>
      : <p role="status">{t("Loading the catalog…")}</p>}
    {books && !matches.length && !(view === "Liked books" && (shelf.status === "loading" || shelf.status === "error")) && <p className="jarvis-panel">{view !== "All books" && !role ? <Link href="/account" className="underline">{t("Sign in")}</Link> : view === "My waitlist" && !waiting.size ? t("Your waitlist is empty.") : view === "Liked books" && !books.some(book => liked.has(book.id)) ? t("Like a book to save it here.") : t("No books match these filters.")}</p>}
    <ul className="jarvis-library-book-grid">
      {matches.slice(0, limit).map(book => {
        const due = book.expected_return;
        return <li key={book.id} className="jarvis-library-book-card">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[var(--muted)]">{t(digitalLibrary.en.categories[book.category])} - {t(digitalLibrary.en.languages[book.language])}</span>
            <span className={due ? "rounded-full border border-[var(--stroke)] bg-[var(--panel-raised)] px-2 py-1 font-semibold" : "rounded-full bg-[var(--success-surface)] text-[var(--success-text)] px-2 py-1 font-semibold"}>{t(due ? "On loan" : "Available")}</span>
          </div>
          <div>
            <h3 className="break-words text-lg font-semibold" lang={book.language}>{book.title}</h3>
            <p className="text-sm text-[var(--muted)]" lang={book.language}>{book.author}</p>
          </div>
          <div className="text-sm">{due
            ? <>{t(due < today ? "Return overdue" : "Expected return")} - <time dateTime={due}>{date.format(new Date(due + "T00:00:00Z"))}</time></>
            : <>{t("Shelf")} - {book.shelf}</>}</div>
          {shelf.user && <button type="button" className="ui-action-secondary inline-flex items-center gap-2 self-start" aria-pressed={liked.has(book.id)}
            disabled={shelf.busy} onClick={() => void shelf.saveBook(book.id, { liked: !liked.has(book.id) })}>
            <Heart size={16} fill={liked.has(book.id) ? "currentColor" : "none"}/>{t(liked.has(book.id) ? "Liked" : "Like")}
          </button>}
          {due && (role
            ? <button type="button" className="ui-action-secondary mt-auto self-start" disabled={pending}
              aria-pressed={waiting.has(book.id)} onClick={() => void act(() => getClient().rpc("change_physical_library_waitlist", {
                p_book: book.id, p_join: !waiting.has(book.id),
              }), waiting.has(book.id) ? "Removed from your waitlist." : "Added to your waitlist.")}>
              {t(waiting.has(book.id) ? "Remove from waitlist" : "Add to waitlist")}
            </button>
            : <Link className="ui-action-secondary mt-auto self-start" href="/account">{t("Sign in to add to waitlist")}</Link>)}
          {role === "admin" && <details className="border-t border-[var(--stroke)] pt-2 text-sm">
            <summary className="cursor-pointer font-medium">{t("Manage availability")}</summary>
            <form className="mt-2 grid gap-2" onSubmit={event => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              const value = form.get("returnDate");
              if (!due) {
                void act(() => getClient().rpc("checkout_library_book", {book: book.id, reader: form.get("reader"), due_date: value}), "Book status updated.");
                return;
              }
              if (typeof value === "string" && value) void setReturnDate(book.id, value);
            }}>
              {!due && <label className="grid gap-1">{t("Borrower account ID")}<input name="reader" required /></label>}
              <label className="grid gap-1">{t("Expected return")}
                <input type="date" name="returnDate" min={today} defaultValue={due && due >= today ? due : ""} required/>
              </label>
              <div className="flex flex-wrap gap-2">
                <button className="ui-action-secondary" disabled={pending}>{t(due ? "Save loan date" : "Record checkout")}</button>
                {due && <button type="button" className="ui-action-secondary" disabled={pending} onClick={() => void setReturnDate(book.id, null)}>{t("Mark returned")}</button>}
              </div>
            </form>
          </details>}
        </li>;
      })}
    </ul>
    {matches.length > limit && <button type="button" className="ui-action-secondary" onClick={() => setLimit(value => value + 12)}>{t("Show more books")}</button>}
  </section>;
}

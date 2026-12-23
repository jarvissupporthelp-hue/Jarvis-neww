"use client";

import { useEffect, useState, type FormEvent } from "react";
import { getClient } from "@/lib/browser-supabase";
import { digitalLibrary, type Locale } from "@/lib/locales";
import { books, bookLanguages, bookCategories, libraryFaculties } from "./books";

type Catalog = {
  books: typeof books;
  hidden: string[];
  state?: "none" | "approved" | "pending" | "denied" | "revoked";
  manager?: boolean;
  archive?: {id:string; title:string}[];
  requests?: {id:string; name:string; email:string; state:string; reason:string}[];
};
const field = "block w-full rounded-lg border border-[var(--stroke)] bg-[var(--input)] p-2 text-[var(--text)]";
const button = "jarvis-secondary-button text-sm";
const card = "space-y-3 rounded-xl border border-[var(--stroke)] bg-[var(--panel)] p-4 text-[var(--text)]";

export function useCatalog(locale: Locale) {
  const [data, setData] = useState<Catalog>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, refresh] = useState(0);
  const hy = locale === "hy";
  useEffect(() => {
    let live = true;
    async function load() {
      const db = getClient();
      const {data: auth} = await db.auth.getSession();
      const result = auth.session ? await db.rpc("digital_library", {op:"list",payload:{}}) : await db.rpc("digital_catalog_read");
      if (result.error) throw result.error;
      if (live) setData(result.data);
    }
    load().catch(() => {
      if (live) {
        setData(undefined);
        setMessage(hy ? "Չհաջողվեց թարմացնել ցանկը։" : "Could not refresh the catalog.");
      }
    });
    return () => { live = false; };
  }, [revision, hy]);

  async function act(op: string, payload: Record<string,string>) {
    if (busy) return false;
    setBusy(true);
    setMessage("");
    try {
      const {error} = await getClient().rpc("digital_library", {op,payload});
      if (error) {
        setMessage(error.code === "23505" ? (hy ? "Հղումն արդեն կա։" : "That link is already listed.")
          : error.code === "22023" ? (hy ? "Ստուգեք դաշտերն ու հղումը։" : "Check the details and HTTPS link.")
          : (hy ? "Փոփոխությունը չի կատարվել։ Ստուգեք հասանելիությունը։" : "Change refused. Check your access and the latest status."));
        return false;
      }
      setMessage(hy ? "Պահպանված է։" : "Saved.");
      return true;
    } catch {
      setMessage(hy ? "Ստուգեք կապը։" : "Check your connection.");
      return false;
    } finally {
      refresh(n => n + 1);
      setBusy(false);
    }
  }
  const hidden = new Set(data?.hidden);
  const catalog = data ? [...data.books, ...books.filter(book => !hidden.has(book.id))] : [];
  return {data, catalog, busy, message, act, hy, locale, retry: () => refresh(n => n+1)};
}

type Controls = ReturnType<typeof useCatalog>;

export function StudentEditorAccess({id,locale}: {id:string; locale:Locale}) {
  const {data,hy,busy,message,act} = useCatalog(locale);
  const approved = data?.requests?.some(r => r.id === id && r.state === "approved");
  const action = approved ? (hy ? "Հեռացնել խմբագրի իրավունքը" : "Revoke library editing")
    : (hy ? "Տալ խմբագրի իրավունք" : "Grant library editing");
  return <div className={card}>
    <strong>{hy ? "Թվային գրադարան" : "Digital library"}</strong>
    <p>{hy ? "Խմբագիրը կարող է գրքեր ավելացնել և հեռացնել։" : "Editors can add and remove books across the catalog."}</p>
    {data?.manager && <button type="button" disabled={busy} className={button}
      onClick={() => { if (window.confirm(action + "?")) void act(approved ? "revoke" : "grant",{id}); }}>{action}</button>}
    {message && <p role="status">{message}</p>}
  </div>;
}

export function CatalogTools({controls:c}: {controls:Controls}) {
  const {data,hy,locale,act} = c;
  const copy = digitalLibrary[locale];
  const pending = data?.requests?.filter(r=>r.state==="pending") ?? [];
  const editors = data?.requests?.filter(r=>r.state==="approved") ?? [];
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const payload = Object.fromEntries(new FormData(form)) as Record<string,string>;
    if (await act(form.name, payload)) form.reset();
  }
  return <>
    {c.message && <div role="status">{c.message} {!data && <button className={button} onClick={c.retry}>{hy?"Կրկնել":"Retry"}</button>}</div>}
    {!data && !c.message && <p role="status">{hy?"Բեռնվում է…":"Loading catalog…"}</p>}
    {data && <fieldset disabled={c.busy} className="min-w-0 space-y-3">
      {data.state === "pending" && <p role="status">{hy?"Ձեր հայտը սպասում է հաստատման։":"Your editor request is pending review."}</p>}
      {data.state && !["pending","approved"].includes(data.state) && <details className={card}>
        <summary className="cursor-pointer font-semibold">{hy?"Դիմել գրադարանի խմբագիր դառնալու համար":"Request library editor access"}</summary>
        {data.state==="denied" && <p>{hy?"Նախորդ հայտը մերժվել է։":"Your last request was declined."}</p>}
        {data.state==="revoked" && <p>{hy?"Խմբագրման իրավունքը դադարեցվել է։":"Your editor access was revoked."}</p>}
        <form name="request" onSubmit={submit} className="space-y-3">
          <label>{hy?"Ինչո՞ւ եք ցանկանում ավելացնել և հեռացնել գրքեր։":"Why do you need to add and remove books?"}
            <textarea className={field} name="reason" required minLength={3} maxLength={300}/></label>
          <button className={button}>{hy?"Ուղարկել հայտը":"Send request"}</button>
        </form>
      </details>}
      {data.manager && <details className={card} id="library-access" open={pending.length>0 || (typeof window !== "undefined" && window.location.hash === "#library-access")}>
        <summary className="cursor-pointer font-semibold">{hy?"Հայտեր":"Requests"} ({pending.length}) · {hy?"Խմբագիրներ":"Editors"} ({editors.length}) · {hy?"Հեռացված գրքեր":"Removed books"} ({data.archive?.length})</summary>
        {[...pending,...editors].map(r=><div className="space-y-2 break-words border-t border-[var(--stroke)] py-3" key={r.id}>
          <strong>{r.name}</strong> · {r.email}
          {r.state==="pending" ? <><p>{r.reason}</p>
            <button className={button} onClick={()=>void act("approve",{id:r.id})}>{hy?"Հաստատել":"Approve"}</button>{" "}
            <button className={button} onClick={()=>void act("deny",{id:r.id})}>{hy?"Մերժել":"Decline"}</button></>
            : <button className={button} onClick={()=>{if(window.confirm(r.email+" · "+(hy?"Դադարեցնե՞լ իրավունքը։":"Revoke editor access?"))) void act("revoke",{id:r.id});}}>{hy?"Դադարեցնել իրավունքը":"Revoke access"}</button>}
        </div>)}
        {data.archive?.map(b=><div className="flex items-center justify-between gap-2" key={b.id}><span>{b.title}</span>
          <button className={button} onClick={()=>void act("restore",{id:b.id})}>{hy?"Վերականգնել":"Restore"}</button></div>)}
      </details>}
      {(data.manager || data.state==="approved") && <details className={card}>
        <summary className="cursor-pointer font-semibold">+ {hy?"Ավելացնել գիրք":"Add a book"}</summary>
        <form name="add" onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
          <label>{hy?"Վերնագիր":"Title"}<input className={field} required name="title" maxLength={180}/></label>
          <label>{hy?"Հեղինակ":"Author"}<input className={field} required name="author" maxLength={120}/></label>
          <label className="sm:col-span-2">{hy?"Գրքի օրինական աղբյուրի հղում":"Authorized online edition"}<input className={field} required type="url" name="source" pattern="https://.+" maxLength={1500} placeholder="https://…"/></label>
          <label>{copy.language}<select name="language" className={field} defaultValue={locale}>{bookLanguages.map(k=><option key={k} value={k}>{copy.languages[k]}</option>)}</select></label>
          <label>{copy.category}<select name="category" className={field}>{bookCategories.map(k=><option key={k} value={k}>{copy.categories[k]}</option>)}</select></label>
          <label>{copy.faculty}<select name="faculty" className={field}><option value="">{copy.allFaculties}</option>{libraryFaculties.map(k=><option key={k} value={k}>{copy.faculties[k]}</option>)}</select></label>
          <button className={button}>{hy?"Հրապարակել":"Publish book"}</button>
        </form>
      </details>}
    </fieldset>}
  </>;
}

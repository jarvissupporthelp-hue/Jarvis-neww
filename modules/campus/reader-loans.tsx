"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useInterfaceCopy } from "@/app/components/interface-language";
import { getClient } from "@/lib/browser-supabase";
import { confirmsRefreshedLoan, confirmsRenewalAck, isReaderLoanList, type ReaderLoan } from "@/lib/reader-loan-payloads";

async function loadLoans(): Promise<ReaderLoan[] | null> {
  const db = getClient();
  const { data: { session }, error: authError } = await db.auth.getSession();
  if (authError) throw authError;
  if (!session) return null;
  const { data, error } = await db.rpc("reader_loan_history").abortSignal(AbortSignal.timeout(10_000));
  if (error || !isReaderLoanList(data)) throw new Error("Loan history unavailable.");
  return data;
}

export function ReaderLoans({ locale }: { locale: string }) {
  const t = useInterfaceCopy();
  const [rows, setRows] = useState<ReaderLoan[] | null>(null);
  const [state, setState] = useState<"loading" | "guest" | "ready" | "error">("loading");
  const [revision, refresh] = useState(0);
  const [pending, setPending] = useState("");
  const [renewError, setRenewError] = useState("");
  useEffect(() => {
    let active = true;
    async function load() {
      const updated = await loadLoans();
      if (!active) return;
      setRows(updated);
      setState(updated === null ? "guest" : "ready");
    }
    void load().catch(() => { if (active) setState("error"); });
    return () => { active = false; };
  }, [revision]);
  const formatter = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "Asia/Yerevan" });
  const today = new Intl.DateTimeFormat("sv-SE", {timeZone:"Asia/Yerevan"}).format(new Date());
  function retry() {
    setRenewError("");
    setState("loading");
    refresh(value => value + 1);
  }
  async function renew(loan: ReaderLoan) {
    if (state !== "ready" || pending || !loan.renewable) return;
    setPending(loan.id);
    setRenewError("");
    try {
      const {data:{session},error:authError} = await getClient().auth.getSession();
      if (authError) throw authError;
      if (!session) { setRows(null); setState("guest"); return; }
      const response = await fetch("/api/campus", {method:"POST", headers:{Authorization:`Bearer ${session.access_token}`,"Content-Type":"application/json"},
        body:JSON.stringify({action:"renew",id:loan.id}), signal:AbortSignal.timeout(15_000)});
      if (!response.ok || !confirmsRenewalAck(await response.json())) throw new Error();
      // Keep every renewal button disabled until the updated loan is actually visible.
      const updated = await loadLoans();
      if (updated === null) { setRows(null); setState("guest"); return; }
      if (!confirmsRefreshedLoan(loan, updated)) throw new Error();
      setRows(updated);
    } catch {
      setRenewError("Renewal could not be confirmed. Refresh your loans before trying again.");
      setState("error");
    } finally { setPending(""); }
  }
  if (state === "guest") return <Link href="/account" className="ui-action-secondary">{t("Sign in")}</Link>;
  const feedback = state === "error" ? <div className="jarvis-panel space-y-2">
    <p role="alert">{t(renewError || (rows ? "Could not refresh your loans. The displayed dates may be outdated." : "Could not load your loans."))}</p>
    <button type="button" className="ui-action-secondary min-h-11" disabled={Boolean(pending)} onClick={retry}>{t("Retry")}</button>
  </div> : state === "loading" ? <p role="status">{t(rows ? "Refreshing your loans…" : "Loading…")}</p> : null;
  if (!rows) return feedback;
  return <div className="space-y-6">{feedback}{pending && <p role="status">{t("Renewing your loan…")}</p>}{[false,true].map(history => {
    const items = rows.filter(row => Boolean(row.returned_at) === history).sort((a,b) => history
      ? Date.parse(b.returned_at!) - Date.parse(a.returned_at!) : a.due_on.localeCompare(b.due_on));
    return <section key={String(history)} className="jarvis-panel space-y-3">
      <h2 className="text-xl font-semibold">{t(history ? "Borrowing history" : "Current loans")} ({items.length})</h2>
      {!items.length && <p>{t(history ? "No returned books yet." : "No books on loan.")}</p>}
      {items.map(row => <article key={row.id} className="space-y-3 border-t py-4">
        <h3 className="font-semibold">{row.title}</h3>
        {!history && row.due_on < today && <strong>{t("Overdue")}</strong>}
        <dl className="grid gap-3 sm:grid-cols-3">
          {([["Borrowed on",row.borrowed_at],["Due date",row.due_on],...(history ? [["Returned on",row.returned_at]] : [])]).map(([label,value]) =>
            <div key={label}><dt className="text-sm text-[var(--muted)]">{t(label!)}</dt><dd>{value ? formatter.format(new Date(value)) : t("Not recorded")}</dd></div>)}
        </dl>
        {row.renewable && <button className="ui-action-secondary" disabled={state !== "ready" || Boolean(pending)} onClick={() => void renew(row)}>{t("Renew")}</button>}
      </article>)}
    </section>;
  })}</div>;
}

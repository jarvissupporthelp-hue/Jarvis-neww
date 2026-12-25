"use client";
import {UiText,useInterfaceCopy} from "@/app/components/interface-language";
import {LockKeyhole, FileText, NotebookPen, Sparkles} from "lucide-react";


import { ChatAnswer } from "../account/chat-answer";
import { useEffect, useState, type FormEvent } from "react";
import { getAccessToken } from "@/lib/browser-supabase";
import {isPrivateNote,isPrivateFile,validRows,sameId} from "@/lib/lecturer-payloads";

type Note = { id: string; title: string; content: string };
type Pdf = { id: string; title: string; filename: string };

export function LecturerPrivateVault({ offeringId }: { offeringId: string }) {
  const t=useInterfaceCopy();
  const [notes, setNotes] = useState<Note[]>([]);
  const [files, setFiles] = useState<Pdf[]>([]);
  const [message, setMessage] = useState("");
  const [loadState,setLoadState]=useState<"loading"|"ready"|"error">("loading");
  const [loadAttempt,setLoadAttempt]=useState(0);
  const [busy, setBusy] = useState(false);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [includeNotes, setIncludeNotes] = useState(false);
  const [fileId, setFileId] = useState("");
  const [aiConsent, setAiConsent] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const token = await getAccessToken();
        const response = await fetch(`/api/lecturer/private?course=${encodeURIComponent(offeringId)}`, {
          headers: { Authorization: `Bearer ${token ?? ""}` },signal:AbortSignal.timeout(15000),
        });
        const result = await response.json();
        if (!active) return;
        if (response.ok&&validRows(result?.notes,isPrivateNote)&&validRows(result?.files,isPrivateFile)) { setNotes(result.notes); setFiles(result.files);setLoadState("ready"); }
        else {setLoadState("error");setMessage(result?.error ?? "Could not load private materials.");}
      } catch { if (active) {setLoadState("error");setMessage("Could not load private materials.");} }
    })();
    return () => { active = false; };
  }, [offeringId,loadAttempt]);

  async function save(event: FormEvent<HTMLFormElement>, kind: "note" | "file") {
    event.preventDefault();
    if (busy||loadState!=="ready") return;
    const form = event.currentTarget;
    setBusy(true); setMessage("");
    try {
      const token = await getAccessToken();
      const fields = new FormData(form);
      const response = await fetch("/api/lecturer/private", {
        method: "POST", headers: kind === "note"
          ? { Authorization: `Bearer ${token ?? ""}`, "Content-Type": "application/json" }
          : { Authorization: `Bearer ${token ?? ""}` },
        body: kind === "note"
          ? JSON.stringify({ offeringId, title: fields.get("title"), content: fields.get("content") })
          : (() => { fields.set("offeringId", offeringId); return fields; })(),
      });
      const result = await response.json();
      if (!response.ok) { setMessage(result.error ?? "Could not save private material."); return; }
      if (kind === "note") setNotes((items) => [result.note, ...items]);
      else setFiles((items) => [result.file, ...items]);
      form.reset(); setMessage(kind === "note" ? "Private note saved." : "Private PDF saved.");
    } catch { setMessage("Could not save private material. Try again."); }
    finally { setBusy(false); }
  }

  async function remove(id: string, kind: "note" | "file") {
    if(busy||loadState!=="ready")return;
    setMessage("");setBusy(true);
    try{
      const token=await getAccessToken();
      const response=await fetch("/api/lecturer/private",{method:"DELETE",headers:{Authorization:`Bearer ${token??""}`,"Content-Type":"application/json"},body:JSON.stringify({id,kind}),signal:AbortSignal.timeout(15000)});
      const result=await response.json();
      if(!response.ok||!sameId(result?.removed,id)){setMessage("Could not confirm removal. Reload before retrying.");return;}
      if(kind==="note")setNotes(items=>items.filter(item=>item.id!==id));
      else setFiles(items=>items.filter(item=>item.id!==id));
    }catch{setMessage("Could not confirm removal. Reload before retrying.");}
    finally{setBusy(false)}
  }

  async function download(id: string) {
    const token = await getAccessToken();
    const response = await fetch(`/api/lecturer/private?file=${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${token ?? ""}` },
    });
    if (!response.ok) { setMessage("Could not open private PDF."); return; }
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement("a"); link.href = url; link.download = "private-lecturer.pdf"; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  async function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || loadState!=="ready" || !aiConsent || !question.trim()) return;
    setBusy(true); setMessage(""); setAnswer("");
    try {
      const token = await getAccessToken();
      const response = await fetch("/api/lecturer/assistant", {
        method: "POST", headers: { Authorization: `Bearer ${token ?? ""}`, "Content-Type": "application/json" },
        body: JSON.stringify({ offeringId, prompt: question.trim(), includeNotes, fileId: fileId || null, consent: aiConsent }),
      });
      const result = await response.json();
      if (response.ok) setAnswer(result.answer);
      else setMessage(result.error ?? "Could not get a reply.");
    } catch { setMessage("Could not get a reply. Try again."); }
    finally { setBusy(false); }
  }

  return <section className="jarvis-panel jarvis-private-vault">
    <div className="jarvis-console-section-heading"><div><h2 className="text-xl font-semibold"><UiText value="Private lecturer materials"/></h2><p><UiText value="Your confidential teaching workspace."/></p></div><span className="jarvis-role-chip"><LockKeyhole size={15}/><UiText value="Private"/></span></div>
    <div className="jarvis-teaching-visibility is-private"><LockKeyhole size={18}/><p><UiText value="Only you can open these notes and PDFs. They are never included in student chat or student course resources."/></p></div>
    {loadState==="loading"&&<p role="status"><UiText value="Loading private materials…"/></p>}
    {loadState==="error"&&<button type="button" className="jarvis-secondary-button" onClick={()=>{setLoadState("loading");setMessage("");setLoadAttempt(n=>n+1)}}><UiText value="Retry loading private materials"/></button>}
    <div className="jarvis-private-material-grid">
    <div className="jarvis-private-card">
    <form className="space-y-2" onSubmit={(event) => save(event, "note")}>
      <h3 className="font-semibold"><NotebookPen size={18}/><UiText value="Private exam note"/></h3>
      <label className="block"><UiText value="Title"/><input className="block w-full rounded border p-2" name="title" maxLength={120} required /></label>
      <label className="block"><UiText value="Notes"/><textarea className="block w-full rounded border p-2" name="content" rows={5} maxLength={12000} required placeholder="Draft exam guidance, marking considerations, or teaching preparation. This stays private to your account." /></label>
      <button className="jarvis-primary-button disabled:opacity-50" disabled={busy||loadState!=="ready"}><UiText value="Save private note"/></button>
    </form>
    <div className="jarvis-console-caption">{loadState==="ready"?notes.length:"—"} <UiText value="Private notes"/></div>
    <div className="jarvis-private-list">{notes.map(item=><details key={item.id}><summary>{item.title}</summary><p className="whitespace-pre-wrap break-words">{item.content}</p>
      <button type="button" className="jarvis-console-danger-button" disabled={busy} onClick={()=>{if(window.confirm(t("Delete this private note?")))void remove(item.id,"note")}}><UiText value="Delete note"/></button>
    </details>)}</div>
    </div>
    <div className="jarvis-private-card">
    <form className="space-y-2" onSubmit={(event) => save(event, "file")}>
      <h3 className="font-semibold"><FileText size={18}/><UiText value="Private PDF"/></h3>
      <label className="block"><UiText value="Title"/><input className="block w-full rounded border p-2" name="title" maxLength={120} required /></label>
      <label className="block">PDF<input className="block w-full rounded border p-2" name="pdf" type="file" accept="application/pdf,.pdf" required /></label>
      <button className="jarvis-primary-button disabled:opacity-50" disabled={busy||loadState!=="ready"}><UiText value="Upload private PDF"/></button>
    </form>
    <div className="jarvis-console-caption">{loadState==="ready"?files.length:"—"} <UiText value="Private PDFs"/></div>
    <ul className="jarvis-private-list">{files.map(item=><li key={item.id}><strong>{item.title}</strong><small>{item.filename}</small>
      <div className="flex flex-wrap gap-2"><button type="button" className="jarvis-secondary-button" onClick={()=>void download(item.id)}><UiText value="Download"/></button>
      <button type="button" className="jarvis-console-danger-button" disabled={busy} onClick={()=>{if(window.confirm(t("Delete this private PDF?")))void remove(item.id,"file")}}><UiText value="Delete"/></button></div>
    </li>)}</ul>
    </div>
    </div>
    <form className="jarvis-private-assistant space-y-3" onSubmit={ask}>
      <h3 className="font-semibold"><Sparkles size={18}/><UiText value="Ask lecturer JARVIS"/></h3>
      <p className="text-sm"><UiText value="Select exactly which private material to use for this question. JARVIS does not publish it to students."/></p>
      <label className="flex gap-2 text-sm"><input type="checkbox" checked={includeNotes} onChange={(event) => setIncludeNotes(event.target.checked)} /><UiText value="Include my private notes for this course"/></label>
      <label className="block text-sm"><UiText value="Private PDF to consult"/>
        <select className="block w-full rounded border p-2" value={fileId} onChange={(event) => setFileId(event.target.value)}>
          <option value="">{t("No PDF")}</option>{files.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
        </select>
      </label>
      <label className="block"><UiText value="Question"/><textarea className="block w-full rounded border p-2" rows={3} maxLength={2000} required value={question} onChange={(event) => setQuestion(event.target.value)} /></label>
      <label className="flex gap-2 text-sm"><input type="checkbox" checked={aiConsent} onChange={(event) => setAiConsent(event.target.checked)} /><UiText value="I agree to send my question and selected private excerpts to the external AI provider. The free preview provider may retain or use them for model improvement."/></label>
      <button className="jarvis-primary-button disabled:opacity-50" disabled={busy || loadState!=="ready" || !aiConsent || !question.trim()}><UiText value={busy ? "Thinking…" : "Ask JARVIS"}/></button>
      {answer && <div className="whitespace-pre-wrap rounded jarvis-theme-surface p-3" role="status"><ChatAnswer text={answer} /></div>}
    </form>
    {message && <p role="status" className="jarvis-feedback"><UiText value={message}/></p>}
  </section>;
}

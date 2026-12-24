"use client";
import {UiText} from "@/app/components/interface-language";


import type { SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useState, type FormEvent } from "react";

import { confirmsPlannerWrite, isTaskList, type PersonalTask as Task, type PersonalEvent } from "@/lib/personal-planner-payloads";
export type { PersonalEvent } from "@/lib/personal-planner-payloads";

const field = "w-full rounded border border-[#789181] bg-white p-2";
const button = "rounded jarvis-primary-button px-4 py-2 text-white disabled:opacity-50";

export function PersonalTasks({ client }: { client: SupabaseClient }) {
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [selected, setSelected] = useState<Task | null>(null);
  const [editing, setEditing] = useState(false);
  const [filter, setFilter] = useState<"open" | "all" | "done">("open");
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("");
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const result = await client.from("personal_tasks").select("id,title,due_on,completed")
          .order("completed").order("due_on", { nullsFirst: false }).order("created_at")
          .abortSignal(controller.signal);
        if (controller.signal.aborted) return;
        if (result.error || !isTaskList(result.data)) throw new Error("Invalid task list");
        setTasks(result.data);
        setLoadError("");
      } catch {
        if (!controller.signal.aborted) setLoadError("Could not load your tasks. Please try again.");
      }
    })();
    return () => controller.abort();
  }, [client, revision]);

  async function save(changes: Partial<Omit<Task, "id">>, id?: string, remove = false) {
    if (busy || (remove && !id)) return;
    setBusy(true);
    setMessage("");
    try {
      const table = client.from("personal_tasks");
      const mutation = id
        ? remove ? table.delete().eq("id", id) : table.update(changes).eq("id", id)
        : table.insert(changes);
      const { data, error } = await mutation.select("id").single();
      if (error || !confirmsPlannerWrite(data, id)) throw new Error("Task change not confirmed");
      setSelected(null);
      setEditing(false);
      setRevision((value) => value + 1);
      setMessage(remove ? "Task deleted." : "Task saved.");
    } catch {
      setMessage("Could not save your change. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const title = String(values.get("title") ?? "").trim();
    if (!title) { setMessage("Enter a task title."); return; }
    void save({ title, due_on: String(values.get("due") || "") || null }, selected?.id);
  }

  const allTasks = tasks ?? [];
  const open = allTasks.filter((task) => !task.completed).length;
  const completed = allTasks.length - open;
  const today = new Intl.DateTimeFormat("sv-SE", {timeZone: "Asia/Yerevan", year: "numeric", month: "2-digit", day: "2-digit"}).format(new Date());
  const visible = allTasks.filter((task) => (
    (filter === "all" || (filter === "open" ? !task.completed : task.completed))
    && task.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())
  ));
  const completePercent = allTasks.length ? Math.round(completed * 100 / allTasks.length) : 0;

  function beginEdit(task: Task) {
    setSelected(task);
    setEditing(true);
    setMessage("");
  }

  return (
    <section id="student-tasks" className="ui-task-workspace" aria-labelledby="ui-task-title">
      <div className="ui-task-heading">
        <div>
          <span className="ui-kicker">YOUR PRODUCTIVITY</span>
          <h2 id="ui-task-title"><UiText value="My tasks"/></h2>
          <p>Plan what matters, then check it off as you go.</p>
        </div>
        <button className="ui-action-primary" type="button" disabled={busy} onClick={() => { setSelected(null); setEditing(true); setMessage(""); }}>
          <span aria-hidden="true">＋</span> <UiText value={"New task"}/>
        </button>
      </div>

      {tasks && <div className="ui-task-summary" aria-label="Task progress">
        <div className="ui-task-summary-copy"><strong>{open}</strong><span>tasks remaining</span></div>
        <div className="ui-task-summary-progress">
          <div className="ui-task-summary-line"><span><UiText value="Completed"/></span><strong>{completePercent}%</strong></div>
          <div className="ui-progress-meter" role="progressbar" aria-label="Tasks completed" aria-valuenow={completePercent} aria-valuemin={0} aria-valuemax={100}>
            <span style={{width: completePercent + "%"}} />
          </div>
        </div>
        <div className="ui-task-summary-done"><strong>{completed}</strong><span>finished</span></div>
      </div>}

      <div className="ui-task-board">
        <div className="ui-task-toolbar">
          <div className="ui-segments" role="group" aria-label="Filter tasks by status">
            {([
              ["open", "To do", open],
              ["all", "All", allTasks.length],
              ["done", "Done", completed],
            ] as const).map(([key, label, count]) => (
              <button type="button" key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>
                {label} <span>{tasks ? count : "—"}</span>
              </button>
            ))}
          </div>
          <label className="ui-search">
            <span className="sr-only"><UiText value="Search your tasks"/></span>
            <span aria-hidden="true">⌕</span>
            <input type="search" placeholder="Search tasks" value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>
        </div>

        {loadError && <div className="ui-task-notice" role="alert"><UiText value={loadError}/>
          <button type="button" className="ui-text-action" onClick={() => { setLoadError(""); setRevision((value) => value + 1); }}><UiText value="Retry"/></button>
        </div>}
        {!tasks && !loadError && <div className="ui-task-loading" role="status"><UiText value={"Loading your tasks…"}/></div>}
        {tasks && visible.length === 0 && <div className="ui-task-empty">
          <span className="ui-empty-symbol" aria-hidden="true">✓</span>
          <strong>{query ? "No matching tasks" : filter === "done" ? "Nothing completed yet" : filter === "open" ? "You're all caught up" : "No tasks yet"}</strong>
          <p><UiText value={query ? "Try a different search." : "Add a task to get started or choose another filter."}/></p>
          {query && <button type="button" className="ui-text-action" onClick={() => setQuery("")}><UiText value="Clear search"/></button>}
        </div>}
        {tasks && visible.length > 0 && <ul className="ui-task-items">
          {visible.map((task) => {
            const overdue = !task.completed && !!task.due_on && task.due_on < today;
            return <li key={task.id} className={"ui-task-item" + (task.completed ? " is-complete" : "")}>
              <label className="ui-task-check">
                <input type="checkbox" checked={task.completed} disabled={busy} onChange={(event) => void save({ completed: event.target.checked }, task.id)} />
                <span className="sr-only"><UiText value={task.completed ? "Mark incomplete: " : "Mark complete: "}/>{task.title}</span>
              </label>
              <div className="ui-task-item-main">
                <strong>{task.title}</strong>
                <div className="ui-task-meta">
                  <span className={"ui-task-tag" + (overdue ? " is-overdue" : "")}>{task.completed ? "Completed" : overdue ? "Overdue" : "To do"}</span>
                  {task.due_on && <time dateTime={task.due_on}>{"Due"} {new Intl.DateTimeFormat("en-GB", {day: "numeric", month: "short", timeZone: "UTC"}).format(new Date(task.due_on + "T00:00:00Z"))}</time>}
                </div>
              </div>
              <div className="ui-task-item-actions">
                <button type="button" disabled={busy} onClick={() => beginEdit(task)}><UiText value="Edit"/></button>
                <button type="button" disabled={busy} onClick={() => { if (window.confirm("Delete this task?")) void save({}, task.id, true); }}><UiText value="Delete"/></button>
              </div>
            </li>;
          })}
        </ul>}
      </div>

      {editing && <form key={selected?.id ?? "new"} onSubmit={submit} className="ui-task-editor">
        <div className="ui-task-editor-head">
          <div><span className="ui-kicker">TASK DETAILS</span><h3><UiText value={selected ? "Edit task" : "Create task"}/></h3></div>
          <button type="button" className="ui-icon-close" aria-label="Close task editor" disabled={busy} onClick={() => {setEditing(false); setSelected(null);}}>×</button>
        </div>
        <fieldset disabled={busy} className="ui-task-fields">
          <label><UiText value="Title"/> <input className={field} name="title" defaultValue={selected?.title ?? ""} maxLength={120} placeholder="What needs to get done?" required /></label>
          <label><UiText value="Due date"/> <span className="ui-optional">(optional)</span><input className={field} name="due" type="date" defaultValue={selected?.due_on ?? ""} /></label>
          <div className="ui-task-editor-buttons">
            <button type="submit" className="ui-action-primary">{busy ? "Saving…" : selected ? "Save changes" : "Add task"}</button>
            <button type="button" className="ui-action-secondary" disabled={busy} onClick={() => {setEditing(false); setSelected(null);}}><UiText value="Cancel"/></button>
          </div>
        </fieldset>
      </form>}
      {message && <p role="status" className="ui-feedback" aria-live="polite"><UiText value={message}/></p>}
    </section>
  );
}

export function PersonalEventEditor({ client, event, from, to, initialDate, onSaved, onCancel }: {
  client: SupabaseClient; event?: PersonalEvent; from: string; to: string; initialDate?: string;
  onSaved: () => void; onCancel: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function change(values: Omit<PersonalEvent, "id"> | null) {
    if (busy || (!values && !event)) return;
    setBusy(true);
    setMessage("");
    try {
      const table = client.from("personal_events");
      const query = values
        ? event ? table.update(values).eq("id", event.id) : table.insert(values)
        : table.delete().eq("id", event?.id ?? "");
      const { data, error } = await query.select("id").single();
      if (error || !confirmsPlannerWrite(data, event?.id)) throw new Error("Event change not confirmed");
      onSaved();
    } catch {
      setMessage("Could not save the event. Check the title, date and time.");
    } finally {
      setBusy(false);
    }
  }

  function submit(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    const values = new FormData(formEvent.currentTarget);
    const title = String(values.get("title") ?? "").trim();
    if (!title) { setMessage("Enter an event title."); return; }
    const starts_at = String(values.get("start"));
    const ends_at = String(values.get("end"));
    if (starts_at >= ends_at) {
      setMessage("End time must be after start time.");
      return;
    }
    void change({ title, event_date: String(values.get("date")), starts_at, ends_at });
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <fieldset disabled={busy} className="space-y-2">
        <h3 className="font-semibold"><UiText value={event ? "Edit personal event" : "Add personal event"}/></h3>
        <label className="block"><UiText value={"Event title"}/><input className={field} name="title" maxLength={120} defaultValue={event?.title} required /></label>
        <label className="block"><UiText value="Date"/><input className={field} name="date" type="date" min={from} max={to} defaultValue={event?.event_date ?? initialDate ?? from} required /></label>
        <label className="block"><UiText value="Starts"/><input className={field} name="start" type="time" defaultValue={event?.starts_at.slice(0, 5)} required /></label>
        <label className="block"><UiText value="Ends"/><input className={field} name="end" type="time" defaultValue={event?.ends_at.slice(0, 5)} required /></label>
        <div className="flex flex-wrap gap-3">
          <button className={button}><UiText value={"Save event"}/></button>
          {event && <>
            <button type="button" className="underline" onClick={onCancel}><UiText value="Cancel edit"/></button>
            <button type="button" className="underline" onClick={() => {
              if (window.confirm("Delete this personal event?")) void change(null);
            }}><UiText value={"Delete event"}/></button>
          </>}
        </div>
      </fieldset>
      {message && <p role="status"><UiText value={message}/></p>}
    </form>
  );
}

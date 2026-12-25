"use client";
import { displayLabel } from "@/lib/display-label";
import {UiText, useInterfaceCopy, InterfaceLanguage} from "@/app/components/interface-language";


import { StudentEditorAccess } from "@/modules/campus/catalog-tools";
import Link from "next/link";
import type { Locale } from "@/lib/locales";
import { filterAdminUsers } from "@/lib/admin-user-filter";
import { Timetable } from "./timetable";
import { useContext, useEffect, useRef, useState, type FormEvent } from "react";
import { adminChangeId, adminChangeVisible, readAdminWorkspace, type AdminOption as Option, type AdminUser as User, type AdminWorkspacePayload as Workspace } from "@/lib/workspace-payloads";

type PendingChange = { action: string; values: Record<string, unknown>; id: string };
class AccessLost extends Error {}

async function loadWorkspace(token: string, expectedActor?: string, signal?: AbortSignal) {
  const requestSignal = signal ? AbortSignal.any([signal, AbortSignal.timeout(12000)]) : AbortSignal.timeout(12000);
  const response = await fetch("/api/admin", { headers: { Authorization: `Bearer ${token}` }, signal: requestSignal });
  if (response.status === 401 || response.status === 403) throw new AccessLost();
  if (!response.ok) throw new Error();
  const body = await response.json();
  const next = readAdminWorkspace(body);
  if (!next) throw new Error();
  if (expectedActor && next.actor.toLowerCase() !== expectedActor.toLowerCase()) throw new AccessLost();
  return next;
}

export type AdminSection = "users" | "group" | "course" | "offering" | "timetable" | "audit";
type Section = AdminSection;

const adminSections: { id: Section; title: string }[] = [
  { id: "users", title: "People & access" },
  { id: "group", title: "Groups" },
  { id: "course", title: "Courses" },
  { id: "offering", title: "Offerings" },
  { id: "timetable", title: "Timetable" },
  { id: "audit", title: "Audit history" },
];

const field = "w-full rounded border border-[#789181] bg-white p-2";
const button = "rounded jarvis-primary-button px-4 py-2 text-white disabled:opacity-50";

function Select({ name, label, options, value = "" }: {
  name: string; label: string; options: Option[]; value?: string;
}) {
  return (
    <label className="block">{label}
      <select name={name} defaultValue={value} required className={field}>
        <option value="" disabled>{"Choose"} {label.toLowerCase()}</option>
        {options.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
      </select>
    </label>
  );
}

function RoleEditor({ user, groups, save, hy }: {
  user: User; groups: Option[]; save: (e: FormEvent<HTMLFormElement>) => Promise<void>; hy: boolean;
}) {
  const [role, setRole] = useState("");
  const labels: Record<string, string> = hy
    ? { student: "Ուսանող", lecturer: "Դասախոս", admin: "Ադմինիստրատոր" }
    : { student: "Student", lecturer: "Lecturer", admin: "Administrator" };
  return <form className="space-y-3 rounded-xl border border-[var(--stroke)] p-3" onSubmit={event => {
    event.preventDefault();
    const summary = user.email + " - " + labels[user.role] + " → " + labels[role];
    if (role && window.confirm(summary + "\n" + (hy ? "Հաստատե՞լ փոփոխությունը։" : "Confirm role change?"))) void save(event);
  }}>
    <input type="hidden" name="action" value="user_role"/>
    <input type="hidden" name="id" value={user.id}/>
    <input type="hidden" name="expectedRole" value={user.role}/>
    <input type="hidden" name="expectedStatus" value={user.status}/>
    <label className="block">{hy ? "Նոր դեր" : "New role"}
      <select className={field} name="role" required value={role} onChange={e => setRole(e.target.value)}>
        <option value="" disabled>{hy ? "Ընտրեք դերը" : "Select a role"}</option>
        {Object.entries(labels).filter(([key]) => key !== user.role).map(([key, name]) =>
          <option key={key} value={key}>{name}</option>)}
      </select>
    </label>
    {role === "student" && <Select name="groupId" label={hy ? "Խումբ" : "Student group"} options={groups}/>}
    {role === "admin" && <p role="status">{hy ? "Ադմինիստրատորը կկարողանա կառավարել բոլոր օգտատերերին։ Մուտքի համար անհրաժեշտ է երկփուլ հաստատում։" : "This grants university-wide user management. Administrator access requires MFA."}</p>}
    {role && user.role === "student" && <p>{hy ? "Ուսանողը կհեռացվի իր խմբից։" : "The current student group will be cleared."}</p>}
    <button disabled={!role} className={button}>{hy ? "Փոխել դերը" : "Change role"}</button>
  </form>;
}

export function AdminWorkspace({ getToken, section = "users", locale = "en" }: { getToken: () => Promise<string | undefined>; section?: AdminSection; locale?: Locale }) {
  const t = useInterfaceCopy();
  const interfaceLanguage = useContext(InterfaceLanguage);
  const directorySearch = useRef<HTMLInputElement>(null);
  const detailHeading = useRef<HTMLHeadingElement>(null);
  const [data, setData] = useState<Workspace | null>(null);
  const [selected, setSelected] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [userSearch, setUserSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [groupFilter, setGroupFilter] = useState("");
  const [limit, setLimit] = useState(50);
  const [roleFilter, setRoleFilter] = useState("all");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshRequired, setRefreshRequired] = useState(false);
  const [formRevision, setFormRevision] = useState(0);
  const snapshot = useRef<Workspace | null>(null);
  const pending = useRef<PendingChange | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const token = await getToken();
        if (!token) throw new AccessLost();
        const next = await loadWorkspace(token, snapshot.current?.actor, controller.signal);
        if (controller.signal.aborted) return;
        const change = pending.current;
        const required = snapshot.current !== null;
        snapshot.current = next;
        setData(next);
        pending.current = null;
        setRefreshRequired(false);
        if (change && adminChangeVisible(next, change.action, change.values, change.id)) {
          if (!change.values.id && (change.action === "course" || change.action === "group")) setSelected(change.id);
          setFormRevision(n => n + 1);
          setMessage("Saved.");
        } else if (required) {
          setSelected(current => current && (
            section === "group" ? next.groups.some(item => item.id === current) :
            section === "course" ? next.courses.some(item => item.id === current) :
            section === "users" ? next.users.some(item => item.id === current) : true
          ) ? current : "");
          setMessage("Workspace refreshed. Review the records before trying again.");
        } else setMessage("");
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error instanceof AccessLost) {
          setData(null);
          snapshot.current = null;
          pending.current = null;
          setSelected("");
        }
        setMessage(error instanceof AccessLost ? "Could not load the admin workspace. Sign in again to retry." : "Could not load the admin workspace. Try refreshing.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [getToken, loadAttempt, section]);

  function reloadWorkspace() {
    if (loading || busy) return;
    setLoading(true);
    setMessage("");
    setLoadAttempt(n => n + 1);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || loading || refreshRequired || !data) return;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    const { action, ...values } = fields;
    if (typeof action !== "string") return;
    setBusy(true);
    setMessage("");
    let acknowledged = false;
    try {
      const token = await getToken();
      if (!token) throw new AccessLost();
      const response = await fetch("/api/admin", {
        method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ action, data: values }), signal: AbortSignal.timeout(12000),
      });
      if (response.status === 401 || response.status === 403) throw new AccessLost();
      const result = await response.json();
      if (!response.ok) {
        if (response.status !== 400) setRefreshRequired(true);
        setMessage(typeof result?.error === "string" ? result.error : "Could not confirm the admin change. Refresh before retrying.");
        return;
      }
      const id = adminChangeId(result, action, values, data);
      if (!id) throw new Error();
      acknowledged = true;
      pending.current = { action, values, id };
      const next = await loadWorkspace(token, data.actor);
      if (!adminChangeVisible(next, action, values, id)) throw new Error();
      snapshot.current = next;
      setData(next);
      pending.current = null;
      if (!values.id && (action === "course" || action === "group")) setSelected(id);
      setFormRevision(n => n + 1);
      setMessage("Saved.");
    } catch (error) {
      if (error instanceof AccessLost) {
        snapshot.current = null;
        pending.current = null;
        setData(null);
        setSelected("");
        setMessage("Could not load the admin workspace. Sign in again to retry.");
      } else {
        setRefreshRequired(true);
        setMessage(acknowledged ? "Saved, but the workspace could not confirm the change. Refresh to review." : "Could not confirm the admin change. Refresh before retrying.");
      }
    } finally {
      setBusy(false);
    }
  }

  if (!data) return <div className="jarvis-empty-state" role={message ? "alert" : "status"}>
    <strong><UiText value={message ? "Administration unavailable" : "Loading your workspace…"}/></strong>
    <p><UiText value={message || "Checking the latest university data."}/></p>
    {message && <button className="jarvis-secondary-button" type="button" onClick={reloadWorkspace} disabled={loading}><UiText value="Try again"/></button>}
  </div>;

  const records = section === "group" ? data.groups : data.courses;
  const record = records.find((item) => item.id === selected);
  const group = data.groups.find((item) => item.id === selected);
  const user = data.users.find((item) => item.id === selected);
  const users = data.users.map((item) => ({
    id: item.id, name: `${item.display_name} - ${item.email} - ${item.role} - ${item.status}`,
  }));
  const offerings = data.offerings.map((item) => ({ id: item.id, name: item.label }));
  const assignments = data.assignments.filter((item) => item.user_id === user?.id);
  const eligible = offerings.filter((item) => !assignments.some((assignment) => assignment.offering_id === item.id));
  const filteredUsers = filterAdminUsers(data.users, { query:userSearch, role:roleFilter, status:statusFilter, group:groupFilter });
  const clearFilters = () => { setUserSearch(""); setRoleFilter("all"); setStatusFilter("all"); setGroupFilter(""); setLimit(50); setSelected(""); };
  const clearSelection = () => { setSelected(""); setMessage(""); requestAnimationFrame(() => { directorySearch.current?.focus({preventScroll: true}); if (directorySearch.current && (directorySearch.current.getBoundingClientRect().top < 85 || directorySearch.current.getBoundingClientRect().bottom > window.innerHeight)) directorySearch.current.scrollIntoView({block:"center"}); }); };
  const selectPerson = (id: string) => { setSelected(id); setMessage(""); requestAnimationFrame(() => {
    detailHeading.current?.focus({preventScroll: true});
    // In the narrow layout, the list is replaced by the detail. Keep the selected account in view.
    if (detailHeading.current && (detailHeading.current.getBoundingClientRect().top < 85 || detailHeading.current.getBoundingClientRect().bottom > window.innerHeight)) detailHeading.current.scrollIntoView({block:"start"});
  }); };
  const activeUsers = data.users.filter((item) => item.status === "active").length;
  const sectionTitle = adminSections.find((item) => item.id === section)?.title ?? "Overview";

  return (
    <section id="admin-workspace" className="jarvis-admin space-y-4">
      <div className="jarvis-admin-hero">
        <div>
          <span className="jarvis-eyebrow">UNIVERSITY CONTROL CENTER</span>
          <h2><UiText value={"Administration"}/></h2>
          <p>Manage university people, academic structure, and teaching schedules.</p>
        </div>
        <span className="jarvis-admin-hero-badge">● Secure workspace</span>
      </div>
      <div className="jarvis-admin-metrics" aria-label="University overview">
        <div className="jarvis-admin-metric"><span>Total members</span><strong>{data.users.length}</strong></div>
        <div className="jarvis-admin-metric"><span>Active accounts</span><strong>{activeUsers}</strong></div>
        <div className="jarvis-admin-metric"><span><UiText value="Student groups"/></span><strong>{data.groups.length}</strong></div>
        <div className="jarvis-admin-metric"><span>Course offerings</span><strong>{data.offerings.length}</strong></div>
      </div>
      <nav className="jarvis-section-nav mt-5" aria-label="Administration sections">
        {adminSections.map((item) => (
          <Link key={item.id} href={`/account/admin/${item.id}?lang=${interfaceLanguage}`}
            aria-current={section === item.id ? "page" : undefined}><UiText value={item.title}/></Link>
        ))}
      </nav>
      <div className={`jarvis-admin-body${section === "users" ? " jarvis-admin-users" : ""}`} id="admin-panel">
        <div className="jarvis-admin-panel-heading">
          <h3 className="jarvis-admin-panel-title"><UiText value={sectionTitle}/></h3>
          {section === "users" && <a className="jarvis-secondary-button" href="#user-invitations">+ <UiText value="Invite user"/></a>}
        </div>
        <fieldset disabled={busy || loading || refreshRequired} className="min-w-0 space-y-3">
        {section === "users" && (
          <div className={`jarvis-directory${user ? " has-selection" : ""}`}>
              <div className="jarvis-directory-toolbar">
              <div className="jarvis-directory-filters">
                <label><UiText value="Find a person"/>
                  <input ref={directorySearch} className={field} type="search" placeholder={t("Name or email…")} autoComplete="off" aria-describedby="user-search-hint"
                    value={userSearch} onChange={(event) => { setUserSearch(event.target.value); setSelected(""); setLimit(50); }} />
                </label>
                <label><UiText value="Student group"/>
                  <select className={field} value={groupFilter} onChange={event => { setGroupFilter(event.target.value); setSelected(""); setLimit(50); }}>
                    <option value="">{t("All groups")}</option>
                    {data.groups.map(g => <option key={g.id} value={g.id}>{g.name} - {g.code}</option>)}
                  </select>
                </label>
              </div>
              <div className="jarvis-directory-quick-filters">
                <div className="jarvis-directory-filter-group" role="group" aria-label={t("Role")}>
                  <span><UiText value="Role"/></span>
                  <div className="jarvis-directory-filter-options">
                    {([["all","All roles"],["student","Student"],["lecturer","Lecturer"],["admin","Administrator"]] as const).map(([value,label]) =>
                      <button key={value} type="button" data-filter-role={value} aria-pressed={roleFilter===value}
                        onClick={()=>{setRoleFilter(value);setSelected("");setLimit(50)}}><UiText value={label}/></button>
                    )}
                  </div>
                </div>
                <div className="jarvis-directory-filter-group" role="group" aria-label={t("Status")}>
                  <span><UiText value="Status"/></span>
                  <div className="jarvis-directory-filter-options">
                    {([["all","All statuses"],["active","Active"],["disabled","Disabled"],["pending","Pending"]] as const).map(([value,label]) =>
                      <button key={value} type="button" data-filter-status={value} aria-pressed={statusFilter===value}
                        onClick={()=>{setStatusFilter(value);setSelected("");setLimit(50)}}><UiText value={label}/></button>
                    )}
                  </div>
                </div>
              </div>
              <div className="jarvis-directory-toolbar-footer">
                <p id="user-search-hint" className="jarvis-directory-count" role="status">{filteredUsers.length} / {data.users.length} <UiText value="accounts shown"/></p>
                {!user && <span className="jarvis-directory-hint"><UiText value="Select an account to manage its access."/></span>}
                {(userSearch || roleFilter !== "all" || statusFilter !== "all" || groupFilter) && <button type="button" className="jarvis-secondary-button" onClick={clearFilters}><UiText value="Clear filters"/></button>}
              </div>
              </div>
            <div className="jarvis-directory-grid">
            <div className="jarvis-directory-list">
              <div className="jarvis-directory-list-heading"><h4><UiText value="All users"/></h4><span>{filteredUsers.length}</span></div>
              {filteredUsers.length ? <div className="jarvis-directory-results" aria-label="Filtered accounts">
                {filteredUsers.slice(0, limit).map((person) => (
                  <button key={person.id} type="button" className="jarvis-directory-person" aria-pressed={selected === person.id}
                    onClick={() => selectPerson(person.id)}>
                    <span className="jarvis-person-avatar" aria-hidden="true">{(person.display_name || person.email).slice(0, 1).toUpperCase()}</span>
                    <span className="jarvis-directory-person-text">
                      <strong>{person.display_name || person.email}</strong>
                      <small>{person.email}</small>
                      <span className="jarvis-person-meta"><span>{t(person.role === "admin" ? "Administrator" : person.role === "student" ? "Student" : "Lecturer")}</span><span className="jarvis-person-state" data-status={person.status}>{t(person.status === "active" ? "Active" : person.status === "pending" ? "Pending" : "Disabled")}</span></span>
                    </span>
                  </button>
                ))}
                {filteredUsers.length > limit && <button type="button" className="jarvis-secondary-button jarvis-directory-more" onClick={() => setLimit(limit + 50)}>{locale === "hy" ? "Ցույց տալ ավելին" : "Show more"}</button>}
              </div> : <div className="jarvis-empty-state">
                <strong><UiText value={data.users.length ? "No matching people" : "No accounts yet"}/></strong>
                <p><UiText value={data.users.length ? "Try another name or change the filters." : "Invite your first student or lecturer."}/></p>
                {data.users.length > 0 && <button type="button" className="jarvis-secondary-button" onClick={clearFilters}><UiText value="Clear filters"/></button>}
              </div>}
            </div>
            {user && <div className="jarvis-directory-detail">
              <div className="jarvis-directory-detail-top">
                <span className="jarvis-eyebrow"><UiText value="Manage account"/></span>
                <button type="button" className="jarvis-secondary-button jarvis-directory-clear-selection" onClick={clearSelection}>← <UiText value="All users"/></button>
              </div>
              <div className="jarvis-directory-person-heading">
                <span className="jarvis-person-avatar jarvis-person-avatar-lg" aria-hidden="true">{(user.display_name || user.email).slice(0,1).toUpperCase()}</span>
                <div className="min-w-0"><h4 ref={detailHeading} tabIndex={-1}>{user.display_name || "Unnamed account"}</h4>
                  <p>{user.email}</p><div className="jarvis-person-meta"><span>{t(user.role === "admin" ? "Administrator" : user.role === "student" ? "Student" : "Lecturer")}</span><span className="jarvis-person-state" data-status={user.status}>{t(user.status === "active" ? "Active" : user.status === "pending" ? "Pending" : "Disabled")}</span></div>
                </div>
              </div>
              <div className="jarvis-directory-summary">
                {user.role === "student" && <div><span><UiText value="Student group"/></span><strong>{data.groups.find(g => g.id === user.student_group_id)?.name ?? "—"}</strong></div>}
                <div><span><UiText value="Course assignments"/></span><strong>{assignments.length}</strong></div>
              </div>
              {user && user.id === data.actor && <p className="jarvis-muted">{locale === "hy" ? "Ձեր մուտքը կարող է փոխել միայն մեկ այլ ադմինիստրատոր։" : "Only another administrator can change your access."}</p>}
              {user && user.id !== data.actor && (
              <div key={user.id} className="jarvis-directory-actions">
                {user.status === "active" && (assignments.length
                  ? <p>{locale === "hy" ? "Դերը փոխելուց առաջ հեռացրեք դասընթացների կապերը։" : "Remove course assignments below before changing this role."}</p>
                  : <RoleEditor key={user.id + user.role} user={user} groups={data.groups} hy={locale === "hy"} save={save}/>)}
                {user.status !== "pending" && (
                  <form className="jarvis-directory-access-card" onSubmit={(event) => {
                    if (user.status === "active" && !window.confirm("Disable access for " + (user.display_name || user.email) + "? They will lose JARVIS access.")) {
                      event.preventDefault();
                      return;
                    }
                    void save(event);
                  }}>
                    <h5><UiText value="Account access"/></h5>
                    <p><UiText value={user.status === "active" ? "This account can sign in." : "This account cannot sign in."}/></p>
                    <input type="hidden" name="action" value={user.role === "admin" ? "admin_status" : "user_status"} />
                    <input type="hidden" name="expectedRole" value={user.role}/>
                    <input type="hidden" name="expectedStatus" value={user.status}/>
                    <input type="hidden" name="id" value={user.id} />
                    <input type="hidden" name="status" value={user.status === "active" ? "disabled" : "active"} />
                    <button className={button}><UiText value={user.status === "active" ? "Disable account" : "Reactivate account"}/></button>
                  </form>
                )}
                {user.role === "student" && user.status === "active" && <StudentEditorAccess key={user.id} id={user.id} locale={locale}/>}
                {user.role === "student" && (
                  <form onSubmit={save} className="space-y-2">
                    <input type="hidden" name="action" value="user_group" />
                    <input type="hidden" name="id" value={user.id} />
                    <Select key={user.student_group_id} name="groupId" label="Group" options={data.groups} value={user.student_group_id ?? ""} />
                    <button className={button}>Save group</button>
                  </form>
                )}
                {user.role !== "admin" && user.status === "active" && eligible.length > 0 && (
                  <form onSubmit={save} className="space-y-2">
                    <input type="hidden" name="action" value="assign" />
                    <input type="hidden" name="id" value={user.id} />
                    <Select name="offeringId" label="Course offering" options={eligible} />
                    <button className={button}>Assign course</button>
                  </form>
                )}
                {assignments.map((assignment) => (
                  <form key={assignment.offering_id} onSubmit={save} className="jarvis-assignment-row">
                    <input type="hidden" name="action" value="unassign" />
                    <input type="hidden" name="id" value={user.id} />
                    <input type="hidden" name="offeringId" value={assignment.offering_id} />
                    <span>{offerings.find((item) => item.id === assignment.offering_id)?.name}</span>
                    <button className="underline">Remove assignment</button>
                  </form>
                ))}
              </div>
            )}
            </div>}
            </div>
          </div>
        )}
        {(section === "group" || section === "course") && (
          <>
            <label className="block">Record<select className={field} value={selected} onChange={(event) => setSelected(event.target.value)}>
              <option value="">Create new</option>
              {records.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select></label>
            <form key={section + selected + formRevision} onSubmit={save} className="space-y-2">
              <input type="hidden" name="action" value={section} />
              <input type="hidden" name="id" value={selected} />
              <label className="block">Name<input className={field} name="name" defaultValue={record?.name} maxLength={120} required /></label>
              <label className="block">Code<input className={field} name="code" defaultValue={record?.code} maxLength={32} pattern="[A-Za-z0-9][A-Za-z0-9_\\-]{0,31}" required /></label>
              {section === "group" && (
                <>
                  <Select name="programId" label="Program" options={data.programs} value={group?.program_id} />
                  <label className="block">Academic year<input className={field} name="year" type="number" min={1} max={32767} defaultValue={group?.academic_year} required /></label>
                </>
              )}
              <button className={button}><UiText value={"Save"}/> {section}</button>
            </form>
          </>
        )}
        {section === "offering" && (
          <>
            <form key={formRevision} onSubmit={save} className="space-y-2">
              <input type="hidden" name="action" value="offering" />
              <Select name="courseId" label="Course" options={data.courses} />
              <Select name="semesterId" label={locale === "hy" ? "Կիսամյակ" : "Semester"}
                options={data.semesters.map(term => ({ id: term.id, name: `${displayLabel(term.name)} (${term.starts_on} – ${term.ends_on})` }))} />
              <p className="jarvis-muted text-sm">{locale === "hy" ? "Կիսամյակները միասնական են բոլոր ֆակուլտետների համար և չեն խմբագրվում այստեղ։" : "Semesters are fixed for all faculties and cannot be edited here."}</p>
              <Select name="groupId" label="Group" options={data.groups} />
              <button className={button}>Create offering</button>
            </form>
            <ul className="list-disc pl-5">{offerings.map((item) => <li key={item.id}>{item.name}</li>)}</ul>
          </>
        )}
        {section === "audit" && (
          data.audit.length ? <ul className="space-y-2">
            {data.audit.map((entry) => <li key={entry.id}>
              <strong>{displayLabel(entry.action.replaceAll("_", " "))}</strong> - {new Date(entry.created_at).toLocaleString()}
              <span className="block break-all text-sm">{"Actor"} {users.find((item) => item.id === entry.actor_id)?.name ?? entry.actor_id} {"- Record"} {users.find(item => item.id === entry.resource_id)?.name ?? entry.resource_id}</span>
            </li>)}
          </ul> : <p>No admin changes recorded yet.</p>
        )}
        {section === "timetable" && <Timetable getToken={getToken} admin={data} />}
      </fieldset>
        {message && <p className="jarvis-feedback" role="status" aria-live="polite"><UiText value={message}/></p>}
        {refreshRequired && <button type="button" className="jarvis-secondary-button" disabled={loading || busy} onClick={reloadWorkspace}><UiText value={loading ? "Checking the latest university data." : "Refresh workspace"}/></button>}
      </div>
    </section>
  );
}

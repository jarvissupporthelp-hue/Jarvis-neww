"use client";
import {UiText} from "@/app/components/interface-language";


import { isPendingInvitationList, invitationAcceptedMessage, type PendingInvitation } from "@/lib/invitation-payloads";
import { workspaceText } from "@/lib/workspace-language";
import Link from "next/link";
import dynamic from "next/dynamic";
import RouteLoading from "@/app/components/route-loading";
import { isIdentityRole, requestIdentity } from "@/lib/browser-identity";
import { accountCopy } from "@/lib/foundation/copy";
import { academicPortal, roleWorkspace, type Locale } from "@/lib/locales";
import { getClient, getAccessToken, passwordCallback, clearPasswordCallback } from "@/lib/browser-supabase";
import type { AdminSection } from "./admin-workspace";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";

// Only load the workspace the authenticated visitor actually opens.
const PersonalTasks = dynamic(() => import("./personal-planner").then((m) => m.PersonalTasks), { loading: RouteLoading });
const StudentDashboard = dynamic(() => import("./student-dashboard").then((m) => m.StudentDashboard), { loading: RouteLoading });
const Timetable = dynamic(() => import("./timetable").then((m) => m.Timetable), { loading: RouteLoading });
const AccountNotifications = dynamic(() => import("./account-notifications").then((m) => m.AccountNotifications), { loading: RouteLoading });
const AdminMfa = dynamic(() => import("./admin-mfa").then((m) => m.AdminMfa), { loading: RouteLoading });
const AdminWorkspace = dynamic(() => import("./admin-workspace").then((m) => m.AdminWorkspace), { loading: RouteLoading });

type Flow = "signin" | "forgot" | "invite" | "recovery";
type Role = "student" | "lecturer" | "admin";
type Group = { id: string; name: string };
export type AccountView = "dashboard" | "calendar" | "tasks";

async function currentIdentity(token: string): Promise<{role: Role; displayName: string; mfaRequired?: true} | null> {
  const response = await requestIdentity(token);
  if (response.status === 403 && response.body?.code === "MFA_REQUIRED") {
    return { role: "admin", displayName: "", mfaRequired: true };
  }
  if (response.status === 401 || response.status === 403) return null;
  if (!response.ok || !isIdentityRole(response.body?.role)) throw new Error("Membership check unavailable");
  return { role: response.body.role, displayName: typeof response.body.displayName === "string" ? response.body.displayName : "" };
}

const inputClass = "w-full rounded border border-[#789181] bg-white p-2";
const buttonClass = "min-h-11 rounded jarvis-primary-button px-4 py-2 text-white disabled:opacity-50";

export function AccountForm({ view = "dashboard", adminSection, locale = "en" }: {
  view?: AccountView;
  adminSection?: AdminSection;
  locale?: Locale;
}) {
  const copy = accountCopy[locale];
  const workspace = roleWorkspace[locale];
  const tools = academicPortal[locale];
  const lang = `?lang=${locale}`;
  const [flow, setFlow] = useState<Flow>("signin");
  const [role, setRole] = useState<Role | null>(null);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [groups, setGroups] = useState<Group[]>([]);
  const [inviteRole, setInviteRole] = useState<Exclude<PendingInvitation["role"], "admin">>("student");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteGroup, setInviteGroup] = useState("");
  const [pending, setPending] = useState<PendingInvitation[]>();
  const [pendingError, setPendingError] = useState(false);
  const [invitationRevision, setInvitationRevision] = useState(0);
  const inviteEmailField = useRef<HTMLInputElement>(null);
  const showInvitations = role === "admin" && view === "dashboard" && adminSection === "users";
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const accountStatus = useRef<HTMLParagraphElement>(null);

  function setMessage(text: string) {
    setNotice(text ? { text, error: false } : null);
  }

  const setError = useCallback((text: string) => setNotice({ text, error: true }), []);
  const [ready, setReady] = useState(false);
  const [finishActivation, setFinishActivation] = useState(false);
  const [linkReady, setLinkReady] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let mounted = true;
    async function initialize() {
      const expected = new URL(window.location.href).searchParams.get("flow");
      try {
        const supabase = getClient();
        const callback = passwordCallback();
        const initialization = await supabase.auth.initialize();
        const { data } = await supabase.auth.getSession();
        if (!mounted) return;
        if (expected === "invite" || expected === "recovery") {
          const valid = callback?.flow === expected && callback.validFragment && !initialization.error && Boolean(data.session);
          setFlow(expected);
          if (expected === "recovery" && valid && data.session) {
            const identity = await currentIdentity(data.session.access_token);
            if (!mounted) return;
            setFinishActivation(!identity);
          }
          setLinkReady(valid);
          if (!valid) setError(expected === "invite" ? copy.invalidInvite : copy.invalidRecovery);
          clearPasswordCallback();
          window.history.replaceState(window.history.state, "", "/account?lang=" + locale);
        } else if (data.session) {
          const identity = await currentIdentity(data.session.access_token);
          if (!mounted) return;
          setMfaRequired(Boolean(identity?.mfaRequired));
          setRole(identity?.mfaRequired ? null : identity?.role ?? null);
          setDisplayName(identity?.displayName ?? "");
        }
      } catch {
        if (mounted) setError(copy.unavailable);
      } finally {
        if (mounted) setReady(true);
      }
    }
    void initialize();
    return () => { mounted = false; };
  }, [copy, locale, setError]);

  useEffect(() => {
    if (!showInvitations) return;
    let mounted = true;
    void getClient().from("student_groups").select("id,name").order("name").then(({ data, error }) => {
      if (!mounted) return;
      if (error) setError(workspace.unavailableGroups);
      else setGroups(data ?? []);
    });
    return () => { mounted = false; };
  }, [showInvitations, workspace, setError]);

  useEffect(() => {
    if (!showInvitations) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const token = await getAccessToken();
        const response = await fetch("/api/invitations", {
          cache: "no-store", signal: controller.signal, headers: { Authorization: `Bearer ${token ?? ""}` },
        });
        if (!response.ok) throw new Error();
        const result = await response.json();
        if (!isPendingInvitationList(result?.invitations)) throw new Error("Invalid invitation list");
        if (!controller.signal.aborted) { setPending(result.invitations); setPendingError(false); }
      } catch {
        if (!controller.signal.aborted) setPendingError(true);
      }
    })();
    return () => controller.abort();
  }, [showInvitations, invitationRevision]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const email = String(fields.get("email") ?? "").trim();
    const password = String(fields.get("password") ?? "");
    setBusy(true);
    setMessage("");

    try {
      const supabase = getClient();
      if (flow === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: new URL("/account?flow=recovery", window.location.origin).toString(),
        });
        if (error) {
          setError(error.status === 429 ? copy.limited : copy.error);
          return;
        }
        setMessage(copy.resetSent);
        return;
      }

      if (flow === "invite" || flow === "recovery") {
        if (!linkReady) return;
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        if (flow === "invite" || finishActivation) {
          const result = await supabase.rpc("activate_membership", {
            p_display_name: String(fields.get("displayName") ?? "").trim(),
          });
          if (result.error || !result.data) {
            setError(copy.activationError);
            return;
          }
        }
        await supabase.auth.signOut({ scope: "local" });
        setFlow("signin");
        setFinishActivation(false);
        setShowPassword(false);
        setLinkReady(false);
        setMessage(copy.passwordSaved);
        return;
      }

      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error || !data.session) {
        setError(error?.status === 429 ? copy.limited : copy.invalid);
        return;
      }
      const verified = await currentIdentity(data.session.access_token);
      if (!verified) {
        await supabase.auth.signOut({ scope: "local" });
        setError(copy.inactive);
        return;
      }
      if (verified.mfaRequired) { setMfaRequired(true); return; }
      setRole(verified.role);
      setDisplayName(verified.displayName);
    } catch {
      setError(copy.error);
    } finally {
      setBusy(false);
    }
  }

  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setMessage("");
    try {
      const { data } = await getClient().auth.getSession();
      if (!data.session) throw new Error("Session unavailable");
      const response = await fetch("/api/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` },
        body: JSON.stringify({ email: fields.get("email"), role: inviteRole, groupId: fields.get("groupId") }),
      });
      const result = await response.json();
      if (response.ok) {
        const message = invitationAcceptedMessage(result);
        if (!message) throw new Error("Unverified invitation");
        setMessage(message); setInviteEmail("");
      } else setError(typeof result?.message === "string" ? result.message : "Could not confirm invitation delivery.");
    } catch {
      setError("Could not confirm invitation delivery. Retry with the same email, role, and group.");
    } finally {
      setInvitationRevision((current) => current + 1);
      setBusy(false);
    }
  }

  useEffect(() => {
    if (role) accountStatus.current?.focus();
  }, [role]);

  if (!ready) return <div className="jarvis-view-loading" role="status">
    <span className="jarvis-view-loading-spinner" aria-hidden="true"/>
    <span><UiText value={copy.checking}/></span>
  </div>;

  if (mfaRequired) return <AdminMfa locale={locale}/>;
  const callback = flow === "invite" || flow === "recovery";
  return (
    <div className="jarvis-account-flow space-y-4">
      {role ? (
        <div className="authenticated-workspace space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4" style={{ borderColor: "var(--stroke)", background: "var(--panel)" }}>
            <p ref={accountStatus} tabIndex={-1} className="jarvis-account-status-copy text-sm"><UiText value="Signed in as"/> <strong>{displayName || role}</strong> <span>(<UiText value={role === "student" ? "Student" : role === "lecturer" ? "Lecturer" : "Administrator"}/>)</span></p>
            <span className="jarvis-admin-status"><span className="jarvis-connection-dot" aria-hidden="true"/><UiText value="Connected to JARVIS"/></span>
          </div>
          {view === "dashboard" && !adminSection && role !== "student" && <AccountNotifications locale={locale} />}
          {(adminSection && role !== "admin") || (view === "tasks" && role !== "student") ? (
            <div className="jarvis-empty-state"><p role="status"><UiText value={workspace.denied}/></p>
              <Link href={`/account${lang}`} className="underline"><UiText value={workspace.back}/></Link>
            </div>
          ) : role === "admin" ? <div className="jarvis-view-enter" key={adminSection ?? view}>
            {!adminSection && view === "dashboard" ? (
              <nav aria-label={workspaceText(locale, "Administration")} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <Link href={`/library/digital${lang}#library-access`} className="rounded-xl border border-[var(--stroke)] bg-[var(--panel)] p-5 font-semibold hover:bg-[var(--highlight)]">{locale === "hy" ? "Գրադարանի հայտեր և խմբագիրներ" : "Library requests & editors"} →</Link>
                {([
                  ["users", "Users & access"], ["group", "Student groups"],
                  ["course", "Courses"], ["offering", "Course offerings"], ["timetable", "Timetable"],
                  ["audit", "Audit history"],
                ] as const).map(([section, label]) => (
                  <Link key={section} href={`/account/admin/${section}${lang}`} prefetch={false}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[var(--stroke)] bg-[var(--panel)] p-5 font-semibold hover:bg-[var(--highlight)]">
                    {workspaceText(locale, label)} <span aria-hidden="true">→</span>
                  </Link>
                ))}
              </nav>
            ) : <AdminWorkspace getToken={getAccessToken} section={adminSection ?? (view === "calendar" ? "timetable" : "users")} locale={locale} />}
          </div> : (
            <div key={view} className="jarvis-view-enter">
              {role === "student" && view === "dashboard" && <StudentDashboard getToken={getAccessToken} />}
              {view === "calendar" && <Timetable getToken={getAccessToken} personal={role === "student" ? getClient() : undefined} />}
              {role === "student" && view === "tasks" && <PersonalTasks client={getClient()} />}
              {role === "lecturer" && view === "dashboard" && (
                <div className="jarvis-empty-state">
                  <strong><UiText value={tools.lecturer}/></strong>
                  <div className="flex flex-wrap gap-3">
                    <Link href={`/account/calendar${lang}`} className="jarvis-secondary-button"><UiText value={tools.calendar}/></Link>
                    <Link href={`/lecturer${lang}`} className="jarvis-secondary-button"><UiText value={tools.lecturer}/></Link>
                    <Link href={`/academics${lang}`} className="jarvis-secondary-button"><UiText value={tools.title}/></Link>
                  </div>
                </div>
              )}
            </div>
          )}
          {showInvitations && (
            <section id="user-invitations" className="jarvis-admin-invitations" aria-label={workspace.inviteTitle}>
            <form onSubmit={invite} className="jarvis-invite-form space-y-3 rounded-xl border p-5" style={{borderColor:"var(--stroke)",background:"var(--panel)"}}>
              <div className="jarvis-section-heading">
                <div><h2 className="text-xl font-semibold"><UiText value={workspace.inviteTitle}/></h2><p><UiText value={workspace.inviteHelp}/></p></div>
              </div>
              <label className="block"><UiText value={copy.email}/><input ref={inviteEmailField} className={inputClass} name="email" type="email" value={inviteEmail} onChange={(event) => setInviteEmail(event.target.value)} required /></label>
              <label className="block"><UiText value={workspace.role}/>
                <select className={inputClass} value={inviteRole} onChange={(event) => setInviteRole(event.target.value === "lecturer" ? "lecturer" : "student")}>
                  <option value="student"><UiText value={workspace.student}/></option><option value="lecturer"><UiText value={workspace.lecturer}/></option>
                </select>
              </label>
              {inviteRole === "student" && (
                <label className="block"><UiText value={workspace.group}/>
                  <select className={inputClass} name="groupId" required value={inviteGroup} onChange={(event) => setInviteGroup(event.target.value)}>
                    <option value="" disabled><UiText value={workspace.chooseGroup}/></option>
                    {groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}
                  </select>
                </label>
              )}
              <button className={buttonClass} disabled={busy}>{busy ? workspace.sending : workspace.send}</button>
            </form>
            <section className="space-y-3 rounded-xl border border-[var(--stroke)] bg-[var(--panel)] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xl font-semibold"><UiText value={workspace.pending}/></h2>
                <button type="button" className="underline" onClick={() => setInvitationRevision((value) => value + 1)}>{workspace.retry}</button>
              </div>
              {pendingError ? <p role="status"><UiText value={workspace.pendingError}/></p> : !pending ? <p role="status"><UiText value={copy.checking}/></p>
                : !pending.length ? <p><UiText value={workspace.pendingEmpty}/></p> : <ul className="divide-y divide-[var(--stroke)]">
                  {pending.map((item) => <li key={item.email} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <div className="min-w-0"><strong className="break-all">{item.email}</strong>
                      <p className="text-sm text-[var(--muted)]">{workspace[item.role]}{item.group_name && ` - ${item.group_name}`}</p>
                    </div>
                    {item.role !== "admin" && <button type="button" className="underline disabled:opacity-50" disabled={busy} onClick={() => {
                      if (item.role === "admin") return;
                      setInviteEmail(item.email); setInviteGroup(item.student_group_id ?? ""); setInviteRole(item.role);
                      inviteEmailField.current?.focus();
                    }}><UiText value={workspace.reuse}/></button>}
                  </li>)}
                </ul>}
            </section>
            </section>
          )}
          {view === "dashboard" && !adminSection && role === "student" && <AccountNotifications locale={locale} />}
          <Link href="/account/profile" className="mr-4 underline"><UiText value={locale === "hy" ? "Անձնական էջ" : "Profile"}/></Link>
          <button type="button" className="underline" onClick={async () => {
            const { error } = await getClient().auth.signOut({ scope: "local" });
            if (error) setError("Could not sign out. Try again.");
            else { setRole(null); setPending(undefined); setGroups([]); setInviteEmail(""); setInviteGroup(""); setMessage(""); }
          }}><UiText value="Sign out"/></button>
        </div>
      ) : (
        <>
          {(!callback || linkReady) && (
            <form key={flow} onSubmit={submit} className="jarvis-auth-card space-y-4" aria-busy={busy}>
              <div className="jarvis-signin-heading"><div className="jarvis-signin-mark" aria-hidden="true">✦</div>
                <h2><UiText value={flow === "signin" ? "Welcome back" : flow === "forgot" ? "Reset your password" : flow === "invite" ? copy.invite : copy.recovery}/></h2>
                <p><UiText value={flow === "signin" ? "Use your invited university account to continue." : flow === "forgot" ? "Enter your university email to request a reset link." : copy.length}/></p>
              </div>
              {!callback && <label className="block"><UiText value="Email"/><input className={inputClass} name="email" type="email" autoComplete="email" required /></label>}
              {(flow === "invite" || (flow === "recovery" && finishActivation)) && <label className="block"><UiText value={copy.name}/><input className={inputClass} name="displayName" maxLength={100} required /></label>}
              {flow !== "forgot" && (
                <div>
                  <label className="block"><UiText value={copy.password}/><input className={inputClass} name="password" type={showPassword ? "text" : "password"} minLength={callback ? 8 : undefined} autoComplete={callback ? "new-password" : "current-password"} required /></label>
                  {callback && <p className="mt-1 text-sm"><UiText value={copy.length}/></p>}
                  <button type="button" className="mt-1 min-h-11 underline" aria-pressed={showPassword}
                    onClick={() => setShowPassword((value) => !value)}><UiText value={showPassword ? "Hide password" : "Show password"}/></button>
                </div>
              )}
              <button className={`${buttonClass} w-full`} disabled={busy}><UiText value={busy ? "Working…" : flow === "signin" ? "Sign in" : flow === "forgot" ? "Send reset link" : flow === "invite" ? copy.activate : copy.save}/></button>
            </form>
          )}
          <button type="button" className="jarvis-auth-switch underline" onClick={() => {
            setFlow(flow === "signin" ? "forgot" : "signin");
            setShowPassword(false);
            setMessage("");
          }}><UiText value={flow === "signin" ? "Forgot password?" : "Back to sign-in"}/></button>
          {flow === "signin" && <p className="jarvis-auth-help"><UiText value="If you need access, ask your university administrator for an invitation."/></p>}
        </>
      )}
      {notice && <p role={notice.error ? "alert" : "status"}>{notice.text}</p>}
    </div>
  );
}

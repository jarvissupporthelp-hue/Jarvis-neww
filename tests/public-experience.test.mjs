import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { interfaceCopy } from "../lib/interface-copy.ts";

const landing = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
const account = readFileSync(new URL("../app/account/account-form.tsx", import.meta.url), "utf8");

test("new public experience copy has Armenian, French and Russian translations", () => {
  for (const key of ["Preview", "Courses, grades and assignments", "Practice, revise and plan your studies", "Learn through academic challenges", "Library, spaces and campus services", "Explore your next steps", "Study with an AI assistant", "Why JARVIS", "Welcome back", "Reset your password", "Enter your university email to request a reset link.", "Show password", "Hide password"]) {
    assert.equal(interfaceCopy[key]?.length, 3, key);
    for (const value of interfaceCopy[key]) assert.ok(value.trim(), key);
  }
});

test("the landing preview is explicitly labelled and module navigation preserves language", () => {
  assert.match(landing, /t\("Preview"\)/);
  assert.match(landing, /aria-labelledby="jarvis-explore-title"/);
  assert.match(landing, /href=\{localized\(href\)\}/);
});

test("the password visibility toggle exposes its current action and recovery copy is not a success message", () => {
  assert.match(account, /aria-pressed=\{showPassword\}/);
  assert.match(account, /showPassword \? "Hide password" : "Show password"/);
  assert.match(account, /Enter your university email to request a reset link\./);
});

test("student dashboard formats dates in the current language and localizes fixed copy", () => {
  const dashboard = readFileSync(new URL("../app/account/student-dashboard.tsx", import.meta.url), "utf8");
  assert.match(dashboard, /dateLabel\(data\.date, language\)/);
  for (const [, key] of dashboard.matchAll(/\bt\("([^"]+)"\)/g)) {
    assert.equal(interfaceCopy[key]?.length, 3, key);
  }
});

test("dashboard summary uses four meaningful accessible metrics and keeps unavailable deadlines explicit", () => {
  const dashboard = readFileSync(new URL("../app/account/student-dashboard.tsx", import.meta.url), "utf8");
  assert.match(dashboard, /className="ui-overview-metrics" role="group"/);
  assert.match(dashboard, /className="ui-metric-icon" aria-hidden="true"/);
  for (const icon of ["CalendarDays", "BookOpen", "ClipboardList", "CheckCircle2"]) {
    assert.match(dashboard, new RegExp("Metric icon=\\{" + icon + "\\}"));
  }
  assert.match(dashboard, /deadlines === null \? "—"/);
  assert.ok(account.indexOf('view === "dashboard" && <StudentDashboard') < account.indexOf('role === "student" && <AccountNotifications'));
});

test("mobile appearance control retains every option without three crowded buttons", () => {
  const shell = readFileSync(new URL("../app/components/workspace-shell.tsx", import.meta.url), "utf8");
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(shell, /className="jarvis-theme-compact"/);
  assert.match(shell, /<select value=\{theme\} aria-label=\{appearance\}/);
  for (const value of ["dark", "light", "system"]) assert.ok(shell.includes('value: "' + value + '"'));
  assert.match(css, /@media\(max-width:740px\)[\s\S]*?\.jarvis-theme-selector \{ display: none; \}/);
});

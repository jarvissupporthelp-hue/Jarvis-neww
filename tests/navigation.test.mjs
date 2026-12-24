import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const shell = readFileSync(new URL("../app/components/workspace-shell.tsx", import.meta.url), "utf8");

function links(name) {
  const block = shell.match(new RegExp(`const ${name}: NavItem\\[\\] = \\[([\\s\\S]*?)\\n\\];`))?.[1] ?? "";
  return [...block.matchAll(/href: "([^"]+)"/g)].map((match) => match[1]);
}

test("every signed-in role can reach the integrated modules from the menu", () => {
  for (const name of ["studentNav", "lecturerNav", "adminNav"]) {
    const hrefs = links(name);
    assert.ok(!hrefs.includes("/dashboard"), `${name} still exposes the University Hub`);
    for (const required of ["/account", "/academics", "/campus", "/arena", "/career", "/chat/math-visualization"]) {
      assert.ok(hrefs.includes(required), `${name} is missing ${required}`);
    }
  }
});

test("students also get the learning tools and the AI agent", () => {
  const hrefs = links("studentNav");
  for (const required of ["/learning", "/chat", "/quizzes", "/study-plans", "/focus"]) {
    assert.ok(hrefs.includes(required), `studentNav is missing ${required}`);
  }
});

test("the practice catalog is visible without expanding Learning tools", () => {
  const studentMenu = shell.split("const studentNav:")[1].split("const lecturerNav:")[0];
  assert.match(studentMenu, /^  \{ href: "\/quizzes", label: "Practice quizzes"/m);
});

// Resolves a URL against the App Router folders, allowing dynamic ([x]) and catch-all ([[...x]]) segments.
function hasPage(directory, segments) {
  if (!existsSync(directory)) return false;
  if (!segments.length) {
    return readdirSync(directory, { withFileTypes: true }).some((entry) =>
      (entry.isFile() && entry.name === "page.tsx") || (entry.isDirectory() && /^\[\[\.\.\./.test(entry.name) && hasPage(join(directory, entry.name), [])));
  }
  const [head, ...rest] = segments;
  const children = readdirSync(directory, { withFileTypes: true }).filter((entry) => entry.isDirectory());
  return children.some((entry) => (entry.name === head || entry.name.startsWith("[")) && hasPage(join(directory, entry.name), rest));
}

test("menu entries point at pages that exist", () => {
  const app = fileURLToPath(new URL("../app", import.meta.url));
  for (const name of ["studentNav", "lecturerNav", "adminNav"]) {
    for (const href of links(name)) {
      assert.ok(hasPage(app, href.split("/").filter(Boolean)), `${name} links to a missing page ${href}`);
    }
  }
});

test("workspace sidebar only prefetches when a user hovers or focuses a destination", () => {
  assert.match(shell, /prefetch=\{false\} onMouseEnter=\{\(\) => warm\(item\)\} onFocus=\{\(\) => warm\(item\)\}/);
  assert.match(shell, /if \(current !== item\) router\.prefetch\(destination\(item\)\)/);
  assert.match(shell, /href=\{destination\(item\)\}/);
  assert.match(shell, /\$\{item.href\}\?lang=\$\{language\}/);
  assert.doesNotMatch(shell, /prefetchedRoutes/);
});

test("guest language is stored in the URL and the home link preserves it", () => {
  assert.match(shell, /window\.location\.assign\(`\/\?lang=\$\{event\.target\.value\}`\)/);
  assert.match(shell, /href=\{`\/\?lang=\$\{language\}`\} className="jarvis-brand"/);
  assert.doesNotMatch(shell, /guestChoice/);
});

test("UFAR menus distinguish personal tasks, teaching and administration", () => {
  const students = links("studentNav");
  const lecturers = links("lecturerNav");
  const admins = links("adminNav");
  for (const menu of [students, lecturers]) {
    assert.ok(menu.includes("/academics/assignments"));
    assert.ok(menu.includes("/academics/courses"));
    assert.ok(menu.includes("/account/calendar"));
    assert.ok(!menu.some(path => path.startsWith("/account/admin/")));
  }
  assert.ok(students.includes("/account/tasks"));
  assert.ok(!students.includes("/lecturer"));
  assert.ok(lecturers.includes("/lecturer"));
  assert.ok(lecturers.includes("/resources"));
  assert.ok(!lecturers.includes("/account/tasks"));
  for (const key of ["users", "group", "course", "offering", "timetable", "audit"]) {
    assert.ok(admins.includes("/account/admin/" + key));
  }
  assert.ok(!admins.includes("/academics/assignments"));
  const portal = readFileSync(new URL("../modules/academics/portal.tsx", import.meta.url), "utf8");
  assert.ok(!portal.includes("/academics/demo/"));
});

test("the mobile drawer is a labelled modal with a close control and an inert background", () => {
  assert.match(shell, /role=\{drawerOpen \? "dialog" : undefined\}/);
  assert.match(shell, /aria-modal=\{drawerOpen \? true : undefined\}/);
  assert.match(shell, /aria-labelledby="jarvis-workspace-heading"/);
  assert.match(shell, /className="jarvis-topbar" inert=\{drawerOpen\}/);
  assert.match(shell, /id="jarvis-main-content" inert=\{drawerOpen\}/);
  assert.match(shell, /className="jarvis-drawer-close" aria-label=\{tr\("Close navigation"\)\}/);
  assert.match(shell, /document.body.style.overflow = previousOverflow/);
  assert.match(shell, /!element.closest\("\[inert\]"\)/);
  assert.match(shell, /dismissDrawer\("main"\)/);
});


test("semesters are fixed reference data, not an administrative editing section", () => {
  assert.ok(!links("adminNav").includes("/account/admin/semester"));
  const dashboard = readFileSync(new URL("../app/account/account-form.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(dashboard, /\["semester", "Semesters"\]/);
  const admin = readFileSync(new URL("../app/account/admin-workspace.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(admin, /section === "semester"/);
  assert.match(admin, /name="semesterId"/);
  assert.match(admin, /Semesters are fixed for all faculties/);
});

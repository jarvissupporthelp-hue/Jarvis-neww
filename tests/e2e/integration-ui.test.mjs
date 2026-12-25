import assert from "node:assert/strict";
import test from "node:test";

const origin = process.env.JARVIS_TEST_ORIGIN ?? "http://127.0.0.1:3000";
const paths = [
  "/", "/account", "/account/calendar", "/account/tasks",
  "/account/admin/users", "/account/admin/group", "/account/admin/timetable",
  "/dashboard", "/academics", "/academics/demo", "/learning",
  "/lecturer", "/resources", "/study-plans", "/focus", "/quizzes", "/campus", "/career", "/chat", "/chat/math-visualization",
  "/hy", "/en",
];

test("UI and functionality routes respond successfully", async (t) => {
  for (const path of paths) {
    await t.test(path, async () => {
      const response = await fetch(new URL(path, origin), { redirect: "manual" });
      assert.equal(response.status, 200, path + ": " + response.status);
      const html = await response.text();
      assert.ok(html.includes("JARVIS") || html.includes("jarvis"), path + " did not render JARVIS");
      assert.doesNotMatch(html, /\u00b7/, path + " contains a legacy separator");
    });
  }
});

test("public landing offers all modules and keeps the selected language", async () => {
  const modules = ["/account", "/academics", "/learning", "/arena", "/campus", "/career", "/chat"];
  for (const lang of ["en", "hy", "fr", "ru"]) {
    const html = await (await fetch(origin + "?lang=" + lang)).text();
    for (const href of modules) {
      assert.ok(html.includes(`href="${href}?lang=${lang}"`), `missing ${lang} landing link ${href}`);
    }
    assert.ok(html.includes('id="jarvis-explore-title"'), "missing accessible module heading");
    assert.doesNotMatch(html, /\u00b7/, lang + " contains a legacy separator");
    assert.match(html, /class="jarvis-university-chip">UFAR<\/span>/);
    assert.match(html, /One connected academic workspace for UFAR\./);
    assert.doesNotMatch(html, /UFAR.{0,12}pilot|pilote?\s+UFAR|Пилот\s+UFAR|UFAR.{0,12}փորձնական/i);
  }
  for (const [lang, appearance, dark] of [
    ["en", "Appearance", "Dark"], ["hy", "Տեսք", "Մուգ"], ["fr", "Apparence", "Sombre"], ["ru", "Оформление", "Тёмная"],
  ]) {
    const html = await (await fetch(origin + "?lang=" + lang)).text();
    assert.ok(html.includes(`href="/?lang=${lang}"`), "home link lost language");
    assert.ok(html.includes(`aria-label="${appearance}"`), "appearance group not translated");
    assert.ok(html.includes(`aria-label="${dark}"`), "theme button not translated");
  }
});

test("math lab topics deep-link to bundled same-origin visualizations", async () => {
  const agent = await (await fetch(origin + "/chat")).text();
  assert.match(agent, /href="\/chat\/math-visualization\?lang=en"/);
  const french = await (await fetch(origin + "/chat?lang=fr")).text();
  assert.match(french, /href="\/chat\/math-visualization\?lang=fr"/);
  assert.match(french, /Assistant IA pour les études/);
  const page = await fetch(origin + "/chat/math-visualization?lang=en&module=integrals");
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /Math visualizations/);
  assert.match(html, /math-lab\/index\.html\?module=integrals/);
  assert.match(html, /lang=en&amp;module=matrices/);
  const lab = await fetch(origin + "/math-lab/index.html");
  assert.equal(lab.status, 200);
  assert.match(lab.headers.get("content-type"), /text\/html/);
  assert.equal(lab.headers.get("x-frame-options"), "SAMEORIGIN");
  const asset = (await lab.text()).match(/src="(\/math-lab\/assets\/[^"]+\.js)"/);
  assert.ok(asset, "the lab needs a built JavaScript asset");
  assert.equal((await fetch(origin + asset[1])).status, 200);
  const legacy = await fetch(origin + "/math-visualization?lang=en&module=integrals", { redirect: "manual" });
  assert.equal(legacy.status, 307);
  assert.equal(legacy.headers.get("location"), "/chat/math-visualization?lang=en&module=integrals");
});

test("account pages are server-routable (not hash-only navigation)", async () => {
  const cases = [
    ["/account", "workspace"],
    ["/account/calendar", "Calendar"],
    ["/account/tasks", "My tasks"],
    ["/account/admin/users", "Administration"],
  ];
  for (const [path, title] of cases) {
    const html = await (await fetch(origin + path)).text();
    assert.ok(html.includes(title), path + " lacks " + title);
  }
});

test("automatic invitations never accept anonymous requests", async () => {
  const response = await fetch(origin + "/api/invitations", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "test@example.com", role: "lecturer" }),
  });
  assert.ok([401,403].includes(response.status), "Invitations must require an active admin.");
});

test("sensitive application endpoints reject unauthenticated clients", async () => {
  for (const path of ["/api/foundation", "/api/foundation/notifications", "/api/me", "/api/dashboard", "/api/admin", "/api/academic-portal"]) {
    const response = await fetch(origin + path);
    assert.ok([401, 403].includes(response.status), path + ": unexpected status " + response.status);
  }
});

test("responses carry baseline security headers", async () => {
  const response = await fetch(origin + "/", { redirect: "manual" });
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("x-frame-options"), "DENY");
  assert.ok(response.headers.get("referrer-policy"));
});

test("workspace and embedded math lab enforce the intended browser restrictions", async () => {
  for (const [path, ancestors] of [["/", "'none'"], ["/account", "'none'"], ["/math-lab/index.html", "'self'"]]) {
    const response = await fetch(origin + path);
    assert.equal(response.status, 200, path);
    const directives = response.headers.get("content-security-policy")?.split(";").map(value => value.trim());
    for (const rule of ["base-uri 'none'", "object-src 'none'", "form-action 'self'", "frame-ancestors " + ancestors]) {
      assert.ok(directives?.includes(rule), path + " missing " + rule);
    }
  }
});

test("account subpages honour the selected language", async () => {
  for (const path of ["/account/calendar", "/account/tasks", "/account/admin/users"]) {
    const html = await (await fetch(origin + path + "?lang=hy")).text();
    assert.ok(html.includes('lang="hy"'), path + " ignored ?lang=hy");
  }
});

test("the math lab is not served to signed-out visitors", async () => {
  for (const path of ["/chat/math-visualization", "/chat/math-visualization?module=limits&lang=en"]) {
    const html = await (await fetch(origin + path)).text();
    assert.ok(!/<iframe[^>]*math-lab/.test(html), path + " embeds the lab before sign-in");
  }
});

test("academic navigation opens the selected page and keeps its language", async () => {
  for (const [path, title] of [
    ["/academics/courses?lang=en", "Courses"],
    ["/academics/assignments?lang=en", "Assignments"],
    ["/academics/assignments?lang=hy", "Առաջադրանքներ"],
    ["/academics/courses?lang=fr", "Cours"],
    ["/academics/assignments?lang=ru", "Задания"],
  ]) {
    const response = await fetch(origin + path, { redirect: "manual" });
    assert.equal(response.status, 200, path);
    assert.match(await response.text(), new RegExp(`<h1[^>]*>${title}</h1>`), path);
  }
  const localized = await fetch(origin + "/academics/courses?lang=ru", {headers:{Cookie:"jarvis-language=fr"}});
  assert.match(await localized.text(), /<main[^>]+lang="ru"/);
  const manage = await fetch(origin + "/academics/manage?lang=en", { redirect: "manual" });
  assert.equal(manage.status, 307);
  assert.equal(manage.headers.get("location"), "/account/admin/group?lang=en");
});


test("old semester administration bookmarks redirect to course offerings", async () => {
  for (const lang of ["en","hy","fr","ru"]) {
    const response = await fetch(origin + "/account/admin/semester?lang=" + lang, {redirect:"manual"});
    assert.equal(response.status, 307);
    assert.equal(response.headers.get("location"), "/account/admin/offering?lang=" + lang);
  }
});

test("AI chat introduces JARVIS as a virtual assistant in all four languages", async () => {
  for (const [lang, description] of [
    ["en", "JARVIS is your virtual assistant for learning, planning and exam preparation."],
    ["hy", "JARVIS-ը ձեր վիրտուալ օգնականն է՝ սովորելու, պլանավորելու և քննություններին պատրաստվելու համար։"],
    ["fr", "JARVIS est votre assistant virtuel pour apprendre, planifier et préparer vos examens."],
    ["ru", "JARVIS — ваш виртуальный помощник для учёбы, планирования и подготовки к экзаменам."]
  ]) {
    const response = await fetch(origin + "/chat?lang=" + lang);
    assert.equal(response.status,200);
    assert.ok((await response.text()).includes(description),lang);
  }
});

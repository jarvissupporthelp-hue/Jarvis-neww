import assert from "node:assert/strict";
import test from "node:test";

const origin = process.env.JARVIS_TEST_ORIGIN ?? "http://127.0.0.1:3000";
const expected = {
  hy: ["Մաթեմատիկայի պատկերացում", "Ինտեգրալներ"],
  en: ["Math visualizations", "Integrals"],
  fr: ["Visualisations mathématiques", "Intégrales"],
  ru: ["Математические визуализации", "Интегралы"],
};

test("math wrapper renders the requested language and preserves it across links", async (t) => {
  for (const [locale, [title, topic]] of Object.entries(expected)) {
    await t.test(locale, async () => {
      const response = await fetch(`${origin}/chat/math-visualization?lang=${locale}&module=integrals`);
      assert.equal(response.status, 200);
      const html = await response.text();
      assert.match(html, new RegExp(`<main[^>]*lang="${locale}"`));
      assert.match(html, new RegExp(`<h1>${title}<span`));
      assert.match(html, new RegExp(`</span>${topic}</a>`));
      assert.match(html, new RegExp(`lang=${locale}&amp;module=matrices`));
      assert.match(html, new RegExp(`href="/chat\\?lang=${locale}"`));
      assert.match(html, /JARVIS\. /);
      assert.doesNotMatch(html, /JARVIS \u00b7 /);
      assert.ok(!/<iframe[^>]*math-lab/.test(html), "the lab still requires sign-in");
    });
  }
});

test("math language selector overrides a stored locale, but a missing locale honors it", async () => {
  const url = new URL("/chat/math-visualization?lang=fr&module=integrals", origin);
  const request = { headers: { Cookie: "jarvis-language=ru" } };
  const explicit = await fetch(url, request);
  assert.match(await explicit.text(), /<h1>Visualisations mathématiques<span/);
  url.searchParams.delete("lang");
  const implicit = await fetch(url, request);
  assert.match(await implicit.text(), /<h1>Математические визуализации<span/);
});

test("legacy math URLs maintain French/Russian locale and selected topic on redirect", async () => {
  for (const locale of ["fr", "ru"]) {
    const response = await fetch(`${origin}/math-visualization?lang=${locale}&module=matrices`, { redirect: "manual" });
    assert.equal(response.status, 307);
    assert.equal(response.headers.get("location"), `/chat/math-visualization?lang=${locale}&module=matrices`);
  }
});

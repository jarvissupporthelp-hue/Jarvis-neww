import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { isMathLocale, mathVisualization } from "../lib/locales.ts";
import { mathTopics } from "../lib/math-visualizations.ts";
import { interfaceCopy } from "../lib/interface-copy.ts";

test("the math wrapper offers matching complete copy and topic labels in all four locales", () => {
  for (const locale of ["hy", "en", "fr", "ru"]) {
    assert.equal(isMathLocale(locale), true);
    const copy = mathVisualization[locale];
    assert.deepEqual(Object.keys(copy).sort(), Object.keys(mathVisualization.en).sort());
    assert.ok(Object.values(copy).every(value => typeof value === "string" && value.trim()));
    assert.ok(copy.eyebrow.startsWith("JARVIS. "));
    assert.ok(mathTopics.every(topic => topic[locale].trim()));
  }
  for (const invalid of [null, undefined, "de", "", ["hy"]]) {
    assert.equal(isMathLocale(invalid), false);
  }
});

test("branded workspace labels use portable punctuation without changing Armenian prose", () => {
  const variants = ["JARVIS. Academic workspace", ...interfaceCopy["JARVIS. Academic workspace"]];
  for (const label of variants) assert.ok(label.startsWith("JARVIS. "));
  assert.ok(interfaceCopy["JARVIS. Academic workspace"][0].includes("Ուսումնական հարթակ"));
  for (const file of ["app/page.tsx", "app/account/account-screen.tsx", "lib/interface-copy.ts", "lib/locales.ts"]) {
    const source = readFileSync(new URL("../" + file, import.meta.url), "utf8");
    assert.doesNotMatch(source, /JARVIS\s*(?:\u00b7|գ(?:[^\u0531-\u0587]|$))/u, file);
  }
});

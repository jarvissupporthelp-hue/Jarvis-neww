import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("../app/account/timetable.tsx", import.meta.url), "utf8");

test("selecting the current week refreshes instead of discarding the agenda", () => {
  assert.match(source, /if \(date === week\) \{ retryCalendar\(\); return; \}\s*setWeek\(date\); setLessons\(null\)/);
  assert.match(source, /function retryCalendar\(\) \{[^}]*setLoadAttempt\(\(attempt\) => attempt \+ 1\)/);
  assert.match(source, /\[getToken, week, revision, loadAttempt, personal, confirmChange\]/);
});

test("calendar loading and read failures cannot show a falsely empty or free schedule", () => {
  assert.match(source, /finally \{\s*if \(!controller.signal.aborted\) setLoading\(false\)/);
  assert.match(source, /!loading && !loadError && lessons !== null && visibleEntries.length === 0/);
  assert.match(source, /loading \|\| loadError \? \(count \? count \+ "\+" : "—"\)/);
  assert.match(source, /role="alert">\s*<strong><UiText value=\{loadError\}\/><\/strong>\s*<button[^>]*onClick=\{retryCalendar\}/);
  assert.match(source, /setLoadError\("Could not load all calendar entries."\)/);
  assert.match(source, /setLoadError\("Could not load the timetable."\)/);
});

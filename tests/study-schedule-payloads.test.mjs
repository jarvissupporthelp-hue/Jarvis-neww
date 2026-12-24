import assert from "node:assert/strict";
import { test } from "node:test";
import { isScheduleInput, isRebalanceInput, isConfirmedSessionList, isSavedSessionCount } from "../lib/study-schedule-payloads.ts";

const id = "20000000-0000-4000-8000-000000000001";
const base = {
  today: "2026-12-24", currentTime: "16:20:00.123456", examDate: "2026-12-29",
  minutes: 45, start: "17:00:00", end: "24:00:00", studyDays: [1, 4],
  topics: [{ position: 1, name: "Հանրահաշիվ", confidence: 2 }],
  busy: [{ date: "2026-12-24", start: "17:00:00", end: "18:00:00" }],
};
const session = { id, topicPosition: null, title: "Mixed review", date: base.today, start: "18:00", end: "18:45", movable: true };
const confirmed = { id, topic_position: 1, title: "Հանրահաշիվ", session_date: base.today,
  starts_at: "18:00:00", ends_at: "18:45:00", completed_at: null, confidence_after: null };

test("recognizes database scheduling payloads including fractional time and expired plans", () => {
  assert.equal(isScheduleInput(base), true);
  assert.equal(isScheduleInput({ ...base, examDate: "2026-12-23", topics: [], busy: [] }), true);
  assert.equal(isRebalanceInput({ ...base, saved: [session] }), true);
  assert.equal(isConfirmedSessionList([confirmed]), true);
  assert.equal(isConfirmedSessionList([]), true);
  assert.equal(isConfirmedSessionList([{ ...confirmed, completed_at: "2026-12-24T18:45:00+04:00", confidence_after: 5 }]), true);
});

test("rejects incomplete and invalid dates, times and schedule values", () => {
  for (const value of [null, [], {}, ...[
    { today: "2026-02-31" }, { currentTime: "12:61" }, { examDate: "infinity" },
    { minutes: 0 }, { minutes: 15.5 }, { end: "16:00" },
    { studyDays: [] }, { studyDays: [0] }, { topics: null }, { topics: [null] },
    { topics: [{ position: 1, name: "Routing", confidence: 0 }] },
    { busy: [{}] }, { busy: [{ date: base.today, start: "18:00", end: "17:00" }] },
  ].map(change => ({ ...base, ...change }))]) assert.equal(isScheduleInput(value), false);
});

test("rejects partial or invalid saved-session payloads and mutation acknowledgements", () => {
  for (const saved of [null, {}, [{}], [{ ...session, movable: null }], [{ ...session, id: "" }]])
    assert.equal(isRebalanceInput({ ...base, saved }), false);
  for (const value of [null, {}, [null], [{ ...confirmed, starts_at: null }], [{ ...confirmed, completed_at: false }]])
    assert.equal(isConfirmedSessionList(value), false);
  for (const value of [null, 0, -1, 12, "1", 1.5, {}, []]) assert.equal(isSavedSessionCount(value), false);
  assert.equal(isSavedSessionCount(2), true);
  assert.equal(isSavedSessionCount(2, 1), false);
  assert.equal(isSavedSessionCount(2, 2), true);
});

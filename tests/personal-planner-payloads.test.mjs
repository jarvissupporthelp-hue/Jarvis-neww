import assert from "node:assert/strict";
import test from "node:test";
import { confirmsPlannerWrite, isTaskList, isPersonalEventList, isStudySessionList } from "../lib/personal-planner-payloads.ts";

const id="20000000-0000-4000-8000-000000000001";
const other="20000000-0000-4000-8000-000000000002";

test("personal planner commits require a valid, matching database identifier", () => {
  assert.ok(confirmsPlannerWrite({id}));
  assert.ok(confirmsPlannerWrite({id},id));
  for(const invalid of [null, [], {}, {id:"bad"}, {id:other}]) assert.equal(confirmsPlannerWrite(invalid,id),false);
});
test("task lists reject malformed rows and invalid dates", () => {
  const valid={id,title:"Read chapter",due_on:"2026-12-25",completed:false};
  assert.ok(isTaskList([valid,{...valid,due_on:null}]));
  assert.ok(isTaskList([]));
  for(const invalid of [null,[null],[{...valid,completed:"false"}],[{...valid,due_on:"2026-02-31"}],[{...valid,title:"   "}]])
    assert.equal(isTaskList(invalid),false);
});
test("calendar only renders valid personal events and planned sessions", () => {
  const event={id,title:"Study",event_date:"2026-12-25",starts_at:"09:00:00",ends_at:"10:00:00"};
  const session={...event,session_date:event.event_date,completed_at:null};
  assert.ok(isPersonalEventList([event]));
  assert.ok(isStudySessionList([session]));
  assert.ok(isPersonalEventList([{...event,ends_at:"24:00:00"}]));
  for(const invalid of [null,[null],[{...event,starts_at:undefined}],[{...event,ends_at:"08:00:00"}],[{...event,event_date:"2026-02-31"}]])
    assert.equal(isPersonalEventList(invalid),false);
  assert.equal(isStudySessionList([{...session,completed_at:1}]),false);
});

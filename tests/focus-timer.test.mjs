import assert from "node:assert/strict";
import test from "node:test";
import { readFocusSnapshot, confirmsFocusAction, focusSeconds, focusServerTime } from "../lib/focus-timer.ts";

const id="20000000-0000-4000-8000-000000000001", other="20000000-0000-4000-8000-000000000002";
const now="2026-12-25T01:00:00.123456+00:00", ms=Date.parse(now);
const running={id,mode:"focus",state:"running",label:"Networks",ends_at:new Date(ms+60_000).toISOString(),duration_minutes:1,remaining_seconds:null};
const paused={...running,state:"paused",ends_at:null,remaining_seconds:42};
const history=[{id:other,label:"Earlier",duration_minutes:25,completed_at:"2026-12-25T00:00:00+00:00"}];
const snapshot={server_now:now,active:running,history,today_minutes:25,week_minutes:50};

test("focus snapshot accepts real RPC shapes and rejects malformed state or history",()=>{
  for(const valid of [snapshot,{...snapshot,active:null},{...snapshot,active:paused},{...snapshot,history:[],today_minutes:0,week_minutes:0}]) assert.deepEqual(readFocusSnapshot(valid),valid);
  for(const invalid of [null,{...snapshot,server_now:"broken"},{...snapshot,history:null},{...snapshot,history:[null]},{...snapshot,history:[{...history[0],completed_at:"bad"}]},{...snapshot,history:[history[0],history[0]]},{...snapshot,week_minutes:10},{...snapshot,active:{...running,ends_at:"invalid"}},{...snapshot,active:{...running,remaining_seconds:1}},{...snapshot,active:{...paused,remaining_seconds:61}},{...snapshot,active:{...running,duration_minutes:0}}]) assert.equal(readFocusSnapshot(invalid),null);
});
test("timer writes require matching action and active identity",()=>{
  const options={p_id:id,p_mode:"focus",p_label:"Networks",p_minutes:1};
  assert.equal(confirmsFocusAction(snapshot,"start",options),true);
  assert.equal(confirmsFocusAction({...snapshot,active:{...running,id:other}},"start",options),false);
  assert.equal(confirmsFocusAction({...snapshot,active:null},"start",options),false);
  assert.equal(confirmsFocusAction(snapshot,"pause",options),false);
  assert.equal(confirmsFocusAction({...snapshot,active:paused},"pause",options),true);
  assert.equal(confirmsFocusAction(snapshot,"resume",options),true);
  assert.equal(confirmsFocusAction({...snapshot,active:null},"reset",options),true);
  assert.equal(confirmsFocusAction(snapshot,"reset",options),false);
});
test("running timer remains bounded and follows monotonic elapsed time",()=>{
  assert.equal(focusSeconds(running,focusServerTime(ms,1000,3200)),58);
  assert.equal(focusSeconds(running,ms+70_000),0);
  assert.equal(focusSeconds(running,ms-3600_000),60);
  assert.equal(focusSeconds(paused,ms+900_000),42);
});

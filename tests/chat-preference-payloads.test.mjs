import test from "node:test";
import assert from "node:assert/strict";
import {blankMemory,readMemory,readMemoryPatch,changedMemory,confirmsMemory,readChatUsage,usagePercentRemaining} from "../lib/chat-preference-payloads.ts";

test("only complete memory snapshots and exact persisted updates are accepted", () => {
  const existing={...blankMemory,current_goal:"exam",interest:"networks"};
  assert.deepEqual(readMemory({...existing,student_id:"not returned"}),existing);
  for(const malformed of [null,[],{}, {...existing,current_goal:null},{...existing,interest:"x".repeat(1001)}])assert.equal(readMemory(malformed),null);
  const edits=changedMemory(existing,{...existing,current_goal:"quiz"});
  assert.deepEqual(edits,{current_goal:"quiz"});
  assert.equal(confirmsMemory(existing,edits),false);
  assert.equal(confirmsMemory({...existing,current_goal:"quiz"},edits),true);
  assert.equal(confirmsMemory(null,edits),false);
  assert.equal(confirmsMemory(existing,blankMemory),false);
  assert.equal(confirmsMemory(blankMemory,blankMemory),true);
  for(const malformed of [null,[],{}, {current_goal:7},{interest:"x".repeat(1001)},{current_goal:"quiz",student_id:"other"}])assert.equal(readMemoryPatch(malformed),null);
  assert.deepEqual(readMemoryPatch({current_goal:"quiz"}),edits);
});

test("AI quota accepts only consistent non-negative safe counters and valid reset timestamps", () => {
  const usage={limit:50,used:2,remaining:48,inputTokens:15,outputTokens:22,tokenReportedAttempts:2,resetsAt:"2026-12-26T00:00:00Z"};
  assert.deepEqual(readChatUsage({...usage,other:"ignored"}),usage);
  assert.deepEqual(readChatUsage({...usage,used:50,remaining:0}),{...usage,used:50,remaining:0});
  for(const malformed of [null,[],{}, {...usage,limit:0},{...usage,remaining:49},{...usage,used:-1},{...usage,inputTokens:"15"},{...usage,outputTokens:Infinity},{...usage,resetsAt:"invalid"},{...usage,tokenReportedAttempts:51}])assert.equal(readChatUsage(malformed),null);
});

test("weekly usage is a real cumulative snapshot, and no missing week is fabricated", () => {
  const daily={limit:50,used:2,remaining:48,inputTokens:15,outputTokens:22,tokenReportedAttempts:2,resetsAt:"2026-12-26T00:00:00Z"};
  const weekly={limit:350,used:17,remaining:333,inputTokens:150,outputTokens:220,tokenReportedAttempts:16,resetsAt:"2026-12-28T00:00:00Z"};
  assert.deepEqual(readChatUsage({...daily,weekly}),{...daily,weekly});
  assert.equal(readChatUsage(daily).weekly,undefined);
  for(const bad of [null,{}, {...weekly,limit:349,remaining:332},{...weekly,used:0,remaining:350},{...weekly,inputTokens:0},{...weekly,resetsAt:"2026-12-25T00:00:00Z"}])assert.equal(readChatUsage({...daily,weekly:bad}),null);
  assert.equal(usagePercentRemaining(daily),96);
  assert.equal(usagePercentRemaining(weekly),95);
  assert.equal(usagePercentRemaining({...weekly,remaining:1}),1);
  assert.equal(usagePercentRemaining({...weekly,remaining:0}),0);
});

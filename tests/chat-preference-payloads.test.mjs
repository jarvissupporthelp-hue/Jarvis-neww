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

test("token quota requires two consistent windows, includes pending reservations, and does not invent usage", () => {
  const daily={limit:250000,used:15000,remaining:234000,inputTokens:10000,outputTokens:5000,estimatedTokens:0,pendingTokens:1000,unclassifiedTokens:0,resetsAt:"2026-12-26T00:00:00Z"};
  const weekly={limit:1000000,used:100000,remaining:899000,inputTokens:70000,outputTokens:30000,estimatedTokens:5000,pendingTokens:1000,unclassifiedTokens:0,resetsAt:"2026-12-28T00:00:00Z"};
  const usage={...daily,weekly};
  assert.deepEqual(readChatUsage({...usage,other:"ignored"}),usage);
  for(const malformed of [null,[],{},daily,{...usage,limit:0},{...usage,remaining:1},{...usage,used:-1},{...usage,inputTokens:"15"},{...usage,outputTokens:Infinity},{...usage,resetsAt:"invalid"},{...usage,estimatedTokens:15001},{...usage,weekly:{...weekly,pendingTokens:0,remaining:900000}},{...usage,weekly:{...weekly,used:0,remaining:999000,inputTokens:0,outputTokens:0,estimatedTokens:0}}])assert.equal(readChatUsage(malformed),null);
  assert.equal(usagePercentRemaining(daily),93);
  assert.equal(usagePercentRemaining(weekly),89);
  assert.equal(usagePercentRemaining({...daily,remaining:1}),1);
  assert.equal(usagePercentRemaining({...daily,remaining:0}),0);
  // A provider can report more than the reservation: show actual usage and zero remaining.
  const over={...daily,used:260000,inputTokens:255000,pendingTokens:0,remaining:0};
  const overWeek={...weekly,used:280000,inputTokens:255000,outputTokens:25000,pendingTokens:0,remaining:720000};
  assert.deepEqual(readChatUsage({...over,weekly:overWeek}),{...over,weekly:overWeek});
});

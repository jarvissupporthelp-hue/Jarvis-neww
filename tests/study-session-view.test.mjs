import assert from "node:assert/strict";
import {test} from "node:test";
import {completionTimestamp,readVisibleSchedule,readRebalanceView,sessionChangeVisible,verifiesSessionCount,hasMoved} from "../lib/study-session-view.ts";
import {isConfirmedSessionList} from "../lib/study-schedule-payloads.ts";
const id="40000000-0000-4000-8000-000000000001",other="40000000-0000-4000-8000-000000000002";
const s={topicPosition:1,title:"TCP/IP",date:"2026-12-28",start:"17:00",end:"17:45"};
const review={topicPosition:null,title:"Mixed review",date:s.date,start:"18:00",end:"18:45"};
const prop={sessions:[s,review],unscheduled:[]};
const stored={confirmed:true,sessions:[{...s,id,completedAt:null,confidenceAfter:null},{...review,id:other,completedAt:null,confidenceAfter:null}],unscheduled:[]};
const stamp="2026-12-25T10:15:00.123456+04:00";
const move={id:other,title:review.title,oldDate:review.date,oldStart:"18:00:00",oldEnd:"18:45:00",date:review.date,start:"19:00",end:"19:45"};
test("protects confirmed and proposed study session rendering from invalid nested payloads",()=>{
 assert.deepEqual(readVisibleSchedule(prop),prop);assert.deepEqual(readVisibleSchedule(stored),stored);
 for(const bad of [null,{}, {sessions:null,unscheduled:[]},{...prop,sessions:[null]},{...prop,sessions:[s,s]},
 {...prop,sessions:[{...s,date:"2026-02-30"}]},{...prop,unscheduled:[{position:1,name:"TCP/IP",confidence:3}]},
 {...stored,sessions:[{...stored.sessions[0],completedAt:"done"}]},
 {...stored,sessions:[{...stored.sessions[0],confidenceAfter:5}]},{...stored,sessions:[stored.sessions[0],{...stored.sessions[1],id}]},
 {...stored,sessions:[]}])assert.equal(readVisibleSchedule(bad),null);
 assert.equal(completionTimestamp(stamp),true);assert.equal(completionTimestamp(null),false);
 assert.equal(isConfirmedSessionList([{id,topic_position:1,title:s.title,session_date:s.date,starts_at:"17:00:00",ends_at:"17:45:00",completed_at:stamp,confidence_after:4}]),true);
 assert.equal(isConfirmedSessionList([{id,topic_position:1,title:s.title,session_date:s.date,starts_at:s.start,ends_at:s.end,completed_at:null,confidence_after:4}]),false);
});
test("exact count, session identity, time and confidence must match the intended change",()=>{
 for(const ack of [null,{},1,{saved:0},{saved:1},{saved:"2"}])assert.equal(verifiesSessionCount(ack,2),false);
 assert.equal(verifiesSessionCount({saved:2},2),true);assert.equal(sessionChangeVisible(stored,{kind:"confirm",sessions:prop.sessions}),true);
 assert.equal(sessionChangeVisible(stored,{kind:"confirm",sessions:[{...s,start:"17:01"},review]}),false);
 const complete={...stored,sessions:[{...stored.sessions[0],completedAt:stamp,confidenceAfter:4},stored.sessions[1]]};
 assert.equal(sessionChangeVisible(complete,{kind:"complete",id,confidence:4,timestamp:"2026-12-25T06:15:00.123Z"}),true);
 assert.equal(sessionChangeVisible(complete,{kind:"complete",id,confidence:3}),false);
 assert.equal(sessionChangeVisible(stored,{kind:"complete",id,confidence:null}),false);
 assert.equal(sessionChangeVisible(complete,{kind:"complete",id:other,confidence:4}),false);
 assert.equal(sessionChangeVisible({...stored,sessions:[stored.sessions[0],{...stored.sessions[1],start:move.start,end:move.end}]},{kind:"rebalance",moves:[move]}),true);
 assert.equal(sessionChangeVisible(stored,{kind:"rebalance",moves:[move]}),false);
});
test("rebalance preview must refer to current unfinished sessions; reject stale or foreign IDs",()=>{
 assert.ok(readRebalanceView({moves:[move],unplaced:[]},stored));
 assert.equal(hasMoved(move),true);
 assert.equal(hasMoved({...move,start:"18:00",end:"18:45"}),false);
 for(const bad of [null,{moves:null,unplaced:[]},{moves:[move,move],unplaced:[]},
 {moves:[{...move,id:"40000000-0000-4000-8000-000000000003"}],unplaced:[]},{moves:[{...move,oldStart:"18:05"}],unplaced:[]}])assert.equal(readRebalanceView(bad,stored),null);
 assert.equal(readRebalanceView({moves:[move],unplaced:[]},{...stored,sessions:[stored.sessions[0],{...stored.sessions[1],completedAt:stamp}]}),null);
});

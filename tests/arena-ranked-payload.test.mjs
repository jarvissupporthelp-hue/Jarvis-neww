import assert from "node:assert/strict";
import test from "node:test";
import {readArenaSnapshot,readRankings,readRankedStart,readRankedResult,isRankedFinishedAt} from "../modules/arena/ranked-payload.ts";
const row={rank:1,alias:"Scholar ABCDEF0123",mine:true,xp:80};
const snapshot={totalXp:100,leaders:[row],canPlayRanked:true};
test("rankings accept real empty and tied SQL rows but reject malformed or private rows",()=>{
  assert.deepEqual(readArenaSnapshot(snapshot),snapshot);
  assert.deepEqual(readRankings({totalXp:0,leaders:[]}),{totalXp:0,leaders:[]});
  const tied={rank:1,alias:"Scholar 1234567890",mine:false,xp:80};
  const third={rank:3,alias:"Scholar 9876543210",mine:false,xp:75};
  assert.deepEqual(readRankings({...snapshot,leaders:[row,tied,third]}).leaders,[row,tied,third]);
  assert.deepEqual(readRankings({...snapshot,leaders:[{...row,email:"private@example.invalid"}]}).leaders,[row]);
  for(const invalid of [null,{...snapshot,leaders:null},{...snapshot,leaders:[null]},{...snapshot,totalXp:-1},{...snapshot,leaders:[{...row,alias:"Real name"}]},{...snapshot,leaders:[row,row]},{...snapshot,leaders:[{...row,xp:101}]},{...snapshot,leaders:[row,{...third,rank:2,xp:90}]},{...snapshot,canPlayRanked:null}]) assert.equal(readArenaSnapshot(invalid),null);
});
test("only actual ranked run IDs and confirmed clear/XP results are accepted",()=>{
  const sessionId="20000000-0000-4000-8000-000000000001";
  assert.deepEqual(readRankedStart({sessionId}),{sessionId});
  for(const value of [null,{}, {sessionId:7},{sessionId:"bad"}]) assert.equal(readRankedStart(value),null);
  for(const xp of [0,80,100,125,150]) assert.deepEqual(readRankedResult({score:1000,xp}),{score:1000,xp});
  for(const value of [null,{}, {score:1000,xp:null},{score:1000,xp:151},{score:1000,xp:0.5},{score:900,xp:80}]) assert.equal(readRankedResult(value),null);
  assert.equal(isRankedFinishedAt(null),true);
  assert.equal(isRankedFinishedAt("2026-12-25T00:00:00+00:00"),true);
  assert.equal(isRankedFinishedAt("not finished"),false);
});

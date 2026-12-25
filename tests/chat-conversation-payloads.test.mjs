import test from "node:test";import assert from "node:assert/strict";
import {readThreads,readTurnHistory,confirmedThread,confirmedTurn,matchingConversationId} from "../lib/chat-conversation-payloads.ts";
const a="20000000-0000-4000-8000-000000000001",b="20000000-0000-4000-8000-000000000002",t="20000000-0000-4000-8000-000000000003";
test("chat catalog and mutations reject malformed rows, duplicate and wrong record IDs",()=>{
 const existing=[{id:a,title:"First"},{id:b,title:"Second"}];
 assert.deepEqual(readThreads(existing),existing);
 for(const bad of [null,{},[null],[{id:a,title:null}],[existing[0],existing[0]],[{id:"bad",title:"Title"}]])assert.equal(readThreads(bad),null);
 assert.equal(confirmedThread({id:b,title:"Renamed"},"Renamed",a,existing),null);
 assert.equal(confirmedThread({id:a,title:"Other"},"Renamed",a,existing),null);
 assert.deepEqual(confirmedThread({id:a,title:"Renamed"},"Renamed",a,existing),{id:a,title:"Renamed"});
 assert.equal(confirmedThread({id:b,title:"New conversation"},"New conversation",undefined,existing),null);
 assert.equal(matchingConversationId(b,a),false);
 assert.deepEqual(confirmedThread({id:t,title:"New conversation"},"New conversation",undefined,existing),{id:t,title:"New conversation"});
});
test("messages must belong to the selected conversation and responses confirm the question",()=>{
 const turn={id:t,prompt:"Question",answer:"Answer"},row={...turn,conversation_id:a};
 assert.deepEqual(readTurnHistory([row],a),[turn]);
 for(const bad of [null,[null],[{...row,conversation_id:b}],[{...row,answer:null}],[row,row]])assert.equal(readTurnHistory(bad,a),null);
 assert.equal(confirmedTurn(turn,"Wrong"),null);assert.equal(confirmedTurn(turn,"Question",[turn]),null);
 assert.equal(confirmedTurn(turn,"Question",[],"Wrong"),null);
 assert.deepEqual(confirmedTurn(turn,"Question",[],"Answer"),turn);
});


test("existing saved replies hide the reserved title metadata without editing persisted turns",()=>{
 const cid="20000000-0000-4000-8000-000000000001";
 const row={id:"30000000-0000-4000-8000-000000000001",conversation_id:cid,prompt:"how does birds hly",answer:"<jarviss-title>Bird flight mechanics</jarviss-title> Birds fly by generating lift."};
 assert.deepEqual(readTurnHistory([row],cid),[{id:row.id,prompt:row.prompt,answer:"Birds fly by generating lift."}]);
 assert.match(row.answer,/<jarviss-title>/);
 assert.equal(confirmedTurn(row,row.prompt,[],row.answer)?.answer,row.answer);
});

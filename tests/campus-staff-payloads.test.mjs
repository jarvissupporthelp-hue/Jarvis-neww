import assert from "node:assert/strict";
import test from "node:test";
import {readStaffSnapshot,confirmsStaffUpdate} from "../modules/campus/staff-payloads.ts";
const resource={id:"A-101",title:"Networks",kind:"room",capacity:6,building:"Main",floor:1,position:0,accessible:true,features:["projector"],opens:480,closes:1200};
const loanId="20000000-0000-4000-8000-000000000001",owner="10000000-0000-4000-8000-000000000001",time="2027-01-08T08:00:00.000Z";
const loan={id:loanId,resourceId:"book-1",dueAt:time,renewals:0,returnedAt:null};
const data={staff:true,resources:[resource],loans:[loan]};
test("staff directory accepts actual rows and rejects crash-prone malformed data",()=>{
  assert.deepEqual(readStaffSnapshot(data),data);
  assert.deepEqual(readStaffSnapshot({staff:false,resources:[],loans:[]}),{staff:false,resources:[],loans:[]});
  for(const malformed of [null,{...data,staff:"true"},{...data,resources:[null]},{...data,resources:[{...resource,features:null}]},{...data,resources:[resource,resource]},{...data,loans:[null]},{...data,loans:[{...loan,dueAt:"invalid"}]},{...data,loans:[loan,loan]}]) assert.equal(readStaffSnapshot(malformed),null);
});
test("staff acknowledgements must identify the actual action and saved record",()=>{
  const ret={action:"return",id:loanId};
  assert.equal(confirmsStaffUpdate({ok:true,...ret,returnedAt:time},ret),true);
  assert.equal(confirmsStaffUpdate({ok:true},ret),false);
  assert.equal(confirmsStaffUpdate({ok:true,...ret,returnedAt:null},ret),false);
  const cat={action:"resource",id:resource.id,kind:resource.kind,title:" Networks "};
  assert.equal(confirmsStaffUpdate({ok:true,...cat,title:"Networks"},cat),true);
  assert.equal(confirmsStaffUpdate({ok:true,...cat,title:"Wrong"},cat),false);
  const borrow={action:"staff-borrow",id:"book-1",borrower:owner};
  const saved={ok:true,action:"staff-borrow",id:loanId,resourceId:"book-1",ownerId:owner,dueAt:time};
  assert.equal(confirmsStaffUpdate(saved,borrow),true);
  assert.equal(confirmsStaffUpdate({...saved,resourceId:"book-2"},borrow),false);
});

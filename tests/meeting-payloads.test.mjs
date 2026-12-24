import assert from "node:assert/strict";
import test from "node:test";
import {readMeetingData,confirmsMeetingAck,confirmsMeetingAction,meetingStart,meetingDateBounds} from "../modules/campus/meeting-payloads.ts";

const student="10000000-0000-4000-8000-000000000001",lecturer="10000000-0000-4000-8000-000000000002",id="20000000-0000-4000-8000-000000000001",friend="10000000-0000-4000-8000-000000000006";
const base={viewer:student,role:"student",people:[{id:lecturer,name:"Lecturer",role:"lecturer"}],meetings:[]};
const meeting={id,studentId:student,lecturerId:lecturer,topic:"Topic",agenda:"Agenda",startAt:"2026-12-26T05:00:00.000Z",durationMinutes:80,status:"pending",response:"",participants:[friend]};
const after={...base,meetings:[meeting]};
test("meeting responses validate directory, dates and history rather than crash or show false empty",()=>{
 assert.equal(readMeetingData(base),base);
 assert.equal(readMeetingData(after),after);
 for(const invalid of [null,{}, {...base,people:[null]},{...base,meetings:null},{...after,meetings:[{...meeting,startAt:"2026-02-30T05:00:00Z"}]},
  {...after,meetings:[{...meeting,durationMinutes:-5}]},{...after,meetings:[meeting,meeting]}])
  assert.equal(readMeetingData(invalid),null);
});
test("meeting actions require acknowledgement and matching change in refreshed data",()=>{
 assert.equal(confirmsMeetingAck({}),false);assert.equal(confirmsMeetingAck({ok:true}),true);
 const request={action:"request",lecturerId:lecturer,topic:" Topic ",agenda:"Agenda",startAt:meeting.startAt,participants:[friend]};
 assert.equal(confirmsMeetingAction(base,base,request),false);
 assert.equal(confirmsMeetingAction(base,after,request),true);
 assert.equal(confirmsMeetingAction(after,after,request),false);
 assert.equal(confirmsMeetingAction(base,{...after,meetings:[{...meeting,participants:[]}]},request),false);
 assert.equal(confirmsMeetingAction(after,after,{action:"cancel",id}),false);
 assert.equal(confirmsMeetingAction(after,{...after,meetings:[{...meeting,status:"cancelled"}]},{action:"cancel",id}),true);
 const staff={...after,viewer:lecturer,role:"lecturer"};
 assert.equal(confirmsMeetingAction(staff,{...staff,meetings:[{...meeting,status:"accepted",response:"Room 1"}]},{action:"accept",id,response:" Room 1 "}),true);
 assert.equal(confirmsMeetingAction(staff,{...staff,meetings:[{...meeting,status:"accepted",response:"Room 2"}]},{action:"accept",id,response:"Room 1"}),false);
});
test("meeting dates use Yerevan calendar and enforce future lesson periods within 90 days",()=>{
 const now=Date.parse("2026-12-24T21:00:00Z");
 assert.deepEqual(meetingDateBounds(now),{min:"2026-12-25",max:"2027-03-25"});
 assert.equal(meetingStart("2026-12-25","09:00",now),"2026-12-25T05:00:00.000Z");
 for(const [day,time] of [["2026-12-24","09:00"],["2027-04-01","09:00"],["2027-02-30","09:00"],["2026-12-25","09:01"],["","09:00"]])
  assert.equal(meetingStart(day,time,now),null);
});

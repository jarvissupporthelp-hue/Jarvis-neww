import test from "node:test";
import assert from "node:assert/strict";
import { isDashboardPayload, isDeadlinePayload, isTimetablePayload, isAdminPayload } from "../lib/workspace-payloads.ts";

const lesson = {id:"lesson",course:"Networks",lesson_date:"2026-12-24",starts_at:"10:00:00",ends_at:"11:30:00",room:"204"};
const dashboard = {name:"Test student",date:"2026-12-24",today:[lesson],next:lesson,
  courses:[{id:"course",name:"Networks",code:"NET",semester:"Fall"}],studyProgress:[]};

test("dashboard accepts legitimate empty or populated data, not partial JSON or impossible dates", () => {
  assert.equal(isDashboardPayload(dashboard), true);
  assert.equal(isDashboardPayload({...dashboard,today:[],next:null,courses:[]}),true);
  for (const invalid of [null, [], {}, {...dashboard,today:null}, {...dashboard,next:{}}, {...dashboard,date:"2026-02-30"},
    {...dashboard,courses:[{id:"course"}]}, {...dashboard,today:[{...lesson,starts_at:null}]},
    {...dashboard,studyProgress:[{id:"plan",course_name:"Networks",exam_date:"2026-12-30",scheduled:"2",completed:1}]}]) {
    assert.equal(isDashboardPayload(invalid),false,JSON.stringify(invalid));
  }
});

test("optional assignment deadlines distinguish an empty list from malformed or unavailable data", () => {
  const deadline={id:"assignment",offering_id:"course",title:"Lab",brief:"Complete lab",due_on:"2026-12-29",due_at:"15:00:00",offering:{course:{name:"Networks"}}};
  assert.equal(isDeadlinePayload([]),true);
  assert.equal(isDeadlinePayload([deadline]),true);
  assert.equal(isDeadlinePayload(null),false);
  assert.equal(isDeadlinePayload([{...deadline,offering:null}]),false);
  assert.equal(isDeadlinePayload([{...deadline,due_on:"2026-02-30"}]),false);
});

test("timetable payload requires actual lesson rows, not an object or missing course metadata", () => {
  const full={...lesson,offering_id:"course",lecturer_id:"teacher",student_group:"IMA",lecturer:"Teacher"};
  assert.equal(isTimetablePayload([]),true);
  assert.equal(isTimetablePayload([full]),true);
  assert.equal(isTimetablePayload(null),false);
  assert.equal(isTimetablePayload({lessons:[]}),false);
  assert.equal(isTimetablePayload([lesson]),false);
});

test("admin workspace requires each catalog and well-formed rows", () => {
  const value={users:[],groups:[],programs:[],semesters:[],courses:[],offerings:[],assignments:[],audit:[]};
  assert.equal(isAdminPayload(value),true);
  assert.equal(isAdminPayload({...value,users:[{id:"1",display_name:"Test",email:"fixture@example.invalid",role:"student",status:"active",student_group_id:null}]}),true);
  assert.equal(isAdminPayload(null),false);
  assert.equal(isAdminPayload({actor:"admin"}),false);
  assert.equal(isAdminPayload({...value,users:[null]}),false);
  assert.equal(isAdminPayload({...value,semesters:[{id:"1",name:"Term",code:"FALL",starts_on:"2026-02-30",ends_on:"2027-01-31"}]}),false);
});

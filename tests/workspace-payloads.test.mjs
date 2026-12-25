import test from "node:test";
import assert from "node:assert/strict";
import { isDashboardPayload, isDeadlinePayload, isTimetablePayload, isAdminPayload, readAdminWorkspace, adminChangeId, adminChangeVisible } from "../lib/workspace-payloads.ts";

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

test("administration validates the signed-in actor, row IDs and account states", () => {
  const actor="10000000-0000-4000-8000-000000000003";
  const user={id:actor,display_name:"Fixture",email:"fixture@example.invalid",role:"admin",status:"active",student_group_id:null};
  const snapshot={actor,users:[user],groups:[],programs:[],semesters:[],courses:[],offerings:[],assignments:[],audit:[]};
  assert.deepEqual(readAdminWorkspace(snapshot,actor),snapshot);
  for(const invalid of [null,{...snapshot,actor:"unknown"},{...snapshot,users:[user,user]},{...snapshot,users:[{...user,status:"unknown"}]},{...snapshot,users:[null]}])assert.equal(readAdminWorkspace(invalid),null);
  assert.equal(readAdminWorkspace(snapshot,"10000000-0000-4000-8000-000000000001"),null);
});

test("admin writes require the precise record ID and the refreshed state to verify the change", () => {
  const actor="10000000-0000-4000-8000-000000000003",id="20000000-0000-4000-8000-000000000001",group="20000000-0000-4000-8000-000000000002",program="20000000-0000-4000-8000-000000000003",semester="20000000-0000-4000-8000-000000000004",offering="20000000-0000-4000-8000-000000000005";
  const snapshot={actor,users:[{id:actor,display_name:"Fixture",email:"fixture@example.invalid",role:"student",status:"active",student_group_id:group}],
    courses:[{id,name:"Networks",code:"NET"}],groups:[{id:group,name:"IMA",code:"IMA",program_id:program,academic_year:3}],programs:[{id:program,name:"IMA"}],semesters:[{id:semester,name:"Spring",code:"SP",starts_on:"2027-01-01",ends_on:"2027-06-30"}],offerings:[{id:offering,label:"Networks / IMA / SP"}],assignments:[{user_id:actor,offering_id:offering}],audit:[]};
  assert.equal(adminChangeId({id},"course",{id}),id);
  assert.equal(adminChangeId({id:group},"course",{id}),null);
  assert.equal(adminChangeId({id:"wrong"},"course",{id:""}),null);
  assert.equal(adminChangeId({id},"course",{id:""}),id);
  assert.equal(adminChangeId({id},"course",{id:""},snapshot),null);
  assert.equal(adminChangeId({id:group},"user_role",{id:actor}),null);
  assert.equal(adminChangeVisible(snapshot,"course",{name:" Networks ",code:"net"},id),true);
  assert.equal(adminChangeVisible(snapshot,"course",{name:"Other",code:"NET"},id),false);
  assert.equal(adminChangeVisible(snapshot,"group",{name:"IMA",code:"ima",programId:program,year:"3"},group),true);
  assert.equal(adminChangeVisible(snapshot,"group",{name:"IMA",code:"ima",programId:program,year:"2"},group),false);
  assert.equal(adminChangeVisible(snapshot,"user_role",{role:"student",expectedStatus:"active",groupId:group},actor),true);
  assert.equal(adminChangeVisible(snapshot,"user_status",{status:"disabled",expectedRole:"student"},actor),false);
  assert.equal(adminChangeVisible(snapshot,"assign",{offeringId:offering},actor),true);
  assert.equal(adminChangeVisible(snapshot,"unassign",{offeringId:offering},actor),false);
  assert.equal(adminChangeVisible(snapshot,"user_group",{groupId:group},actor),true);
  assert.equal(adminChangeVisible(snapshot,"offering",{courseId:id,semesterId:semester,groupId:group},offering),true);
});

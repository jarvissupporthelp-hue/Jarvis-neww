import assert from "node:assert/strict";
import test from "node:test";
import {readPortalCourses,readPortalAssignments,readPortalSnapshot} from "../modules/academics/portal-types.ts";
const id="20000000-0000-4000-8000-000000000001",other="20000000-0000-4000-8000-000000000002";
const course={id,course:{code:"NET",name:"Networking"},semester:{name:"Semester 1"},group:null};
const assignment={id:other,offering_id:id,title:"Exercise",brief:"Solve",due_on:"2027-01-15",due_at:"09:00:00.123456"};
test("portal course payloads reject malformed nested rows, duplicates and wrong details",()=>{
 assert.deepEqual(readPortalCourses([]),[]);
 assert.deepEqual(readPortalCourses([course],id),[course]);
 for(const invalid of [null,{},[null],[{...course,course:null}],[{...course,semester:null}],[course,course]])assert.equal(readPortalCourses(invalid),null);
 assert.equal(readPortalCourses([course],other),null);
 assert.equal(readPortalSnapshot({role:"student",courses:[],assignments:null},id),null);
});
test("portal preserves valid courses and marks malformed or unscoped assignments unavailable",()=>{
 assert.deepEqual(readPortalAssignments([assignment],[course]),[assignment]);
 assert.deepEqual(readPortalAssignments([],[course]),[]);
 for(const invalid of [null,[null],[{...assignment,due_at:null}],[{...assignment,due_on:"2027-02-30"}],[{...assignment,offering_id:other}],[assignment,assignment]])assert.equal(readPortalAssignments(invalid,[course]),null);
 assert.deepEqual(readPortalSnapshot({role:"student",courses:[course],assignments:[null]},id),{role:"student",courses:[course],assignments:null});
 assert.equal(readPortalSnapshot({role:"admin",courses:[course],assignments:[assignment]}).assignments,null);
});

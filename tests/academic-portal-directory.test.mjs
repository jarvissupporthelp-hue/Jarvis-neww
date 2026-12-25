import assert from "node:assert/strict";
import test from "node:test";
import {assignmentDateTime,filterPortalCourses,filterPortalAssignments} from "../modules/academics/portal-directory.ts";
const course=(id,name,code,semester,group)=>({id,course:{name,code},semester:{name:semester},group:group?{name:group}:null});
const courses=[course("a","Réseaux informatiques","NET","Semester 1","IMA 3"),course("b","Algorithms","ALG","Semester 2","IMA 2"),course("c","Networks","NET2","Semester 1",null)];
const due=(id,offering_id,title,due_on,due_at,brief="Instructions")=>({id,offering_id,title,brief,due_on,due_at});
const assignments=[due("1","a","Tomorrow","2026-12-26","12:00"),due("2","b","Now","2026-12-25","11:15:00"),due("3","a","Earlier","2026-12-25","10:59:00","Subnets"),due("4","b","Oldest","2026-12-20","09:00"),due("outside","foreign","Secret","2026-12-26","09:00")];
const now=Date.parse("2026-12-25T07:15:00Z");
test("course search is accent-insensitive, multiword, combined with exact semester and group",()=>{
 assert.deepEqual(filterPortalCourses(courses,"reseaux IMA","Semester 1","IMA 3","en").map(c=>c.id),["a"]);
 assert.deepEqual(filterPortalCourses(courses,"net","Semester 1","","en").map(c=>c.id),["c","a"]);
 assert.deepEqual(filterPortalCourses(courses,"","Semester 2","IMA 3","en"),[]);
 assert.deepEqual(filterPortalCourses(courses,"","","","en").map(c=>c.id),["b","c","a"]);
});
test("timeline classifies actual Yerevan deadlines, sorts future ascending and past descending, and excludes foreign offerings",()=>{
 assert.equal(assignmentDateTime(assignments[0]),"2026-12-26T12:00:00+04:00");
 const result=filterPortalAssignments(assignments,courses,"","","all",now);
 assert.deepEqual(result.upcoming.map(a=>a.id),["2","1"]);assert.deepEqual(result.past.map(a=>a.id),["3","4"]);
 assert.deepEqual(filterPortalAssignments(assignments,courses,"subnets reseaux","a","past",now).past.map(a=>a.id),["3"]);
 assert.deepEqual(filterPortalAssignments(assignments,courses,"","b","upcoming",now).upcoming.map(a=>a.id),["2"]);
 assert.equal(filterPortalAssignments(assignments,courses,"Secret","","all",now).upcoming.length,0);
});

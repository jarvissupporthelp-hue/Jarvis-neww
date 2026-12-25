import test from "node:test";
import assert from "node:assert/strict";
import {adminCounts,sortAdminUsers,pageSlice,auditActionKey,auditActionLabel,auditRecordNames,filterAudit} from "../lib/admin-console.ts";
const users=[{id:"u1",display_name:"Zoë",email:"z@example.test",role:"student",status:"active",student_group_id:"g"},{id:"u2",display_name:"Alex",email:"a@example.test",role:"admin",status:"active",student_group_id:null},{id:"u3",display_name:"Élodie",email:"e@example.test",role:"lecturer",status:"disabled",student_group_id:null},{id:"u4",display_name:"Anna",email:"anna@example.test",role:"student",status:"pending",student_group_id:"g"}];
const data={users,groups:[{id:"g",name:"IMA 3",code:"IMA3"}],courses:[{id:"c",name:"Networks",code:"NET"}],semesters:[],offerings:[{id:"o",label:"Networks / IMA3 / S1"}],audit:[{id:"a",action:"user_role:student/active -> lecturer/active",actor_id:"u2",resource_id:"u3",created_at:"2026-12-25T05:00:00Z"},{id:"b",action:"library add \u00b7 Fixture",actor_id:"u3",resource_id:"c",created_at:"2026-12-23T05:00:00Z"}]};
test("console stats, sorting and pagination use only real records",()=>{
 assert.deepEqual(adminCounts(users),{total:4,active:2,pending:1,disabled:1,student:2,lecturer:1,admin:1});
 assert.deepEqual(sortAdminUsers(users,data.groups,"name",false,"en").map(x=>x.id),["u2","u4","u3","u1"]);
 assert.deepEqual(sortAdminUsers(users,data.groups,"name",true,"en").map(x=>x.id),["u1","u3","u4","u2"]);
 assert.deepEqual(users.map(x=>x.id),["u1","u2","u3","u4"]);
 assert.deepEqual(pageSlice(users,20,3),{items:[users[3]],page:1,pages:2,from:4,to:4});
 assert.deepEqual(pageSlice([],0,25),{items:[],page:0,pages:1,from:0,to:0});
});
test("audit filters resolve actor and target without inventing data or dropping unknown IDs",()=>{
 assert.equal(auditActionKey(data.audit[0].action),"user_role");
 assert.equal(auditActionKey(data.audit[1].action),"library add");
 assert.equal(auditActionLabel(data.audit[0].action),"Role changed");
 assert.equal(auditRecordNames(data).get("c"),"Networks (NET)");
 assert.deepEqual(filterAudit(data,"elodie","","").map(x=>x.id),["a","b"]);
 assert.deepEqual(filterAudit(data,"Networks","library add","u3").map(x=>x.id),["b"]);
 assert.deepEqual(filterAudit(data,"","user_role","u3"),[]);
 assert.deepEqual(filterAudit(data,"","","",false).map(x=>x.id),["b","a"]);
});

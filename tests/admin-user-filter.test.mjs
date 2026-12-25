import test from "node:test";
import assert from "node:assert/strict";
import { filterAdminUsers } from "../lib/admin-user-filter.ts";
const people=[
  {id:"1",display_name:"Alex Morgan",email:"alex@example.invalid",role:"student",status:"active",student_group_id:"g1"},
  {id:"2",display_name:"Élodie Laurent",email:"elodie.laurent@example.invalid",role:"lecturer",status:"disabled",student_group_id:null},
  {id:"3",display_name:"Admin User",email:"admin@example.invalid",role:"admin",status:"active",student_group_id:null},
  {id:"4",display_name:"Անի Մանուկյան",email:"ani@example.invalid",role:"student",status:"pending",student_group_id:"g2"},
  {id:"5",display_name:"Disabled Student",email:"d@example.invalid",role:"student",status:"disabled",student_group_id:"g1"},
];
const search=(overrides={})=>filterAdminUsers(people,{query:"",role:"all",status:"all",group:"",...overrides}).map(u=>u.id);
test("each role and status filter is exact, and filters compose",()=>{
 assert.deepEqual(search({role:"student"}),["1","4","5"]);
 assert.deepEqual(search({role:"lecturer"}),["2"]);
 assert.deepEqual(search({role:"admin"}),["3"]);
 assert.deepEqual(search({status:"active"}),["1","3"]);
 assert.deepEqual(search({status:"disabled"}),["2","5"]);
 assert.deepEqual(search({status:"pending"}),["4"]);
 assert.deepEqual(search({role:"student",status:"disabled",group:"g1"}),["5"]);
 assert.deepEqual(search({role:"lecturer",status:"active"}),[]);
});
test("as-typed search matches names and email fragments, accents and whitespace without submitting",()=>{
 assert.deepEqual(search({query:"a"}),["1","2","3","4","5"]);
 assert.deepEqual(search({query:"Ale"}),["1"]);
 assert.deepEqual(search({query:"  LAURENT  elodie  "}),["2"]);
 assert.deepEqual(search({query:"ÉLODIE"}),["2"]);
 assert.deepEqual(search({query:"Մանուկ"}),["4"]);
 assert.deepEqual(search({query:"example",role:"admin",status:"active"}),["3"]);
 assert.deepEqual(search({query:"nothing matches"}),[]);
 assert.deepEqual(search(),["1","2","3","4","5"]);
});

import assert from "node:assert/strict";
import test from "node:test";
import { decodePrivatePdf,isAssignment,isOffering,isRemoval,isTeachingProfile } from "../lib/lecturer-payloads.ts";
const id="20000000-0000-4000-8000-000000000001";
const other="20000000-0000-4000-8000-000000000002";

test("lecturer course records and write acknowledgements must match their expected identifiers",()=>{
  const offering={id,course:{name:"Networks",code:"NET"},group:{name:"IMA"},semester:{name:"1"}};
  const assignment={id,offering_id:id,title:"A",brief:"B",due_on:"2026-12-29",due_at:"23:59:00"};
  const profile={offering_id:id,professor_name:"",course_plan:"",teaching_style:"",explanation_preferences:"",assessment_style:"",course_rules:""};
  assert.ok(isOffering(offering,id));
  assert.ok(!isOffering({...offering,group:null},id));
  assert.ok(!isOffering(offering,other));
  assert.ok(isAssignment(assignment,id,id));
  assert.ok(!isAssignment(assignment,id,other));
  assert.ok(!isAssignment({...assignment,due_at:null},id));
  assert.ok(isTeachingProfile(profile,id));
  assert.ok(!isTeachingProfile({...profile,course_plan:null},id));
  assert.ok(!isTeachingProfile(profile,other));
  assert.ok(isRemoval([{id}],id));
  assert.ok(!isRemoval([{id:other}],id));
  assert.ok(!isRemoval([{id},{id}],id));
});

test("private PDF decoding accepts PostgreSQL line wrapping but rejects corrupted or oversized content",()=>{
  const bytes=Buffer.from("%PDF-1.5\n"+"x".repeat(120)+"\n%%EOF\n");
  const encoded=bytes.toString("base64");
  const wrapped=encoded.match(/.{1,76}/g).join("\n");
  assert.deepEqual(Buffer.from(decodePrivatePdf(wrapped)),bytes);
  for (const invalid of [null,{},encoded+"!",encoded.slice(0,-2),"AAAA",Buffer.from("%PDF-1.5\nno EOF").toString("base64"),
    Buffer.from("%PDF-1.5\n"+"x".repeat(4*1024*1024)+"\n%%EOF").toString("base64")]) {
    assert.equal(decodePrivatePdf(invalid),null);
  }
});

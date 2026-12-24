import assert from "node:assert/strict";
import test from "node:test";
import { hasPdfMarkers } from "../lib/course-resources.ts";

test("requires both PDF markers, including the final EOF", () => {
  const encode = (value) => new TextEncoder().encode(value);
  assert.equal(hasPdfMarkers(encode("%PDF-1.7\r\nbody\r\n%%EOF\n")), true);
  for (const text of ["text", "%PDF-1.7\ntruncated", "text\n%%EOF", "%PDF-1.7\n%%EOF\n<script>"]) {
    assert.equal(hasPdfMarkers(encode(text)), false);
  }
});

import { readResourceOfferings, readCourseResources, confirmsCoursePublication, isIndexStatus } from "../lib/course-resources.ts";
const offeringId="20000000-0000-4000-8000-000000000001";
const pdfId="20000000-0000-4000-8000-000000000002";
const course={id:offeringId,course:{name:"Networks"},group:{name:"IMA"},semester:{name:"Semester 1"}};
const pdf={id:pdfId,offering_id:offeringId,title:"Routing",filename:"notes.pdf",size_bytes:64,index_status:"pending"};
test("resource lists preserve valid empty data while rejecting malformed or cross-course rows",()=>{
  assert.deepEqual(readResourceOfferings([]),[]);
  assert.deepEqual(readResourceOfferings([course]),[course]);
  for(const value of [null,[null],[{...course,course:null}],[course,course]]) assert.equal(readResourceOfferings(value),null);
  assert.deepEqual(readCourseResources([],offeringId),[]);
  assert.deepEqual(readCourseResources([pdf],offeringId),[pdf]);
  for(const value of [null,[null],[{...pdf,offering_id:pdfId}],[{...pdf,size_bytes:0}],[{...pdf,index_status:"invalid"}],[pdf,pdf]]) assert.equal(readCourseResources(value,offeringId),null);
});
test("publication confirmation must match the submitted PDF and course",()=>{
  const expected={id:pdfId,offeringId,title:" Routing ",filename:"notes.pdf",size:64};
  assert.equal(confirmsCoursePublication(pdf,expected),true);
  for(const value of [null,{...pdf,id:offeringId},{...pdf,title:"Other"},{...pdf,filename:"wrong.pdf"},{...pdf,size_bytes:65}]) assert.equal(confirmsCoursePublication(value,expected),false);
  assert.equal(isIndexStatus("indexed"),true);
  assert.equal(isIndexStatus(null),false);
});

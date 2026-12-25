import assert from "node:assert/strict";
import {test} from "node:test";
import {confirmsStudyPlanDraft, isSavedPlanList, isStudyPlanCourseList, savedDraftState} from "../lib/study-plan-payloads.ts";
const id="20000000-0000-4000-8000-000000000001", offeringId="20000000-0000-4000-8000-000000000002", session="20000000-0000-4000-8000-000000000003";
const draft={id,offeringId,course:"Networks",examDate:"2027-01-03",target:"Réviser",minutes:45,start:"17:00",end:"24:00",studyDays:[4,1],topics:[{name:"TCP/IP",confidence:3}]};
const plan={id,offering_id:offeringId,course_name:"Renamed Networks",exam_date:draft.examDate,target_outcome:draft.target,session_minutes:45,study_start:"17:00:00",study_end:"24:00:00",study_days:[1,4],study_plan_topics:[{position:1,...draft.topics[0]}],study_sessions:[{id:session,completed_at:"2027-01-01T12:00:00.123456+04:00"}]};
test("accepts saved plan database shapes and validates each course and nested row",()=>{
 assert.equal(isStudyPlanCourseList([{id:offeringId,name:"Networks",code:"NET",semester:"2026-1"}]),true);
 for(const v of [null,[null],[{id:offeringId,name:"",code:"NET",semester:"2026-1"}]])assert.equal(isStudyPlanCourseList(v),false);
 assert.equal(isSavedPlanList([]),true);assert.equal(isSavedPlanList([plan]),true);
 for(const v of [null,{},[null],[plan,plan],...[
  {exam_date:"2027-02-30"},{offering_id:null},{study_days:[1,1]},{study_end:"17:30:00"},{study_plan_topics:null},{study_plan_topics:[null]},
  {study_plan_topics:[{...plan.study_plan_topics[0],confidence:6}]},{study_sessions:null},{study_sessions:[{id:session,completed_at:"not a date"}]},
  {study_sessions:[plan.study_sessions[0],plan.study_sessions[0]]}
 ].map(p=>[{...plan,...p}])])assert.equal(isSavedPlanList(v),false);
});
test("requires targeted UUID acknowledgement and actual persisted draft fields",()=>{
 assert.equal(confirmsStudyPlanDraft(id,draft.id),true);for(const v of [null,true,offeringId,{id}])assert.equal(confirmsStudyPlanDraft(v,draft.id),false);
 assert.equal(savedDraftState([plan],draft),"match");
 assert.equal(savedDraftState([],draft),"missing");
 for(const p of [{offering_id:session},{target_outcome:"Other goal"},{study_start:"17:01:00"},{study_days:[1,2]},
 {study_plan_topics:[{position:1,name:"TCP/IP",confidence:4}]}])assert.equal(savedDraftState([{...plan,...p}],draft),"different");
});

import test from "node:test";
import assert from "node:assert/strict";
import { postings } from "../modules/career/catalog.ts";
import { matchesOpportunity } from "../modules/career/directory.ts";
import { matchesSavedPlan, orderedSavedPlans, studyPlanCounts } from "../lib/study-plan-directory.ts";
const filters={query:"",type:"",location:"",skill:"",deadline:"",boardOnly:false};

test("opportunity directory combines live keyword, canonical skill, location, type, deadline and personal board filters",()=>{
 const job=postings[0];
 assert.equal(matchesOpportunity(job,{...filters,query:"frontend JAVASCRIPT"},false),true);
 assert.equal(matchesOpportunity(job,{...filters,skill:"JavaScript",location:"Yerevan",type:"Job",deadline:job.deadline},false),true);
 for(const patch of [{query:"frontend python"},{location:"Remote"},{type:"Internship"},{skill:"SQL"},{deadline:"2026-01-01"},{boardOnly:true}]){
  assert.equal(matchesOpportunity(job,{...filters,...patch},false),false);
 }
 assert.equal(matchesOpportunity(job,{...filters,boardOnly:true},true),true);
});
const plan=(name,date,sessions=[],topics=[{name:"Algorithms",confidence:2,position:1}])=>({course_name:name,exam_date:date,target_outcome:"Practice",study_sessions:sessions,study_plan_topics:topics});
test("saved plans use local date, course, goal and topic search, keep source order intact",()=>{
 const today="2026-12-25";
 const past=plan("Old","2026-12-24");
 const future=plan("French","2027-01-04",[{completed_at:null}],[{name:"Révision"}]);
 const current=plan("Computing",today,[{completed_at:"2026-12-24T10:00:00Z"}]);
 const input=[past,future,current];
 assert.deepEqual(orderedSavedPlans(input,today),[current,future,past]);
 assert.deepEqual(input,[past,future,current]);
 assert.equal(matchesSavedPlan(future,"french revision","upcoming",today),true);
 assert.equal(matchesSavedPlan(current,"algorithms practice","upcoming",today),true);
 assert.equal(matchesSavedPlan(past,"","past",today),true);
 assert.equal(matchesSavedPlan(current,"","draft",today),false);
 assert.equal(matchesSavedPlan(past,"","draft",today),true);
 assert.equal(matchesSavedPlan(future,"","past",today),false);
 assert.deepEqual(studyPlanCounts(input,today),{plans:3,upcoming:2,sessions:2,completed:1});
});

import assert from "node:assert/strict";
import test from "node:test";
import { newProfile, applicationStage } from "../modules/career/rules.ts";
import { confirmsCareerReview, confirmsCareerSave, isCareerProfile, readCareerSnapshot } from "../modules/career/payloads.ts";

test("Career rejects malformed snapshots rather than rendering empty private data", () => {
  const p = newProfile();
  assert.equal(isCareerProfile(p),true);
  assert.deepEqual(readCareerSnapshot({role:"student",profile:p,completed:[]}),{role:"student",profile:p,completed:[]});
  assert.deepEqual(readCareerSnapshot({role:"staff",review:[]}),{role:"staff",review:[]});
  for(const bad of [null, {}, {role:"student",profile:null,completed:[]},{role:"student",profile:{...p,projects:[null]},completed:[]},
    {role:"student",profile:{...p,cv:{}},completed:[]},{role:"student",profile:p,completed:null},{role:"mentor",review:[null]}])
    assert.equal(readCareerSnapshot(bad),null);
});

test("CV and application confirmations must reflect the submitted fields", () => {
  const old = newProfile(), cv = {...old.cv,summary:"Updated CV"};
  assert.equal(confirmsCareerSave({},old,{action:"cv",cv}),false);
  assert.equal(confirmsCareerSave({profile:old},old,{action:"cv",cv}),false);
  assert.equal(confirmsCareerSave({profile:{...old,cv}},old,{action:"cv",cv:{...cv,summary:" Updated CV "}}),true);
  const next = {...old,applications:{job:applicationStage(undefined,"applied","My notes","2026-12-24T10:00:00Z")}};
  assert.equal(confirmsCareerSave({profile:next},old,{action:"application",id:"job",stage:"applied",notes:"My notes"}),true);
  assert.equal(confirmsCareerSave({profile:next},old,{action:"application",id:"job",stage:"offer",notes:"My notes"}),false);
});

test("project, upload, skills and review confirmations cannot falsely clear form drafts", () => {
  const p = newProfile(), project={id:"new",title:"Fixture project",skill:"SQL",level:2,link:"",verified:false};
  const values={action:"project",title:"Fixture project",skill:"SQL",level:"2",link:""};
  assert.equal(confirmsCareerSave({profile:p},p,values),false);
  assert.equal(confirmsCareerSave({profile:{...p,projects:[project]}},p,values),true);
  assert.equal(confirmsCareerSave({profile:{...p,projects:[project]}},{...p,projects:[project]},values),false);
  assert.equal(confirmsCareerSave({profile:p},p,{action:"skill-completion",skill:"SQL",complete:true}),false);
  assert.equal(confirmsCareerSave({profile:{...p,completedSkills:["SQL"]}},p,{action:"skill-completion",skill:"SQL",complete:true}),true);
  assert.equal(confirmsCareerSave({profile:p},p,{action:"upload-cv",name:"fixture.pdf",data:"abcd"}),false);
  assert.equal(confirmsCareerSave({profile:{...p,uploadedCv:{name:"fixture.pdf",data:"abcd"}}},p,{action:"upload-cv",name:"fixture.pdf",data:"abcd"}),true);
  assert.equal(confirmsCareerReview({ok:true}),true);
  assert.equal(confirmsCareerReview({ok:false}),false);
});

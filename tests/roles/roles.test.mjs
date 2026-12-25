import assert from "node:assert/strict";
import test from "node:test";

const origin = process.env.JARVIS_TEST_ORIGIN;
const id = "20000000-0000-4000-8000-000000000001";
const tokens = { student: "student-token", lecturer: "lecturer-token", admin: "mock.eyJhYWwiOiJhYWwyIn0.test" };
const all = ["student", "lecturer", "admin"];

// [method, path, roles allowed past the gate]. Mirrors the authorize() calls in app/api.
const routes = [
  ["GET", "/api/me", all],
  ["GET", "/api/foundation", all], ["PATCH", "/api/foundation", all],
  ["GET", "/api/foundation/notifications", all], ["PATCH", "/api/foundation/notifications", all],
  ["GET", "/api/dashboard", ["student"]],
  ["GET", "/api/chat/context", ["student"]], ["GET", "/api/chat/usage", ["student"]],
  ["GET", "/api/chat/memory", ["student"]], ["PUT", "/api/chat/memory", ["student"]], ["DELETE", "/api/chat/memory", ["student"]],
  ["POST", "/api/chat", ["student"]],
  ["GET", "/api/quizzes", ["student"]], ["POST", "/api/quizzes", ["student"]],
  ["GET", `/api/study-plans/${id}/schedule`, ["student"]], ["POST", `/api/study-plans/${id}/schedule`, ["student"]],
  ["GET", `/api/study-plans/${id}/rebalance`, ["student"]], ["POST", `/api/study-plans/${id}/rebalance`, ["student"]],
  ["GET", "/api/lecturer", ["lecturer"]], ["POST", "/api/lecturer", ["lecturer"]],
  ["GET", "/api/lecturer/profile", ["lecturer"]], ["PUT", "/api/lecturer/profile", ["lecturer"]],
  ["GET", "/api/lecturer/private", ["lecturer"]], ["POST", "/api/lecturer/private", ["lecturer"]], ["DELETE", "/api/lecturer/private", ["lecturer"]],
  ["POST", "/api/lecturer/assistant", ["lecturer"]],
  ["GET", "/api/resources", ["student", "lecturer"]], ["POST", "/api/resources", ["lecturer"]], ["PATCH", "/api/resources", ["lecturer"]],
  ["GET", "/api/timetable?week=2026-11-09", all], ["POST", "/api/timetable", ["admin"]],
  ["GET", "/api/admin", ["admin"]], ["POST", "/api/admin", ["admin"]],
  ["GET", "/api/invitations", ["admin"]], ["POST", "/api/invitations", ["admin"]],
  ["GET", "/api/academic-portal", all],
  ["GET", "/api/arena", all], ["POST", "/api/arena", ["student"]],
  ["GET", "/api/campus", all], ["POST", "/api/campus", all],
  ["GET", "/api/campus/meetings", ["student", "lecturer"]], ["POST", "/api/campus/meetings", ["student", "lecturer"]],
  ["GET", "/api/career", all], ["POST", "/api/career", all],
  ["GET", "/api/career/pdf", all, { open: true }], ["POST", "/api/career/pdf", ["student"]],
];

function call(method, path, token) {
  const headers = { "content-type": "application/json" };
  if (token) headers.authorization = "Bearer " + token;
  return fetch(origin + path, { method, headers, body: method === "GET" ? undefined : "{}" });
}

test("the app is wired to the mock identity provider", async () => {
  assert.ok(origin, "run through scripts/test-roles.mjs so the app points at the mock Supabase");
  for (const role of all) {
    const response = await call("GET", "/api/me", tokens[role]);
    assert.equal(response.status, 200, "app cannot reach the mock Supabase");
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    const body = await response.json();
    assert.equal(body.role, role);
    assert.equal(body.displayName, "Role Test");
    assert.match(body.userId, /^10000000-/);
  }
});

for (const [method, path, allowed, options = {}] of routes) {
  test(`${method} ${path.split("?")[0].replace(id, "[id]")}${options.open ? " (public sample)" : ""}`, async (t) => {
    if (options.open) {
      // Deliberately public: a static sample document with no personal data.
      for (const token of [undefined, "forged-token", "disabled-token", ...Object.values(tokens)]) {
        assert.equal((await call(method, path, token)).status, 200);
      }
      return;
    }
    await t.test("signed-out visitor gets 401", async () => {
      assert.equal((await call(method, path)).status, 401);
    });
    await t.test("invalid token gets 401", async () => {
      assert.equal((await call(method, path, "forged-token")).status, 401);
    });
    await t.test("disabled account is denied with 403", async () => {
      assert.equal((await call(method, path, "disabled-token")).status, 403);
    });
    await t.test("pending account is denied with 403", async () => {
      assert.equal((await call(method, path, "pending-token")).status, 403);
    });
    for (const role of all) {
      await t.test(`${role} is ${allowed.includes(role) ? "allowed past" : "stopped at"} the gate`, async () => {
        const status = (await call(method, path, tokens[role])).status;
        if (allowed.includes(role)) assert.ok(status !== 401 && status !== 403, `${role} was blocked with ${status}`);
        else assert.equal(status, 403, `${role} reached a route meant for ${allowed.join("/")} (status ${status})`);
      });
    }
  });
}

test("protected JSON endpoints reject malformed and oversized bodies before database work", async (t) => {
  for (const [path, oversized] of [
    ["/api/campus", 32 * 1024],
    ["/api/campus/meetings", 32 * 1024],
    ["/api/career", 1500 * 1024],
    ["/api/career/pdf", 128 * 1024],
  ]) {
    await t.test(path, async () => {
      const send = body => fetch(origin + path, { method: "POST", headers: {
        Authorization: "Bearer student-token", "Content-Type": "application/json",
      }, body });
      for (const body of ['{"action":', "null", "[]"]) {
        const response = await send(body);
        assert.equal(response.status, 400);
        assert.equal(response.headers.get("cache-control"), "private, no-store");
      }
      assert.equal((await send('{"value":"' + "x".repeat(oversized) + '"}')).status, 413);
    });
  }
});

test("even an authenticated MFA admin cannot create or edit a semester through the API", async () => {
  for (const data of [
    {name:"Unapproved semester",code:"CUSTOM",start:"2026-07-01",end:"2026-08-31"},
    {id,name:"Changed semester",code:"CUSTOM",start:"2026-07-01",end:"2026-08-31"},
  ]) {
    const response = await fetch(origin + "/api/admin", { method:"POST", headers:{
      Authorization:"Bearer " + tokens.admin, "Content-Type":"application/json",
    }, body:JSON.stringify({action:"semester",data}) });
    assert.equal(response.status,403);
    assert.equal(response.headers.get("cache-control"),"private, no-store");
    assert.match((await response.json()).error,/fixed/);
  }
});

test("workspace endpoints return retryable errors instead of malformed successful payloads", async () => {
  const brokenStudent = "bad-workspace-student-token";
  const brokenAdmin = "mock.eyJhYWwiOiJhYWwyIn0.bad-workspace";
  for (const [path, validToken, invalidToken] of [
    ["/api/dashboard", tokens.student, brokenStudent],
    ["/api/admin", tokens.admin, brokenAdmin],
    ["/api/timetable?week=2026-11-09", tokens.student, brokenStudent],
  ]) {
    const valid = await call("GET", path, validToken);
    assert.equal(valid.status,200);
    const body=await valid.json();
    assert.notEqual(body,null);
    const invalid = await call("GET",path,invalidToken);
    assert.equal(invalid.status,503);
    assert.equal(invalid.headers.get("cache-control"),"private, no-store");
    assert.equal(typeof (await invalid.json()).error,"string");
  }
  // An unavailable optional feed must not collapse the otherwise valid dashboard
  // or misleadingly show that the student has zero upcoming deadlines.
  const degraded = await call("GET","/api/dashboard","deadline-failure-student-token");
  assert.equal(degraded.status,200);
  assert.equal((await degraded.json()).assignmentDeadlines,null);
});

test("an empty administrator or timetable write acknowledgement is not reported as success", async () => {
  for (const [path, action] of [["/api/admin","course"],["/api/timetable","save"]]) {
    const body=JSON.stringify({action,data:{id}});
    const post=token=>fetch(origin+path,{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body});
    assert.equal((await post(tokens.admin)).status,200);
    const uncertain=await post("mock.eyJhYWwiOiJhYWwyIn0.bad-workspace");
    assert.equal(uncertain.status,503);
    assert.match((await uncertain.json()).error,/before retrying/);
  }
});

test("slow dashboard database responses have a bounded deadline and return a retryable error", async () => {
  const start=performance.now();
  const response=await call("GET","/api/dashboard","slow-workspace-student-token");
  assert.equal(response.status,503);
  assert.ok(performance.now()-start<6800,"slow RPC was not bounded");
});

test("remaining JSON mutations enforce consistent byte limits with role checks",async t => {
  for (const [method,path,role,cap] of [
    ["POST","/api/admin","admin",32*1024],["POST","/api/timetable","admin",32*1024],
    ["POST","/api/chat","student",32*1024],["PUT","/api/chat/memory","student",64*1024],
    ["POST","/api/lecturer","lecturer",32*1024],["PUT","/api/lecturer/profile","lecturer",128*1024],
    ["POST","/api/lecturer/private","lecturer",128*1024],["DELETE","/api/lecturer/private","lecturer",8*1024],
    ["POST","/api/lecturer/assistant","lecturer",32*1024],["PATCH","/api/resources","lecturer",8*1024],
    ["POST","/api/invitations","admin",8*1024],["POST","/api/quizzes","student",32*1024],
    ["PATCH","/api/foundation","student",8*1024],["PATCH","/api/foundation/notifications","student",8*1024],
    ["POST",`/api/study-plans/${id}/schedule`,"student",64*1024],
    ["POST",`/api/study-plans/${id}/rebalance`,"student",64*1024],["POST","/api/arena","student",8*1024],
  ]) {
    await t.test(method+" "+path,async () => {
      const send=(body,token=tokens[role])=>fetch(origin+path,{method,headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body});
      const oversized=JSON.stringify({value:"x".repeat(cap)});
      const malformed=await send("[]");
      assert.equal(malformed.status,400);
      const large=await send(oversized);
      assert.equal(large.status,413);
      assert.match(large.headers.get("cache-control"),/no-store/);
      // Courses/practice share a deliberately public quiz parser, but every
      // other protected route rejects a disabled account before parsing.
      if(path!=="/api/quizzes") assert.equal((await send(oversized,"disabled-token")).status,403);
    });
  }
});

test("multipart routes bound the complete body before processing files",async () => {
  for(const path of ["/api/resources","/api/lecturer/private"]) {
    const headers={Authorization:"Bearer "+tokens.lecturer,"Content-Type":"multipart/form-data; boundary=boundary"};
    const malformed=await fetch(origin+path,{method:"POST",headers,body:"invalid"});
    assert.equal(malformed.status,400);
    const large=await fetch(origin+path,{method:"POST",headers,body:new Uint8Array(4*1024*1024+65537)});
    assert.equal(large.status,413);
    assert.equal(large.headers.get("cache-control"),"private, no-store");
  }
});

test("study scheduling shows valid previews and saved sessions, but handles invalid backend data", async () => {
  const schedule = `/api/study-plans/${id}/schedule`;
  const rebalance = `/api/study-plans/${id}/rebalance`;
  const valid = await call("GET", schedule, tokens.student);
  assert.equal(valid.status, 200);
  assert.equal((await valid.json()).sessions.length, 2);
  const confirmed = await call("GET", schedule, "saved-study-student-token");
  assert.equal(confirmed.status, 200);
  assert.equal((await confirmed.json()).confirmed, true);
  const moves = await call("GET", rebalance, tokens.student);
  assert.equal(moves.status, 200);
  assert.equal((await moves.json()).moves.length, 1);
  for (const [path, token] of [
    [schedule, "bad-study-list-student-token"], [schedule, "bad-study-progress-student-token"], [schedule, "bad-study-rpc-student-token"],
    [rebalance, "bad-study-rpc-student-token"],
  ]) {
    const result = await call("GET", path, token);
    assert.equal(result.status, 503);
    assert.equal(result.headers.get("cache-control"), "private, no-store");
    assert.equal(typeof (await result.json()).error, "string");
  }
  for (const path of [schedule, rebalance]) {
    assert.equal((await call("GET", path, "missing-study-student-token")).status, 404);
    const body = JSON.stringify({confirmed:true, [path === schedule ? "sessions" : "moves"]:[{}]});
    const post = token => fetch(origin+path,{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body});
    assert.deepEqual(await (await post(tokens.student)).json(), {saved:1});
    const uncertain = await post("bad-study-write-student-token");
    assert.equal(uncertain.status, 503);
    assert.match((await uncertain.json()).error, /before retrying/);
  }
});

test("lecturer reads distinguish valid, malformed, missing and new course materials", async () => {
  const malformed = "bad-payload-lecturer-token";
  const missing = "missing-course-lecturer-token";
  const query = `?course=${id}`;
  for (const path of ["/api/lecturer", "/api/lecturer"+query, "/api/lecturer/profile"+query, "/api/lecturer/private"+query]) {
    const good = await call("GET", path, tokens.lecturer);
    assert.equal(good.status,200,path);
    const invalid = await call("GET",path,malformed);
    assert.equal(invalid.status,503,path);
    assert.equal(invalid.headers.get("cache-control"),"private, no-store");
    assert.equal(typeof (await invalid.json()).error,"string");
  }
  for (const path of ["/api/lecturer"+query,"/api/lecturer/profile"+query,"/api/lecturer/private"+query]) {
    assert.equal((await call("GET",path,missing)).status,404,path);
  }
  const empty = await call("GET","/api/lecturer/profile"+query,"new-profile-lecturer-token");
  assert.equal(empty.status,200);
  assert.equal((await empty.json()).profile.professor_name,"");
  const pdf = await call("GET","/api/lecturer/private?file="+id,tokens.lecturer);
  assert.equal(pdf.status,200);
  assert.equal(pdf.headers.get("content-type"),"application/pdf");
  assert.match(await pdf.text(),/^%PDF-1.5/);
  assert.equal((await call("GET","/api/lecturer/private?file="+id,malformed)).status,503);
  assert.equal((await call("GET","/api/lecturer/private?file="+id,missing)).status,404);
});

test("lecturer writes never report unconfirmed publications, profiles, notes, uploads or removals",async () => {
  const malformed = "bad-payload-lecturer-token";
  const profile = {offeringId:id,professor_name:"Teacher",course_plan:"Plan",teaching_style:"",explanation_preferences:"",assessment_style:"",course_rules:""};
  const calls = [
    ["POST","/api/lecturer",{id,offeringId:id,title:"Exercise",brief:"Solve",dueOn:"2026-12-29",dueAt:"23:59"},200],
    ["PUT","/api/lecturer/profile",profile,200],
    ["POST","/api/lecturer/private",{offeringId:id,title:"Note",content:"Draft"},201],
    ["DELETE","/api/lecturer/private",{id,kind:"note"},200],
  ];
  for (const [method,path,body,success] of calls) {
    const send = token => fetch(origin+path,{method,headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(body)});
    assert.equal((await send(tokens.lecturer)).status,success,path);
    const bad = await send(malformed);
    assert.equal(bad.status,503,path);
    assert.equal(bad.headers.get("cache-control"),"private, no-store");
  }
  const sendPdf=token=>{
    const form = new FormData();
    form.set("offeringId",id); form.set("title","PDF");
    form.set("pdf",new Blob(["%PDF-1.5\nfixture\n%%EOF\n"],{type:"application/pdf"}),"fixture.pdf");
    return fetch(origin+"/api/lecturer/private",{method:"POST",headers:{Authorization:"Bearer "+token},body:form});
  };
  assert.equal((await sendPdf(tokens.lecturer)).status,201);
  assert.equal((await sendPdf(malformed)).status,503);
  const long = await fetch(origin+"/api/lecturer/profile",{method:"PUT",headers:{Authorization:"Bearer "+tokens.lecturer,"Content-Type":"application/json"},body:JSON.stringify({...profile,professor_name:"x".repeat(161)})});
  assert.equal(long.status,400);
});

test("course quizzes reject malformed enrolled-course rows for both listing and grading", async () => {
  for (const method of ["GET", "POST"]) {
    const response = await call(method, "/api/quizzes", "bad-quiz-courses-student-token");
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.equal((await response.json()).error, "Course quizzes are unavailable.");
  }
});

test("academic portal rejects malformed courses and preserves valid course data if assignments fail", async () => {
  const path="/api/academic-portal?offering="+id;
  const invalid=await call("GET",path,"bad-payload-lecturer-token");
  assert.equal(invalid.status,503);
  assert.equal(invalid.headers.get("cache-control"),"private, no-store");
  assert.equal((await call("GET",path,"missing-course-lecturer-token")).status,404);
  const partial=await call("GET",path,"portal-bad-assignment-lecturer-token");
  assert.equal(partial.status,200);
  const body=await partial.json();
  assert.equal(body.courses[0].id,id);
  assert.equal(body.assignments,null);
  const valid=await call("GET",path,tokens.lecturer);
  assert.equal(valid.status,200);
  assert.equal((await valid.json()).assignments[0].title,"Exercise");
});

test("course PDF API rejects broken rows, corrupt files, and an unconfirmed publication", async () => {
  const offering="20000000-0000-4000-8000-000000000001";
  const resource="20000000-0000-4000-8000-000000000002";
  assert.equal((await call("GET","/api/resources","bad-resource-student-token")).status,503);
  const badList=await call("GET","/api/resources?course="+offering,"bad-resource-lecturer-token");
  assert.equal(badList.status,503);
  const goodList=await call("GET","/api/resources?course="+offering,tokens.lecturer);
  assert.equal(goodList.status,200);
  assert.deepEqual(await goodList.json(),{resources:[]});
  const corrupt=await call("GET","/api/resources?file="+resource,"bad-resource-student-token");
  assert.equal(corrupt.status,503);
  assert.match(corrupt.headers.get("cache-control"),/no-store/);
  const goodFile=await call("GET","/api/resources?file="+resource,tokens.student);
  assert.equal(goodFile.status,200);
  assert.equal(goodFile.headers.get("content-type"),"application/pdf");
  const form=new FormData();
  form.set("id",resource);form.set("offeringId",offering);form.set("title","Fixture");
  form.set("pdf",new Blob(["%PDF-1.5\nfixture\n%%EOF\n"],{type:"application/pdf"}),"test.pdf");
  const upload=await fetch(origin+"/api/resources",{method:"POST",headers:{Authorization:"Bearer bad-resource-lecturer-token"},body:form});
  assert.equal(upload.status,503);
  const index=await fetch(origin+"/api/resources",{method:"PATCH",headers:{Authorization:"Bearer bad-resource-lecturer-token","Content-Type":"application/json"},body:JSON.stringify({id:resource})});
  assert.equal(index.status,503);
});

test("ranked Arena requires valid service results and never skips proof for invalid stored timestamps", async () => {
  const id="20000000-0000-4000-8000-000000000001";
  const post=(body,token=tokens.student)=>fetch(origin+"/api/arena",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(body)});
  const rankings=await call("GET","/api/arena",tokens.student);
  assert.equal(rankings.status,200);
  assert.deepEqual(await rankings.json(),{totalXp:80,leaders:[{rank:1,alias:"Scholar ABCDEF0123",mine:true,xp:80}],canPlayRanked:true});
  const badRankings=await call("GET","/api/arena","bad-arena-student-token");
  assert.equal(badRankings.status,503);
  assert.match(badRankings.headers.get("cache-control"),/no-store/);
  const start={action:"start",game:"binary-hex-bridge",difficulty:"Beginner"};
  assert.equal((await post(start,"bad-arena-student-token")).status,503);
  assert.deepEqual(await (await post(start)).json(),{sessionId:id});
  const finish={action:"finish",sessionId:id,proof:{bytes:[45,166,153]}};
  assert.equal((await post({...finish,proof:{bytes:[0,0,0]}})).status,422);
  assert.equal((await post({...finish,sessionId:id.slice(0,-1)+"4",proof:{}})).status,503);
  assert.equal((await post({...finish,sessionId:id.slice(0,-1)+"2"})).status,503);
  assert.deepEqual(await (await post(finish)).json(),{score:1000,xp:80});
});

test("AI preferences and usage reject malformed success and confirm exactly the submitted fields", async () => {
  const bad = "bad-chat-preferences-token";
  for (const path of ["/api/chat/memory", "/api/chat/usage"]) {
    const failure = await call("GET", path, bad);
    assert.equal(failure.status, 503);
    assert.equal(failure.headers.get("cache-control"), "private, no-store");
  }
  const send = (body, token = tokens.student) => fetch(origin + "/api/chat/memory", {method:"PUT",headers:{
    Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(body)});
  assert.equal((await send({current_goal:"new goal"}, bad)).status, 503);
  assert.equal((await send({current_goal:"new goal",student_id:id})).status, 400);
  assert.equal((await send({current_goal:"x".repeat(1001)})).status, 400);
  const saved = await send({current_goal:"new goal"});
  assert.equal(saved.status, 200);
  const {memory} = await saved.json();
  assert.equal(memory.current_goal,"new goal");
  assert.equal(memory.interest,"networks");
  const blank = await call("GET", "/api/chat/memory", "other-student-token");
  assert.equal(blank.status,200);
  assert.deepEqual(Object.values((await blank.json()).memory),Array(5).fill(""));
  const usage = await call("GET", "/api/chat/usage", tokens.student);
  assert.equal(usage.status,200);
  const snapshot=await usage.json();
  assert.equal(snapshot.remaining,249970);
  assert.deepEqual(snapshot.weekly,{limit:1000000,used:330,remaining:999670,inputTokens:110,outputTokens:220,estimatedTokens:0,pendingTokens:0,unclassifiedTokens:0,resetsAt:"2026-12-28T00:00:00Z"});
});

test("MFA administrator writes do not accept an acknowledgement for another record", async () => {
  for(const action of ["course","group","user_role","admin_status","user_status","user_group","assign","unassign"]){
    const response=await fetch(origin+"/api/admin",{method:"POST",headers:{
      Authorization:"Bearer mock.eyJhYWwiOiJhYWwyIn0.wrong-admin-ack","Content-Type":"application/json"},
      body:JSON.stringify({action,data:{id}})});
    assert.equal(response.status,503,action);
    assert.match((await response.json()).error,/before retrying/);
    assert.equal(response.headers.get("cache-control"),"private, no-store");
  }
});

test("timetable rejects impossible dates and mismatched administrator acknowledgements",async()=>{
 const invalid=await call("GET","/api/timetable?week=2026-02-30",tokens.student);
 assert.equal(invalid.status,400);
 for(const action of ["save","remove"]){
  const response=await fetch(origin+"/api/timetable",{method:"POST",headers:{Authorization:"Bearer mock.eyJhYWwiOiJhYWwyIn0.wrong-admin-ack","Content-Type":"application/json"},body:JSON.stringify({action,data:{id}})});
  assert.equal(response.status,503);
  assert.match((await response.json()).error,/before retrying/);
  assert.equal(response.headers.get("cache-control"),"private, no-store");
 }
});

test("academic portal overview shares only authorized course assignments and never includes admin deadlines", async () => {
  const path="/api/academic-portal?view=overview";
  const lecturer=await call("GET",path,tokens.lecturer);
  assert.equal(lecturer.status,200);
  assert.equal((await lecturer.json()).assignments[0].title,"Exercise");
  const partial=await call("GET",path,"portal-bad-assignment-lecturer-token");
  assert.equal(partial.status,200);assert.equal((await partial.json()).assignments,null);
  const admin=await call("GET",path,tokens.admin);
  assert.equal(admin.status,200);assert.equal((await admin.json()).assignments,null);
  assert.equal((await call("GET","/api/academic-portal?view=assignments",tokens.admin)).status,403);
  assert.equal((await call("GET","/api/academic-portal",tokens.lecturer)).status,200);
  assert.equal((await (await call("GET","/api/academic-portal",tokens.lecturer)).json()).assignments,null);
});

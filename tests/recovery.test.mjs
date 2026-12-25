import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { indexCoursePdf } from "../lib/course-pdf-index.ts";

const id = "12345678-1234-4234-8234-123456789012";
const doubles = globalThis.recoveryTestDoubles = {};
const modules = {
  "@/lib/authorization": "export const authorize = () => ({ ok: true, userId: 'student', role: 'student' });",
  "@/lib/study-ai": "export const askStudyAI = (...args) => globalThis.recoveryTestDoubles.ai(...args); export const buildStudyAIRequest = (prompt, history, context, passages, searchQuery, title) => ({messages:[{role:'user',content:prompt}],maxTokens:title?582:550}); export const conservativeInputTokens = () => 100; export const resolveProviderAccess = () => ({ credential: 'test' }); export const providerFailureMessage = (status) => 'Provider error ' + status;",
  "@/lib/study-context": "export const createStudyClient = () => globalThis.recoveryTestDoubles.chat; export const examDateClarification = () => null; export const loadStudyContext = () => ({ context: { courses: [] } });",
  "@supabase/supabase-js": "export const createClient = () => globalThis.recoveryTestDoubles.email;",
};
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.includes("/lib/chat-token-quota.ts") && specifier === "@supabase/supabase-js") {
      return { url: "data:text/javascript," + encodeURIComponent("export const createClient = () => globalThis.recoveryTestDoubles.quota;"), shortCircuit: true };
    }
    if (context.parentURL?.includes("/app/api/") && modules[specifier]) {
      return { url: "data:text/javascript," + encodeURIComponent(modules[specifier]), shortCircuit: true };
    }
    if (specifier.startsWith("@/")) {
      return next(new URL("../" + specifier.slice(2) + ".ts", import.meta.url).href, context);
    }
    return next(specifier, context);
  },
});

const { POST: invite } = await import("../app/api/invitations/route.ts");
const { POST: chat } = await import("../app/api/chat/route.ts");
const { GET: portal } = await import("../app/api/academic-portal/route.ts");
hooks.deregister();

function post(body) {
  return new Request("https://example.com", {
    method: "POST",
    headers: { Authorization: "Bearer test" },
    body: JSON.stringify(body),
  });
}

function tokenSnapshot(dailyRemaining = 250000, weeklyRemaining = 1000000) {
  const dailyUsed=250000-dailyRemaining, weeklyUsed=1000000-weeklyRemaining;
  return {limit:250000,used:dailyUsed,remaining:dailyRemaining,inputTokens:dailyUsed,outputTokens:0,estimatedTokens:0,pendingTokens:0,unclassifiedTokens:0,resetsAt:"2026-12-26T00:00:00Z",
    weekly:{limit:1000000,used:weeklyUsed,remaining:weeklyRemaining,inputTokens:weeklyUsed,outputTokens:0,estimatedTokens:0,pendingTokens:0,unclassifiedTokens:0,resetsAt:"2026-12-28T00:00:00Z"}};
}

test("failed email delivery keeps one pending approval and the same invitation can be retried", async () => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.com";
  process.env.SUPABASE_SECRET_KEY = "test";
  process.env.JARVIS_AUTH_ORIGIN = "https://example.com";
  const approvals = new Map();
  let attempts = 0;
  doubles.email = {
    from: () => ({
      upsert: (row) => {
        if (!approvals.has(row.email)) approvals.set(row.email, { ...row, activated_at: null });
        return {};
      },
      select: () => ({ eq: (_field, email) => ({ single: () => ({ data: approvals.get(email) }) }) }),
    }),
    auth: { admin: { inviteUserByEmail: () => ({ error: ++attempts === 1 ? new Error("SMTP unavailable") : null, data: attempts === 1 ? { user: null } : { user: { id } } }) } },
  };
  const body = { email: "student@example.com", role: "student", groupId: id };
  const failure = await invite(post(body));
  assert.equal(failure.status, 502);
  assert.match((await failure.json()).message, /Approval saved.*Retry/);
  assert.equal((await invite(post(body))).status, 200);
  assert.equal(approvals.size, 1);
  assert.equal(attempts, 2);
});

test("resending a pending invite to a confirmed account sends a recovery email", async () => {
  const group = id;
  const recoveryLinks = [];
  doubles.email = {
    from: () => ({
      upsert: () => ({}),
      select: () => ({ eq: () => ({ single: () => ({ data: { role: "student", student_group_id: group, activated_at: null } }) }) }),
    }),
    auth: {
      admin: { inviteUserByEmail: () => ({ error: { code: "email_exists" } }) },
      resetPasswordForEmail: (_email, options) => {
        recoveryLinks.push(options.redirectTo);
        return { error: null };
      },
    },
  };
  const response = await invite(post({ email: "student@example.com", role: "student", groupId: group }));
  assert.equal(response.status, 200);
  assert.match((await response.json()).message, /recovery email sent/i);
  assert.deepEqual(recoveryLinks, ["https://example.com/account?flow=recovery"]);
});

test("an AI outage saves no partial turn and a retry saves one complete turn", async () => {
  process.env.AI_GATEWAY_API_KEY = "test";
  const turns = [];
  const rpcCalls = [];
  const query = {
    select: () => query, eq: () => query, order: () => query, gte: () => query, lte: () => query,
    maybeSingle: () => ({ data: { id } }), limit: () => ({ data: [], returns: () => ({ data: [] }) }),
    insert: (turn) => { turns.push(turn); return query; },
    single: () => ({ data: { id: crypto.randomUUID(), ...turns.at(-1) } }),
  };
  doubles.chat = { from: (table) => table === "memberships" ? { select: () => ({ eq: (column, value) => {
    assert.equal(column, "user_id"); assert.equal(value, "student");
    return { maybeSingle: () => ({ data: { profile: { display_name: "Demo Student" }, group: { code: "LAW-Y2", academic_year: 2, program: { faculty: { name: "Law" } } } } }) };
  } }) } : table === "student_ai_preferences" ? { select: () => ({ eq: () => ({ maybeSingle: () => ({ data: { preferred_color: turns.findLast(row => row.profile_field === "preferredColor")?.profile_value } }) }) }) } : query, rpc: (name) => { rpcCalls.push(name); return { data: name === "get_chat_token_usage" ? tokenSnapshot() : {matches:[],unavailable:0} }; } };
  const settlements=[];
  doubles.quota = {rpc:(name,args)=>{rpcCalls.push(name);if(name==="settle_chat_tokens") settlements.push(args);return {data:name==="reserve_chat_tokens"?"reserved":true};}};
  doubles.ai = () => null;
  const body = { prompt: "Explain routing", conversationId: id, consent: true };
  const failure = await chat(post(body));
  assert.equal(failure.status, 502);
  assert.match((await failure.json()).error, /draft is still here/);
  assert.deepEqual(turns, []);
  assert.deepEqual(rpcCalls, ["get_chat_token_usage", "search_course_pdf_pages", "reserve_chat_tokens", "settle_chat_tokens"]);
  assert.equal(settlements[0].p_release,true);
  doubles.ai = (_prompt, _credential, _history, context) => {
    assert.equal(context.studentProfile.displayName, "Demo Student");
    assert.equal(context.studentProfile.academicYear, 2);
    assert.equal(context.studentProfile.faculty, "Law");
    assert.equal(context.studentProfile.group, "LAW-Y2");
    return { answer: "Routers forward packets.", inputTokens: 120, outputTokens: 30 };
  };
  assert.equal((await chat(post(body))).status, 200);
  assert.deepEqual(turns, [{ conversation_id: id, prompt: body.prompt, answer: "Routers forward packets." }]);
  assert.deepEqual(rpcCalls, ["get_chat_token_usage", "search_course_pdf_pages", "reserve_chat_tokens", "settle_chat_tokens", "get_chat_token_usage", "search_course_pdf_pages", "reserve_chat_tokens", "settle_chat_tokens"]);
  assert.equal(settlements[1].p_release,false);assert.equal(settlements[1].p_input,120);assert.equal(settlements[1].p_output,30);
  const say = async (prompt, conversationId) => (await (await chat(post({ prompt, conversationId }))).json()).turn;
  await say("I like red", id);
  const anotherThread = "abcdef00-1234-4234-8234-123456789012";
  assert.equal((await say("What color do I like?", anotherThread)).answer, "You told me you like red.");
});

test("exhausted or unavailable AI quota avoids provider calls and saves no incomplete turn", async () => {
  const rpcCalls = [];
  const saved = [];
  let providerCalls = 0;
  let usage = { data: tokenSnapshot(0,750000) };
  let reserve = { data: "reserved" };
  let settlement = { data: true };
  const query = {
    select: () => query, eq: () => query, order: () => query, gte: () => query, lte: () => query,
    maybeSingle: () => ({ data: { id } }), limit: () => ({ data: [], returns: () => ({ data: [] }) }),
    insert: (turn) => { saved.push(turn); return query; }, single: () => ({ data: { id: crypto.randomUUID(), ...saved.at(-1) } }),
  };
  doubles.chat = { from: () => query, rpc: (name) => {
    rpcCalls.push(name);
    return name === "get_chat_token_usage" ? usage : { data: {matches:[],unavailable:0} };
  }};
  doubles.quota = {rpc:(name)=>{rpcCalls.push(name);return name==="reserve_chat_tokens"?reserve:settlement;}};
  doubles.ai = () => { providerCalls++; return { answer: "Answer.", inputTokens: 100, outputTokens: 20 }; };
  const body = { prompt: "Explain routing", conversationId: id };
  const exhausted = await chat(post(body));
  assert.equal(exhausted.status, 429);
  assert.match((await exhausted.json()).error, /daily token allowance/);
  assert.deepEqual(rpcCalls, ["get_chat_token_usage"]);
  usage={data:tokenSnapshot(250000,0)};
  const weekly=await chat(post(body));assert.equal(weekly.status,429);assert.match((await weekly.json()).error,/weekly token allowance/);
  assert.equal(providerCalls, 0);
  assert.deepEqual(saved, []);
  for (const [badUsage, status] of [
    [{ error: { code: "42501" } }, 403],
    [{ error: { code: "503" } }, 503],
    [{ data: {} }, 503],
    [{ data: { remaining: "50" } }, 503],
  ]) {
    usage = badUsage;
    assert.equal((await chat(post(body))).status, status);
  }
  assert.equal(providerCalls, 0);
  assert.deepEqual(saved, []);
  // A free directory/memory response is allowed even if the model quota is zero.
  usage = { data: tokenSnapshot(0,750000) };
  const free = await chat(post({ prompt: "I like red", conversationId: id }));
  assert.equal(free.status, 200);
  assert.equal(providerCalls, 0);
  saved.length = 0;
  // The final atomic reservation must still reject a concurrent limit crossing.
  usage = { data: tokenSnapshot() };
  reserve = { data: "daily" };
  assert.equal((await chat(post(body))).status, 429);
  assert.equal(providerCalls, 0);
  assert.deepEqual(saved, []);
  reserve = { data: "weekly" };
  assert.equal((await chat(post(body))).status, 429);
  assert.equal(providerCalls, 0);
  reserve = { data: undefined };
  assert.equal((await chat(post(body))).status, 503);
  assert.equal(providerCalls, 0);
  assert.deepEqual(saved, []);
  reserve = {data:"reserved"}; settlement={error:{code:"503"}};
  assert.equal((await chat(post(body))).status,503);
  assert.equal(providerCalls,1);assert.deepEqual(saved,[]);
});

test("course pages return published assignments only for the requested visible offering", async () => {
  const unseen = "abcdef00-1234-4234-8234-123456789012";
  const calls = [];
  const offering = { id, course: { code: "CS101", name: "Computing" }, semester: { name: "Semester 1" }, group: null };
  const assignment = { id: unseen, offering_id: id, title: "Week 1", brief: "Read chapter one", due_on: "2027-01-15", due_at: "09:00:00" };
  doubles.chat = {
    from: (table) => {
      let selected;
      const query = {
        select: () => query, order: () => query,
        eq: (column, value) => { selected = value; calls.push([table, column, value]); return query; },
        then: (resolve) => resolve({ data: selected === id ? table === "course_offerings" ? [offering] : [assignment] : [] }),
      };
      return query;
    },
  };
  const get = (offeringId) => new Request(`https://example.com/api/academic-portal?offering=${offeringId}`, {
    headers: { Authorization: "Bearer test" },
  });
  assert.equal((await portal(get(unseen))).status, 404);
  assert.deepEqual(calls, [["course_offerings", "id", unseen]]);
  const response = await portal(get(id));
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await response.json(), { role: "student", courses: [offering], assignments: [assignment] });
  assert.deepEqual(calls.slice(1), [["course_offerings", "id", id], ["course_assignments", "offering_id", id]]);
});

test("course PDF mode checks enrollment scope before searching and filters the fallback", async () => {
  const checks = [];
  const calls = [];
  const scope = "abcdef00-1234-4234-8234-123456789012";
  let assigned = false;
  doubles.chat = {
    from: (table) => {
      const query = {
        select: () => query,
        eq: (key, value) => { checks.push([table, key, value]); return query; },
        maybeSingle: () => ({ data: table === "study_conversations"
          ? { id } : assigned ? { course: { code: "NET101", name: "Networking" } } : null }),
      };
      return query;
    },
    rpc: (name, args) => { calls.push([name, args]); return { data: { matches: [], unavailable: 0 } }; },
  };
  const request = { prompt: "Explain routing", conversationId: id, offeringId: scope, mode: "course-pdfs" };
  assert.equal((await chat(post(request))).status, 404);
  assert.deepEqual(calls, []);
  assigned = true;
  assert.equal((await chat(post(request))).status, 200);
  assert.ok(checks.some(([table, field, value]) => table === "course_offerings" && field === "id" && value === scope));
  assert.deepEqual(calls, [["search_course_pdf_pages", { p_terms: ["routing"], p_offering: scope }]]);
});

test("a PDF processing failure can be recorded on retry against the same resource", async () => {
  const writes = [];
  const client = {
    rpc: (name, args) => {
      writes.push({ name, args });
      return writes.length === 1 ? { error: new Error("Database unavailable") } : { data: "unsearchable" };
    },
  };
  const bytes = new TextEncoder().encode("%PDF-1.7\n%%EOF");
  assert.equal(await indexCoursePdf(client, id, bytes), null);
  assert.equal(await indexCoursePdf(client, id, bytes), "unsearchable");
  assert.deepEqual(writes, Array(2).fill({ name: "save_course_pdf_index", args: { p_id: id, p_pages: [] } }));
});

test("chat does not report saved success for a malformed or mismatched stored turn", async () => {
  let saved, responseMode="null";
  const query={select:()=>query,eq:()=>query,order:()=>query,gte:()=>query,lte:()=>query,
    maybeSingle:()=>({data:{id}}),limit:()=>({data:[],returns:()=>({data:[]})}),
    insert:turn=>{saved=turn;return query;},
    single:()=>({data:responseMode==="null"?null:{id:crypto.randomUUID(),...saved,prompt:responseMode==="wrong"?"Other":saved.prompt}})};
  doubles.chat={from:()=>query,rpc:()=>({data:true})};
  const body={prompt:"I like red",conversationId:id};
  for(const mode of ["null","wrong","valid"]){
    responseMode=mode;const response=await chat(post(body));assert.equal(response.status,mode==="valid"?200:503);
    if(mode!=="valid") assert.match((await response.json()).error,/confirm the saved reply/);
  }
});

// A database-shaped local double: emulate the owner-scoped, conditional
// UPDATE and distinguish earliest-turn reads from the normal history request.
function autoTitleFixture(title="New conversation",existing=[]){
  const state={title,turns:[...existing],updates:[],rpcCalls:[],providerCalls:[],race:false,badAck:false,providerFail:false};
  doubles.chat={
    from(table){
      let columns="",values,filters={},inserted,pendingUpdate=false,ascending=false;
      const query={
        select(c){columns=c;return query},
        eq(key,value){filters[key]=value;return query},
        order(key,options={}){if(key==="created_at")ascending=options.ascending!==false;return query},
        gte(){return query},lte(){return query},limit(){return query},abortSignal(){return query},
        returns(){return {data:[]}},
        insert(row){inserted={id:crypto.randomUUID(),...row};return query},
        single(){state.turns.push(inserted);return {data:inserted}},
        update(row){pendingUpdate=true;values=row;return query},
        maybeSingle(){
          if(table==="study_conversations"){
            if(!pendingUpdate)return {data:{id,title:state.title}};
            state.updates.push({filters:{...filters},values});
            if(state.race)state.title="Manual title from another tab";
            if(filters.id!==id||filters.student_id!=="student"||filters.title!==state.title)return {data:null};
            state.title=values.title;
            return {data:{id:state.badAck?"abcdef00-1234-4234-8234-123456789012":id,title:state.title}};
          }
          if(table==="student_ai_preferences")return {data:null};
          if(table==="memberships")return {data:null};
          return {data:null};
        },
        then(resolve){
          if(table==="study_turns"){
            const sorted=ascending?[...state.turns]:[...state.turns].reverse();
            return resolve({data:columns==="id"?sorted.slice(0,1).map(({id})=>({id})):sorted.map(({prompt,answer})=>({prompt,answer}))});
          }
          return resolve({data:[]});
        }
      };
      return query;
    },
    rpc(name,args){
      state.rpcCalls.push([name,args]);
      if(name==="get_chat_token_usage")return {data:tokenSnapshot()};
      if(name==="search_course_pdf_pages")return {data:{matches:[],unavailable:0}};
      return {data:true};
    },
  };
  doubles.quota={rpc(name,args){state.rpcCalls.push([name,args]);return {data:name==="reserve_chat_tokens"?"reserved":true};}};
  doubles.ai=(...args)=>{
    state.providerCalls.push(args);
    if(state.providerFail)return null;
    return {answer:"Routing sends packets between networks.",proposedTitle:"Routing fundamentals",inputTokens:120,outputTokens:30};
  };
  return state;
}

test("first successful general reply names the owned chat, with one model call and one normal quota reservation",async()=>{
 const state=autoTitleFixture();
 const response=await chat(post({prompt:"Explain routing",conversationId:id}));
 assert.equal(response.status,200);
 const data=await response.json();
 assert.deepEqual(data.conversation,{id,title:"Routing fundamentals"});
 assert.equal(data.turn.answer,"Routing sends packets between networks.");
 assert.equal(state.title,"Routing fundamentals");
 assert.equal(state.providerCalls.length,1);
 assert.equal(state.providerCalls[0].at(-2),true);
 assert.equal(state.rpcCalls.filter(c=>c[0]==="reserve_chat_tokens").length,1);
 assert.equal(state.rpcCalls.filter(c=>c[0]==="settle_chat_tokens").length,1);
 assert.equal(state.rpcCalls.find(c=>c[0]==="reserve_chat_tokens")[1].p_tokens,682);
 assert.deepEqual(state.updates[0].filters,{id,student_id:"student",title:"New conversation"});
 const next=await chat(post({prompt:"Explain something else",conversationId:id}));
 assert.equal(next.status,200);
 assert.equal((await next.json()).conversation,undefined);
 assert.equal(state.title,"Routing fundamentals");
 assert.equal(state.updates.length,1);
 assert.equal(state.providerCalls[1].at(-2),false);
});

test("old unnamed chats, pre-named chats, and concurrent manually named chats are never overwritten",async()=>{
 const old={id:"40000000-0000-4000-8000-000000000001",prompt:"Earlier question",answer:"Earlier answer"};
 const older=autoTitleFixture("New conversation",[old]);
 assert.equal((await chat(post({prompt:"Explain routing",conversationId:id}))).status,200);
 assert.equal(older.updates.length,0);
 assert.equal(older.providerCalls[0].at(-2),false);
 const manual=autoTitleFixture("My study notes");
 assert.equal((await chat(post({prompt:"Explain routing",conversationId:id}))).status,200);
 assert.equal(manual.title,"My study notes");assert.equal(manual.updates.length,0);
 const racing=autoTitleFixture();racing.race=true;
 const response=await chat(post({prompt:"Explain routing",conversationId:id}));
 assert.equal(response.status,200);assert.equal((await response.json()).conversation,undefined);
 assert.equal(racing.title,"Manual title from another tab");
 assert.equal(racing.updates[0].filters.title,"New conversation");
});

test("failed answer leaves the title unchanged; uncertain title acknowledgement cannot discard a good answer",async()=>{
 const failed=autoTitleFixture();failed.providerFail=true;
 assert.equal((await chat(post({prompt:"Explain routing",conversationId:id}))).status,502);
 assert.equal(failed.updates.length,0);assert.equal(failed.title,"New conversation");
 const uncertain=autoTitleFixture();uncertain.badAck=true;
 const response=await chat(post({prompt:"Explain routing",conversationId:id}));
 assert.equal(response.status,200);
 const data=await response.json();
 assert.equal(data.conversation,undefined);assert.equal(data.turn.answer,"Routing sends packets between networks.");
});

test("successful first PDF search uses the local title fallback, no model, no quota and no saved turn",async()=>{
 const state=autoTitleFixture();
 const response=await chat(post({prompt:"Explain routing tables",conversationId:id,mode:"course-pdfs"}));
 assert.equal(response.status,200);
 assert.deepEqual((await response.json()).conversation,{id,title:"Routing tables"});
 assert.equal(state.providerCalls.length,0);
 assert.equal(state.turns.length,0);
 assert.equal(state.rpcCalls.filter(c=>c[0]==="reserve_chat_tokens").length,0);
 const again=await chat(post({prompt:"Search TCP/IP",conversationId:id,mode:"course-pdfs"}));
 assert.equal(again.status,200);assert.equal((await again.json()).conversation,undefined);
 assert.equal(state.title,"Routing tables");
});

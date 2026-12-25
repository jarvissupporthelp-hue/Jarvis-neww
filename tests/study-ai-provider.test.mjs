import assert from "node:assert/strict";
import test from "node:test";
import { askStudyAI, buildStudyAIRequest, conservativeInputTokens, providerFailureMessage, resolveProviderAccess } from "../lib/study-ai.ts";

test("Vercel OIDC works without a personal model API key", () => {
  const keys = ["FREE_LLM_BASE_URL", "FREE_LLM_API_KEY", "FREE_LLM_MODEL", "AI_GATEWAY_API_KEY", "VERCEL", "VERCEL_OIDC_TOKEN"];
  const saved = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  try {
    for (const key of keys) delete process.env[key];
    assert.match(resolveProviderAccess(new Request("https://example.test")).error, /No AI provider/);
    process.env.VERCEL = "1";
    const request = new Request("https://example.test", { headers: { "x-vercel-oidc-token": "platform-token" } });
    assert.deepEqual(resolveProviderAccess(request), { credential: "platform-token" });
  } finally {
    for (const key of keys) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
});

test("partial direct provider setup never sends its key to the gateway", () => {
  const keys = ["FREE_LLM_BASE_URL", "FREE_LLM_API_KEY", "FREE_LLM_MODEL", "VERCEL_OIDC_TOKEN"];
  const saved = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  try {
    for (const key of keys) delete process.env[key];
    process.env.FREE_LLM_API_KEY = "direct-provider-secret";
    process.env.VERCEL_OIDC_TOKEN = "gateway-token";
    assert.match(resolveProviderAccess(new Request("https://example.test")).error, /setup is incomplete/);
    process.env.FREE_LLM_BASE_URL = "https://provider.example/v1/chat/completions";
    process.env.FREE_LLM_MODEL = "example-model";
    // The returned credential is only ever used for the gateway; direct provider keys stay with their own provider.
    assert.deepEqual(resolveProviderAccess(new Request("https://example.test")), { credential: "gateway-token" });
  } finally {
    for (const key of keys) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
});

test("free gateway model returns a concise answer and reported token usage", async () => {
  const originalFetch = globalThis.fetch;
  const originalModel = process.env.AI_GATEWAY_MODEL;
  const originalEndpoint = process.env.FREE_LLM_BASE_URL;
  delete process.env.AI_GATEWAY_MODEL;
  delete process.env.FREE_LLM_BASE_URL;
  let sent;
  globalThis.fetch = async (url, options) => {
    sent = { url, options, body: JSON.parse(options.body) };
    return Response.json({ choices: [{ message: { content: "  A short answer.  " } }], usage: { prompt_tokens: 41, completion_tokens: 8 } });
  };
  try {
    const context = { courses: [], professorProfiles: [] };
    const result = await askStudyAI("Explain this", "test-token", [], context);
    assert.deepEqual(result, { answer: "A short answer.", inputTokens: 41, outputTokens: 8 });
    assert.equal(sent.url, "https://ai-gateway.vercel.sh/v1/chat/completions");
    assert.equal(sent.body.model, "nvidia/nemotron-3.5-lightning-free");
    assert.equal(sent.options.headers.Authorization, "Bearer test-token");
    assert.equal(sent.body.messages.at(-1).content, "Explain this");
  } finally {
    globalThis.fetch = originalFetch;
    if (originalModel === undefined) delete process.env.AI_GATEWAY_MODEL;
    else process.env.AI_GATEWAY_MODEL = originalModel;
    if (originalEndpoint === undefined) delete process.env.FREE_LLM_BASE_URL;
    else process.env.FREE_LLM_BASE_URL = originalEndpoint;
  }
});

test("provider failure returns a safe, actionable status without inventing an answer", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("unavailable", { status: 503 });
  try {
    assert.deepEqual(await askStudyAI("Help", "test-token", [], { courses: [], professorProfiles: [] }), { errorStatus: 503 });
    assert.match(providerFailureMessage(401), /credential/);
    assert.match(providerFailureMessage(403), /deployment/);
    assert.match(providerFailureMessage(402), /credits/);
    assert.match(providerFailureMessage(429), /rate limited/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("first-question title is requested in the same model reply and never included in the answer", async () => {
  const originalFetch = globalThis.fetch;
  const originalModel = process.env.AI_GATEWAY_MODEL;
  const originalEndpoint = process.env.FREE_LLM_BASE_URL;
  delete process.env.AI_GATEWAY_MODEL;
  delete process.env.FREE_LLM_BASE_URL;
  const calls=[];
  globalThis.fetch=async (url,options)=>{
    calls.push(JSON.parse(options.body));
    return Response.json({choices:[{message:{content:"<jarvis-title>TCP/IP networking</jarvis-title>\nTCP and IP are protocols."}}],usage:{prompt_tokens:70,completion_tokens:15}});
  };
  try {
    const result=await askStudyAI("What is TCP/IP?","test-token",[],{courses:[],professorProfiles:[]},[],"What is TCP/IP?",true);
    assert.deepEqual(result,{answer:"TCP and IP are protocols.",inputTokens:70,outputTokens:15,proposedTitle:"TCP/IP networking"});
    assert.equal(calls.length,1);
    assert.match(calls[0].messages[0].content,/<jarvis-title>/);
    assert.match(calls[0].messages[0].content,/based solely on the student’s first question|based solely on the student's first question/);
    assert.equal(calls[0].max_tokens,582);
  }finally{
    globalThis.fetch=originalFetch;
    if(originalModel===undefined)delete process.env.AI_GATEWAY_MODEL;else process.env.AI_GATEWAY_MODEL=originalModel;
    if(originalEndpoint===undefined)delete process.env.FREE_LLM_BASE_URL;else process.env.FREE_LLM_BASE_URL=originalEndpoint;
  }
});


test("the provider typo is stripped before saving a reply, including later replies in a chat",async()=>{
 const originalFetch=globalThis.fetch;
 let sent;
 globalThis.fetch=async(_url,options)=>{
  sent=JSON.parse(options.body);
  return Response.json({choices:[{message:{content:"<jarviss-title>Bird flight mechanics</jarviss-title> Birds fly by generating lift."}}]});
 };
 try{
  const context={courses:[],professorProfiles:[]};
  const first=await askStudyAI("how does birds hly","test-token",[],context,[],"how does birds hly",true);
  assert.equal(first.answer,"Birds fly by generating lift.");
  assert.equal(first.proposedTitle,"Bird flight mechanics");
  const next=await askStudyAI("why?","test-token",[{prompt:"how does birds hly",answer:"<jarviss-title>Bird flight mechanics</jarviss-title> Birds fly."}],context);
  assert.equal(next.answer,"Birds fly by generating lift.");
  assert.ok(!Object.hasOwn(next,"proposedTitle"));
  assert.equal(sent.messages.find(message=>message.role==="assistant")?.content,"Birds fly.");
 }finally{globalThis.fetch=originalFetch;}
});

test("when the provider omits usage, JARVIS charges a clearly marked conservative token estimate", async () => {
  const saved=globalThis.fetch;
  globalThis.fetch=async()=>Response.json({choices:[{message:{content:"Answer"}}]});
  try {
    const context={courses:[],professorProfiles:[]};
    const request=buildStudyAIRequest("Բարեւ",[],context);
    const result=await askStudyAI("Բարեւ","test-token",[],context,[],"Բարեւ",false,request);
    assert.equal(result.inputTokens,conservativeInputTokens(request.messages));
    assert.equal(result.outputTokens,request.maxTokens);
    assert.equal(result.estimatedTokens,true);
    assert.ok(conservativeInputTokens([{role:"user",content:"Բարեւ"}])>5);
  } finally { globalThis.fetch=saved; }
});

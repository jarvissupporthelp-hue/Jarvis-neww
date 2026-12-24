import assert from "node:assert/strict";
import test from "node:test";
import { registerHooks } from "node:module";

const doubles = globalThis.invitationBoundaryDoubles = {};
globalThis.Deno = {
  env: { get: () => "https://example.com" },
  serve: (handler) => { doubles.edge = handler; },
};
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "@/lib/api-json") return { url: new URL("../lib/api-json.ts", import.meta.url).href, shortCircuit: true };
    if (specifier === "@/lib/invitation-payloads") return { url: new URL("../lib/invitation-payloads.ts", import.meta.url).href, shortCircuit: true };
    const mock = specifier === "@/lib/authorization"
      ? "export const authorize = () => ({ok:true,userId:'admin',role:'admin'});"
      : specifier === "@/lib/study-context"
      ? "export const createStudyClient = () => globalThis.invitationBoundaryDoubles.readClient ?? null;"
      : specifier === "@supabase/supabase-js" || specifier === "npm:@supabase/supabase-js@2.90.1"
      ? "export const createClient = () => globalThis.invitationBoundaryDoubles.client;"
      : null;
    return mock ? { url: "data:text/javascript," + encodeURIComponent(mock), shortCircuit: true } : next(specifier, context);
  },
});
const { POST: invite, GET: listInvitations } = await import("../app/api/invitations/route.ts");
await import("../supabase/functions/jarvis-invite/index.ts");
hooks.deregister();

test("invalid Vercel API key falls back to Supabase edge without retrying other errors", async (t) => {
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url.pathname, "/functions/v1/jarvis-invite");
    assert.equal(options.headers.Authorization, "Bearer test");
    assert.equal(options.headers.apikey, "publishable-test");
    assert.equal(JSON.parse(options.body).redirectTo, "https://jarvis-s.app/account?flow=invite");
    return Response.json({ message: "Invitation email sent." });
  });
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.com";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "publishable-test";
  process.env.SUPABASE_SECRET_KEY = "invalid-test";
  process.env.JARVIS_AUTH_ORIGIN = "https://jarvis-s.app";
  let status = 401;
  doubles.client = { from: () => ({ upsert: () => ({error: {message:"Invalid API key"}, status}) }) };
  const req = () => new Request("https://jarvis-s.app/api/invitations", {
    method: "POST", headers: {Authorization:"Bearer test"}, body: JSON.stringify({ email:"test@example.com",role:"lecturer" }),
  });
  assert.equal((await invite(req())).status, 200);
  assert.equal(globalThis.fetch.mock.callCount(), 1);
  status = 500;
  assert.equal((await invite(req())).status, 503);
  assert.equal(globalThis.fetch.mock.callCount(), 1);
});

test("direct invitation edge requires an authenticated active admin and verified MFA before processing", async () => {
  let role = "admin", identity = true;
  doubles.client = {
    auth: { getUser: () => ({ data:{ user:identity?{id:"admin"}:null },error:null }) },
    from: (table) => {
      assert.equal(table, "memberships");
      return { select: () => ({ eq: () => ({ maybeSingle: () => ({data:{role,status:"active"}}) }) }) };
    },
  };
  const invoke = (aal, bad = false) => doubles.edge(new Request("https://example.com/functions/v1/jarvis-invite", {
    method:"POST",
    headers: {Authorization:"Bearer " + (bad ? "malformed" : "header."+Buffer.from(JSON.stringify({aal})).toString("base64url")+".signature")},
    body:JSON.stringify({}),
  }));
  assert.equal((await invoke("aal1")).status, 403);
  assert.equal((await invoke("aal2", true)).status, 403);
  assert.equal((await invoke("aal2")).status, 400); // verified admin proceeds to input validation
  role = "student";
  assert.equal((await invoke("aal2")).status, 403);
  identity = false;
  assert.equal((await invoke("aal2")).status, 401);
});

test("invalid edge success payloads never claim invitation delivery", async (t) => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.com";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "publishable-test";
  delete process.env.SUPABASE_SECRET_KEY;
  let response;
  t.mock.method(globalThis, "fetch", async () => response);
  const req = () => new Request("https://jarvis-s.app/api/invitations", {
    method:"POST", headers:{Authorization:"Bearer test"}, body:JSON.stringify({email:"test@example.com",role:"lecturer"}),
  });
  for (const body of [new Response("not json"), Response.json(null), Response.json({message:"Failure"}),
    Response.json({message:""}), new Response(null, {status:204})]) {
    response = body;
    const result = await invite(req());
    assert.equal(result.status, 503);
    assert.match((await result.json()).message,/Could not verify/);
  }
  response = Response.json({message:"Invitation email sent."});
  assert.equal((await invite(req())).status, 200);
  response = Response.json({message:"Rate limited"}, {status:429});
  assert.equal((await invite(req())).status, 429);
  assert.equal(globalThis.fetch.mock.callCount(), 7);
});

test("pending list rejects missing rows and preserves valid legacy admin approvals", async () => {
  const req = new Request("https://jarvis-s.app/api/invitations", {headers:{Authorization:"Bearer test"}});
  let data;
  doubles.readClient = {rpc:() => ({data,error:null})};
  for (const value of [null, {}, [null], [{email:"test@example.com",role:"student",student_group_id:null,group_name:null}]]) {
    data = value;
    const result = await listInvitations(req);
    assert.equal(result.status, 503);
    assert.equal(result.headers.get("cache-control"), "private, no-store");
  }
  data = [{email:"test@example.com",role:"admin",student_group_id:null,group_name:null}];
  const result = await listInvitations(req);
  assert.equal(result.status, 200);
  assert.deepEqual((await result.json()).invitations,data);
  doubles.readClient = null;
});

test("direct invitation requires a verified approval and auth response before success", async () => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.com";
  process.env.SUPABASE_SECRET_KEY = "mock-secret";
  let approval, invited;
  let sends = 0;
  doubles.client = {
    from: () => ({
      upsert:() => ({error:null,status:200}),
      select:() => ({eq:() => ({single:() => ({data:approval,error:null})})}),
    }),
    auth:{admin:{inviteUserByEmail:() => {sends++; return {data:invited,error:null};}}},
  };
  const req = () => new Request("https://jarvis-s.app/api/invitations", {
    method:"POST", headers:{Authorization:"Bearer test"}, body:JSON.stringify({email:"test@example.com",role:"lecturer"}),
  });
  approval = null;
  assert.equal((await invite(req())).status,503);
  assert.equal(sends,0);
  approval = {role:"admin",student_group_id:null,activated_at:null};
  assert.equal((await invite(req())).status,409);
  assert.equal(sends,0);
  approval = {role:"lecturer",student_group_id:null,activated_at:null};
  invited = {user:null};
  assert.equal((await invite(req())).status,503);
  invited = {user:{id:"fixture-id"}};
  assert.equal((await invite(req())).status,200);
  assert.equal(sends,2);
});

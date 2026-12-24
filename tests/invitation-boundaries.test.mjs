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
    const mock = specifier === "@/lib/authorization"
      ? "export const authorize = () => ({ok:true,userId:'admin',role:'admin'});"
      : specifier === "@/lib/study-context"
      ? "export const createStudyClient = () => null;"
      : specifier === "@supabase/supabase-js" || specifier === "npm:@supabase/supabase-js@2.90.1"
      ? "export const createClient = () => globalThis.invitationBoundaryDoubles.client;"
      : null;
    return mock ? { url: "data:text/javascript," + encodeURIComponent(mock), shortCircuit: true } : next(specifier, context);
  },
});
const { POST: invite } = await import("../app/api/invitations/route.ts");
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

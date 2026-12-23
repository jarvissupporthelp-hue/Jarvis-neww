import assert from "node:assert/strict";
import test from "node:test";
import { requestIdentity, isIdentityRole } from "../lib/browser-identity.ts";

test("concurrent identity readers share a single no-store network request, then revalidate", async (t) => {
  const requests = [];
  let finish;
  t.mock.method(globalThis, "fetch", (url, options) => {
    requests.push({ url, options });
    return new Promise((resolve) => { finish = resolve; });
  });
  const first = requestIdentity("same-token");
  const second = requestIdentity("same-token");
  assert.equal(first, second);
  assert.equal(requests.length, 1);
  assert.deepEqual(requests[0], { url: "/api/me", options: { cache: "no-store", headers: { Authorization: "Bearer same-token" } } });
  finish(Response.json({ role: "student", displayName: "Student" }));
  assert.deepEqual(await first, { ok: true, status: 200, body: { role: "student", displayName: "Student" } });
  assert.deepEqual(await second, await first);

  const revalidated = requestIdentity("same-token");
  assert.notEqual(first, revalidated);
  assert.equal(requests.length, 2);
  finish(Response.json({ error: "Active membership required" }, { status: 403 }));
  assert.equal((await revalidated).status, 403);
});

test("different sessions never share identity results; MFA-required responses stay distinguishable", async (t) => {
  const pending = new Map();
  t.mock.method(globalThis, "fetch", (_url, options) => new Promise(resolve => pending.set(options.headers.Authorization, resolve)));
  const student = requestIdentity("student-token");
  const admin = requestIdentity("admin-token");
  assert.notEqual(student, admin);
  assert.equal(pending.size, 2);
  pending.get("Bearer student-token")(Response.json({ role: "student" }));
  pending.get("Bearer admin-token")(Response.json({ code: "MFA_REQUIRED" }, { status: 403 }));
  assert.equal((await student).body.role, "student");
  assert.deepEqual(await admin, {ok:false,status:403,body:{code:"MFA_REQUIRED"}});
});

test("failed and malformed responses do not authorize or poison future lookups", async (t) => {
  let attempt = 0;
  t.mock.method(globalThis, "fetch", async () => {
    if (++attempt === 1) throw Error("network");
    if (attempt === 2) return new Response("bad response", { status: 200 });
    return Response.json({ role: "lecturer" });
  });
  await assert.rejects(requestIdentity("retry-token"), /network/);
  const malformed = await requestIdentity("retry-token");
  assert.equal(malformed.body, null);
  assert.equal(isIdentityRole(malformed.body?.role), false);
  const recovered = await requestIdentity("retry-token");
  assert.equal(recovered.body.role, "lecturer");
  assert.equal(attempt, 3);
  assert.equal(isIdentityRole("owner"), false);
});

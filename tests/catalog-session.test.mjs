import assert from "node:assert/strict";
import test from "node:test";
import { setTimeout as tick } from "node:timers/promises";
import { createCatalogSession } from "../modules/campus/catalog-session.ts";

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function fixture() {
  const reads = [], writes = [], states = [];
  const session = createCatalogSession({
    read(token) { const request = deferred(); reads.push({ token, ...request }); return request.promise; },
    write(token, op, payload) { const request = deferred(); writes.push({ token, op, payload, ...request }); return request.promise; },
    verify(before,after,op) { return op==="request" ? after.state==="pending" : true; },
    publish(state) { states.push(state); },
  });
  return { session, reads, writes, state: () => states.at(-1) };
}

test("catalog observes sign-in, sign-out and MFA token changes without leaking old administrative data", async () => {
  const { session, reads, state } = fixture();
  session.session("admin-aal2");
  assert.equal(reads.length, 0, "do not invoke Supabase inside its auth callback");
  await tick(5);
  session.session("student");
  assert.deepEqual(state(), { busy: true, message: "" });
  await tick(5);
  reads[0].resolve({ manager: true, requests: [{ email: "fixture@example.invalid" }] });
  await tick(0);
  assert.equal(state().data, undefined);
  reads[1].resolve({ state: "pending" });
  await tick(0);
  assert.deepEqual(state().data, { state: "pending" });
  session.session("student");
  await tick(5);
  assert.equal(reads.length, 2, "same-token auth events do not duplicate requests");
  session.session(null);
  await tick(5);
  assert.equal(reads[2].token, null);
  assert.equal(state().data, undefined);
  assert.equal(await session.act("grant", { id: "fixture" }), false);
  reads[2].resolve({ books: [] });
  await tick(0);
  assert.deepEqual(state().data, { books: [] });
  session.session("admin-aal1");
  await tick(5);
  session.session("admin-aal2");
  await tick(5);
  reads[4].resolve({ manager: true });
  reads[3].resolve({ manager: false });
  await tick(0);
  assert.equal(state().data.manager, true);
});

test("mutations are single-flight and remain disabled until permissions refresh", async () => {
  const { session, reads, writes, state } = fixture();
  session.session("student-token");
  await tick(5);
  reads[0].resolve({ state: "none" });
  await tick(0);
  const action = session.act("request", { reason: "course books" });
  assert.equal(await session.act("request", { reason: "duplicate" }), false);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].token, "student-token");
  writes[0].resolve(null);
  await tick(0);
  assert.equal(state().busy, true);
  assert.equal(await session.act("request", { reason: "still duplicate" }), false);
  reads[1].resolve({ state: "pending" });
  assert.equal(await action, true);
  assert.deepEqual(state(), { busy: false, message: "saved", data: { state: "pending" } });
});

test("sign-out during mutation invalidates its refresh, including late success", async () => {
  const { session, reads, writes, state } = fixture();
  session.session("admin-token");
  await tick(5);
  reads[0].resolve({ manager: true });
  await tick(0);
  const action = session.act("grant", { id: "fixture" });
  session.session(null);
  await tick(5);
  reads[1].resolve({ books: [] });
  writes[0].resolve(null);
  assert.equal(await action, false);
  await tick(0);
  assert.equal(reads.length, 2);
  assert.deepEqual(state(), { data: { books: [] }, busy: false, message: "" });
});

test("successful writes followed by failed refresh clear stale permissions and remain retryable", async () => {
  const { session, reads, writes, state } = fixture();
  session.session("editor");
  await tick(5);
  reads[0].resolve({ state: "approved" });
  await tick(0);
  const action = session.act("remove", { id: "fixture" });
  writes[0].resolve(null);
  await tick(0);
  reads[1].reject(Error("offline"));
  assert.equal(await action, false);
  assert.deepEqual(state(), { busy: false, message: "savedRefresh" });
  assert.equal(await session.act("remove", { id: "another" }), false);
  session.retry();
  reads[2].resolve({ state: "revoked" });
  await tick(0);
  assert.equal(state().data.state, "revoked");
  session.dispose();
  assert.equal(await session.act("remove", { id: "another" }), false);
});

test("conflicting decisions refresh the list and report the latest status", async () => {
  const { session, reads, writes, state } = fixture();
  session.session("admin");
  await tick(5);
  reads[0].resolve({ manager: true });
  await tick(0);
  const action = session.act("approve", { id: "fixture" });
  writes[0].resolve("PT409");
  await tick(0);
  reads[1].resolve({ manager: true, requests: [] });
  assert.equal(await action, false);
  assert.equal(state().message, "conflict");
});

test("a null acknowledgement or stale successful refresh never resets the request as saved", async () => {
  const {session,reads,writes,state}=fixture();
  session.session("student-token"); await tick(5); reads[0].resolve({state:"none"}); await tick(0);
  const first=session.act("request",{reason:"Course books"});writes[0].resolve("unverified");await tick(0);reads[1].resolve({state:"none"});
  assert.equal(await first,false);assert.equal(state().message,"unverified");
  const second=session.act("request",{reason:"Course books"});writes[1].resolve(null);await tick(0);reads[2].resolve({state:"none"});
  assert.equal(await second,false);assert.equal(state().message,"unverified");
});

import assert from "node:assert/strict";
import test from "node:test";
import { JsonInputError, privateJson, readJsonObject } from "../lib/api-json.ts";
const req = (body, headers) => new Request("https://example.invalid", { method: "POST", body, headers });
const status = expected => error => error instanceof JsonInputError && error.status === expected;
test("bounded parser accepts object JSON including UTF-8", async () => {
  assert.deepEqual(await readJsonObject(req('{"name":"Հայերեն"}')), { name: "Հայերեն" });
  assert.deepEqual(await readJsonObject(req("{}"), 2), {});
});
test("malformed, null, scalar, and array bodies are client errors", async () => {
  for (const body of ["", "null", "[]", "1", '"str"', '{"bad":', new Uint8Array([255])]) {
    await assert.rejects(readJsonObject(req(body)), status(400));
  }
});
test("oversized body rejected without trusting Content-Length", async () => {
  await assert.rejects(readJsonObject(req("{}", { "Content-Length": "1000" }), 20), status(413));
  await assert.rejects(readJsonObject(req('{"name":"Հայերեն"}', { "Content-Length": "2" }), 20), status(413));
  const chunks = ["{\"value\":\"", "too much", "data"];
  let cancelled = false;
  const body = new ReadableStream({ pull(c) { c.enqueue(new TextEncoder().encode(chunks.shift() ?? "more")); }, cancel() { cancelled = true; } });
  const streamReq = new Request("https://example.invalid", { method: "POST", body, duplex: "half" });
  await assert.rejects(readJsonObject(streamReq, 14), status(413));
  assert.equal(cancelled, true);
});
test("private responses explicitly disallow client and intermediary caching", async () => {
  const response = privateJson({ ok: true }, 201);
  assert.equal(response.status, 201);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await response.json(), { ok: true });
});

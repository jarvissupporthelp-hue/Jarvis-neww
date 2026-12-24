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

test("bounded multipart accepts real PDF form bytes and multilingual fields", async () => {
  const { readBoundedFormData } = await import("../lib/api-json.ts");
  const data = new FormData();
  data.set("title", "Հայերեն");
  data.set("pdf", new File(["%PDF-1.4\n%%EOF"], "sample.pdf", {type:"application/pdf"}));
  const request = new Request("https://example.invalid", { method: "POST", body: data });
  const parsed = await readBoundedFormData(request, 4096);
  assert.equal(parsed.get("title"), "Հայերեն");
  assert.equal(parsed.get("pdf").name, "sample.pdf");
  assert.equal(await parsed.get("pdf").text(), "%PDF-1.4\n%%EOF");
});

test("multipart byte cap rejects chunked oversized uploads without Content-Length", async () => {
  const { readBoundedFormData } = await import("../lib/api-json.ts");
  let cancelled = false;
  const stream = new ReadableStream({
    pull(controller) { controller.enqueue(new Uint8Array(512)); },
    cancel() { cancelled = true; },
  });
  const request = new Request("https://example.invalid", {method:"POST",body:stream,duplex:"half",
    headers:{"Content-Type":"multipart/form-data; boundary=sample","Content-Length":"2"}});
  await assert.rejects(readBoundedFormData(request,1024),status(413));
  assert.equal(cancelled,true);
  const malformed = new Request("https://example.invalid",{method:"POST",body:"not-a-form",
    headers:{"Content-Type":"multipart/form-data; boundary=sample"}});
  await assert.rejects(readBoundedFormData(malformed,1024),status(400));
});

test("JSON parsing returns the route-specific error envelope",async () => {
  const { parseJsonRequest } = await import("../lib/api-json.ts");
  const result = await parseJsonRequest(req("[]"), 32, error => privateJson({message:error.message},error.status));
  assert.equal(result.ok,false);
  assert.equal(result.response.status,400);
  assert.equal(result.response.headers.get("cache-control"),"private, no-store");
  assert.equal(typeof (await result.response.json()).message,"string");
});

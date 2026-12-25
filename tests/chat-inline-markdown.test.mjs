import test from "node:test";
import assert from "node:assert/strict";
import { readChatInline } from "../lib/chat-inline-markdown.ts";

test("quick check and other Markdown section labels render bold without raw asterisks", () => {
  assert.deepEqual(readChatInline("*Quick check*"), [{kind:"bold",text:"Quick check"}]);
  assert.deepEqual(readChatInline("Explanation.\n*Quick check*: Try one."), [
    {kind:"text",text:"Explanation.\n"},{kind:"bold",text:"Quick check"},{kind:"text",text:": Try one."}
  ]);
  assert.deepEqual(readChatInline("**Quick check:**"), [{kind:"bold",text:"Quick check:"}]);
  assert.deepEqual(readChatInline("*Ստուգում*: փորձեք"), [{kind:"bold",text:"Ստուգում"},{kind:"text",text:": փորձեք"}]);
  assert.deepEqual(readChatInline("This is *helpful*."), [{kind:"text",text:"This is "},{kind:"emphasis",text:"helpful"},{kind:"text",text:"."}]);
});

test("formatting preserves arithmetic, literal code, incomplete markers, safe citations and plain HTML", () => {
  assert.deepEqual(readChatInline("2 * 3 * 4 and 2*3*4"), [{kind:"text",text:"2 * 3 * 4 and 2*3*4"}]);
  assert.deepEqual(readChatInline("`*Quick check*`"), [{kind:"code",text:"*Quick check*"}]);
  assert.deepEqual(readChatInline("***both***"), [{kind:"bold-emphasis",text:"both"}]);
  assert.deepEqual(readChatInline("**unfinished"), [{kind:"text",text:"**unfinished"}]);
  assert.deepEqual(readChatInline("[UFAR §12A](/ufar-reference#section-12A)"), [{kind:"reference",section:"12A",text:"UFAR §12A"}]);
  assert.deepEqual(readChatInline("<script>alert(1)</script>"), [{kind:"text",text:"<script>alert(1)</script>"}]);
});

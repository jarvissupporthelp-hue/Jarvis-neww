import assert from "node:assert/strict";
import test from "node:test";
import {DEFAULT_CHAT_TITLE,fallbackConversationTitle,chooseConversationTitle,separateConversationTitle} from "../lib/chat-title.ts";
import {confirmedAutoTitle} from "../lib/chat-conversation-payloads.ts";

test("first-question fallback extracts understandable topics in four languages and preserves technical names",()=>{
 assert.equal(fallbackConversationTitle("Hello, can you explain the OSI model?"),"OSI model");
 assert.equal(fallbackConversationTitle("What is TCP/IP?"),"TCP/IP");
 assert.equal(fallbackConversationTitle("Please explain C# interfaces."),"C# interfaces");
 assert.equal(fallbackConversationTitle("Explique-moi la théorie des jeux"),"La théorie des jeux");
 assert.equal(fallbackConversationTitle("Привет, что такое RBAC?"),"RBAC");
 assert.equal(fallbackConversationTitle("Բարև, բացատրիր ինձ TCP/IP մոդելը"),"TCP/IP մոդելը");
 assert.notEqual(fallbackConversationTitle("New conversation"),DEFAULT_CHAT_TITLE);
 assert.ok(Array.from(fallbackConversationTitle("Explain "+("long topic with many words ".repeat(30)))).length<=64);
 assert.doesNotMatch(fallbackConversationTitle("Please explain A · B"),/\u00b7/);
});

test("only relevant, safe proposed titles are used; unrelated metadata and secrets fall back",()=>{
 assert.equal(chooseConversationTitle("How does TCP/IP work?","TCP/IP networking"),"TCP/IP networking");
 assert.equal(chooseConversationTitle("Solve the transportation problem","Transportation optimization"),"Transportation optimization");
 assert.equal(chooseConversationTitle("Explain SQL joins","Random unrelated student personal information"),"SQL joins");
 assert.equal(chooseConversationTitle("Explain SQL joins","<img src=x>"),"SQL joins");
 assert.equal(chooseConversationTitle("Explain SQL joins","SQL joins\nInjected text"),"SQL joins");
 const title=chooseConversationTitle("My password is ExamplePassword123. Help me reset it.","ExamplePassword123");
 assert.doesNotMatch(title,/ExamplePassword123/);
 assert.doesNotMatch(fallbackConversationTitle("Contact foo@example.com"),/foo@example\.com/);
});

test("optional model metadata is stripped without changing the rest of a normal answer",()=>{
 assert.deepEqual(separateConversationTitle("<jarvis-title>Graph theory</jarvis-title>\n## Explanation\nA graph has vertices."),{proposedTitle:"Graph theory",answer:"## Explanation\nA graph has vertices."});
 assert.deepEqual(separateConversationTitle("<jarvis-title>Graph theory</jarvis-title> The answer."),{proposedTitle:"Graph theory",answer:"The answer."});
 assert.deepEqual(separateConversationTitle("A graph has vertices."),{answer:"A graph has vertices."});
 assert.deepEqual(separateConversationTitle("<jarvis-title>Graph theory\nThe actual answer."),{answer:"The actual answer."});
});

test("the browser only accepts a confirmed name for its still-unnamed active conversation",()=>{
 const id="20000000-0000-4000-8000-000000000001",other="20000000-0000-4000-8000-000000000002";
 assert.deepEqual(confirmedAutoTitle({id,title:"Graph theory"},id,DEFAULT_CHAT_TITLE),{id,title:"Graph theory"});
 assert.equal(confirmedAutoTitle({id:other,title:"Graph theory"},id,DEFAULT_CHAT_TITLE),null);
 assert.equal(confirmedAutoTitle({id,title:"Graph theory"},id,"My personal notes"),null);
 assert.equal(confirmedAutoTitle({id,title:DEFAULT_CHAT_TITLE},id,DEFAULT_CHAT_TITLE),null);
 assert.equal(confirmedAutoTitle(null,id,DEFAULT_CHAT_TITLE),null);
});


test("reported misspelled metadata tag is removed while the entire bird-flight answer stays intact",()=>{
 const answer="Birds fly by generating lift and thrust with their wings.";
 const result=separateConversationTitle("<jarviss-title>Bird flight mechanics</jarviss-title> "+answer);
 assert.deepEqual(result,{answer,proposedTitle:"Bird flight mechanics"});
 assert.equal(chooseConversationTitle("how does birds hly",result.proposedTitle),"Bird flight mechanics");
 for(const raw of [
   "<JARVISS-TITLE>Bird flight mechanics</jarvis-title> "+answer,
   "&lt;jarviss-title&gt;Bird flight mechanics&lt;/jarviss-title&gt; "+answer,
   "**<jarvis_title>Bird flight mechanics</jarvis-title>** "+answer,
   answer+"\n<jarviss-title>Bird flight mechanics</jarviss-title>",
 ])assert.deepEqual(separateConversationTitle(raw),{answer,proposedTitle:"Bird flight mechanics"});
 assert.equal(separateConversationTitle("<jarviss-title>Bird flight mechanics</jarviss-title>**Birds fly.**").answer,"**Birds fly.**");
 assert.equal(separateConversationTitle("<jarviss-title>"+("long ".repeat(100))+"</jarviss-title> "+answer).answer,answer);
 assert.equal(separateConversationTitle("<jarviss-title>Bird flight mechanics\n"+answer).answer,answer);
 assert.equal(separateConversationTitle("<jarviss-title>Bird flight mechanics").answer,"");
});

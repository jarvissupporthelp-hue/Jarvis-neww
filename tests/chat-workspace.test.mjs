import test from "node:test";
import assert from "node:assert/strict";
import { filterConversations,conversationAfterDeletion } from "../lib/chat-workspace.ts";
const threads=[{id:"a",title:"Révision réseaux"},{id:"b",title:"New conversation"},{id:"c",title:"Math for CS"}];
test("conversation search is immediate, accent-insensitive, multiword and supports localized default titles",()=>{
 assert.deepEqual(filterConversations(threads,"revision RESEAUX","Նոր զրույց"),[threads[0]]);
 assert.deepEqual(filterConversations(threads,"Նոր","Նոր զրույց"),[threads[1]]);
 assert.deepEqual(filterConversations(threads,"math cs",""),[threads[2]]);
 assert.deepEqual(filterConversations(threads,"",""),threads);
 assert.deepEqual(filterConversations(threads,"math réseau",""),[]);
});
test("deleting a different chat preserves current selection and deleting active selects the next available chat",()=>{
 assert.deepEqual(conversationAfterDeletion(threads,"a","c"),{remaining:[threads[1],threads[2]],selected:threads[2]});
 assert.deepEqual(conversationAfterDeletion(threads,"b","b"),{remaining:[threads[0],threads[2]],selected:threads[2]});
 assert.deepEqual(conversationAfterDeletion(threads,"c","c"),{remaining:[threads[0],threads[1]],selected:threads[1]});
 assert.deepEqual(conversationAfterDeletion([threads[0]],"a","a"),{remaining:[],selected:null});
 assert.equal(threads.length,3);
});

import { readPdfSearchAnswer } from "../lib/chat-pdf-results.ts";
import { formatCoursePdfSearch } from "../lib/course-pdf-search.ts";
test("PDF results display only real server-supplied titles, page references and quoted excerpts",()=>{
 const expected={passages:[{title:"Networks",page:12,excerpt:"TCP and IP"}],unavailable:2};
 assert.deepEqual(readPdfSearchAnswer(formatCoursePdfSearch({matches:expected.passages,unavailable:2})),expected);
 assert.deepEqual(readPdfSearchAnswer(formatCoursePdfSearch({matches:[],unavailable:0})),{passages:[],unavailable:0});
 for(const text of ["An ordinary answer", "Quoted passages from your course PDFs.\n\nUntrusted - Page 0\n“test”","Quoted passages from your course PDFs.\n\nFake - Page 1\n“test”\n\nUnexpected info"])assert.equal(readPdfSearchAnswer(text),null);
});

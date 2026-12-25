import test from "node:test";
import assert from "node:assert/strict";
import {teachingSectionFromHash,teachingMatches,yerevanTimestamp,isPastDeadline} from "../lib/teaching-workspace.ts";
test("course workspace reopens old deep links and scoped sections",()=>{
 for(const hash of ["#publish-assignment","#published-assignments","#assignments"])assert.equal(teachingSectionFromHash(hash),"assignments");
 assert.equal(teachingSectionFromHash("#course-pdf-resources"),"resources");
 assert.equal(teachingSectionFromHash("#teaching-profile"),"profile");
 assert.equal(teachingSectionFromHash("#private-materials"),"private");
 assert.equal(teachingSectionFromHash("#unknown"),"overview");
});
test("search supports accents and combined terms; deadline classification uses Yerevan time",()=>{
 assert.equal(teachingMatches("reseaux IMA", "Réseaux informatiques","IMA 3"),true);
 assert.equal(teachingMatches("nonexistent","Networks"),false);
 const now=yerevanTimestamp(new Date("2026-12-25T08:00:00Z"));
 assert.equal(now,"2026-12-25T12:00:00");
 assert.equal(isPastDeadline({due_on:"2026-12-25",due_at:"11:59:59"},now),true);
 assert.equal(isPastDeadline({due_on:"2026-12-25",due_at:"12:00:00"},now),false);
 assert.equal(isPastDeadline({due_on:"2026-12-27",due_at:"09:00:00"},now),false);
});

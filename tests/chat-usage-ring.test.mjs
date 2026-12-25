import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { nextRingMode, ringArcPercent, ringPopupPosition } from "../lib/chat-usage-ring.ts";

test("daily usage ring uses remaining token ratio, including empty and full allowances", () => {
  assert.equal(ringArcPercent(250000,250000),100);
  assert.equal(ringArcPercent(125000,250000),50);
  assert.ok(Math.abs(ringArcPercent(1,250000)-0.0004)<1e-10);
  assert.equal(ringArcPercent(0,250000),0);
  assert.equal(ringArcPercent(-1,250000),0);
  assert.equal(ringArcPercent(300000,250000),100);
  assert.equal(ringArcPercent(1,0),0);
});

test("daily ring reveals on hover and keyboard focus, pins on tap, and dismisses", () => {
  assert.equal(nextRingMode("closed","enter"),"hover");
  assert.equal(nextRingMode("hover","leave"),"closed");
  assert.equal(nextRingMode("closed","focus"),"focus");
  assert.equal(nextRingMode("focus","blur"),"closed");
  assert.equal(nextRingMode("closed","toggle"),"pinned");
  assert.equal(nextRingMode("hover","toggle"),"pinned");
  assert.equal(nextRingMode("pinned","leave"),"pinned");
  assert.equal(nextRingMode("pinned","toggle"),"closed");
  for (const mode of ["closed","hover","focus","pinned"]) assert.equal(nextRingMode(mode,"dismiss"),"closed");
});

test("both daily indicators use the accessible ring; weekly usage retains its bar", () => {
  const assistant=readFileSync(new URL("../app/account/study-assistant.tsx",import.meta.url),"utf8");
  const ring=readFileSync(new URL("../app/account/daily-usage-ring.tsx",import.meta.url),"utf8");
  const weekly=readFileSync(new URL("../app/account/chat-usage-window.tsx",import.meta.url),"utf8");
  assert.match(assistant,/<DailyUsageRing usage=\{usage\} placement="header"\/>/);
  assert.match(assistant,/<DailyUsageRing usage=\{usage\} placement="sidebar"\/>/);
  assert.match(assistant,/<ChatUsageWindow label="Weekly limit" window=\{usage.weekly\}\/>/);
  assert.doesNotMatch(assistant,/<ChatUsageWindow label="Daily limit"/);
  assert.match(ring,/aria-expanded=\{visible\}/);
  assert.match(ring,/aria-controls=\{detailsId\}/);
  assert.match(ring,/hidden=\{!visible\}/);
  assert.match(ring,/onPointerEnter/);
  assert.match(ring,/onClick/);
  assert.match(ring,/remainingText/);
  assert.match(ring,/percentText/);
  assert.match(weekly,/role="progressbar"/);
});

test("floating sidebar tooltip aligns below the ring and stays in the viewport", () => {
  assert.deepEqual(ringPopupPosition({top:350,bottom:394,right:500},{width:1440,height:900},190),{left:250,top:394,width:250,maxHeight:498});
  assert.deepEqual(ringPopupPosition({top:500,bottom:544,right:285},{width:320,height:720},190),{left:35,top:544,width:250,maxHeight:168});
  assert.deepEqual(ringPopupPosition({top:650,bottom:694,right:40},{width:320,height:720},190),{left:8,top:460,width:250,maxHeight:642});
  assert.deepEqual(ringPopupPosition({top:100,bottom:144,right:318},{width:320,height:720},190),{left:62,top:144,width:250,maxHeight:568});
});

test("sidebar tooltip is portalled and fixed, while the header keeps its original positioning", () => {
  const ring=readFileSync(new URL("../app/account/daily-usage-ring.tsx",import.meta.url),"utf8");
  const css=readFileSync(new URL("../app/account/daily-usage-ring.module.css",import.meta.url),"utf8");
  assert.match(ring,/placement === "sidebar" && visible \? createPortal\(tooltip, document.body\) : tooltip/);
  assert.match(css,/\.sidebarDetails \{[^}]*position:\s*fixed/s);
  assert.match(css,/\.headerDetails \{[^}]*position:\s*absolute/s);
});

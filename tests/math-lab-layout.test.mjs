import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const source = ts.createSourceFile(
  "App.tsx",
  readFileSync(new URL("../math-lab/src/App.tsx", import.meta.url), "utf8"),
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
);

function elements(name) {
  const matches = [];
  function visit(node) {
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
      node.tagName.getText(source) === name) matches.push(node);
    ts.forEachChild(node, visit);
  }
  visit(source);
  return matches;
}

test("MathSpace shares one dashboard and visualization between mobile and desktop", () => {
  // CSS-hidden React trees still mount state, effects, resize observers, and canvases.
  // Keep the active content outside the separately responsive navigation wrappers.
  for (const name of ["main", "AnimatePresence", "Dashboard", "ModuleContent", "Sidebar", "BottomNav"]) {
    assert.equal(elements(name).length, 1, `${name} should have exactly one mount location`);
  }
  const main = elements("main")[0];
  const mainNode = main.parent;
  assert.ok(mainNode.getText(source).includes("<ModuleContent"));
  assert.ok(mainNode.getText(source).includes("<Dashboard"));
  assert.ok(!mainNode.getText(source).includes("md:hidden"));
});

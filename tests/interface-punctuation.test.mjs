import assert from "node:assert/strict";
import test from "node:test";
import { readdirSync, readFileSync } from "node:fs";
import { displayLabel } from "../lib/display-label.ts";

test("the interface and bundled learning modules have no legacy middle-dot separator", () => {
  const walk = directory => {
    for (const item of readdirSync(directory, {withFileTypes:true})) {
      const path = directory + "/" + item.name;
      if (item.isDirectory()) {
        if (item.name !== "generated") walk(path);
      } else if (/\.(?:tsx?|css|json|html|svg)$/.test(item.name)) {
        assert.doesNotMatch(readFileSync(path,"utf8"), /\u00b7/, path);
      }
    }
  };
  for (const dir of ["app","lib","modules","math-lab/src"]) walk(dir);
  assert.equal(displayLabel("2026–2027 \u00b7 Semester 1"),"2026–2027 - Semester 1");
  assert.equal(displayLabel("library add \u00b7 The Book"),"library add - The Book");
  assert.equal(displayLabel("Semester 2"),"Semester 2");
});

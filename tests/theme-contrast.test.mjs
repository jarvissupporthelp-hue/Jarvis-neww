import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css=readFileSync(new URL("../app/globals.css",import.meta.url),"utf8");
const math=readFileSync(new URL("../math-lab/src/index.css",import.meta.url),"utf8");
function palette(block) {
  return Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[\da-fA-F]{6});/g)].map(([,name,value])=>[name,value]));
}
function luminance(hex){
  assert.match(hex,/^#[\da-f]{6}$/i);
  const rgb=hex.slice(1).match(/../g).map(channel=>parseInt(channel,16)/255)
    .map(value=>value<=0.04045?value/12.92:((value+0.055)/1.055)**2.4);
  return rgb[0]*0.2126+rgb[1]*0.7152+rgb[2]*0.0722;
}
function contrast(a,b){
  const values=[luminance(a),luminance(b)].sort((x,y)=>y-x);
  return (values[0]+0.05)/(values[1]+0.05);
}
test("dark and light themes keep text and semantic status foregrounds readable",()=>{
  for(const block of [css.match(/:root\s*\{([^}]+)\}/)[1],css.match(/html\[data-theme="light"\]\s*\{([^}]+)\}/)[1]]){
    const colors=palette(block);
    const pairs=[
      ["text","app-bg"],["text","panel"],["text","panel-raised"],["muted","panel"],["muted","panel-raised"],
      ["success-text","panel"],["success-text","panel-raised"],["success-text","success-surface"],
      ["danger-text","danger-surface"],["warning-text","warning-surface"],
      ["text","highlight"],["muted","highlight"],
    ];
    for(const [foreground,background] of pairs){
      const ratio=contrast(colors[foreground],colors[background]);
      assert.ok(ratio>=4.5,`${foreground} on ${background}: ${ratio.toFixed(2)}`);
    }
  }
  assert.match(css,/\.jarvis-status-success\s*\{[^}]*background: var\(--success-surface\);[^}]*color: var\(--success-text\)/);
  assert.match(css,/\.jarvis-theme-surface\s*\{[^}]*background: var\(--panel-raised\);[^}]*color: var\(--text\)/);
});
test("MathSpace muted text and green accents are legible on its dark surfaces",()=>{
  const colors=palette(math.match(/:root\s*\{([^}]+)\}/)[1]);
  for(const foreground of ["text-muted","accent-green"]) for(const surface of ["bg-primary","bg-secondary","bg-tertiary"])
    assert.ok(contrast(colors[foreground],colors[surface])>=4.5,`${foreground} / ${surface}`);
});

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
      ["text","highlight"],["muted","highlight"],["subtle","highlight"],["subtle","panel-raised"],
      ["subtle","input"],["blue","panel"],["blue","panel-raised"],["success-text","highlight"],["success-text","sidebar"],["success-text","input"],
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
  for(const foreground of ["text-muted","text-secondary","accent-green","accent-blue","accent-cyan","accent-teal","accent-red","accent-violet","accent-pink","accent-amber"]) for(const surface of ["bg-primary","bg-secondary","bg-tertiary"])
    assert.ok(contrast(colors[foreground],colors[surface])>=4.5,`${foreground} / ${surface}`);
});


test("dark green text remains high contrast, including active selections and MathSpace",()=>{
  const dark=palette(css.match(/:root\s*\{([^}]+)\}/)[1]);
  const mathColors=palette(math.match(/:root\s*\{([^}]+)\}/)[1]);
  for(const surface of ["app-bg","sidebar","panel","panel-raised","input","highlight","success-surface"])
    assert.ok(contrast(dark["success-text"],dark[surface])>=7,surface);
  // Color mixes used by the MathSpace navigation and selected controls add a
  // colored tint (up to 15%) over the dark surface; test the worst such tint.
  function mixed(a,b,fraction){
    return "#"+[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*fraction+parseInt(b.slice(i,i+2),16)*(1-fraction)).toString(16).padStart(2,"0")).join("");
  }
  for(const foreground of ["accent-green","accent-blue","accent-cyan","accent-teal","accent-red","accent-violet","accent-pink","accent-amber"]){
    const color=mathColors[foreground];
    assert.ok(contrast(color,mixed(color,mathColors["bg-tertiary"],.15))>=4.5,foreground);
  }
  assert.match(css,/\.ui-overview-metric\[data-tone="green"\] \.ui-metric-icon \{ color:var\(--success-text\); background:var\(--success-surface\)/);
});

test("explicitly colored panels and the dark Arena are not overwritten by light defaults",()=>{
  const arena=readFileSync(new URL("../app/arena/arena.module.css",import.meta.url),"utf8");
  assert.match(css,/:where\(:not\(\[class\*="bg-"\],\.jarvis-theme-surface,\.jarvis-theme-selected,\.jarvis-status-success/);
  const game=arena.match(/\.gamePanel\s*\{([^}]+)\}/)[1];
  const colors=palette(game);
  for(const key of ["text","muted","subtle","success-text","violet","blue"])
    for(const bg of ["panel","panel-raised","input"]) assert.ok(contrast(colors[key],colors[bg])>=4.5,key+"/"+bg);
  // White labels on the primary gradient need enough contrast at each endpoint.
  const primary=css.match(/\.jarvis-app \.jarvis-primary-button \{([^}]+)\}/)[1];
  const gradient=primary.match(/linear-gradient\([^)]*\)/)[0];
  for(const color of gradient.match(/#[\da-f]{6}/gi)) assert.ok(contrast("#ffffff",color)>=4.5,color);
});

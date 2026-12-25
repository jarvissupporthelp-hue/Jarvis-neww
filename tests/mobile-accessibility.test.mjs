import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const css = read("app/globals.css");

test("calendar grid, week controls and editor can shrink without hiding page content", () => {
  assert.match(css, /\.ui-calendar\s*\{[^}]*grid-template-columns:minmax\(0,1fr\)/);
  assert.match(css, /\.ui-calendar-week-controls > div\s*\{[^}]*min-width:0;[^}]*flex:1;[^}]*overflow-wrap:anywhere/);
  assert.match(css, /\.ui-calendar-editor, \.ui-calendar-editor fieldset\s*\{[^}]*min-inline-size:0;[^}]*max-inline-size:100%/);
});

test("mobile editable fields use a legible 16px font and 44px touch height", () => {
  const block = css.split("/* Keyboard-scrollable content and mobile controls.")[1];
  assert.match(block, /@media \(max-width:740px\)/);
  assert.match(block, /:is\(input[^\n]+select,textarea\)\s*\{[^}]*font-size:16px !important;[^}]*max-inline-size:100%;[^}]*min-height:44px/);
  const math = read("math-lab/src/index.css");
  assert.match(math, /@media \(max-width:740px\)\s*\{\s*input\[type=number\], input\[type=text\], select, textarea\s*\{[^}]*font-size:16px !important/);
  assert.doesNotMatch(css, /user-scalable\s*[:=]\s*no/);
});

test("wide tables, code samples and circuit diagrams are named keyboard-scrollable regions", () => {
  const paths = [
    ["modules/academics/workspace.tsx",3],
    ["modules/learning/code-trace.tsx",1],
    ["app/account/chat-answer.tsx",1],
    ["modules/arena/games/LogicCircuitLab.tsx",2],
  ];
  for (const [path,count] of paths) {
    const tags = [...read(path).matchAll(/<div[^>]*className="[^"]*jarvis-scroll-region[^"]*"[^>]*>/g)].map(match=>match[0]);
    assert.equal(tags.length,count,path);
    for (const tag of tags) {
      assert.match(tag,/tabIndex=\{0\}/,path);
      assert.match(tag,/role="region"/,path);
      assert.match(tag,/aria-label=\{t\("Scrollable /,path);
    }
  }
  const translations=read("lib/interface-copy.ts");
  for(const key of ["grade table","timetable","code example","truth table","circuit diagram"])
    assert.match(translations,new RegExp('"Scrollable '+key+'"\\s*:\\s*\\["[^"]+", "[^"]+", "[^"]+"\\]'));
});

test("short dialogs keep the conversation, composer and avatar controls scrollable", () => {
  const panel = read("app/account/study-assistant.module.css");
  assert.match(panel, /\.panel\s*\{[^}]*overflow-y: auto/);
  assert.match(panel, /\.panel :global\(\.jarvis-chat-history\)\s*\{[^}]*min-block-size: 8rem/);
  assert.doesNotMatch(read("app/account/study-assistant.tsx").match(/<dialog[^>]*>/)?.[0] ?? "", /overflow-hidden/);
  assert.match(css, /@media \(max-height: 480px\)\s*\{\s*\.jarvis-avatar-dialog\s*\{[^}]*overflow-y: auto/);
  assert.match(css, /\.jarvis-avatar-gallery\s*\{[^}]*max-height: max\(7rem, 42dvh\)/);
});

test("populated dashboard and administration wrap long names and offering labels", () => {
  assert.match(css, /\.ui-overview\s*\{[^}]*grid-template-columns:minmax\(0,1fr\)[^}]*overflow-wrap:anywhere/);
  assert.match(css, /\.ui-next-content\s*\{[^}]*min-width:0;[^}]*width:100%;[^}]*grid-template-columns:minmax\(0,1fr\)/);
  assert.match(css, /\.jarvis-admin-body\s*\{[^}]*min-width: 0;[^}]*overflow-wrap: anywhere/);
  assert.match(css, /\.jarvis-admin-body > fieldset\s*\{[^}]*min-inline-size: 0;[^}]*max-inline-size: min\(100%,740px\)/);
  assert.match(css, /\.jarvis-assignment-row\s*\{[^}]*flex-wrap:wrap/);
  assert.match(css, /\.jarvis-assignment-row > span\s*\{[^}]*min-width:0;[^}]*overflow-wrap:anywhere/);
  assert.match(read("app/account/admin-workspace.tsx"), /className="jarvis-assignment-row"/);
  assert.match(read("app/account/account-form.tsx"), /className="jarvis-account-status-copy text-sm"/);
});

test("user directory uses the full available width and only renders account details after selection", () => {
  assert.match(css, /\.jarvis-admin-body\.jarvis-admin-users > fieldset\s*\{[^}]*width: 100%;[^}]*max-inline-size: 100%/);
  assert.match(css, /\.jarvis-main-area > main\.jarvis-account-page:has\(\.jarvis-admin-users\)\s*\{[^}]*max-width: none/);
  assert.match(css, /\.jarvis-admin-table-region\s*\{[^}]*min-width:0;[^}]*max-width:100%;[^}]*overflow-x:auto/);
  assert.match(read("app/account/admin-console-panels.tsx"), /className="jarvis-admin-table jarvis-people-table"/);
  assert.match(css, /\.jarvis-directory\.has-selection \.jarvis-directory-list\s*\{\s*display:none/);
  assert.match(css, /@container jarvis-people \(min-width: 740px\)[\s\S]*?\.jarvis-directory\.has-selection \.jarvis-directory-grid\s*\{/);
  const admin=read("app/account/admin-workspace.tsx");
  assert.match(admin,/\{user && <div className="jarvis-directory-detail">/);
  assert.match(admin,/jarvis-directory-clear-selection/);
  assert.match(admin,/href="#user-invitations"/);
  assert.match(read("app/account/account-form.tsx"),/id="user-invitations" className="jarvis-admin-invitations"/);
});

test("chat composer omits redundant keyboard instructions without changing shortcuts",()=>{
  const composer=read("app/account/study-assistant.tsx");
  assert.doesNotMatch(composer,/Enter to send|Shift \+ Enter for a new line/);
  assert.match(composer,/event\.key === "Enter" && !event\.shiftKey && !event\.nativeEvent\.isComposing/);
  assert.match(composer,/event\.currentTarget\.form\?\.requestSubmit\(\)/);
  assert.match(css,/\.jarvis-chat-compose-footer\s*\{[^}]*justify-content:flex-end/);
});

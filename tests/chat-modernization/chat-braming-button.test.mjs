import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../../src/app/chat/page.tsx", import.meta.url), "utf8");
const header = page.slice(page.indexOf('title="아이디어 메모 창 열기"'), page.indexOf('{/* Artifact toggle */}'));

test("brainstorming link follows the existing idea memo button and opens a new window", () => {
  assert.match(header, /📋 아이디어 메모\s*<\/button>\s*\{isInternalAdmin && \(\s*<a/);
  assert.match(header, /href="\/braming"/);
  assert.match(header, /target="_blank"/);
  assert.match(header, /rel="noopener noreferrer"/);
  assert.match(header, /title="브레인스토밍 새 창으로 열기"/);
  assert.match(header, /aria-label="브레인스토밍 새 창으로 열기"/);
  assert.match(header, /🧠 브레인스토밍 ↗/);
  assert.match(header, /textDecoration: "none"/);
  assert.doesNotMatch(header.slice(header.indexOf("<a")), /onClick=/);
});

test("existing administrator check gates the link and mobile layout has a 44px target", () => {
  assert.match(page, /const \[currentUser, setCurrentUser\] = useState<CurrentUser \| null>\(null\)/);
  assert.match(page, /const isInternalAdmin = Boolean\(currentUser\?\.is_internal_admin\)/);
  assert.match(header, /\{isInternalAdmin && \(\s*<a/);
  const link = header.slice(header.indexOf("<a"));
  assert.match(link, /screenSize === "mobile" \? \{ width: "100%", minHeight: "44px"/);
  assert.match(page, /display: showMobileControls \? "grid" : "none"/);
});

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";

const EXPECTED_SIDEBAR_HREFS = [
  "dashboard.html",
  "library.html",
  "notes.html",
  "mindmap.html",
  "flashcards.html",
  "quiz.html",
  "planner.html",
  "analytics.html",
  "library.html?filter=favorites",
  "profile.html",
  "help.html",
];

const APP_SIDEBAR_PAGES = [
  "dashboard.html",
  "library.html",
  "notes.html",
  "mindmap.html",
  "flashcards.html",
  "quiz.html",
  "planner.html",
  "analytics.html",
  "profile.html",
];

test("all app pages expose a consistent sidebar with Study Planner and Study Analytics", () => {
  const frontendDir = path.resolve(import.meta.dirname, "..", "..", "frontend");

  for (const page of APP_SIDEBAR_PAGES) {
    const html = fs.readFileSync(path.join(frontendDir, page), "utf8");
    const sidebarMatch = html.match(/<aside id="app-sidebar"[\s\S]*?<\/aside>/);
    assert.ok(sidebarMatch, `Missing #app-sidebar in ${page}`);

    const sidebarHtml = sidebarMatch[0];
    const hrefs = [...sidebarHtml.matchAll(/<a[^>]+href="([^"]+)"[^>]*class="[^"]*sidebar-item[^"]*"/g)]
      .map((match) => match[1])
      .filter((href) => href !== "javascript:void(0)");

    assert.deepEqual(
      hrefs,
      EXPECTED_SIDEBAR_HREFS,
      `Sidebar links mismatch in ${page}: expected consistent navigation including Study Planner and Study Analytics`
    );

    const activePattern = new RegExp(`href="${page.replace(".", "\\.")}"[^>]*class="[^"]*\\bactive\\b`);
    assert.match(sidebarHtml, activePattern, `Expected ${page} sidebar item to be marked active`);
  }
});

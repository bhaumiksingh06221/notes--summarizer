import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createServer } from "node:http";
import { test } from "node:test";
import { createApp } from "../src/app.js";
import { InMemoryRepository } from "../src/repository/databaseRepository.js";

test("health endpoint exposes PWA and mobile readiness metadata", async () => {
  const app = createApp({ repository: new InMemoryRepository() });
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as any).port;

  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, "ok");
    assert.equal(body.pwa, true);
    assert.equal(body.mobileOriginsSupported, true);
    assert.ok(typeof body.version === "string" && body.version.length > 0);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("CORS allows Capacitor and local mobile WebView origins", async () => {
  const app = createApp({ repository: new InMemoryRepository() });
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as any).port;

  try {
    for (const origin of ["capacitor://localhost", "ionic://localhost", "https://localhost"]) {
      const preflight = await fetch(`http://127.0.0.1:${port}/api/health`, {
        method: "OPTIONS",
        headers: { Origin: origin },
      });
      assert.equal(preflight.status, 204);
      assert.equal(preflight.headers.get("access-control-allow-origin"), origin);
      assert.equal(preflight.headers.get("x-mobile-cors"), "enabled");
      assert.equal(preflight.headers.get("vary"), "Origin");
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("PWA manifest, service worker, icons, and Capacitor Android assets are valid", () => {
  const rootDir = path.resolve(import.meta.dirname, "..", "..");
  const manifestPath = path.join(rootDir, "frontend", "manifest.webmanifest");
  const swPath = path.join(rootDir, "frontend", "sw.js");

  assert.equal(fs.existsSync(manifestPath), true);
  assert.equal(fs.existsSync(swPath), true);

  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.start_url, "/dashboard.html");
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 3);

  for (const iconFile of ["icon-192.png", "icon-512.png", "icon-maskable-512.png", "apple-touch-icon.png"]) {
    const iconPath = path.join(rootDir, "frontend", "icons", iconFile);
    assert.equal(fs.existsSync(iconPath), true, `Missing ${iconFile}`);
    const bytes = fs.readFileSync(iconPath);
    assert.equal(bytes[0], 137);
    assert.equal(bytes[1], 80);
    assert.equal(bytes[2], 78);
    assert.equal(bytes[3], 71);
  }

  assert.equal(fs.existsSync(path.join(rootDir, "capacitor.config.ts")), true);
});

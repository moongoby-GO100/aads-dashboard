import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, copyFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const fingerprintPattern = /^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/;
const fingerprint = Array(32).fill("AB").join(":");

test("assetlinks is a valid array with valid Android targets", () => {
  const statements = JSON.parse(readFileSync(join(root, "public/.well-known/assetlinks.json"), "utf8"));
  assert.ok(Array.isArray(statements));
  for (const { target } of statements) {
    assert.equal(target.package_name, "kr.newtalk.aads.agent");
    assert.ok(Array.isArray(target.sha256_cert_fingerprints));
    assert.ok(target.sha256_cert_fingerprints.length > 0);
    for (const value of target.sha256_cert_fingerprints) assert.match(value, fingerprintPattern);
  }
});

test("fingerprint setter validates before modifying the file", () => {
  const dir = mkdtempSync(join(tmpdir(), "assetlinks-"));
  try {
    mkdirSync(join(dir, "scripts"));
    mkdirSync(join(dir, "public/.well-known"), { recursive: true });
    copyFileSync(join(root, "scripts/set-assetlinks-fingerprint.mjs"), join(dir, "scripts/set-assetlinks-fingerprint.mjs"));
    const dest = join(dir, "public/.well-known/assetlinks.json");
    writeFileSync(dest, "original\n");
    const run = (...args) => spawnSync(process.execPath, [join(dir, "scripts/set-assetlinks-fingerprint.mjs"), ...args]);
    for (const args of [[], ["bad"], [fingerprint.toLowerCase()], [fingerprint, fingerprint]]) {
      assert.notEqual(run(...args).status, 0);
      assert.equal(readFileSync(dest, "utf8"), "original\n");
    }
    assert.equal(run(fingerprint).status, 0);
    assert.deepEqual(JSON.parse(readFileSync(dest, "utf8")), [{
      relation: ["delegate_permission/common.handle_all_urls"],
      target: { namespace: "android_app", package_name: "kr.newtalk.aads.agent", sha256_cert_fingerprints: [fingerprint] },
    }]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("middleware exposes only the exact assetlinks path", async () => {
  // Execute the actual middleware with lightweight NextResponse substitutes.
  const source = readFileSync(join(root, "src/middleware.ts"), "utf8")
    .replace('import { NextRequest, NextResponse } from "next/server";', "")
    .replaceAll(": NextRequest", "")
    .replace("export async function middleware", "async function middleware")
    .replace("export const config", "const config");
  const NextResponse = {
    next: () => ({ status: 200 }),
    redirect: (url) => ({ status: 307, location: url.toString() }),
    rewrite: (url) => ({ status: 200, rewrite: url.toString() }),
  };
  const { middleware, config } = runInNewContext(`${source}\n;({ middleware, config })`, { NextResponse, URL });
  const matches = new RegExp(`^${config.matcher[0]}$`);
  for (const pathname of ["/.well-known/assetlinks.json", "/.well-known/other.json", "/.well-known/assetlinks.jsonx", "/chat"]) {
    const url = new URL(pathname, "https://aads.newtalk.kr");
    const result = await middleware({ url: url.toString(), nextUrl: url, headers: new Headers({ host: url.host }), cookies: { get: () => undefined } });
    if (pathname === "/.well-known/assetlinks.json") {
      assert.equal(result.status, 200);
      assert.equal(matches.test(pathname), false);
    } else {
      assert.equal(result.status, 307);
      assert.equal(new URL(result.location).pathname, "/login");
      assert.equal(matches.test(pathname), true);
    }
  }
  const hostMatcher = config.matcher[1];
  assert.equal(hostMatcher.source, "/.well-known/assetlinks.json");
  const hostPattern = new RegExp(`^${hostMatcher.has[0].value}$`);
  for (const [host, destination] of [["kakaobot.newtalk.kr", "/kakaobot"], ["fb.newtalk.kr", "/login"], ["unni.newtalk.kr", "/"], ["gomyunghee.newtalk.kr", "/"]]) {
    assert.ok(hostPattern.test(host));
    const url = new URL(`https://${host}/.well-known/assetlinks.json`);
    const result = await middleware({ url: url.toString(), nextUrl: url, headers: new Headers({ host }), cookies: { get: () => undefined } });
    assert.equal(result.status, 307);
    assert.equal(new URL(result.location).pathname, destination);
  }
  assert.equal(hostPattern.test("aads.newtalk.kr"), false);
});

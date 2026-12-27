import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  buildChromeIntentUrl,
  detectInstagramInAppBrowser,
  INSTAGRAM_BROWSER_COPY,
} from "../src/lib/instagram.ts";

test("detects Instagram's iOS and Android in-app browsers", () => {
  const ios =
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 253.0.0.11.117";
  const android =
    "Mozilla/5.0 (Linux; Android 13; SM-S918B Build/TP1A.220624.014; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/113.0.0.0 Mobile Safari/537.36 Instagram 270.0.0.0.90 Android";
  assert.deepEqual(detectInstagramInAppBrowser(ios), {
    isInstagram: true,
    platform: "ios",
  });
  assert.deepEqual(detectInstagramInAppBrowser(android), {
    isInstagram: true,
    platform: "android",
  });
});

test("ignores normal browsers and handles missing user agents", () => {
  const safari =
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";
  const chrome =
    "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/113.0.0.0 Mobile Safari/537.36";
  assert.deepEqual(detectInstagramInAppBrowser(safari), {
    isInstagram: false,
    platform: null,
  });
  assert.deepEqual(detectInstagramInAppBrowser(chrome), {
    isInstagram: false,
    platform: null,
  });
  assert.deepEqual(detectInstagramInAppBrowser(undefined), {
    isInstagram: false,
    platform: null,
  });
});

test("modal copy is exact and browser-agnostic", () => {
  const copy = INSTAGRAM_BROWSER_COPY;
  assert.equal(copy.title, "Open in your browser");
  assert.equal(
    copy.description,
    "Enjoy uninterrupted music and synced lyrics. For the best 290 FM experience.",
  );
  assert.equal(copy.openInBrowser, "Open in Browser");
  assert.equal(copy.copyLink, "Copy Link");
  assert.equal(copy.linkCopied, "Link copied");
  assert.equal(copy.continueHere, "Continue here");
  assert.deepEqual([...copy.steps], [
    "Tap the three-dot menu.",
    "Select the option to open in your browser.",
  ]);
  for (const text of [
    copy.title,
    copy.description,
    copy.openInBrowser,
    copy.copyLink,
    copy.linkCopied,
    copy.continueHere,
    ...copy.steps,
  ]) {
    assert.doesNotMatch(text, /Safari|Chrome|iOS|Android|iPhone|iPad/i);
  }
});

test("modal removes window.open and triggers the Android intent from the click handler", () => {
  const source = readFileSync(
    new URL("../src/components/instagram-browser-modal.tsx", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(source, /window\.open\s*\(/);
  assert.match(source, /buildChromeIntentUrl\(window\.location\.href\)/);
  assert.match(source, /window\.location\.assign\(intentUrl\)/);
});

test("Chrome intent URL targets Chrome and preserves path, query and hash", () => {
  const href = "https://290-fm.vercel.app/radio/player?track=42&mode=kinetic#lyrics";
  const intent = buildChromeIntentUrl(href);
  assert.equal(
    intent,
    "intent://290-fm.vercel.app/radio/player?track=42&mode=kinetic#lyrics" +
      "#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=" +
      encodeURIComponent(href) +
      ";end",
  );
  assert.equal(intent.split("#").length - 1, 2);
  assert.ok(intent.endsWith(";end"));
});

test("Chrome intent URL handles the root path and non-default ports", () => {
  const root = buildChromeIntentUrl("https://290-fm.vercel.app/");
  assert.equal(
    root,
    "intent://290-fm.vercel.app/#Intent;scheme=https;package=com.android.chrome;" +
      "S.browser_fallback_url=" +
      encodeURIComponent("https://290-fm.vercel.app/") +
      ";end",
  );
  const local = buildChromeIntentUrl("http://localhost:3000/?a=1#b");
  assert.match(local, /^intent:\/\/localhost:3000\/\?a=1#b#Intent;scheme=http;/);
  assert.match(local, /package=com\.android\.chrome;/);
});

import test from "node:test";
import assert from "node:assert/strict";
import {
  detectInstagramInAppBrowser,
  externalBrowserInstructions,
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

test("manual instructions match the detected platform", () => {
  assert.match(externalBrowserInstructions("ios"), /Open in Safari/);
  assert.match(externalBrowserInstructions("android"), /Open in Chrome/);
  assert.match(externalBrowserInstructions(null), /Safari, Chrome/);
});

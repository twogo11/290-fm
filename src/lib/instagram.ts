export type InAppPlatform = "ios" | "android";

export interface InAppBrowserInfo {
  isInstagram: boolean;
  platform: InAppPlatform | null;
}

/**
 * Detect Instagram's embedded iOS WKWebView / Android Custom Tab.
 * Instagram appends its own token to the platform's standard user agent:
 *   iOS:     "... iPhone ... Mobile/15E148 Instagram 253.0.0.11.117"
 *   Android: "... Android ... Mobile Safari/537.36 Instagram 270.0.0.0.90 Android"
 */
export function detectInstagramInAppBrowser(userAgent: string | undefined | null): InAppBrowserInfo {
  const ua = userAgent ?? "";
  const isInstagram = /\binstagram\b/i.test(ua);
  if (!isInstagram) return { isInstagram: false, platform: null };
  if (/iPhone|iPad|iPod/i.test(ua)) return { isInstagram: true, platform: "ios" };
  if (/Android/i.test(ua)) return { isInstagram: true, platform: "android" };
  return { isInstagram: true, platform: null };
}

/** Steps shown when Instagram blocks launching an external browser directly. */
export function externalBrowserInstructions(platform: InAppPlatform | null): string {
  if (platform === "ios") {
    return "Tap the ••• menu in the top-right corner of Instagram, then choose “Open in Safari”.";
  }
  if (platform === "android") {
    return "Tap the ⋮ menu in the top-right corner of Instagram, then choose “Open in Chrome” or your browser.";
  }
  return "Use Instagram’s top-right menu to open this page in Safari, Chrome, or another browser.";
}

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

/**
 * Build a Chrome-specific Android Intent URL that preserves the page's path,
 * query string, and hash. Chrome parses Intent URIs by splitting on the last
 * "#", so the original hash can live before the "#Intent;" marker.
 */
export function buildChromeIntentUrl(href: string): string {
  const url = new URL(href);
  const scheme = url.protocol.replace(/:$/, "");
  const data = `${url.host}${url.pathname}${url.search}${url.hash}`;
  return `intent://${data}#Intent;scheme=${scheme};package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(url.href)};end`;
}

/** Browser-agnostic, user-facing copy shared by the Instagram browser modal. */
export const INSTAGRAM_BROWSER_COPY = {
  title: "Open in your browser",
  description: "Enjoy uninterrupted music and synced lyrics. For the best 290 FM experience.",
  openInBrowser: "Open in Browser",
  copyLink: "Copy Link",
  linkCopied: "Link copied",
  continueHere: "Continue here",
  steps: [
    "Tap the three-dot menu.",
    "Select the option to open in your browser.",
  ],
} as const;

/**
 * Cross-WebView safe AbortSignal timeout helper.
 * Uses native AbortSignal.timeout(ms) when available and falls back to
 * AbortController + setTimeout for older Android WebViews (Chrome < 103).
 */
export function createTimeoutSignal(ms: number): AbortSignal {
  if (typeof AbortSignal !== "undefined" && typeof (AbortSignal as any).timeout === "function") {
    return (AbortSignal as any).timeout(ms);
  }
  const controller = new AbortController();
  setTimeout(() => controller.abort(new Error(`Timeout after ${ms}ms`)), ms);
  return controller.signal;
}

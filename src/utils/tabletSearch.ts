/**
 * Tablet & Phone Soft-Keyboard Search Ergonomics, A–Z Quick-Jump, & Expandable Notes Helpers
 */

export function isTouchPrimaryDevice(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (window.matchMedia?.("(pointer: coarse)")?.matches) return true;
  } catch {}
  if (typeof navigator !== "undefined" && (navigator.maxTouchPoints ?? 0) > 0) {
    return true;
  }
  return false;
}

export function shouldAutoFocusSearch(): boolean {
  return !isTouchPrimaryDevice();
}

export function isCompactKeyboardViewport(
  viewportHeight: number,
  windowHeight: number
): boolean {
  if (!Number.isFinite(viewportHeight) || !Number.isFinite(windowHeight)) {
    return false;
  }
  return windowHeight - viewportHeight >= 140 || viewportHeight <= 560;
}

export function extractInitialBucket(label: string): string {
  const normalized = (label || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .replace(/^[^A-Za-z0-9\p{L}]+/u, "");
  if (!normalized) return "";
  const first = normalized[0].toUpperCase();
  return /^[A-Z]$/.test(first) ? first : "#";
}

export function buildAvailableLetters(labels: string[]): string[] {
  const set = new Set<string>();
  for (const label of labels) {
    const bucket = extractInitialBucket(label);
    if (bucket) set.add(bucket);
  }
  const letters = Array.from(set).filter((c) => c !== "#").sort((a, b) => a.localeCompare(b));
  if (set.has("#")) {
    letters.push("#");
  }
  return letters;
}

export function matchesInitialLetter(label: string, letter: string | null): boolean {
  if (!letter) return true;
  return extractInitialBucket(label) === letter;
}

export function isNoteExpandable(notes?: string | null): boolean {
  const trimmed = (notes || "").trim();
  if (!trimmed) return false;
  return trimmed.length > 90 || trimmed.includes("\n");
}

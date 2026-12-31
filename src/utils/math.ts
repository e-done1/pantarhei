/**
 * Pure numeric and statistical helpers shared across telemetry analytics,
 * comparison matrices, step triggers, and precision rulers.
 */

/**
 * Returns `value` when it is a finite number, or `fallback` otherwise.
 * Accepts numeric strings safely when `coerceString` is true (default `true`).
 */
export function safeNum(value: unknown, fallback = 0, coerceString = true): number {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : fallback;
  }
  if (coerceString && typeof value === "string" && value.trim().length > 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
}

/**
 * Clamps a numeric value to the closed interval `[min, max]`.
 */
export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

/**
 * Computes the statistical median of a numeric array.
 * Returns `0` for an empty array without mutating the input.
 */
export function medianOf(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Rounds a number to the specified number of decimal places.
 */
export function roundTo(value: number, decimals = 2): number {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** Math.max(0, Math.trunc(decimals));
  return Math.round(value * factor) / factor;
}

/**
 * Formats a brew ratio (`1:X.Y`) safely, returning `"1:—"` if either input is non-finite or `dose <= 0`.
 */
export function formatSafeRatio(dose: number, output: number, decimals = 1): string {
  if (!Number.isFinite(dose) || !Number.isFinite(output) || dose <= 0 || output < 0) {
    return "1:—";
  }
  return `1:${(output / dose).toFixed(decimals)}`;
}

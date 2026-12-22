/**
 * Pure Precision Ruler Math Helpers
 *
 * Keeps tick geometry, constant-gap spacing, snapping, and brew-ratio yield
 * presets strictly deterministic and unit-testable.
 */

export type RulerSpeedMultiplier = 1 | 5 | 10;

export interface RulerTick {
  value: number;
  offsetPx: number;
  kind: "whole" | "half" | "minor";
  label?: string;
}

export interface RatioPresetItem {
  ratio: number;
  label: string;
  wideLabel: string;
  value: number;
}

export function snapRulerValue(
  value: number,
  min: number,
  max: number,
  step: number,
  decimals = 1
): number {
  const safeStep = Number.isFinite(step) && step > 0 ? step : 0.1;
  const clamped = Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
  const steps = Math.round((clamped - min) / safeStep);
  const snapped = Number((min + steps * safeStep).toFixed(decimals));
  return Math.min(max, Math.max(min, snapped));
}

export function computePixelsPerUnit(params: {
  step: number;
  widthPx: number;
  speed: RulerSpeedMultiplier;
  isWide?: boolean;
}): number {
  const safeStep = params.step > 0 ? params.step : 0.1;
  const basePxPerStep = params.isWide ? 9.2 : 11.2;
  const speedDivisor = params.speed === 10 ? 4 : params.speed === 5 ? 2 : 1;
  return basePxPerStep / safeStep / speedDivisor;
}

function isMultiple(val: number, step: number): boolean {
  if (step <= 0) return false;
  const rem = Math.abs(val / step - Math.round(val / step));
  return rem < 0.001;
}

export function computeRulerTicks(params: {
  value: number;
  min: number;
  max: number;
  step: number;
  majorStep?: number;
  decimals?: number;
  widthPx: number;
  speed: RulerSpeedMultiplier;
  isWide?: boolean;
}): RulerTick[] {
  const { min, max, step, widthPx, speed, isWide = false } = params;
  const decimals = params.decimals ?? (step < 1 ? 1 : 0);
  const majorStep = params.majorStep ?? (step < 1 ? 0.5 : step === 1 ? 5 : step * 5);
  const wholeStep = majorStep * 2;
  const pxPerUnit = computePixelsPerUnit({ step, widthPx, speed, isWide });
  const halfPx = widthPx / 2;
  const halfUnits = halfPx / pxPerUnit + step * 2;

  const startIdx = Math.max(0, Math.floor((params.value - halfUnits - min) / step));
  const endIdx = Math.min(
    Math.ceil((max - min) / step),
    Math.ceil((params.value + halfUnits - min) / step)
  );

  // Skip ultra-dense minor hairlines when zoomed out at 5× / 10×
  const minGapPx = 6;
  const stepGapPx = step * pxPerUnit;
  const minorSkip = stepGapPx < minGapPx ? Math.ceil(minGapPx / stepGapPx) : 1;

  const ticks: RulerTick[] = [];
  const labelStridePx = isWide ? 46 : 48;
  let lastLabelOffset = -Infinity;

  for (let i = startIdx; i <= endIdx; i++) {
    const val = Number((min + i * step).toFixed(decimals));
    if (val > max + 1e-9) break;
    const isWhole = isMultiple(val, wholeStep);
    const isHalf = !isWhole && isMultiple(val, majorStep);
    if (!isWhole && !isHalf && i % minorSkip !== 0) continue;

    const offsetPx = Number(((val - params.value) * pxPerUnit).toFixed(2));
    if (Math.abs(offsetPx) > halfPx + 24) continue;

    let label: string | undefined;
    const shouldTryLabel = isWhole || (speed === 1 && isHalf) || (speed === 5 && isWhole);
    if (shouldTryLabel && offsetPx - lastLabelOffset >= labelStridePx) {
      label = decimals > 0 && !Number.isInteger(val) ? val.toFixed(decimals) : String(Math.round(val));
      lastLabelOffset = offsetPx;
    }

    ticks.push({
      value: val,
      offsetPx,
      kind: isWhole ? "whole" : isHalf ? "half" : "minor",
      ...(label !== undefined ? { label } : {}),
    });
  }

  return ticks;
}

export function computeRatioYieldPresets(
  dose: number,
  minYield: number,
  maxYield: number
): RatioPresetItem[] {
  const safeDose = Number.isFinite(dose) && dose > 0 ? dose : 18.0;
  const ratios = [1.5, 2, 2.5, 3, 4];
  return ratios
    .map((r) => {
      const target = Math.round(safeDose * r * 10) / 10;
      const clamped = Math.min(maxYield, Math.max(minYield, target));
      return {
        ratio: r,
        label: `1:${r}`,
        wideLabel: `1:${r} · ${Math.round(clamped)}g`,
        value: clamped,
      };
    });
}

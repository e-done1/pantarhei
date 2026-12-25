/**
 * Smart Grind Clustered Range Scanner
 *
 * Scans historical shot grind settings per grinder, groups them into 1D density
 * clusters, discards isolated mishaps/one-off typos (requiring >= 3 shots near a
 * value, or >= 2 when history is small), and derives comfortable ruler bounds,
 * tick gaps, and quick-jump presets automatically.
 */

import type { ShotRecord } from "../types/shot.ts";

export interface SmartGrindRange {
  min: number;
  max: number;
  coreMin: number;
  coreMax: number;
  step: number;
  majorStep: number;
  decimals: number;
  presets: number[];
  clusterShotCount: number;
  ignoredOutliers: number;
  hasCluster: boolean;
  summaryBadge: string;
}

export interface ComputeSmartGrindOptions {
  activeGrinder?: string;
  currentValue?: string | number;
  recalledValue?: string | number;
  beanGrind?: string | number;
}

function parseNumericGrind(raw: unknown): number | null {
  if (typeof raw === "number") {
    return Number.isFinite(raw) && raw >= 0 && raw <= 5000 ? raw : null;
  }
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim().replace(",", ".");
  if (!cleaned) return null;
  const match = cleaned.match(/^-?\d+(?:\.\d+)?/);
  if (!match) return null;
  const num = Number(match[0]);
  return Number.isFinite(num) && num >= 0 && num <= 5000 ? num : null;
}

function medianOf(sorted: number[]): number {
  if (sorted.length === 0) return 0;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function getScaleProfile(referenceVal: number, hasDecimals: boolean): {
  clusterGap: number;
  step: number;
  majorStep: number;
  decimals: number;
  fallbackMin: number;
  fallbackMax: number;
  hardMaxPad: number;
} {
  if (referenceVal > 150) {
    return {
      clusterGap: 120,
      step: 10,
      majorStep: 50,
      decimals: 0,
      fallbackMin: 0,
      fallbackMax: Math.max(1200, Math.ceil((referenceVal * 1.5) / 100) * 100),
      hardMaxPad: 300,
    };
  }
  if (referenceVal > 25) {
    const step = hasDecimals ? 0.5 : 1;
    return {
      clusterGap: 12,
      step,
      majorStep: 5,
      decimals: hasDecimals ? 1 : 0,
      fallbackMin: 0,
      fallbackMax: Math.max(100, Math.ceil((referenceVal * 1.5) / 10) * 10),
      hardMaxPad: 25,
    };
  }
  return {
    clusterGap: 1.5,
    step: 0.1,
    majorStep: 0.5,
    decimals: 1,
    fallbackMin: 0,
    fallbackMax: Math.max(12, Math.ceil(referenceVal + 5)),
    hardMaxPad: 5,
  };
}

function roundToStep(value: number, step: number, decimals: number): number {
  const snapped = Math.round(value / step) * step;
  return Number(snapped.toFixed(decimals));
}

function extractShotGrind(shot: ShotRecord): { value: number; grinder?: string } | null {
  const s = shot as any;
  const raw =
    s?.grindSetting ??
    s?.annotations?.grindSetting ??
    s?.workflow?.context?.grinderSetting ??
    s?.bean?.targetGrind;
  const val = parseNumericGrind(raw);
  if (val === null) return null;
  const grinderRaw =
    s?.equipment?.grinder ??
    s?.grinderModel ??
    s?.workflow?.context?.grinderModel ??
    s?.annotations?.grinder;
  return {
    value: val,
    grinder: typeof grinderRaw === "string" && grinderRaw.trim() ? grinderRaw.trim().toLowerCase() : undefined,
  };
}

export function computeSmartGrindRange(
  shots: ShotRecord[] = [],
  options?: ComputeSmartGrindOptions
): SmartGrindRange {
  const currentNum = parseNumericGrind(options?.currentValue);
  const recalledNum = parseNumericGrind(options?.recalledValue);
  const beanNum = parseNumericGrind(options?.beanGrind);
  const anchorVal = currentNum ?? recalledNum ?? beanNum ?? 4.0;
  const targetGrinder = options?.activeGrinder?.trim().toLowerCase() || "";

  const allExtracted: Array<{ value: number; grinder?: string }> = [];
  for (const shot of shots) {
    const entry = extractShotGrind(shot);
    if (entry) allExtracted.push(entry);
  }

  let pool = allExtracted.map((e) => e.value);
  if (targetGrinder) {
    // Isolate active grinder's scale so switching from e.g. 0-10 to 0-1000 um never mixes incompatible units
    const grinderMatches = allExtracted.filter((e) => e.grinder === targetGrinder).map((e) => e.value);
    pool = grinderMatches;
  }

  const sorted = [...pool].sort((a, b) => a - b);
  const hasDecimals = sorted.some((v) => !Number.isInteger(v)) || (currentNum !== null && !Number.isInteger(currentNum));
  const refMedian = sorted.length > 0 ? medianOf(sorted) : anchorVal;
  const profile = getScaleProfile(refMedian, hasDecimals);

  if (sorted.length === 0) {
    const pad = profile.step * 15;
    const coreMin = Math.max(0, roundToStep(anchorVal - pad, profile.step, profile.decimals));
    const coreMax = roundToStep(anchorVal + pad, profile.step, profile.decimals);
    return {
      min: profile.fallbackMin,
      max: Math.max(profile.fallbackMax, coreMax + profile.hardMaxPad),
      coreMin,
      coreMax,
      step: profile.step,
      majorStep: profile.majorStep,
      decimals: profile.decimals,
      presets: [anchorVal, recalledNum, beanNum]
        .filter((v): v is number => v !== null)
        .map((v) => roundToStep(v, profile.step, profile.decimals))
        .filter((v, idx, arr) => arr.indexOf(v) === idx)
        .sort((a, b) => a - b),
      clusterShotCount: 0,
      ignoredOutliers: 0,
      hasCluster: false,
      summaryBadge: "Auto dial",
    };
  }

  // Contiguous 1D density clustering based on scale-appropriate gap
  const clusters: number[][] = [];
  for (const val of sorted) {
    const prevCluster = clusters[clusters.length - 1];
    if (prevCluster && val - prevCluster[prevCluster.length - 1] <= profile.clusterGap) {
      prevCluster.push(val);
    } else {
      clusters.push([val]);
    }
  }

  const minClusterSize = sorted.length < 6 ? 2 : 3;
  const validClusters = clusters.filter((c) => c.length >= minClusterSize);

  let primaryCluster: number[];
  let hasCluster = false;
  if (validClusters.length > 0) {
    hasCluster = true;
    const preferredVal = currentNum ?? recalledNum;
    if (preferredVal !== null) {
      // Pick the valid cluster nearest preferredVal if within 2× gap, otherwise largest cluster
      const nearest = [...validClusters].sort((a, b) => {
        const da = Math.abs(medianOf(a) - preferredVal);
        const db = Math.abs(medianOf(b) - preferredVal);
        return da - db;
      })[0];
      if (Math.abs(medianOf(nearest) - preferredVal) <= profile.clusterGap * 2.5) {
        primaryCluster = nearest;
      } else {
        primaryCluster = [...validClusters].sort((a, b) => b.length - a.length)[0];
      }
    } else {
      primaryCluster = [...validClusters].sort((a, b) => b.length - a.length)[0];
    }
  } else {
    primaryCluster = [...clusters].sort((a, b) => b.length - a.length)[0];
  }

  const clusterMin = primaryCluster[0];
  const clusterMax = primaryCluster[primaryCluster.length - 1];
  const clusterSpan = clusterMax - clusterMin;
  const pad = Math.max(profile.step * 5, clusterSpan * 0.35);

  const coreMin = Math.max(0, roundToStep(clusterMin - pad, profile.step, profile.decimals));
  const coreMax = roundToStep(clusterMax + pad, profile.step, profile.decimals);
  const hardMin = Math.max(0, Math.min(profile.fallbackMin, coreMin));
  const hardMax = Math.max(
    profile.fallbackMax,
    coreMax + profile.hardMaxPad,
    currentNum !== null ? currentNum + profile.hardMaxPad : 0
  );

  // Top 4 most-frequent values inside the primary cluster (+ recalled value if valid)
  const counts = new Map<number, number>();
  for (const val of primaryCluster) {
    const snapped = roundToStep(val, profile.step, profile.decimals);
    counts.set(snapped, (counts.get(snapped) || 0) + 1);
  }
  const topPresets = Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .slice(0, 4)
    .map(([v]) => v);
  if (recalledNum !== null) {
    const snappedRecalled = roundToStep(recalledNum, profile.step, profile.decimals);
    if (!topPresets.includes(snappedRecalled) && snappedRecalled >= hardMin && snappedRecalled <= hardMax) {
      topPresets.push(snappedRecalled);
    }
  }
  const presets = Array.from(new Set(topPresets)).sort((a, b) => a - b).slice(0, 4);

  const ignoredOutliers = Math.max(0, sorted.length - primaryCluster.length);
  const fmt = (n: number) => (profile.decimals > 0 ? n.toFixed(profile.decimals) : String(Math.round(n)));
  const summaryBadge = hasCluster
    ? `Cluster: ${fmt(clusterMin)}–${fmt(clusterMax)} (${primaryCluster.length} shots)`
    : "Auto dial";

  return {
    min: roundToStep(hardMin, profile.step, profile.decimals),
    max: roundToStep(hardMax, profile.step, profile.decimals),
    coreMin,
    coreMax,
    step: profile.step,
    majorStep: profile.majorStep,
    decimals: profile.decimals,
    presets,
    clusterShotCount: primaryCluster.length,
    ignoredOutliers,
    hasCluster,
    summaryBadge,
  };
}

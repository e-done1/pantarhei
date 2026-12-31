/**
 * PantaRhei Multi-Shot Comparison & History Browsing Utilities
 *
 * Pure, deterministic helpers powering the Split-Pane History Studio and
 * 2-5 Shot Graph Overlay Comparator with distinct shot identity colors,
 * multi-mode time alignment, dR/dt + channeling overlays, delta curves,
 * KPI trend summaries, grouping, and diff highlighting.
 */

import type { TelemetryPoint } from "../services/telemetrySimulator.ts";
import type { ShotRecord } from "../types/shot.ts";
import {
  computeDRdtSeries,
  detectChannelingEvents,
  type ChannelSensitivity,
  type ChannelingEvent,
  type DerivativePoint,
} from "./graphAnalytics.ts";
import {
  findFirstDropTime,
  inferStepExitReasons,
  sampleAlignedPointAt,
  type AlignedTelemetryPoint,
} from "./shotComparison.ts";
import type { AppTheme } from "./themePalette.ts";

export const MAX_COMPARE_SHOTS = 5;

export interface ShotCompareColor {
  id: "amber" | "cyan" | "emerald" | "violet" | "rose";
  name: string;
  darkHex: string;
  lightHex: string;
  badgeBg: string;
  badgeBorder: string;
  badgeText: string;
}

export const SHOT_COMPARE_PALETTE: readonly ShotCompareColor[] = [
  {
    id: "amber",
    name: "Amber",
    darkHex: "#fbbf24",
    lightHex: "#d97706",
    badgeBg: "rgba(245,158,11,0.16)",
    badgeBorder: "rgba(251,191,36,0.65)",
    badgeText: "#fcd34d",
  },
  {
    id: "cyan",
    name: "Cyan",
    darkHex: "#38bdf8",
    lightHex: "#0284c7",
    badgeBg: "rgba(56,189,248,0.16)",
    badgeBorder: "rgba(56,189,248,0.65)",
    badgeText: "#7dd3fc",
  },
  {
    id: "emerald",
    name: "Emerald",
    darkHex: "#34d399",
    lightHex: "#059669",
    badgeBg: "rgba(52,211,153,0.16)",
    badgeBorder: "rgba(52,211,153,0.65)",
    badgeText: "#6ee7b7",
  },
  {
    id: "violet",
    name: "Violet",
    darkHex: "#a78bfa",
    lightHex: "#7c3aed",
    badgeBg: "rgba(167,139,250,0.16)",
    badgeBorder: "rgba(167,139,250,0.65)",
    badgeText: "#c4b5fd",
  },
  {
    id: "rose",
    name: "Rose",
    darkHex: "#fb7185",
    lightHex: "#e11d48",
    badgeBg: "rgba(251,113,133,0.16)",
    badgeBorder: "rgba(251,113,133,0.65)",
    badgeText: "#fda4af",
  },
] as const;

export function getShotColorHex(index: number, theme: AppTheme = "dark"): string {
  const c = SHOT_COMPARE_PALETTE[index % SHOT_COMPARE_PALETTE.length];
  return theme === "light" ? c.lightHex : c.darkHex;
}

export type CompareAlignmentMode =
  | "start"
  | "first_drop"
  | "peak_pressure"
  | "profile_step";

export type CompareColorMode = "by_shot" | "by_channel";

export interface CompareChannelVisibility {
  pressure: boolean;
  waterFlow: boolean;
  weightFlow: boolean;
  weight: boolean;
  temperature: boolean;
  dRdt: boolean;
  channelFlags: boolean;
}

export const DEFAULT_MULTI_COMPARE_VISIBILITY: CompareChannelVisibility = {
  pressure: true,
  waterFlow: true,
  weightFlow: false,
  weight: false,
  temperature: false,
  dRdt: false,
  channelFlags: false,
};

export const FULL_TECH_VISIBILITY: CompareChannelVisibility = {
  pressure: true,
  waterFlow: true,
  weightFlow: true,
  weight: true,
  temperature: true,
  dRdt: true,
  channelFlags: true,
};

export const PRESSURE_ONLY_VISIBILITY: CompareChannelVisibility = {
  pressure: true,
  waterFlow: false,
  weightFlow: false,
  weight: false,
  temperature: false,
  dRdt: false,
  channelFlags: false,
};

export const FLOW_ONLY_VISIBILITY: CompareChannelVisibility = {
  pressure: false,
  waterFlow: true,
  weightFlow: true,
  weight: false,
  temperature: false,
  dRdt: false,
  channelFlags: false,
};

import { safeNum } from "./math.ts";

export function findPeakPressureTime(telemetry: TelemetryPoint[]): number {
  if (!Array.isArray(telemetry) || telemetry.length === 0) return 0;
  let maxP = -Infinity;
  let peakT = 0;
  for (const pt of telemetry) {
    if (pt.phase === "idle") continue;
    const p = safeNum(pt.pressure);
    if (p > maxP) {
      maxP = p;
      peakT = safeNum(pt.timeSeconds);
    }
  }
  return Math.max(0, peakT);
}

export function findProfileStepStartTime(
  telemetry: TelemetryPoint[],
  stepName: string
): number {
  if (!Array.isArray(telemetry) || telemetry.length === 0) return 0;
  const target = (stepName || "").trim().toLowerCase();
  if (!target) return 0;

  // Prefer exact step-name match before substring fallback so "Pre-Decline" cannot shadow "Decline"
  for (const pt of telemetry) {
    if (pt.phase === "idle") continue;
    const nm = (pt.stepName || "").trim().toLowerCase();
    if (nm === target) {
      return Math.max(0, safeNum(pt.timeSeconds));
    }
  }
  for (const pt of telemetry) {
    if (pt.phase === "idle") continue;
    const nm = (pt.stepName || "").trim().toLowerCase();
    if (nm && nm.includes(target)) {
      return Math.max(0, safeNum(pt.timeSeconds));
    }
  }

  const summaries = inferStepExitReasons(telemetry);
  const match = summaries.find((s) => s.name.trim().toLowerCase() === target);
  return match ? Math.max(0, match.startTime) : 0;
}

export function extractSharedStepNames(shots: ShotRecord[]): string[] {
  if (!Array.isArray(shots) || shots.length === 0) return [];
  const countMap = new Map<string, { label: string; count: number; firstOrder: number }>();

  shots.forEach((shot) => {
    const seen = new Set<string>();
    const pts = shot.telemetry || [];
    const summaries = inferStepExitReasons(pts);
    summaries.forEach((s, idx) => {
      const label = (s.name || "").trim();
      if (!label) return;
      const key = label.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      const existing = countMap.get(key);
      if (existing) {
        existing.count += 1;
        existing.firstOrder = Math.min(existing.firstOrder, idx);
      } else {
        countMap.set(key, { label, count: 1, firstOrder: idx });
      }
    });
  });

  return Array.from(countMap.values())
    .sort((a, b) => b.count - a.count || a.firstOrder - b.firstOrder || a.label.localeCompare(b.label))
    .map((entry) => entry.label);
}

export interface AlignedCompareShot {
  shot: ShotRecord;
  offsetSeconds: number;
  nudgeSeconds: number;
  firstDropSeconds: number;
  peakPressureSeconds: number;
  alignedTelemetry: AlignedTelemetryPoint[];
  dRdtSeries: Array<DerivativePoint & { alignedTime: number }>;
  channelEvents: Array<ChannelingEvent & { alignedTime: number }>;
}

export function alignShotForCompare(
  shot: ShotRecord,
  mode: CompareAlignmentMode,
  options?: {
    stepName?: string;
    nudgeSeconds?: number;
    sensitivity?: ChannelSensitivity;
  }
): AlignedCompareShot {
  const telemetry = Array.isArray(shot.telemetry) ? shot.telemetry : [];
  const nudgeSeconds = Number.isFinite(options?.nudgeSeconds) ? Number(options?.nudgeSeconds) : 0;
  const sensitivity: ChannelSensitivity = options?.sensitivity || "moderate";
  const firstDropSeconds = findFirstDropTime(telemetry);
  const peakPressureSeconds = findPeakPressureTime(telemetry);

  let offsetSeconds = 0;
  if (mode === "first_drop") {
    offsetSeconds = firstDropSeconds;
  } else if (mode === "peak_pressure") {
    offsetSeconds = peakPressureSeconds;
  } else if (mode === "profile_step") {
    offsetSeconds = findProfileStepStartTime(telemetry, options?.stepName || "");
  }

  const totalShift = nudgeSeconds - offsetSeconds;
  const alignedTelemetry: AlignedTelemetryPoint[] = telemetry.map((pt) => ({
    ...pt,
    alignedTime: safeNum(pt.timeSeconds) + totalShift,
  }));

  const rawDRdt = computeDRdtSeries(telemetry);
  const dRdtSeries = rawDRdt.map((pt) => ({
    ...pt,
    alignedTime: safeNum(pt.timeSeconds) + totalShift,
  }));

  const rawEvents = telemetry.length >= 5 ? detectChannelingEvents(telemetry, rawDRdt, sensitivity) : [];
  const channelEvents = rawEvents.map((ev) => ({
    ...ev,
    alignedTime: safeNum(ev.timeSeconds) + totalShift,
  }));

  return {
    shot,
    offsetSeconds,
    nudgeSeconds,
    firstDropSeconds,
    peakPressureSeconds,
    alignedTelemetry,
    dRdtSeries,
    channelEvents,
  };
}

export function computeDeltaCurveSeries(
  shotAligned: AlignedTelemetryPoint[],
  baseAligned: AlignedTelemetryPoint[],
  metric: "pressure" | "flow",
  sampleStepSeconds = 0.2
): Array<{ alignedTime: number; delta: number }> {
  if (shotAligned.length < 2 || baseAligned.length < 2) return [];
  const start = Math.max(
    shotAligned[0].alignedTime,
    baseAligned[0].alignedTime
  );
  const end = Math.min(
    shotAligned[shotAligned.length - 1].alignedTime,
    baseAligned[baseAligned.length - 1].alignedTime
  );
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return [];

  const out: Array<{ alignedTime: number; delta: number }> = [];
  const step = Math.max(0.05, sampleStepSeconds);
  for (let t = start; t <= end + 0.001; t += step) {
    const a = sampleAlignedPointAt(shotAligned, t);
    const b = sampleAlignedPointAt(baseAligned, t);
    if (!a || !b) continue;
    const valA = metric === "pressure" ? a.pressure : a.flow;
    const valB = metric === "pressure" ? b.pressure : b.flow;
    out.push({
      alignedTime: Number(t.toFixed(2)),
      delta: Number((valA - valB).toFixed(3)),
    });
  }
  return out;
}

export interface HistoryKpiSummary {
  count: number;
  avgDuration: number;
  avgEy: number | null;
  avgRating: number;
  bestShot: ShotRecord | null;
  topGrind: string | null;
}

export function computeHistoryKpiSummary(shots: ShotRecord[]): HistoryKpiSummary {
  if (!Array.isArray(shots) || shots.length === 0) {
    return {
      count: 0,
      avgDuration: 0,
      avgEy: null,
      avgRating: 0,
      bestShot: null,
      topGrind: null,
    };
  }

  let durSum = 0;
  let durCount = 0;
  let eySum = 0;
  let eyCount = 0;
  let ratingSum = 0;
  let ratingCount = 0;
  let bestShot: ShotRecord | null = null;

  for (const s of shots) {
    if (Number.isFinite(s.durationSeconds) && s.durationSeconds > 0) {
      durSum += s.durationSeconds;
      durCount += 1;
    }
    if (typeof s.ey === "number" && Number.isFinite(s.ey) && s.ey > 0) {
      eySum += s.ey;
      eyCount += 1;
    }
    if (typeof s.rating === "number" && Number.isFinite(s.rating) && s.rating > 0) {
      ratingSum += s.rating;
      ratingCount += 1;
      if (!bestShot || s.rating > (bestShot.rating || 0) || (s.rating === (bestShot.rating || 0) && s.timestamp > bestShot.timestamp)) {
        bestShot = s;
      }
    }
  }

  return {
    count: shots.length,
    avgDuration: durCount > 0 ? Math.round((durSum / durCount) * 10) / 10 : 0,
    avgEy: eyCount > 0 ? Math.round((eySum / eyCount) * 10) / 10 : null,
    avgRating: ratingCount > 0 ? Math.round((ratingSum / ratingCount) * 10) / 10 : 0,
    bestShot,
    topGrind: bestShot?.grindSetting?.trim() || null,
  };
}

export type HistoryGroupMode = "none" | "day" | "bean";

export interface HistoryShotGroup {
  key: string;
  label: string;
  subtitle: string;
  shots: ShotRecord[];
}

function getLocalDayBucket(ts: number, nowMs: number): { key: string; label: string } {
  const d = new Date(ts || nowMs);
  const now = new Date(nowMs);
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const dStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((todayStart - dStart) / 86_400_000);

  const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  if (diffDays === 0) return { key, label: "Today" };
  if (diffDays === 1) return { key, label: "Yesterday" };
  return {
    key,
    label: d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }),
  };
}

export function groupHistoryShots(
  shots: ShotRecord[],
  groupBy: HistoryGroupMode,
  nowMs: number = Date.now()
): HistoryShotGroup[] {
  if (!Array.isArray(shots) || shots.length === 0) return [];
  if (groupBy === "none") {
    return [{ key: "all", label: "All Shots", subtitle: `${shots.length} shots`, shots }];
  }

  const map = new Map<string, HistoryShotGroup>();
  for (const s of shots) {
    if (groupBy === "day") {
      const bucket = getLocalDayBucket(s.timestamp, nowMs);
      const existing = map.get(bucket.key);
      if (existing) {
        existing.shots.push(s);
      } else {
        map.set(bucket.key, {
          key: bucket.key,
          label: bucket.label,
          subtitle: "",
          shots: [s],
        });
      }
    } else {
      const beanName = (s.beanName || "Unknown Bean").trim();
      const key = `${beanName.toLowerCase()}::${(s.roaster || "").trim().toLowerCase()}`;
      const existing = map.get(key);
      if (existing) {
        existing.shots.push(s);
      } else {
        map.set(key, {
          key,
          label: beanName,
          subtitle: s.roaster || "",
          shots: [s],
        });
      }
    }
  }

  return Array.from(map.values()).map((g) => ({
    ...g,
    subtitle:
      groupBy === "day"
        ? `${g.shots.length} ${g.shots.length === 1 ? "shot" : "shots"}`
        : `${g.subtitle ? `${g.subtitle} · ` : ""}${g.shots.length} ${g.shots.length === 1 ? "shot" : "shots"}`,
  }));
}

export function findLastNShotsOfSameBean(
  shots: ShotRecord[],
  beanName?: string,
  limit = 3
): ShotRecord[] {
  const valid = (shots || [])
    .filter((s) => Array.isArray(s.telemetry) && s.telemetry.length >= 2)
    .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

  const target = (beanName || "").trim().toLowerCase();
  if (target) {
    const sameBean = valid.filter((s) => (s.beanName || "").trim().toLowerCase() === target);
    if (sameBean.length >= 2) {
      return sameBean.slice(0, Math.min(MAX_COMPARE_SHOTS, limit));
    }
  }
  return valid.slice(0, Math.min(MAX_COMPARE_SHOTS, limit));
}

export interface ShotDiffCell {
  shotId: string;
  text: string;
  deltaText?: string;
  isBaseline: boolean;
}

export interface ShotDiffRow {
  key: string;
  label: string;
  hasDiff: boolean;
  cells: ShotDiffCell[];
}

export function computeShotDiffRows(
  shots: ShotRecord[],
  baselineId: string
): ShotDiffRow[] {
  if (!Array.isArray(shots) || shots.length === 0) return [];
  const base = shots.find((s) => s.id === baselineId) || shots[0];

  const makeRow = (
    key: string,
    label: string,
    getVal: (s: ShotRecord) => string,
    getNum?: (s: ShotRecord) => number | null,
    unit = "",
    decimals = 1
  ): ShotDiffRow => {
    const baseNum = getNum ? getNum(base) : null;
    const rawTexts = shots.map((s) => getVal(s));
    const trimmed = rawTexts.map((t) => t.trim());
    const hasAnyValue = trimmed.some((t) => t.length > 0 && t !== "—");
    const hasDiff = hasAnyValue && new Set(trimmed).size > 1;

    const cells: ShotDiffCell[] = shots.map((s, idx) => {
      const text = rawTexts[idx];
      const isBaseline = s.id === base.id;
      let deltaText: string | undefined;
      if (!isBaseline && getNum && baseNum !== null) {
        const curNum = getNum(s);
        if (curNum !== null) {
          const diff = curNum - baseNum;
          if (Math.abs(diff) >= Math.pow(10, -decimals) / 2) {
            deltaText = `${diff > 0 ? "+" : ""}${diff.toFixed(decimals)}${unit ? unit : ""}`;
          }
        }
      }
      return { shotId: s.id, text, deltaText, isBaseline };
    });

    return { key, label, hasDiff, cells };
  };

  return [
    makeRow("bean", "Coffee Bean", (s) => s.beanName || "—"),
    makeRow("profile", "Profile", (s) => s.profileTitle || "—"),
    makeRow(
      "grind",
      "Grind",
      (s) => s.grindSetting || "—",
      (s) => {
        const n = parseFloat(String(s.grindSetting || ""));
        return Number.isFinite(n) ? n : null;
      },
      "",
      1
    ),
    makeRow(
      "dose",
      "Dose",
      (s) => `${safeNum(s.actualDose, 18).toFixed(1)}g`,
      (s) => safeNum(s.actualDose, 18),
      "g",
      1
    ),
    makeRow(
      "yield",
      "Yield",
      (s) => `${safeNum(s.actualYield).toFixed(1)}g`,
      (s) => safeNum(s.actualYield),
      "g",
      1
    ),
    makeRow(
      "ratio",
      "Ratio",
      (s) => {
        const r = s.ratio || (s.actualDose > 0 ? s.actualYield / s.actualDose : 0);
        return r > 0 ? `1:${r.toFixed(2)}` : "—";
      },
      (s) => s.ratio || (s.actualDose > 0 ? s.actualYield / s.actualDose : null),
      "",
      2
    ),
    makeRow(
      "time",
      "Shot Time",
      (s) => `${safeNum(s.durationSeconds).toFixed(1)}s`,
      (s) => safeNum(s.durationSeconds),
      "s",
      1
    ),
    makeRow(
      "firstDrop",
      "1st Drop",
      (s) => `${findFirstDropTime(s.telemetry || []).toFixed(1)}s`,
      (s) => findFirstDropTime(s.telemetry || []),
      "s",
      1
    ),
    makeRow(
      "peakP",
      "Peak Pressure",
      (s) => `${safeNum(s.peakPressure).toFixed(1)} bar`,
      (s) => safeNum(s.peakPressure),
      "b",
      1
    ),
    makeRow(
      "avgFlow",
      "Avg Flow",
      (s) => `${safeNum(s.avgFlow).toFixed(1)} ml/s`,
      (s) => safeNum(s.avgFlow),
      "",
      1
    ),
    makeRow(
      "temp",
      "Water Temp",
      (s) => `${safeNum(s.waterTemperature, 93).toFixed(1)}°C`,
      (s) => safeNum(s.waterTemperature, 93),
      "°",
      1
    ),
    makeRow(
      "tds",
      "TDS %",
      (s) => (typeof s.tds === "number" && s.tds > 0 ? `${s.tds.toFixed(1)}%` : "—"),
      (s) => (typeof s.tds === "number" && s.tds > 0 ? s.tds : null),
      "%",
      1
    ),
    makeRow(
      "ey",
      "EY %",
      (s) => (typeof s.ey === "number" && s.ey > 0 ? `${s.ey.toFixed(2)}%` : "—"),
      (s) => (typeof s.ey === "number" && s.ey > 0 ? s.ey : null),
      "%",
      1
    ),
    makeRow(
      "channel",
      "Channeling",
      (s) => (s.channelDetected ? `Yes (${s.channelCount || 1})` : "Clean"),
      (s) => (s.channelDetected ? s.channelCount || 1 : 0),
      "",
      0
    ),
    makeRow(
      "rating",
      "Rating",
      (s) => (typeof s.rating === "number" ? `★ ${s.rating.toFixed(1)}` : "—"),
      (s) => (typeof s.rating === "number" ? s.rating : null),
      "",
      1
    ),
    makeRow("barista", "Barista", (s) => (s.extras?.baristaName ? String(s.extras.baristaName) : "—")),
    makeRow("drinker", "Drinker", (s) => (s.extras?.customerName ? String(s.extras.customerName) : "—")),
  ];
}

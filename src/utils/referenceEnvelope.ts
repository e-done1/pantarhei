/**
 * PantaRhei Reference Shot Envelope & Percentage-Based Deviation Alerts
 *
 * Pure, deterministic helpers powering quiet-by-default deviation alerts against
 * 2–3 historical reference shots sharing the same (bean, profile) pair.
 *
 * Thresholds are percentage-based relative to the local reference median with a
 * low-pressure/low-flow noise floor so 2 bar turbo/blooming pulls get sensitive
 * proportional alerts (~0.16–0.24 bar) while 7–9 bar pulls ignore tiny noise.
 */

import type { TelemetryPoint } from "../services/telemetrySimulator.ts";
import { decaidStore } from "../services/decaidStore.ts";
import type { ShotRecord } from "../types/shot.ts";
import { findFirstDropTime, sampleAlignedPointAt, type AlignedTelemetryPoint } from "./shotComparison.ts";
import { getShotColorHex } from "./multiShotComparison.ts";
import type { AppTheme } from "./themePalette.ts";

export type ReferenceAlertPreset = "strict" | "normal" | "relaxed" | "custom";

export interface ReferenceAlertConfig {
  enabled: boolean;
  preset: ReferenceAlertPreset;
  /** Pressure deviation % outside [refMin, refMax] band (5–40%). */
  pressurePct: number;
  /** Flow deviation % outside [refMin, refMax] band (5–50%). */
  flowPct: number;
  /** Minimum sustained duration (seconds) before emitting an alert. */
  minDurationSeconds: number;
  /** Play subtle `deviation_alert` sound during live extraction. */
  liveSoundEnabled: boolean;
  /** Maximum reference shots in the envelope (1–3). */
  maxRefs: number;
}

export interface PinnedReferenceEntry {
  mode: "auto" | "pinned";
  shotIds: string[];
  updatedAt: number;
}

export type PinnedReferenceRegistry = Record<string, PinnedReferenceEntry>;

export const REF_PRESET_THRESHOLDS: Record<
  Exclude<ReferenceAlertPreset, "custom">,
  { pressurePct: number; flowPct: number }
> = {
  strict: { pressurePct: 8, flowPct: 12 },
  normal: { pressurePct: 12, flowPct: 18 },
  relaxed: { pressurePct: 20, flowPct: 28 },
};

export const DEFAULT_REF_ALERT_CONFIG: ReferenceAlertConfig = {
  enabled: true,
  preset: "normal",
  pressurePct: 12,
  flowPct: 18,
  minDurationSeconds: 0.8,
  liveSoundEnabled: true,
  maxRefs: 3,
};

export const REF_ALERT_CONFIG_STORAGE_KEY = "pantarhei_ref_alert_config_v1";
export const REF_ALERT_CONFIG_STORE_KEY = "ref_alert_config_v1";
export const REF_PINNED_REGISTRY_STORAGE_KEY = "pantarhei_ref_pinned_shots_v1";
export const REF_PINNED_REGISTRY_STORE_KEY = "ref_pinned_shots_v1";

const PRESSURE_FLOOR = 0.5;
const FLOW_FLOOR = 0.3;
const MIN_ABS_PRESSURE_GUARD = 0.12;
const MIN_ABS_FLOW_GUARD = 0.12;
const MIN_ALERT_TIME_SECONDS = 1.5;
const EPISODE_MERGE_GAP_SECONDS = 3.0;
const MAX_ALERTS_PER_SHOT = 3;

function safeNum(v: unknown, fallback = 0): number {
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Shared normalized key per `(beanName, profileTitle)`.
 * Returns `""` if either name is empty.
 */
export function makeBeanProfileKey(beanName?: string, profileTitle?: string): string {
  const b = (beanName || "").trim().toLowerCase();
  const p = (profileTitle || "").trim().toLowerCase();
  if (!b || !p) return "";
  return `${b}::${p}`;
}

export function normalizeRefAlertConfig(raw?: Partial<ReferenceAlertConfig> | null): ReferenceAlertConfig {
  const src = raw || {};
  const preset: ReferenceAlertPreset =
    src.preset === "strict" || src.preset === "normal" || src.preset === "relaxed" || src.preset === "custom"
      ? src.preset
      : DEFAULT_REF_ALERT_CONFIG.preset;
  const pressurePct = clamp(
    Math.round(safeNum(src.pressurePct, DEFAULT_REF_ALERT_CONFIG.pressurePct)),
    5,
    40
  );
  const flowPct = clamp(
    Math.round(safeNum(src.flowPct, DEFAULT_REF_ALERT_CONFIG.flowPct)),
    5,
    50
  );
  const minDurationSeconds = clamp(
    Number(safeNum(src.minDurationSeconds, DEFAULT_REF_ALERT_CONFIG.minDurationSeconds).toFixed(1)),
    0.4,
    3.0
  );
  const maxRefs = clamp(Math.round(safeNum(src.maxRefs, DEFAULT_REF_ALERT_CONFIG.maxRefs)), 1, 3);
  return {
    enabled: typeof src.enabled === "boolean" ? src.enabled : DEFAULT_REF_ALERT_CONFIG.enabled,
    preset,
    pressurePct,
    flowPct,
    minDurationSeconds,
    liveSoundEnabled:
      typeof src.liveSoundEnabled === "boolean"
        ? src.liveSoundEnabled
        : DEFAULT_REF_ALERT_CONFIG.liveSoundEnabled,
    maxRefs,
  };
}

export function loadRefAlertConfig(): ReferenceAlertConfig {
  try {
    if (typeof localStorage === "undefined") return { ...DEFAULT_REF_ALERT_CONFIG };
    const raw = localStorage.getItem(REF_ALERT_CONFIG_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_REF_ALERT_CONFIG };
    return normalizeRefAlertConfig(JSON.parse(raw) as Partial<ReferenceAlertConfig>);
  } catch {
    return { ...DEFAULT_REF_ALERT_CONFIG };
  }
}

export function saveRefAlertConfig(config: ReferenceAlertConfig): ReferenceAlertConfig {
  const normalized = normalizeRefAlertConfig(config);
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(REF_ALERT_CONFIG_STORAGE_KEY, JSON.stringify(normalized));
    }
  } catch {}
  try {
    void decaidStore.set(REF_ALERT_CONFIG_STORE_KEY, normalized, {
      legacyLocalKey: REF_ALERT_CONFIG_STORAGE_KEY,
    });
  } catch {}
  return normalized;
}

export function normalizePinnedRefRegistry(raw: unknown): PinnedReferenceRegistry {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: PinnedReferenceRegistry = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!key || !val || typeof val !== "object" || Array.isArray(val)) continue;
    const entry = val as Partial<PinnedReferenceEntry>;
    const mode: "auto" | "pinned" = entry.mode === "pinned" ? "pinned" : "auto";
    const shotIds = Array.isArray(entry.shotIds)
      ? Array.from(new Set(entry.shotIds.filter((id): id is string => typeof id === "string" && id.length > 0))).slice(0, 3)
      : [];
    out[key] = {
      mode,
      shotIds,
      updatedAt: safeNum(entry.updatedAt, Date.now()),
    };
  }
  return out;
}

export function loadPinnedRefRegistry(): PinnedReferenceRegistry {
  try {
    if (typeof localStorage === "undefined") return {};
    const raw = localStorage.getItem(REF_PINNED_REGISTRY_STORAGE_KEY);
    if (!raw) return {};
    return normalizePinnedRefRegistry(JSON.parse(raw));
  } catch {
    return {};
  }
}

export function savePinnedRefRegistry(registry: PinnedReferenceRegistry): PinnedReferenceRegistry {
  const normalized = normalizePinnedRefRegistry(registry);
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(REF_PINNED_REGISTRY_STORAGE_KEY, JSON.stringify(normalized));
    }
  } catch {}
  try {
    void decaidStore.set(REF_PINNED_REGISTRY_STORE_KEY, normalized, {
      legacyLocalKey: REF_PINNED_REGISTRY_STORAGE_KEY,
    });
  } catch {}
  return normalized;
}

export async function hydrateRefAlertStateFromStore(): Promise<{
  config: ReferenceAlertConfig;
  registry: PinnedReferenceRegistry;
}> {
  let config = loadRefAlertConfig();
  let registry = loadPinnedRefRegistry();
  try {
    const remoteCfg = await decaidStore.get<Partial<ReferenceAlertConfig>>(REF_ALERT_CONFIG_STORE_KEY, {
      legacyLocalKey: REF_ALERT_CONFIG_STORAGE_KEY,
    });
    if (remoteCfg) {
      config = normalizeRefAlertConfig(remoteCfg);
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(REF_ALERT_CONFIG_STORAGE_KEY, JSON.stringify(config));
      }
    }
  } catch {}
  try {
    const remoteReg = await decaidStore.get<PinnedReferenceRegistry>(REF_PINNED_REGISTRY_STORE_KEY, {
      legacyLocalKey: REF_PINNED_REGISTRY_STORAGE_KEY,
    });
    if (remoteReg) {
      registry = normalizePinnedRefRegistry(remoteReg);
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(REF_PINNED_REGISTRY_STORAGE_KEY, JSON.stringify(registry));
      }
    }
  } catch {}
  return { config, registry };
}

export interface ReferenceResolution {
  key: string;
  mode: "auto" | "pinned";
  refShots: ShotRecord[];
  candidates: ShotRecord[];
}

export function resolveReferenceShots(
  allShots: ShotRecord[],
  beanName?: string,
  profileTitle?: string,
  options?: {
    excludeShotId?: string;
    registry?: PinnedReferenceRegistry;
    maxRefs?: number;
  }
): ReferenceResolution {
  const key = makeBeanProfileKey(beanName, profileTitle);
  const maxRefs = clamp(Math.round(options?.maxRefs ?? 3), 1, 3);
  if (!key || !Array.isArray(allShots) || allShots.length === 0) {
    return { key, mode: "auto", refShots: [], candidates: [] };
  }

  const targetBean = (beanName || "").trim().toLowerCase();
  const targetProf = (profileTitle || "").trim().toLowerCase();

  const candidates = allShots
    .filter((s) => {
      if (!s || s.id === options?.excludeShotId) return false;
      if (!Array.isArray(s.telemetry) || s.telemetry.length < 5) return false;
      return (
        (s.beanName || "").trim().toLowerCase() === targetBean &&
        (s.profileTitle || "").trim().toLowerCase() === targetProf
      );
    })
    .sort((a, b) => {
      const goldenDiff = Number(Boolean(b.isGoldenShot)) - Number(Boolean(a.isGoldenShot));
      if (goldenDiff !== 0) return goldenDiff;
      const cleanDiff = Number(!b.channelDetected) - Number(!a.channelDetected);
      if (cleanDiff !== 0) return cleanDiff;
      const ratingDiff = safeNum(b.rating) - safeNum(a.rating);
      if (ratingDiff !== 0) return ratingDiff;
      return safeNum(b.timestamp) - safeNum(a.timestamp);
    });

  const entry = options?.registry?.[key];
  if (entry?.mode === "pinned" && entry.shotIds.length > 0) {
    const byId = new Map(candidates.map((s) => [s.id, s]));
    const pinned = entry.shotIds
      .map((id) => byId.get(id))
      .filter((s): s is ShotRecord => Boolean(s))
      .slice(0, maxRefs);
    if (pinned.length > 0) {
      return { key, mode: "pinned", refShots: pinned, candidates };
    }
  }

  return {
    key,
    mode: "auto",
    refShots: candidates.slice(0, maxRefs),
    candidates,
  };
}

export interface EnvelopeBin {
  timeSeconds: number;
  pMin: number;
  pMax: number;
  pMed: number;
  fMin: number;
  fMax: number;
  fMed: number;
  wMin: number;
  wMax: number;
  wMed: number;
  count: number;
}

export interface ShiftedReferenceCurve {
  shot: ShotRecord;
  shiftSeconds: number;
  points: AlignedTelemetryPoint[];
}

export interface ReferenceEnvelope {
  key: string;
  mode: "auto" | "pinned";
  stepSeconds: number;
  alignmentShiftActive: boolean;
  refCount: number;
  bins: EnvelopeBin[];
  shiftedRefCurves: ShiftedReferenceCurve[];
}

export function buildReferenceEnvelope(
  refShots: ShotRecord[],
  currentTelemetry: TelemetryPoint[],
  options?: {
    stepSeconds?: number;
    key?: string;
    mode?: "auto" | "pinned";
    /** Optional precomputed scalar first-drop timestamp for O(1) live memoization. */
    currentFirstDropSeconds?: number;
  }
): ReferenceEnvelope | null {
  const validRefs = (refShots || []).filter(
    (s) => Array.isArray(s.telemetry) && s.telemetry.length >= 2
  );
  if (validRefs.length === 0) return null;

  const stepSeconds = Math.max(0.1, options?.stepSeconds ?? 0.2);
  let currentFirstDrop = 0;
  let alignmentShiftActive = false;
  if (typeof options?.currentFirstDropSeconds === "number" && Number.isFinite(options.currentFirstDropSeconds)) {
    currentFirstDrop = Math.max(0, options.currentFirstDropSeconds);
    alignmentShiftActive = currentFirstDrop > 0;
  } else {
    const currentPts = Array.isArray(currentTelemetry) ? currentTelemetry : [];
    const currentLastT = currentPts.length > 0 ? safeNum(currentPts[currentPts.length - 1].timeSeconds) : 0;
    currentFirstDrop = currentPts.length >= 2 ? findFirstDropTime(currentPts) : 0;
    alignmentShiftActive =
      currentFirstDrop > 0 && currentLastT >= currentFirstDrop - 0.001 && currentPts.some((p) => safeNum(p.weight) >= 0.5 || safeNum(p.weightFlow) >= 0.2);
  }

  const shiftedRefCurves: ShiftedReferenceCurve[] = validRefs.map((shot) => {
    const refFirstDrop = findFirstDropTime(shot.telemetry);
    const shiftSeconds = alignmentShiftActive && refFirstDrop > 0 ? currentFirstDrop - refFirstDrop : 0;
    const points: AlignedTelemetryPoint[] = shot.telemetry.map((pt) => ({
      ...pt,
      alignedTime: safeNum(pt.timeSeconds) + shiftSeconds,
    }));
    return { shot, shiftSeconds, points };
  });

  let minT = Infinity;
  let maxT = -Infinity;
  shiftedRefCurves.forEach((curve) => {
    if (curve.points.length === 0) return;
    minT = Math.min(minT, curve.points[0].alignedTime);
    maxT = Math.max(maxT, curve.points[curve.points.length - 1].alignedTime);
  });
  if (!Number.isFinite(minT) || !Number.isFinite(maxT) || maxT <= minT) return null;

  const startT = Math.max(0, Math.floor(minT / stepSeconds) * stepSeconds);
  const endT = Math.ceil(maxT / stepSeconds) * stepSeconds;
  const bins: EnvelopeBin[] = [];

  for (let t = startT; t <= endT + 0.001; t += stepSeconds) {
    const roundedT = Number(t.toFixed(2));
    const ps: number[] = [];
    const fs: number[] = [];
    const ws: number[] = [];
    for (const curve of shiftedRefCurves) {
      const sample = sampleAlignedPointAt(curve.points, roundedT);
      if (!sample) continue;
      ps.push(sample.pressure);
      fs.push(sample.flow);
      ws.push(sample.weight);
    }
    if (ps.length === 0) continue;
    bins.push({
      timeSeconds: roundedT,
      pMin: Math.min(...ps),
      pMax: Math.max(...ps),
      pMed: median(ps),
      fMin: Math.min(...fs),
      fMax: Math.max(...fs),
      fMed: median(fs),
      wMin: Math.min(...ws),
      wMax: Math.max(...ws),
      wMed: median(ws),
      count: ps.length,
    });
  }

  return {
    key: options?.key || "",
    mode: options?.mode || "auto",
    stepSeconds,
    alignmentShiftActive,
    refCount: validRefs.length,
    bins,
    shiftedRefCurves,
  };
}

export interface ReferenceDeviationAlert {
  id: string;
  metric: "pressure" | "flow";
  timeSeconds: number;
  startTime: number;
  endTime: number;
  value: number;
  refMin: number;
  refMax: number;
  refMedian: number;
  deltaAbs: number;
  /** Signed % outside the reference band relative to `max(floor, refMedian)`. */
  deltaPct: number;
  label: string;
  detail: string;
  severity: "moderate" | "strong";
}

function findNearestEnvelopeBin(bins: EnvelopeBin[], timeSeconds: number): EnvelopeBin | null {
  if (bins.length === 0) return null;
  let lo = 0;
  let hi = bins.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (bins[mid].timeSeconds < timeSeconds) lo = mid + 1;
    else hi = mid;
  }
  const cand = bins[lo];
  const prev = lo > 0 ? bins[lo - 1] : null;
  if (!prev) return Math.abs(cand.timeSeconds - timeSeconds) <= 0.6 ? cand : null;
  const chosen =
    Math.abs(prev.timeSeconds - timeSeconds) <= Math.abs(cand.timeSeconds - timeSeconds) ? prev : cand;
  return Math.abs(chosen.timeSeconds - timeSeconds) <= 0.6 ? chosen : null;
}

interface RawMetricSample {
  timeSeconds: number;
  value: number;
  refMin: number;
  refMax: number;
  refMedian: number;
  deltaAbs: number;
  deltaPct: number;
}

function detectMetricEpisodes(
  samples: RawMetricSample[],
  metric: "pressure" | "flow",
  thresholdPct: number,
  minDurationSeconds: number
): ReferenceDeviationAlert[] {
  if (samples.length === 0) return [];
  const episodes: ReferenceDeviationAlert[] = [];
  let startIdx = -1;

  const flushEpisode = (endIdx: number) => {
    if (startIdx < 0 || endIdx < startIdx) return;
    const startT = samples[startIdx].timeSeconds;
    const endT = samples[endIdx].timeSeconds;
    const span = endT - startT;
    if (span + 0.001 < minDurationSeconds) {
      startIdx = -1;
      return;
    }
    let peak = samples[startIdx];
    for (let i = startIdx + 1; i <= endIdx; i++) {
      if (Math.abs(samples[i].deltaPct) > Math.abs(peak.deltaPct)) {
        peak = samples[i];
      }
    }
    const sign = peak.deltaPct >= 0 ? "+" : "";
    const unit = metric === "pressure" ? "b" : " ml/s";
    const pctRound = Math.round(peak.deltaPct);
    const label = metric === "pressure" ? `ΔP ${sign}${pctRound}%` : `ΔF ${sign}${pctRound}%`;
    const detail =
      metric === "pressure"
        ? `Pressure ${peak.value.toFixed(2)} bar vs ref ${peak.refMin.toFixed(2)}–${peak.refMax.toFixed(2)} bar (${sign}${peak.deltaAbs.toFixed(2)}${unit}, ${sign}${pctRound}%) at ${peak.timeSeconds.toFixed(1)}s`
        : `Flow ${peak.value.toFixed(2)} ml/s vs ref ${peak.refMin.toFixed(2)}–${peak.refMax.toFixed(2)} ml/s (${sign}${peak.deltaAbs.toFixed(2)}${unit}, ${sign}${pctRound}%) at ${peak.timeSeconds.toFixed(1)}s`;
    episodes.push({
      id: `${metric}-${Math.round(peak.timeSeconds * 10)}`,
      metric,
      timeSeconds: peak.timeSeconds,
      startTime: startT,
      endTime: endT,
      value: peak.value,
      refMin: peak.refMin,
      refMax: peak.refMax,
      refMedian: peak.refMedian,
      deltaAbs: peak.deltaAbs,
      deltaPct: peak.deltaPct,
      label,
      detail,
      severity: Math.abs(peak.deltaPct) >= thresholdPct * 1.75 ? "strong" : "moderate",
    });
    startIdx = -1;
  };

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const breached = Math.abs(s.deltaPct) >= thresholdPct;
    const gapTooBig =
      startIdx >= 0 && i > 0 && s.timeSeconds - samples[i - 1].timeSeconds > 0.85;
    const signFlipped =
      startIdx >= 0 &&
      breached &&
      Math.sign(s.deltaPct) !== 0 &&
      Math.sign(samples[startIdx].deltaPct) !== 0 &&
      Math.sign(s.deltaPct) !== Math.sign(samples[startIdx].deltaPct);
    if (gapTooBig) flushEpisode(i - 1);
    if (signFlipped) {
      flushEpisode(i - 1);
      startIdx = i;
      continue;
    }
    if (breached) {
      if (startIdx < 0) startIdx = i;
    } else if (startIdx >= 0) {
      flushEpisode(i - 1);
    }
  }
  if (startIdx >= 0) flushEpisode(samples.length - 1);
  return episodes;
}

export function detectReferenceDeviations(
  telemetry: TelemetryPoint[],
  envelope: ReferenceEnvelope | null,
  config: ReferenceAlertConfig
): ReferenceDeviationAlert[] {
  if (!config.enabled || !envelope || envelope.bins.length === 0) return [];
  if (envelope.mode === "auto" && envelope.refCount < 2) return [];
  if (!Array.isArray(telemetry) || telemetry.length < 3) return [];

  const minBinCount = envelope.refCount >= 2 ? 2 : 1;
  const pressureSamples: RawMetricSample[] = [];
  const flowSamples: RawMetricSample[] = [];

  for (const pt of telemetry) {
    if (pt.phase === "idle") continue;
    const t = safeNum(pt.timeSeconds);
    if (t < MIN_ALERT_TIME_SECONDS) continue;
    const bin = findNearestEnvelopeBin(envelope.bins, t);
    if (!bin || bin.count < minBinCount) continue;

    // Pressure relative to [pMin, pMax]
    const pVal = safeNum(pt.pressure);
    const pDiff = pVal < bin.pMin ? pVal - bin.pMin : pVal > bin.pMax ? pVal - bin.pMax : 0;
    const pDenom = Math.max(PRESSURE_FLOOR, bin.pMed);
    const pPct =
      Math.abs(pDiff) >= MIN_ABS_PRESSURE_GUARD && pDenom > 0 ? (pDiff / pDenom) * 100 : 0;
    pressureSamples.push({
      timeSeconds: t,
      value: pVal,
      refMin: bin.pMin,
      refMax: bin.pMax,
      refMedian: bin.pMed,
      deltaAbs: pDiff,
      deltaPct: pPct,
    });

    // Flow relative to [fMin, fMax]
    const fVal = safeNum(pt.flow);
    const fDiff = fVal < bin.fMin ? fVal - bin.fMin : fVal > bin.fMax ? fVal - bin.fMax : 0;
    const fDenom = Math.max(FLOW_FLOOR, bin.fMed);
    const fPct = Math.abs(fDiff) >= MIN_ABS_FLOW_GUARD && fDenom > 0 ? (fDiff / fDenom) * 100 : 0;
    flowSamples.push({
      timeSeconds: t,
      value: fVal,
      refMin: bin.fMin,
      refMax: bin.fMax,
      refMedian: bin.fMed,
      deltaAbs: fDiff,
      deltaPct: fPct,
    });
  }

  const allEpisodes = [
    ...detectMetricEpisodes(pressureSamples, "pressure", config.pressurePct, config.minDurationSeconds),
    ...detectMetricEpisodes(flowSamples, "flow", config.flowPct, config.minDurationSeconds),
  ].sort((a, b) => Math.abs(b.deltaPct) - Math.abs(a.deltaPct));

  // Cluster same-direction alerts within 3.0s (preserve opposite-sign reversals), cap at 3 pills
  const selected: ReferenceDeviationAlert[] = [];
  for (const ep of allEpisodes) {
    if (
      selected.some(
        (existing) =>
          Math.abs(existing.timeSeconds - ep.timeSeconds) < EPISODE_MERGE_GAP_SECONDS &&
          (existing.metric !== ep.metric || Math.sign(existing.deltaPct) === Math.sign(ep.deltaPct))
      )
    ) {
      continue;
    }
    selected.push(ep);
    if (selected.length >= MAX_ALERTS_PER_SHOT) break;
  }

  return selected.sort((a, b) => a.timeSeconds - b.timeSeconds);
}

/**
 * Renders the translucent min–max envelope band, dotted band bounds, and faint
 * individual reference curves behind the primary shot trace on any 2D canvas.
 */
export function drawReferenceEnvelopeOnCanvas(
  ctx: CanvasRenderingContext2D,
  envelope: ReferenceEnvelope,
  options: {
    getX: (timeSeconds: number) => number;
    getYPressure: (pressure: number) => number;
    getYFlow: (flow: number) => number;
    showPressure: boolean;
    showFlow: boolean;
    theme: AppTheme;
    padLeft: number;
    plotW: number;
    activeAlert?: ReferenceDeviationAlert | null;
  }
): void {
  const {
    getX,
    getYPressure,
    getYFlow,
    showPressure,
    showFlow,
    theme,
    padLeft,
    plotW,
    activeAlert,
  } = options;
  const bins = envelope.bins;
  if (bins.length < 2) return;

  const isLight = theme === "light";
  const rightEdge = padLeft + plotW;

  ctx.save();
  ctx.beginPath();
  ctx.rect(padLeft, 0, plotW, ctx.canvas.height);
  ctx.clip();

  const drawBand = (
    getMin: (b: EnvelopeBin) => number,
    getMax: (b: EnvelopeBin) => number,
    getY: (v: number) => number,
    fill: string,
    stroke: string
  ) => {
    ctx.save();
    ctx.beginPath();
    bins.forEach((b, idx) => {
      const x = getX(b.timeSeconds);
      const y = getY(getMax(b));
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    for (let i = bins.length - 1; i >= 0; i--) {
      const b = bins[i];
      ctx.lineTo(getX(b.timeSeconds), getY(getMin(b)));
    }
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();

    ctx.setLineDash([2, 3]);
    ctx.lineWidth = 0.9;
    ctx.strokeStyle = stroke;
    ctx.beginPath();
    bins.forEach((b, idx) => {
      const x = getX(b.timeSeconds);
      const y = getY(getMax(b));
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    ctx.beginPath();
    bins.forEach((b, idx) => {
      const x = getX(b.timeSeconds);
      const y = getY(getMin(b));
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.restore();
  };

  if (showPressure) {
    drawBand(
      (b) => b.pMin,
      (b) => b.pMax,
      getYPressure,
      isLight ? "rgba(5,150,105,0.13)" : "rgba(16,185,129,0.14)",
      isLight ? "rgba(5,150,105,0.38)" : "rgba(16,185,129,0.35)"
    );
  }

  if (showFlow) {
    drawBand(
      (b) => b.fMin,
      (b) => b.fMax,
      getYFlow,
      isLight ? "rgba(2,132,199,0.10)" : "rgba(56,189,248,0.11)",
      isLight ? "rgba(2,132,199,0.32)" : "rgba(56,189,248,0.30)"
    );
  }

  // Individual faint reference curves (matching multi-shot comparator palette)
  envelope.shiftedRefCurves.forEach((curve, idx) => {
    const col = getShotColorHex(idx, theme);
    if (curve.points.length < 2) return;
    if (showPressure) {
      ctx.save();
      ctx.strokeStyle = col;
      ctx.globalAlpha = isLight ? 0.36 : 0.32;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      curve.points.forEach((pt, i) => {
        const x = getX(pt.alignedTime);
        const y = getYPressure(pt.pressure);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.restore();
    }
    if (showFlow) {
      ctx.save();
      ctx.strokeStyle = col;
      ctx.globalAlpha = isLight ? 0.28 : 0.24;
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      curve.points.forEach((pt, i) => {
        const x = getX(pt.alignedTime);
        const y = getYFlow(pt.flow);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.restore();
    }
  });

  // Optional highlight ring on active selected alert
  if (activeAlert) {
    const ax = getX(activeAlert.timeSeconds);
    if (ax >= padLeft && ax <= rightEdge) {
      const ay =
        activeAlert.metric === "pressure"
          ? getYPressure(activeAlert.value)
          : getYFlow(activeAlert.value);
      ctx.save();
      ctx.strokeStyle = activeAlert.severity === "strong" ? "#f43f5e" : "#f59e0b";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(ax, ay, 8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = activeAlert.severity === "strong" ? "rgba(244,63,94,0.22)" : "rgba(245,158,11,0.22)";
      ctx.fill();
      ctx.restore();
    }
  }

  ctx.restore();
}

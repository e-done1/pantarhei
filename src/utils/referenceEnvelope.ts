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
import { getShotColorHex } from "./multiShotComparison.ts";
import { findFirstDropTime, sampleAlignedPointAt, type AlignedTelemetryPoint } from "./shotComparison.ts";
import { clamp, medianOf, safeNum } from "./math.ts";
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
  /** Render reduced-opacity Bollinger-style guardrail tunnel on the live shot graph. */
  showTunnelOnLive: boolean;
  /** Render reduced-opacity Bollinger-style guardrail tunnel on static shot graphs. */
  showTunnelOnStatic: boolean;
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
  showTunnelOnLive: true,
  showTunnelOnStatic: true,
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

function median(values: number[]): number {
  return medianOf(values);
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
    showTunnelOnLive:
      typeof src.showTunnelOnLive === "boolean"
        ? src.showTunnelOnLive
        : DEFAULT_REF_ALERT_CONFIG.showTunnelOnLive,
    showTunnelOnStatic:
      typeof src.showTunnelOnStatic === "boolean"
        ? src.showTunnelOnStatic
        : DEFAULT_REF_ALERT_CONFIG.showTunnelOnStatic,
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
  wfMin: number;
  wfMax: number;
  wfMed: number;
  wMin: number;
  wMax: number;
  wMed: number;
  count: number;
}

export interface BollingerChannelBounds {
  low: number;
  high: number;
  coreLow: number;
  coreHigh: number;
  mid: number;
}

export interface BollingerTunnelBounds {
  pressure: BollingerChannelBounds;
  flow: BollingerChannelBounds;
  weightFlow: BollingerChannelBounds;
  weight: BollingerChannelBounds;
}

/**
 * Computes proportional Bollinger-style guardrail bounds around each envelope bin
 * using the exact same % threshold + noise-floor math as `detectReferenceDeviations`.
 */
export function computeBollingerTunnelBounds(
  bin: EnvelopeBin,
  config: ReferenceAlertConfig
): BollingerTunnelBounds {
  const tolP = Math.max(
    MIN_ABS_PRESSURE_GUARD,
    Math.max(PRESSURE_FLOOR, bin.pMed) * (config.pressurePct / 100)
  );
  const tolF = Math.max(
    MIN_ABS_FLOW_GUARD,
    Math.max(FLOW_FLOOR, bin.fMed) * (config.flowPct / 100)
  );
  const tolWf = Math.max(
    MIN_ABS_FLOW_GUARD,
    Math.max(FLOW_FLOOR, bin.wfMed) * (config.flowPct / 100)
  );
  const tolW = Math.max(0.5, Math.max(1.0, bin.wMed) * (config.flowPct / 100));

  return {
    pressure: {
      low: Math.max(0, bin.pMin - tolP),
      high: bin.pMax + tolP,
      coreLow: bin.pMin,
      coreHigh: bin.pMax,
      mid: bin.pMed,
    },
    flow: {
      low: Math.max(0, bin.fMin - tolF),
      high: bin.fMax + tolF,
      coreLow: bin.fMin,
      coreHigh: bin.fMax,
      mid: bin.fMed,
    },
    weightFlow: {
      low: Math.max(0, bin.wfMin - tolWf),
      high: bin.wfMax + tolWf,
      coreLow: bin.wfMin,
      coreHigh: bin.wfMax,
      mid: bin.wfMed,
    },
    weight: {
      low: Math.max(0, bin.wMin - tolW),
      high: bin.wMax + tolW,
      coreLow: bin.wMin,
      coreHigh: bin.wMax,
      mid: bin.wMed,
    },
  };
}

export function shouldRenderReferenceTunnel(
  envelope: ReferenceEnvelope | null,
  config: ReferenceAlertConfig,
  mode: "live" | "static"
): boolean {
  if (!envelope || envelope.bins.length < 2) return false;
  const enabledForMode = mode === "live" ? config.showTunnelOnLive : config.showTunnelOnStatic;
  if (!enabledForMode) return false;
  return envelope.mode === "pinned" || envelope.refCount >= 2;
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
    const cleanTelemetry = shot.telemetry.filter((pt) => Number.isFinite(pt?.timeSeconds));
    const refFirstDrop = findFirstDropTime(cleanTelemetry);
    const shiftSeconds = alignmentShiftActive && refFirstDrop > 0 ? currentFirstDrop - refFirstDrop : 0;
    const points: AlignedTelemetryPoint[] = cleanTelemetry.map((pt) => ({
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
    const wfs: number[] = [];
    const ws: number[] = [];
    for (const curve of shiftedRefCurves) {
      const sample = sampleAlignedPointAt(curve.points, roundedT);
      if (!sample) continue;
      ps.push(sample.pressure);
      fs.push(sample.flow);
      wfs.push(safeNum(sample.weightFlow));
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
      wfMin: Math.min(...wfs),
      wfMax: Math.max(...wfs),
      wfMed: median(wfs),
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
 * Renders the translucent Bollinger-style guardrail tunnel (using the active ±%
 * deviation thresholds), inner ref spread band, dotted median spine, and optional
 * faint individual reference curves behind the primary shot trace on any 2D canvas.
 */
export function drawReferenceEnvelopeOnCanvas(
  ctx: CanvasRenderingContext2D,
  envelope: ReferenceEnvelope,
  options: {
    config?: ReferenceAlertConfig;
    getX: (timeSeconds: number) => number;
    getYPressure: (pressure: number) => number;
    getYFlow: (flow: number) => number;
    getYWeight?: (weight: number) => number;
    showPressure: boolean;
    showFlow: boolean;
    showWeightFlow?: boolean;
    showWeight?: boolean;
    showTunnel?: boolean;
    showRefCurves?: boolean;
    theme: AppTheme;
    padLeft: number;
    padTop?: number;
    plotW: number;
    plotH?: number;
    activeAlert?: ReferenceDeviationAlert | null;
  }
): void {
  const {
    config = DEFAULT_REF_ALERT_CONFIG,
    getX,
    getYPressure,
    getYFlow,
    getYWeight,
    showPressure,
    showFlow,
    showWeightFlow = false,
    showWeight = false,
    showTunnel = true,
    showRefCurves = true,
    theme,
    padLeft,
    padTop = 0,
    plotW,
    plotH = ctx.canvas.height,
    activeAlert,
  } = options;
  const bins = envelope.bins;
  if (bins.length < 2) return;

  const isLight = theme === "light";
  const rightEdge = padLeft + plotW;

  ctx.save();
  ctx.beginPath();
  ctx.rect(padLeft, padTop, plotW, plotH);
  ctx.clip();

  const tunnelBounds = bins.map((b) => computeBollingerTunnelBounds(b, config));

  const traceCorridor = (
    lows: (i: number) => number,
    highs: (i: number) => number,
    getY: (v: number) => number
  ) => {
    ctx.beginPath();
    for (let i = 0; i < bins.length; i++) {
      const x = getX(bins[i].timeSeconds);
      const y = getY(highs(i));
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    for (let i = bins.length - 1; i >= 0; i--) {
      ctx.lineTo(getX(bins[i].timeSeconds), getY(lows(i)));
    }
    ctx.closePath();
  };

  const traceLine = (vals: (i: number) => number, getY: (v: number) => number) => {
    ctx.beginPath();
    for (let i = 0; i < bins.length; i++) {
      const x = getX(bins[i].timeSeconds);
      const y = getY(vals(i));
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  };

  const drawBollingerTunnel = (
    pick: (tb: BollingerTunnelBounds) => BollingerChannelBounds,
    getY: (v: number) => number,
    style: {
      outerFill: string;
      outerRail: string;
      railDash: number[];
      railWidth: number;
      coreFill?: string;
      medianStroke?: string;
    }
  ) => {
    ctx.save();
    // Outer guardrail corridor [low, high]
    traceCorridor(
      (i) => pick(tunnelBounds[i]).low,
      (i) => pick(tunnelBounds[i]).high,
      getY
    );
    ctx.fillStyle = style.outerFill;
    ctx.fill();

    // Inner reference spread band [coreLow, coreHigh] (when 2+ reference shots exist)
    if (style.coreFill && envelope.refCount >= 2) {
      traceCorridor(
        (i) => pick(tunnelBounds[i]).coreLow,
        (i) => pick(tunnelBounds[i]).coreHigh,
        getY
      );
      ctx.fillStyle = style.coreFill;
      ctx.fill();
    }

    // Dashed outer guardrail rails
    ctx.setLineDash(style.railDash);
    ctx.lineWidth = style.railWidth;
    ctx.strokeStyle = style.outerRail;
    traceLine((i) => pick(tunnelBounds[i]).high, getY);
    traceLine((i) => pick(tunnelBounds[i]).low, getY);

    // Subtle dotted median spine
    if (style.medianStroke) {
      ctx.setLineDash([1.5, 4]);
      ctx.lineWidth = 0.8;
      ctx.strokeStyle = style.medianStroke;
      traceLine((i) => pick(tunnelBounds[i]).mid, getY);
    }
    ctx.restore();
  };

  if (showTunnel) {
    // Back-to-front ordering: Weight -> Weight Flow -> Water Flow -> Pressure
    if (showWeight && getYWeight) {
      drawBollingerTunnel((tb) => tb.weight, getYWeight, {
        outerFill: isLight ? "rgba(126,34,206,0.06)" : "rgba(168,85,247,0.06)",
        outerRail: isLight ? "rgba(126,34,206,0.28)" : "rgba(168,85,247,0.26)",
        railDash: [3, 4],
        railWidth: 0.85,
      });
    }

    if (showWeightFlow) {
      drawBollingerTunnel((tb) => tb.weightFlow, getYFlow, {
        outerFill: isLight ? "rgba(146,64,14,0.08)" : "rgba(217,119,6,0.08)",
        outerRail: isLight ? "rgba(146,64,14,0.32)" : "rgba(217,119,6,0.30)",
        railDash: [3, 4],
        railWidth: 0.85,
      });
    }

    if (showFlow) {
      drawBollingerTunnel((tb) => tb.flow, getYFlow, {
        outerFill: isLight ? "rgba(2,132,199,0.09)" : "rgba(56,189,248,0.09)",
        outerRail: isLight ? "rgba(2,132,199,0.36)" : "rgba(56,189,248,0.34)",
        railDash: [4, 3],
        railWidth: 0.9,
        coreFill: isLight ? "rgba(2,132,199,0.07)" : "rgba(56,189,248,0.07)",
        medianStroke: isLight ? "rgba(2,132,199,0.24)" : "rgba(56,189,248,0.22)",
      });
    }

    if (showPressure) {
      drawBollingerTunnel((tb) => tb.pressure, getYPressure, {
        outerFill: isLight ? "rgba(5,150,105,0.10)" : "rgba(16,185,129,0.10)",
        outerRail: isLight ? "rgba(5,150,105,0.40)" : "rgba(16,185,129,0.38)",
        railDash: [4, 3],
        railWidth: 0.95,
        coreFill: isLight ? "rgba(5,150,105,0.08)" : "rgba(16,185,129,0.08)",
        medianStroke: isLight ? "rgba(5,150,105,0.26)" : "rgba(16,185,129,0.24)",
      });
    }
  }

  // Individual faint reference curves (matching multi-shot comparator palette)
  if (showRefCurves) {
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
  }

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

export interface RefPopoverLayout {
  left: number;
  top?: number;
  bottom?: number;
  width: number;
  maxHeight: number;
}

/**
 * Pure geometry solver that keeps the `RefPillAndPopover` panel fully inside
 * both its enclosing pane bounds (`[data-ref-popover-bounds]`) and the viewport,
 * flipping above the trigger when vertical space below is tight.
 */
export function computeRefPopoverPosition(args: {
  buttonRect: { left: number; right: number; top: number; bottom: number; width: number };
  boundsRect?: { left: number; right: number; top: number; bottom: number } | null;
  viewportWidth: number;
  viewportHeight: number;
  preferredWidth?: number;
  padding?: number;
}): RefPopoverLayout {
  const { buttonRect, boundsRect, viewportWidth, viewportHeight, preferredWidth = 320, padding = 10 } = args;
  const pad = padding;
  const boundLeft = boundsRect ? Math.max(pad, boundsRect.left + pad) : pad;
  const boundRight = boundsRect
    ? Math.min(viewportWidth - pad, boundsRect.right - pad)
    : viewportWidth - pad;
  const availW = Math.max(220, boundRight - boundLeft);
  const width = Math.round(Math.min(preferredWidth, availW, viewportWidth - pad * 2));
  const maxLeft = Math.max(boundLeft, boundRight - width);
  const idealLeft = buttonRect.left + buttonRect.width / 2 - width / 2;
  const left = Math.round(Math.max(boundLeft, Math.min(maxLeft, idealLeft)));

  const spaceBelow = viewportHeight - buttonRect.bottom - pad - 6;
  const spaceAbove = buttonRect.top - pad - 6;
  if (spaceBelow >= 280 || spaceBelow >= spaceAbove) {
    return {
      left,
      top: Math.round(buttonRect.bottom + 6),
      width,
      maxHeight: Math.max(180, Math.round(spaceBelow)),
    };
  }
  return {
    left,
    bottom: Math.round(viewportHeight - buttonRect.top + 6),
    width,
    maxHeight: Math.max(180, Math.round(spaceAbove)),
  };
}

/**
 * PantaRhei Bar Audio Cues, UI Scaling, Milk-Weight Steam Timer & Bag Shortcuts
 */

import type { PantaBean } from "../types/bean.ts";

export const BAR_DISPLAY_PREFS_STORAGE_KEY = "pantarhei_bar_display_prefs_v1";

export type BagShortcutsMode = "favorites_recent" | "favorites_only" | "off";

export interface BarDisplayPrefs {
  audioCuesEnabled: boolean;
  uiScalePercent: number;           // 85..115 (default 100)
  bagShortcutsMode: BagShortcutsMode;
  showFullscreenPrompt: boolean;
  pluginSurfacesEnabled: boolean;
}

export const DEFAULT_BAR_DISPLAY_PREFS: BarDisplayPrefs = {
  audioCuesEnabled: false,
  uiScalePercent: 100,
  bagShortcutsMode: "favorites_recent",
  showFullscreenPrompt: true,
  pluginSurfacesEnabled: true,
};

export function clampUiScalePercent(value: number): number {
  if (!Number.isFinite(value)) return 100;
  return Math.max(85, Math.min(115, Math.round(value)));
}

export function loadBarDisplayPrefs(): BarDisplayPrefs {
  if (typeof localStorage === "undefined") return { ...DEFAULT_BAR_DISPLAY_PREFS };
  try {
    const raw = localStorage.getItem(BAR_DISPLAY_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_BAR_DISPLAY_PREFS };
    const parsed = JSON.parse(raw);
    const mode: BagShortcutsMode =
      parsed?.bagShortcutsMode === "favorites_only" || parsed?.bagShortcutsMode === "off"
        ? parsed.bagShortcutsMode
        : "favorites_recent";
    return {
      audioCuesEnabled: Boolean(parsed?.audioCuesEnabled),
      uiScalePercent: clampUiScalePercent(Number(parsed?.uiScalePercent ?? 100)),
      bagShortcutsMode: mode,
      showFullscreenPrompt: parsed?.showFullscreenPrompt !== false,
      pluginSurfacesEnabled: parsed?.pluginSurfacesEnabled !== false,
    };
  } catch {
    return { ...DEFAULT_BAR_DISPLAY_PREFS };
  }
}

export function saveBarDisplayPrefs(prefs: BarDisplayPrefs): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(
      BAR_DISPLAY_PREFS_STORAGE_KEY,
      JSON.stringify({
        ...prefs,
        uiScalePercent: clampUiScalePercent(prefs.uiScalePercent),
      })
    );
  } catch {}
}

export function applyUiScalePercent(percent: number): void {
  if (typeof document === "undefined") return;
  const clamped = clampUiScalePercent(percent);
  const px = Math.round(((clamped / 100) * 16) * 100) / 100;
  document.documentElement.style.fontSize = `${px}px`;
}

export type BarCueKind = "shot_done" | "machine_ready" | "water_low" | "cleaning_due";

/**
 * Plays a gentle synthesized Web Audio chime. Never throws and cleanly no-ops
 * when disabled or running in non-browser/test environments.
 */
export function playBarCue(kind: BarCueKind, enabled: boolean): void {
  if (!enabled || typeof window === "undefined") return;
  try {
    const AudioCtx =
      (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const pattern: Record<BarCueKind, Array<{ freq: number; delay: number; dur: number; gain: number }>> = {
      shot_done: [
        { freq: 587.33, delay: 0, dur: 0.14, gain: 0.08 },
        { freq: 880.0, delay: 0.12, dur: 0.24, gain: 0.08 },
      ],
      machine_ready: [
        { freq: 523.25, delay: 0, dur: 0.12, gain: 0.06 },
        { freq: 659.25, delay: 0.11, dur: 0.18, gain: 0.06 },
      ],
      water_low: [
        { freq: 440.0, delay: 0, dur: 0.16, gain: 0.07 },
        { freq: 349.23, delay: 0.18, dur: 0.22, gain: 0.07 },
      ],
      cleaning_due: [
        { freq: 659.25, delay: 0, dur: 0.12, gain: 0.05 },
        { freq: 659.25, delay: 0.16, dur: 0.14, gain: 0.05 },
      ],
    };

    const notes = pattern[kind] || [];
    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(note.freq, now + note.delay);
      gain.gain.setValueAtTime(0.0001, now + note.delay);
      gain.gain.exponentialRampToValueAtTime(note.gain, now + note.delay + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + note.delay + note.dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + note.delay);
      osc.stop(now + note.delay + note.dur + 0.02);
    }

    setTimeout(() => {
      try {
        void ctx.close?.();
      } catch {}
    }, 900);
  } catch {}
}

/**
 * Estimates DE1 steam duration (seconds) from milk pitcher weight on the scale.
 * Baseline calibration: ~150g cold milk at 1.2 ml/s & 150°C takes ~32s.
 */
export function calculateSteamSecondsFromMilkWeight(
  milkWeightGrams: number,
  steamFlowMlPerSec = 1.2,
  targetTempC = 150
): number {
  const weight = Number.isFinite(milkWeightGrams) ? Math.max(0, milkWeightGrams) : 0;
  if (weight <= 5) return 30;
  const flow = Number.isFinite(steamFlowMlPerSec) ? Math.max(0.8, Math.min(2.5, steamFlowMlPerSec)) : 1.2;
  const temp = Number.isFinite(targetTempC) ? Math.max(135, Math.min(170, targetTempC)) : 150;

  // Higher flow & higher steam temp slightly shorten heating time
  const flowFactor = 1.2 / flow;
  const tempFactor = 150 / temp;
  const rawSeconds = 5 + weight * 0.18 * flowFactor * tempFactor;
  return Math.max(12, Math.min(95, Math.round(rawSeconds)));
}

export const MAX_BAG_SHORTCUT_PILLS = 4;

/**
 * Selects up to `MAX_BAG_SHORTCUT_PILLS` (4) in-stock shortcut bags (excluding the active bean).
 */
export function selectBagShortcuts(
  beans: PantaBean[],
  activeBeanId: string | undefined,
  mode: BagShortcutsMode,
  maxCount = MAX_BAG_SHORTCUT_PILLS
): PantaBean[] {
  const limit = Math.min(MAX_BAG_SHORTCUT_PILLS, Math.max(0, Math.floor(maxCount)));
  if (mode === "off" || !Array.isArray(beans) || beans.length === 0 || limit <= 0) {
    return [];
  }

  const inStock = beans.filter((b) => {
    if (!b || b.archived) return false;
    if (activeBeanId && b.id === activeBeanId) return false;
    const hasGrams = typeof b.remainingGrams === "number" && b.remainingGrams > 0;
    const hasDoses = typeof b.singleDosePortions === "number" && b.singleDosePortions > 0;
    return hasGrams || hasDoses;
  });

  const filtered =
    mode === "favorites_only" ? inStock.filter((b) => b.isFavorite === true) : inStock;

  const sorted = [...filtered].sort((a, b) => {
    const favDiff = (b.isFavorite ? 1 : 0) - (a.isFavorite ? 1 : 0);
    if (favDiff !== 0) return favDiff;
    const tA = a.updatedAt ? Date.parse(a.updatedAt) || 0 : 0;
    const tB = b.updatedAt ? Date.parse(b.updatedAt) || 0 : 0;
    return tB - tA;
  });

  return sorted.slice(0, limit);
}

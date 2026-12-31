/**
 * PantaRhei Bar Audio Cues, UI Scaling, Milk-Weight Steam Timer & Bag Shortcuts
 */

import type { PantaBean } from "../types/bean.ts";
import { playSoundEvent, type SoundEventId } from "../services/soundEngine.ts";
import { scheduleSettingsBundleSync } from "../services/settingsPersistence.ts";

export const BAR_DISPLAY_PREFS_STORAGE_KEY = "pantarhei_bar_display_prefs_v1";

export type BagShortcutsMode = "favorites_recent" | "favorites_only" | "off";
export type PostShotAutoCloseSeconds = 0 | 15 | 20 | 30;
export const POST_SHOT_AUTO_CLOSE_OPTIONS: readonly PostShotAutoCloseSeconds[] = [15, 20, 30, 0];

export interface BarDisplayPrefs {
  audioCuesEnabled: boolean;
  uiScalePercent: number;           // 85..115 (default 100)
  bagShortcutsMode: BagShortcutsMode;
  showFullscreenPrompt: boolean;
  pluginSurfacesEnabled: boolean;
  postShotAutoCloseSeconds: PostShotAutoCloseSeconds;
}

export const DEFAULT_BAR_DISPLAY_PREFS: BarDisplayPrefs = {
  audioCuesEnabled: false,
  uiScalePercent: 100,
  bagShortcutsMode: "favorites_recent",
  showFullscreenPrompt: true,
  pluginSurfacesEnabled: true,
  postShotAutoCloseSeconds: 20,
};

export function normalizePostShotAutoCloseSeconds(value: unknown): PostShotAutoCloseSeconds {
  const num = Number(value);
  if (num === 0 || num === 15 || num === 20 || num === 30) {
    return num;
  }
  return 20;
}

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
      postShotAutoCloseSeconds: normalizePostShotAutoCloseSeconds(parsed?.postShotAutoCloseSeconds),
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
        postShotAutoCloseSeconds: normalizePostShotAutoCloseSeconds(prefs.postShotAutoCloseSeconds),
      })
    );
    scheduleSettingsBundleSync();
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
  const eventMap: Record<BarCueKind, SoundEventId> = {
    shot_done: "shot_end",
    machine_ready: "machine_ready",
    water_low: "water_low",
    cleaning_due: "cleaning_due",
  };
  playSoundEvent(eventMap[kind] || "shot_end");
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

export interface FullscreenEnvSnapshot {
  fullscreenElement?: unknown;
  webkitFullscreenElement?: unknown;
  displayModeFullscreen?: boolean;
  displayModeStandalone?: boolean;
  navigatorStandalone?: boolean;
  userAgent?: string;
  hasNativeAppBridge?: boolean;
  innerWidth?: number;
  innerHeight?: number;
  outerHeight?: number;
  screenWidth?: number;
  screenHeight?: number;
  availWidth?: number;
  availHeight?: number;
}

/**
 * Detects whether the skin is already occupying a fullscreen / chromeless viewport
 * (DOM fullscreen, standalone PWA, Decaid Android WebView, F11, or edge-to-edge tablet).
 */
export function isViewportAlreadyFullscreen(env?: FullscreenEnvSnapshot): boolean {
  const doc = typeof document !== "undefined" ? (document as any) : undefined;
  const win = typeof window !== "undefined" ? (window as any) : undefined;
  const nav = typeof navigator !== "undefined" ? (navigator as any) : undefined;

  const fullscreenElement = env ? env.fullscreenElement : doc?.fullscreenElement;
  const webkitFullscreenElement = env
    ? env.webkitFullscreenElement
    : doc?.webkitFullscreenElement;
  if (fullscreenElement || webkitFullscreenElement) return true;

  const displayModeFullscreen =
    env?.displayModeFullscreen ?? Boolean(win?.matchMedia?.("(display-mode: fullscreen)")?.matches);
  const displayModeStandalone =
    env?.displayModeStandalone ?? Boolean(win?.matchMedia?.("(display-mode: standalone)")?.matches);
  const navigatorStandalone = env?.navigatorStandalone ?? Boolean(nav?.standalone);
  if (displayModeFullscreen || displayModeStandalone || navigatorStandalone) return true;

  const userAgent = env?.userAgent ?? String(nav?.userAgent || "");
  const hasNativeAppBridge =
    env?.hasNativeAppBridge ??
    Boolean(win?.decentApp || win?.flutter_inappwebview || win?.PantaRheiAndroid);
  if (hasNativeAppBridge || /\bwv\b|;\s*wv\)/i.test(userAgent)) return true;

  const innerWidth = env?.innerWidth ?? Number(win?.innerWidth || 0);
  const innerHeight = env?.innerHeight ?? Number(win?.innerHeight || 0);
  const outerHeight = env?.outerHeight ?? Number(win?.outerHeight || 0);
  const screenHeight = env?.screenHeight ?? Number(win?.screen?.height || 0);
  const availWidth = env?.availWidth ?? Number(win?.screen?.availWidth || 0);
  const availHeight = env?.availHeight ?? Number(win?.screen?.availHeight || 0);

  if (innerWidth > 0 && innerHeight > 0) {
    if (
      availHeight > 0 &&
      innerHeight >= availHeight - 24 &&
      (availWidth <= 0 || innerWidth >= availWidth - 24)
    ) {
      return true;
    }
    if (screenHeight > 0 && innerHeight >= screenHeight - 24) {
      return true;
    }
  }

  if (outerHeight > 0 && innerHeight > 0 && outerHeight - innerHeight <= 24) {
    return true;
  }

  return false;
}

export function shouldShowFullscreenPrompt(opts: {
  prefEnabled: boolean;
  dismissed: boolean;
  fullscreenEnabled: boolean;
  innerWidth: number;
  alreadyFullscreen: boolean;
}): boolean {
  return (
    opts.prefEnabled &&
    !opts.dismissed &&
    opts.fullscreenEnabled &&
    opts.innerWidth <= 1400 &&
    !opts.alreadyFullscreen
  );
}

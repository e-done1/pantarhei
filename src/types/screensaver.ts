/**
 * PantaRhei Ambient Screensaver & Floating Clock Types
 * Specifications for idle timeout, image folder slideshow, dimming,
 * and anti-burn-in drifting digital clock with per-section color customization.
 */

import { scheduleSettingsBundleSync } from "../services/settingsPersistence.ts";

export type ScreensaverCafeBrandMode = "separate" | "combined" | "off";

export const SCREENSAVER_IDLE_MIN_MINUTES = 10;
export const SCREENSAVER_IDLE_MAX_MINUTES = 60;
export const SCREENSAVER_IDLE_STEP_MINUTES = 5;

export function normalizeScreensaverIdleTimeoutMinutes(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return SCREENSAVER_IDLE_MIN_MINUTES;
  const clamped = Math.max(
    SCREENSAVER_IDLE_MIN_MINUTES,
    Math.min(SCREENSAVER_IDLE_MAX_MINUTES, num)
  );
  return Math.round(clamped / SCREENSAVER_IDLE_STEP_MINUTES) * SCREENSAVER_IDLE_STEP_MINUTES;
}

export interface ScreensaverConfig {
  enabled: boolean;
  idleTimeoutMinutes: number;           // 10..60 in 5-min steps
  imageFolder: string;                  // e.g. "assets/screensaver" or custom picked folder name
  imageCount?: number;                  // number of images loaded in pool
  slideshowIntervalSeconds: number;     // 5 to 60 seconds
  shuffle: boolean;
  dimmingLevel: number;                 // 0.1 (darkest) to 1.0 (brightest)
  imageFit: "contain_blur" | "cover";
  antiBurnInDrift: boolean;             // Drifting clock across quadrants
  driftSpeed: "slow" | "medium" | "dynamic";
  cafeBrandMode?: ScreensaverCafeBrandMode; // Show cafe title/subtitle/emblem as separate bubble, combined with clock, or off
  collisionSoundEnabled?: boolean;      // Play subtle chime when separate screensaver bubbles collide
  fontFamily: string;
  dateColor: string;
  hoursColor: string;
  minutesColor: string;
  secondsColor: string;
  separatorsColor: string;
  holdToWake?: boolean;                 // Require 650ms hold to wake (prevents accidental screen-wipe taps)
  autoReturnDimMinutes?: number;        // 0 = off, 1 = auto-return to sleep screen after 1 min if DE1 still sleeping
  nativeAndroidScreensaver?: boolean;   // Hand off sleep screen to Android OS screensaver / photo frame
}

export function normalizeScreensaverCafeBrandMode(value: unknown): ScreensaverCafeBrandMode {
  if (value === "combined" || value === "off" || value === "separate") {
    return value;
  }
  return "separate";
}

export function resolveScreensaverBrandQuadrant(clockQuadrant: number): number {
  return (((clockQuadrant % 4) + 4) + 2) % 4;
}

export const DEFAULT_SCREENSAVER_CONFIG: ScreensaverConfig = {
  enabled: true,
  idleTimeoutMinutes: 10,
  imageFolder: "assets/screensaver",
  slideshowIntervalSeconds: 15,
  shuffle: true,
  dimmingLevel: 0.65,
  imageFit: "contain_blur",
  antiBurnInDrift: true,
  driftSpeed: "slow",
  cafeBrandMode: "separate",
  collisionSoundEnabled: true,
  fontFamily: "ui-monospace, 'SF Mono', monospace",
  dateColor: "#94a3b8",
  hoursColor: "#38bdf8",
  minutesColor: "#fbbf24",
  secondsColor: "#f43f5e",
  separatorsColor: "#64748b",
  holdToWake: false,
  autoReturnDimMinutes: 0,
  nativeAndroidScreensaver: false,
};

export const SCREENSAVER_STORAGE_KEY = "pantarhei_screensaver_config";

export function loadScreensaverConfigFromStorage(): ScreensaverConfig {
  if (typeof window === "undefined") return DEFAULT_SCREENSAVER_CONFIG;
  try {
    const saved = localStorage.getItem(SCREENSAVER_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      return {
        ...DEFAULT_SCREENSAVER_CONFIG,
        ...parsed,
        idleTimeoutMinutes: normalizeScreensaverIdleTimeoutMinutes(parsed?.idleTimeoutMinutes),
        cafeBrandMode: normalizeScreensaverCafeBrandMode(parsed?.cafeBrandMode),
        collisionSoundEnabled: parsed?.collisionSoundEnabled !== false,
      };
    }
  } catch {}
  return DEFAULT_SCREENSAVER_CONFIG;
}

export function saveScreensaverConfigToStorage(config: ScreensaverConfig): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(
      SCREENSAVER_STORAGE_KEY,
      JSON.stringify({
        ...config,
        idleTimeoutMinutes: normalizeScreensaverIdleTimeoutMinutes(config.idleTimeoutMinutes),
      })
    );
    scheduleSettingsBundleSync();
  } catch {}
}

/**
 * Persistent configuration for PantaRhei's WebGL Aquatic Water Dock
 * (calm Optical Ripples layered on top of flowing Sunlit Caustics).
 */

import { scheduleSettingsBundleSync } from "../services/settingsPersistence.ts";

export const FLUID_DOCK_CONFIG_STORAGE_KEY = "pantarhei_fluid_dock_config_v1";

export type FluidDockSizePercent = 0 | 8 | 10 | 18;
export type FluidDockOpacityPercent = 15 | 30 | 45 | 60 | 75;

export const FLUID_DOCK_SIZE_OPTIONS: readonly FluidDockSizePercent[] = [18, 10, 8, 0];
export const FLUID_DOCK_OPACITY_OPTIONS: readonly FluidDockOpacityPercent[] = [15, 30, 45, 60, 75];

export interface FluidDockConfig {
  sizePercent: FluidDockSizePercent;
  opacityPercent: FluidDockOpacityPercent;
  collapsed?: boolean;
}

export const DEFAULT_FLUID_DOCK_CONFIG: FluidDockConfig = {
  sizePercent: 18,
  opacityPercent: 45,
};

export function isFluidDockCollapsed(config: FluidDockConfig): boolean {
  return Boolean(config.collapsed);
}

function isValidSize(value: unknown): value is FluidDockSizePercent {
  return value === 0 || value === 8 || value === 10 || value === 18;
}

function isValidOpacity(value: unknown): value is FluidDockOpacityPercent {
  return value === 15 || value === 30 || value === 45 || value === 60 || value === 75;
}

export function normalizeFluidDockConfig(raw: unknown): FluidDockConfig {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...DEFAULT_FLUID_DOCK_CONFIG };
  }
  const obj = raw as Record<string, unknown>;
  const sizePercent: FluidDockSizePercent = isValidSize(obj.sizePercent)
    ? obj.sizePercent
    : DEFAULT_FLUID_DOCK_CONFIG.sizePercent;
  const opacityPercent: FluidDockOpacityPercent = isValidOpacity(obj.opacityPercent)
    ? obj.opacityPercent
    : DEFAULT_FLUID_DOCK_CONFIG.opacityPercent;
  if (obj.collapsed === true) {
    return { sizePercent, opacityPercent, collapsed: true };
  }
  return { sizePercent, opacityPercent };
}

export function resolveEffectiveFluidSize(
  fluidEnabled: boolean,
  config: FluidDockConfig
): FluidDockSizePercent {
  if (!fluidEnabled || config.sizePercent === 0) return 0;
  return config.sizePercent;
}

export function loadFluidDockConfig(): FluidDockConfig {
  if (typeof localStorage === "undefined") return { ...DEFAULT_FLUID_DOCK_CONFIG };
  try {
    const raw = localStorage.getItem(FLUID_DOCK_CONFIG_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_FLUID_DOCK_CONFIG };
    return normalizeFluidDockConfig(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_FLUID_DOCK_CONFIG };
  }
}

export function saveFluidDockConfig(cfg: FluidDockConfig): FluidDockConfig {
  const normalized = normalizeFluidDockConfig(cfg);
  if (typeof localStorage !== "undefined") {
    try {
      localStorage.setItem(FLUID_DOCK_CONFIG_STORAGE_KEY, JSON.stringify(normalized));
      scheduleSettingsBundleSync();
    } catch {}
  }
  return normalized;
}

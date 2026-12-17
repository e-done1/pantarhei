/**
 * PantaRhei Theme System & Unified Canvas / Gauge Color Palettes
 *
 * Centralizes dark ("Cockpit Obsidian") and light ("Espresso Bar Alabaster")
 * color tokens across HTML/CSS surfaces, 2D canvas renderers, SVG dials,
 * QR sharing links, and exported PNG shot cards.
 */

export type AppTheme = "dark" | "light";

export const THEME_STORAGE_KEY = "pantarhei_theme";
export const THEME_STORE_KEY = "ui_theme";

export interface ThemeCanvasPalette {
  theme: AppTheme;
  // Surfaces & Card Framing
  cardBgStart: string;
  cardBgMid: string;
  cardBgEnd: string;
  cardBorder: string;
  boxBg: string;
  boxBorder: string;
  plotBg: string;
  plotBorder: string;
  // Grid & Axes
  gridAxis: string;
  gridMajor: string;
  gridMinor: string;
  // Typography & Accents
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accentTitle: string;
  accentInfo: string;
  accentWarning: string;
  // Telemetry Curves
  pressure: string;
  pressureGlow: string;
  pressureAxis: string;
  targetPressure: string;
  waterFlow: string;
  targetFlow: string;
  weightFlow: string;
  weight: string;
  weightAxis: string;
  dRdt: string;
  dRdtZeroLine: string;
  dRdtZeroText: string;
  channelFlag: string;
  channelFlagFill: string;
  channelFlagStroke: string;
  channelFlagLine: string;
  channelFlagTimeText: string;
  // Live & Scrub Crosshair
  cursorLine: string;
  hoverLine: string;
  hoverRingBg: string;
  // Step Transitions & Badges
  stepLine: string;
  stepLineActive: string;
  stepFirstGuide: string;
  stepBadgeBg: string;
  stepBadgeBorder: string;
  stepBadgeBorderActive: string;
  stepBadgeText: string;
  stepBadgeTextActive: string;
  stepDot: string;
  // Tags / Chips
  tagBg: string;
  tagBorder: string;
  tagText: string;
  // SVG Gauges & Clocks
  dialFace: string;
  dialFaceMuted: string;
  dialStroke: string;
  dialStrokeMuted: string;
  dialTrack: string;
  dialTick: string;
  dialTickMuted: string;
  dialNumber: string;
  dialHubFill: string;
  dialHubStroke: string;
  dialNeedleTail: string;
  dialNeedleTip: string;
  dialValueText: string;
  dialTargetTick: string;
  // Fluid Background Waves
  fluidBgStops: [string, string, string];
  fluidWaves: [string, string, string];
  fluidDropletFill: string;
  fluidDropletShadow: string;
  fluidRippleStroke: string;
}

const DARK_CANVAS_PALETTE: ThemeCanvasPalette = {
  theme: "dark",
  cardBgStart: "#0b0d12",
  cardBgMid: "#121620",
  cardBgEnd: "#0a0c10",
  cardBorder: "rgba(255, 255, 255, 0.08)",
  boxBg: "rgba(255, 255, 255, 0.03)",
  boxBorder: "rgba(255, 255, 255, 0.08)",
  plotBg: "rgba(10, 13, 18, 0.90)",
  plotBorder: "rgba(255, 255, 255, 0.20)",
  gridAxis: "rgba(255, 255, 255, 0.25)",
  gridMajor: "rgba(255, 255, 255, 0.10)",
  gridMinor: "rgba(255, 255, 255, 0.04)",
  textPrimary: "#ffffff",
  textSecondary: "#cbd5e1",
  textMuted: "#64748b",
  accentTitle: "#f59e0b",
  accentInfo: "#38bdf8",
  accentWarning: "#fbbf24",
  pressure: "#10b981",
  pressureGlow: "rgba(16, 185, 129, 0.5)",
  pressureAxis: "rgba(16, 185, 129, 0.85)",
  targetPressure: "rgba(253, 186, 116, 0.4)",
  waterFlow: "#38bdf8",
  targetFlow: "rgba(125, 211, 252, 0.35)",
  weightFlow: "#78350f",
  weight: "#a855f7",
  weightAxis: "rgba(168, 85, 247, 0.85)",
  dRdt: "#f43f5e",
  dRdtZeroLine: "rgba(244, 63, 94, 0.28)",
  dRdtZeroText: "rgba(244, 63, 94, 0.85)",
  channelFlag: "#ef4444",
  channelFlagFill: "#dc2626",
  channelFlagStroke: "#ffffff",
  channelFlagLine: "rgba(239, 68, 68, 0.55)",
  channelFlagTimeText: "#fca5a5",
  cursorLine: "rgba(255, 255, 255, 0.75)",
  hoverLine: "rgba(255, 255, 255, 0.60)",
  hoverRingBg: "#ffffff",
  stepLine: "rgba(255, 255, 255, 0.32)",
  stepLineActive: "rgba(251, 191, 36, 0.55)",
  stepFirstGuide: "rgba(251, 191, 36, 0.4)",
  stepBadgeBg: "rgba(15, 20, 28, 0.94)",
  stepBadgeBorder: "rgba(255, 255, 255, 0.30)",
  stepBadgeBorderActive: "rgba(251, 191, 36, 0.9)",
  stepBadgeText: "#fbbf24",
  stepBadgeTextActive: "#fde68a",
  stepDot: "#fbbf24",
  tagBg: "rgba(245, 158, 11, 0.15)",
  tagBorder: "rgba(245, 158, 11, 0.4)",
  tagText: "#fbbf24",
  dialFace: "rgba(10, 12, 16, 0.85)",
  dialFaceMuted: "#0f172a",
  dialStroke: "rgba(255, 255, 255, 0.08)",
  dialStrokeMuted: "#475569",
  dialTrack: "rgba(255, 255, 255, 0.12)",
  dialTick: "rgba(255, 255, 255, 0.5)",
  dialTickMuted: "#475569",
  dialNumber: "rgba(255, 255, 255, 0.75)",
  dialHubFill: "#1e2229",
  dialHubStroke: "#475569",
  dialNeedleTail: "#64748b",
  dialNeedleTip: "#ffffff",
  dialValueText: "#ffffff",
  dialTargetTick: "#fbbf24",
  fluidBgStops: [
    "rgba(8, 11, 16, 0.95)",
    "rgba(10, 16, 26, 0.98)",
    "rgba(7, 18, 34, 1)",
  ],
  fluidWaves: [
    "rgba(3, 105, 161, 0.28)",
    "rgba(14, 165, 233, 0.35)",
    "rgba(56, 189, 248, 0.22)",
  ],
  fluidDropletFill: "rgba(56, 189, 248, 0.8)",
  fluidDropletShadow: "rgba(14, 165, 233, 0.7)",
  fluidRippleStroke: "rgba(56, 189, 248, 0.6)",
};

const LIGHT_CANVAS_PALETTE: ThemeCanvasPalette = {
  theme: "light",
  cardBgStart: "#ffffff",
  cardBgMid: "#f8fafc",
  cardBgEnd: "#f1f5f9",
  cardBorder: "#d7dfe9",
  boxBg: "#ffffff",
  boxBorder: "#dde4ee",
  plotBg: "#ffffff",
  plotBorder: "#cbd5e1",
  gridAxis: "rgba(15, 23, 42, 0.30)",
  gridMajor: "rgba(15, 23, 42, 0.12)",
  gridMinor: "rgba(15, 23, 42, 0.05)",
  textPrimary: "#0f172a",
  textSecondary: "#334155",
  textMuted: "#64748b",
  accentTitle: "#b45309",
  accentInfo: "#0369a1",
  accentWarning: "#b45309",
  pressure: "#15803d",
  pressureGlow: "rgba(21, 128, 61, 0.22)",
  pressureAxis: "#15803d",
  targetPressure: "rgba(217, 119, 6, 0.55)",
  waterFlow: "#0284c7",
  targetFlow: "rgba(2, 132, 199, 0.35)",
  weightFlow: "#78350f",
  weight: "#7c3aed",
  weightAxis: "#7c3aed",
  dRdt: "#e11d48",
  dRdtZeroLine: "rgba(225, 29, 72, 0.28)",
  dRdtZeroText: "#be123c",
  channelFlag: "#dc2626",
  channelFlagFill: "#dc2626",
  channelFlagStroke: "#ffffff",
  channelFlagLine: "rgba(220, 38, 38, 0.55)",
  channelFlagTimeText: "#b91c1c",
  cursorLine: "rgba(15, 23, 42, 0.55)",
  hoverLine: "rgba(15, 23, 42, 0.45)",
  hoverRingBg: "#0f172a",
  stepLine: "rgba(15, 23, 42, 0.28)",
  stepLineActive: "rgba(180, 83, 9, 0.65)",
  stepFirstGuide: "rgba(217, 119, 6, 0.48)",
  stepBadgeBg: "rgba(255, 255, 255, 0.96)",
  stepBadgeBorder: "rgba(15, 23, 42, 0.22)",
  stepBadgeBorderActive: "rgba(217, 119, 6, 0.85)",
  stepBadgeText: "#92400e",
  stepBadgeTextActive: "#b45309",
  stepDot: "#d97706",
  tagBg: "rgba(217, 119, 6, 0.10)",
  tagBorder: "rgba(217, 119, 6, 0.35)",
  tagText: "#92400e",
  dialFace: "#ffffff",
  dialFaceMuted: "#f1f5f9",
  dialStroke: "#cbd5e1",
  dialStrokeMuted: "#94a3b8",
  dialTrack: "rgba(15, 23, 42, 0.12)",
  dialTick: "rgba(15, 23, 42, 0.48)",
  dialTickMuted: "#94a3b8",
  dialNumber: "#334155",
  dialHubFill: "#e2e8f0",
  dialHubStroke: "#64748b",
  dialNeedleTail: "#64748b",
  dialNeedleTip: "#0f172a",
  dialValueText: "#0f172a",
  dialTargetTick: "#d97706",
  fluidBgStops: [
    "rgba(246, 247, 249, 0.98)",
    "rgba(239, 246, 255, 0.98)",
    "rgba(224, 242, 254, 0.98)",
  ],
  fluidWaves: [
    "rgba(14, 165, 233, 0.13)",
    "rgba(56, 189, 248, 0.16)",
    "rgba(2, 132, 199, 0.10)",
  ],
  fluidDropletFill: "rgba(2, 132, 199, 0.45)",
  fluidDropletShadow: "rgba(14, 165, 233, 0.28)",
  fluidRippleStroke: "rgba(2, 132, 199, 0.35)",
};

export function normalizeAppTheme(raw: unknown): AppTheme {
  return raw === "light" ? "light" : "dark";
}

export function loadAppTheme(): AppTheme {
  try {
    if (typeof localStorage === "undefined") return "dark";
    return normalizeAppTheme(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return "dark";
  }
}

export function saveAppTheme(theme: AppTheme): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(THEME_STORAGE_KEY, normalizeAppTheme(theme));
  } catch {}
}

export function applyThemeToDocument(theme: AppTheme): void {
  if (typeof document === "undefined" || !document.documentElement) return;
  const resolved = normalizeAppTheme(theme);
  const root = document.documentElement;
  root.dataset.theme = resolved;
  root.style.colorScheme = resolved;
  root.classList.toggle("dark", resolved === "dark");
  root.classList.toggle("light", resolved === "light");
}

export function getCanvasThemePalette(theme: AppTheme = "dark"): ThemeCanvasPalette {
  return theme === "light" ? LIGHT_CANVAS_PALETTE : DARK_CANVAS_PALETTE;
}

function parseHexColor(color: string): [number, number, number] | null {
  const trimmed = String(color || "").trim();
  const short = /^#([a-f0-9]{3})$/i.exec(trimmed);
  if (short) {
    const [r, g, b] = short[1].split("").map((ch) => parseInt(ch + ch, 16));
    return [r, g, b];
  }
  const full = /^#([a-f0-9]{6})$/i.exec(trimmed);
  if (full) {
    const hex = full[1];
    return [
      parseInt(hex.slice(0, 2), 16),
      parseInt(hex.slice(2, 4), 16),
      parseInt(hex.slice(4, 6), 16),
    ];
  }
  return null;
}

/**
 * Ensures colors designed for dark backgrounds (e.g. #ffffff, #f8fafc, #fef3c7)
 * remain readable on white surfaces in light mode, while keeping saturated accents intact.
 */
export function adaptColorForTheme(
  color: string,
  theme: AppTheme,
  lightFallback = "#0f172a"
): string {
  if (theme !== "light") return color;
  const rgb = parseHexColor(color);
  if (!rgb) {
    return /rgba?\(\s*255\s*,\s*255\s*,\s*255/i.test(color) ? lightFallback : color;
  }
  const luminance = (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
  return luminance > 0.72 ? lightFallback : color;
}

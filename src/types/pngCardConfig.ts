/**
 * PantaRhei Shot Card PNG Customization Settings Contract
 *
 * Governs exported 1200x675 shot card styling, theme override, visible graph lines,
 * barista/customer attribution badges, and decorative graphic styles.
 */

import {
  DEFAULT_GRAPH_VISIBILITY,
  encodeGraphVisibilityParam,
  parseGraphVisibilityParam,
  type ChannelSensitivity,
  type GraphSeriesVisibility,
} from "../utils/graphAnalytics.ts";

export type PngThemeMode = "dark" | "light";
export type PngGraphicStyle = "minimal" | "coffee_emblem" | "telemetry_grid" | "cafe_banner";

export interface PngCardConfig {
  themeMode: PngThemeMode;
  visibility: GraphSeriesVisibility;
  channelSensitivity: ChannelSensitivity;
  showBaristaName: boolean;
  showBaristaAvatar: boolean;
  showCustomerName: boolean;
  showPantaRheiBrand: boolean;
  showStepTriggers: boolean;
  customHeaderTitle?: string;
  graphicStyle: PngGraphicStyle;
  customFooterTag?: string;
  watermarkLogoDataUrl?: string;
  watermarkOpacity: number;
}

export const PNG_CARD_CONFIG_STORAGE_KEY = "pantarhei_png_card_config_v1";
export const PNG_CARD_CONFIG_STORE_KEY = "png_card_config";

export const DEFAULT_PNG_CARD_CONFIG: PngCardConfig = {
  themeMode: "dark",
  visibility: { ...DEFAULT_GRAPH_VISIBILITY },
  channelSensitivity: "moderate",
  showBaristaName: true,
  showBaristaAvatar: true,
  showCustomerName: true,
  showPantaRheiBrand: true,
  showStepTriggers: true,
  graphicStyle: "coffee_emblem",
  watermarkOpacity: 0.75,
};

const VALID_GRAPHIC_STYLES = new Set<PngGraphicStyle>([
  "minimal",
  "coffee_emblem",
  "telemetry_grid",
  "cafe_banner",
]);

export function normalizePngCardConfig(raw?: Partial<PngCardConfig> | null): PngCardConfig {
  const themeMode: PngThemeMode = raw?.themeMode === "light" ? "light" : "dark";
  const graphicStyle: PngGraphicStyle =
    raw?.graphicStyle && VALID_GRAPHIC_STYLES.has(raw.graphicStyle)
      ? raw.graphicStyle
      : "coffee_emblem";
  const sens: ChannelSensitivity =
    raw?.channelSensitivity === "sensitive" || raw?.channelSensitivity === "low"
      ? raw.channelSensitivity
      : "moderate";
  const rawOpacity = Number(raw?.watermarkOpacity);
  const watermarkOpacity = Number.isFinite(rawOpacity)
    ? Math.max(0.15, Math.min(1.0, Math.round(rawOpacity * 100) / 100))
    : DEFAULT_PNG_CARD_CONFIG.watermarkOpacity;
  const rawWatermark =
    typeof raw?.watermarkLogoDataUrl === "string" &&
    raw.watermarkLogoDataUrl.startsWith("data:image/") &&
    raw.watermarkLogoDataUrl.length <= 240_000
      ? raw.watermarkLogoDataUrl
      : undefined;

  return {
    themeMode,
    visibility: {
      ...DEFAULT_GRAPH_VISIBILITY,
      ...(raw?.visibility || {}),
    },
    channelSensitivity: sens,
    showBaristaName:
      typeof raw?.showBaristaName === "boolean"
        ? raw.showBaristaName
        : DEFAULT_PNG_CARD_CONFIG.showBaristaName,
    showBaristaAvatar:
      typeof raw?.showBaristaAvatar === "boolean"
        ? raw.showBaristaAvatar
        : DEFAULT_PNG_CARD_CONFIG.showBaristaAvatar,
    showCustomerName:
      typeof raw?.showCustomerName === "boolean"
        ? raw.showCustomerName
        : DEFAULT_PNG_CARD_CONFIG.showCustomerName,
    showPantaRheiBrand:
      typeof raw?.showPantaRheiBrand === "boolean"
        ? raw.showPantaRheiBrand
        : DEFAULT_PNG_CARD_CONFIG.showPantaRheiBrand,
    showStepTriggers:
      typeof raw?.showStepTriggers === "boolean"
        ? raw.showStepTriggers
        : DEFAULT_PNG_CARD_CONFIG.showStepTriggers,
    ...(raw?.customHeaderTitle?.trim()
      ? { customHeaderTitle: raw.customHeaderTitle.trim().slice(0, 42) }
      : {}),
    graphicStyle,
    ...(raw?.customFooterTag?.trim()
      ? { customFooterTag: raw.customFooterTag.trim().slice(0, 64) }
      : {}),
    ...(rawWatermark ? { watermarkLogoDataUrl: rawWatermark } : {}),
    watermarkOpacity,
  };
}

/**
 * Computes a logical bottom-right watermark bounding box strictly below the telemetry graph
 * (graph box ends at y = 580 on the 1200x675 canvas) so no graph data is ever covered.
 */
export function computeWatermarkRect(
  naturalWidth: number,
  naturalHeight: number,
  opts?: {
    maxW?: number;
    maxH?: number;
    canvasWidth?: number;
    graphBottomY?: number;
    marginRight?: number;
    bandHeight?: number;
  }
): { x: number; y: number; drawW: number; drawH: number } {
  const safeW = Math.max(1, naturalWidth || 120);
  const safeH = Math.max(1, naturalHeight || 48);
  const maxW = opts?.maxW ?? 136;
  const maxH = opts?.maxH ?? 56;
  const canvasWidth = opts?.canvasWidth ?? 1200;
  const graphBottomY = opts?.graphBottomY ?? 580;
  const marginRight = opts?.marginRight ?? 44;
  const bandHeight = opts?.bandHeight ?? 56;

  // Never upscale small logos; proportionally shrink larger logos inside footer safe box
  const scale = Math.min(maxW / safeW, maxH / safeH, 1);
  const drawW = Math.max(12, Math.round(safeW * scale));
  const drawH = Math.max(12, Math.round(safeH * scale));
  const x = canvasWidth - marginRight - drawW;
  const bandTop = graphBottomY + 8;
  const y = bandTop + Math.max(0, Math.round((bandHeight - drawH) / 2));
  return { x, y, drawW, drawH };
}

/**
 * Resizes an uploaded watermark image file to <= 320x160 PNG preserving transparency.
 */
export async function resizeWatermarkLogoFile(file: File): Promise<string> {
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error || new Error("Failed to read logo file"));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Unsupported image format"));
    el.src = rawUrl;
  });

  const maxSrcW = 320;
  const maxSrcH = 160;
  const nw = Math.max(1, img.naturalWidth || img.width || maxSrcW);
  const nh = Math.max(1, img.naturalHeight || img.height || maxSrcH);
  const scale = Math.min(maxSrcW / nw, maxSrcH / nh, 1);
  const outW = Math.max(16, Math.round(nw * scale));
  const outH = Math.max(16, Math.round(nh * scale));

  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return rawUrl;
  ctx.clearRect(0, 0, outW, outH);
  ctx.drawImage(img, 0, 0, outW, outH);
  return canvas.toDataURL("image/png");
}

export function loadPngCardConfig(): PngCardConfig {
  try {
    if (typeof localStorage === "undefined") return { ...DEFAULT_PNG_CARD_CONFIG };
    const raw = localStorage.getItem(PNG_CARD_CONFIG_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PNG_CARD_CONFIG };
    return normalizePngCardConfig(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_PNG_CARD_CONFIG };
  }
}

export function savePngCardConfig(cfg: PngCardConfig): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(
      PNG_CARD_CONFIG_STORAGE_KEY,
      JSON.stringify(normalizePngCardConfig(cfg))
    );
  } catch {}
}

/**
 * Compact URL parameter encoding for `?view=shot-card`:
 * `<graphicStyle>|<showBarista?1:0>|<showCustomer?1:0>|<lines>|<d|l>|<showBrand?1:0>`
 */
export function encodePngConfigParam(cfg: PngCardConfig): string {
  const g = cfg.graphicStyle;
  const b = cfg.showBaristaName ? "1" : "0";
  const c = cfg.showCustomerName ? "1" : "0";
  const lines = encodeGraphVisibilityParam(cfg.visibility);
  const t = cfg.themeMode === "light" ? "l" : "d";
  const brand = cfg.showPantaRheiBrand === false ? "0" : "1";
  return `${g}|${b}|${c}|${lines}|${t}|${brand}`;
}

export function parsePngConfigParam(
  raw: string | null | undefined,
  base: Partial<PngCardConfig> = {}
): PngCardConfig {
  if (!raw || typeof raw !== "string") return normalizePngCardConfig(base);
  const parts = raw.split("|");
  const graphicStyle = (parts[0] || "") as PngGraphicStyle;
  const showBaristaName = parts[1] !== "0";
  const showCustomerName = parts[2] !== "0";
  const visibility = parts[3] ? parseGraphVisibilityParam(parts[3]) : base.visibility;
  const parsedThemeMode: PngThemeMode | undefined =
    parts[4] === "l" ? "light" : parts[4] === "d" ? "dark" : undefined;
  const showPantaRheiBrand =
    parts.length >= 6 ? parts[5] !== "0" : base.showPantaRheiBrand;
  return normalizePngCardConfig({
    ...base,
    ...(parsedThemeMode ? { themeMode: parsedThemeMode } : {}),
    ...(typeof showPantaRheiBrand === "boolean" ? { showPantaRheiBrand } : {}),
    ...(VALID_GRAPHIC_STYLES.has(graphicStyle) ? { graphicStyle } : {}),
    showBaristaName,
    showCustomerName,
    ...(visibility ? { visibility } : {}),
  });
}

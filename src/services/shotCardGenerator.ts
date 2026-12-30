/**
 * PantaRhei High-Resolution Shot Card Infographic Generator (1200x675)
 * Renders an offscreen canvas containing complete extraction telemetry curves,
 * bean metadata, sensory tags, and dial-in metrics, returning PNG DataURL & Blob.
 */

import type { TelemetryPoint } from "./telemetrySimulator.ts";
import type { PantaBean } from "../types/bean.ts";
import {
  computeDRdtSeries,
  detectChannelingEvents,
  DEFAULT_GRAPH_VISIBILITY,
  type ChannelSensitivity,
  type GraphSeriesVisibility,
} from "../utils/graphAnalytics.ts";
import {
  extractStepMarkers,
  calculateStepLayout,
  drawStepTransitionLines,
  drawStepBadges,
} from "../utils/stepMarkers.ts";
import {
  drawCanvasStepTriggerRail,
  extractStepTriggerProgression,
} from "../utils/stepTriggers.ts";
import type { ProfileStep } from "../types/profile.ts";
import { getCanvasThemePalette, type AppTheme } from "../utils/themePalette.ts";
import {
  computeWatermarkRect,
  normalizePngCardConfig,
  type PngCardConfig,
} from "../types/pngCardConfig.ts";

export interface ShotCardOptions {
  bean?: PantaBean;
  history: TelemetryPoint[];
  dose: number;
  finalYield: number;
  extractionTime: number;
  peakPressure: number;
  avgFlow: number;
  tds: number;
  eyPercentage: string;
  rating: number;
  tags: string[];
  profileTitle?: string;
  profileSteps?: Array<Partial<ProfileStep> & { name?: string }>;
  targetYield?: number;
  shotTimestamp?: number;
  grinderSummary?: string;
  visibility?: Partial<GraphSeriesVisibility>;
  channelSensitivity?: ChannelSensitivity;
  theme?: AppTheme;
  pngConfig?: Partial<PngCardConfig>;
  baristaName?: string;
  baristaAvatarDataUrl?: string;
  customerName?: string;
  cafeTagline?: string;
}

function clipCanvasText(
  ctx: CanvasRenderingContext2D,
  raw: string,
  maxW: number
): string {
  if (maxW <= 12) return "";
  if (ctx.measureText(raw).width <= maxW) return raw;
  let out = raw;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxW) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

function drawCrispCircularAvatar(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  cx: number,
  cy: number,
  radius: number,
  ringColor: string
): void {
  const nw = img.naturalWidth || img.width || 0;
  const nh = img.naturalHeight || img.height || 0;
  const diameter = radius * 2;
  const srcSize = nw > 0 && nh > 0 ? Math.min(nw, nh) : 0;
  const sx = srcSize > 0 ? (nw - srcSize) / 2 : 0;
  const sy = srcSize > 0 ? (nh - srcSize) / 2 : 0;

  let drawSource: CanvasImageSource = img;
  let drawSx = sx;
  let drawSy = sy;
  let drawSw = srcSize || nw || diameter;
  let drawSh = srcSize || nh || diameter;

  // Stepped 2x downsampling when source is >2x larger than rendered diameter
  if (
    srcSize > diameter * 2 &&
    typeof document !== "undefined" &&
    typeof document.createElement === "function"
  ) {
    try {
      let curSize = Math.floor(srcSize / 2);
      let tempCanvas = document.createElement("canvas");
      tempCanvas.width = curSize;
      tempCanvas.height = curSize;
      let tCtx = tempCanvas.getContext("2d");
      if (tCtx) {
        tCtx.imageSmoothingEnabled = true;
        try {
          tCtx.imageSmoothingQuality = "high";
        } catch {}
        tCtx.drawImage(img, sx, sy, srcSize, srcSize, 0, 0, curSize, curSize);

        while (curSize > diameter * 2) {
          const nextSize = Math.max(diameter, Math.floor(curSize / 2));
          const nextCanvas = document.createElement("canvas");
          nextCanvas.width = nextSize;
          nextCanvas.height = nextSize;
          const nCtx = nextCanvas.getContext("2d");
          if (!nCtx) break;
          nCtx.imageSmoothingEnabled = true;
          try {
            nCtx.imageSmoothingQuality = "high";
          } catch {}
          nCtx.drawImage(tempCanvas, 0, 0, curSize, curSize, 0, 0, nextSize, nextSize);
          tempCanvas = nextCanvas;
          curSize = nextSize;
        }
        drawSource = tempCanvas;
        drawSx = 0;
        drawSy = 0;
        drawSw = curSize;
        drawSh = curSize;
      }
    } catch {
      // Fallback to direct drawImage in minimal/mock canvas environments
    }
  }

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  try {
    ctx.imageSmoothingQuality = "high";
  } catch {}
  if (typeof ctx.arc === "function" && typeof ctx.clip === "function") {
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.clip();
  }
  ctx.drawImage(drawSource, drawSx, drawSy, drawSw, drawSh, cx - radius, cy - radius, diameter, diameter);
  ctx.restore();

  if (typeof ctx.arc === "function") {
    ctx.save();
    ctx.strokeStyle = ringColor;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

export async function generateShotCardBlob(
  options: ShotCardOptions
): Promise<{ dataUrl: string; blob: Blob }> {
  const width = 1200;
  const height = 675;
  const resolvedPngCfg = normalizePngCardConfig(options.pngConfig);
  const theme: AppTheme = options.pngConfig
    ? resolvedPngCfg.themeMode
    : options.theme === "light"
    ? "light"
    : "dark";
  const pal = getCanvasThemePalette(theme);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not get 2D canvas context");
  }

  // 1. Background (dark obsidian gradient or white/alabaster editorial backdrop)
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  bgGrad.addColorStop(0, pal.cardBgStart);
  bgGrad.addColorStop(0.5, pal.cardBgMid);
  bgGrad.addColorStop(1, pal.cardBgEnd);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Decorative border
  ctx.strokeStyle = pal.cardBorder;
  ctx.lineWidth = 2;
  ctx.strokeRect(16, 16, width - 32, height - 32);

  // Optional Special Graphics Frame Overlays
  if (resolvedPngCfg.graphicStyle === "telemetry_grid") {
    ctx.strokeStyle = theme === "light" ? "rgba(2, 132, 199, 0.28)" : "rgba(56, 189, 248, 0.25)";
    ctx.lineWidth = 1.5;
    // Tech corner brackets
    ctx.strokeRect(24, 24, width - 48, height - 48);
  } else if (resolvedPngCfg.graphicStyle === "cafe_banner") {
    ctx.fillStyle = theme === "light" ? "rgba(217, 119, 6, 0.08)" : "rgba(245, 158, 11, 0.09)";
    ctx.fillRect(18, 18, width - 36, 70);
  }

  // Top header accent bar
  const glowGrad = ctx.createLinearGradient(40, 40, width - 40, 40);
  glowGrad.addColorStop(0, theme === "light" ? "rgba(180, 83, 9, 0.55)" : "rgba(245, 158, 11, 0.4)");
  glowGrad.addColorStop(0.5, theme === "light" ? "rgba(2, 132, 199, 0.55)" : "rgba(6, 182, 212, 0.4)");
  glowGrad.addColorStop(1, theme === "light" ? "rgba(225, 29, 72, 0.55)" : "rgba(244, 63, 94, 0.4)");
  ctx.fillStyle = glowGrad;
  ctx.fillRect(40, 36, width - 80, 2);

  // 2. Header text (+ Coffee Emblem / Banner customization)
  let titleOffsetX = 44;
  if (resolvedPngCfg.graphicStyle === "coffee_emblem") {
    // Minimal espresso cup crest
    ctx.strokeStyle = pal.accentTitle;
    ctx.lineWidth = 2;
    ctx.strokeRect(44, 54, 20, 18);
    ctx.beginPath();
    ctx.moveTo(64, 58);
    ctx.lineTo(69, 58);
    ctx.lineTo(69, 67);
    ctx.lineTo(64, 67);
    ctx.stroke();
    titleOffsetX = 78;
  }

  const showBrand = resolvedPngCfg.showPantaRheiBrand !== false;
  const customBannerText = resolvedPngCfg.customHeaderTitle?.trim().slice(0, 42) || "";
  let titleEndX = titleOffsetX;

  if (showBrand) {
    ctx.fillStyle = pal.textPrimary;
    ctx.font = "bold 26px system-ui, -apple-system, sans-serif";
    ctx.fillText("PantaRhei", titleOffsetX, 76);
    const brandWidth = Math.max(126, ctx.measureText("PantaRhei").width);
    titleEndX = titleOffsetX + brandWidth;

    if (customBannerText) {
      ctx.fillStyle = pal.textSecondary;
      ctx.font = "bold 16px system-ui, -apple-system, sans-serif";
      ctx.fillText(customBannerText, titleEndX + 14, 75);
      titleEndX = titleEndX + 14 + ctx.measureText(customBannerText).width;
    } else {
      ctx.fillStyle = pal.textMuted;
      ctx.font = "14px ui-monospace, monospace";
      const subHeader =
        resolvedPngCfg.graphicStyle === "cafe_banner" && options.cafeTagline?.trim()
          ? options.cafeTagline.trim().toUpperCase().slice(0, 36)
          : "DECENT DE1 ESPRESSO TELEMETRY";
      ctx.fillText(subHeader, titleEndX + 14, 74);
      titleEndX = titleEndX + 14 + ctx.measureText(subHeader).width;
    }
  } else if (customBannerText) {
    ctx.fillStyle = pal.textPrimary;
    ctx.font = "bold 26px system-ui, -apple-system, sans-serif";
    ctx.fillText(customBannerText, titleOffsetX, 76);
    titleEndX = titleOffsetX + ctx.measureText(customBannerText).width;
  }

  // Optional Barista & Customer attribution pills in top header center-right (never shows phone!)
  const safeBaristaName =
    resolvedPngCfg.showBaristaName && options.baristaName?.trim()
      ? options.baristaName.trim().slice(0, 22)
      : "";
  const safeCustomerName =
    resolvedPngCfg.showCustomerName && options.customerName?.trim()
      ? options.customerName.trim().slice(0, 24)
      : "";

  let chipX = Math.max(520, Math.round(titleEndX + 18));
  const chipsRightLimit = width - 256;
  const clipChipText = (raw: string, maxW: number): string => clipCanvasText(ctx, raw, maxW);

  // Pre-load barista avatar for large 92x92 medallion inside the Coffee Inventory Box
  let loadedAvatarImg: HTMLImageElement | null = null;
  if (
    resolvedPngCfg.showBaristaAvatar &&
    options.baristaAvatarDataUrl &&
    typeof Image !== "undefined"
  ) {
    try {
      const avatarSrc = options.baristaAvatarDataUrl;
      loadedAvatarImg = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        if (/^https?:\/\//i.test(avatarSrc)) {
          el.crossOrigin = "anonymous";
        }
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = avatarSrc;
      });
    } catch {
      loadedAvatarImg = null;
    }
  }
  const hasLargeBaristaMedallion = Boolean(loadedAvatarImg);

  // Fallback header Barista chip when no large medallion image is rendered
  if (safeBaristaName && !hasLargeBaristaMedallion && chipX + 48 < chipsRightLimit) {
    ctx.font = "bold 11px ui-monospace, monospace";
    const label = clipChipText(`Barista: ${safeBaristaName}`, chipsRightLimit - chipX - 20);
    if (label) {
      const textW = ctx.measureText(label).width;
      const chipW = textW + 20;
      ctx.fillStyle = pal.tagBg;
      ctx.fillRect(chipX, 51, chipW, 32);
      ctx.strokeStyle = pal.tagBorder;
      ctx.strokeRect(chipX, 51, chipW, 32);
      ctx.fillStyle = pal.tagText;
      ctx.fillText(label, chipX + 10, 71);
      chipX += chipW + 10;
    }
  }

  if (safeCustomerName && chipX + 48 < chipsRightLimit) {
    ctx.font = "bold 11px ui-monospace, monospace";
    const label = clipChipText(`For: ${safeCustomerName}`, chipsRightLimit - chipX - 20);
    if (label) {
      const chipW = ctx.measureText(label).width + 20;
      ctx.fillStyle = theme === "light" ? "rgba(21, 128, 61, 0.10)" : "rgba(16, 185, 129, 0.16)";
      ctx.fillRect(chipX, 51, chipW, 32);
      ctx.strokeStyle = theme === "light" ? "rgba(21, 128, 61, 0.35)" : "rgba(16, 185, 129, 0.45)";
      ctx.strokeRect(chipX, 51, chipW, 32);
      ctx.fillStyle = pal.pressure;
      ctx.fillText(label, chipX + 10, 71);
    }
  }

  const dateSource = options.shotTimestamp ? new Date(options.shotTimestamp) : new Date();
  const dateStr = dateSource.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  ctx.fillStyle = pal.textMuted;
  ctx.font = "14px ui-monospace, monospace";
  ctx.textAlign = "right";
  ctx.fillText(dateStr, width - 44, 74);
  ctx.textAlign = "left";

  // 3. Coffee Information Box (with dedicated 92x92 Barista Medallion on right when avatar loaded)
  ctx.fillStyle = pal.boxBg;
  ctx.fillRect(40, 96, 420, 150);
  ctx.strokeStyle = pal.boxBorder;
  ctx.strokeRect(40, 96, 420, 150);

  const coffeeMaxTextW = hasLargeBaristaMedallion ? 282 : 390;

  ctx.fillStyle = pal.accentTitle;
  ctx.font = "bold 11px ui-monospace, monospace";
  ctx.fillText("COFFEE INVENTORY", 56, 120);

  ctx.fillStyle = pal.textPrimary;
  ctx.font = "bold 24px system-ui, sans-serif";
  const coffeeTitle = options.bean?.name || "Espresso Shot";
  ctx.fillText(clipCanvasText(ctx, coffeeTitle, coffeeMaxTextW), 56, 152);

  const originLine = [
    options.bean?.roaster,
    options.bean?.countryOfOrigin,
    options.bean?.region,
  ]
    .filter(Boolean)
    .join(" · ");
  if (originLine) {
    ctx.fillStyle = pal.textSecondary;
    ctx.font = "15px system-ui, sans-serif";
    ctx.fillText(clipCanvasText(ctx, originLine, coffeeMaxTextW), 56, 178);
  }

  const varietals = options.bean?.varietal
    ? Array.isArray(options.bean.varietal)
      ? options.bean.varietal.filter(Boolean).join(", ")
      : String(options.bean.varietal).trim()
    : "";
  const terroirLine = [
    options.bean?.process,
    varietals,
    options.bean?.farm,
    options.bean?.altitude,
    typeof options.bean?.scaScore === "number" && options.bean.scaScore > 0
      ? `SCA ${options.bean.scaScore}`
      : "",
  ]
    .filter(Boolean)
    .join(" · ");
  if (terroirLine) {
    ctx.fillStyle = pal.textMuted;
    ctx.font = "13px ui-monospace, monospace";
    ctx.fillText(clipCanvasText(ctx, terroirLine, coffeeMaxTextW), 56, 204);
  }

  const profileGrinderLine = [
    options.profileTitle ? `Profile: ${options.profileTitle}` : "",
    options.grinderSummary || "",
  ]
    .filter(Boolean)
    .join(" · ");
  if (profileGrinderLine) {
    ctx.fillStyle = pal.accentInfo;
    ctx.font = "12px ui-monospace, monospace";
    ctx.fillText(clipCanvasText(ctx, profileGrinderLine, coffeeMaxTextW), 56, 232);
  }

  if (hasLargeBaristaMedallion && loadedAvatarImg) {
    drawCrispCircularAvatar(ctx, loadedAvatarImg, 400, 150, 46, pal.accentTitle);
    if (safeBaristaName) {
      ctx.save();
      ctx.textAlign = "center";
      ctx.fillStyle = pal.textMuted;
      ctx.font = "bold 9px ui-monospace, monospace";
      ctx.fillText("BARISTA", 400, 214);
      ctx.fillStyle = pal.tagText;
      ctx.font = "bold 12px system-ui, sans-serif";
      ctx.fillText(clipCanvasText(ctx, safeBaristaName, 104), 400, 232);
      ctx.restore();
      ctx.textAlign = "left";
    }
  }

  // 4. Metrics Cards Grid (Right of Coffee Box)
  const finiteOr = (v: unknown, def = 0): number =>
    typeof v === "number" && Number.isFinite(v) ? v : def;
  const safeExtTime = Math.max(0, finiteOr(options.extractionTime, 0));
  const safeFinalYield = Math.max(0, finiteOr(options.finalYield, 0));
  const safeDose = finiteOr(options.dose, 18) > 0 ? finiteOr(options.dose, 18) : 18;
  const safePeakP = Math.max(0, finiteOr(options.peakPressure, 0));
  const safeAvgF = Math.max(0, finiteOr(options.avgFlow, 0));
  const safeTds = Math.max(0, finiteOr(options.tds, 0));
  const safeRating = Math.max(0, finiteOr(options.rating, 0));

  const metrics = [
    { label: "TIME", val: `${safeExtTime.toFixed(1)}s`, color: pal.textPrimary },
    {
      label: "YIELD",
      val: `${safeFinalYield.toFixed(1)}g`,
      sub: `1:${(safeFinalYield / safeDose).toFixed(1)}`,
      color: pal.accentWarning,
    },
    { label: "PEAK PRESSURE", val: `${safePeakP.toFixed(1)} bar`, color: pal.pressure },
    { label: "AVG FLOW", val: `${safeAvgF.toFixed(1)} ml/s`, color: pal.waterFlow },
    {
      label: "EXTR. YIELD (EY%)",
      val: options.eyPercentage === "—" || !options.eyPercentage ? "—" : `${options.eyPercentage}%`,
      sub: safeTds > 0 ? `TDS: ${safeTds.toFixed(1)}%` : "TDS: —",
      color: pal.accentInfo,
    },
    {
      label: "RATING",
      val: safeRating > 0 ? `★ ${safeRating.toFixed(1)} / 10` : "Unrated",
      color: pal.dRdt,
    },
  ];

  const mStartX = 480;
  const mStartY = 96;
  const mCardW = 215;
  const mCardH = 68;
  const mGapX = 16;
  const mGapY = 14;

  metrics.forEach((m, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const x = mStartX + col * (mCardW + mGapX);
    const y = mStartY + row * (mCardH + mGapY);

    ctx.fillStyle = pal.boxBg;
    ctx.fillRect(x, y, mCardW, mCardH);
    ctx.strokeStyle = pal.boxBorder;
    ctx.strokeRect(x, y, mCardW, mCardH);

    ctx.fillStyle = pal.textMuted;
    ctx.font = "bold 10px ui-monospace, monospace";
    ctx.fillText(m.label, x + 14, y + 20);

    ctx.fillStyle = m.color;
    ctx.font = "bold 20px ui-monospace, monospace";
    ctx.fillText(m.val, x + 14, y + 46);

    if (m.sub) {
      ctx.fillStyle = pal.textSecondary;
      ctx.font = "11px ui-monospace, monospace";
      ctx.fillText(m.sub, x + 120, y + 46);
    }
  });

  const vis: GraphSeriesVisibility = {
    ...DEFAULT_GRAPH_VISIBILITY,
    ...resolvedPngCfg.visibility,
    ...(options.visibility || {}),
  };
  const sens: ChannelSensitivity =
    options.channelSensitivity || resolvedPngCfg.channelSensitivity || "moderate";

  // 5. Legend Bar (cleanly positioned above the plot box, showing only enabled series)
  const legY = 260;
  const legends = [
    ...(vis.pressure ? [{ label: "Pressure (bar)", color: pal.pressure }] : []),
    ...(vis.waterFlow ? [{ label: "Water Flow (ml/s)", color: pal.waterFlow }] : []),
    ...(vis.weightFlow ? [{ label: "Weight Flow (g/s)", color: pal.weightFlow }] : []),
    ...(vis.weight ? [{ label: "Weight (g)", color: pal.weight }] : []),
    ...(vis.dRdt ? [{ label: "dR/dt", color: pal.dRdt }] : []),
    ...(vis.channelFlags ? [{ label: "Channel Flags", color: pal.channelFlag }] : []),
  ];
  let curLegX = 44;
  legends.forEach((leg) => {
    ctx.fillStyle = leg.color;
    ctx.fillRect(curLegX, legY - 7, 12, 4);
    ctx.fillStyle = pal.textSecondary;
    ctx.font = "11px ui-monospace, monospace";
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(leg.label, curLegX + 18, legY);
    curLegX += ctx.measureText(leg.label).width + 38;
  });

  // 6. Telemetry Curves Graph Section
  const graphX = 40;
  const graphY = 272;
  const graphW = width - 80;
  const graphH = 308;

  ctx.fillStyle = pal.plotBg;
  ctx.fillRect(graphX, graphY, graphW, graphH);
  ctx.strokeStyle = pal.boxBorder;
  ctx.strokeRect(graphX, graphY, graphW, graphH);

  const stepTriggers = resolvedPngCfg.showStepTriggers
    ? extractStepTriggerProgression(options.history, options.profileSteps, {
        targetYield: options.targetYield ?? options.finalYield,
      })
    : [];

  const padLeft = 46;
  const padRight = 40;
  const padTop = 24;
  const padBottom = stepTriggers.length > 0 ? 52 : 24;
  const plotLeft = graphX + padLeft;
  const plotTop = graphY + padTop;
  const plotW = graphW - padLeft - padRight;
  const plotH = graphH - padTop - padBottom;

  const maxHistoryPressure = options.history.reduce((max, pt) => {
    const p = Number(pt?.pressure);
    const tp = Number(pt?.targetPressure);
    return Math.max(max, Number.isFinite(p) ? p : 0, Number.isFinite(tp) ? tp : 0);
  }, 0);
  const maxP = Math.max(9, Math.ceil(Math.max(safePeakP, maxHistoryPressure)));
  const maxFlowVal = options.history.reduce((max, pt) => {
    const f = Number(pt?.flow);
    const wf = Number(pt?.weightFlow);
    return Math.max(max, Number.isFinite(f) ? f : 0, Number.isFinite(wf) ? wf : 0);
  }, 0);
  const maxF = Math.max(8, Math.ceil(maxFlowVal));
  const finalTimeRaw =
    options.history.length > 0
      ? Number(options.history[options.history.length - 1].timeSeconds)
      : safeExtTime || 30;
  const finalTime = Number.isFinite(finalTimeRaw) ? finalTimeRaw : safeExtTime || 30;
  const maxTelemetryWeight = options.history.reduce(
    (max, pt) => Math.max(max, Number.isFinite(Number(pt?.weight)) ? Number(pt.weight) : 0),
    0
  );
  const maxT = Math.max(25, Math.ceil(Math.max(finalTime, safeExtTime) / 5) * 5);
  const maxW = Math.max(
    40,
    Math.ceil((Math.max(safeFinalYield, maxTelemetryWeight, 36) * 1.15) / 10) * 10
  );

  const getX = (t: number) => plotLeft + (t / maxT) * plotW;
  const getYPressure = (p: number) => plotTop + plotH - (p / maxP) * plotH;
  const getYFlow = (f: number) => plotTop + plotH - (f / maxF) * plotH;
  const getYWeight = (w: number) => plotTop + plotH - (w / maxW) * plotH;
  const getYDerivative = (v: number) => {
    const clamped = Math.max(-1.5, Math.min(1.0, v));
    return plotTop + plotH - ((clamped - (-1.5)) / 2.5) * plotH;
  };

  // Horizontal grid lines & Y-axis scales
  ctx.lineWidth = 1;
  for (let i = 0; i <= 6; i++) {
    const gy = plotTop + (plotH / 6) * i;
    const isMajor = i % 2 === 0;
    ctx.strokeStyle =
      i === 6
        ? pal.gridAxis
        : isMajor
        ? pal.gridMajor
        : pal.gridMinor;
    ctx.beginPath();
    ctx.moveTo(plotLeft, gy);
    ctx.lineTo(plotLeft + plotW, gy);
    ctx.stroke();

    if (isMajor) {
      const barVal = Math.round((maxP - (i * maxP) / 6) * 10) / 10;
      ctx.fillStyle = pal.pressureAxis;
      ctx.font = "bold 10px ui-monospace, monospace";
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(`${barVal}b`, plotLeft - 6, gy);

      if (vis.weight) {
        const wVal = Math.round(maxW - (i * maxW) / 6);
        ctx.fillStyle = pal.weightAxis;
        ctx.textAlign = "left";
        ctx.fillText(`${wVal}g`, plotLeft + plotW + 6, gy);
      }
    }
  }

  // Vertical time grid lines
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  for (let t = 0; t <= maxT; t += 5) {
    const gx = getX(t);
    ctx.strokeStyle = t === 0 ? pal.gridAxis : pal.gridMinor;
    ctx.beginPath();
    ctx.moveTo(gx, plotTop);
    ctx.lineTo(gx, plotTop + plotH);
    ctx.stroke();

    ctx.fillStyle = pal.textSecondary;
    ctx.font = "bold 10px ui-monospace, monospace";
    ctx.fillText(`${t}s`, gx, plotTop + plotH + 6);
  }

  // Step transition vertical lines
  const stepMarkers = extractStepMarkers(options.history, options.profileSteps);
  ctx.font = "bold 9px ui-monospace, monospace";
  const stepLayout = calculateStepLayout({
    stepMarkers,
    padLeft: plotLeft,
    plotW,
    padTop: plotTop,
    plotH,
    finalTime,
    maxSeconds: maxT,
    measureTextWidth: (text) => ctx.measureText(text).width,
    isLive: false,
  });
  drawStepTransitionLines(ctx, stepLayout, theme);

  ctx.strokeStyle = pal.plotBorder;
  ctx.strokeRect(plotLeft, plotTop, plotW, plotH);

  // Draw telemetry curves inside clipped plot bounds
  if (options.history.length >= 2) {
    ctx.save();
    if (typeof ctx.rect === "function" && typeof ctx.clip === "function") {
      ctx.beginPath();
      ctx.rect(plotLeft, plotTop, plotW, plotH);
      ctx.clip();
    }
    // Weight Curve
    if (vis.weight) {
      ctx.strokeStyle = pal.weight;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      options.history.forEach((pt, i) => {
        const x = getX(pt.timeSeconds);
        const y = getYWeight(pt.weight);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }

    // Weight Flow Curve (Espresso Brown)
    if (vis.weightFlow) {
      ctx.strokeStyle = pal.weightFlow;
      ctx.lineWidth = 3.0;
      ctx.beginPath();
      options.history.forEach((pt, i) => {
        const x = getX(pt.timeSeconds);
        const y = getYFlow(pt.weightFlow);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }

    // Water Flow Curve
    if (vis.waterFlow) {
      ctx.strokeStyle = pal.waterFlow;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      options.history.forEach((pt, i) => {
        const x = getX(pt.timeSeconds);
        const y = getYFlow(pt.flow);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }

    // Pressure Curve
    if (vis.pressure) {
      ctx.strokeStyle = pal.pressure;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      options.history.forEach((pt, i) => {
        const x = getX(pt.timeSeconds);
        const y = getYPressure(pt.pressure);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }

    // Derivative of Resistance (dR/dt) Curve
    const dRdtSeries =
      vis.dRdt || vis.channelFlags ? computeDRdtSeries(options.history) : [];

    if (vis.dRdt && dRdtSeries.length > 1) {
      const zeroY = getYDerivative(0);
      ctx.save();
      ctx.setLineDash([2, 4]);
      ctx.strokeStyle = pal.dRdtZeroLine;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(plotLeft, zeroY);
      ctx.lineTo(plotLeft + plotW, zeroY);
      ctx.stroke();

      ctx.fillStyle = pal.dRdtZeroText;
      ctx.font = "bold 9px ui-monospace, monospace";
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText("0 dR", plotLeft - 6, zeroY);
      ctx.restore();

      ctx.strokeStyle = pal.dRdt;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      dRdtSeries.forEach((pt, i) => {
        const x = getX(pt.timeSeconds);
        const y = getYDerivative(pt.dRdt);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }

    ctx.restore();

    // Step badges rendered above curves
    drawStepBadges(ctx, stepLayout, plotLeft, theme);

    if (stepTriggers.length > 0) {
      drawCanvasStepTriggerRail(ctx, {
        triggers: stepTriggers,
        padLeft: plotLeft,
        plotW,
        plotBottomY: plotTop + plotH,
        railTopY: plotTop + plotH + 20,
        maxSeconds: maxT,
        theme,
        compact: true,
      });
    }

    // Channeling Suspect Flags
    if (vis.channelFlags) {
      const channelingEvents = detectChannelingEvents(options.history, dRdtSeries, sens);
      channelingEvents.forEach((event) => {
        const ex = getX(event.timeSeconds);
        if (ex < plotLeft || ex > plotLeft + plotW) return;

        const warnY = plotTop + 20;

        ctx.save();
        ctx.setLineDash([3, 2]);
        ctx.strokeStyle = pal.channelFlagLine;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(ex, warnY + 14);
        ctx.lineTo(ex, plotTop + plotH);
        ctx.stroke();
        ctx.restore();

        if (vis.pressure) {
          ctx.save();
          ctx.fillStyle = pal.channelFlag;
          ctx.strokeStyle = pal.channelFlagStroke;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(ex, getYPressure(event.pressure), 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }

        ctx.save();
        ctx.fillStyle = pal.channelFlagFill;
        ctx.strokeStyle = pal.channelFlagStroke;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(ex, warnY - 8);
        ctx.lineTo(ex + 8, warnY + 6);
        ctx.lineTo(ex - 8, warnY + 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 9px ui-monospace, monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("!", ex, warnY + 1);

        ctx.fillStyle = pal.channelFlagTimeText;
        ctx.font = "bold 8px ui-monospace, monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.fillText(`${event.timeSeconds.toFixed(1)}s`, ex, warnY + 8);
      });
    }
  } else {
    drawStepBadges(ctx, stepLayout, plotLeft, theme);
  }

  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";

  // 7. Footer: Optional Bottom-Right Logo Watermark (strictly below graph at y >= 588) & Sensory Chips
  let watermarkRect: { x: number; y: number; drawW: number; drawH: number } | null = null;
  if (resolvedPngCfg.watermarkLogoDataUrl && typeof Image !== "undefined") {
    try {
      const wmImg = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = resolvedPngCfg.watermarkLogoDataUrl!;
      });
      watermarkRect = computeWatermarkRect(
        wmImg.naturalWidth || wmImg.width || 120,
        wmImg.naturalHeight || wmImg.height || 48
      );
      ctx.save();
      ctx.globalAlpha = resolvedPngCfg.watermarkOpacity;
      ctx.drawImage(
        wmImg,
        watermarkRect.x,
        watermarkRect.y,
        watermarkRect.drawW,
        watermarkRect.drawH
      );
      ctx.restore();
    } catch {}
  }

  const footerRightX = watermarkRect ? watermarkRect.x - 16 : width - 44;

  ctx.fillStyle = pal.textMuted;
  ctx.font = "12px ui-monospace, monospace";
  ctx.fillText("Sensory Notes:", 44, 620);

  const effectiveTags =
    options.tags.length > 0 ? options.tags : options.bean?.tastingNotes || [];
  let tagX = 145;
  const maxTagsRight = Math.min(width - 360, footerRightX - 240);
  if (effectiveTags.length === 0) {
    ctx.fillStyle = pal.textMuted;
    ctx.fillText("None logged", tagX, 620);
  } else {
    effectiveTags.forEach((tag) => {
      ctx.fillStyle = pal.tagBg;
      const tw = ctx.measureText(tag).width + 16;
      if (tagX + tw > maxTagsRight) return;
      ctx.fillRect(tagX, 606, tw, 20);
      ctx.strokeStyle = pal.tagBorder;
      ctx.strokeRect(tagX, 606, tw, 20);
      ctx.fillStyle = pal.tagText;
      ctx.fillText(tag, tagX + 8, 620);
      tagX += tw + 8;
    });
  }

  const defaultFooter = showBrand ? "PantaRhei · Decaid Skin · Instant Mobile Download" : "";
  const footerText = resolvedPngCfg.customFooterTag?.trim() || defaultFooter;
  if (footerText) {
    ctx.fillStyle = pal.textMuted;
    ctx.textAlign = "right";
    ctx.fillText(footerText, footerRightX, 620);
  }

  const dataUrl = canvas.toDataURL("image/png");
  const blob = await new Promise<Blob>((resolve) => {
    canvas.toBlob((b) => {
      if (b && b.size > 0) {
        resolve(b);
        return;
      }
      try {
        const parts = dataUrl.split(",");
        if (parts.length === 2) {
          const byteString = atob(parts[1]);
          const mime = parts[0].match(/:(.*?);/)?.[1] || "image/png";
          const ab = new ArrayBuffer(byteString.length);
          const ia = new Uint8Array(ab);
          for (let i = 0; i < byteString.length; i++) {
            ia[i] = byteString.charCodeAt(i);
          }
          resolve(new Blob([ab], { type: mime }));
          return;
        }
      } catch {}
      resolve(new Blob([], { type: "image/png" }));
    }, "image/png");
  });

  return { dataUrl, blob };
}

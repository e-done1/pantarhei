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
  profileSteps?: Array<{ name?: string }>;
  shotTimestamp?: number;
  grinderSummary?: string;
  visibility?: Partial<GraphSeriesVisibility>;
  channelSensitivity?: ChannelSensitivity;
}

export async function generateShotCardBlob(
  options: ShotCardOptions
): Promise<{ dataUrl: string; blob: Blob }> {
  const width = 1200;
  const height = 675;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not get 2D canvas context");
  }

  // 1. Background with rich dark coffee gradient
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  bgGrad.addColorStop(0, "#0b0d12");
  bgGrad.addColorStop(0.5, "#121620");
  bgGrad.addColorStop(1, "#0a0c10");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Decorative border
  ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
  ctx.lineWidth = 2;
  ctx.strokeRect(16, 16, width - 32, height - 32);

  // Top header glow accent
  const glowGrad = ctx.createLinearGradient(40, 40, width - 40, 40);
  glowGrad.addColorStop(0, "rgba(245, 158, 11, 0.4)");
  glowGrad.addColorStop(0.5, "rgba(6, 182, 212, 0.4)");
  glowGrad.addColorStop(1, "rgba(244, 63, 94, 0.4)");
  ctx.fillStyle = glowGrad;
  ctx.fillRect(40, 36, width - 80, 2);

  // 2. Header text
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 26px system-ui, -apple-system, sans-serif";
  ctx.fillText("PantaRhei", 44, 76);

  ctx.fillStyle = "#94a3b8";
  ctx.font = "14px ui-monospace, monospace";
  ctx.fillText("DECENT DE1 ESPRESSO TELEMETRY", 185, 74);

  const dateSource = options.shotTimestamp ? new Date(options.shotTimestamp) : new Date();
  const dateStr = dateSource.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  ctx.fillStyle = "#64748b";
  ctx.font = "14px ui-monospace, monospace";
  ctx.textAlign = "right";
  ctx.fillText(dateStr, width - 44, 74);
  ctx.textAlign = "left";

  // 3. Coffee Information Box
  ctx.fillStyle = "rgba(255, 255, 255, 0.03)";
  ctx.fillRect(40, 96, 420, 150);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
  ctx.strokeRect(40, 96, 420, 150);

  ctx.fillStyle = "#f59e0b";
  ctx.font = "bold 11px ui-monospace, monospace";
  ctx.fillText("COFFEE INVENTORY", 56, 120);

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 24px system-ui, sans-serif";
  const coffeeTitle = options.bean?.name || "Espresso Shot";
  ctx.fillText(
    coffeeTitle.length > 30 ? `${coffeeTitle.slice(0, 29)}…` : coffeeTitle,
    56,
    152
  );

  const originLine = [
    options.bean?.roaster,
    options.bean?.countryOfOrigin,
    options.bean?.region,
  ]
    .filter(Boolean)
    .join(" · ");
  if (originLine) {
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "15px system-ui, sans-serif";
    ctx.fillText(
      originLine.length > 44 ? `${originLine.slice(0, 43)}…` : originLine,
      56,
      178
    );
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
    ctx.fillStyle = "#94a3b8";
    ctx.font = "13px ui-monospace, monospace";
    ctx.fillText(
      terroirLine.length > 44 ? `${terroirLine.slice(0, 43)}…` : terroirLine,
      56,
      204
    );
  }

  const profileGrinderLine = [
    options.profileTitle ? `Profile: ${options.profileTitle}` : "",
    options.grinderSummary || "",
  ]
    .filter(Boolean)
    .join(" · ");
  if (profileGrinderLine) {
    ctx.fillStyle = "#38bdf8";
    ctx.font = "12px ui-monospace, monospace";
    const clipped =
      profileGrinderLine.length > 46
        ? `${profileGrinderLine.slice(0, 45)}…`
        : profileGrinderLine;
    ctx.fillText(clipped, 56, 232);
  }

  // 4. Metrics Cards Grid (Right of Coffee Box)
  const metrics = [
    { label: "TIME", val: `${options.extractionTime.toFixed(1)}s`, color: "#ffffff" },
    {
      label: "YIELD",
      val: `${options.finalYield.toFixed(1)}g`,
      sub: `1:${(options.finalYield / (options.dose || 18)).toFixed(1)}`,
      color: "#fbbf24",
    },
    { label: "PEAK PRESSURE", val: `${options.peakPressure.toFixed(1)} bar`, color: "#10b981" },
    { label: "AVG FLOW", val: `${options.avgFlow.toFixed(1)} ml/s`, color: "#38bdf8" },
    {
      label: "EXTR. YIELD (EY%)",
      val: options.eyPercentage === "—" ? "—" : `${options.eyPercentage}%`,
      sub: options.tds > 0 ? `TDS: ${options.tds.toFixed(1)}%` : "TDS: —",
      color: "#06b6d4",
    },
    {
      label: "RATING",
      val: options.rating > 0 ? `★ ${options.rating.toFixed(1)} / 10` : "Unrated",
      color: "#f43f5e",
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

    ctx.fillStyle = "rgba(255, 255, 255, 0.03)";
    ctx.fillRect(x, y, mCardW, mCardH);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
    ctx.strokeRect(x, y, mCardW, mCardH);

    ctx.fillStyle = "#64748b";
    ctx.font = "bold 10px ui-monospace, monospace";
    ctx.fillText(m.label, x + 14, y + 20);

    ctx.fillStyle = m.color;
    ctx.font = "bold 20px ui-monospace, monospace";
    ctx.fillText(m.val, x + 14, y + 46);

    if (m.sub) {
      ctx.fillStyle = "#94a3b8";
      ctx.font = "11px ui-monospace, monospace";
      ctx.fillText(m.sub, x + 120, y + 46);
    }
  });

  const vis: GraphSeriesVisibility = {
    ...DEFAULT_GRAPH_VISIBILITY,
    ...(options.visibility || {}),
  };
  const sens: ChannelSensitivity = options.channelSensitivity || "moderate";

  // 5. Legend Bar (cleanly positioned above the plot box, showing only enabled series)
  const legY = 260;
  const legends = [
    ...(vis.pressure ? [{ label: "Pressure (bar)", color: "#10b981" }] : []),
    ...(vis.waterFlow ? [{ label: "Water Flow (ml/s)", color: "#38bdf8" }] : []),
    ...(vis.weightFlow ? [{ label: "Weight Flow (g/s)", color: "#78350f" }] : []),
    ...(vis.weight ? [{ label: "Weight (g)", color: "#a855f7" }] : []),
    ...(vis.dRdt ? [{ label: "dR/dt", color: "#f43f5e" }] : []),
    ...(vis.channelFlags ? [{ label: "Channel Flags", color: "#ef4444" }] : []),
  ];
  let curLegX = 44;
  legends.forEach((leg) => {
    ctx.fillStyle = leg.color;
    ctx.fillRect(curLegX, legY - 7, 12, 4);
    ctx.fillStyle = "#cbd5e1";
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

  ctx.fillStyle = "rgba(10, 12, 16, 0.75)";
  ctx.fillRect(graphX, graphY, graphW, graphH);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.1)";
  ctx.strokeRect(graphX, graphY, graphW, graphH);

  const padLeft = 46;
  const padRight = 40;
  const padTop = 24;
  const padBottom = 24;
  const plotLeft = graphX + padLeft;
  const plotTop = graphY + padTop;
  const plotW = graphW - padLeft - padRight;
  const plotH = graphH - padTop - padBottom;

  const maxP = Math.max(9, Math.ceil(options.peakPressure));
  const maxFlowVal = options.history.reduce(
    (max, pt) => Math.max(max, pt.flow, pt.weightFlow),
    0
  );
  const maxF = Math.max(8, Math.ceil(maxFlowVal));
  const finalTime =
    options.history.length > 0
      ? options.history[options.history.length - 1].timeSeconds
      : options.extractionTime || 30;
  const maxTelemetryWeight = options.history.reduce(
    (max, pt) => Math.max(max, Number(pt.weight) || 0),
    0
  );
  const maxT = Math.max(25, Math.ceil(Math.max(finalTime, options.extractionTime) / 5) * 5);
  const maxW = Math.max(
    40,
    Math.ceil((Math.max(options.finalYield, maxTelemetryWeight, 36) * 1.15) / 10) * 10
  );

  const getX = (t: number) => plotLeft + (t / maxT) * plotW;
  const getYPressure = (p: number) => plotTop + plotH - (p / maxP) * plotH;
  const getYFlow = (f: number) => plotTop + plotH - (f / maxF) * plotH;
  const getYWeight = (w: number) => plotTop + plotH - (w / maxW) * plotH;
  const getYDerivative = (v: number) => {
    const clamped = Math.max(-3.0, Math.min(2.0, v));
    return plotTop + plotH - ((clamped - (-3.0)) / 5.0) * plotH;
  };

  // Horizontal grid lines & Y-axis scales
  ctx.lineWidth = 1;
  for (let i = 0; i <= 6; i++) {
    const gy = plotTop + (plotH / 6) * i;
    const isMajor = i % 2 === 0;
    ctx.strokeStyle =
      i === 6
        ? "rgba(255, 255, 255, 0.25)"
        : isMajor
        ? "rgba(255, 255, 255, 0.08)"
        : "rgba(255, 255, 255, 0.03)";
    ctx.beginPath();
    ctx.moveTo(plotLeft, gy);
    ctx.lineTo(plotLeft + plotW, gy);
    ctx.stroke();

    if (isMajor) {
      const barVal = Math.round((maxP - (i * maxP) / 6) * 10) / 10;
      ctx.fillStyle = "rgba(16, 185, 129, 0.85)";
      ctx.font = "bold 10px ui-monospace, monospace";
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(`${barVal}b`, plotLeft - 6, gy);

      if (vis.weight) {
        const wVal = Math.round(maxW - (i * maxW) / 6);
        ctx.fillStyle = "rgba(168, 85, 247, 0.85)";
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
    ctx.strokeStyle = t === 0 ? "rgba(255, 255, 255, 0.25)" : "rgba(255, 255, 255, 0.06)";
    ctx.beginPath();
    ctx.moveTo(gx, plotTop);
    ctx.lineTo(gx, plotTop + plotH);
    ctx.stroke();

    ctx.fillStyle = "rgba(203, 213, 225, 0.8)";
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
  drawStepTransitionLines(ctx, stepLayout);

  ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
  ctx.strokeRect(plotLeft, plotTop, plotW, plotH);

  // Draw telemetry curves inside clipped plot bounds
  if (options.history.length >= 2) {
    ctx.save();
    if (typeof ctx.rect === "function" && typeof ctx.clip === "function") {
      ctx.beginPath();
      ctx.rect(plotLeft, plotTop, plotW, plotH);
      ctx.clip();
    }
    // Weight Curve (Purple)
    if (vis.weight) {
      ctx.strokeStyle = "#a855f7";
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

    // Weight Flow Curve (Dark Espresso Brown)
    if (vis.weightFlow) {
      ctx.strokeStyle = "#78350f";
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

    // Water Flow Curve (Sky Blue)
    if (vis.waterFlow) {
      ctx.strokeStyle = "#38bdf8";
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

    // Pressure Curve (Emerald Green)
    if (vis.pressure) {
      ctx.strokeStyle = "#10b981";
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

    // Derivative of Resistance (dR/dt) Curve (Rose #f43f5e)
    const dRdtSeries =
      vis.dRdt || vis.channelFlags ? computeDRdtSeries(options.history) : [];

    if (vis.dRdt && dRdtSeries.length > 1) {
      const zeroY = getYDerivative(0);
      ctx.save();
      ctx.setLineDash([2, 4]);
      ctx.strokeStyle = "rgba(244, 63, 94, 0.28)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(plotLeft, zeroY);
      ctx.lineTo(plotLeft + plotW, zeroY);
      ctx.stroke();

      ctx.fillStyle = "rgba(244, 63, 94, 0.85)";
      ctx.font = "bold 9px ui-monospace, monospace";
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText("0 dR", plotLeft - 6, zeroY);
      ctx.restore();

      ctx.strokeStyle = "#f43f5e";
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
    drawStepBadges(ctx, stepLayout, plotLeft);

    // Channeling Suspect Flags (Crimson #ef4444)
    if (vis.channelFlags) {
      const channelingEvents = detectChannelingEvents(options.history, dRdtSeries, sens);
      channelingEvents.forEach((event) => {
        const ex = getX(event.timeSeconds);
        if (ex < plotLeft || ex > plotLeft + plotW) return;

        const warnY = plotTop + 20;

        ctx.save();
        ctx.setLineDash([3, 2]);
        ctx.strokeStyle = "rgba(239, 68, 68, 0.55)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(ex, warnY + 14);
        ctx.lineTo(ex, plotTop + plotH);
        ctx.stroke();
        ctx.restore();

        if (vis.pressure) {
          ctx.save();
          ctx.fillStyle = "#ef4444";
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(ex, getYPressure(event.pressure), 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }

        ctx.save();
        ctx.fillStyle = "#dc2626";
        ctx.strokeStyle = "#ffffff";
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

        ctx.fillStyle = "#fca5a5";
        ctx.font = "bold 8px ui-monospace, monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.fillText(`${event.timeSeconds.toFixed(1)}s`, ex, warnY + 8);
      });
    }
  } else {
    drawStepBadges(ctx, stepLayout, plotLeft);
  }

  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";

  // 7. Footer: Sensory chips & Export notice
  ctx.fillStyle = "#64748b";
  ctx.font = "12px ui-monospace, monospace";
  ctx.fillText("Sensory Notes:", 44, 620);

  const effectiveTags =
    options.tags.length > 0 ? options.tags : options.bean?.tastingNotes || [];
  let tagX = 145;
  if (effectiveTags.length === 0) {
    ctx.fillStyle = "#475569";
    ctx.fillText("None logged", tagX, 620);
  } else {
    effectiveTags.forEach((tag) => {
      ctx.fillStyle = "rgba(245, 158, 11, 0.15)";
      const tw = ctx.measureText(tag).width + 16;
      if (tagX + tw > width - 360) return;
      ctx.fillRect(tagX, 606, tw, 20);
      ctx.strokeStyle = "rgba(245, 158, 11, 0.4)";
      ctx.strokeRect(tagX, 606, tw, 20);
      ctx.fillStyle = "#fbbf24";
      ctx.fillText(tag, tagX + 8, 620);
      tagX += tw + 8;
    });
  }

  ctx.fillStyle = "#64748b";
  ctx.textAlign = "right";
  ctx.fillText("PantaRhei · Decaid Skin · Instant Mobile Download", width - 44, 620);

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

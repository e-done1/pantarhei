/**
 * Multi-Shot Comparison PNG Card Exporter
 *
 * Generates a high-resolution Dark/Light-aware comparison PNG containing the
 * color-coded shot legend, overlaid telemetry curves (matching visible line
 * toggles and stroke styles), and a compact "What Changed?" diff summary table.
 */

import type { ShotRecord } from "../types/shot.ts";
import {
  computeShotDiffRows,
  getShotColorHex,
  type AlignedCompareShot,
  type CompareAlignmentMode,
  type CompareChannelVisibility,
  type CompareColorMode,
} from "../utils/multiShotComparison.ts";
import { getCanvasThemePalette, type AppTheme } from "../utils/themePalette.ts";

export interface ComparisonCardExportParams {
  alignedShots: AlignedCompareShot[];
  baselineId: string;
  alignmentMode: CompareAlignmentMode;
  selectedStepName?: string;
  visibility: CompareChannelVisibility;
  colorMode: CompareColorMode;
  theme?: AppTheme;
}

const ALIGN_LABELS: Record<CompareAlignmentMode, string> = {
  start: "Pump Start (0.0s)",
  first_drop: "First Drop (0.0s)",
  peak_pressure: "Peak Pressure (0.0s)",
  profile_step: "Profile Step Start",
};

export function renderComparisonCardCanvas(params: ComparisonCardExportParams): HTMLCanvasElement {
  const {
    alignedShots,
    baselineId,
    alignmentMode,
    selectedStepName,
    visibility,
    colorMode,
    theme = "dark",
  } = params;

  const isLight = theme === "light";
  const pal = getCanvasThemePalette(theme);
  const W = 1280;
  const H = 860;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  // Background
  ctx.fillStyle = isLight ? "#f8fafc" : "#070b13";
  ctx.fillRect(0, 0, W, H);

  // Subtle card frame
  ctx.strokeStyle = isLight ? "#cbd5e1" : "#1e293b";
  ctx.lineWidth = 2;
  ctx.strokeRect(18, 18, W - 36, H - 36);

  // Header
  ctx.fillStyle = isLight ? "#0f172a" : "#f8fafc";
  ctx.font = "800 24px Inter, system-ui, sans-serif";
  ctx.fillText("PantaRhei · Multi-Shot Overlay Comparison", 40, 58);

  const alignText =
    alignmentMode === "profile_step" && selectedStepName
      ? `Aligned: Step "${selectedStepName}"`
      : `Aligned: ${ALIGN_LABELS[alignmentMode]}`;
  const activeLines = [
    visibility.pressure ? "Pressure" : null,
    visibility.waterFlow ? "Flow" : null,
    visibility.weightFlow ? "Wt Flow" : null,
    visibility.weight ? "Weight" : null,
    visibility.temperature ? "Temp" : null,
    visibility.dRdt ? "dR/dt" : null,
    visibility.channelFlags ? "Flags" : null,
  ]
    .filter(Boolean)
    .join(" · ");

  ctx.fillStyle = isLight ? "#475569" : "#94a3b8";
  ctx.font = "600 13px ui-monospace, monospace";
  ctx.fillText(`${alignedShots.length} shots  |  ${alignText}  |  Lines: ${activeLines || "None"}`, 40, 82);

  // Shot color legend strip
  const legendTop = 100;
  const gap = 10;
  const chipW = Math.floor((W - 80 - gap * (alignedShots.length - 1)) / Math.max(1, alignedShots.length));
  alignedShots.forEach((entry, idx) => {
    const x = 40 + idx * (chipW + gap);
    const col = getShotColorHex(idx, theme);
    const isBase = entry.shot.id === baselineId;
    ctx.fillStyle = isLight ? "#ffffff" : "#0f172a";
    ctx.fillRect(x, legendTop, chipW, 56);
    ctx.strokeStyle = col;
    ctx.lineWidth = isBase ? 2.5 : 1.5;
    ctx.strokeRect(x, legendTop, chipW, 56);

    // Color swatch
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(x + 16, legendTop + 20, 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = isLight ? "#0f172a" : "#f8fafc";
    ctx.font = "700 12px Inter, system-ui, sans-serif";
    const title = `#${idx + 1}${isBase ? " ★ Base" : ""}  ${entry.shot.beanName}`.slice(0, 28);
    ctx.fillText(title, x + 28, legendTop + 24);

    ctx.fillStyle = isLight ? "#475569" : "#94a3b8";
    ctx.font = "600 11px ui-monospace, monospace";
    const dose = Number.isFinite(entry.shot.actualDose) ? entry.shot.actualDose : 0;
    const yld = Number.isFinite(entry.shot.actualYield) ? entry.shot.actualYield : 0;
    const dur = Number.isFinite(entry.shot.durationSeconds) ? entry.shot.durationSeconds : 0;
    const sub = `Grind ${entry.shot.grindSetting || "—"} · ${dose.toFixed(1)}→${yld.toFixed(1)}g · ${dur.toFixed(1)}s`;
    ctx.fillText(sub.slice(0, 34), x + 12, legendTop + 44);
  });

  // Main Plot Box
  const plotX = 68;
  const plotY = 178;
  const plotW = W - 136;
  const plotH = 382;
  ctx.fillStyle = isLight ? "#f1f5f9" : "#05080f";
  ctx.fillRect(plotX, plotY, plotW, plotH);
  ctx.strokeStyle = isLight ? "#cbd5e1" : "#334155";
  ctx.lineWidth = 1;
  ctx.strokeRect(plotX, plotY, plotW, plotH);

  let minT = 0;
  let maxT = 30;
  let maxW = 45;
  alignedShots.forEach((entry) => {
    const pts = entry.alignedTelemetry;
    if (pts.length > 0) {
      minT = Math.min(minT, pts[0].alignedTime);
      maxT = Math.max(maxT, pts[pts.length - 1].alignedTime);
    }
    maxW = Math.max(maxW, (entry.shot.actualYield || 36) * 1.15);
  });
  const spanT = Math.max(1, maxT - minT);
  const xOf = (t: number) => plotX + ((t - minT) / spanT) * plotW;
  const yP = (p: number) => plotY + plotH - (Math.max(0, Math.min(12, p)) / 12) * plotH;
  const yF = (f: number) => plotY + plotH - (Math.max(0, Math.min(8, f)) / 8) * plotH;
  const yW = (w: number) => plotY + plotH - (Math.max(0, Math.min(maxW, w)) / maxW) * plotH;
  const yTemp = (tp: number) => plotY + plotH - (Math.max(0, Math.min(40, tp - 60)) / 40) * plotH;
  const yDRdt = (d: number) => plotY + plotH / 2 - (Math.max(-1.5, Math.min(1.5, d)) / 1.5) * (plotH * 0.44);

  // Horizontal grid lines
  ctx.strokeStyle = pal.gridMajor;
  ctx.lineWidth = 1;
  for (let p = 0; p <= 12; p += 3) {
    const y = yP(p);
    ctx.beginPath();
    ctx.moveTo(plotX, y);
    ctx.lineTo(plotX + plotW, y);
    ctx.stroke();
    ctx.fillStyle = pal.textMuted;
    ctx.font = "11px ui-monospace, monospace";
    ctx.textAlign = "right";
    ctx.fillText(`${p}b`, plotX - 8, y + 4);
  }
  ctx.textAlign = "left";
  if (visibility.weight) {
    for (let i = 0; i <= 4; i++) {
      const wVal = (maxW / 4) * i;
      ctx.fillStyle = pal.weight;
      ctx.font = "11px ui-monospace, monospace";
      ctx.fillText(`${Math.round(wVal)}g`, plotX + plotW + 8, yW(wVal) + 4);
    }
  } else if (visibility.temperature) {
    for (const tp of [60, 70, 80, 90, 100]) {
      ctx.fillStyle = isLight ? "#c2410c" : "#fb923c";
      ctx.font = "11px ui-monospace, monospace";
      ctx.fillText(`${tp}°`, plotX + plotW + 8, yTemp(tp) + 4);
    }
  }

  // Zero alignment vertical guide
  if (minT <= 0 && maxT >= 0) {
    const x0 = xOf(0);
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = isLight ? "#64748b" : "#94a3b8";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x0, plotY);
    ctx.lineTo(x0, plotY + plotH);
    ctx.stroke();
    ctx.restore();
  }

  // Time ticks
  ctx.fillStyle = pal.textMuted;
  ctx.font = "11px ui-monospace, monospace";
  ctx.textAlign = "center";
  const stepT = spanT > 45 ? 10 : 5;
  for (let t = Math.ceil(minT / stepT) * stepT; t <= maxT; t += stepT) {
    ctx.fillText(`${t}s`, xOf(t), plotY + plotH + 18);
  }
  ctx.textAlign = "left";

  // Curves
  const strokeLine = (
    pts: Array<{ t: number; v: number }>,
    yFn: (v: number) => number,
    color: string,
    dash: number[],
    width: number
  ) => {
    if (pts.length < 2) return;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.beginPath();
    pts.forEach((p, i) => {
      const x = xOf(p.t);
      const y = yFn(p.v);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.restore();
  };

  // Clip curves & channel flags cleanly inside plot area
  ctx.save();
  ctx.beginPath();
  ctx.rect(plotX, plotY, plotW, plotH);
  ctx.clip();

  alignedShots.forEach((entry, idx) => {
    const shotColor = getShotColorHex(idx, theme);
    const useShotCol = colorMode === "by_shot";
    const isRefDash = !useShotCol && entry.shot.id === baselineId;
    const pts = entry.alignedTelemetry;

    if (visibility.pressure) {
      strokeLine(
        pts.map((p) => ({ t: p.alignedTime, v: p.pressure })),
        yP,
        useShotCol ? shotColor : pal.pressure,
        isRefDash ? [6, 4] : [],
        2.6
      );
    }
    if (visibility.waterFlow) {
      strokeLine(
        pts.map((p) => ({ t: p.alignedTime, v: p.flow })),
        yF,
        useShotCol ? shotColor : pal.waterFlow,
        isRefDash ? [3, 4] : [7, 4],
        2.0
      );
    }
    if (visibility.weightFlow) {
      strokeLine(
        pts.map((p) => ({ t: p.alignedTime, v: p.weightFlow })),
        yF,
        useShotCol ? shotColor : pal.weightFlow,
        [2, 3],
        1.7
      );
    }
    if (visibility.weight) {
      strokeLine(
        pts.map((p) => ({ t: p.alignedTime, v: p.weight })),
        yW,
        useShotCol ? shotColor : pal.weight,
        [2, 4],
        1.8
      );
    }
    if (visibility.temperature) {
      strokeLine(
        pts.map((p) => ({ t: p.alignedTime, v: p.groupTemperature })),
        yTemp,
        useShotCol ? shotColor : theme === "light" ? "#ea580c" : "#fb923c",
        [1, 2],
        1.5
      );
    }
    if (visibility.dRdt) {
      strokeLine(
        entry.dRdtSeries.map((d) => ({ t: d.alignedTime, v: d.dRdt })),
        yDRdt,
        useShotCol ? shotColor : pal.dRdt,
        [8, 3, 2, 3],
        1.4
      );
    }
    if (visibility.channelFlags) {
      entry.channelEvents.forEach((ev) => {
        ctx.fillStyle = useShotCol ? shotColor : pal.channelFlag;
        ctx.beginPath();
        ctx.arc(xOf(ev.alignedTime), yP(ev.pressure), 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = isLight ? "#ffffff" : "#020617";
        ctx.lineWidth = 1;
        ctx.stroke();
      });
    }
  });
  ctx.restore();

  // Diff Table Summary (top 8 relevant rows)
  const diffRows = computeShotDiffRows(
    alignedShots.map((e) => e.shot),
    baselineId
  ).filter((r) => ["grind", "dose", "yield", "ratio", "time", "firstDrop", "ey", "rating", "channel"].includes(r.key));

  const tblX = 40;
  const tblY = 594;
  const tblW = W - 80;
  const labelColW = 140;
  const valColW = Math.floor((tblW - labelColW) / Math.max(1, alignedShots.length));
  const rowH = 24;

  ctx.fillStyle = isLight ? "#0f172a" : "#e2e8f0";
  ctx.font = "700 12px Inter, system-ui, sans-serif";
  ctx.fillText("WHAT CHANGED?  (★ Baseline Delta Comparison)", tblX, tblY - 8);

  diffRows.forEach((row, rIdx) => {
    const ry = tblY + rIdx * rowH;
    ctx.fillStyle = row.hasDiff
      ? isLight
        ? "rgba(245,158,11,0.12)"
        : "rgba(245,158,11,0.10)"
      : isLight
      ? "#ffffff"
      : "#0b1120";
    ctx.fillRect(tblX, ry, tblW, rowH - 1);
    if (row.hasDiff) {
      ctx.fillStyle = "#f59e0b";
      ctx.fillRect(tblX, ry, 4, rowH - 1);
    }

    ctx.fillStyle = isLight ? "#334155" : "#94a3b8";
    ctx.font = "700 11px ui-monospace, monospace";
    ctx.fillText(row.label, tblX + 12, ry + 16);

    row.cells.forEach((cell, cIdx) => {
      const cx = tblX + labelColW + cIdx * valColW;
      ctx.fillStyle = cell.isBaseline
        ? getShotColorHex(cIdx, theme)
        : isLight
        ? "#0f172a"
        : "#f1f5f9";
      ctx.font = "600 11px ui-monospace, monospace";
      const txt = cell.deltaText ? `${cell.text} (${cell.deltaText})` : cell.text;
      ctx.fillText(txt.slice(0, 26), cx + 8, ry + 16);
    });
  });

  // Footer
  ctx.fillStyle = pal.textMuted;
  ctx.font = "600 11px ui-monospace, monospace";
  ctx.fillText(`Stroke Guide:  ━━ Pressure   ╌╌ Flow   ··· Wt Flow / Weight   ─·─ dR/dt   ● Channel Flag`, 40, H - 30);

  return canvas;
}

export async function exportMultiShotComparisonPng(params: ComparisonCardExportParams): Promise<void> {
  const canvas = renderComparisonCardCanvas(params);
  await new Promise<void>((resolve) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        resolve();
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const dateStr = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `pantarhei_compare_${params.alignedShots.length}shots_${dateStr}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      resolve();
    }, "image/png");
  });
}

export type { ShotRecord };

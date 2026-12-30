import React, { useEffect, useMemo, useRef, useState } from "react";
import { useCanvasRepaintSignal } from "../hooks/useCanvasRepaintSignal.ts";
import {
  AlertTriangle,
  Download,
  Eye,
  EyeOff,
  Star,
  X,
} from "lucide-react";
import type { ShotRecord } from "../types/shot.ts";
import {
  loadChannelSensitivity,
  saveChannelSensitivity,
  type ChannelSensitivity,
} from "../utils/graphAnalytics.ts";
import { sampleAlignedPointAt } from "../utils/shotComparison.ts";
import { getCanvasThemePalette, type AppTheme } from "../utils/themePalette.ts";
import {
  DEFAULT_MULTI_COMPARE_VISIBILITY,
  FLOW_ONLY_VISIBILITY,
  FULL_TECH_VISIBILITY,
  PRESSURE_ONLY_VISIBILITY,
  alignShotForCompare,
  computeDeltaCurveSeries,
  computeShotDiffRows,
  extractSharedStepNames,
  getShotColorHex,
  type CompareAlignmentMode,
  type CompareChannelVisibility,
  type CompareColorMode,
} from "../utils/multiShotComparison.ts";
import { exportMultiShotComparisonPng } from "../services/comparisonCardExport.ts";

interface MultiShotComparePanelProps {
  shots: ShotRecord[];
  baselineId: string;
  onChangeBaseline: (shotId: string) => void;
  onRemoveShot: (shotId: string) => void;
  onClearAll: () => void;
  theme?: AppTheme;
}

export const MultiShotComparePanel: React.FC<MultiShotComparePanelProps> = ({
  shots,
  baselineId,
  onChangeBaseline,
  onRemoveShot,
  onClearAll,
  theme = "dark",
}) => {
  const isLight = theme === "light";
  const [visibility, setVisibility] = useState<CompareChannelVisibility>({
    ...DEFAULT_MULTI_COMPARE_VISIBILITY,
  });
  const [channelSensitivity, setChannelSensitivity] = useState<ChannelSensitivity>(() =>
    loadChannelSensitivity()
  );
  const [colorMode, setColorMode] = useState<CompareColorMode>("by_shot");
  const [alignmentMode, setAlignmentMode] = useState<CompareAlignmentMode>("first_drop");
  const [selectedStepName, setSelectedStepName] = useState<string>("");
  const [nudges, setNudges] = useState<Record<string, number>>({});
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(() => new Set());
  const [soloId, setSoloId] = useState<string | null>(null);
  const [deltaMetric, setDeltaMetric] = useState<"off" | "pressure" | "flow">("pressure");
  const [scrubTime, setScrubTime] = useState<number | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  const mainCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const deltaCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasRepaintTick = useCanvasRepaintSignal(mainCanvasRef, deltaCanvasRef);
  const [canvasResizeTick, setCanvasResizeTick] = useState(0);

  // Prune stale soloId / hiddenIds / nudges when shots are removed
  useEffect(() => {
    const validIds = new Set(shots.map((s) => s.id));
    setSoloId((prev) => (prev && !validIds.has(prev) ? null : prev));
    setHiddenIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (validIds.has(id)) next.add(id);
        else changed = true;
      });
      return changed ? next : prev;
    });
    setNudges((prev) => {
      const keys = Object.keys(prev);
      if (keys.every((k) => validIds.has(k))) return prev;
      const next: Record<string, number> = {};
      keys.forEach((k) => {
        if (validIds.has(k)) next[k] = prev[k];
      });
      return next;
    });
  }, [shots]);

  // Crisp canvas redraw on sidebar collapse or tablet rotation
  useEffect(() => {
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      setCanvasResizeTick((t) => t + 1);
    });
    if (mainCanvasRef.current) ro.observe(mainCanvasRef.current);
    if (deltaCanvasRef.current) ro.observe(deltaCanvasRef.current);
    return () => ro.disconnect();
  }, [deltaMetric]);

  const sharedSteps = useMemo(() => extractSharedStepNames(shots), [shots]);
  const activeStepName = selectedStepName && sharedSteps.includes(selectedStepName)
    ? selectedStepName
    : sharedSteps[0] || "";

  const effectiveBaselineId = shots.some((s) => s.id === baselineId)
    ? baselineId
    : shots.find((s) => s.isGoldenShot)?.id || shots[0]?.id || "";

  // If >2 shots are selected, force Color by Shot so lines remain distinguishable
  const effectiveColorMode: CompareColorMode = shots.length > 2 ? "by_shot" : colorMode;

  const alignedShots = useMemo(
    () =>
      shots.map((shot) =>
        alignShotForCompare(shot, alignmentMode, {
          stepName: activeStepName,
          nudgeSeconds: nudges[shot.id] || 0,
          sensitivity: channelSensitivity,
        })
      ),
    [shots, alignmentMode, activeStepName, nudges, channelSensitivity]
  );

  const visibleEntries = useMemo(
    () => alignedShots.filter((entry) => !hiddenIds.has(entry.shot.id)),
    [alignedShots, hiddenIds]
  );

  const timeDomain = useMemo(() => {
    const mins: number[] = [];
    const maxs: number[] = [];
    const source = visibleEntries.length > 0 ? visibleEntries : alignedShots;
    source.forEach((e) => {
      if (e.alignedTelemetry.length > 0) {
        mins.push(e.alignedTelemetry[0].alignedTime);
        maxs.push(e.alignedTelemetry[e.alignedTelemetry.length - 1].alignedTime);
      }
    });
    const minT = mins.length ? Math.min(0, ...mins) : 0;
    const maxT = maxs.length ? Math.max(10, ...maxs) : 30;
    return { minT, maxT, span: Math.max(1, maxT - minT) };
  }, [alignedShots, visibleEntries]);

  const maxWeightDomain = useMemo(() => {
    let maxW = 45;
    shots.forEach((s) => {
      maxW = Math.max(maxW, (s.actualYield || 36) * 1.15);
    });
    return maxW;
  }, [shots]);

  const deltaSeriesList = useMemo(() => {
    if (deltaMetric === "off") return [];
    const baseEntry = alignedShots.find((e) => e.shot.id === effectiveBaselineId);
    if (!baseEntry) return [];
    return alignedShots
      .map((entry, idx) => ({ entry, idx }))
      .filter(({ entry }) => entry.shot.id !== effectiveBaselineId && !hiddenIds.has(entry.shot.id))
      .map(({ entry, idx }) => ({
        shotId: entry.shot.id,
        idx,
        points: computeDeltaCurveSeries(entry.alignedTelemetry, baseEntry.alignedTelemetry, deltaMetric),
      }))
      .filter((s) => s.points.length >= 2);
  }, [alignedShots, effectiveBaselineId, deltaMetric, hiddenIds]);

  const diffRows = useMemo(
    () => computeShotDiffRows(shots, effectiveBaselineId),
    [shots, effectiveBaselineId]
  );

  const toggleChannel = (key: keyof CompareChannelVisibility) => {
    setVisibility((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSensitivityChange = (next: ChannelSensitivity) => {
    setChannelSensitivity(next);
    saveChannelSensitivity(next);
  };

  const toggleHidden = (shotId: string) => {
    setHiddenIds((prev) => {
      const next = new Set(prev);
      if (next.has(shotId)) next.delete(shotId);
      else next.add(shotId);
      return next;
    });
  };

  const adjustNudge = (shotId: string, delta: number) => {
    setNudges((prev) => {
      const next = Math.round(((prev[shotId] || 0) + delta) * 10) / 10;
      const clamped = Math.max(-5, Math.min(5, next));
      return { ...prev, [shotId]: clamped };
    });
  };

  // Main high-DPI overlaid canvas
  useEffect(() => {
    const canvas = mainCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth || 640;
    const height = canvas.clientHeight || 270;
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const pal = getCanvasThemePalette(theme);
    const padL = 38;
    const padR = 40;
    const padT = 16;
    const padB = 24;
    const plotW = Math.max(10, width - padL - padR);
    const plotH = Math.max(10, height - padT - padB);

    const xOf = (t: number) => padL + ((t - timeDomain.minT) / timeDomain.span) * plotW;
    const yP = (p: number) => padT + plotH - (Math.max(0, Math.min(12, p)) / 12) * plotH;
    const yF = (f: number) => padT + plotH - (Math.max(0, Math.min(8, f)) / 8) * plotH;
    const yW = (w: number) => padT + plotH - (Math.max(0, Math.min(maxWeightDomain, w)) / maxWeightDomain) * plotH;
    const yTemp = (tp: number) => padT + plotH - (Math.max(0, Math.min(40, tp - 60)) / 40) * plotH;
    const yDRdt = (d: number) => padT + plotH / 2 - (Math.max(-1.5, Math.min(1.5, d)) / 1.5) * (plotH * 0.44);

    // Subtle plot background
    ctx.fillStyle = isLight ? "#f8fafc" : "#050912";
    ctx.fillRect(padL, padT, plotW, plotH);

    // Grid lines
    ctx.strokeStyle = pal.gridMajor;
    ctx.lineWidth = 1;
    for (let p = 0; p <= 12; p += 3) {
      const y = yP(p);
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + plotW, y);
      ctx.stroke();

      ctx.fillStyle = pal.textMuted;
      ctx.font = "10px ui-monospace, monospace";
      ctx.textAlign = "right";
      ctx.fillText(`${p}b`, padL - 5, y + 3);
    }

    // Right axis (Weight or Temp)
    ctx.textAlign = "left";
    if (visibility.weight) {
      for (let i = 0; i <= 4; i++) {
        const wv = (maxWeightDomain / 4) * i;
        ctx.fillStyle = pal.weight;
        ctx.font = "9.5px ui-monospace, monospace";
        ctx.fillText(`${Math.round(wv)}g`, padL + plotW + 5, yW(wv) + 3);
      }
    } else if (visibility.temperature) {
      for (const temp of [65, 75, 85, 95]) {
        ctx.fillStyle = isLight ? "#ea580c" : "#fb923c";
        ctx.font = "9.5px ui-monospace, monospace";
        ctx.fillText(`${temp}°`, padL + plotW + 5, yTemp(temp) + 3);
      }
    }

    // Zero alignment line
    if (timeDomain.minT <= 0 && timeDomain.maxT >= 0) {
      const x0 = xOf(0);
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = "#f59e0b";
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(x0, padT);
      ctx.lineTo(x0, padT + plotH);
      ctx.stroke();
      ctx.fillStyle = "#f59e0b";
      ctx.font = "9.5px ui-monospace, monospace";
      ctx.fillText(
        alignmentMode === "first_drop"
          ? "1st drop (0s)"
          : alignmentMode === "peak_pressure"
          ? "Peak P (0s)"
          : alignmentMode === "profile_step"
          ? `${activeStepName || "Step"} (0s)`
          : "0.0s",
        x0 + 4,
        padT + 10
      );
      ctx.restore();
    }

    // dR/dt centerline if visible
    if (visibility.dRdt) {
      ctx.save();
      ctx.setLineDash([2, 4]);
      ctx.strokeStyle = isLight ? "rgba(225,29,72,0.35)" : "rgba(244,63,94,0.35)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padL, padT + plotH / 2);
      ctx.lineTo(padL + plotW, padT + plotH / 2);
      ctx.stroke();
      ctx.restore();
    }

    const strokeCurve = (
      pts: Array<{ t: number; v: number }>,
      yFn: (v: number) => number,
      color: string,
      dash: number[],
      lineW: number,
      alpha: number
    ) => {
      if (pts.length < 2) return;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color;
      ctx.lineWidth = lineW;
      ctx.setLineDash(dash);
      ctx.beginPath();
      pts.forEach((pt, idx) => {
        const x = xOf(pt.t);
        const y = yFn(pt.v);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.restore();
    };

    // Draw non-solo shots first, solo/baseline on top for clarity
    const ordered = alignedShots
      .map((entry, idx) => ({ entry, idx }))
      .sort((a, b) => {
        const aTop = a.entry.shot.id === soloId ? 2 : a.entry.shot.id === effectiveBaselineId ? 1 : 0;
        const bTop = b.entry.shot.id === soloId ? 2 : b.entry.shot.id === effectiveBaselineId ? 1 : 0;
        return aTop - bTop;
      });

    ordered.forEach(({ entry, idx }) => {
      if (hiddenIds.has(entry.shot.id)) return;
      const isDimmed = soloId !== null && soloId !== entry.shot.id;
      const alpha = isDimmed ? 0.2 : 1;
      const shotCol = getShotColorHex(idx, theme);
      const byShot = effectiveColorMode === "by_shot";
      const isClassicRef = !byShot && entry.shot.id === effectiveBaselineId;
      const pts = entry.alignedTelemetry;

      if (visibility.pressure) {
        strokeCurve(
          pts.map((p) => ({ t: p.alignedTime, v: p.pressure })),
          yP,
          byShot ? shotCol : pal.pressure,
          isClassicRef ? [6, 4] : [],
          entry.shot.id === soloId ? 3.0 : isClassicRef ? 1.8 : 2.3,
          alpha
        );
      }
      if (visibility.waterFlow) {
        strokeCurve(
          pts.map((p) => ({ t: p.alignedTime, v: p.flow })),
          yF,
          byShot ? shotCol : pal.waterFlow,
          isClassicRef ? [3, 4] : [7, 4],
          1.9,
          alpha
        );
      }
      if (visibility.weightFlow) {
        strokeCurve(
          pts.map((p) => ({ t: p.alignedTime, v: p.weightFlow })),
          yF,
          byShot ? shotCol : pal.weightFlow,
          [2, 3],
          1.6,
          alpha
        );
      }
      if (visibility.weight) {
        strokeCurve(
          pts.map((p) => ({ t: p.alignedTime, v: p.weight })),
          yW,
          byShot ? shotCol : pal.weight,
          [2, 4],
          1.7,
          alpha
        );
      }
      if (visibility.temperature) {
        strokeCurve(
          pts.map((p) => ({ t: p.alignedTime, v: p.groupTemperature })),
          yTemp,
          byShot ? shotCol : isLight ? "#ea580c" : "#fb923c",
          [1, 2],
          1.5,
          alpha
        );
      }
      if (visibility.dRdt) {
        strokeCurve(
          entry.dRdtSeries.map((d) => ({ t: d.alignedTime, v: d.dRdt })),
          yDRdt,
          byShot ? shotCol : pal.dRdt,
          [8, 3, 2, 3],
          1.4,
          alpha * 0.9
        );
      }
      if (visibility.channelFlags) {
        entry.channelEvents.forEach((ev) => {
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.fillStyle = byShot ? shotCol : pal.channelFlag;
          ctx.beginPath();
          ctx.arc(xOf(ev.alignedTime), yP(ev.pressure), 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = isLight ? "#ffffff" : "#020617";
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.restore();
        });
      }
    });

    // Synchronized scrub crosshair & dots
    if (scrubTime !== null) {
      const cx = xOf(scrubTime);
      ctx.save();
      ctx.strokeStyle = isLight ? "#0f172a" : "#f8fafc";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(cx, padT);
      ctx.lineTo(cx, padT + plotH);
      ctx.stroke();
      ctx.restore();

      alignedShots.forEach((entry, idx) => {
        if (hiddenIds.has(entry.shot.id)) return;
        const sampled = sampleAlignedPointAt(entry.alignedTelemetry, scrubTime);
        if (!sampled) return;
        const dotColor = getShotColorHex(idx, theme);
        const yPos = visibility.pressure
          ? yP(sampled.pressure)
          : visibility.waterFlow
          ? yF(sampled.flow)
          : yW(sampled.weight);
        ctx.fillStyle = dotColor;
        ctx.beginPath();
        ctx.arc(cx, yPos, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = isLight ? "#ffffff" : "#020617";
        ctx.lineWidth = 1.4;
        ctx.stroke();
      });
    }

    // Time ticks
    ctx.fillStyle = pal.textMuted;
    ctx.font = "10px ui-monospace, monospace";
    ctx.textAlign = "center";
    const stepT = timeDomain.span > 45 ? 10 : 5;
    for (let t = Math.ceil(timeDomain.minT / stepT) * stepT; t <= timeDomain.maxT; t += stepT) {
      ctx.fillText(`${t}s`, xOf(t), height - 6);
    }
  }, [
    alignedShots,
    visibility,
    effectiveColorMode,
    effectiveBaselineId,
    alignmentMode,
    activeStepName,
    hiddenIds,
    soloId,
    scrubTime,
    timeDomain,
    maxWeightDomain,
    canvasResizeTick,
    canvasRepaintTick,
    theme,
    isLight,
  ]);

  // Delta (Shot - Base) sub-chart canvas
  useEffect(() => {
    if (deltaMetric === "off") return;
    const canvas = deltaCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth || 640;
    const height = canvas.clientHeight || 86;
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const pal = getCanvasThemePalette(theme);
    const padL = 38;
    const padR = 40;
    const padT = 8;
    const padB = 10;
    const plotW = Math.max(10, width - padL - padR);
    const plotH = Math.max(10, height - padT - padB);
    const maxAbs = deltaMetric === "pressure" ? 2.5 : 1.5;

    const xOf = (t: number) => padL + ((t - timeDomain.minT) / timeDomain.span) * plotW;
    const yOf = (d: number) => padT + plotH / 2 - (Math.max(-maxAbs, Math.min(maxAbs, d)) / maxAbs) * (plotH * 0.45);

    ctx.fillStyle = isLight ? "#f1f5f9" : "#050912";
    ctx.fillRect(padL, padT, plotW, plotH);

    // Zero baseline
    ctx.strokeStyle = isLight ? "#64748b" : "#475569";
    ctx.setLineDash([3, 3]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padL, yOf(0));
    ctx.lineTo(padL + plotW, yOf(0));
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = pal.textMuted;
    ctx.font = "9px ui-monospace, monospace";
    ctx.textAlign = "right";
    ctx.fillText(`+${maxAbs}`, padL - 5, padT + 8);
    ctx.fillText("0", padL - 5, yOf(0) + 3);
    ctx.fillText(`-${maxAbs}`, padL - 5, padT + plotH);

    deltaSeriesList.forEach(({ shotId, idx, points }) => {
      const col = getShotColorHex(idx, theme);
      const isDimmed = soloId !== null && soloId !== shotId;
      ctx.save();
      ctx.globalAlpha = isDimmed ? 0.2 : 1;
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      points.forEach((p, i) => {
        const x = xOf(p.alignedTime);
        const y = yOf(p.delta);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.restore();
    });

    if (scrubTime !== null) {
      const cx = xOf(scrubTime);
      ctx.strokeStyle = isLight ? "#0f172a" : "#f8fafc";
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(cx, padT);
      ctx.lineTo(cx, padT + plotH);
      ctx.stroke();
    }
  }, [deltaMetric, deltaSeriesList, timeDomain, scrubTime, soloId, canvasResizeTick, canvasRepaintTick, theme, isLight]);

  const handlePointerScrub = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const padL = 38;
    const padR = 40;
    const plotW = Math.max(10, rect.width - padL - padR);
    const rel = Math.max(0, Math.min(1, (e.clientX - rect.left - padL) / plotW));
    setScrubTime(timeDomain.minT + rel * timeDomain.span);
  };

  const handleExportPng = async () => {
    setIsExporting(true);
    try {
      await exportMultiShotComparisonPng({
        alignedShots: visibleEntries.length >= 1 ? visibleEntries : alignedShots,
        baselineId: effectiveBaselineId,
        alignmentMode,
        selectedStepName: activeStepName,
        visibility,
        colorMode: effectiveColorMode,
        theme,
      });
    } finally {
      setIsExporting(false);
    }
  };

  const baseCursorPt = useMemo(() => {
    if (scrubTime === null) return null;
    const baseEntry = alignedShots.find((e) => e.shot.id === effectiveBaselineId);
    return baseEntry ? sampleAlignedPointAt(baseEntry.alignedTelemetry, scrubTime) : null;
  }, [alignedShots, effectiveBaselineId, scrubTime]);

  const channelPill = (
    key: keyof CompareChannelVisibility,
    label: string,
    activeClass: string,
    dotColor: string
  ) => {
    const active = visibility[key];
    return (
      <button
        key={key}
        type="button"
        onClick={() => toggleChannel(key)}
        className={`flex items-center space-x-1 px-2 py-0.5 rounded-md border font-mono text-[10px] transition-all cursor-pointer shrink-0 ${
          active
            ? `${activeClass} font-bold shadow-sm`
            : isLight
            ? "bg-slate-100 border-slate-300 text-slate-500 opacity-60 line-through"
            : "bg-decent-surface border-decent-border/40 text-decent-muted opacity-45 line-through"
        }`}
      >
        {key === "channelFlags" ? (
          <AlertTriangle className={`w-2.5 h-2.5 ${active ? "text-red-400" : "text-gray-500"}`} />
        ) : (
          <span
            style={{ backgroundColor: active ? dotColor : "#64748b" }}
            className="w-2 h-2 rounded-full shrink-0"
          />
        )}
        <span>{label}</span>
        {active ? <Eye className="w-2.5 h-2.5 opacity-75" /> : <EyeOff className="w-2.5 h-2.5" />}
      </button>
    );
  };

  return (
    <div className="flex flex-col flex-1 min-h-0 space-y-1.5 overflow-y-auto pr-0.5">
      {/* 1. Prominent Compact Shot Color Identity Legend Bar */}
      <div className="flex flex-wrap items-center gap-1">
        {shots.map((s, idx) => {
          const hex = getShotColorHex(idx, theme);
          const isBase = s.id === effectiveBaselineId;
          const isHidden = hiddenIds.has(s.id);
          const isSolo = soloId === s.id;
          const nudge = nudges[s.id] || 0;
          return (
            <div
              key={s.id}
              style={{
                borderColor: hex,
                backgroundColor: isSolo
                  ? `${hex}28`
                  : isLight
                  ? "rgba(255,255,255,0.95)"
                  : "rgba(15,23,42,0.88)",
              }}
              className={`rounded-lg border px-1.5 py-0.5 flex items-center gap-1 transition-all ${
                isHidden ? "opacity-40" : ""
              } ${isBase ? "ring-1 ring-amber-400/50" : ""}`}
            >
              <button
                type="button"
                onClick={() => setSoloId((prev) => (prev === s.id ? null : s.id))}
                title={`Click to Solo #${idx + 1} (${s.beanName} @${s.grindSetting || "—"} · ${(Number.isFinite(s.actualDose) ? s.actualDose : 0).toFixed(1)}→${(Number.isFinite(s.actualYield) ? s.actualYield : 0).toFixed(1)}g · ${(Number.isFinite(s.durationSeconds) ? s.durationSeconds : 0).toFixed(0)}s · ★${(Number.isFinite(s.rating) ? s.rating : 0).toFixed(1)})`}
                className="flex items-center gap-1 cursor-pointer text-left min-w-0"
              >
                <span
                  style={{ backgroundColor: hex }}
                  className="w-2.5 h-2.5 rounded-full shrink-0 shadow-sm"
                />
                <span className={`text-[10.5px] font-bold flex items-center gap-0.5 ${isLight ? "text-slate-900" : "text-white"}`}>
                  <span style={{ color: hex }}>#{idx + 1}</span>
                  <span className="truncate max-w-[90px]">{s.beanName}</span>
                  {s.grindSetting && (
                    <span className={`font-mono text-[9.5px] ${isLight ? "text-slate-600" : "text-slate-300"}`}>
                      @{s.grindSetting}
                    </span>
                  )}
                  <span className={`font-mono text-[9px] hidden xl:inline ${isLight ? "text-slate-500" : "text-slate-400"}`}>
                    {(Number.isFinite(s.durationSeconds) ? s.durationSeconds : 0).toFixed(0)}s
                  </span>
                  {nudge !== 0 && (
                    <span className="font-mono text-[9px] text-amber-500">
                      ({nudge > 0 ? "+" : ""}{nudge.toFixed(1)}s)
                    </span>
                  )}
                </span>
              </button>

              <div className={`flex items-center gap-0 shrink-0 pl-1 border-l ${isLight ? "border-slate-300" : "border-slate-700/60"}`}>
                <button
                  type="button"
                  onClick={() => onChangeBaseline(s.id)}
                  title={isBase ? "Active Baseline shot for Δ comparisons" : "Set as ★ Baseline"}
                  className={`p-0.5 rounded hover:bg-amber-500/15 cursor-pointer ${
                    isBase ? "text-amber-500" : "text-slate-400"
                  }`}
                >
                  <Star className={`w-2.5 h-2.5 ${isBase ? "fill-amber-400" : ""}`} />
                </button>
                <button
                  type="button"
                  onClick={() => toggleHidden(s.id)}
                  title={isHidden ? "Show shot curve" : "Hide shot curve"}
                  className={`p-0.5 rounded cursor-pointer ${isLight ? "text-slate-500 hover:text-slate-900 hover:bg-slate-200/70" : "text-slate-400 hover:text-white hover:bg-white/10"}`}
                >
                  {isHidden ? <EyeOff className="w-2.5 h-2.5" /> : <Eye className="w-2.5 h-2.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => adjustNudge(s.id, -0.5)}
                  title="Shift curve -0.5s"
                  className={`px-0.5 rounded font-mono text-[9.5px] cursor-pointer ${isLight ? "text-slate-500 hover:text-slate-900" : "text-slate-400 hover:text-white"}`}
                >
                  −
                </button>
                <button
                  type="button"
                  onClick={() => adjustNudge(s.id, 0.5)}
                  title="Shift curve +0.5s"
                  className={`px-0.5 rounded font-mono text-[9.5px] cursor-pointer ${isLight ? "text-slate-500 hover:text-slate-900" : "text-slate-400 hover:text-white"}`}
                >
                  +
                </button>
                <button
                  type="button"
                  onClick={() => onRemoveShot(s.id)}
                  title="Remove from comparison"
                  className="p-0.5 rounded text-slate-400 hover:text-rose-500 cursor-pointer"
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              </div>
            </div>
          );
        })}
        {shots.length > 0 && (
          <button
            type="button"
            onClick={onClearAll}
            className={`text-[9.5px] font-semibold px-1.5 py-0.5 rounded-lg border cursor-pointer ${
              isLight
                ? "border-slate-300 bg-white text-slate-600 hover:text-rose-600 hover:border-rose-400"
                : "border-slate-700 text-slate-400 hover:text-rose-300 hover:border-rose-500/50"
            }`}
          >
            Clear
          </button>
        )}
      </div>

      {/* 2. Cockpit-Style Graph Channel Toggles + Presets + Sensitivity */}
      <div
        className={`p-1.5 rounded-xl border space-y-1 ${
          isLight
            ? "bg-white border-slate-300"
            : "bg-decent-dark/80 border-decent-border/60"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-1">
          <div className="flex flex-wrap items-center gap-1">
            {channelPill("pressure", "Pressure (0-9b)", "bg-emerald-500/20 border-emerald-500/60 text-emerald-500", "#10b981")}
            {channelPill("waterFlow", "Flow (ml/s)", "bg-sky-500/20 border-sky-500/60 text-sky-500", "#38bdf8")}
            {channelPill("weightFlow", "Wt Flow (g/s)", isLight ? "bg-amber-100 border-amber-700/60 text-amber-900" : "bg-amber-950/50 border-amber-700/80 text-amber-400", "#d97706")}
            {channelPill("weight", "Weight (g)", "bg-purple-500/20 border-purple-500/60 text-purple-500", "#a855f7")}
            {channelPill("temperature", "Temp (°C)", "bg-orange-500/20 border-orange-500/60 text-orange-500", "#fb923c")}
            {channelPill("dRdt", "dR/dt", "bg-rose-500/20 border-rose-500/60 text-rose-500", "#f43f5e")}
            {channelPill(
              "channelFlags",
              `Flags${visibility.channelFlags ? ` (${channelSensitivity === "sensitive" ? "High" : channelSensitivity === "moderate" ? "Med" : "Low"})` : ""}`,
              "bg-red-500/25 border-red-500/70 text-red-500",
              "#ef4444"
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0 font-mono text-[9.5px]">
            <button
              type="button"
              onClick={() => setVisibility({ ...DEFAULT_MULTI_COMPARE_VISIBILITY })}
              className={`px-1.5 py-0.5 rounded border cursor-pointer ${
                isLight ? "border-slate-300 bg-slate-50 text-slate-700 hover:border-amber-500" : "border-slate-700 bg-slate-900/70 hover:border-amber-400 text-slate-200"
              }`}
            >
              P + Flow
            </button>
            <button
              type="button"
              onClick={() => setVisibility({ ...PRESSURE_ONLY_VISIBILITY })}
              className={`px-1.5 py-0.5 rounded border cursor-pointer ${
                isLight ? "border-slate-300 bg-slate-50 text-slate-700 hover:border-emerald-500" : "border-slate-700 bg-slate-900/70 hover:border-emerald-400 text-slate-200"
              }`}
            >
              P Only
            </button>
            <button
              type="button"
              onClick={() => setVisibility({ ...FLOW_ONLY_VISIBILITY })}
              className={`px-1.5 py-0.5 rounded border cursor-pointer ${
                isLight ? "border-slate-300 bg-slate-50 text-slate-700 hover:border-sky-500" : "border-slate-700 bg-slate-900/70 hover:border-sky-400 text-slate-200"
              }`}
            >
              Flow
            </button>
            <button
              type="button"
              onClick={() => setVisibility({ ...FULL_TECH_VISIBILITY })}
              className={`px-1.5 py-0.5 rounded border font-bold cursor-pointer ${
                isLight
                  ? "border-amber-500/70 bg-amber-100 hover:bg-amber-200 text-amber-900"
                  : "border-amber-500/50 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300"
              }`}
            >
              All Tech
            </button>
          </div>
        </div>

        {/* Alignment, Color Mode, Channel Sensitivity & PNG Export Row */}
        <div className={`flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t text-[10px] ${isLight ? "border-slate-200" : "border-decent-border/40"}`}>
          <div className="flex flex-wrap items-center gap-1">
            <span className={`font-semibold uppercase tracking-wider mr-0.5 ${isLight ? "text-slate-500" : "text-decent-muted"}`}>Align:</span>
            {(
              [
                { id: "start", label: "0.0s" },
                { id: "first_drop", label: "1st Drop" },
                { id: "peak_pressure", label: "Peak P" },
                { id: "profile_step", label: "Step" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setAlignmentMode(opt.id)}
                className={`px-1.5 py-0.5 rounded font-bold border cursor-pointer ${
                  alignmentMode === opt.id
                    ? isLight
                      ? "bg-amber-100 border-amber-500 text-amber-900"
                      : "bg-amber-500/25 border-amber-400 text-amber-200"
                    : isLight
                    ? "bg-slate-50 border-slate-300 text-slate-600 hover:text-slate-900"
                    : "bg-slate-900/70 border-slate-700 text-slate-400 hover:text-white"
                }`}
              >
                {opt.label}
              </button>
            ))}
            {alignmentMode === "profile_step" && sharedSteps.length > 0 && (
              <select
                value={activeStepName}
                onChange={(e) => setSelectedStepName(e.target.value)}
                className={`px-1.5 py-0.5 rounded border text-[10px] max-w-[140px] ${
                  isLight ? "bg-white border-slate-300 text-slate-900" : "bg-slate-900 border-slate-700 text-white"
                }`}
              >
                {sharedSteps.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            )}

            {visibility.channelFlags && (
              <div className={`flex items-center gap-0.5 ml-1.5 pl-1.5 border-l ${isLight ? "border-slate-300" : "border-slate-700"}`}>
                <span className="text-red-500 font-semibold mr-0.5">Sens:</span>
                {(
                  [
                    { id: "sensitive", label: "High" },
                    { id: "moderate", label: "Med" },
                    { id: "low", label: "Low" },
                  ] as const
                ).map((sv) => (
                  <button
                    key={sv.id}
                    type="button"
                    onClick={() => handleSensitivityChange(sv.id)}
                    className={`px-1.5 py-0.5 rounded font-bold cursor-pointer ${
                      channelSensitivity === sv.id
                        ? "bg-red-500/30 text-red-500 border border-red-400"
                        : isLight
                        ? "text-slate-500 hover:text-slate-900"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    {sv.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {shots.length === 2 && (
              <button
                type="button"
                onClick={() => setColorMode((m) => (m === "by_shot" ? "by_channel" : "by_shot"))}
                className={`px-2 py-0.5 rounded border font-semibold cursor-pointer ${
                  isLight
                    ? "border-slate-300 bg-slate-50 text-slate-700 hover:text-slate-900"
                    : "border-slate-700 bg-slate-900 text-slate-300 hover:text-white"
                }`}
                title="Switch between Shot Colors vs Channel Colors (solid/dashed)"
              >
                {effectiveColorMode === "by_shot" ? "Color: Shot" : "Color: Channel"}
              </button>
            )}
            <div
              className={`inline-flex rounded border overflow-hidden font-mono ${
                isLight ? "border-slate-300 bg-slate-50" : "border-slate-700 bg-slate-900"
              }`}
            >
              {(
                [
                  { id: "off", label: "Δ Off" },
                  { id: "pressure", label: "ΔP" },
                  { id: "flow", label: "ΔF" },
                ] as const
              ).map((dm) => (
                <button
                  key={dm.id}
                  type="button"
                  onClick={() => setDeltaMetric(dm.id)}
                  className={`px-1.5 py-0.5 font-bold cursor-pointer ${
                    deltaMetric === dm.id
                      ? "bg-sky-500 text-slate-950"
                      : isLight
                      ? "text-slate-600 hover:text-slate-900"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  {dm.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => void handleExportPng()}
              className={`px-2 py-0.5 rounded border font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                isLight
                  ? "bg-emerald-50 hover:bg-emerald-100 border-emerald-500/60 text-emerald-700"
                  : "bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-400/60 text-emerald-300"
              }`}
              title="Export comparison overlay PNG card"
            >
              <Download className="w-3 h-3" />
              <span>{isExporting ? "Exporting…" : "PNG"}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Stroke Style Key (so line types are always unmistakable when Color by Shot is active) */}
      <div className={`flex flex-wrap items-center justify-between gap-2 text-[9.5px] font-mono px-1 ${isLight ? "text-slate-500" : "text-decent-muted"}`}>
        <span>
          <strong className={isLight ? "text-slate-700" : "text-slate-300"}>Line Styles:</strong>{" "}
          ━━ Pressure &nbsp;·&nbsp; ╌╌ Flow &nbsp;·&nbsp; ··· Wt Flow / Weight &nbsp;·&nbsp; ⋯ Temp &nbsp;·&nbsp; ─·─ dR/dt &nbsp;·&nbsp; ● Flag
        </span>
        {soloId && (
          <button
            type="button"
            onClick={() => setSoloId(null)}
            className="text-amber-500 hover:underline font-bold cursor-pointer"
          >
            Solo Active · Show All
          </button>
        )}
      </div>

      {/* 3. Main Overlaid Telemetry Canvas */}
      <div
        className={`h-64 min-h-[230px] w-full rounded-xl border overflow-hidden relative shrink-0 ${
          isLight ? "bg-white border-slate-300" : "bg-decent-dark/90 border-decent-border/70"
        }`}
      >
        <canvas
          ref={mainCanvasRef}
          className="w-full h-full block touch-none cursor-crosshair"
          onPointerMove={handlePointerScrub}
          onPointerDown={handlePointerScrub}
          onPointerLeave={() => setScrubTime(null)}
        />
      </div>

      {/* 4. Optional Delta (Shot − Base) Deviation Sub-Chart */}
      {deltaMetric !== "off" && deltaSeriesList.length > 0 && (
        <div className="shrink-0 space-y-1">
          <div className={`flex items-center justify-between text-[9.5px] font-mono px-1 ${isLight ? "text-slate-500" : "text-decent-muted"}`}>
            <span>
              Δ {deltaMetric === "pressure" ? "Pressure (bar)" : "Flow (ml/s)"} vs ★ Base
            </span>
            <span>0 = exact match</span>
          </div>
          <div
            className={`h-20 w-full rounded-xl border overflow-hidden ${
              isLight ? "bg-white border-slate-300" : "bg-decent-dark/90 border-decent-border/60"
            }`}
          >
            <canvas
              ref={deltaCanvasRef}
              className="w-full h-full block touch-none cursor-crosshair"
              onPointerMove={handlePointerScrub}
              onPointerDown={handlePointerScrub}
              onPointerLeave={() => setScrubTime(null)}
            />
          </div>
        </div>
      )}

      {/* 5. Synchronized At-Cursor Readout Bar */}
      <div
        className={`p-2 rounded-xl border text-[10px] font-mono shrink-0 ${
          isLight ? "bg-white border-slate-300" : "bg-decent-dark/80 border-decent-border/60"
        }`}
      >
        <div className="flex items-center justify-between mb-1">
          <span className={`font-bold ${isLight ? "text-slate-700" : "text-slate-300"}`}>
            {scrubTime !== null ? `At Cursor t = ${scrubTime.toFixed(1)}s` : "Touch or hover graph to scrub live Δ values"}
          </span>
          {baseCursorPt && (
            <span className={isLight ? "text-amber-700 font-semibold" : "text-amber-300"}>
              ★ Base: {baseCursorPt.pressure.toFixed(1)}b · {baseCursorPt.flow.toFixed(1)}ml/s · {baseCursorPt.weight.toFixed(1)}g
            </span>
          )}
        </div>
        {scrubTime !== null && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
            {alignedShots.map((entry, idx) => {
              if (hiddenIds.has(entry.shot.id)) return null;
              const pt = sampleAlignedPointAt(entry.alignedTelemetry, scrubTime);
              const hex = getShotColorHex(idx, theme);
              const isBase = entry.shot.id === effectiveBaselineId;
              const dp = pt && baseCursorPt && !isBase ? pt.pressure - baseCursorPt.pressure : null;
              const df = pt && baseCursorPt && !isBase ? pt.flow - baseCursorPt.flow : null;
              return (
                <div
                  key={entry.shot.id}
                  style={{ borderLeftColor: hex }}
                  className={`px-2 py-1 rounded border border-l-[3px] flex items-center justify-between gap-2 ${
                    isLight ? "bg-slate-50 border-slate-200" : "bg-slate-900/80 border-slate-800"
                  }`}
                >
                  <span className={`font-bold truncate ${isLight ? "text-slate-900" : "text-white"}`}>
                    #{idx + 1} {entry.shot.beanName}
                  </span>
                  <span className={`shrink-0 ${isLight ? "text-slate-700" : "text-slate-300"}`}>
                    {pt
                      ? `${pt.pressure.toFixed(1)}b · ${pt.flow.toFixed(1)}ml/s${
                          dp !== null ? ` (Δ${dp >= 0 ? "+" : ""}${dp.toFixed(1)}b / ${df! >= 0 ? "+" : ""}${df!.toFixed(1)})` : ""
                        }`
                      : "—"}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 6. "What Changed?" Diff Matrix Table */}
      <div
        className={`rounded-xl border overflow-hidden shrink-0 ${
          isLight ? "bg-white border-slate-300" : "bg-decent-dark/80 border-decent-border/60"
        }`}
      >
        <div
          className={`px-2.5 py-1.5 border-b flex items-center justify-between text-[10px] ${
            isLight ? "border-slate-200 bg-slate-50" : "border-decent-border/50"
          }`}
        >
          <span className={`font-bold uppercase tracking-wider ${isLight ? "text-amber-700" : "text-amber-400"}`}>
            What Changed? · Recipe &amp; Outcome Diff Matrix
          </span>
          <span className={`text-[9.5px] font-mono ${isLight ? "text-slate-500" : "text-decent-muted"}`}>
            {diffRows.filter((r) => r.hasDiff).length} differing rows
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-[10px] font-mono border-collapse">
            <thead>
              <tr className={`border-b text-left ${isLight ? "border-slate-200" : "border-decent-border/50"}`}>
                <th className={`py-1 px-1.5 w-24 ${isLight ? "text-slate-500" : "text-decent-muted"}`}>Metric</th>
                {shots.map((s, idx) => (
                  <th key={s.id} className="py-1 px-1.5 whitespace-nowrap">
                    <span className="inline-flex items-center gap-1">
                      <span
                        style={{ backgroundColor: getShotColorHex(idx, theme) }}
                        className="w-2 h-2 rounded-full"
                      />
                      <span className={isLight ? "text-slate-900" : "text-white"}>
                        #{idx + 1} {s.id === effectiveBaselineId ? "★" : ""}
                      </span>
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {diffRows.map((row) => (
                <tr
                  key={row.key}
                  className={`border-b last:border-b-0 ${
                    isLight ? "border-slate-200/80" : "border-decent-border/30"
                  } ${row.hasDiff ? (isLight ? "bg-amber-50/90" : "bg-amber-500/10") : ""}`}
                >
                  <td
                    className={`py-1 px-1.5 font-semibold whitespace-nowrap ${
                      row.hasDiff
                        ? isLight
                          ? "border-l-2 border-l-amber-500 text-amber-700"
                          : "border-l-2 border-l-amber-400 text-amber-300"
                        : isLight
                        ? "text-slate-500"
                        : "text-decent-muted"
                    }`}
                  >
                    {row.label}
                  </td>
                  {row.cells.map((cell) => (
                    <td key={cell.shotId} className="py-1 px-1.5 whitespace-nowrap">
                      <span
                        className={`max-w-[108px] truncate inline-block align-bottom ${
                          isLight ? "text-slate-900" : "text-white"
                        }`}
                        title={cell.text}
                      >
                        {cell.text}
                      </span>
                      {cell.deltaText && (
                        <span className={`ml-0.5 text-[9px] ${isLight ? "text-amber-700 font-semibold" : "text-amber-300"}`}>
                          ({cell.deltaText})
                        </span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

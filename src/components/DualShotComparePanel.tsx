import React, { useEffect, useMemo, useRef, useState } from "react";
import { useCanvasRepaintSignal } from "../hooks/useCanvasRepaintSignal.ts";
import type { ShotRecord } from "../types/shot.ts";
import {
  alignTelemetrySeries,
  findFirstDropTime,
  inferStepExitReasons,
  sampleAlignedPointAt,
} from "../utils/shotComparison.ts";
import { getCanvasThemePalette, type AppTheme } from "../utils/themePalette.ts";
import { Star, X } from "lucide-react";

interface DualShotComparePanelProps {
  shotA: ShotRecord;
  shotB: ShotRecord;
  allShots: ShotRecord[];
  onChangeShotB: (shot: ShotRecord) => void;
  onClose: () => void;
  theme?: AppTheme;
}

export const DualShotComparePanel: React.FC<DualShotComparePanelProps> = ({
  shotA,
  shotB,
  allShots,
  onChangeShotB,
  onClose,
  theme = "dark",
}) => {
  const [alignFirstDrop, setAlignFirstDrop] = useState(true);
  const [scrubTime, setScrubTime] = useState<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasRepaintTick = useCanvasRepaintSignal(canvasRef);

  const alignedA = useMemo(
    () => alignTelemetrySeries(shotA.telemetry || [], alignFirstDrop),
    [shotA.telemetry, alignFirstDrop]
  );
  const alignedB = useMemo(
    () => alignTelemetrySeries(shotB.telemetry || [], alignFirstDrop),
    [shotB.telemetry, alignFirstDrop]
  );

  const fdA = useMemo(() => findFirstDropTime(shotA.telemetry || []), [shotA.telemetry]);
  const fdB = useMemo(() => findFirstDropTime(shotB.telemetry || []), [shotB.telemetry]);

  const timeDomain = useMemo(() => {
    const mins = [
      alignedA.length ? alignedA[0].alignedTime : 0,
      alignedB.length ? alignedB[0].alignedTime : 0,
    ];
    const maxs = [
      alignedA.length ? alignedA[alignedA.length - 1].alignedTime : 30,
      alignedB.length ? alignedB[alignedB.length - 1].alignedTime : 30,
    ];
    const minT = Math.min(0, ...mins);
    const maxT = Math.max(10, ...maxs);
    return { minT, maxT, span: Math.max(1, maxT - minT) };
  }, [alignedA, alignedB]);

  const sampledA = useMemo(
    () => (scrubTime !== null ? sampleAlignedPointAt(alignedA, scrubTime) : null),
    [alignedA, scrubTime]
  );
  const sampledB = useMemo(
    () => (scrubTime !== null ? sampleAlignedPointAt(alignedB, scrubTime) : null),
    [alignedB, scrubTime]
  );

  const exitsA = useMemo(() => inferStepExitReasons(shotA.telemetry || []), [shotA.telemetry]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth || 640;
    const height = canvas.clientHeight || 220;
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const pal = getCanvasThemePalette(theme);
    const padL = 36;
    const padR = 36;
    const padT = 14;
    const padB = 24;
    const plotW = Math.max(10, width - padL - padR);
    const plotH = Math.max(10, height - padT - padB);
    const maxP = 12;
    const maxF = 8;
    const maxW = Math.max(45, shotA.actualYield || 36, shotB.actualYield || 36) * 1.15;

    const xOf = (t: number) => padL + ((t - timeDomain.minT) / timeDomain.span) * plotW;
    const yP = (p: number) => padT + plotH - (Math.max(0, Math.min(maxP, p)) / maxP) * plotH;
    const yF = (f: number) => padT + plotH - (Math.max(0, Math.min(maxF, f)) / maxF) * plotH;
    const yW = (w: number) => padT + plotH - (Math.max(0, Math.min(maxW, w)) / maxW) * plotH;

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
      ctx.fillText(`${p}`, padL - 5, y + 3);
    }

    // First-drop reference line
    if (alignFirstDrop) {
      const x0 = xOf(0);
      ctx.save();
      ctx.strokeStyle = "#f59e0b";
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x0, padT);
      ctx.lineTo(x0, padT + plotH);
      ctx.stroke();
      ctx.fillStyle = "#f59e0b";
      ctx.textAlign = "left";
      ctx.fillText("1st drop (0s)", x0 + 4, padT + 10);
      ctx.restore();
    }

    const drawSeries = (
      pts: typeof alignedA,
      valFn: (pt: (typeof alignedA)[number]) => number,
      yFn: (v: number) => number,
      color: string,
      dash: number[] = [],
      lineW = 2.0
    ) => {
      if (pts.length < 2) return;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = lineW;
      ctx.setLineDash(dash);
      ctx.beginPath();
      pts.forEach((pt, idx) => {
        const x = xOf(pt.alignedTime);
        const y = yFn(valFn(pt));
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.restore();
    };

    // Shot B (Reference / Golden) — dashed, slightly muted
    drawSeries(alignedB, (p) => p.pressure, yP, pal.pressure, [5, 4], 1.5);
    drawSeries(alignedB, (p) => p.flow, yF, pal.waterFlow, [5, 4], 1.5);
    drawSeries(alignedB, (p) => p.weight, yW, pal.weight, [5, 4], 1.4);

    // Shot A (Active) — solid
    drawSeries(alignedA, (p) => p.pressure, yP, pal.pressure, [], 2.2);
    drawSeries(alignedA, (p) => p.flow, yF, pal.waterFlow, [], 2.0);
    drawSeries(alignedA, (p) => p.weight, yW, pal.weight, [], 1.8);

    // Scrub cursor
    if (scrubTime !== null) {
      const cx = xOf(scrubTime);
      ctx.save();
      ctx.strokeStyle = "#f8fafc";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(cx, padT);
      ctx.lineTo(cx, padT + plotH);
      ctx.stroke();
      ctx.restore();
    }

    // Time ticks
    ctx.fillStyle = pal.textMuted;
    ctx.font = "10px ui-monospace, monospace";
    ctx.textAlign = "center";
    const stepT = timeDomain.span > 45 ? 10 : 5;
    const startTick = Math.ceil(timeDomain.minT / stepT) * stepT;
    for (let t = startTick; t <= timeDomain.maxT; t += stepT) {
      ctx.fillText(`${t}s`, xOf(t), height - 6);
    }
  }, [alignedA, alignedB, alignFirstDrop, scrubTime, theme, timeDomain, shotA.actualYield, shotB.actualYield, canvasRepaintTick]);

  const handlePointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const padL = 36;
    const padR = 36;
    const plotW = Math.max(10, rect.width - padL - padR);
    const rel = Math.max(0, Math.min(1, (e.clientX - rect.left - padL) / plotW));
    setScrubTime(timeDomain.minT + rel * timeDomain.span);
  };

  const fmtDelta = (a: number, b: number, unit: string) => {
    const d = a - b;
    const sign = d >= 0 ? "+" : "";
    return `${sign}${d.toFixed(1)} ${unit}`;
  };

  return (
    <div className="p-3.5 rounded-2xl bg-decent-dark/95 border border-sky-500/40 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-bold text-white flex items-center gap-1.5">
            <span>Dual-Shot Overlay</span>
            <span className="text-[10px] font-mono text-sky-300">(Solid: A · Dashed: B)</span>
          </div>
          <div className="text-[10.5px] text-decent-muted truncate">
            A: {shotA.beanName} · {shotA.profileTitle} (1st drop {fdA.toFixed(1)}s) &nbsp;|&nbsp; B:{" "}
            {shotB.isGoldenShot ? "★ " : ""}
            {shotB.beanName} · {shotB.profileTitle} (1st drop {fdB.toFixed(1)}s)
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setAlignFirstDrop((v) => !v)}
            className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold border transition-colors cursor-pointer ${
              alignFirstDrop
                ? "bg-amber-500/25 border-amber-400 text-amber-200"
                : "bg-slate-900 border-slate-700 text-slate-300"
            }`}
          >
            {alignFirstDrop ? "Aligned @ 1st Drop ✓" : "Align @ 0.0s"}
          </button>
          <select
            value={shotB.id}
            onChange={(e) => {
              const found = allShots.find((s) => s.id === e.target.value);
              if (found) onChangeShotB(found);
            }}
            className="px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-[10.5px] text-white max-w-[160px]"
          >
            {allShots
              .filter((s) => s.id !== shotA.id && s.telemetry && s.telemetry.length >= 2)
              .slice(0, 40)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.isGoldenShot ? "★ " : ""}
                  {s.dateFormatted} · {s.beanName}
                </option>
              ))}
          </select>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close comparison"
            className="p-1 rounded-lg text-decent-muted hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="h-52 w-full rounded-xl bg-slate-950/90 border border-slate-800 overflow-hidden relative">
        <canvas
          ref={canvasRef}
          className="w-full h-full touch-none cursor-crosshair"
          onPointerMove={handlePointer}
          onPointerDown={handlePointer}
          onPointerLeave={() => setScrubTime(null)}
        />
      </div>

      {/* Synchronized Scrub Delta Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[10.5px] font-mono p-2 rounded-xl bg-slate-900/80 border border-slate-800">
        <div>
          <span className="text-slate-400">Cursor</span>
          <div className="font-bold text-white">
            {scrubTime !== null ? `${scrubTime.toFixed(1)}s` : "Touch / hover"}
          </div>
        </div>
        <div>
          <span className="text-emerald-400">ΔP</span>
          <div className="font-bold text-white">
            {sampledA && sampledB ? fmtDelta(sampledA.pressure, sampledB.pressure, "bar") : "—"}
          </div>
        </div>
        <div>
          <span className="text-cyan-400">ΔInlet Flow</span>
          <div className="font-bold text-white">
            {sampledA && sampledB ? fmtDelta(sampledA.flow, sampledB.flow, "ml/s") : "—"}
          </div>
        </div>
        <div>
          <span className="text-sky-300">ΔCup Flow</span>
          <div className="font-bold text-white">
            {sampledA && sampledB ? fmtDelta(sampledA.weightFlow, sampledB.weightFlow, "g/s") : "—"}
          </div>
        </div>
        <div>
          <span className="text-purple-400">ΔWeight</span>
          <div className="font-bold text-white">
            {sampledA && sampledB ? fmtDelta(sampledA.weight, sampledB.weight, "g") : "—"}
          </div>
        </div>
      </div>

      {/* Step Exit-Reason Badges for Shot A */}
      {exitsA.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {shotB.isGoldenShot && (
            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-200">
              <Star className="w-2.5 h-2.5 fill-amber-400" />
              Comparing vs Golden
            </span>
          )}
          {exitsA.slice(0, 6).map((s) => (
            <span
              key={`${s.frameIndex}-${s.startTime}`}
              className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-800/80 border border-slate-700 text-slate-300"
            >
              {s.name}: {s.exitReason}
            </span>
          ))}
        </div>
      )}
    </div>
  );
};

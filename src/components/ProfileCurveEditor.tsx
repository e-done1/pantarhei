import React, { useMemo, useRef, useState } from "react";
import type { ProfileStep } from "../types/profile.ts";
import { computeProfileStepDiffs } from "../utils/visualizerImport.ts";
import { Check, RotateCcw } from "lucide-react";

interface ProfileCurveEditorProps {
  originalSteps: ProfileStep[];
  onApplyDraft: (nextSteps: ProfileStep[]) => void;
  onCancel?: () => void;
}

const SVG_W = 640;
const SVG_H = 220;
const PAD_L = 40;
const PAD_R = 16;
const PAD_T = 18;
const PAD_B = 30;
const PLOT_W = SVG_W - PAD_L - PAD_R;
const PLOT_H = SVG_H - PAD_T - PAD_B;
const MAX_PRESSURE = 12;
const MAX_FLOW = 8;

type DragState =
  | { kind: "level"; stepIndex: number; startY: number; initialValue: number }
  | { kind: "duration"; stepIndex: number; startX: number; initialSeconds: number }
  | null;

export const ProfileCurveEditor: React.FC<ProfileCurveEditorProps> = ({
  originalSteps,
  onApplyDraft,
  onCancel,
}) => {
  const [draft, setDraft] = useState<ProfileStep[]>(() =>
    originalSteps.map((s) => ({ ...s }))
  );
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<DragState>(null);

  const stepMeta = useMemo(() => {
    let cursor = 0;
    const list = draft.map((s, idx) => {
      const sec = Math.max(1, Math.min(90, Number(s.seconds) || 1));
      const start = cursor;
      cursor += sec;
      return { idx, step: s, start, end: cursor, sec };
    });
    return { list, totalSeconds: Math.max(10, cursor) };
  }, [draft]);

  const diffs = useMemo(
    () => computeProfileStepDiffs(originalSteps, draft),
    [originalSteps, draft]
  );

  const xOf = (t: number) => PAD_L + (t / stepMeta.totalSeconds) * PLOT_W;
  const yOf = (step: ProfileStep) => {
    if (step.pump === "flow") {
      const v = Math.max(0, Math.min(MAX_FLOW, Number(step.flow) || 0));
      return PAD_T + PLOT_H - (v / MAX_FLOW) * PLOT_H;
    }
    const v = Math.max(0, Math.min(MAX_PRESSURE, Number(step.pressure) || 0));
    return PAD_T + PLOT_H - (v / MAX_PRESSURE) * PLOT_H;
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    const svg = svgRef.current;
    if (!drag || !svg) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const scaleX = SVG_W / rect.width;
    const scaleY = SVG_H / rect.height;

    if (drag.kind === "level") {
      const dy = (e.clientY - drag.startY) * scaleY;
      setDraft((prev) =>
        prev.map((step, i) => {
          if (i !== drag.stepIndex) return step;
          if (step.pump === "flow") {
            const deltaVal = (-dy / PLOT_H) * MAX_FLOW;
            const nextVal = Math.max(0, Math.min(MAX_FLOW, Math.round((drag.initialValue + deltaVal) * 10) / 10));
            return { ...step, flow: nextVal.toFixed(1) };
          }
          const deltaVal = (-dy / PLOT_H) * MAX_PRESSURE;
          const nextVal = Math.max(0, Math.min(MAX_PRESSURE, Math.round((drag.initialValue + deltaVal) * 10) / 10));
          return { ...step, pressure: nextVal.toFixed(1) };
        })
      );
    } else if (drag.kind === "duration") {
      const dx = (e.clientX - drag.startX) * scaleX;
      const deltaSec = (dx / PLOT_W) * stepMeta.totalSeconds;
      const nextSec = Math.max(1, Math.min(90, Math.round((drag.initialSeconds + deltaSec) * 2) / 2));
      setDraft((prev) =>
        prev.map((step, i) => (i === drag.stepIndex ? { ...step, seconds: nextSec.toFixed(1) } : step))
      );
    }
  };

  const endDrag = () => {
    dragRef.current = null;
  };

  return (
    <div className="p-3 rounded-xl bg-slate-950/90 border border-amber-500/40 space-y-2.5 select-none">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-bold text-amber-300">
            Visual Curve Editor — Drag handles to adjust Pressure/Flow &amp; Duration
          </div>
          <div className="text-[10px] text-slate-400">
            Amber = Pressure (0–12 bar) · Blue = Flow (0–8 ml/s) · Drag vertical dashed borders to resize step time
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setDraft(originalSteps.map((s) => ({ ...s })))}
            disabled={diffs.length === 0}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 text-[11px] font-semibold border border-slate-600 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            Discard
          </button>
          <button
            type="button"
            onClick={() => onApplyDraft(draft)}
            disabled={diffs.length === 0}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-[11px] font-bold cursor-pointer"
          >
            <Check className="w-3 h-3" />
            Apply Draft ({diffs.length})
          </button>
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white text-[11px] border border-slate-700 cursor-pointer"
            >
              Close
            </button>
          )}
        </div>
      </div>

      <svg
        ref={svgRef}
        viewBox={`0 0 ${SVG_W} ${SVG_H}`}
        className="w-full h-auto rounded-lg bg-slate-900/90 border border-slate-800 touch-none"
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onPointerLeave={endDrag}
      >
        {/* Horizontal grid */}
        {[0, 3, 6, 9, 12].map((val) => {
          const y = PAD_T + PLOT_H - (val / MAX_PRESSURE) * PLOT_H;
          return (
            <g key={val}>
              <line x1={PAD_L} y1={y} x2={SVG_W - PAD_R} y2={y} stroke="#1e293b" strokeWidth="1" />
              <text x={PAD_L - 6} y={y + 3.5} textAnchor="end" fontSize="9" fill="#64748b">
                {val}
              </text>
            </g>
          );
        })}

        {/* Steps */}
        {stepMeta.list.map(({ idx, step, start, end, sec }) => {
          const x1 = xOf(start);
          const x2 = xOf(end);
          const y = yOf(step);
          const isFlow = step.pump === "flow";
          const color = isFlow ? "#38bdf8" : "#f59e0b";
          const fill = isFlow ? "rgba(56,189,248,0.16)" : "rgba(245,158,11,0.16)";
          const val = isFlow ? Number(step.flow) || 0 : Number(step.pressure) || 0;
          const unit = isFlow ? "ml/s" : "bar";
          const midX = (x1 + x2) / 2;

          return (
            <g key={idx}>
              <rect x={x1} y={y} width={Math.max(2, x2 - x1)} height={PAD_T + PLOT_H - y} fill={fill} />
              <line x1={x1} y1={y} x2={x2} y2={y} stroke={color} strokeWidth="3" strokeLinecap="round" />

              {/* Step label at bottom */}
              <text x={midX} y={SVG_H - 12} textAnchor="middle" fontSize="9" fill="#94a3b8">
                {sec.toFixed(0)}s
              </text>
              <text x={midX} y={Math.max(PAD_T + 10, y - 8)} textAnchor="middle" fontSize="9.5" fontWeight="700" fill={color}>
                {val.toFixed(1)} {unit}
              </text>

              {/* Draggable level handle */}
              <circle
                cx={midX}
                cy={y}
                r={7}
                fill={color}
                stroke="#0f172a"
                strokeWidth="2"
                className="cursor-ns-resize"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture?.(e.pointerId);
                  dragRef.current = {
                    kind: "level",
                    stepIndex: idx,
                    startY: e.clientY,
                    initialValue: val,
                  };
                }}
              />

              {/* Draggable duration border handle */}
              <line
                x1={x2}
                y1={PAD_T}
                x2={x2}
                y2={PAD_T + PLOT_H}
                stroke="#475569"
                strokeWidth="2"
                strokeDasharray="3 3"
                className="cursor-ew-resize"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture?.(e.pointerId);
                  dragRef.current = {
                    kind: "duration",
                    stepIndex: idx,
                    startX: e.clientX,
                    initialSeconds: sec,
                  };
                }}
              />
            </g>
          );
        })}
      </svg>

      {diffs.length > 0 && (
        <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200 space-y-0.5">
          <div className="font-bold text-[10px] uppercase tracking-wider text-amber-300">
            Draft Changes Preview
          </div>
          {diffs.map((line, i) => (
            <div key={i} className="font-mono text-[10.5px]">
              {line}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

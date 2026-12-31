import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Keyboard, Maximize2, Minimize2, X } from "lucide-react";
import {
  computePixelsPerUnit,
  computeRulerTicks,
  snapRulerValue,
  type RulerSpeedMultiplier,
} from "../utils/rulerMath.ts";
import { playSoundEvent } from "../services/soundEngine.ts";
import { useCanvasRepaintSignal } from "../hooks/useCanvasRepaintSignal.ts";
import type { AppTheme } from "../utils/themePalette.ts";

export interface TactileRulerPreset {
  label: string;
  wideLabel?: string;
  value: number;
  highlight?: boolean;
}

export interface TactileRulerSliderProps {
  value: number;
  min: number;
  max: number;
  step: number;
  majorStep?: number;
  decimals?: number;
  unit?: string;
  label: string;
  accentColor?: "amber" | "sky" | "emerald" | "cyan";
  theme?: AppTheme;
  presets?: TactileRulerPreset[];
  badgeText?: string;
  anchorRef?: React.RefObject<HTMLElement | null>;
  onChange: (next: number) => void;
  onClose: () => void;
  autoCloseMs?: number;
  defaultWide?: boolean;
  allowWide?: boolean;
}

const ACCENT_STYLES = {
  amber: {
    hex: "#fbbf24",
    border: "border-amber-400/65",
    pillActive: "bg-amber-400 text-slate-950 border-amber-300",
    presetActive: "bg-amber-500/20 border-amber-400 text-amber-200",
    labelText: "text-amber-400",
    wideBtn: "bg-emerald-500/20 border-emerald-400 text-emerald-200",
  },
  sky: {
    hex: "#38bdf8",
    border: "border-sky-400/70",
    pillActive: "bg-sky-400 text-slate-950 border-sky-300",
    presetActive: "bg-sky-500/20 border-sky-400 text-sky-200",
    labelText: "text-sky-400",
    wideBtn: "bg-sky-500/20 border-sky-400 text-sky-200",
  },
  emerald: {
    hex: "#34d399",
    border: "border-emerald-400/70",
    pillActive: "bg-emerald-400 text-slate-950 border-emerald-300",
    presetActive: "bg-emerald-500/20 border-emerald-400 text-emerald-200",
    labelText: "text-emerald-400",
    wideBtn: "bg-emerald-500/20 border-emerald-400 text-emerald-200",
  },
  cyan: {
    hex: "#22d3ee",
    border: "border-cyan-400/70",
    pillActive: "bg-cyan-400 text-slate-950 border-cyan-300",
    presetActive: "bg-cyan-500/20 border-cyan-400 text-cyan-200",
    labelText: "text-cyan-400",
    wideBtn: "bg-cyan-500/20 border-cyan-400 text-cyan-200",
  },
} as const;

export const TactileRulerSlider: React.FC<TactileRulerSliderProps> = ({
  value,
  min,
  max,
  step,
  majorStep,
  decimals: propDecimals,
  unit = "",
  label,
  accentColor = "amber",
  theme = "dark",
  presets = [],
  badgeText,
  anchorRef,
  onChange,
  onClose,
  autoCloseMs = 8000,
  defaultWide = false,
  allowWide = true,
}) => {
  const isLight = theme === "light";
  const accent = ACCENT_STYLES[accentColor] || ACCENT_STYLES.amber;
  const decimals = propDecimals ?? (step < 1 ? 1 : 0);
  const resolvedMajorStep = majorStep ?? (step < 1 ? 0.5 : step === 1 ? 5 : step * 5);

  const [isWide, setIsWide] = useState(defaultWide);
  const [showKeypad, setShowKeypad] = useState(false);
  const [speed, setSpeed] = useState<RulerSpeedMultiplier>(1);
  const [visualValue, setVisualValue] = useState<number>(value);
  const [keypadDraft, setKeypadDraft] = useState<string>(() => value.toFixed(decimals));
  const [trackWidth, setTrackWidth] = useState<number>(defaultWide ? 430 : 296);
  const [idlePct, setIdlePct] = useState<number>(100);
  const [flyoutPos, setFlyoutPos] = useState<{ left: number; top: number; arrowTop: number }>({
    left: 368,
    top: 240,
    arrowTop: 60,
  });

  const panelRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const repaintTick = useCanvasRepaintSignal(canvasRef);
  const visualValRef = useRef<number>(value);
  const lastTickRef = useRef<number>(value);
  const animRef = useRef<number | null>(null);
  const inertiaRef = useRef<number | null>(null);
  const idleDeadlineRef = useRef<number>(Date.now() + autoCloseMs);
  const isDraggingRef = useRef<boolean>(false);
  const isInertialRef = useRef<boolean>(false);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startVal: number;
    lastX: number;
    lastTime: number;
    velocityPxPerMs: number;
  } | null>(null);

  const stopAnimations = useCallback(() => {
    if (animRef.current !== null) {
      cancelAnimationFrame(animRef.current);
      animRef.current = null;
    }
    if (inertiaRef.current !== null) {
      cancelAnimationFrame(inertiaRef.current);
      inertiaRef.current = null;
    }
    isInertialRef.current = false;
  }, []);

  const resetIdle = useCallback(() => {
    idleDeadlineRef.current = Date.now() + autoCloseMs;
    setIdlePct(100);
  }, [autoCloseMs]);

  // Sync external stepper changes cleanly while not dragging or coasting on inertia
  useEffect(() => {
    if (!isDraggingRef.current && !isInertialRef.current && Math.abs(value - visualValRef.current) > step * 0.25) {
      visualValRef.current = value;
      setVisualValue(value);
      lastTickRef.current = value;
      if (!showKeypad) setKeypadDraft(value.toFixed(decimals));
    }
  }, [value, step, decimals, showKeypad]);

  // Measure track width dynamically (inline vs. wide flyout)
  useEffect(() => {
    const updateWidth = () => {
      if (trackRef.current) {
        const w = trackRef.current.clientWidth;
        if (w > 40) setTrackWidth(w);
      }
    };
    updateWidth();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(updateWidth) : null;
    if (ro && trackRef.current) ro.observe(trackRef.current);
    return () => ro?.disconnect();
  }, [isWide]);

  // Auto-scroll inline ruler into view smoothly inside scrollable LeftMenuPane so it's never cut off at the bottom
  useEffect(() => {
    if (isWide) return;
    const raf = requestAnimationFrame(() => {
      try {
        panelRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      } catch {}
    });
    return () => cancelAnimationFrame(raf);
  }, [isWide]);

  // Position anchored wide flyout right next to its parent card, clamped cleanly to viewport using actual measured height
  useEffect(() => {
    if (!isWide) return;
    const computePos = () => {
      const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
      const vh = typeof window !== "undefined" ? window.innerHeight : 800;
      const popW = Math.min(468, vw - 24);
      const measuredH = panelRef.current?.getBoundingClientRect().height || 0;
      const popH = measuredH > 60 ? measuredH : showKeypad ? 430 : 210;
      const anchorRect = anchorRef?.current?.getBoundingClientRect();
      if (!anchorRect) {
        setFlyoutPos({
          left: Math.max(12, Math.round((vw - popW) / 2)),
          top: Math.max(12, Math.round((vh - popH) / 2)),
          arrowTop: 60,
        });
        return;
      }
      const fitsRight = anchorRect.right + 16 + popW <= vw - 12;
      const left = fitsRight
        ? Math.round(anchorRect.right + 16)
        : Math.max(12, Math.round(vw - popW - 12));
      const desiredTop = anchorRect.top - (showKeypad ? 130 : 44);
      const top = Math.max(16, Math.min(Math.round(desiredTop), vh - popH - 16));
      const arrowTop = Math.max(20, Math.min(popH - 28, Math.round(anchorRect.top + anchorRect.height / 2 - top - 8)));
      setFlyoutPos({ left, top, arrowTop });
    };
    computePos();
    const raf = requestAnimationFrame(computePos);
    window.addEventListener("resize", computePos);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", computePos);
    };
  }, [isWide, showKeypad, anchorRef]);

  // Auto-close countdown bar
  useEffect(() => {
    if (autoCloseMs <= 0) return;
    const timer = window.setInterval(() => {
      if (isDraggingRef.current) {
        idleDeadlineRef.current = Date.now() + autoCloseMs;
        return;
      }
      const rem = Math.max(0, idleDeadlineRef.current - Date.now());
      setIdlePct((rem / autoCloseMs) * 100);
      if (rem <= 0) {
        stopAnimations();
        onClose();
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [autoCloseMs, onClose, stopAnimations]);

  // Outside tap & Escape dismissal
  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (panelRef.current?.contains(target)) return;
      if (anchorRef?.current?.contains(target)) return;
      onClose();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown, true);
      stopAnimations();
    };
  }, [anchorRef, onClose, stopAnimations]);

  const emitTickIfChanged = useCallback(
    (nextSnapped: number) => {
      if (Math.abs(nextSnapped - lastTickRef.current) < step * 0.5) return;
      lastTickRef.current = nextSnapped;
      const isMajor = Math.abs(nextSnapped / resolvedMajorStep - Math.round(nextSnapped / resolvedMajorStep)) < 0.01;
      playSoundEvent("ruler_tick", { isMajor });
    },
    [step, resolvedMajorStep]
  );

  const commitSnapped = useCallback(
    (raw: number, silent = false) => {
      const snapped = snapRulerValue(raw, min, max, step, decimals);
      visualValRef.current = snapped;
      setVisualValue(snapped);
      if (!silent) emitTickIfChanged(snapped);
      onChange(snapped);
    },
    [min, max, step, decimals, emitTickIfChanged, onChange]
  );

  const glideTo = useCallback(
    (targetRaw: number) => {
      stopAnimations();
      resetIdle();
      const target = snapRulerValue(targetRaw, min, max, step, decimals);
      const start = visualValRef.current;
      if (Math.abs(target - start) < step * 0.25) {
        onChange(target);
        return;
      }
      const distSteps = Math.abs(target - start) / step;
      const duration = Math.min(440, Math.max(200, 140 + distSteps * 8));
      const t0 = performance.now();
      const frame = (now: number) => {
        const p = Math.min(1, (now - t0) / duration);
        const eased = 1 - Math.pow(1 - p, 3);
        const cur = start + (target - start) * eased;
        const snapped = snapRulerValue(cur, min, max, step, decimals);
        visualValRef.current = cur;
        setVisualValue(cur);
        emitTickIfChanged(snapped);
        if (p < 1) {
          animRef.current = requestAnimationFrame(frame);
        } else {
          animRef.current = null;
          visualValRef.current = target;
          setVisualValue(target);
          onChange(target);
          setKeypadDraft(target.toFixed(decimals));
        }
      };
      animRef.current = requestAnimationFrame(frame);
    },
    [min, max, step, decimals, emitTickIfChanged, onChange, resetIdle, stopAnimations]
  );

  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    stopAnimations();
    resetIdle();
    isDraggingRef.current = true;
    const now = performance.now();
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startVal: visualValRef.current,
      lastX: e.clientX,
      lastTime: now,
      velocityPxPerMs: 0,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
  };

  const handleTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    resetIdle();
    const now = performance.now();
    const dt = Math.max(4, now - d.lastTime);
    const instVel = (e.clientX - d.lastX) / dt;
    d.velocityPxPerMs = d.velocityPxPerMs * 0.55 + instVel * 0.45;
    d.lastX = e.clientX;
    d.lastTime = now;

    const pxPerUnit = computePixelsPerUnit({ step, widthPx: trackWidth, speed, isWide });
    const rawNext = d.startVal + (d.startX - e.clientX) / pxPerUnit;
    const clamped = Math.min(max, Math.max(min, rawNext));
    visualValRef.current = clamped;
    setVisualValue(clamped);
    const snapped = snapRulerValue(clamped, min, max, step, decimals);
    emitTickIfChanged(snapped);
    onChange(snapped);
  };

  const handleTrackPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    isDraggingRef.current = false;
    isInertialRef.current = true;
    const velPx = d.velocityPxPerMs;
    dragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}

    const pxPerUnit = computePixelsPerUnit({ step, widthPx: trackWidth, speed, isWide });
    // Gentle flick inertia with magnetic snap
    if (Math.abs(velPx) > 0.25) {
      let velocityUnitsPerFrame = (-velPx * 16) / pxPerUnit;
      const stepInertia = () => {
        velocityUnitsPerFrame *= 0.9;
        const nextRaw = Math.min(max, Math.max(min, visualValRef.current + velocityUnitsPerFrame));
        visualValRef.current = nextRaw;
        setVisualValue(nextRaw);
        const snapped = snapRulerValue(nextRaw, min, max, step, decimals);
        emitTickIfChanged(snapped);
        onChange(snapped);
        if (Math.abs(velocityUnitsPerFrame) > step * 0.08 && nextRaw > min && nextRaw < max) {
          inertiaRef.current = requestAnimationFrame(stepInertia);
        } else {
          inertiaRef.current = null;
          isInertialRef.current = false;
          commitSnapped(nextRaw, true);
          setKeypadDraft(snapRulerValue(nextRaw, min, max, step, decimals).toFixed(decimals));
        }
      };
      inertiaRef.current = requestAnimationFrame(stepInertia);
    } else {
      isInertialRef.current = false;
      commitSnapped(visualValRef.current, true);
      setKeypadDraft(snapRulerValue(visualValRef.current, min, max, step, decimals).toFixed(decimals));
    }
    resetIdle();
  };

  const handleKeypadPress = (k: string) => {
    resetIdle();
    if (k === "⌫") {
      setKeypadDraft((prev) => prev.slice(0, -1));
      return;
    }
    if (k === "✓") {
      const parsed = parseFloat(keypadDraft);
      if (Number.isFinite(parsed)) {
        glideTo(parsed);
      }
      setShowKeypad(false);
      return;
    }
    if (k === ".") {
      if (decimals <= 0) return;
      setKeypadDraft((prev) => (prev.includes(".") ? prev : `${prev || "0"}.`));
      return;
    }
    setKeypadDraft((prev) => (prev === "0" ? k : `${prev}${k}`));
  };

  const ticks = useMemo(
    () =>
      computeRulerTicks({
        value: visualValue,
        min,
        max,
        step,
        majorStep: resolvedMajorStep,
        decimals,
        widthPx: trackWidth,
        speed,
        isWide,
      }),
    [visualValue, min, max, step, resolvedMajorStep, decimals, trackWidth, speed, isWide]
  );

  const surfaceBg = isLight
    ? "bg-white/95 text-slate-900"
    : isWide
    ? "bg-[#0a0f1a]/96 text-slate-100"
    : "bg-slate-950/98 text-slate-100";
  const trackBg = isLight ? "bg-slate-100 border-slate-300" : "bg-[#060a12] border-slate-700";

  // Draw the entire moving tape ruler on a single HiDPI 2D canvas with full clearRect()
  // so Android WebView never leaves ghost horizontal streaks near tick tips while sliding.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const h = isWide ? 56 : 48;
    const w = Math.max(40, Math.round(trackWidth));
    const dpr = Math.min(2, (typeof window !== "undefined" ? window.devicePixelRatio : 1) || 1);
    const targetW = Math.round(w * dpr);
    const targetH = Math.round(h * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Solid track backdrop
    const bgHex = isLight ? "#f1f5f9" : "#060a12";
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, w, h);

    // Pixel-snapped ticks + labels
    const labelBottomY = h - (isWide ? 26 : 23);
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";

    for (let i = 0; i < ticks.length; i++) {
      const t = ticks[i];
      const rawX = w / 2 + t.offsetPx;
      if (rawX < -24 || rawX > w + 24) continue;
      const isCenter = Math.abs(t.offsetPx) < 4;
      const x = Math.round(rawX * dpr) / dpr;
      const hPx = t.kind === "whole" ? (isWide ? 22 : 19) : t.kind === "half" ? 13 : 7;
      const wPx = t.kind === "whole" ? 2 : 1;
      const tickColor =
        t.kind === "whole"
          ? isLight
            ? "rgba(15,23,42,0.85)"
            : "rgba(248,250,252,0.88)"
          : t.kind === "half"
          ? accent.hex
          : isLight
          ? "rgba(100,116,139,0.45)"
          : "rgba(148,163,184,0.38)";

      ctx.fillStyle = tickColor;
      ctx.fillRect(Math.round((x - wPx / 2) * dpr) / dpr, h - hPx, wPx, hPx);

      if (t.label) {
        ctx.font = `${isCenter ? "800 11px" : "600 10px"} "JetBrains Mono", ui-monospace, monospace`;
        ctx.fillStyle = isCenter
          ? accent.hex
          : t.kind === "whole"
          ? isLight
            ? "#0f172a"
            : "#e2e8f0"
          : isLight
          ? "#475569"
          : "#94a3b8";
        ctx.fillText(t.label, x, labelBottomY);
      }
    }

    // Soft left/right edge fades using exact track bg hex
    const fadeGrad = ctx.createLinearGradient(0, 0, w, 0);
    const transparentBg = isLight ? "rgba(241,245,249,0)" : "rgba(6,10,18,0)";
    fadeGrad.addColorStop(0, bgHex);
    fadeGrad.addColorStop(0.16, transparentBg);
    fadeGrad.addColorStop(0.84, transparentBg);
    fadeGrad.addColorStop(1, bgHex);
    ctx.fillStyle = fadeGrad;
    ctx.fillRect(0, 0, w, h);

    // Fixed center pointer needle + bottom caret
    const centerX = Math.round((w / 2) * dpr) / dpr;
    ctx.fillStyle = accent.hex;
    ctx.fillRect(Math.round((centerX - 1) * dpr) / dpr, 0, 2, h);

    ctx.beginPath();
    ctx.moveTo(centerX, h - 8);
    ctx.lineTo(centerX - 6, h);
    ctx.lineTo(centerX + 6, h);
    ctx.closePath();
    ctx.fill();
  }, [ticks, trackWidth, isWide, isLight, accent.hex, repaintTick]);

  const content = (
    <div
      ref={panelRef}
      role="dialog"
      aria-label={`${label} precision ruler`}
      onPointerDown={() => resetIdle()}
      style={
        isWide
          ? {
              position: "fixed",
              left: `${flyoutPos.left}px`,
              top: `${flyoutPos.top}px`,
              width: `min(468px, calc(100vw - 24px))`,
              zIndex: 9990,
            }
          : undefined
      }
      className={`${surfaceBg} ${accent.border} ${
        isWide
          ? "rounded-2xl border-2 p-3.5 shadow-[0_22px_54px_rgba(0,0,0,0.62)] backdrop-blur-md"
          : "mt-1.5 rounded-xl border p-2.5 shadow-lg"
      } space-y-2 select-none`}
    >
      {/* Left Anchor Caret in Wide Flyout mode */}
      {isWide && (
        <div
          aria-hidden="true"
          style={{ top: `${flyoutPos.arrowTop}px` }}
          className={`absolute -left-[9px] w-4 h-4 rotate-45 border-l-2 border-b-2 ${accent.border} ${
            isLight ? "bg-white" : "bg-[#0a0f1a]"
          } pointer-events-none`}
        />
      )}

      {/* Header row: Label/Value (Wide) + 1×/5×/10× speed + ⤢ Wide + ⌨ Keypad + × Close */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {isWide && (
            <div className="flex items-baseline gap-1.5 shrink-0">
              <span className={`text-[10.5px] font-bold uppercase tracking-wider ${accent.labelText}`}>
                {label}
              </span>
              <span className="font-mono text-2xl font-extrabold tabular-nums">
                {snapRulerValue(visualValue, min, max, step, decimals).toFixed(decimals)}
                {unit && (
                  <span className="text-xs font-normal text-slate-400 ml-0.5">{unit}</span>
                )}
              </span>
            </div>
          )}

          <div
            className={`inline-flex p-0.5 rounded-lg border font-mono ${
              isLight ? "bg-slate-100 border-slate-300" : "bg-slate-900 border-slate-700"
            }`}
          >
            {([1, 5, 10] as const).map((s) => (
              <button
                key={s}
                type="button"
                data-silent-click="true"
                onClick={() => {
                  playSoundEvent("button_click");
                  setSpeed(s);
                  resetIdle();
                }}
                className={`px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer transition-colors ${
                  speed === s
                    ? accent.pillActive
                    : isLight
                    ? "text-slate-600 hover:text-slate-900"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {s}×
              </button>
            ))}
          </div>

          {!isWide && badgeText && (
            <span className="text-[9.5px] font-mono text-slate-400 truncate hidden sm:inline">
              {badgeText}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {allowWide && (
            <button
              type="button"
              data-silent-click="true"
              onClick={() => {
                playSoundEvent("button_click");
                setIsWide((w) => !w);
                resetIdle();
              }}
              title={isWide ? "Dock back inline" : "Expand to wide ruler"}
              className={`px-2 py-0.5 rounded-md border text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                isWide
                  ? accent.wideBtn
                  : isLight
                  ? "bg-slate-100 border-slate-300 text-slate-700 hover:bg-slate-200"
                  : "bg-slate-800/90 border-slate-600 text-slate-200 hover:bg-slate-700"
              }`}
            >
              {isWide ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
              <span>{isWide ? "Inline" : "Wide"}</span>
            </button>
          )}
          <button
            type="button"
            data-silent-click="true"
            onClick={() => {
              playSoundEvent("button_click");
              setShowKeypad((k) => {
                if (!k) setKeypadDraft(snapRulerValue(visualValRef.current, min, max, step, decimals).toFixed(decimals));
                return !k;
              });
              resetIdle();
            }}
            title="Toggle built-in numeric keypad"
            className={`px-2 py-0.5 rounded-md border text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
              showKeypad
                ? accent.pillActive
                : isLight
                ? "bg-slate-100 border-slate-300 text-slate-700 hover:bg-slate-200"
                : "bg-slate-800 border-slate-600 text-slate-200 hover:bg-slate-700"
            }`}
          >
            <Keyboard className="w-3 h-3" />
          </button>
          <button
            type="button"
            data-silent-click="true"
            onClick={() => {
              playSoundEvent("button_click");
              onClose();
            }}
            aria-label="Close ruler"
            className={`w-6 h-6 rounded-md flex items-center justify-center cursor-pointer ${
              isLight
                ? "bg-slate-100 text-slate-600 hover:bg-slate-200"
                : "bg-slate-800 text-slate-300 hover:bg-slate-700"
            }`}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {isWide && badgeText && (
        <div className="text-[10.5px] font-mono text-slate-400">{badgeText}</div>
      )}

      {/* Constant-Gap Moving Tape Ruler */}
      <div
        ref={trackRef}
        role="slider"
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={snapRulerValue(visualValue, min, max, step, decimals)}
        onPointerDown={handleTrackPointerDown}
        onPointerMove={handleTrackPointerMove}
        onPointerUp={handleTrackPointerUp}
        onPointerCancel={handleTrackPointerUp}
        className={`relative ${isWide ? "h-14" : "h-12"} rounded-lg border overflow-hidden touch-none cursor-ew-resize active:cursor-grabbing ${trackBg}`}
      >
        <canvas ref={canvasRef} className="block w-full h-full pointer-events-none" />
      </div>

      {/* Quick-Jump Presets / Ratio Pills */}
      {presets.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {presets.map((p) => {
            const isActive = Math.abs(p.value - visualValue) < step * 0.55;
            return (
              <button
                key={`${p.label}-${p.value}`}
                type="button"
                data-silent-click="true"
                onClick={() => {
                  playSoundEvent("button_click");
                  glideTo(p.value);
                }}
                className={`flex-1 min-w-[44px] py-1 px-1.5 rounded-md border font-mono text-[10px] font-bold cursor-pointer transition-colors ${
                  isActive || p.highlight
                    ? accent.presetActive
                    : isLight
                    ? "bg-slate-100 border-slate-300 text-slate-700 hover:border-slate-500"
                    : "bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500"
                }`}
              >
                {isWide && p.wideLabel ? p.wideLabel : p.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Optional In-App Mini Numeric Keypad (no Android system keyboard!) */}
      {showKeypad && (
        <div className={`pt-2 border-t space-y-1.5 ${isLight ? "border-slate-200" : "border-slate-800"}`}>
          <div
            className={`px-2.5 py-1.5 rounded-lg border font-mono text-base font-bold text-right tabular-nums ${
              isLight
                ? "bg-slate-50 border-slate-300 text-slate-900"
                : "bg-slate-950 border-slate-700 text-white"
            }`}
          >
            {keypadDraft || "—"}{" "}
            {unit && <span className="text-xs font-normal text-slate-400">{unit}</span>}
          </div>
          <div className="grid grid-cols-4 gap-1.5 font-mono">
            {["7", "8", "9", "⌫", "4", "5", "6", "1×", "1", "2", "3", "5×", ".", "0", "✓", "10×"].map((k) => {
              if (k.endsWith("×")) {
                const sv = parseInt(k, 10) as RulerSpeedMultiplier;
                return (
                  <button
                    key={k}
                    type="button"
                    data-silent-click="true"
                    onClick={() => {
                      playSoundEvent("button_click");
                      setSpeed(sv);
                      resetIdle();
                    }}
                    className={`py-1.5 rounded-lg border text-xs font-bold cursor-pointer ${
                      speed === sv
                        ? accent.pillActive
                        : isLight
                        ? "bg-slate-100 border-slate-300 text-sky-700"
                        : "bg-slate-900 border-slate-700 text-sky-300"
                    }`}
                  >
                    {k}
                  </button>
                );
              }
              if (k === "✓") {
                return (
                  <button
                    key={k}
                    type="button"
                    data-silent-click="true"
                    onClick={() => {
                      playSoundEvent("button_click");
                      handleKeypadPress(k);
                    }}
                    className="py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold cursor-pointer"
                  >
                    ✓
                  </button>
                );
              }
              const disabledDot = k === "." && decimals <= 0;
              return (
                <button
                  key={k}
                  type="button"
                  disabled={disabledDot}
                  data-silent-click="true"
                  onClick={() => {
                    playSoundEvent("button_click");
                    handleKeypadPress(k);
                  }}
                  className={`py-1.5 rounded-lg border text-xs font-bold cursor-pointer disabled:opacity-35 ${
                    isLight
                      ? "bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-900"
                      : "bg-slate-900 hover:bg-slate-800 border-slate-700 text-white"
                  }`}
                >
                  {k}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Slim Auto-Close Countdown Hairline */}
      {autoCloseMs > 0 && (
        <div className="flex items-center gap-2">
          <div className={`flex-1 h-0.5 rounded-full overflow-hidden ${isLight ? "bg-slate-200" : "bg-slate-800"}`}>
            <div
              style={{
                width: `${idlePct}%`,
                background: `linear-gradient(90deg, ${accent.hex}, #38bdf8)`,
              }}
              className="h-full transition-[width] duration-100 linear"
            />
          </div>
          {isWide && (
            <span className="text-[9.5px] font-mono text-slate-400 shrink-0">
              {Math.ceil((idlePct / 100) * (autoCloseMs / 1000))}s
            </span>
          )}
        </div>
      )}
    </div>
  );

  if (isWide && typeof document !== "undefined") {
    return createPortal(content, document.body);
  }
  return content;
};

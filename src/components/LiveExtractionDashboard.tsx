import React, { useEffect, useMemo, useRef, useState } from "react";
import { useCanvasRepaintSignal } from "../hooks/useCanvasRepaintSignal.ts";
import type { TelemetryPoint, MachineSnapshot, ScaleSnapshot } from "../services/telemetrySimulator.ts";
import type { PantaBean } from "../types/bean.ts";
import { RaceGoButton } from "./RaceGoButton.tsx";
import { NeedleGauge } from "./NeedleGauge.tsx";
import type { GoButtonViewModel } from "../types/cockpitTabs.ts";
import { AlertTriangle, Coffee, Eye, EyeOff, Layers, Sparkles } from "lucide-react";
import {
  extractStepMarkers,
  calculateStepLayout,
  drawStepTransitionLines,
  drawStepBadges,
} from "../utils/stepMarkers.ts";
import {
  drawCanvasStepTriggerRail,
  extractStepTriggerProgression,
  getArmedLiveStepTrigger,
  loadShowStepTriggers,
  saveShowStepTriggers,
} from "../utils/stepTriggers.ts";
import { getCanvasThemePalette, type AppTheme } from "../utils/themePalette.ts";
import type { ProfileStep } from "../types/profile.ts";
import type { ShotRecord } from "../types/shot.ts";
import {
  buildExpectedProfileCurve,
  extractLiveTargetSegments,
} from "../utils/profileTargetCurve.ts";
import {
  computeDRdtSeries,
  detectChannelingEvents,
  loadChannelSensitivity,
  loadGraphVisibility,
  saveGraphVisibility,
  type ChannelSensitivity,
  type GraphSeriesVisibility,
} from "../utils/graphAnalytics.ts";
import { playSoundEvent } from "../services/soundEngine.ts";
import {
  DEFAULT_REF_ALERT_CONFIG,
  buildReferenceEnvelope,
  detectReferenceDeviations,
  drawReferenceEnvelopeOnCanvas,
  resolveReferenceShots,
  shouldRenderReferenceTunnel,
  type PinnedReferenceRegistry,
  type ReferenceAlertConfig,
  type ReferenceDeviationAlert,
} from "../utils/referenceEnvelope.ts";
import { FloatingDeviationBadges } from "./ReferenceOverlayControls.tsx";

interface LiveExtractionDashboardProps {
  currentPoint: TelemetryPoint;
  history: TelemetryPoint[];
  machine: MachineSnapshot;
  scale: ScaleSnapshot;
  isScaleConnected?: boolean;
  targetYield: number;
  shotStartTime: number;
  onStopShot: () => void;
  bean?: PantaBean;
  profileTitle?: string;
  profileSteps?: ProfileStep[];
  goldenShot?: ShotRecord | null;
  allShots?: ShotRecord[];
  refAlertConfig?: ReferenceAlertConfig;
  onUpdateRefAlertConfig?: (next: ReferenceAlertConfig) => void;
  pinnedRefRegistry?: PinnedReferenceRegistry;
  isSimplicityMode?: boolean;
  theme?: AppTheme;
}

export const LiveExtractionDashboard: React.FC<LiveExtractionDashboardProps> = ({
  currentPoint,
  history,
  scale,
  isScaleConnected = true,
  targetYield,
  shotStartTime,
  onStopShot,
  bean,
  profileTitle,
  profileSteps,
  goldenShot,
  allShots = [],
  refAlertConfig,
  onUpdateRefAlertConfig,
  pinnedRefRegistry,
  isSimplicityMode = false,
  theme = "dark",
}) => {
  const pal = getCanvasThemePalette(theme);
  const chartCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasRepaintTick = useCanvasRepaintSignal(chartCanvasRef);
  const [liveCanvasSize, setLiveCanvasSize] = useState({ width: 960, height: 340 });
  const [localLiveTunnelOverride, setLocalLiveTunnelOverride] = useState<boolean | null>(null);
  const soundedEpisodesRef = useRef<Set<string>>(new Set());
  const lastAlertSoundMsRef = useRef<number>(0);

  // Defensive normalization of incoming telemetry
  const safeTime = typeof currentPoint?.timeSeconds === "number" && !isNaN(currentPoint.timeSeconds) ? currentPoint.timeSeconds : 0;
  const safePressure = typeof currentPoint?.pressure === "number" && !isNaN(currentPoint.pressure) ? currentPoint.pressure : 0;
  const safeTargetPressure = typeof currentPoint?.targetPressure === "number" && !isNaN(currentPoint.targetPressure) ? currentPoint.targetPressure : 0;
  const safeFlow = typeof currentPoint?.flow === "number" && !isNaN(currentPoint.flow) ? currentPoint.flow : 0;
  const safeTargetFlow = typeof currentPoint?.targetFlow === "number" && !isNaN(currentPoint.targetFlow) ? currentPoint.targetFlow : 0;
  const safeWeightFlow = isScaleConnected
    ? typeof currentPoint?.weightFlow === "number" && !isNaN(currentPoint.weightFlow)
      ? currentPoint.weightFlow
      : (scale?.weightFlow ?? 0)
    : 0;
  const safeWeight = isScaleConnected
    ? typeof scale?.weight === "number" && !isNaN(scale.weight)
      ? scale.weight
      : (currentPoint?.weight ?? 0)
    : 0;
  const safeResistance = typeof currentPoint?.puckResistance === "number" && !isNaN(currentPoint.puckResistance) ? currentPoint.puckResistance : 0;
  const safeTargetYield = typeof targetYield === "number" && !isNaN(targetYield) && targetYield > 0 ? targetYield : 36.0;
  const safePhase = currentPoint?.phase || "extraction";

  // Dynamic Glass fill percentage (0 to 100%)
  const fillPercentage = isScaleConnected
    ? Math.min(100, Math.max(0, (safeWeight / safeTargetYield) * 100))
    : 0;

  // Stop button view model
  const stopButtonModel: GoButtonViewModel = {
    label: "STOP",
    actionType: "espresso",
    isReady: true,
    haloColor: "disabled-gray",
    targetEndpoint: "/api/v1/machine/state/idle",
    autoTareBeforeStart: false,
  };

  // Shared Graph Series Visibility & Analytics (synced with Cockpit Graph)
  const [visibility, setVisibility] = useState<GraphSeriesVisibility>(() => loadGraphVisibility());
  const [showGhostGolden, setShowGhostGolden] = useState(true);
  const [showStepTriggers, setShowStepTriggers] = useState<boolean>(() => loadShowStepTriggers());
  const [channelSensitivity] = useState<ChannelSensitivity>(() => loadChannelSensitivity());

  const toggleSeries = (key: keyof GraphSeriesVisibility) => {
    setVisibility((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      saveGraphVisibility(next);
      return next;
    });
  };

  const dRdtSeries = useMemo(() => computeDRdtSeries(history), [history]);
  const channelingEvents = useMemo(
    () => detectChannelingEvents(history, dRdtSeries, channelSensitivity),
    [history, dRdtSeries, channelSensitivity]
  );
  const liveStepTriggers = useMemo(
    () =>
      isSimplicityMode || !showStepTriggers
        ? []
        : extractStepTriggerProgression(history, profileSteps, {
            targetYield: safeTargetYield,
            isLive: true,
          }),
    [history, profileSteps, safeTargetYield, isSimplicityMode, showStepTriggers]
  );
  const armedStepTrigger = useMemo(
    () =>
      isSimplicityMode || !showStepTriggers
        ? null
        : getArmedLiveStepTrigger(history, profileSteps, safeTargetYield),
    [history, profileSteps, safeTargetYield, isSimplicityMode, showStepTriggers]
  );
  const showLiveTriggerRail = !isSimplicityMode && showStepTriggers && (liveStepTriggers.length > 0 || Boolean(armedStepTrigger));
  const latestDRdt =
    dRdtSeries.length > 0 ? dRdtSeries[dRdtSeries.length - 1].dRdt : 0;

  // Reference Envelope & live passive deviation alerts
  const baseRefConfig = refAlertConfig || DEFAULT_REF_ALERT_CONFIG;
  const effectiveRefConfig = useMemo(
    () =>
      localLiveTunnelOverride === null
        ? baseRefConfig
        : { ...baseRefConfig, showTunnelOnLive: localLiveTunnelOverride },
    [baseRefConfig, localLiveTunnelOverride]
  );
  const refResolution = useMemo(
    () =>
      resolveReferenceShots(allShots, bean?.name, profileTitle, {
        registry: pinnedRefRegistry,
        maxRefs: effectiveRefConfig.maxRefs,
      }),
    [allShots, bean?.name, profileTitle, pinnedRefRegistry, effectiveRefConfig.maxRefs]
  );
  // Memoize scalar first-drop timestamp so the reference envelope rebuilds at most once per shot
  const liveFirstDrop = useMemo(() => {
    for (let i = 0; i < history.length; i++) {
      const pt = history[i];
      if ((Number.isFinite(pt.weight) && pt.weight >= 0.5) || (Number.isFinite(pt.weightFlow) && pt.weightFlow >= 0.2)) {
        return Number.isFinite(pt.timeSeconds) ? Math.max(0, pt.timeSeconds) : 0;
      }
    }
    return 0;
  }, [history]);

  const refEnvelope = useMemo(
    () =>
      buildReferenceEnvelope(refResolution.refShots, [], {
        key: refResolution.key,
        mode: refResolution.mode,
        currentFirstDropSeconds: liveFirstDrop,
      }),
    [refResolution, liveFirstDrop]
  );
  const liveDeviationAlerts: ReferenceDeviationAlert[] = useMemo(() => {
    if (isSimplicityMode || !effectiveRefConfig.enabled) return [];
    return detectReferenceDeviations(history, refEnvelope, effectiveRefConfig).filter((a) =>
      a.metric === "pressure" ? visibility.pressure : visibility.waterFlow
    );
  }, [isSimplicityMode, effectiveRefConfig, history, refEnvelope, visibility.pressure, visibility.waterFlow]);
  const liveTunnelActive = useMemo(
    () => !isSimplicityMode && shouldRenderReferenceTunnel(refEnvelope, effectiveRefConfig, "live"),
    [isSimplicityMode, refEnvelope, effectiveRefConfig]
  );

  // Reset sounded alert episodes on each new shot
  useEffect(() => {
    soundedEpisodesRef.current.clear();
    lastAlertSoundMsRef.current = 0;
  }, [shotStartTime]);

  // Subtle dual-tone audio cue once per new live deviation episode (4s cooldown)
  useEffect(() => {
    if (
      isSimplicityMode ||
      !effectiveRefConfig.enabled ||
      !effectiveRefConfig.liveSoundEnabled ||
      liveDeviationAlerts.length === 0
    ) {
      return;
    }
    const now = Date.now();
    for (const alert of liveDeviationAlerts) {
      // Only trigger live audio cues for actively occurring deviations (avoid retroactive cues after 1st-drop shift)
      if (safeTime - alert.endTime > 1.5) continue;
      const epKey = `${alert.metric}:${Math.round(alert.startTime / 3)}`;
      if (soundedEpisodesRef.current.has(epKey)) continue;
      if (now - lastAlertSoundMsRef.current < 4000) continue;
      soundedEpisodesRef.current.add(epKey);
      lastAlertSoundMsRef.current = now;
      playSoundEvent("deviation_alert");
      break;
    }
  }, [liveDeviationAlerts, isSimplicityMode, effectiveRefConfig.enabled, effectiveRefConfig.liveSoundEnabled, safeTime]);

  useEffect(() => {
    const el = chartCanvasRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect;
      if (r && r.width > 0 && r.height > 0) {
        setLiveCanvasSize({ width: r.width, height: r.height });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const liveLastHistTime =
    history.length > 0 && typeof history[history.length - 1]?.timeSeconds === "number"
      ? history[history.length - 1].timeSeconds
      : safeTime;
  const liveMaxSeconds = Math.max(35, Math.ceil(((Number.isFinite(liveLastHistTime) ? liveLastHistTime : 0) + 2) / 5) * 5);

  // Extract real-time step transitions from live telemetry
  const stepMarkers = useMemo(
    () => extractStepMarkers(history, profileSteps),
    [history, profileSteps]
  );

  // High-performance 60fps telemetry graph rendering with full numeric indications
  useEffect(() => {
    const canvas = chartCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const width = canvas.clientWidth || canvas.parentElement?.clientWidth || 300;
    const height = canvas.clientHeight || canvas.parentElement?.clientHeight || 200;
    if (width <= 0 || height <= 0) return;

    const dpr = window.devicePixelRatio || 1;
    const targetW = Math.round(width * dpr);
    const targetH = Math.round(height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.clearRect(0, 0, width, height);

    // Padding for axes labels & numeric indicators (matches middle pane)
    const padLeft = 48;   // Left Y-axis (Pressure & Flow reference numbers)
    const padRight = 44;  // Right Y-axis (Weight reference numbers)
    const padTop = 24;    // Space for height-aware step transition badges
    const padBottom = showLiveTriggerRail ? 56 : 26; // Extra room for trigger progression sub-rail

    const plotW = Math.max(10, width - padLeft - padRight);
    const plotH = Math.max(10, height - padTop - padBottom);

    const canvasPalette = getCanvasThemePalette(theme);

    // Technical grid background
    ctx.fillStyle = canvasPalette.plotBg;
    ctx.fillRect(padLeft, padTop, plotW, plotH);

    const lastHistTime =
      history.length > 0 && typeof history[history.length - 1]?.timeSeconds === "number"
        ? history[history.length - 1].timeSeconds
        : safeTime;
    const validHistTime = typeof lastHistTime === "number" && !isNaN(lastHistTime) ? lastHistTime : 0;
    const maxSeconds = Math.max(35, Math.ceil((validHistTime + 2) / 5) * 5);
    const maxWeight = Math.max(40, Math.ceil((safeTargetYield * 1.2) / 10) * 10);

    const getX = (t: number) => {
      const st = typeof t === "number" && !isNaN(t) ? t : 0;
      return padLeft + (st / maxSeconds) * plotW;
    };
    const getYPressure = (p: number) => {
      const sp = typeof p === "number" && !isNaN(p) ? p : 0;
      return padTop + plotH - (sp / 9) * plotH;
    };
    const getYFlow = (f: number) => {
      const sf = typeof f === "number" && !isNaN(f) ? f : 0;
      return padTop + plotH - (sf / 8) * plotH;
    };
    const getYWeight = (w: number) => {
      const sw = typeof w === "number" && !isNaN(w) ? w : 0;
      return padTop + plotH - (sw / maxWeight) * plotH;
    };

    // 1. Horizontal Grid Lines & Y-Axis Reference Numbers (0, 3, 6, 9 bar)
    ctx.lineWidth = 1;
    const ySteps = [0, 1.5, 3, 4.5, 6, 7.5, 9];
    ySteps.forEach((pVal) => {
      const y = getYPressure(pVal);
      const isMajor = pVal === 0 || pVal === 3 || pVal === 6 || pVal === 9;

      // Grid line
      ctx.strokeStyle = pVal === 0 ? canvasPalette.gridAxis : isMajor ? canvasPalette.gridMajor : canvasPalette.gridMinor;
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(padLeft + plotW, y);
      ctx.stroke();

      if (isMajor) {
        // Left Y-axis numeric indication: Pressure
        ctx.font = "bold 10px ui-monospace, monospace";
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.fillStyle = pVal === 9 ? canvasPalette.pressure : canvasPalette.pressureAxis;
        ctx.fillText(`${pVal}b`, padLeft - 6, y);

        // Right Y-axis numeric indication: Weight
        const weightVal = Math.round((pVal / 9) * maxWeight);
        ctx.textAlign = "left";
        ctx.fillStyle = canvasPalette.weightAxis;
        ctx.fillText(`${weightVal}g`, padLeft + plotW + 6, y);
      }
    });

    // 2. Vertical Grid Lines & X-Axis Numeric Indications (Time: every 5s)
    for (let sec = 0; sec <= maxSeconds; sec += 5) {
      const x = getX(sec);
      if (x > padLeft && x < padLeft + plotW) {
        ctx.strokeStyle = canvasPalette.gridMinor;
        ctx.beginPath();
        ctx.moveTo(x, padTop);
        ctx.lineTo(x, padTop + plotH);
        ctx.stroke();
      }

      ctx.fillStyle = canvasPalette.textMuted;
      ctx.font = "9px ui-monospace, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText(`${sec}s`, x, padTop + plotH + 7);
    }

    // 2.5. Real-time Profile Step Indications (height-aware non-overlapping layout)
    ctx.font = "bold 9px ui-monospace, monospace";
    const stepLayout = calculateStepLayout({
      stepMarkers,
      padLeft,
      plotW,
      padTop,
      plotH,
      finalTime: Math.max(safeTime, validHistTime),
      maxSeconds,
      measureTextWidth: (text) => ctx.measureText(text).width,
      isLive: true,
    });
    drawStepTransitionLines(ctx, stepLayout, theme);

    // Border around plot area
    ctx.strokeStyle = canvasPalette.plotBorder;
    ctx.strokeRect(padLeft, padTop, plotW, plotH);

    // 2.8 Expected Dotted Profile Curves (Pressure & Flow targets projected ahead + elapsed)
    const activeFrameIdx =
      typeof currentPoint?.profileFrame === "number" && currentPoint.profileFrame >= 0
        ? currentPoint.profileFrame
        : stepMarkers.length > 0
        ? stepMarkers[stepMarkers.length - 1].frameIndex ?? 0
        : 0;
    const activeMarkerStart =
      stepMarkers.find((m) => m.frameIndex === activeFrameIdx)?.timeSeconds ??
      stepMarkers[stepMarkers.length - 1]?.timeSeconds;
    const expectedCurve = buildExpectedProfileCurve(profileSteps, {
      activeStepIndex: activeFrameIdx,
      activeStepStartTime: activeMarkerStart,
      minTime: history.length >= 2 ? safeTime : 0,
    });
    const elapsedTargetPressureSegs =
      history.length >= 2 ? extractLiveTargetSegments(history, "targetPressure") : [];
    const elapsedTargetFlowSegs =
      history.length >= 2 ? extractLiveTargetSegments(history, "targetFlow") : [];

    ctx.save();
    ctx.beginPath();
    ctx.rect(padLeft, padTop, plotW, plotH);
    ctx.clip();

    const drawDottedTargetSegments = (
      segs: Array<Array<{ t: number; v: number }>>,
      yFn: (v: number) => number,
      color: string,
      dash: number[]
    ) => {
      if (segs.length === 0) return;
      ctx.save();
      ctx.setLineDash(dash);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6;
      for (const seg of segs) {
        if (seg.length < 2) continue;
        ctx.beginPath();
        seg.forEach((pt, idx) => {
          const x = getX(pt.t);
          const y = yFn(pt.v);
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
      }
      ctx.restore();
    };

    if (visibility.pressure) {
      drawDottedTargetSegments(elapsedTargetPressureSegs, getYPressure, canvasPalette.targetPressure, [4, 3]);
      drawDottedTargetSegments(expectedCurve.pressureSegments, getYPressure, canvasPalette.targetPressure, [2, 4]);
    }
    if (visibility.waterFlow) {
      drawDottedTargetSegments(elapsedTargetFlowSegs, getYFlow, canvasPalette.targetFlow, [4, 3]);
      drawDottedTargetSegments(expectedCurve.flowSegments, getYFlow, canvasPalette.targetFlow, [2, 4]);
    }

    // 2.9 Faint Ghost Trace of starred Golden Shot benchmark (when available)
    if (showGhostGolden && goldenShot?.telemetry && goldenShot.telemetry.length >= 2) {
      const drawGhost = (
        valFn: (pt: TelemetryPoint) => number,
        yFn: (v: number) => number,
        color: string
      ) => {
        ctx.save();
        ctx.globalAlpha = 0.28;
        ctx.setLineDash([6, 4]);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        goldenShot.telemetry.forEach((pt, idx) => {
          const x = getX(pt.timeSeconds);
          const y = yFn(valFn(pt));
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
        ctx.restore();
      };
      if (visibility.pressure) drawGhost((p) => p.pressure, getYPressure, canvasPalette.pressure);
      if (visibility.waterFlow) drawGhost((p) => p.flow, getYFlow, canvasPalette.waterFlow);
      if (visibility.weight) drawGhost((p) => p.weight, getYWeight, canvasPalette.weight);
    }
    ctx.restore();

    // 2.95 Reduced-opacity Bollinger-style Reference Guardrail Tunnel (behind live curves)
    if (!isSimplicityMode && liveTunnelActive && refEnvelope) {
      drawReferenceEnvelopeOnCanvas(ctx, refEnvelope, {
        config: effectiveRefConfig,
        getX,
        getYPressure,
        getYFlow,
        getYWeight,
        showPressure: visibility.pressure,
        showFlow: visibility.waterFlow,
        showWeightFlow: visibility.weightFlow,
        showWeight: visibility.weight,
        showTunnel: true,
        showRefCurves: false,
        theme,
        padLeft,
        padTop,
        plotW,
        plotH,
      });
    }

    if (history.length >= 2) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(padLeft, padTop, plotW, plotH);
      ctx.clip();

      // 4. Draw Scale Weight Accumulation
      if (visibility.weight) {
        ctx.strokeStyle = canvasPalette.weight;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        history.forEach((pt, idx) => {
          const x = getX(pt.timeSeconds);
          const y = getYWeight(pt.weight);
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
      }

      // 5. Draw Gravimetric Weight Flow Curve (dark espresso brown)
      if (visibility.weightFlow) {
        ctx.strokeStyle = canvasPalette.weightFlow;
        ctx.lineWidth = 3.0;
        ctx.beginPath();
        history.forEach((pt, idx) => {
          const x = getX(pt.timeSeconds);
          const y = getYFlow(pt.weightFlow);
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
      }

      // 6. Draw Water Flow Curve
      if (visibility.waterFlow) {
        ctx.strokeStyle = canvasPalette.waterFlow;
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        history.forEach((pt, idx) => {
          const x = getX(pt.timeSeconds);
          const y = getYFlow(pt.flow);
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
      }

      // 7. Draw Live Pressure Curve
      if (visibility.pressure) {
        ctx.strokeStyle = canvasPalette.pressure;
        ctx.lineWidth = 3.4;
        ctx.shadowColor = canvasPalette.pressureGlow;
        ctx.shadowBlur = theme === "light" ? 2 : 8;
        ctx.beginPath();
        history.forEach((pt, idx) => {
          const x = getX(pt.timeSeconds);
          const y = getYPressure(pt.pressure);
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
        ctx.shadowBlur = 0;
      }

      ctx.restore();

      // 7.5 Draw Real-Time Derivative of Resistance d(ln R)/dt Curve & 0 Baseline (scale-free 1/s)
      const getYDerivative = (v: number) => {
        const clamped = Math.max(-1.5, Math.min(1.0, v));
        return padTop + plotH - ((clamped - (-1.5)) / 2.5) * plotH;
      };

      if (visibility.dRdt && dRdtSeries.length > 1) {
        const zeroY = getYDerivative(0);
        ctx.save();
        ctx.setLineDash([2, 4]);
        ctx.strokeStyle = canvasPalette.dRdtZeroLine;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padLeft, zeroY);
        ctx.lineTo(padLeft + plotW, zeroY);
        ctx.stroke();

        ctx.fillStyle = canvasPalette.dRdtZeroText;
        ctx.font = "bold 9px ui-monospace, monospace";
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.fillText("0 dR", padLeft - 6, zeroY);
        ctx.restore();

        ctx.save();
        ctx.beginPath();
        ctx.rect(padLeft, padTop, plotW, plotH);
        ctx.clip();
        ctx.strokeStyle = canvasPalette.dRdt;
        ctx.lineWidth = 2.4;
        ctx.shadowColor = theme === "light" ? "rgba(225, 29, 72, 0.2)" : "rgba(244, 63, 94, 0.35)";
        ctx.shadowBlur = theme === "light" ? 2 : 5;
        ctx.beginPath();
        dRdtSeries.forEach((pt, idx) => {
          const x = getX(pt.timeSeconds);
          const y = getYDerivative(pt.dRdt);
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.restore();
      }

      // 8. Moving live cursor line at current head
      const currentX = getX(safeTime);
      if (currentX >= padLeft && currentX <= padLeft + plotW) {
        ctx.save();
        ctx.strokeStyle = canvasPalette.cursorLine;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([2, 3]);
        ctx.beginPath();
        ctx.moveTo(currentX, padTop);
        ctx.lineTo(currentX, padTop + plotH);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 9. Draw height-aware step badges on top of curves and cursor line
    drawStepBadges(ctx, stepLayout, padLeft, theme);

    // 9.5 Pure 2D Canvas step-trigger progression sub-rail (with live armed next condition)
    if (showLiveTriggerRail) {
      drawCanvasStepTriggerRail(ctx, {
        triggers: liveStepTriggers,
        armedTrigger: armedStepTrigger,
        padLeft,
        plotW,
        plotBottomY: padTop + plotH,
        railTopY: padTop + plotH + 21,
        maxSeconds,
        theme,
        compact: true,
      });
    }

    // 10. Channeling Suspect Flags & Warning Triangles
    if (visibility.channelFlags && channelingEvents.length > 0) {
      channelingEvents.forEach((event) => {
        const ex = getX(event.timeSeconds);
        if (ex < padLeft || ex > padLeft + plotW) return;

        const warnY = padTop + 20;

        ctx.save();
        ctx.setLineDash([3, 2]);
        ctx.strokeStyle = canvasPalette.channelFlagLine;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(ex, warnY + 14);
        ctx.lineTo(ex, padTop + plotH);
        ctx.stroke();
        ctx.restore();

        ctx.save();
        ctx.fillStyle = canvasPalette.channelFlag;
        ctx.strokeStyle = canvasPalette.channelFlagStroke;
        ctx.lineWidth = 1.8;
        ctx.shadowColor = "rgba(239, 68, 68, 0.6)";
        ctx.shadowBlur = theme === "light" ? 2 : 6;
        ctx.beginPath();
        ctx.arc(ex, getYPressure(event.pressure), 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        ctx.save();
        ctx.shadowColor = "rgba(239, 68, 68, 0.65)";
        ctx.shadowBlur = theme === "light" ? 2 : 8;
        ctx.fillStyle = canvasPalette.channelFlagFill;
        ctx.strokeStyle = canvasPalette.channelFlagStroke;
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
      });
    }
  }, [history, currentPoint, targetYield, safeTime, safePressure, safeFlow, safeWeightFlow, safeWeight, safeTargetYield, stepMarkers, profileSteps, theme, visibility, dRdtSeries, channelingEvents, goldenShot, showGhostGolden, showLiveTriggerRail, liveStepTriggers, armedStepTrigger, liveCanvasSize, canvasRepaintTick, refEnvelope, effectiveRefConfig, liveTunnelActive, isSimplicityMode]);

  return (
    <div className="w-full h-full flex flex-col justify-between p-6 select-none bg-decent-dark/95">
      {/* 1. TOP GAUGE CLUSTER */}
      <div className="grid grid-cols-4 gap-6 items-center">
        {/* Left: Automotive Needle Flow Gauge (0 to 8 ml/s) */}
        <NeedleGauge
          value={safeFlow}
          max={8}
          step={2}
          unit="ml/s"
          title="FLOW RATE"
          color={pal.waterFlow}
          targetValue={safeTargetFlow}
          subValue={`Weight: ${safeWeightFlow.toFixed(1)} g/s`}
          theme={theme}
        />

        {/* Center: Dynamic Filling Glass */}
        <div className="flex flex-col items-center justify-center p-3 rounded-2xl bg-decent-surface/85 border border-decent-border/60 shadow-xl">
          <div className="flex items-center space-x-1.5 mb-0.5">
            <span className="text-[11px] font-bold tracking-widest uppercase text-amber-400">
              YIELD PROGRESS
            </span>
            {!isScaleConnected && (
              <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">
                NO SCALE
              </span>
            )}
          </div>
          <div className="relative w-28 h-36 my-1 flex items-end justify-center">
            {/* Glass Outline Silhouette */}
            <div className="relative w-24 h-32 border-2 border-white/30 rounded-b-2xl overflow-hidden bg-black/40 shadow-inner flex flex-col justify-end p-0.5">
              {/* Animated Liquid Level */}
              <div
                className="w-full bg-gradient-to-t from-amber-700 via-amber-600 to-amber-500 rounded-b-xl transition-all duration-150 relative shadow-md"
                style={{ height: `${fillPercentage}%` }}
              >
                {/* Meniscus wave top */}
                <div className="absolute -top-1.5 left-0 right-0 h-3 bg-amber-400/90 rounded-full blur-[0.5px]" />
              </div>
            </div>
          </div>
          <div className="font-mono text-sm font-bold text-white mt-1">
            {isScaleConnected ? (
              <>
                <span className="text-amber-400">{safeWeight.toFixed(1)}</span> / {safeTargetYield.toFixed(1)} g
              </>
            ) : (
              <>
                <span className="text-amber-300">--.-</span> / {safeTargetYield.toFixed(1)} g
              </>
            )}
          </div>
        </div>

        {/* Right: Automotive Needle Pressure Gauge (0 to 9 bar) */}
        <NeedleGauge
          value={safePressure}
          max={9}
          step={1}
          unit="bar"
          title="PRESSURE"
          color={pal.pressure}
          targetValue={safeTargetPressure}
          subValue={`Resistance: ${safeResistance.toFixed(2)}`}
          theme={theme}
        />

        {/* Far Right: Dedicated Stop Button (Armed after 2s delay) */}
        <div className="flex flex-col items-center justify-center">
          <RaceGoButton
            viewModel={stopButtonModel}
            isExtracting={true}
            shotStartTime={shotStartTime}
            onStart={() => {}}
            onStop={onStopShot}
          />
        </div>
      </div>

      {/* 2. REAL-TIME MOVING TELEMETRY GRAPH */}
      <div className="w-full flex-1 min-h-0 mt-5 rounded-2xl overflow-hidden border border-decent-border/60 shadow-2xl relative flex flex-col">
        {/* Top of Graph: Coffee & Profile Name + Numeric Readouts & Phase Tracker */}
        <div className="flex items-center justify-between px-4 py-2 bg-decent-surface/90 border-b border-decent-border/40 text-xs font-mono">
          {/* Coffee Name and Profile Name at the top of the graph */}
          <div className="flex items-center space-x-2 min-w-0 shrink">
            <Coffee className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="text-xs font-bold text-white truncate max-w-[140px]">
              {bean?.name || "Espresso"}
            </span>
            {bean?.roaster && (
              <span className="text-[11px] text-amber-400/90 font-medium truncate max-w-[100px] hidden 2xl:inline">
                ({bean.roaster})
              </span>
            )}
            <span className="text-decent-muted text-[10px]">·</span>
            <span className="text-xs font-semibold text-cyan-300 px-2 py-0.5 rounded-md bg-cyan-950/60 border border-cyan-500/40 font-mono flex items-center space-x-1 shadow-sm min-w-0 max-w-[180px]">
              <Sparkles className="w-2.5 h-2.5 text-cyan-400 shrink-0" />
              <span className="truncate">{profileTitle || "Default Espresso"}</span>
            </span>
          </div>

          {/* Numeric Readouts Indicator */}
          <div className="flex items-center space-x-2.5 shrink-0 whitespace-nowrap">
            <div className="flex items-center space-x-1 shrink-0">
              <div className="w-2 h-2 rounded-full bg-[#10b981] shadow-[0_0_6px_#10b981] shrink-0" />
              <span className="text-emerald-400 font-bold">{safePressure.toFixed(1)} bar</span>
            </div>
            <div className="flex items-center space-x-1 shrink-0">
              <div className="w-2 h-2 rounded-full bg-[#38bdf8] shadow-[0_0_6px_#38bdf8] shrink-0" />
              <span className="text-sky-400 font-bold">{safeFlow.toFixed(1)} ml/s</span>
            </div>
            <div className="flex items-center space-x-1 shrink-0">
              <div className="w-2 h-2 rounded-full bg-[#78350f] shadow-[0_0_6px_#78350f] shrink-0" />
              <span className="text-amber-500 font-bold">
                {isScaleConnected ? `${safeWeightFlow.toFixed(1)} g/s` : "--.- g/s"}
              </span>
            </div>
            <div className="flex items-center space-x-1 shrink-0">
              <div className="w-2 h-2 rounded-full bg-[#a855f7] shadow-[0_0_6px_#a855f7] shrink-0" />
              {isScaleConnected ? (
                <span className="text-purple-400 font-bold">{safeWeight.toFixed(1)} g</span>
              ) : (
                <span className="text-amber-300 font-bold">No Scale</span>
              )}
            </div>
            <div className="flex items-center space-x-1 text-slate-300 shrink-0">
              <span className="text-decent-muted">R:</span>
              <span className="font-bold text-amber-300">{safeResistance.toFixed(2)}</span>
            </div>
            {visibility.dRdt && (
              <div className="flex items-center space-x-1 text-rose-400 shrink-0">
                <span className="text-decent-muted">dR/dt:</span>
                <span className="font-bold">{latestDRdt.toFixed(2)}</span>
              </div>
            )}
            <div
              className="hidden 2xl:flex items-center space-x-2 text-[10px] font-mono text-decent-muted shrink-0"
              title="Dotted lines show expected profile target pressure & flow"
            >
              <span className="text-amber-300/80">┄ Target P</span>
              <span className="text-sky-300/80">┄ Target F</span>
            </div>
          </div>

          {/* Phase & Channel Alert */}
          <div className="flex items-center space-x-3 shrink-0">
            {visibility.channelFlags && (channelingEvents.length > 0 || Boolean(currentPoint?.channelDetected)) && (
              <span className="flex items-center space-x-1 text-red-400 bg-red-950/80 px-2 py-0.5 rounded border border-red-500 animate-pulse text-[11px] font-bold">
                <AlertTriangle className="w-3 h-3" />
                <span>Channel Alert</span>
              </span>
            )}
            <span className="px-2.5 py-0.5 rounded-full bg-decent-dark border border-decent-border text-amber-300 uppercase tracking-widest text-[10px] font-bold">
              {currentPoint?.stepName || safePhase} ({safeTime.toFixed(1)}s)
            </span>
          </div>
        </div>

        {/* Interactive Line Visibility Toggles Bar (above Live Graph, synced with Cockpit) */}
        <div className="flex items-center justify-between px-3 py-1 bg-decent-dark/75 border-b border-decent-border/40 text-[10px] font-mono shrink-0 overflow-x-auto no-scrollbar">
          <div className="flex items-center space-x-1.5">
            <button
              type="button"
              onClick={() => toggleSeries("pressure")}
              className={`flex items-center space-x-1 px-2 py-0.5 rounded-md border transition-all cursor-pointer shrink-0 ${
                visibility.pressure
                  ? "bg-emerald-500/20 border-emerald-500/60 text-emerald-400 font-bold"
                  : "bg-decent-surface border-decent-border/40 text-decent-muted opacity-45 line-through"
              }`}
            >
              <div className={`w-1.5 h-1.5 rounded-full ${visibility.pressure ? "bg-emerald-500" : "bg-gray-500"}`} />
              <span>Pressure (0-9b)</span>
              {visibility.pressure ? <Eye className="w-2.5 h-2.5 opacity-75" /> : <EyeOff className="w-2.5 h-2.5" />}
            </button>

            <button
              type="button"
              onClick={() => toggleSeries("waterFlow")}
              className={`flex items-center space-x-1 px-2 py-0.5 rounded-md border transition-all cursor-pointer shrink-0 ${
                visibility.waterFlow
                  ? "bg-sky-500/20 border-sky-500/60 text-sky-400 font-bold"
                  : "bg-decent-surface border-decent-border/40 text-decent-muted opacity-45 line-through"
              }`}
            >
              <div className={`w-1.5 h-1.5 rounded-full ${visibility.waterFlow ? "bg-sky-400" : "bg-gray-500"}`} />
              <span>Flow (ml/s)</span>
              {visibility.waterFlow ? <Eye className="w-2.5 h-2.5 opacity-75" /> : <EyeOff className="w-2.5 h-2.5" />}
            </button>

            <button
              type="button"
              onClick={() => toggleSeries("weightFlow")}
              className={`flex items-center space-x-1 px-2 py-0.5 rounded-md border transition-all cursor-pointer shrink-0 ${
                visibility.weightFlow
                  ? "bg-amber-950/40 border-amber-800/80 text-amber-500 font-bold"
                  : "bg-decent-surface border-decent-border/40 text-decent-muted opacity-45 line-through"
              }`}
            >
              <div className={`w-1.5 h-1.5 rounded-full ${visibility.weightFlow ? "bg-[#78350f]" : "bg-gray-500"}`} />
              <span>Wt Flow (g/s)</span>
              {visibility.weightFlow ? <Eye className="w-2.5 h-2.5 opacity-75" /> : <EyeOff className="w-2.5 h-2.5" />}
            </button>

            <button
              type="button"
              onClick={() => toggleSeries("weight")}
              className={`flex items-center space-x-1 px-2 py-0.5 rounded-md border transition-all cursor-pointer shrink-0 ${
                visibility.weight
                  ? "bg-purple-500/20 border-purple-500/60 text-purple-400 font-bold"
                  : "bg-decent-surface border-decent-border/40 text-decent-muted opacity-45 line-through"
              }`}
            >
              <div className={`w-1.5 h-1.5 rounded-full ${visibility.weight ? "bg-purple-500" : "bg-gray-500"}`} />
              <span>Weight (g)</span>
              {visibility.weight ? <Eye className="w-2.5 h-2.5 opacity-75" /> : <EyeOff className="w-2.5 h-2.5" />}
            </button>

            {goldenShot && (
              <button
                type="button"
                onClick={() => setShowGhostGolden((v) => !v)}
                className={`flex items-center space-x-1 px-2 py-0.5 rounded-md border transition-all cursor-pointer shrink-0 ${
                  showGhostGolden
                    ? "bg-amber-500/20 border-amber-400/70 text-amber-300 font-bold"
                    : "bg-decent-surface border-decent-border/40 text-decent-muted opacity-50"
                }`}
                title={`Toggle faint Golden Shot ghost overlay (${goldenShot.dateFormatted})`}
              >
                <span>Ghost ★</span>
                {showGhostGolden ? <Eye className="w-2.5 h-2.5 opacity-75" /> : <EyeOff className="w-2.5 h-2.5" />}
              </button>
            )}

            <button
              type="button"
              onClick={() => toggleSeries("dRdt")}
              className={`flex items-center space-x-1 px-2 py-0.5 rounded-md border transition-all cursor-pointer shrink-0 ${
                visibility.dRdt
                  ? "bg-rose-500/20 border-rose-500/60 text-rose-400 font-bold"
                  : "bg-decent-surface border-decent-border/40 text-decent-muted opacity-45 line-through"
              }`}
              title="Toggle First-order rate of change of puck resistance (dR/dt)"
            >
              <div className={`w-1.5 h-1.5 rounded-full ${visibility.dRdt ? "bg-rose-500" : "bg-gray-500"}`} />
              <span>dR/dt</span>
              {visibility.dRdt ? <Eye className="w-2.5 h-2.5 opacity-75" /> : <EyeOff className="w-2.5 h-2.5" />}
            </button>

            <button
              type="button"
              onClick={() => toggleSeries("channelFlags")}
              className={`flex items-center space-x-1 px-2 py-0.5 rounded-md border transition-all cursor-pointer shrink-0 ${
                visibility.channelFlags
                  ? "bg-red-500/25 border-red-500/70 text-red-400 font-bold"
                  : "bg-decent-surface border-decent-border/40 text-decent-muted opacity-45 line-through"
              }`}
              title="Toggle Channeling suspect warning signs"
            >
              <AlertTriangle className={`w-2.5 h-2.5 ${visibility.channelFlags ? "text-red-400" : "text-gray-500"}`} />
              <span>
                Flags{visibility.channelFlags ? ` (${channelSensitivity === "sensitive" ? "High" : channelSensitivity === "moderate" ? "Med" : "Low"})` : ""}
              </span>
              {visibility.channelFlags ? <Eye className="w-2.5 h-2.5 opacity-75" /> : <EyeOff className="w-2.5 h-2.5" />}
            </button>

            {!isSimplicityMode && (
              <button
                type="button"
                onClick={() =>
                  setShowStepTriggers((prev) => {
                    const next = !prev;
                    saveShowStepTriggers(next);
                    return next;
                  })
                }
                className={`flex items-center space-x-1 px-2 py-0.5 rounded-md border transition-all cursor-pointer shrink-0 ${
                  showStepTriggers
                    ? "bg-amber-500/20 border-amber-400/70 text-amber-300 font-bold"
                    : "bg-decent-surface border-decent-border/40 text-decent-muted opacity-45 line-through"
                }`}
                title="Toggle step-move trigger progression rail below graph"
              >
                <span>Triggers</span>
                {showStepTriggers ? <Eye className="w-2.5 h-2.5 opacity-75" /> : <EyeOff className="w-2.5 h-2.5" />}
              </button>
            )}

            {!isSimplicityMode &&
              (refResolution.mode === "pinned"
                ? refResolution.refShots.length >= 1
                : refResolution.refShots.length >= 2) && (
              <button
                type="button"
                onClick={() => {
                  const nextVal = !effectiveRefConfig.showTunnelOnLive;
                  if (onUpdateRefAlertConfig) {
                    setLocalLiveTunnelOverride(null);
                    onUpdateRefAlertConfig({
                      ...baseRefConfig,
                      showTunnelOnLive: nextVal,
                    });
                  } else {
                    setLocalLiveTunnelOverride(nextVal);
                  }
                }}
                className={`flex items-center space-x-1 px-2 py-0.5 rounded-md border transition-all cursor-pointer shrink-0 ${
                  liveTunnelActive
                    ? "bg-emerald-500/20 border-emerald-400/70 text-emerald-300 font-bold"
                    : "bg-decent-surface border-decent-border/40 text-decent-muted opacity-50"
                }`}
                title={`Toggle Bollinger guardrail tunnel from ${refResolution.refShots.length} reference shot${refResolution.refShots.length === 1 ? "" : "s"} (±${effectiveRefConfig.pressurePct}% P / ±${effectiveRefConfig.flowPct}% F)`}
              >
                <Layers className="w-2.5 h-2.5" />
                <span>Tunnel ({refResolution.refShots.length})</span>
                {liveTunnelActive ? <Eye className="w-2.5 h-2.5 opacity-75" /> : <EyeOff className="w-2.5 h-2.5" />}
              </button>
            )}
          </div>

          <span className="hidden lg:inline text-[9.5px] text-decent-muted ml-2 shrink-0">
            Synced with Cockpit & PNG
          </span>
        </div>

        {/* Canvas Render Area */}
        <div className="flex-1 w-full min-h-0 relative">
          <canvas ref={chartCanvasRef} className="w-full h-full block" />
          <FloatingDeviationBadges
            alerts={liveDeviationAlerts}
            interactive={false}
            theme={theme}
            getLeftPct={(t) => {
              const w = Math.max(100, liveCanvasSize.width);
              const padL = 48;
              const plotW = Math.max(10, w - padL - 44);
              return ((padL + (t / liveMaxSeconds) * plotW) / w) * 100;
            }}
            getTopPct={(alert) => {
              const h = Math.max(100, liveCanvasSize.height);
              const padT = 24;
              const padB = showLiveTriggerRail ? 56 : 26;
              const plotH = Math.max(10, h - padT - padB);
              const y =
                alert.metric === "pressure"
                  ? padT + plotH - (alert.value / 9) * plotH
                  : padT + plotH - (alert.value / 8) * plotH;
              return (y / h) * 100;
            }}
          />
        </div>
      </div>
    </div>
  );
};

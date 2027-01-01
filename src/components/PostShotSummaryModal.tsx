import React, { useState, useEffect, useMemo, useRef } from "react";
import { useCanvasRepaintSignal } from "../hooks/useCanvasRepaintSignal.ts";
import type { TelemetryPoint } from "../services/telemetrySimulator.ts";
import { decaid } from "../services/decaidConnection.ts";
import type { PantaBean } from "../types/bean.ts";
import type { CustomerProfile } from "../types/customer.ts";
import type { PngCardConfig } from "../types/pngCardConfig.ts";
import type { ShotRecord } from "../types/shot.ts";
import { generateShotCardBlob } from "../services/shotCardGenerator.ts";
import {
  buildShotCardFilename,
  buildShotCardShareUrl,
} from "../services/shotCardShare.ts";
import { loadChannelSensitivity, loadGraphVisibility } from "../utils/graphAnalytics.ts";
import { inferStepExitReasons } from "../utils/shotComparison.ts";
import {
  extractStepTriggerProgression,
  getTriggerMetricColors,
  type StepTriggerEvent,
} from "../utils/stepTriggers.ts";
import { StepTriggerProgressionRail } from "./StepTriggerProgressionRail.tsx";
import type { ProfileStep } from "../types/profile.ts";
import { getCanvasThemePalette, type AppTheme } from "../utils/themePalette.ts";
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
import {
  FloatingDeviationBadges,
  RefOverlayDiagnosticBar,
  RefPillAndPopover,
} from "./ReferenceOverlayControls.tsx";
import QRCode from "qrcode";
import { Check, Star, Download, ArrowRight, Smartphone, Copy, Layers } from "lucide-react";
import { TactileRulerSlider } from "./TactileRulerSlider.tsx";
import { ScrollHintOverlay } from "./ScrollHintArea.tsx";
import { copyTextToClipboard, downloadDataUrl } from "../utils/domActions.ts";

interface PostShotSummaryModalProps {
  history: TelemetryPoint[];
  bean?: PantaBean;
  dose: number;
  targetYield?: number;
  profileTitle?: string;
  profileSteps?: Array<Partial<ProfileStep> & { name?: string }>;
  shotTimestamp?: number;
  grinderSummary?: string;
  shotId?: string;
  initialTds?: number;
  initialRating?: number;
  initialTags?: string[];
  isGoldenShot?: boolean;
  onToggleGoldenShot?: (next: boolean) => void;
  onClose: () => void;
  autoCloseSeconds?: number;
  onUpdateShot?: (updated: { tds: number; ey: number; rating: number; tags: string[] }) => void;
  theme?: AppTheme;
  pngConfig?: PngCardConfig;
  baristaName?: string | null;
  baristaAvatarDataUrl?: string | null;
  baristaAvatarPresetId?: number | null;
  customerName?: string | null;
  customerId?: string | null;
  customers?: CustomerProfile[];
  onCustomerChange?: (customerId: string | null) => void;
  allShots?: ShotRecord[];
  refAlertConfig?: ReferenceAlertConfig;
  onUpdateRefAlertConfig?: (next: ReferenceAlertConfig) => void;
  pinnedRefRegistry?: PinnedReferenceRegistry;
  onUpdatePinnedRefRegistry?: (next: PinnedReferenceRegistry) => void;
  onOpenInComparator?: (shotIds: string[]) => void;
}

export const PostShotSummaryModal: React.FC<PostShotSummaryModalProps> = ({
  history,
  bean,
  dose,
  targetYield,
  profileTitle,
  profileSteps,
  shotTimestamp,
  grinderSummary,
  shotId,
  initialTds,
  initialRating,
  initialTags,
  isGoldenShot = false,
  onToggleGoldenShot,
  onClose,
  autoCloseSeconds = 0,
  onUpdateShot,
  theme = "dark",
  pngConfig,
  baristaName,
  baristaAvatarDataUrl,
  baristaAvatarPresetId,
  customerName,
  customerId,
  customers = [],
  onCustomerChange,
  allShots = [],
  refAlertConfig,
  onUpdateRefAlertConfig,
  pinnedRefRegistry,
  onUpdatePinnedRefRegistry,
  onOpenInComparator,
}) => {
  const [showRefOverlay, setShowRefOverlay] = useState(false);
  const [activeRefAlert, setActiveRefAlert] = useState<ReferenceDeviationAlert | null>(null);
  const [selectedTrigger, setSelectedTrigger] = useState<StepTriggerEvent | null>(null);
  const [tds, setTds] = useState<number>(() =>
    typeof initialTds === "number" && Number.isFinite(initialTds) && initialTds > 0 ? initialTds : 0
  );
  const [rating, setRating] = useState<number>(() =>
    typeof initialRating === "number" && Number.isFinite(initialRating) && initialRating > 0
      ? initialRating
      : 0
  );
  const [selectedTags, setSelectedTags] = useState<string[]>(() =>
    Array.isArray(initialTags) ? [...initialTags] : []
  );
  const [isDirty, setIsDirty] = useState(false);
  const [gatewayLocalIp, setGatewayLocalIp] = useState<string>(() => decaid.getGatewayLocalIp());
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string>("");
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [canvasSize, setCanvasSize] = useState({ width: 760, height: 150 });
  const copyTimerRef = useRef<number | null>(null);
  const flushTimerRef = useRef<number | null>(null);
  const [cardDataUrl, setCardDataUrl] = useState<string>("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [openRulerKey, setOpenRulerKey] = useState<"tds" | "rating" | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(() =>
    autoCloseSeconds > 0 ? Math.round(autoCloseSeconds) : 0
  );
  const [autoClosePaused, setAutoClosePaused] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const modalScrollRef = useRef<HTMLDivElement | null>(null);
  const lastCanvasForceKeyRef = useRef("");
  const canvasRepaintTick = useCanvasRepaintSignal(canvasRef);
  const tdsAnchorRef = useRef<HTMLDivElement | null>(null);
  const ratingAnchorRef = useRef<HTMLDivElement | null>(null);
  const handleCloseRef = useRef<() => void>(() => {});

  useEffect(() => {
    setGatewayLocalIp(decaid.getGatewayLocalIp());
    return decaid.addDeviceListener(() => {
      setGatewayLocalIp(decaid.getGatewayLocalIp());
    });
  }, []);

  useEffect(() => {
    setTds(typeof initialTds === "number" && Number.isFinite(initialTds) && initialTds > 0 ? initialTds : 0);
    setRating(
      typeof initialRating === "number" && Number.isFinite(initialRating) && initialRating > 0
        ? initialRating
        : 0
    );
    setSelectedTags(Array.isArray(initialTags) ? [...initialTags] : []);
    setIsDirty(false);
    setCopied(false);
    setCopyError(null);
  }, [shotId, shotTimestamp]);

  const finalPoint = history.length > 0 ? history[history.length - 1] : null;
  const extractionTime = finalPoint ? finalPoint.timeSeconds : 0;
  const finalYield = finalPoint ? finalPoint.weight : 0;

  const peakPressure = history.reduce((max, pt) => Math.max(max, pt.pressure), 0);
  const avgFlow =
    history.length > 0
      ? history.reduce((sum, pt) => sum + pt.flow, 0) / history.length
      : 0;

  const effectiveRefConfig = refAlertConfig || DEFAULT_REF_ALERT_CONFIG;
  const refResolution = useMemo(
    () =>
      resolveReferenceShots(allShots, bean?.name, profileTitle, {
        excludeShotId: shotId,
        registry: pinnedRefRegistry,
        maxRefs: effectiveRefConfig.maxRefs,
      }),
    [allShots, bean?.name, profileTitle, shotId, pinnedRefRegistry, effectiveRefConfig.maxRefs]
  );
  const refEnvelope = useMemo(
    () =>
      buildReferenceEnvelope(refResolution.refShots, history, {
        key: refResolution.key,
        mode: refResolution.mode,
      }),
    [refResolution, history]
  );
  const refDeviationAlerts: ReferenceDeviationAlert[] = useMemo(() => {
    if (!effectiveRefConfig.enabled || history.length < 5) return [];
    return detectReferenceDeviations(history, refEnvelope, effectiveRefConfig);
  }, [effectiveRefConfig, history, refEnvelope]);
  const showStaticTunnel = useMemo(
    () => shouldRenderReferenceTunnel(refEnvelope, effectiveRefConfig, "static"),
    [refEnvelope, effectiveRefConfig]
  );

  const isPinnedInRefs = useMemo(() => {
    if (!shotId || !refResolution.key) return false;
    const entry = pinnedRefRegistry?.[refResolution.key];
    return Boolean(entry?.mode === "pinned" && entry.shotIds.includes(shotId));
  }, [shotId, refResolution.key, pinnedRefRegistry]);

  const handleTogglePinCurrentShot = () => {
    if (!shotId || !refResolution.key || !onUpdatePinnedRefRegistry) return;
    const current = pinnedRefRegistry?.[refResolution.key];
    const baseIds =
      current?.mode === "pinned"
        ? [...current.shotIds]
        : refResolution.refShots.map((s) => s.id);
    const nextIds = isPinnedInRefs
      ? baseIds.filter((id) => id !== shotId)
      : [shotId, ...baseIds.filter((id) => id !== shotId)].slice(0, 3);
    const nextReg: PinnedReferenceRegistry = { ...(pinnedRefRegistry || {}) };
    if (nextIds.length === 0) delete nextReg[refResolution.key];
    else nextReg[refResolution.key] = { mode: "pinned", shotIds: nextIds, updatedAt: Date.now() };
    onUpdatePinnedRefRegistry(nextReg);
  };

  const summaryTriggers = useMemo(
    () =>
      history.length < 2
        ? []
        : extractStepTriggerProgression(history, profileSteps, {
            targetYield: targetYield ?? finalYield,
          }),
    [history, profileSteps, targetYield, finalYield]
  );

  const summaryMaxSeconds = Math.max(30, extractionTime + 1);
  const summaryMaxPressureAxis = Math.max(
    9,
    Math.ceil(
      history.reduce(
        (max, pt) =>
          Math.max(
            max,
            Number.isFinite(Number(pt?.pressure)) ? Number(pt.pressure) : 0,
            Number.isFinite(Number(pt?.targetPressure)) ? Number(pt.targetPressure) : 0
          ),
        peakPressure || 0
      )
    )
  );

  // Instant EY% Calculator: EY% = (Yield * TDS) / Dose
  const calculatedEy = dose > 0 && tds > 0 ? ((finalYield * tds) / dose).toFixed(2) : "—";

  const shotCardFilename = useMemo(
    () => buildShotCardFilename(bean?.name || "shot", shotTimestamp ?? Date.now()),
    [bean?.name, shotTimestamp]
  );

  const handleClose = () => {
    if (flushTimerRef.current !== null) {
      window.clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }
    if (onUpdateShot && isDirty) {
      onUpdateShot({
        tds,
        ey: parseFloat(calculatedEy) || 0,
        rating,
        tags: selectedTags,
      });
      setIsDirty(false);
    }
    onClose();
  };
  handleCloseRef.current = handleClose;

  const pauseAutoClose = () => {
    if (autoCloseSeconds > 0 && !autoClosePaused) {
      setAutoClosePaused(true);
    }
  };

  useEffect(() => {
    setRemainingSeconds(autoCloseSeconds > 0 ? Math.round(autoCloseSeconds) : 0);
    setAutoClosePaused(false);
  }, [autoCloseSeconds, shotId, shotTimestamp]);

  useEffect(() => {
    if (autoCloseSeconds <= 0 || autoClosePaused) return;
    let closeTimeout: number | null = null;
    const interval = window.setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          window.clearInterval(interval);
          closeTimeout = window.setTimeout(() => handleCloseRef.current(), 0);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => {
      window.clearInterval(interval);
      if (closeTimeout !== null) window.clearTimeout(closeTimeout);
    };
  }, [autoCloseSeconds, autoClosePaused, shotId, shotTimestamp]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        handleCloseRef.current();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Debounce-flush sensory edits so QR scans, Golden toggle & sudden GHC starts never lose them
  useEffect(() => {
    if (!onUpdateShot || !isDirty) return;
    if (flushTimerRef.current !== null) {
      window.clearTimeout(flushTimerRef.current);
    }
    flushTimerRef.current = window.setTimeout(() => {
      flushTimerRef.current = null;
      onUpdateShot({
        tds,
        ey: parseFloat(calculatedEy) || 0,
        rating,
        tags: selectedTags,
      });
      setIsDirty(false);
    }, 400);
    return () => {
      if (flushTimerRef.current !== null) {
        window.clearTimeout(flushTimerRef.current);
        flushTimerRef.current = null;
      }
    };
  }, [isDirty, tds, rating, selectedTags, calculatedEy, onUpdateShot]);

  // Observe preview canvas resize for crisp DPR rendering & trigger rail width
  useEffect(() => {
    const el = canvasRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect;
      if (r && r.width > 0 && r.height > 0) {
        setCanvasSize({ width: r.width, height: r.height });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
    };
  }, []);

  const toggleTag = (tag: string) => {
    setIsDirty(true);
    if (selectedTags.includes(tag)) {
      setSelectedTags(selectedTags.filter((t) => t !== tag));
    } else {
      setSelectedTags([...selectedTags, tag]);
    }
  };

  // Render completed shot telemetry graph on canvas (max 9 bar)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || history.length < 2) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width <= 0 || height <= 0) return;
    const dpr = window.devicePixelRatio || 1;
    const targetW = Math.round(width * dpr);
    const targetH = Math.round(height * dpr);
    const forceKey = `${theme}:${canvasRepaintTick}`;
    if (
      canvas.width !== targetW ||
      canvas.height !== targetH ||
      lastCanvasForceKeyRef.current !== forceKey
    ) {
      canvas.width = targetW;
      canvas.height = targetH;
      lastCanvasForceKeyRef.current = forceKey;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.clearRect(0, 0, width, height);

    const pal = getCanvasThemePalette(theme);

    // Subtle grid
    ctx.fillStyle = pal.plotBg;
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = pal.gridMinor;
    ctx.lineWidth = 1;
    for (let i = 0; i <= 3; i++) {
      const y = (height / 3) * i;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    const maxSeconds = Math.max(30, extractionTime + 1);
    const maxWeight = Math.max(45, finalYield * 1.15);
    const maxPressureAxis = Math.max(
      9,
      Math.ceil(
        history.reduce(
          (max, pt) =>
            Math.max(
              max,
              Number.isFinite(Number(pt?.pressure)) ? Number(pt.pressure) : 0,
              Number.isFinite(Number(pt?.targetPressure)) ? Number(pt.targetPressure) : 0
            ),
          peakPressure || 0
        )
      )
    );

    const getX = (t: number) => (t / maxSeconds) * width;
    const getYPressure = (p: number) => height - (p / maxPressureAxis) * height; // Dynamic >= 9 bar scale
    const getYFlow = (f: number) => height - (f / 8) * height;      // 0-8 ml/s
    const getYWeight = (w: number) => height - (w / maxWeight) * height;

    // Highlight selected step trigger span
    if (selectedTrigger) {
      const sx = getX(selectedTrigger.startTime);
      const ex = getX(selectedTrigger.endTime);
      if (ex > sx) {
        ctx.save();
        ctx.fillStyle = getTriggerMetricColors(selectedTrigger.metric, theme).bg;
        ctx.fillRect(sx, 0, ex - sx, height);
        ctx.restore();
      }
    }

    // Bollinger Guardrail Tunnel + Optional Faint Reference Curves
    if (refEnvelope && (showRefOverlay || showStaticTunnel)) {
      drawReferenceEnvelopeOnCanvas(ctx, refEnvelope, {
        config: effectiveRefConfig,
        getX,
        getYPressure,
        getYFlow,
        getYWeight,
        showPressure: true,
        showFlow: true,
        showWeightFlow: true,
        showWeight: true,
        showTunnel: showStaticTunnel || showRefOverlay,
        showRefCurves: showRefOverlay,
        theme,
        padLeft: 0,
        padTop: 0,
        plotW: width,
        plotH: height,
        activeAlert: showRefOverlay ? activeRefAlert : null,
      });
    }

    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = pal.targetPressure;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    history.forEach((pt, idx) => {
      const x = getX(pt.timeSeconds);
      const y = getYPressure(pt.targetPressure);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.restore();

    // Pressure curve
    ctx.strokeStyle = pal.pressure;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    history.forEach((pt, idx) => {
      const x = getX(pt.timeSeconds);
      const y = getYPressure(pt.pressure);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Flow curve
    ctx.strokeStyle = pal.waterFlow;
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    history.forEach((pt, idx) => {
      const x = getX(pt.timeSeconds);
      const y = getYFlow(pt.flow);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Weight Flow curve
    ctx.strokeStyle = pal.weightFlow;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    history.forEach((pt, idx) => {
      const x = getX(pt.timeSeconds);
      const y = getYFlow(pt.weightFlow);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Weight accumulation curve
    ctx.strokeStyle = pal.weight;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    history.forEach((pt, idx) => {
      const x = getX(pt.timeSeconds);
      const y = getYWeight(pt.weight);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }, [history, extractionTime, finalYield, theme, showRefOverlay, showStaticTunnel, effectiveRefConfig, refEnvelope, activeRefAlert, selectedTrigger, canvasSize, canvasRepaintTick]);

  // Generate the 1200x675 Card and Scannable QR Code pointing directly to latest_shot.png
  useEffect(() => {
    let isCancelled = false;

    async function initCardAndQr() {
      setIsGenerating(true);
      try {
        // 1. Resolve network host IP from Decaid /api/v1/info -> mobile shot card PNG view
        const gwIp = gatewayLocalIp;
        const port =
          window.location.port ||
          (window.location.protocol === "https:"
            ? "443"
            : window.location.protocol === "http:"
            ? "80"
            : gwIp
            ? String(decaid.getPort())
            : "3000");

        const visibility = loadGraphVisibility();
        const channelSensitivity = loadChannelSensitivity();

        const resolvedCustomerName =
          (customerId ? customers.find((c) => c.id === customerId)?.fullName : undefined) ?? customerName ?? undefined;

        const directPngUrl = buildShotCardShareUrl({
          hostIp: gwIp,
          protocol: window.location.protocol,
          fallbackHostname: window.location.hostname,
          webPort: port,
          gatewayPort: decaid.getPort(),
          shotId: shotId || decaid.getLatestShotId(),
          visibility,
          channelSensitivity,
          theme,
          pngConfig,
          baristaName: baristaName || undefined,
          baristaAvatarPresetId: baristaAvatarPresetId ?? undefined,
          customerName: resolvedCustomerName,
        });
        if (isCancelled) return;
        setDownloadUrl(directPngUrl);

        // 2. Render high-res shot card PNG DataURL & Blob directly in browser
        const { dataUrl } = await generateShotCardBlob({
          bean,
          history,
          dose,
          finalYield,
          extractionTime,
          peakPressure,
          avgFlow,
          tds,
          eyPercentage: calculatedEy,
          rating,
          tags: selectedTags,
          profileTitle,
          profileSteps,
          targetYield: targetYield ?? finalYield,
          shotTimestamp,
          grinderSummary,
          visibility,
          channelSensitivity,
          theme,
          pngConfig,
          baristaName: baristaName || undefined,
          baristaAvatarDataUrl: baristaAvatarDataUrl || undefined,
          customerName: resolvedCustomerName,
        });
        if (!isCancelled) {
          setCardDataUrl(dataUrl);
        }

        // 3. Generate high-contrast scannable QR Code PNG DataURL (ECC "L" keeps modules larger & easier to scan)
        const qrUrl = await QRCode.toDataURL(directPngUrl, {
          margin: 2,
          width: 400,
          errorCorrectionLevel: "L",
          color: {
            dark: "#000000",
            light: "#ffffff",
          },
        });

        if (!isCancelled) {
          setQrDataUrl(qrUrl);
        }
      } catch (err) {
        console.error("Could not generate QR card:", err);
      } finally {
        if (!isCancelled) {
          setIsGenerating(false);
        }
      }
    }

    const debounceTimer = setTimeout(() => {
      void initCardAndQr();
    }, 220);

    return () => {
      isCancelled = true;
      clearTimeout(debounceTimer);
    };
  }, [
    bean,
    history,
    dose,
    finalYield,
    extractionTime,
    peakPressure,
    avgFlow,
    tds,
    calculatedEy,
    rating,
    selectedTags,
    gatewayLocalIp,
    profileTitle,
    profileSteps,
    shotTimestamp,
    grinderSummary,
    shotId,
    theme,
    pngConfig,
    baristaName,
    baristaAvatarDataUrl,
    baristaAvatarPresetId,
    customerName,
    customerId,
    customers,
  ]);

  const handleDownloadDirectly = () => {
    if (!cardDataUrl) return;
    downloadDataUrl(cardDataUrl, shotCardFilename);
  };

  const handleCopyLink = async () => {
    if (!downloadUrl) return;
    const ok = await copyTextToClipboard(downloadUrl);
    if (!ok) {
      setCopied(false);
      setCopyError("Clipboard blocked — select link to copy");
      return;
    }
    setCopyError(null);
    setCopied(true);
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => {
      copyTimerRef.current = null;
      setCopied(false);
    }, 2000);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 select-none"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="relative max-w-[96vw]">
      <div
        ref={modalScrollRef}
        data-ref-popover-bounds="true"
        className="relative overflow-hidden w-[900px] max-w-[96vw] max-h-[94vh] overflow-y-auto rounded-3xl bg-decent-surface border border-decent-border shadow-2xl p-5 flex flex-col justify-between"
        onPointerDown={pauseAutoClose}
        onKeyDown={pauseAutoClose}
      >
        {autoCloseSeconds > 0 && !autoClosePaused && remainingSeconds > 0 && (
          <div
            aria-hidden="true"
            className="absolute top-0 left-0 right-0 h-1 bg-slate-800/50 overflow-hidden"
          >
            <div
              className="h-full bg-amber-400/80 transition-[width] duration-1000 ease-linear"
              style={{
                width: `${Math.max(0, Math.min(100, (remainingSeconds / autoCloseSeconds) * 100))}%`,
              }}
            />
          </div>
        )}
        {/* Top Section: Header + Core Metrics (Left) & Large Scannable QR (Top-Right) */}
        <div className="flex flex-col sm:flex-row items-stretch justify-between gap-3.5 border-b border-decent-border/60 pb-3">
          <div className="flex-1 min-w-0 flex flex-col justify-between gap-2.5">
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <span className="text-xs uppercase font-semibold text-emerald-400 tracking-wider">
                  Extraction Complete
                </span>
                <h2 className="text-xl font-bold text-white mt-0.5 truncate">
                  {bean?.name || "Espresso Extraction"} {bean?.roaster && <span className="text-decent-muted font-normal">· {bean.roaster}</span>}
                </h2>
                {(baristaName || customerName || customers.length > 0) && (
                  <div className="flex items-center flex-wrap gap-2 mt-1.5">
                    {baristaName && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-[10px] font-semibold text-amber-300">
                        Barista: {baristaName}
                      </span>
                    )}
                    {(customerName || (customers.length > 0 && onCustomerChange)) && (
                      <div className="flex items-center space-x-1.5 text-[10px]">
                        <span className="text-decent-muted">Served to:</span>
                        {onCustomerChange && customers.length > 0 ? (
                          <select
                            value={customerId || ""}
                            onChange={(e) => onCustomerChange(e.target.value || null)}
                            className="bg-decent-dark border border-cyan-500/40 rounded-full px-2 py-0.5 text-[10px] font-semibold text-cyan-300 focus:outline-none cursor-pointer"
                          >
                            <option value="">Self / Walk-in</option>
                            {customers.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.fullName}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 font-semibold">
                            {customerName}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
              <button
                type="button"
                data-testid="post-shot-done-btn"
                onClick={handleClose}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-bold text-xs flex items-center space-x-1.5 transition-all shadow-md active:scale-95 cursor-pointer shrink-0"
              >
                <span>
                  {autoCloseSeconds > 0 && !autoClosePaused && remainingSeconds > 0
                    ? `Done / Next Shot (${remainingSeconds}s)`
                    : "Done / Next Shot"}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            {/* Core Metrics Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="p-2.5 rounded-2xl bg-decent-dark border border-decent-border/60 flex flex-col items-center">
                <span className="text-[10px] text-decent-muted uppercase">Extraction Time</span>
                <span className="text-xl font-bold font-mono text-white mt-0.5">
                  {extractionTime.toFixed(1)}<span className="text-xs font-normal text-decent-muted">s</span>
                </span>
              </div>

              <div className="p-2.5 rounded-2xl bg-decent-dark border border-decent-border/60 flex flex-col items-center">
                <span className="text-[10px] text-decent-muted uppercase">Final Yield</span>
                <span className="text-xl font-bold font-mono text-amber-400 mt-0.5">
                  {finalYield.toFixed(1)}<span className="text-xs font-normal text-decent-muted">g</span>
                </span>
                <span className="text-[10px] text-decent-muted font-mono">
                  1:{(finalYield / (dose || 18)).toFixed(1)} ratio
                </span>
              </div>

              <div className="p-2.5 rounded-2xl bg-decent-dark border border-decent-border/60 flex flex-col items-center">
                <span className="text-[10px] text-decent-muted uppercase">Peak Pressure</span>
                <span className="text-xl font-bold font-mono text-emerald-400 mt-0.5">
                  {peakPressure.toFixed(1)}<span className="text-xs font-normal text-decent-muted">bar</span>
                </span>
              </div>

              <div className="p-2.5 rounded-2xl bg-decent-dark border border-decent-border/60 flex flex-col items-center">
                <span className="text-[10px] text-decent-muted uppercase">Avg Flow</span>
                <span className="text-xl font-bold font-mono text-sky-400 mt-0.5">
                  {avgFlow.toFixed(1)}<span className="text-xs font-normal text-decent-muted">ml/s</span>
                </span>
              </div>
            </div>
          </div>

          {/* Large Top-Right Scannable QR Code */}
          <div className="shrink-0 sm:w-[232px] rounded-2xl bg-decent-dark/90 border border-decent-border/70 p-2.5 flex flex-col items-center justify-center gap-1.5">
            <div className="w-[200px] h-[200px] bg-white p-2.5 rounded-xl shadow-lg flex items-center justify-center shrink-0">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="Scan to download shot card"
                  style={{ imageRendering: "pixelated" }}
                  className="w-full h-full block"
                />
              ) : (
                <div className="text-[10px] text-gray-500 font-mono text-center">
                  {isGenerating ? "Generating..." : "QR Ready"}
                </div>
              )}
            </div>
            <div className="flex items-center space-x-1 text-[10.5px] font-bold text-white">
              <Smartphone className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Scan for Shot PNG</span>
            </div>
          </div>
        </div>

        {/* Completed Shot Telemetry Curve Graph (0-9 bar) */}
        <div className="w-full my-1.5 rounded-2xl overflow-hidden border border-decent-border/60 bg-decent-dark/90 shadow-md">
          <div className="flex items-center justify-between px-3 py-1.5 border-b border-decent-border/40 text-[10px] font-mono">
          <div className="flex items-center space-x-3 flex-wrap">
            <div className="flex items-center space-x-3">
              <span className="text-emerald-400 font-semibold">● Pressure (0-9 bar)</span>
              <span className="text-sky-400 font-semibold">● Water Flow (ml/s)</span>
              <span className="text-amber-500 font-semibold">● Weight Flow (g/s)</span>
              <span className="text-purple-400 font-semibold">● Weight (g)</span>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {shotId && onUpdatePinnedRefRegistry && refResolution.key && (
              <button
                type="button"
                onClick={handleTogglePinCurrentShot}
                className={`px-2 py-0.5 rounded-md border text-[9.5px] font-bold flex items-center gap-1 cursor-pointer ${
                  isPinnedInRefs
                    ? "bg-cyan-500/25 border-cyan-400 text-cyan-300"
                    : "bg-decent-surface border-decent-border text-decent-muted hover:text-cyan-300"
                }`}
                title="Pin or unpin this shot in the (Bean + Profile) Reference Set"
              >
                <Layers className="w-2.5 h-2.5" />
                <span>{isPinnedInRefs ? "Pinned Ref" : "Pin to Refs"}</span>
              </button>
            )}
            {allShots.length > 0 && bean?.name && profileTitle && (
              <RefPillAndPopover
                resolution={refResolution}
                alertCount={refDeviationAlerts.length}
                showOverlay={showRefOverlay}
                onToggleOverlay={() => setShowRefOverlay((v) => !v)}
                config={effectiveRefConfig}
                onUpdateConfig={onUpdateRefAlertConfig}
                registry={pinnedRefRegistry || {}}
                onUpdateRegistry={onUpdatePinnedRefRegistry}
                currentShotId={shotId}
                onOpenInComparator={onOpenInComparator}
                beanName={bean.name}
                profileTitle={profileTitle}
                theme={theme}
              />
            )}
          </div>
          </div>
          {showRefOverlay && refResolution.refShots.length > 0 && (
            <div className="px-2 py-1 border-b border-decent-border/40">
              <RefOverlayDiagnosticBar
                refShots={refResolution.refShots}
                activeAlert={activeRefAlert}
                alignmentShiftActive={refEnvelope?.alignmentShiftActive}
                currentShotId={shotId}
                onOpenInComparator={onOpenInComparator}
                onClose={() => {
                  setShowRefOverlay(false);
                  setActiveRefAlert(null);
                }}
                theme={theme}
              />
            </div>
          )}
          <div className="w-full h-28 relative">
            <canvas ref={canvasRef} className="w-full h-full block" />
            {refDeviationAlerts.length > 0 && (
              <FloatingDeviationBadges
                alerts={refDeviationAlerts}
                interactive={true}
                activeAlertId={showRefOverlay ? activeRefAlert?.id : null}
                theme={theme}
                onSelectAlert={(alert) => {
                  if (showRefOverlay && activeRefAlert?.id === alert.id) {
                    setShowRefOverlay(false);
                    setActiveRefAlert(null);
                  } else {
                    setActiveRefAlert(alert);
                    setShowRefOverlay(true);
                  }
                }}
                getLeftPct={(t) => (t / summaryMaxSeconds) * 100}
                getTopPct={(alert) =>
                  alert.metric === "pressure"
                    ? (1 - alert.value / summaryMaxPressureAxis) * 100
                    : (1 - alert.value / 8) * 100
                }
              />
            )}
          </div>
          {summaryTriggers.length > 0 && (
            <StepTriggerProgressionRail
              triggers={summaryTriggers}
              maxSeconds={summaryMaxSeconds}
              padLeftPx={0}
              padRightPx={0}
              containerWidthPx={Math.max(240, Math.round(canvasSize.width))}
              selectedTriggerId={selectedTrigger?.id ?? null}
              onSelectTrigger={setSelectedTrigger}
              theme={theme}
            />
          )}
        </div>

        {/* EY% Calculator & Dial-in Rating */}
        <div className="grid grid-cols-2 gap-3 p-3 rounded-2xl bg-decent-card border border-decent-border/60 my-2">
          {/* Instant EY% Calculator */}
          <div className="flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-cyan-400 uppercase">
                  Extraction Yield (EY%)
                </span>
                <span className="font-mono font-bold text-base text-white">
                  {calculatedEy === "—" ? "—" : `${calculatedEy}%`}
                </span>
              </div>
              <p className="text-[10px] text-decent-muted mt-0.5">
                Calculated as (Yield × TDS%) / Dose ({dose}g)
              </p>
            </div>

            <div ref={tdsAnchorRef} className="mt-2">
              <div className="flex items-center space-x-2">
                <span className="text-xs font-mono text-decent-muted">TDS:</span>
                <input
                  type="range"
                  min="0"
                  max="15.0"
                  step="0.1"
                  value={tds}
                  onChange={(e) => {
                    setTds(parseFloat(e.target.value));
                    setIsDirty(true);
                  }}
                  className="flex-1 accent-cyan-400 h-1.5 rounded bg-decent-dark cursor-pointer"
                />
                <button
                  type="button"
                  onClick={() => setOpenRulerKey((k) => (k === "tds" ? null : "tds"))}
                  className="text-xs font-mono font-bold text-white hover:text-cyan-300 w-14 text-right cursor-pointer flex items-center justify-end gap-0.5"
                  title="Open precision TDS ruler"
                >
                  <span>{tds > 0 ? `${tds.toFixed(1)}%` : "—"}</span>
                  <span className="text-[9px] text-cyan-400">▾</span>
                </button>
              </div>
              {openRulerKey === "tds" && (
                <TactileRulerSlider
                  label="TDS"
                  unit="%"
                  value={tds}
                  min={0}
                  max={15.0}
                  step={0.1}
                  majorStep={0.5}
                  decimals={1}
                  accentColor="cyan"
                  theme={theme}
                  anchorRef={tdsAnchorRef}
                  presets={[8.0, 9.0, 10.0, 11.0].map((v) => ({ label: `${v.toFixed(1)}%`, value: v }))}
                  onChange={(next) => {
                    setTds(next);
                    setIsDirty(true);
                  }}
                  onClose={() => setOpenRulerKey(null)}
                />
              )}
            </div>
          </div>

          {/* Quick Rating & Sensory */}
          <div className="flex flex-col justify-between border-l border-decent-border/40 pl-3">
            <div ref={ratingAnchorRef}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-amber-400 uppercase">
                  Shot Rating
                </span>
                <button
                  type="button"
                  onClick={() => setOpenRulerKey((k) => (k === "rating" ? null : "rating"))}
                  className="flex items-center space-x-1 text-amber-400 cursor-pointer hover:opacity-90"
                  title="Open precision rating ruler"
                >
                  <Star className="w-3.5 h-3.5 fill-amber-400" />
                  <span className="font-mono font-bold text-sm text-white">
                    {rating > 0 ? rating.toFixed(1) : "—"}
                  </span>
                  <span className="text-[9px] font-mono">▾</span>
                </button>
              </div>
              <input
                type="range"
                min="0.0"
                max="10.0"
                step="0.5"
                value={rating}
                onChange={(e) => {
                  setRating(parseFloat(e.target.value));
                  setIsDirty(true);
                }}
                className="w-full accent-amber-400 h-1.5 rounded bg-decent-dark mt-1.5 cursor-pointer"
              />
              {openRulerKey === "rating" && (
                <TactileRulerSlider
                  label="Rating"
                  value={rating}
                  min={0}
                  max={10.0}
                  step={0.5}
                  majorStep={1.0}
                  decimals={1}
                  accentColor="amber"
                  theme={theme}
                  anchorRef={ratingAnchorRef}
                  presets={[6.0, 7.5, 8.5, 9.5].map((v) => ({ label: v.toFixed(1), value: v }))}
                  onChange={(next) => {
                    setRating(next);
                    setIsDirty(true);
                  }}
                  onClose={() => setOpenRulerKey(null)}
                />
              )}
            </div>

            {/* Sensory Chips */}
            <div className="flex flex-wrap gap-1 mt-1.5">
              {["Sweet", "Bright", "Balanced", "Fruit", "Floral", "Chocolate", "Channeled"].map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleTag(tag)}
                  className={`text-[9.5px] font-semibold px-2 py-0.5 rounded-full border transition-all cursor-pointer ${
                    selectedTags.includes(tag)
                      ? "bg-amber-500/30 text-amber-300 border-amber-400"
                      : "bg-decent-dark text-decent-muted border-decent-border"
                  }`}
                >
                  {tag}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Direct Mobile QR Scan & Download Card Section */}
        {(() => {
          const stepSummaries = inferStepExitReasons(history, profileSteps as any);
          if (stepSummaries.length === 0) return null;
          return (
            <div className="flex flex-wrap items-center gap-1.5 my-1">
              {stepSummaries.slice(0, 6).map((s) => (
                <span
                  key={`${s.frameIndex}-${s.startTime}`}
                  title={`${s.name}: ${s.startTime.toFixed(1)}s → ${s.endTime.toFixed(1)}s (${s.durationSeconds.toFixed(1)}s)`}
                  className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${
                    s.exitKind === "exit_condition"
                      ? "bg-amber-500/15 border-amber-500/40 text-amber-300"
                      : s.exitKind === "weight" || s.exitKind === "volume"
                      ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                      : "bg-slate-800/80 border-slate-700 text-slate-300"
                  }`}
                >
                  {s.name}: {s.exitReason}
                </span>
              ))}
              {onToggleGoldenShot && (
                <button
                  type="button"
                  onClick={() => onToggleGoldenShot(!isGoldenShot)}
                  className={`ml-auto inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold border transition-all cursor-pointer ${
                    isGoldenShot
                      ? "bg-amber-500/30 border-amber-400 text-amber-200 shadow-sm"
                      : "bg-slate-900 border-slate-700 text-slate-300 hover:border-amber-400/60 hover:text-amber-300"
                  }`}
                  title="Mark as Golden Shot benchmark for live ghost overlay and first-drop comparison"
                >
                  <Star className={`w-3 h-3 ${isGoldenShot ? "fill-amber-400 text-amber-400" : ""}`} />
                  <span>{isGoldenShot ? "Golden Shot ★" : "Mark Golden"}</span>
                </button>
              )}
            </div>
          );
        })()}

        <div className="p-2.5 px-3.5 rounded-2xl bg-decent-dark/90 border border-decent-border/70 flex flex-wrap items-center justify-between gap-2 mt-1">
          <div className="flex flex-col min-w-0 flex-1">
            <div className="flex items-center space-x-2">
              <input
                type="text"
                readOnly
                value={downloadUrl || "/latest_shot.png"}
                onFocus={(e) => e.currentTarget.select()}
                aria-label="Shot card download link"
                className="font-mono text-[10px] text-sky-400 bg-transparent border border-decent-border/50 rounded px-2 py-1 flex-1 min-w-[180px] max-w-[420px] select-text cursor-text focus:outline-none focus:border-sky-400"
              />
              <button
                type="button"
                onClick={() => void handleCopyLink()}
                className="px-2 py-1 rounded bg-decent-card border border-decent-border text-decent-muted hover:text-white text-[10px] flex items-center space-x-1 cursor-pointer shrink-0"
                title="Copy direct PNG link"
              >
                {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? "Copied" : "Copy"}</span>
              </button>
            </div>
            {copyError && (
              <div className="text-[10px] text-amber-300 mt-1">{copyError}</div>
            )}
          </div>

          {/* Desktop / Tablet Direct Download Button */}
          <div className="flex items-center space-x-2.5 shrink-0">
            <span className="text-[9.5px] text-decent-muted font-mono hidden sm:inline">
              {shotCardFilename} (1200×675)
            </span>
            <button
              type="button"
              onClick={handleDownloadDirectly}
              className="px-3.5 py-2 rounded-xl bg-decent-card hover:bg-slate-800 border border-decent-border text-white font-semibold text-xs flex items-center space-x-2 transition-all shadow-sm active:scale-95 cursor-pointer"
            >
              <Download className="w-4 h-4 text-sky-400" />
              <span>Download PNG</span>
            </button>
          </div>
        </div>
      </div>
      <ScrollHintOverlay scrollRef={modalScrollRef} theme={theme} />
      </div>
    </div>
  );
};

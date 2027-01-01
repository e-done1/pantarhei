import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useCanvasRepaintSignal } from "../hooks/useCanvasRepaintSignal.ts";
import { SETTINGS_HYDRATED_EVENT, SETTINGS_DIRTY_EVENT } from "../services/settingsPersistence.ts";
import type { MachineSnapshot, TelemetryPoint } from "../services/telemetrySimulator.ts";
import { decaid } from "../services/decaidConnection.ts";
import { buildShotCardShareUrl } from "../services/shotCardShare.ts";
import type { PantaBean } from "../types/bean.ts";
import type { PngCardConfig } from "../types/pngCardConfig.ts";
import QRCode from "qrcode";
import {
  extractStepMarkers,
  calculateStepLayout,
  drawStepTransitionLines,
  drawStepBadges,
  type StepMarker,
} from "../utils/stepMarkers.ts";
import {
  extractStepTriggerProgression,
  getTriggerMetricColors,
  loadShowStepTriggers,
  saveShowStepTriggers,
  type StepTriggerEvent,
} from "../utils/stepTriggers.ts";
import { StepTriggerProgressionRail } from "./StepTriggerProgressionRail.tsx";
import { getCanvasThemePalette, type AppTheme } from "../utils/themePalette.ts";
import {
  getWaterLevelSeverity,
  formatWaterLevelLabel,
  loadWaterDisplayUnit,
  saveWaterDisplayUnit,
  nextWaterDisplayUnit,
  loadWaterRefillPrefs,
  type WaterDisplayUnit,
  type WaterRefillPrefs,
} from "../utils/waterLevel.ts";
import type { ProfileStep } from "../types/profile.ts";
import { resolveEffectiveSteamHeaterEnabled, type SteamTabConfig } from "../types/cockpitTabs.ts";
import {
  buildExpectedProfileCurve,
  extractLiveTargetSegments,
} from "../utils/profileTargetCurve.ts";
import {
  computeDRdtSeries,
  detectChannelingEvents,
  loadGraphVisibility,
  saveGraphVisibility,
  loadChannelSensitivity,
  saveChannelSensitivity,
  type GraphSeriesVisibility,
  type ChannelSensitivity,
  type DerivativePoint,
  type ChannelingEvent,
} from "../utils/graphAnalytics.ts";
export type { ChannelingEvent, ChannelSensitivity, DerivativePoint };
import type { ShotRecord } from "../types/shot.ts";
import {
  DEFAULT_REF_ALERT_CONFIG,
  buildReferenceEnvelope,
  computeRefPopoverPosition,
  detectReferenceDeviations,
  drawReferenceEnvelopeOnCanvas,
  resolveReferenceShots,
  shouldRenderReferenceTunnel,
  type PinnedReferenceRegistry,
  type RefPopoverLayout,
  type ReferenceAlertConfig,
  type ReferenceDeviationAlert,
} from "../utils/referenceEnvelope.ts";
import { findGoldenShot } from "../utils/shotComparison.ts";
import {
  FloatingDeviationBadges,
  RefOverlayDiagnosticBar,
  RefPillAndPopover,
} from "./ReferenceOverlayControls.tsx";
import {
  Thermometer,
  Gauge,
  Sparkles,
  ArrowUpRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Smartphone,
  Layers,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Flame,
  History,
  Minus,
  Plus,
  Star,
  X,
} from "lucide-react";

interface CenterStatusPaneProps {
  machine: MachineSnapshot;
  lastShotSummary?: {
    id?: string;
    extractionTime: number;
    yieldGrams: number;
    peakPressure: number;
    eyPercentage?: number;
    dose?: number;
    avgFlow?: number;
  };
  lastShotBean?: PantaBean;
  lastShotProfileTitle?: string;
  lastShotProfileSteps?: ProfileStep[];
  lastShotHistory?: TelemetryPoint[];
  onOpenSummaryModal?: () => void;
  highContrastTelemetry?: boolean;
  theme?: AppTheme;
  pngConfig?: PngCardConfig;
  baristaName?: string | null;
  baristaAvatarPresetId?: number | null;
  customerName?: string | null;
  isLiveConnected?: boolean;
  allShots?: ShotRecord[];
  lastShotId?: string;
  refAlertConfig?: ReferenceAlertConfig;
  onUpdateRefAlertConfig?: (next: ReferenceAlertConfig) => void;
  pinnedRefRegistry?: PinnedReferenceRegistry;
  onUpdatePinnedRefRegistry?: (next: PinnedReferenceRegistry) => void;
  onOpenInComparator?: (shotIds: string[]) => void;
  isSimplicityMode?: boolean;
  footerControls?: React.ReactNode;
  onOpenWaterSettings?: () => void;
  steamConfig?: SteamTabConfig;
  onSteamConfigChange?: (config: SteamTabConfig) => void;
  onOpenSteamTab?: () => void;
  hasMilkContext?: boolean;
  onOpenHistory?: () => void;
}

type SeriesVisibility = GraphSeriesVisibility;

export const CenterStatusPane: React.FC<CenterStatusPaneProps> = ({
  machine,
  lastShotSummary,
  lastShotBean,
  lastShotProfileTitle,
  lastShotProfileSteps,
  lastShotHistory = [],
  onOpenSummaryModal,
  theme = "dark",
  pngConfig,
  baristaName,
  baristaAvatarPresetId,
  customerName,
  isLiveConnected = false,
  allShots = [],
  lastShotId,
  refAlertConfig,
  onUpdateRefAlertConfig,
  pinnedRefRegistry,
  onUpdatePinnedRefRegistry,
  onOpenInComparator,
  isSimplicityMode = false,
  footerControls,
  onOpenWaterSettings,
  steamConfig,
  onSteamConfigChange,
  onOpenSteamTab,
  hasMilkContext = false,
  onOpenHistory,
}) => {
  const [isSteamPopoverOpen, setIsSteamPopoverOpen] = useState(false);
  const [steamPopoverPos, setSteamPopoverPos] = useState<{ top: number; left: number }>({
    top: 96,
    left: 16,
  });
  const steamPillRef = useRef<HTMLButtonElement | null>(null);
  const isSteamInteractive = Boolean(onSteamConfigChange || onOpenSteamTab);
  const openOrToggleSteamPopover = () => {
    if (!isSteamInteractive) return;
    setIsSteamPopoverOpen((prev) => {
      if (!prev && steamPillRef.current && typeof window !== "undefined") {
        const rect = steamPillRef.current.getBoundingClientRect();
        setSteamPopoverPos({
          top: Math.round(rect.bottom + 8),
          left: Math.round(Math.max(12, Math.min(rect.left, window.innerWidth - 284))),
        });
      }
      return !prev;
    });
  };
  useEffect(() => {
    if (!isSteamPopoverOpen || typeof window === "undefined") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsSteamPopoverOpen(false);
    };
    const onResize = () => setIsSteamPopoverOpen(false);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onResize);
    };
  }, [isSteamPopoverOpen]);
  const [showRefOverlay, setShowRefOverlay] = useState(false);
  const [activeRefAlert, setActiveRefAlert] = useState<ReferenceDeviationAlert | null>(null);
  const [showGhostGolden, setShowGhostGolden] = useState(false);
  const [isNoGoldenPopoverOpen, setIsNoGoldenPopoverOpen] = useState(false);
  const [noGoldenLayout, setNoGoldenLayout] = useState<RefPopoverLayout | null>(null);
  const goldenBtnRef = useRef<HTMLButtonElement | null>(null);
  const noGoldenPopoverRef = useRef<HTMLDivElement | null>(null);

  const matchedGoldenShot = React.useMemo(
    () =>
      findGoldenShot(allShots, {
        beanId: lastShotBean?.id,
        beanName: lastShotBean?.name,
        profileTitle: lastShotProfileTitle,
      }),
    [allShots, lastShotBean?.id, lastShotBean?.name, lastShotProfileTitle]
  );

  useEffect(() => {
    if (matchedGoldenShot) {
      setIsNoGoldenPopoverOpen(false);
    } else {
      setShowGhostGolden(false);
    }
  }, [matchedGoldenShot]);

  const updateNoGoldenPosition = React.useCallback(() => {
    if (!goldenBtnRef.current || typeof window === "undefined") return;
    const buttonRect = goldenBtnRef.current.getBoundingClientRect();
    const boundsEl = goldenBtnRef.current.closest("[data-ref-popover-bounds]");
    const boundsRect = boundsEl ? boundsEl.getBoundingClientRect() : null;
    setNoGoldenLayout(
      computeRefPopoverPosition({
        buttonRect,
        boundsRect,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        preferredWidth: 288,
        padding: 10,
      })
    );
  }, []);

  useEffect(() => {
    if (!isNoGoldenPopoverOpen) return;
    updateNoGoldenPosition();
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (goldenBtnRef.current?.contains(target) || noGoldenPopoverRef.current?.contains(target)) {
        return;
      }
      setIsNoGoldenPopoverOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsNoGoldenPopoverOpen(false);
    };
    const onResizeOrScroll = () => updateNoGoldenPosition();
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResizeOrScroll);
    window.addEventListener("scroll", onResizeOrScroll, true);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResizeOrScroll);
      window.removeEventListener("scroll", onResizeOrScroll, true);
    };
  }, [isNoGoldenPopoverOpen, updateNoGoldenPosition]);
  const [showStepTriggers, setShowStepTriggers] = useState<boolean>(() => loadShowStepTriggers());
  const [selectedTrigger, setSelectedTrigger] = useState<StepTriggerEvent | null>(null);
  const [waterUnit, setWaterUnit] = useState<WaterDisplayUnit>(() => loadWaterDisplayUnit());
  const [waterRefillPrefs, setWaterRefillPrefs] = useState<WaterRefillPrefs>(() =>
    loadWaterRefillPrefs()
  );
  const isPlumbed = Boolean(machine.hasRefillKit);
  const waterSeverity = getWaterLevelSeverity({
    hasRefillKit: isPlumbed,
    waterLevelMm: machine.waterLevelMm,
    waterRefillLevelMm: machine.waterRefillLevelMm,
    waterLevelMl: machine.waterLevelMl,
    isLiveConnected,
    warnSoonEnabled: waterRefillPrefs.warnSoonEnabled,
    warnSoonMarginMl: waterRefillPrefs.warnSoonMarginMl,
  });
  const isWaterLow = waterSeverity === "low";
  const isWaterSoon = waterSeverity === "soon";
  const waterLabel = formatWaterLevelLabel({
    hasRefillKit: isPlumbed,
    waterLevelMm: machine.waterLevelMm,
    waterLevelMl: machine.waterLevelMl,
    isLiveConnected,
    unit: waterUnit,
  });
  const canCycleWaterUnit = !isPlumbed && waterLabel !== "--";
  const handleCycleWaterUnit = () => {
    if (!canCycleWaterUnit) return;
    setWaterUnit((prev) => {
      const next = nextWaterDisplayUnit(prev);
      saveWaterDisplayUnit(next);
      return next;
    });
  };
  const isSleepingOrOff =
    machine.state === "sleeping" ||
    machine.activity?.kind === "sleeping" ||
    machine.activity?.kind === "heaterOff";
  const graphCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastCanvasForceKeyRef = useRef("");
  const canvasRepaintTick = useCanvasRepaintSignal(graphCanvasRef);
  const [canvasSize, setCanvasSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });

  useEffect(() => {
    const canvas = graphCanvasRef.current;
    if (!canvas) return;
    const updateSize = () => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w > 0 && h > 0) {
        setCanvasSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
      }
    };
    updateSize();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(updateSize);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [canvasRepaintTick]);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [hoveredPoint, setHoveredPoint] = useState<TelemetryPoint | null>(null);

  // Non-numeric Channeling Sensitivity (Sensitive / Moderate / Low)
  const [channelSensitivity, setChannelSensitivity] = useState<ChannelSensitivity>(() =>
    loadChannelSensitivity()
  );

  const handleSensitivityChange = (newSens: ChannelSensitivity) => {
    setChannelSensitivity(newSens);
    saveChannelSensitivity(newSens);
  };

  // Toggleable series visibility (persisted so QR/PNG exports match selected lines)
  const [visibility, setVisibility] = useState<SeriesVisibility>(() =>
    loadGraphVisibility()
  );

  useEffect(() => {
    setVisibility(loadGraphVisibility());
    setChannelSensitivity(loadChannelSensitivity());
  }, [baristaName]);

  useEffect(() => {
    const onStorage = (ev: StorageEvent) => {
      if (!ev.key || ev.key.includes("graph_visibility")) {
        setVisibility(loadGraphVisibility());
      }
      if (!ev.key || ev.key.includes("channel_sensitivity")) {
        setChannelSensitivity(loadChannelSensitivity());
      }
      if (!ev.key || ev.key.includes("water_display_unit")) {
        setWaterUnit(loadWaterDisplayUnit());
      }
      if (!ev.key || ev.key.includes("water_refill_prefs")) {
        setWaterRefillPrefs(loadWaterRefillPrefs());
      }
    };
    const onHydrated = () => {
      setVisibility(loadGraphVisibility());
      setChannelSensitivity(loadChannelSensitivity());
      setShowStepTriggers(loadShowStepTriggers());
      setWaterUnit(loadWaterDisplayUnit());
      setWaterRefillPrefs(loadWaterRefillPrefs());
    };
    const onDirty = () => {
      setWaterRefillPrefs(loadWaterRefillPrefs());
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener(SETTINGS_HYDRATED_EVENT, onHydrated);
    window.addEventListener(SETTINGS_DIRTY_EVENT, onDirty);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(SETTINGS_HYDRATED_EVENT, onHydrated);
      window.removeEventListener(SETTINGS_DIRTY_EVENT, onDirty);
    };
  }, []);

  const toggleSeries = (key: keyof SeriesVisibility) => {
    setVisibility((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      saveGraphVisibility(next);
      return next;
    });
  };

  // First-order derivative of puck resistance (dR/dt) smoothed with backward differences
  const dRdtSeries: DerivativePoint[] = React.useMemo(
    () => computeDRdtSeries(lastShotHistory),
    [lastShotHistory]
  );

  // Automated Channeling Suspects Detection with Non-Numeric Sensitivity Profiles
  const channelingEvents: ChannelingEvent[] = React.useMemo(
    () => detectChannelingEvents(lastShotHistory, dRdtSeries, channelSensitivity),
    [lastShotHistory, dRdtSeries, channelSensitivity]
  );

  // Reference Envelope & percentage-based deviation alerts (shared per bean + profile)
  const effectiveRefConfig = refAlertConfig || DEFAULT_REF_ALERT_CONFIG;
  const effectiveLastShotId = lastShotId || lastShotSummary?.id;
  const refResolution = React.useMemo(
    () =>
      resolveReferenceShots(allShots, lastShotBean?.name, lastShotProfileTitle, {
        excludeShotId: effectiveLastShotId,
        registry: pinnedRefRegistry,
        maxRefs: effectiveRefConfig.maxRefs,
      }),
    [allShots, lastShotBean?.name, lastShotProfileTitle, effectiveLastShotId, pinnedRefRegistry, effectiveRefConfig.maxRefs]
  );
  const refEnvelope = React.useMemo(
    () =>
      buildReferenceEnvelope(refResolution.refShots, lastShotHistory, {
        key: refResolution.key,
        mode: refResolution.mode,
      }),
    [refResolution, lastShotHistory]
  );
  const refDeviationAlerts: ReferenceDeviationAlert[] = React.useMemo(() => {
    if (isSimplicityMode || !effectiveRefConfig.enabled || lastShotHistory.length < 5) return [];
    return detectReferenceDeviations(lastShotHistory, refEnvelope, effectiveRefConfig).filter((a) =>
      a.metric === "pressure" ? visibility.pressure : visibility.waterFlow
    );
  }, [isSimplicityMode, effectiveRefConfig, lastShotHistory, refEnvelope, visibility.pressure, visibility.waterFlow]);
  const showStaticTunnel = React.useMemo(
    () => !isSimplicityMode && shouldRenderReferenceTunnel(refEnvelope, effectiveRefConfig, "static"),
    [isSimplicityMode, refEnvelope, effectiveRefConfig]
  );

  // Reset active overlay alert when shot changes
  useEffect(() => {
    setActiveRefAlert(null);
    setShowRefOverlay(false);
    setSelectedTrigger(null);
  }, [effectiveLastShotId]);

  const stepTriggers = React.useMemo(
    () => {
      if (isSimplicityMode || lastShotHistory.length < 2) return [];
      const matchingShot = allShots.find((s) => s.id === effectiveLastShotId);
      return extractStepTriggerProgression(lastShotHistory, lastShotProfileSteps, {
        targetYield: matchingShot?.targetYield ?? lastShotSummary?.yieldGrams,
      });
    },
    [isSimplicityMode, lastShotHistory, lastShotProfileSteps, allShots, effectiveLastShotId, lastShotSummary?.yieldGrams]
  );

  const staticFinalTime =
    lastShotHistory.length > 0
      ? lastShotHistory[lastShotHistory.length - 1].timeSeconds
      : lastShotSummary?.extractionTime || 28;
  const staticMaxSeconds = Math.max(25, Math.ceil(staticFinalTime / 5) * 5);

  // Generate QR Code on mount, shot update, or graph line toggle (points directly to ?view=shot-card)
  const [gatewayLocalIp, setGatewayLocalIp] = useState<string>(() => decaid.getGatewayLocalIp());
  useEffect(() => {
    setGatewayLocalIp(decaid.getGatewayLocalIp());
    return decaid.addDeviceListener(() => {
      setGatewayLocalIp(decaid.getGatewayLocalIp());
    });
  }, []);

  useEffect(() => {
    let isCancelled = false;

    async function generateDirectQr() {
      try {
        const port =
          window.location.port ||
          (window.location.protocol === "https:"
            ? "443"
            : window.location.protocol === "http:"
            ? "80"
            : gatewayLocalIp
            ? String(decaid.getPort())
            : "3000");

        const directPngUrl = buildShotCardShareUrl({
          hostIp: gatewayLocalIp,
          protocol: window.location.protocol,
          fallbackHostname: window.location.hostname,
          webPort: port,
          gatewayPort: decaid.getPort(),
          shotId: lastShotSummary?.id || decaid.getLatestShotId(),
          visibility,
          channelSensitivity,
          theme,
          pngConfig,
          baristaName: baristaName || undefined,
          baristaAvatarPresetId: baristaAvatarPresetId ?? undefined,
          customerName: customerName || undefined,
        });
        const qrUrl = await QRCode.toDataURL(directPngUrl, {
          margin: 1,
          width: 90,
          color: {
            dark: "#000000",
            light: "#ffffff",
          },
        });

        if (!isCancelled) {
          setQrDataUrl(qrUrl);
        }
      } catch (err) {
        console.error("Could not generate inline QR code:", err);
      }
    }

    generateDirectQr();

    return () => {
      isCancelled = true;
    };
  }, [lastShotSummary, lastShotBean, gatewayLocalIp, visibility, channelSensitivity, theme, pngConfig, baristaName, baristaAvatarPresetId, customerName]);

  // Extract Step Transitions from Shot Telemetry (preferring real DE1 profile step names & frame indices)
  const stepMarkers: StepMarker[] = React.useMemo(
    () => extractStepMarkers(lastShotHistory, lastShotProfileSteps),
    [lastShotHistory, lastShotProfileSteps]
  );

  // High-Resolution Large Telemetry Graph Rendering with Full Axis Reference Numbers & Step Transitions
  useEffect(() => {
    const canvas = graphCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width === 0 || height === 0) return;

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

    // Padding for axes labels & ticks
    const padLeft = 48; // Left Y-axis (Pressure & Flow)
    const padRight = 44; // Right Y-axis (Weight)
    const padTop = 24;  // Space for step transition pill badges
    const padBottom = 26; // Bottom X-axis (Time)

    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const canvasPalette = getCanvasThemePalette(theme);

    // Grid background
    ctx.fillStyle = canvasPalette.plotBg;
    ctx.fillRect(padLeft, padTop, plotW, plotH);

    // Time calculations
    const finalTime =
      lastShotHistory.length > 0
        ? lastShotHistory[lastShotHistory.length - 1].timeSeconds
        : lastShotSummary?.extractionTime || 28;
    const maxSeconds = Math.max(25, Math.ceil(finalTime / 5) * 5);
    const maxWeight = Math.max(40, Math.ceil(((lastShotSummary?.yieldGrams || 36) * 1.15) / 10) * 10);

    const getX = (t: number) => padLeft + (t / maxSeconds) * plotW;
    const getYPressure = (p: number) => padTop + plotH - (p / 9) * plotH; // 0-9 bar
    const getYFlow = (f: number) => padTop + plotH - (f / 8) * plotH;     // 0-8 ml/s
    const getYWeight = (w: number) => padTop + plotH - (w / maxWeight) * plotH; // 0-maxWeight g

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
        // Left Y-axis: Pressure (green)
        ctx.font = "bold 10px ui-monospace, monospace";
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.fillStyle = pVal === 9 ? canvasPalette.pressure : canvasPalette.pressureAxis;
        ctx.fillText(`${pVal}b`, padLeft - 6, y);

        // Left Y-axis: Flow equivalent in sky blue (0, 2.7, 5.3, 8.0 ml/s)
        const flowVal = Math.round(((pVal / 9) * 8) * 10) / 10;
        ctx.fillStyle = canvasPalette.waterFlow;
        ctx.fillText(`${flowVal}m`, padLeft - 24, y);

        // Right Y-axis: Weight in purple
        const weightVal = Math.round((pVal / 9) * maxWeight);
        ctx.textAlign = "left";
        ctx.fillStyle = canvasPalette.weightAxis;
        ctx.fillText(`${weightVal}g`, padLeft + plotW + 6, y);
      }
    });

    // 2. Vertical Grid Lines & X-Axis Time Reference Numbers (every 5 seconds)
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    for (let t = 0; t <= maxSeconds; t += 5) {
      const x = getX(t);

      // Grid vertical line
      ctx.strokeStyle = t === 0 ? canvasPalette.gridAxis : canvasPalette.gridMinor;
      ctx.beginPath();
      ctx.moveTo(x, padTop);
      ctx.lineTo(x, padTop + plotH);
      ctx.stroke();

      // Time label on X-axis
      ctx.fillStyle = canvasPalette.textSecondary;
      ctx.font = "bold 10px ui-monospace, monospace";
      ctx.fillText(`${t}s`, x, padTop + plotH + 7);
    }

    // 3. Profile Step Indications (First Step name between left axis and first step, plus staggered vertical lines with glued text)
    ctx.font = "bold 9px ui-monospace, monospace";
    const stepLayout = calculateStepLayout({
      stepMarkers,
      padLeft,
      plotW,
      padTop,
      plotH,
      finalTime,
      maxSeconds,
      measureTextWidth: (text) => ctx.measureText(text).width,
      isLive: false,
    });
    drawStepTransitionLines(ctx, stepLayout, theme);

    // Border around plot area
    ctx.strokeStyle = canvasPalette.plotBorder;
    ctx.strokeRect(padLeft, padTop, plotW, plotH);

    // Highlight hovered/selected step trigger interval behind curves
    if (selectedTrigger && showStepTriggers && !isSimplicityMode) {
      const sx = getX(selectedTrigger.startTime);
      const ex = getX(selectedTrigger.endTime);
      if (ex > sx) {
        const tc = getTriggerMetricColors(selectedTrigger.metric, theme);
        ctx.save();
        ctx.fillStyle = tc.bg;
        ctx.fillRect(sx, padTop, ex - sx, plotH);
        ctx.restore();
      }
    }

    // Draw dotted expected Target Pressure & Flow curves cleanly below actual curves
    const drawDottedTargets = (
      segs: Array<Array<{ t: number; v: number }>>,
      yFn: (v: number) => number,
      color: string
    ) => {
      if (segs.length === 0) return;
      ctx.save();
      ctx.beginPath();
      ctx.rect(padLeft, padTop, plotW, plotH);
      ctx.clip();
      ctx.setLineDash([3, 4]);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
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

    if (lastShotHistory.length < 2) {
      const previewCurve = buildExpectedProfileCurve(lastShotProfileSteps);
      if (visibility.pressure) {
        drawDottedTargets(previewCurve.pressureSegments, getYPressure, canvasPalette.targetPressure);
      }
      if (visibility.waterFlow) {
        drawDottedTargets(previewCurve.flowSegments, getYFlow, canvasPalette.targetFlow);
      }
      if (lastShotHistory.length === 0) {
        ctx.fillStyle = canvasPalette.textMuted;
        ctx.font = "bold 13px system-ui, -apple-system, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(
          "Cockpit Standby · Telemetry live · Ready to brew",
          padLeft + plotW / 2,
          padTop + plotH / 2
        );
      }
      return;
    }

    if (visibility.pressure) {
      drawDottedTargets(
        extractLiveTargetSegments(lastShotHistory, "targetPressure"),
        getYPressure,
        canvasPalette.targetPressure
      );
    }
    if (visibility.waterFlow) {
      drawDottedTargets(
        extractLiveTargetSegments(lastShotHistory, "targetFlow"),
        getYFlow,
        canvasPalette.targetFlow
      );
    }

    // 3.9 Bollinger Guardrail Tunnel + Optional Faint Reference Curves (behind primary curves)
    if (refEnvelope && (showRefOverlay || showStaticTunnel)) {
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
        showTunnel: showStaticTunnel || showRefOverlay,
        showRefCurves: showRefOverlay,
        theme,
        padLeft,
        padTop,
        plotW,
        plotH,
        activeAlert: showRefOverlay ? activeRefAlert : null,
      });
    }

    // 3.95 Optional Faint Dashed Golden Shot Ghost Overlay
    if (showGhostGolden && matchedGoldenShot?.telemetry && matchedGoldenShot.telemetry.length >= 2) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(padLeft, padTop, plotW, plotH);
      ctx.clip();
      const drawGhost = (
        valFn: (pt: TelemetryPoint) => number,
        yFn: (v: number) => number,
        color: string
      ) => {
        ctx.save();
        ctx.globalAlpha = theme === "light" ? 0.36 : 0.32;
        ctx.setLineDash([6, 4]);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        matchedGoldenShot.telemetry.forEach((pt, idx) => {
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
      if (visibility.weightFlow) drawGhost((p) => p.weightFlow, getYFlow, canvasPalette.weightFlow);
      if (visibility.weight) drawGhost((p) => p.weight, getYWeight, canvasPalette.weight);
      ctx.restore();
    }

    // 4. Draw Curves (clipped strictly to plot area, respecting visibility toggles)
    ctx.save();
    ctx.beginPath();
    ctx.rect(padLeft, padTop, plotW, plotH);
    ctx.clip();

    // A. Weight Accumulation Curve
    if (visibility.weight) {
      ctx.strokeStyle = canvasPalette.weight;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      lastShotHistory.forEach((pt, i) => {
        const x = getX(pt.timeSeconds);
        const y = getYWeight(pt.weight);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }

    // B. Weight Flow Curve - Dark Espresso Brown
    if (visibility.weightFlow) {
      ctx.strokeStyle = canvasPalette.weightFlow;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      lastShotHistory.forEach((pt, i) => {
        const x = getX(pt.timeSeconds);
        const y = getYFlow(pt.weightFlow);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }

    // C. Water Flow Curve
    if (visibility.waterFlow) {
      ctx.strokeStyle = canvasPalette.waterFlow;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      lastShotHistory.forEach((pt, i) => {
        const x = getX(pt.timeSeconds);
        const y = getYFlow(pt.flow);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }

    // D. Pressure Curve
    if (visibility.pressure) {
      ctx.strokeStyle = canvasPalette.pressure;
      ctx.lineWidth = 3.6;
      ctx.shadowColor = canvasPalette.pressureGlow;
      ctx.shadowBlur = theme === "light" ? 2 : 6;
      ctx.beginPath();
      lastShotHistory.forEach((pt, i) => {
        const x = getX(pt.timeSeconds);
        const y = getYPressure(pt.pressure);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    // E. Derivative of Resistance d(ln R)/dt Curve (scale-free 1/s)
    const getYDerivative = (v: number) => {
      const clamped = Math.max(-1.5, Math.min(1.0, v));
      return padTop + plotH - ((clamped - (-1.5)) / 2.5) * plotH;
    };

    if (visibility.dRdt && dRdtSeries.length > 1) {
      // Zero baseline for dR/dt
      const zeroY = getYDerivative(0);
      ctx.save();
      ctx.setLineDash([2, 4]);
      ctx.strokeStyle = canvasPalette.dRdtZeroLine;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padLeft, zeroY);
      ctx.lineTo(padLeft + plotW, zeroY);
      ctx.stroke();

      // Axis label for 0 dR/dt
      ctx.fillStyle = canvasPalette.dRdtZeroText;
      ctx.font = "bold 9px ui-monospace, monospace";
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText("0 dR", padLeft - 6, zeroY);
      ctx.restore();

      // dR/dt Curve
      ctx.strokeStyle = canvasPalette.dRdt;
      ctx.lineWidth = 2.4;
      ctx.shadowColor = theme === "light" ? "rgba(225, 29, 72, 0.2)" : "rgba(244, 63, 94, 0.35)";
      ctx.shadowBlur = theme === "light" ? 2 : 5;
      ctx.beginPath();
      dRdtSeries.forEach((pt, i) => {
        const x = getX(pt.timeSeconds);
        const y = getYDerivative(pt.dRdt);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    ctx.restore();

    // 4.5 Glued Step Badges and First Step Label (Rendered on top of curves for maximum clarity)
    drawStepBadges(ctx, stepLayout, padLeft, theme);

    // 4.6 Channeling Suspect Flags & Starting Point Warning Signs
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

        ctx.fillStyle = canvasPalette.channelFlagTimeText;
        ctx.font = "bold 8px ui-monospace, monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.fillText(`${event.timeSeconds.toFixed(1)}s`, ex, warnY + 8);
      });
    }

    // 5. Active Hover / Touch Scrubbing Indicator
    if (hoveredPoint) {
      const hx = getX(hoveredPoint.timeSeconds);
      if (hx >= padLeft && hx <= padLeft + plotW) {
        ctx.save();
        ctx.strokeStyle = canvasPalette.cursorLine;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(hx, padTop);
        ctx.lineTo(hx, padTop + plotH);
        ctx.stroke();
        ctx.restore();

        if (visibility.pressure) {
          const py = getYPressure(hoveredPoint.pressure);
          ctx.fillStyle = canvasPalette.pressure;
          ctx.strokeStyle = canvasPalette.hoverRingBg;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(hx, py, 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }

        if (visibility.waterFlow) {
          const fy = getYFlow(hoveredPoint.flow);
          ctx.fillStyle = canvasPalette.waterFlow;
          ctx.strokeStyle = canvasPalette.hoverRingBg;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(hx, fy, 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }

        if (visibility.weightFlow) {
          const wfy = getYFlow(hoveredPoint.weightFlow);
          ctx.fillStyle = canvasPalette.weightFlow;
          ctx.strokeStyle = canvasPalette.hoverRingBg;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(hx, wfy, 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }

        if (visibility.weight) {
          const wy = getYWeight(hoveredPoint.weight);
          ctx.fillStyle = canvasPalette.weight;
          ctx.strokeStyle = canvasPalette.hoverRingBg;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(hx, wy, 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }

        if (visibility.dRdt) {
          let nearestMatch: DerivativePoint | null = null;
          let bestDist = 0.5;
          for (const d of dRdtSeries) {
            const dist = Math.abs(d.timeSeconds - hoveredPoint.timeSeconds);
            if (dist < bestDist) {
              bestDist = dist;
              nearestMatch = d;
            }
          }
          if (nearestMatch) {
            const dy = getYDerivative(nearestMatch.dRdt);
            ctx.fillStyle = canvasPalette.dRdt;
            ctx.strokeStyle = canvasPalette.hoverRingBg;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(hx, dy, 4.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
        }
      }
    }

    // Standby watermark when no shot has been completed yet
    if (lastShotHistory.length === 0) {
      ctx.fillStyle = canvasPalette.textMuted;
      ctx.font = "bold 13px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("Cockpit Standby · Telemetry live · Ready to brew", padLeft + plotW / 2, padTop + plotH / 2);
    }
  }, [lastShotHistory, lastShotSummary, visibility, stepMarkers, hoveredPoint, dRdtSeries, channelingEvents, canvasSize, theme, showRefOverlay, showStaticTunnel, effectiveRefConfig, refEnvelope, activeRefAlert, selectedTrigger, showStepTriggers, isSimplicityMode, canvasRepaintTick, showGhostGolden, matchedGoldenShot]);

  // Pointer & Touch Handlers for Non-Obscured Continuous Graph Scrubbing
  const handlePointerInteraction = (clientX: number) => {
    const canvas = graphCanvasRef.current;
    if (!canvas || lastShotHistory.length === 0) return;

    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;

    const padLeft = 48;
    const padRight = 44;
    const plotW = canvas.clientWidth - padLeft - padRight;

    const finalTime =
      lastShotHistory[lastShotHistory.length - 1]?.timeSeconds ||
      lastShotSummary?.extractionTime || 28;
    const maxSeconds = Math.max(25, Math.ceil(finalTime / 5) * 5);

    // Compute continuous target time clamped to actual shot duration
    const t = Math.max(0, Math.min(finalTime, ((x - padLeft) / plotW) * maxSeconds));

    // Continuous linear interpolation between surrounding points
    let pLeft = lastShotHistory[0];
    let pRight = lastShotHistory[lastShotHistory.length - 1];

    if (t <= pLeft.timeSeconds) {
      setHoveredPoint(pLeft);
      return;
    }
    if (t >= pRight.timeSeconds) {
      setHoveredPoint(pRight);
      return;
    }

    // Binary search to find bounding segment
    let low = 0;
    let high = lastShotHistory.length - 1;
    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      if (lastShotHistory[mid].timeSeconds <= t) {
        pLeft = lastShotHistory[mid];
        low = mid + 1;
      } else {
        pRight = lastShotHistory[mid];
        high = mid - 1;
      }
    }

    const dt = pRight.timeSeconds - pLeft.timeSeconds;
    if (dt <= 0.001) {
      setHoveredPoint(pLeft);
      return;
    }

    const alpha = Math.max(0, Math.min(1, (t - pLeft.timeSeconds) / dt));
    const continuousTime = Math.round(t * 10) / 10; // Continuous 0.1s resolution

    const interpolated: TelemetryPoint = {
      ...pLeft,
      timeSeconds: continuousTime,
      pressure: +(pLeft.pressure + alpha * (pRight.pressure - pLeft.pressure)).toFixed(2),
      targetPressure: +(pLeft.targetPressure + alpha * (pRight.targetPressure - pLeft.targetPressure)).toFixed(2),
      flow: +(pLeft.flow + alpha * (pRight.flow - pLeft.flow)).toFixed(2),
      targetFlow: +(pLeft.targetFlow + alpha * (pRight.targetFlow - pLeft.targetFlow)).toFixed(2),
      weightFlow: +(pLeft.weightFlow + alpha * (pRight.weightFlow - pLeft.weightFlow)).toFixed(2),
      weight: +(pLeft.weight + alpha * (pRight.weight - pLeft.weight)).toFixed(1),
      groupTemperature: +(pLeft.groupTemperature + alpha * (pRight.groupTemperature - pLeft.groupTemperature)).toFixed(1),
      puckResistance: +(pLeft.puckResistance + alpha * (pRight.puckResistance - pLeft.puckResistance)).toFixed(2),
      channelDetected: alpha < 0.5 ? pLeft.channelDetected : pRight.channelDetected,
      stepName: alpha < 0.5 ? pLeft.stepName : pRight.stepName,
      phase: alpha < 0.5 ? pLeft.phase : pRight.phase,
    };

    setHoveredPoint(interpolated);
  };

  const hoveredDRdt = React.useMemo(() => {
    if (!hoveredPoint || dRdtSeries.length === 0) return 0;
    let nearest: DerivativePoint | null = null;
    let bestDist = 0.5;
    for (const d of dRdtSeries) {
      const dist = Math.abs(d.timeSeconds - hoveredPoint.timeSeconds);
      if (dist < bestDist) {
        bestDist = dist;
        nearest = d;
      }
    }
    return nearest?.dRdt ?? 0;
  }, [hoveredPoint, dRdtSeries]);

  const hoveredChannelEvent = React.useMemo(() => {
    if (!hoveredPoint || channelingEvents.length === 0) return null;
    return channelingEvents.find((e) => Math.abs(e.timeSeconds - hoveredPoint.timeSeconds) <= 1.0) ?? null;
  }, [hoveredPoint, channelingEvents]);

  return (
    <div className="flex-1 min-w-0 h-full min-h-0 flex flex-col justify-between items-center py-1 sm:py-2 px-1.5 sm:px-3 select-none z-10 bg-transparent overflow-hidden">
      {/* 1. Top Unified Line: Boilers, PantaRhei Emblem, and Water Level */}
      <div className="w-full flex items-center justify-between pb-1 shrink-0 gap-1 overflow-x-hidden">
        {/* Left: Boiler Temperatures */}
        <div className="flex items-center space-x-1 sm:space-x-1.5 lg:space-x-2">
          <div className="flex items-center space-x-1 lg:space-x-1.5 px-2 py-0.5 lg:py-1 rounded-full bg-slate-900 border border-slate-700/80 shadow-sm">
            <Thermometer className="w-2.5 h-2.5 lg:w-3.5 lg:h-3.5 text-rose-400" />
            <span className="text-[9px] sm:text-[10px] lg:text-[11px] font-semibold text-slate-300">Group:</span>
            <span className="text-[9px] sm:text-[10px] lg:text-[11px] font-bold font-mono text-white">
              {machine.groupTemperature.toFixed(1)}°C
            </span>
            {!isSleepingOrOff && machine.groupTemperature < (machine.targetGroupTemp - 1.5) && (
              <span className="text-[8.5px] lg:text-[9.5px] font-mono text-amber-400 font-medium">
                → {machine.targetGroupTemp.toFixed(1)}°C
              </span>
            )}
          </div>

          <button
            type="button"
            ref={steamPillRef}
            data-testid="cockpit-steam-pill"
            disabled={!isSteamInteractive}
            onClick={openOrToggleSteamPopover}
            aria-haspopup="dialog"
            aria-expanded={isSteamPopoverOpen}
            aria-label="Steam heater controls"
            title={
              isSteamInteractive
                ? "Tap to toggle steam heater (Off / Auto / On) or open Steam settings"
                : undefined
            }
            className={`flex items-center space-x-1 lg:space-x-1.5 px-2 py-0.5 lg:py-1 rounded-full bg-slate-900 border shadow-sm transition-all ${
              isSteamInteractive ? "cursor-pointer active:scale-95" : "cursor-default"
            } ${
              isSteamPopoverOpen
                ? "border-amber-400/75 ring-1 ring-amber-400/30"
                : machine.targetSteamTemp > 0
                ? "border-amber-500/45 hover:border-amber-400/80"
                : "border-slate-700/80 hover:border-amber-400/70"
            }`}
          >
            <Gauge
              className={`w-2.5 h-2.5 lg:w-3.5 lg:h-3.5 ${
                machine.targetSteamTemp === 0 ? "text-slate-400" : "text-amber-400"
              }`}
            />
            <span className="text-[9px] sm:text-[10px] lg:text-[11px] font-semibold text-slate-300">Steam:</span>
            <span className="text-[9px] sm:text-[10px] lg:text-[11px] font-bold font-mono text-white">
              {machine.targetSteamTemp === 0 ? "Off" : `${machine.steamTemperature.toFixed(0)}°C`}
            </span>
            {!isSleepingOrOff && machine.targetSteamTemp > 0 && machine.steamTemperature < (machine.targetSteamTemp - 3.0) && (
              <span className="text-[8.5px] lg:text-[9.5px] font-mono text-amber-400 font-medium">
                → {machine.targetSteamTemp.toFixed(0)}°C
              </span>
            )}
            {isSteamInteractive && (
              <ChevronDown
                className={`w-2.5 h-2.5 text-slate-400 opacity-75 transition-transform ${
                  isSteamPopoverOpen ? "rotate-180 text-amber-400" : ""
                }`}
              />
            )}
          </button>

          {isSteamPopoverOpen && (() => {
            const curMode: "off" | "auto" | "on" =
              steamConfig?.heaterMode || (steamConfig?.heaterEnabled === false ? "off" : "on");
            const safeSteamTemp = Math.max(
              135,
              Math.min(
                170,
                Math.round(
                  steamConfig && Number.isFinite(steamConfig.temperature) && steamConfig.temperature >= 135
                    ? steamConfig.temperature
                    : 150
                )
              )
            );
            const effEnabled = steamConfig
              ? resolveEffectiveSteamHeaterEnabled(steamConfig, hasMilkContext)
              : machine.targetSteamTemp > 0;
            const isHeatingSteam =
              !isSleepingOrOff &&
              machine.targetSteamTemp > 0 &&
              machine.steamTemperature < machine.targetSteamTemp - 3.0;
            const statusLabel =
              curMode === "off"
                ? "OFF"
                : curMode === "auto" && !effEnabled
                ? "AUTO · STANDBY"
                : isHeatingSteam
                ? "HEATING"
                : "READY";
            const statusClass =
              curMode === "off"
                ? theme === "light"
                  ? "bg-slate-200 text-slate-600"
                  : "bg-slate-800 text-slate-400"
                : curMode === "auto" && !effEnabled
                ? "bg-sky-500/20 text-sky-400 border border-sky-400/40"
                : isHeatingSteam
                ? "bg-amber-500/20 text-amber-400 border border-amber-400/40"
                : "bg-emerald-500/20 text-emerald-400 border border-emerald-400/40";
            const isLight = theme === "light";

            return (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setIsSteamPopoverOpen(false)}
                />
                <div
                  role="dialog"
                  aria-label="Steam Heater Controls"
                  data-testid="cockpit-steam-popover"
                  style={{ top: steamPopoverPos.top, left: steamPopoverPos.left }}
                  className={`fixed z-50 w-[268px] rounded-2xl border shadow-2xl backdrop-blur-md p-3.5 space-y-3 ${
                    isLight
                      ? "bg-white/95 border-slate-300 text-slate-900"
                      : "bg-slate-950/95 border-slate-700/90 text-white"
                  }`}
                >
                  {/* Header */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Flame
                        className={`w-4 h-4 shrink-0 ${
                          effEnabled ? "text-amber-500" : isLight ? "text-slate-400" : "text-slate-500"
                        }`}
                      />
                      <span className="text-xs font-bold tracking-wide truncate">Steam Heater</span>
                      <span className={`px-1.5 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider shrink-0 ${statusClass}`}>
                        {statusLabel}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsSteamPopoverOpen(false)}
                      aria-label="Close Steam Heater controls"
                      className={`w-6 h-6 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
                        isLight
                          ? "hover:bg-slate-200 text-slate-500 hover:text-slate-900"
                          : "hover:bg-slate-800 text-slate-400 hover:text-white"
                      }`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* 3-Way Mode Toggle */}
                  {steamConfig && onSteamConfigChange && (
                    <div className="space-y-2">
                      <div
                        className={`grid grid-cols-3 gap-1 p-1 rounded-xl border ${
                          isLight
                            ? "bg-slate-100 border-slate-200"
                            : "bg-slate-900 border-slate-800"
                        }`}
                      >
                        {(["off", "auto", "on"] as const).map((m) => {
                          const active = curMode === m;
                          return (
                            <button
                              key={m}
                              type="button"
                              data-testid={`cockpit-steam-mode-${m}`}
                              onClick={() =>
                                onSteamConfigChange({
                                  ...steamConfig,
                                  heaterMode: m,
                                  heaterEnabled: m !== "off",
                                  temperature:
                                    m !== "off" &&
                                    (!Number.isFinite(steamConfig.temperature) ||
                                      steamConfig.temperature < 135)
                                      ? 150
                                      : steamConfig.temperature,
                                })
                              }
                              className={`py-1.5 rounded-lg text-[11px] font-bold uppercase tracking-wider transition-all cursor-pointer ${
                                active
                                  ? m === "off"
                                    ? isLight
                                      ? "bg-slate-700 text-white shadow-sm"
                                      : "bg-slate-700 text-white shadow-sm"
                                    : m === "auto"
                                    ? "bg-sky-500 text-slate-950 shadow-sm"
                                    : "bg-amber-500 text-slate-950 shadow-sm"
                                  : isLight
                                  ? "text-slate-600 hover:text-slate-900 hover:bg-slate-200/70"
                                  : "text-slate-400 hover:text-white hover:bg-slate-800/70"
                              }`}
                            >
                              {m}
                            </button>
                          );
                        })}
                      </div>
                      <p className={`text-[10.5px] leading-snug ${isLight ? "text-slate-600" : "text-slate-400"}`}>
                        {curMode === "off"
                          ? "Cold / Off (0°C) — saves power while brewing espresso."
                          : curMode === "auto"
                          ? hasMilkContext
                            ? "Milk context active — steam heater is enabled automatically."
                            : "Standby — heats only when a milk drink or preference is active."
                          : `Always On — preheats steam boiler to ${safeSteamTemp}°C.`}
                      </p>
                    </div>
                  )}

                  {/* Quick Target Temp Stepper */}
                  {steamConfig && onSteamConfigChange && curMode !== "off" && (
                    <div
                      className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border ${
                        isLight
                          ? "bg-slate-50 border-slate-200"
                          : "bg-slate-900/80 border-slate-800"
                      }`}
                    >
                      <span className={`text-[11px] font-semibold ${isLight ? "text-slate-700" : "text-slate-300"}`}>
                        Target Temp
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          aria-label="Decrease steam target temperature"
                          disabled={safeSteamTemp <= 135}
                          onClick={() =>
                            onSteamConfigChange({
                              ...steamConfig,
                              temperature: Math.max(135, safeSteamTemp - 1),
                            })
                          }
                          className={`w-7 h-7 rounded-lg border flex items-center justify-center cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors ${
                            isLight
                              ? "bg-white border-slate-300 hover:bg-slate-100 text-slate-800"
                              : "bg-slate-950 border-slate-700 hover:bg-slate-800 text-white"
                          }`}
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-12 text-center font-mono text-xs font-bold">
                          {safeSteamTemp}°C
                        </span>
                        <button
                          type="button"
                          aria-label="Increase steam target temperature"
                          disabled={safeSteamTemp >= 170}
                          onClick={() =>
                            onSteamConfigChange({
                              ...steamConfig,
                              temperature: Math.min(170, safeSteamTemp + 1),
                            })
                          }
                          className={`w-7 h-7 rounded-lg border flex items-center justify-center cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors ${
                            isLight
                              ? "bg-white border-slate-300 hover:bg-slate-100 text-slate-800"
                              : "bg-slate-950 border-slate-700 hover:bg-slate-800 text-white"
                          }`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Jump to full Steam controls */}
                  {onOpenSteamTab && (
                    <button
                      type="button"
                      data-testid="cockpit-steam-open-tab"
                      onClick={() => {
                        setIsSteamPopoverOpen(false);
                        onOpenSteamTab();
                      }}
                      className={`w-full py-2 px-3 rounded-xl border text-[11px] font-bold flex items-center justify-between cursor-pointer transition-colors ${
                        isLight
                          ? "bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-900"
                          : "bg-amber-500/15 hover:bg-amber-500/25 border-amber-400/45 text-amber-200"
                      }`}
                    >
                      <span>Open Steam Controls</span>
                      <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                    </button>
                  )}
                </div>
              </>
            );
          })()}
        </div>

        {/* Center: PantaRhei Emblem */}
        <div className="flex items-center space-x-1 sm:space-x-1.5 lg:space-x-2 px-2.5 py-0.5 lg:py-1 rounded-full bg-slate-900 border border-slate-700/80 shadow-inner shrink-0">
          <Sparkles className="w-2.5 h-2.5 lg:w-3.5 lg:h-3.5 text-amber-400" />
          <span className="text-[10px] sm:text-[11px] lg:text-xs font-bold tracking-wider text-white">PantaRhei</span>
          <span className="hidden xl:inline text-decent-muted text-[10px]">·</span>
          <span className="hidden xl:inline text-[9.5px] lg:text-[10px] text-amber-300 tracking-widest uppercase font-semibold">
            Everything Flows
          </span>
        </div>

        {/* Right: Water Level (tap to cycle mm / % / ml, plus quick-tap refill warning badge) */}
        <div className="flex items-center space-x-1 shrink-0">
          {(isWaterLow || isWaterSoon) && onOpenWaterSettings && (
            <button
              type="button"
              onClick={onOpenWaterSettings}
              title={
                isWaterLow
                  ? "Water below DE1 cutoff — tap to adjust refill threshold"
                  : "Water approaching DE1 cutoff (non-blocking) — tap to adjust threshold"
              }
              className={`px-2 py-0.5 lg:py-1 rounded-full border text-[9px] sm:text-[10px] font-bold uppercase tracking-wider cursor-pointer active:scale-95 transition-all shrink-0 ${
                isWaterLow
                  ? "bg-red-500/25 border-red-400/80 text-red-200 hover:bg-red-500/35"
                  : "bg-amber-500/20 border-amber-400/75 text-amber-200 hover:bg-amber-500/30"
              }`}
            >
              {isWaterLow ? "Refill ⚙" : "Refill Soon"}
            </button>
          )}
          <button
            type="button"
            onClick={handleCycleWaterUnit}
            disabled={!canCycleWaterUnit}
            title={
              canCycleWaterUnit
                ? "Tap to cycle water level unit (mm / % / ml)"
                : isPlumbed
                ? "Plumbed in (Refill Kit active)"
                : "Waiting for DE1 water level sensor"
            }
            className={`flex items-center space-x-1 lg:space-x-1.5 px-2 py-0.5 lg:py-1 rounded-full border transition-all shrink-0 ${
              canCycleWaterUnit ? "cursor-pointer hover:border-sky-400/70 active:scale-95" : "cursor-default"
            } ${
              isWaterLow
                ? "bg-red-950/80 border-red-500/80 text-red-300 animate-pulse"
                : isWaterSoon
                ? "bg-amber-950/75 border-amber-500/75 text-amber-200"
                : "bg-slate-900 border-slate-700/80 text-sky-400 shadow-sm"
            }`}
          >
            <div
              className={`w-1.5 h-1.5 lg:w-2 lg:h-2 rounded-full ${
                isWaterLow ? "bg-red-500" : isWaterSoon ? "bg-amber-400" : "bg-sky-400"
              }`}
            />
            <span className="text-[9px] sm:text-[10px] lg:text-[11px] font-semibold uppercase tracking-wider text-slate-300">
              Water:
            </span>
            <span className="text-[9px] sm:text-[10px] lg:text-[11px] font-bold font-mono text-white">
              {waterLabel}
            </span>
          </button>
        </div>
      </div>

      {/* 2. Main Full-Height Previous Shot & Large Telemetry Graph Card */}
      <div
        data-ref-popover-bounds="true"
        className="flex-1 w-full min-w-0 min-h-0 flex flex-col justify-between rounded-2xl bg-slate-900/95 border border-slate-700/80 shadow-2xl p-2 lg:p-3 my-0.5 overflow-hidden relative"
      >
        {/* Top Section of Card: Previous Shot or Standby State */}
        {lastShotSummary && lastShotHistory.length > 0 ? (
          <div className="flex items-center justify-between pb-1.5 border-b border-slate-700/60 shrink-0 min-w-0">
            <div className="flex items-center space-x-2.5 min-w-0">
              {/* QR Code */}
              <div className="flex flex-col items-center shrink-0">
                <div
                  className="w-11 h-11 lg:w-14 lg:h-14 bg-white p-0.5 rounded-xl shadow-md flex items-center justify-center shrink-0 border border-white/20 transition-transform hover:scale-105 cursor-pointer"
                  onClick={onOpenSummaryModal}
                  title="Scan with phone camera to download shot card directly, or click to inspect"
                >
                  {qrDataUrl ? (
                    <img src={qrDataUrl} alt="Scan to download shot card" className="w-full h-full block" />
                  ) : (
                    <div className="text-[8px] text-gray-500 font-mono text-center">QR Ready</div>
                  )}
                </div>
                <span className="text-[8px] font-mono text-emerald-400 mt-0.5 flex items-center space-x-0.5 font-bold">
                  <Smartphone className="w-2.5 h-2.5" />
                  <span>Scan PNG</span>
                </span>
              </div>

              {/* Bean Data & Profile */}
              <div className="min-w-0">
                <div className="flex items-center space-x-1.5 flex-wrap">
                  <span className="text-[9.5px] lg:text-[10px] uppercase font-bold text-emerald-400 tracking-wider flex items-center space-x-1 shrink-0">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>Previous Shot</span>
                  </span>
                  {lastShotBean && (
                    <>
                      <span className="text-decent-muted text-[10px]">·</span>
                      <span className="text-xs font-semibold text-white truncate max-w-[130px]">
                        {lastShotBean.name}
                      </span>
                      <span className="text-decent-muted text-xs truncate max-w-[100px]">({lastShotBean.roaster})</span>
                    </>
                  )}
                  {lastShotProfileTitle && (
                    <>
                      <span className="text-decent-muted text-[10px]">·</span>
                      <span className="text-[10.5px] font-semibold text-cyan-300 px-1.5 py-0.2 rounded-md bg-cyan-950/50 border border-cyan-500/40 font-mono truncate max-w-[150px]">
                        {lastShotProfileTitle}
                      </span>
                    </>
                  )}
                </div>
                <div className="text-[10.5px] text-decent-muted flex items-center space-x-2 mt-0.5 truncate">
                  {lastShotBean && (
                    <>
                      <span className="text-amber-400 font-medium truncate">
                        {lastShotBean.countryOfOrigin}{lastShotBean.process ? ` · ${lastShotBean.process}` : ""}
                      </span>
                      <span>·</span>
                    </>
                  )}
                  <span className="font-mono text-white shrink-0">
                    Yield: {lastShotSummary.yieldGrams.toFixed(1)}g
                  </span>
                </div>
              </div>
            </div>

            {/* Core Extraction Metrics & Inspect Action */}
            <div className="flex items-center space-x-1.5 shrink-0 ml-1.5">
              <div className="flex items-center space-x-1 font-mono text-[10px] lg:text-xs">
                <span className="px-1.5 py-0.5 rounded-lg bg-decent-dark border border-decent-border text-white font-bold">
                  {lastShotSummary.extractionTime.toFixed(1)}s
                </span>
                <span className="px-1.5 py-0.5 rounded-lg bg-decent-dark border border-decent-border text-amber-400 font-bold">
                  {lastShotSummary.yieldGrams.toFixed(1)}g
                </span>
                <span className="px-1.5 py-0.5 rounded-lg bg-decent-dark border border-decent-border text-emerald-400 font-bold">
                  {lastShotSummary.peakPressure.toFixed(1)}b
                </span>
                {lastShotSummary.eyPercentage && (
                  <span className="px-1.5 py-0.5 rounded-lg bg-decent-dark border border-decent-border text-cyan-400 font-bold hidden sm:inline-block">
                    EY {lastShotSummary.eyPercentage.toFixed(1)}%
                  </span>
                )}
              </div>

              {onOpenSummaryModal && (
                <button
                  type="button"
                  onClick={onOpenSummaryModal}
                  className="p-1 rounded-xl bg-decent-card hover:bg-slate-800 border border-decent-border text-decent-muted hover:text-white transition-all cursor-pointer shadow-sm active:scale-95"
                  title="Open detailed view & rating modal"
                >
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between pb-2 border-b border-decent-border/50 shrink-0 w-full min-w-0">
            <div className="flex items-center space-x-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
                <Sparkles className="w-3.5 h-3.5" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-white flex items-center space-x-1.5">
                  <span>Cockpit Standby</span>
                  <span className="text-decent-muted text-[10px]">·</span>
                  <span className="text-[9.5px] px-1.5 py-0.2 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 font-mono font-semibold">
                    Ready
                  </span>
                </div>
                <div className="text-[10px] text-decent-muted truncate">
                  Telemetry stream active · Ready for first extraction
                </div>
              </div>
            </div>
            <div className="text-[10.5px] font-mono text-decent-muted shrink-0 ml-1">
              Profile: <span className="text-amber-300 font-semibold">{lastShotProfileTitle || "Default Espresso"}</span>
            </div>
          </div>
        )}

        {/* Interactive Legend Bar with Click-to-Toggle Visibility */}
        <div className="flex flex-wrap items-center justify-between gap-1 py-1 px-1.5 lg:px-2 bg-decent-dark/70 rounded-xl border border-decent-border/40 my-1 shrink-0">
          <div className="flex flex-wrap items-center gap-1 text-[9px] sm:text-[9.5px] lg:text-[10px] font-mono min-w-0">
            {/* 1. Pressure Toggle (Green #10b981) */}
            <button
              type="button"
              onClick={() => toggleSeries("pressure")}
              className={`flex items-center space-x-1 px-1.5 py-0.5 rounded-md border transition-all cursor-pointer shrink-0 ${
                visibility.pressure
                  ? "bg-emerald-500/20 border-emerald-500/60 text-emerald-400 font-bold shadow-sm"
                  : "bg-decent-surface border-decent-border/40 text-decent-muted opacity-45 line-through"
              }`}
            >
              <div className={`w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full ${visibility.pressure ? "bg-emerald-500 shadow-[0_0_6px_#10b981]" : "bg-gray-500"}`} />
              <span>Pressure (0-9b)</span>
              {visibility.pressure ? <Eye className="w-2.5 h-2.5 opacity-75" /> : <EyeOff className="w-2.5 h-2.5" />}
            </button>

            {/* 2. Water Flow Toggle */}
            <button
              type="button"
              onClick={() => toggleSeries("waterFlow")}
              className={`flex items-center space-x-1 px-1.5 py-0.5 rounded-md border transition-all cursor-pointer shrink-0 ${
                visibility.waterFlow
                  ? "bg-sky-500/20 border-sky-500/60 text-sky-400 font-bold shadow-sm"
                  : "bg-decent-surface border-decent-border/40 text-decent-muted opacity-45 line-through"
              }`}
            >
              <div className={`w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full ${visibility.waterFlow ? "bg-sky-400 shadow-[0_0_6px_#38bdf8]" : "bg-gray-500"}`} />
              <span>Flow (ml/s)</span>
              {visibility.waterFlow ? <Eye className="w-2.5 h-2.5 opacity-75" /> : <EyeOff className="w-2.5 h-2.5" />}
            </button>

            {/* 3. Weight Flow Toggle (Dark Espresso Brown #78350f) */}
            <button
              type="button"
              onClick={() => toggleSeries("weightFlow")}
              className={`flex items-center space-x-1 px-1.5 py-0.5 rounded-md border transition-all cursor-pointer shrink-0 ${
                visibility.weightFlow
                  ? "bg-amber-950/40 border-amber-800/80 text-amber-500 font-bold shadow-sm"
                  : "bg-decent-surface border-decent-border/40 text-decent-muted opacity-45 line-through"
              }`}
            >
              <div className={`w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full ${visibility.weightFlow ? "bg-[#78350f] shadow-[0_0_6px_#78350f]" : "bg-gray-500"}`} />
              <span>Wt Flow (g/s)</span>
              {visibility.weightFlow ? <Eye className="w-2.5 h-2.5 opacity-75" /> : <EyeOff className="w-2.5 h-2.5" />}
            </button>

            {/* 4. Weight Toggle (Purple) */}
            <button
              type="button"
              onClick={() => toggleSeries("weight")}
              className={`flex items-center space-x-1 px-1.5 py-0.5 rounded-md border transition-all cursor-pointer shrink-0 ${
                visibility.weight
                  ? "bg-purple-500/20 border-purple-500/60 text-purple-400 font-bold shadow-sm"
                  : "bg-decent-surface border-decent-border/40 text-decent-muted opacity-45 line-through"
              }`}
            >
              <div className={`w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full ${visibility.weight ? "bg-purple-500 shadow-[0_0_6px_#a855f7]" : "bg-gray-500"}`} />
              <span>Weight (g)</span>
              {visibility.weight ? <Eye className="w-2.5 h-2.5 opacity-75" /> : <EyeOff className="w-2.5 h-2.5" />}
            </button>

            {/* 5. dR/dt (Derivative of Resistance) Toggle */}
            <button
              type="button"
              onClick={() => toggleSeries("dRdt")}
              className={`flex items-center space-x-1 px-1.5 py-0.5 rounded-md border transition-all cursor-pointer shrink-0 ${
                visibility.dRdt
                  ? "bg-rose-500/20 border-rose-500/60 text-rose-400 font-bold shadow-sm"
                  : "bg-decent-surface border-decent-border/40 text-decent-muted opacity-45 line-through"
              }`}
              title="Toggle First-order rate of change of puck resistance (dR/dt)"
            >
              <div className={`w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full ${visibility.dRdt ? "bg-rose-500 shadow-[0_0_6px_#f43f5e]" : "bg-gray-500"}`} />
              <span>dR/dt</span>
              {visibility.dRdt ? <Eye className="w-2.5 h-2.5 opacity-75" /> : <EyeOff className="w-2.5 h-2.5" />}
            </button>

            {/* 6. Channel Flags Toggle */}
            <button
              type="button"
              onClick={() => toggleSeries("channelFlags")}
              className={`flex items-center space-x-1 px-1.5 py-0.5 rounded-md border transition-all cursor-pointer shrink-0 ${
                visibility.channelFlags
                  ? "bg-red-500/25 border-red-500/70 text-red-400 font-bold shadow-sm"
                  : "bg-decent-surface border-decent-border/40 text-decent-muted opacity-45 line-through"
              }`}
              title="Toggle Channeling suspect warning signs"
            >
              <AlertTriangle className={`w-2.5 h-2.5 ${visibility.channelFlags ? "text-red-400 drop-shadow-[0_0_4px_#ef4444]" : "text-gray-500"}`} />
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
                    if (!next) setSelectedTrigger(null);
                    return next;
                  })
                }
                className={`flex items-center space-x-1 px-1.5 py-0.5 rounded-md border transition-all cursor-pointer shrink-0 ${
                  showStepTriggers
                    ? theme === "light"
                      ? "bg-amber-500/15 border-amber-500/60 text-amber-800 font-bold shadow-sm"
                      : "bg-amber-500/20 border-amber-400/70 text-amber-300 font-bold shadow-sm"
                    : "bg-decent-surface border-decent-border/40 text-decent-muted opacity-45 line-through"
                }`}
                title="Toggle step-move trigger progression legend below graph"
              >
                <span>Triggers</span>
                {showStepTriggers ? <Eye className="w-2.5 h-2.5 opacity-75" /> : <EyeOff className="w-2.5 h-2.5" />}
              </button>
            )}
          </div>
          {!isSimplicityMode && (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                ref={goldenBtnRef}
                type="button"
                data-testid="cockpit-golden-ghost-btn"
                aria-pressed={Boolean(matchedGoldenShot && showGhostGolden)}
                onClick={() => {
                  if (matchedGoldenShot) {
                    setIsNoGoldenPopoverOpen(false);
                    setShowGhostGolden((v) => !v);
                  } else {
                    setIsNoGoldenPopoverOpen((prev) => {
                      if (!prev) updateNoGoldenPosition();
                      return !prev;
                    });
                  }
                }}
                className={`flex items-center space-x-1 px-1.5 sm:px-2 py-0.5 rounded-md border font-mono text-[9px] sm:text-[10px] transition-all cursor-pointer shrink-0 ${
                  matchedGoldenShot && showGhostGolden
                    ? theme === "light"
                      ? "bg-amber-100 border-amber-500 text-amber-900 font-bold shadow-sm"
                      : "bg-amber-500/25 border-amber-400 text-amber-300 font-bold shadow-sm"
                    : matchedGoldenShot
                    ? theme === "light"
                      ? "bg-amber-50/70 border-amber-300 text-amber-800 hover:border-amber-500"
                      : "bg-decent-surface border-amber-500/40 text-amber-300/80 hover:border-amber-400 hover:text-amber-200"
                    : theme === "light"
                    ? "bg-white border-slate-300 text-slate-500 hover:border-amber-400 hover:text-amber-700"
                    : "bg-decent-surface border-decent-border/60 text-decent-muted hover:border-amber-400/60 hover:text-amber-300"
                }`}
                title={
                  matchedGoldenShot
                    ? `Toggle Golden Shot ghost overlay (${matchedGoldenShot.dateFormatted})`
                    : "No Golden Shot set — click to learn how or open History"
                }
              >
                <Star
                  className={`w-2.5 h-2.5 shrink-0 ${
                    matchedGoldenShot && showGhostGolden
                      ? "fill-amber-400 text-amber-400"
                      : matchedGoldenShot
                      ? "text-amber-400"
                      : "opacity-60"
                  }`}
                />
                <span>Ghost</span>
                {matchedGoldenShot ? (
                  showGhostGolden ? (
                    <Eye className="w-2.5 h-2.5 opacity-80" />
                  ) : (
                    <EyeOff className="w-2.5 h-2.5 opacity-60" />
                  )
                ) : null}
              </button>

              {isNoGoldenPopoverOpen && noGoldenLayout && (() => {
                const isLight = theme === "light";
                const panel = (
                  <div
                    ref={noGoldenPopoverRef}
                    role="dialog"
                    aria-label="No Golden Shot Set"
                    data-testid="no-golden-shot-popover"
                    style={{
                      left: noGoldenLayout.left,
                      top: noGoldenLayout.top,
                      bottom: noGoldenLayout.bottom,
                      width: noGoldenLayout.width,
                      maxHeight: noGoldenLayout.maxHeight,
                    }}
                    className={`fixed z-[70] overflow-y-auto rounded-2xl border shadow-2xl backdrop-blur-md p-3.5 space-y-2.5 text-[11px] ${
                      isLight
                        ? "bg-white/98 border-slate-300 text-slate-900"
                        : "bg-slate-950/95 border-slate-700 text-slate-100"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 font-bold text-xs min-w-0">
                        <Star className="w-4 h-4 text-amber-400 shrink-0" />
                        <span className="truncate">No Golden Shot Set</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsNoGoldenPopoverOpen(false)}
                        aria-label="Close Golden Shot notice"
                        className="p-0.5 rounded hover:bg-slate-500/20 cursor-pointer shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className={`text-[11px] leading-snug ${isLight ? "text-slate-600" : "text-slate-300"}`}>
                      No Golden Shot benchmark has been set yet
                      {lastShotProfileTitle ? ` for ${lastShotProfileTitle}` : ""}. Star any shot in
                      History or the Post-Shot Summary to overlay its ghost curve here.
                    </p>
                    {onOpenHistory && (
                      <button
                        type="button"
                        data-testid="no-golden-open-history-btn"
                        onClick={() => {
                          setIsNoGoldenPopoverOpen(false);
                          onOpenHistory();
                        }}
                        className="w-full py-2 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer transition-all"
                      >
                        <History className="w-3.5 h-3.5 shrink-0" />
                        <span>Open History to Set Golden Shot</span>
                      </button>
                    )}
                  </div>
                );
                return typeof document !== "undefined" ? createPortal(panel, document.body) : panel;
              })()}

              {allShots.length > 0 && lastShotBean?.name && lastShotProfileTitle && (
                <RefPillAndPopover
                  resolution={refResolution}
                  alertCount={refDeviationAlerts.length}
                  showOverlay={showRefOverlay}
                  onToggleOverlay={() => setShowRefOverlay((v) => !v)}
                  config={effectiveRefConfig}
                  onUpdateConfig={onUpdateRefAlertConfig}
                  registry={pinnedRefRegistry || {}}
                  onUpdateRegistry={onUpdatePinnedRefRegistry}
                  currentShotId={effectiveLastShotId}
                  onOpenInComparator={onOpenInComparator}
                  beanName={lastShotBean.name}
                  profileTitle={lastShotProfileTitle}
                  theme={theme}
                />
              )}
            </div>
          )}
        </div>

        {/* Optional Reference Overlay Diagnostic Bar */}
        {showRefOverlay && refResolution.refShots.length > 0 && (
          <div className="mb-1 shrink-0">
            <RefOverlayDiagnosticBar
              refShots={refResolution.refShots}
              activeAlert={activeRefAlert}
              alignmentShiftActive={refEnvelope?.alignmentShiftActive}
              currentShotId={effectiveLastShotId}
              onOpenInComparator={onOpenInComparator}
              onClose={() => {
                setShowRefOverlay(false);
                setActiveRefAlert(null);
              }}
              theme={theme}
            />
          </div>
        )}

        {/* 3. Expanded Full-Size Telemetry Graph Canvas (Dominates the Middle Pane, Adapts Dynamically) */}
        <div className="flex-1 w-full min-h-0 relative rounded-xl overflow-hidden shadow-inner mt-0.5 touch-none">
          <canvas
            ref={graphCanvasRef}
            className="w-full h-full block cursor-crosshair"
            onPointerDown={(e) => handlePointerInteraction(e.clientX)}
            onPointerMove={(e) => {
              if (e.buttons > 0 || e.pointerType === "mouse") {
                handlePointerInteraction(e.clientX);
              }
            }}
            onPointerUp={() => setHoveredPoint(null)}
            onPointerLeave={() => setHoveredPoint(null)}
          />

          {/* Interactive Floating Δ Alert Pills (click to reveal reference min–max band + faint curves) */}
          {!isSimplicityMode && refDeviationAlerts.length > 0 && (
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
              getLeftPct={(t) => {
                const w = Math.max(120, canvasSize.width || 800);
                const padL = 48;
                const plotW = Math.max(10, w - padL - 44);
                return ((padL + (t / staticMaxSeconds) * plotW) / w) * 100;
              }}
              getTopPct={(alert) => {
                const h = Math.max(100, canvasSize.height || 360);
                const padT = 24;
                const plotH = Math.max(10, h - padT - 26);
                const y =
                  alert.metric === "pressure"
                    ? padT + plotH - (alert.value / 9) * plotH
                    : padT + plotH - (alert.value / 8) * plotH;
                return (y / h) * 100;
              }}
            />
          )}

          {/* Non-blocking Touch / Hover Inspect Hint inside Plot Area */}
          {lastShotHistory.length > 0 && (
            <div className="absolute bottom-8 left-14 z-10 pointer-events-none px-2.5 py-0.5 rounded-full bg-slate-950/80 border border-slate-700/60 text-[10.5px] text-slate-300/90 font-mono backdrop-blur-sm">
              {hoveredPoint ? "Scrubbing Active" : "Touch / hover graph to inspect"}
            </div>
          )}

          {/* Larger, Readable Horizontal Sensitivity Control anchored at Top-Right of Graph */}
          {visibility.channelFlags && (
            <div
              className="absolute top-2.5 right-3 z-20 flex items-center space-x-1.5 bg-slate-950/95 border border-slate-600/85 rounded-xl px-3 py-1.5 shadow-2xl backdrop-blur-md select-none"
              title="Channeling Detection Sensitivity"
            >
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
              <span className="text-[11px] uppercase font-bold text-slate-300 tracking-wider pr-1 border-r border-white/15">
                Sensitivity
              </span>
              <button
                type="button"
                onClick={() => handleSensitivityChange("sensitive")}
                className={`px-3 py-1 rounded-lg text-xs font-extrabold font-mono transition-all cursor-pointer ${
                  channelSensitivity === "sensitive"
                    ? "bg-amber-400 text-slate-950 shadow-md border border-amber-300"
                    : "hover:bg-slate-800 text-slate-300 hover:text-white border border-transparent"
                }`}
                title="Sensitive: Flags subtle micro-fissures and minor flow surges"
              >
                High
              </button>
              <button
                type="button"
                onClick={() => handleSensitivityChange("moderate")}
                className={`px-3 py-1 rounded-lg text-xs font-extrabold font-mono transition-all cursor-pointer ${
                  channelSensitivity === "moderate"
                    ? "bg-sky-400 text-slate-950 shadow-md border border-sky-300"
                    : "hover:bg-slate-800 text-slate-300 hover:text-white border border-transparent"
                }`}
                title="Moderate: Flags standard structural fissures and notable surges"
              >
                Med
              </button>
              <button
                type="button"
                onClick={() => handleSensitivityChange("low")}
                className={`px-3 py-1 rounded-lg text-xs font-extrabold font-mono transition-all cursor-pointer ${
                  channelSensitivity === "low"
                    ? "bg-purple-400 text-slate-950 shadow-md border border-purple-300"
                    : "hover:bg-slate-800 text-slate-300 hover:text-white border border-transparent"
                }`}
                title="Low: Flags only major crater blowouts and puck collapse"
              >
                Low
              </button>
            </div>
          )}

          {/* Dynamic Floating Readout Bubble in a Fixed, Non-Obscured Position */}
          {hoveredPoint && (
            <div
              className={`absolute ${
                visibility.channelFlags ? "top-14 right-3" : "top-3 right-3"
              } z-20 pointer-events-none p-3 rounded-2xl bg-slate-950/90 border border-slate-700/80 backdrop-blur-md shadow-2xl flex flex-col space-y-1.5 min-w-[220px] animate-in fade-in zoom-in-95 duration-100`}
            >
              {/* Channeling Warning Alert Banner (if near suspect event) */}
              {hoveredChannelEvent && visibility.channelFlags && (
                <div className="px-2.5 py-1 rounded-xl bg-red-950/90 border border-red-500/80 text-red-200 flex items-center space-x-1.5 text-[10px] font-bold shadow-sm animate-pulse">
                  <AlertTriangle className="w-3.5 h-3.5 text-red-400 shrink-0" />
                  <span>
                    Suspected Channel ({hoveredChannelEvent.timeSeconds.toFixed(1)}s): d(ln R)/dt {hoveredChannelEvent.dRdt.toFixed(2)}/s
                    {hoveredChannelEvent.mode === "flow"
                      ? " · flow-ctrl"
                      : hoveredChannelEvent.mode === "pressure"
                      ? " · pressure-ctrl"
                      : ""}
                  </span>
                </div>
              )}

              {/* Top Line: Time & Step Name */}
              <div className="flex items-center justify-between border-b border-white/10 pb-1.5">
                <span className="text-xs font-mono font-bold text-white">
                  T: {hoveredPoint.timeSeconds.toFixed(1)}s
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-semibold border border-amber-400/40 font-mono">
                  {hoveredPoint.stepName || hoveredPoint.phase}
                </span>
              </div>

              {/* Dynamic Readouts Grid */}
              <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] font-mono">
                <div className="flex items-center space-x-1.5">
                  <div className="w-2 h-2 rounded-full bg-emerald-500" />
                  <span className="text-decent-muted">Pressure:</span>
                  <span className="font-bold text-emerald-400">{hoveredPoint.pressure.toFixed(1)}b</span>
                </div>

                <div className="flex items-center space-x-1.5">
                  <div className="w-2 h-2 rounded-full bg-sky-400" />
                  <span className="text-decent-muted">Water:</span>
                  <span className="font-bold text-sky-400">{hoveredPoint.flow.toFixed(1)}m</span>
                </div>

                <div className="flex items-center space-x-1.5">
                  <div className="w-2 h-2 rounded-full bg-[#78350f]" />
                  <span className="text-decent-muted">Wt Flow:</span>
                  <span className="font-bold text-amber-500">{hoveredPoint.weightFlow.toFixed(1)}g/s</span>
                </div>

                <div className="flex items-center space-x-1.5">
                  <div className="w-2 h-2 rounded-full bg-purple-500" />
                  <span className="text-decent-muted">Weight:</span>
                  <span className="font-bold text-purple-400">{hoveredPoint.weight.toFixed(1)}g</span>
                </div>

                {visibility.dRdt && (
                  <div className="flex items-center space-x-1.5 col-span-2 pt-1 border-t border-white/5">
                    <div className="w-2 h-2 rounded-full bg-[#f43f5e]" />
                    <span className="text-decent-muted">d(ln R)/dt:</span>
                    <span className="font-bold text-rose-400">
                      {hoveredDRdt > 0 ? `+${hoveredDRdt.toFixed(2)}` : hoveredDRdt.toFixed(2)}{" "}
                      <span className="text-[9px] font-normal text-decent-muted">1/s</span>
                    </span>
                  </div>
                )}
              </div>

              {hoveredPoint.puckResistance > 0 && (
                <div className="pt-1 border-t border-white/10 flex items-center justify-between text-[10px] font-mono text-decent-muted">
                  <span>Puck Resistance:</span>
                  <span className="font-bold text-cyan-400">{hoveredPoint.puckResistance.toFixed(2)}</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Interactive X-Aligned Step Trigger Progression Rail (Option C Hybrid) */}
        {!isSimplicityMode && showStepTriggers && stepTriggers.length > 0 && (
          <StepTriggerProgressionRail
            triggers={stepTriggers}
            maxSeconds={staticMaxSeconds}
            padLeftPx={48}
            padRightPx={44}
            containerWidthPx={canvasSize.width || 800}
            selectedTriggerId={selectedTrigger?.id ?? null}
            onSelectTrigger={setSelectedTrigger}
            theme={theme}
          />
        )}
      </div>

      {/* 4. Non-Overlapping Bottom Footer: Profile Steps + Docked Barista/Guest/System Controls */}
      <div className="w-full flex items-center justify-between text-[11px] text-decent-muted pl-1 pt-1.5 shrink-0 gap-3 min-h-[40px]">
        <span className="flex items-center space-x-1.5 flex-1 min-w-0 truncate">
          <Layers className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          {lastShotProfileSteps && lastShotProfileSteps.length > 0 ? (
            <span className="truncate">
              <span className="text-slate-300 font-semibold">
                Profile Steps ({stepMarkers.length}/{lastShotProfileSteps.length}):{" "}
              </span>
              {lastShotProfileSteps.map((step, idx) => {
                const name = step.name?.trim() || `Step ${idx + 1}`;
                const hit =
                  stepMarkers.find((m) => m.frameIndex === idx) ||
                  stepMarkers.find(
                    (m) => m.frameIndex === undefined && m.name.toLowerCase() === name.toLowerCase()
                  );
                return (
                  <React.Fragment key={`${idx}-${name}`}>
                    {idx > 0 && <span className="text-slate-500"> → </span>}
                    <span className={hit ? "text-amber-300 font-medium" : "text-slate-500"}>
                      {name}
                      {hit ? ` (${hit.timeSeconds.toFixed(1)}s)` : " (skipped)"}
                    </span>
                  </React.Fragment>
                );
              })}
            </span>
          ) : (
            <span className="truncate">Profile Steps: {stepMarkers.map((m) => m.name).join(" → ")}</span>
          )}
        </span>
        {footerControls ? (
          <div className="shrink-0 flex items-center gap-2">{footerControls}</div>
        ) : (
          <span className="shrink-0 hidden sm:inline">Decaid WebUI v1 · 10Hz Telemetry Buffer</span>
        )}
      </div>
    </div>
  );
};

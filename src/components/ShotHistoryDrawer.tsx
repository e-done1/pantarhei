import React, { useState, useMemo, useRef, useEffect, useCallback } from "react";
import { ScrollHintArea } from "./ScrollHintArea.tsx";
import { scheduleSettingsBundleSync } from "../services/settingsPersistence.ts";
import { useCanvasRepaintSignal } from "../hooks/useCanvasRepaintSignal.ts";
import type { ShotRecord, ShotFilterOptions } from "../types/shot.ts";
import { searchShotHistory } from "../types/shot.ts";
import {
  History,
  Search,
  X,
  Star,
  ArrowLeft,
  Check,
  AlertTriangle,
  RotateCcw,
  Trash2,
  Coffee,
  Plus,
  Pencil,
  Wrench,
  Eye,
  EyeOff,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  SlidersHorizontal,
  Layers,
  LayoutList,
  Rows3,
} from "lucide-react";
import { formatEquipmentSummary } from "../types/equipment.ts";
import { getCanvasThemePalette, type AppTheme } from "../utils/themePalette.ts";
import {
  computeDRdtSeries,
  detectChannelingEvents,
  loadChannelSensitivity,
  loadGraphVisibility,
  saveChannelSensitivity,
  type ChannelSensitivity,
} from "../utils/graphAnalytics.ts";
import { findGoldenShot, inferStepExitReasons } from "../utils/shotComparison.ts";
import {
  MAX_COMPARE_SHOTS,
  computeHistoryKpiSummary,
  findLastNShotsOfSameBean,
  getShotColorHex,
  groupHistoryShots,
  type CompareChannelVisibility,
  type HistoryGroupMode,
} from "../utils/multiShotComparison.ts";
import { shouldAutoFocusSearch } from "../utils/tabletSearch.ts";
import { MultiShotComparePanel } from "./MultiShotComparePanel.tsx";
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
import {
  extractStepTriggerProgression,
  getTriggerMetricColors,
  type StepTriggerEvent,
} from "../utils/stepTriggers.ts";
import { StepTriggerProgressionRail } from "./StepTriggerProgressionRail.tsx";
import type { ProfileItem } from "../types/profile.ts";
import type { BaristaAccount } from "../types/barista.ts";
import type { CustomerProfile } from "../types/customer.ts";

interface ShotHistoryDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  shots: ShotRecord[];
  onSelectShotAsReference: (shot: ShotRecord) => void;
  onRedialShot: (shot: ShotRecord) => void;
  onDeleteShot?: (shotId: string) => void;
  onUpdateShot?: (updatedShot: ShotRecord) => void;
  embedded?: boolean;
  theme?: AppTheme;
  baristas?: BaristaAccount[];
  customers?: CustomerProfile[];
  activeBaristaId?: string | null;
  activeBeanName?: string;
  profiles?: ProfileItem[];
  refAlertConfig?: ReferenceAlertConfig;
  onUpdateRefAlertConfig?: (next: ReferenceAlertConfig) => void;
  pinnedRefRegistry?: PinnedReferenceRegistry;
  onUpdatePinnedRefRegistry?: (next: PinnedReferenceRegistry) => void;
  initialCompareShotIds?: string[] | null;
  onConsumeInitialCompare?: () => void;
}

/**
 * Thumbnail canvas displaying a mini pressure & flow curve for each shot row.
 */
const ShotMiniCurve: React.FC<{
  telemetry: ShotRecord["telemetry"];
  width?: number;
  height?: number;
  theme?: AppTheme;
}> = ({ telemetry, width = 88, height = 30, theme = "dark" }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const repaintTick = useCanvasRepaintSignal(canvasRef);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !telemetry || telemetry.length < 2) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const targetW = Math.round(width * dpr);
    const targetH = Math.round(height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const pal = getCanvasThemePalette(theme);
    const maxT = Math.max(1, telemetry[telemetry.length - 1]?.timeSeconds || 30);
    const maxP = 12;
    const maxF = 8;

    ctx.beginPath();
    ctx.strokeStyle = pal.pressure;
    ctx.lineWidth = 1.6;
    telemetry.forEach((pt, idx) => {
      const x = (pt.timeSeconds / maxT) * width;
      const y = height - (Math.min(maxP, pt.pressure) / maxP) * (height - 4) - 2;
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    ctx.beginPath();
    ctx.strokeStyle = pal.waterFlow;
    ctx.lineWidth = 1.3;
    telemetry.forEach((pt, idx) => {
      const x = (pt.timeSeconds / maxT) * width;
      const y = height - (Math.min(maxF, pt.flow) / maxF) * (height - 4) - 2;
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }, [telemetry, width, height, theme, repaintTick]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width, height }}
      className={`rounded border shrink-0 ${
        theme === "light"
          ? "bg-slate-100 border-slate-300/80"
          : "bg-black/40 border-white/10"
      }`}
    />
  );
};

export const ShotHistoryDrawer: React.FC<ShotHistoryDrawerProps> = ({
  isOpen,
  onClose,
  shots,
  onSelectShotAsReference,
  onRedialShot,
  onDeleteShot,
  onUpdateShot,
  embedded = false,
  theme = "dark",
  baristas = [],
  customers = [],
  activeBaristaId,
  activeBeanName,
  profiles = [],
  refAlertConfig,
  onUpdateRefAlertConfig,
  pinnedRefRegistry,
  onUpdatePinnedRefRegistry,
  initialCompareShotIds,
  onConsumeInitialCompare,
}) => {
  const isLight = theme === "light";
  const [showRefOverlay, setShowRefOverlay] = useState(false);
  const [activeRefAlert, setActiveRefAlert] = useState<ReferenceDeviationAlert | null>(null);
  const [selectedInspectTrigger, setSelectedInspectTrigger] = useState<StepTriggerEvent | null>(null);

  // Theme-aware surface helpers
  const cPanel = isLight
    ? "bg-white/95 border-slate-300 text-slate-900"
    : "bg-slate-900/95 border-slate-700/80 text-white";
  const cSub = isLight
    ? "bg-slate-50 border-slate-200"
    : "bg-decent-dark/70 border-decent-border/60";
  const cInput = isLight
    ? "bg-white border-slate-300 text-slate-900 placeholder-slate-400"
    : "bg-decent-dark border-decent-border text-white placeholder-decent-muted";
  const cText = isLight ? "text-slate-900" : "text-white";
  const cMuted = isLight ? "text-slate-500" : "text-decent-muted";
  const cBorder = isLight ? "border-slate-200" : "border-decent-border/60";
  const cPillIdle = isLight
    ? "bg-white border-slate-300 text-slate-600 hover:border-slate-400 hover:text-slate-900"
    : "bg-decent-dark border-decent-border text-decent-muted hover:border-slate-500 hover:text-slate-200";
  const cRowIdle = isLight
    ? "bg-white border-slate-200 hover:border-slate-400"
    : "bg-decent-card border-decent-border/60 hover:border-slate-500";
  const cRowActive = isLight
    ? "bg-amber-50/90 border-amber-500 ring-1 ring-amber-400/50"
    : "bg-amber-500/10 border-amber-400/80 ring-1 ring-amber-400/40";
  const cLegendOff = isLight
    ? "bg-slate-100 border-slate-300 text-slate-400 opacity-60 line-through"
    : "bg-decent-surface border-decent-border/40 text-decent-muted opacity-45 line-through";

  // Filter & browser state
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedBean, setSelectedBean] = useState<string | undefined>(undefined);
  const [selectedProfile, setSelectedProfile] = useState<string | undefined>(undefined);
  const [selectedBaristaFilter, setSelectedBaristaFilter] = useState<string>("all");
  const [selectedCustomerFilter, setSelectedCustomerFilter] = useState<string>("all");
  const [minRating, setMinRating] = useState<number | undefined>(undefined);
  const [channelFilter, setChannelFilter] = useState<"all" | "channeled" | "clean">("all");
  const [goldenOnly, setGoldenOnly] = useState(false);
  const [dateRange, setDateRange] = useState<"all" | "today" | "week" | "month">("all");
  const [sortBy, setSortBy] = useState<
    "newest" | "oldest" | "rating" | "time" | "fastest" | "yield"
  >("newest");
  const [groupBy, setGroupBy] = useState<HistoryGroupMode>("day");
  const [density, setDensity] = useState<"compact" | "cards">("compact");
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);

  // Split-pane selection & multi-shot compare state
  const [selectedShotId, setSelectedShotId] = useState<string | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [baselineShotId, setBaselineShotId] = useState<string | null>(null);
  const [rightPaneMode, setRightPaneMode] = useState<"inspect" | "compare">("inspect");
  const [compareLimitToast, setCompareLimitToast] = useState(false);

  // Single-shot inspector channel visibility & sensitivity
  const [inspectVisibility, setInspectVisibility] = useState<CompareChannelVisibility>(() => {
    const saved = loadGraphVisibility();
    return {
      pressure: saved.pressure,
      waterFlow: saved.waterFlow,
      weightFlow: saved.weightFlow,
      weight: saved.weight,
      temperature: false,
      dRdt: saved.dRdt,
      channelFlags: saved.channelFlags,
    };
  });
  const [inspectSensitivity, setInspectSensitivity] = useState<ChannelSensitivity>(() =>
    loadChannelSensitivity()
  );
  const [inspectScrubTime, setInspectScrubTime] = useState<number | null>(null);
  const [inspectCanvasSize, setInspectCanvasSize] = useState({ width: 0, height: 0 });
  const inspectCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastInspectForceKeyRef = useRef("");
  const inspectRepaintTick = useCanvasRepaintSignal(inspectCanvasRef);

  // Custom Coffee and Profile Filter Tags persisted in localStorage
  const [customCoffeeTags, setCustomCoffeeTags] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem("pantarhei_history_custom_coffee_tags");
      if (saved) return JSON.parse(saved);
    } catch {}
    return [];
  });
  const [isAddingCoffeeTag, setIsAddingCoffeeTag] = useState(false);
  const [newCoffeeTagInput, setNewCoffeeTagInput] = useState("");

  const [customProfileTags, setCustomProfileTags] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem("pantarhei_history_custom_profile_tags");
      if (saved) return JSON.parse(saved);
    } catch {}
    return [];
  });
  const [isAddingProfileTag, setIsAddingProfileTag] = useState(false);
  const [newProfileTagInput, setNewProfileTagInput] = useState("");

  // Edit Shot state
  const [editingShot, setEditingShot] = useState<ShotRecord | null>(null);

  useEffect(() => {
    const el = inspectCanvasRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect;
      if (r && r.width > 0 && r.height > 0) {
        setInspectCanvasSize({ width: Math.round(r.width), height: Math.round(r.height) });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [rightPaneMode, editingShot, selectedShotId]);
  const [editBeanName, setEditBeanName] = useState("");
  const [editRoaster, setEditRoaster] = useState("");
  const [editCountry, setEditCountry] = useState("");
  const [editProcess, setEditProcess] = useState("");
  const [editRoastDate, setEditRoastDate] = useState("");
  const [editGrindSetting, setEditGrindSetting] = useState("");
  const [editBasket, setEditBasket] = useState("");
  const [editGrinder, setEditGrinder] = useState("");
  const [editBurrs, setEditBurrs] = useState("");
  const [editScale, setEditScale] = useState("");
  const [editTampers, setEditTampers] = useState("");
  const [editDistributors, setEditDistributors] = useState("");
  const [editWdt, setEditWdt] = useState("");
  const [editRdt, setEditRdt] = useState("");
  const [editWaterTemp, setEditWaterTemp] = useState(93.0);
  const [editActualDose, setEditActualDose] = useState(18.0);
  const [editActualYield, setEditActualYield] = useState(36.0);
  const [editTds, setEditTds] = useState(9.4);
  const [editEy, setEditEy] = useState(18.8);
  const [editRating, setEditRating] = useState(8.5);
  const [editTags, setEditTags] = useState<string[]>([]);
  const [editBaristaNotes, setEditBaristaNotes] = useState("");
  const [isAddingEditTag, setIsAddingEditTag] = useState(false);
  const [newEditTagInput, setNewEditTagInput] = useState("");
  const [showSavedToast, setShowSavedToast] = useState(false);

  const handleAddCoffeeTag = (tag: string) => {
    const trimmed = tag.trim();
    if (!trimmed) return;
    if (!customCoffeeTags.includes(trimmed)) {
      const updated = [...customCoffeeTags, trimmed];
      setCustomCoffeeTags(updated);
      try {
        localStorage.setItem("pantarhei_history_custom_coffee_tags", JSON.stringify(updated));
      scheduleSettingsBundleSync();
      } catch {}
    }
    setSelectedBean(trimmed);
    setNewCoffeeTagInput("");
    setIsAddingCoffeeTag(false);
  };

  const handleRemoveCoffeeTag = (tag: string) => {
    const updated = customCoffeeTags.filter((t) => t !== tag);
    setCustomCoffeeTags(updated);
    try {
      localStorage.setItem("pantarhei_history_custom_coffee_tags", JSON.stringify(updated));
      scheduleSettingsBundleSync();
    } catch {}
    if (selectedBean === tag) setSelectedBean(undefined);
  };

  const handleAddProfileTag = (tag: string) => {
    const trimmed = tag.trim();
    if (!trimmed) return;
    if (!customProfileTags.includes(trimmed)) {
      const updated = [...customProfileTags, trimmed];
      setCustomProfileTags(updated);
      try {
        localStorage.setItem("pantarhei_history_custom_profile_tags", JSON.stringify(updated));
      scheduleSettingsBundleSync();
      } catch {}
    }
    setSelectedProfile(trimmed);
    setNewProfileTagInput("");
    setIsAddingProfileTag(false);
  };

  const handleRemoveProfileTag = (tag: string) => {
    const updated = customProfileTags.filter((t) => t !== tag);
    setCustomProfileTags(updated);
    try {
      localStorage.setItem("pantarhei_history_custom_profile_tags", JSON.stringify(updated));
      scheduleSettingsBundleSync();
    } catch {}
    if (selectedProfile === tag) setSelectedProfile(undefined);
  };

  // Facets
  const distinctBeans = useMemo(() => {
    const map = new Map<string, string>();
    shots.forEach((s) => map.set(s.beanName, s.roaster));
    return Array.from(map.entries()).map(([name, roaster]) => ({ name, roaster }));
  }, [shots]);

  const distinctProfiles = useMemo(() => {
    const set = new Set<string>();
    shots.forEach((s) => set.add(s.profileTitle));
    return Array.from(set);
  }, [shots]);

  // Filtered & sorted list
  const filteredShots = useMemo(() => {
    const filters: ShotFilterOptions = {
      beanName: selectedBean,
      profileTitle: selectedProfile,
      minRating,
      channelFilter,
      dateRange,
      sortBy,
    };
    let result = searchShotHistory(shots, searchQuery, filters);
    if (goldenOnly) {
      result = result.filter((s) => Boolean(s.isGoldenShot));
    }
    if (selectedBaristaFilter === "mine" && activeBaristaId) {
      result = result.filter((s) => s.extras?.baristaId === activeBaristaId);
    } else if (selectedBaristaFilter !== "all" && selectedBaristaFilter !== "mine") {
      result = result.filter((s) => s.extras?.baristaId === selectedBaristaFilter);
    }
    if (selectedCustomerFilter !== "all") {
      result = result.filter((s) => s.extras?.customerId === selectedCustomerFilter);
    }
    return result;
  }, [
    shots,
    searchQuery,
    selectedBean,
    selectedProfile,
    minRating,
    channelFilter,
    goldenOnly,
    dateRange,
    sortBy,
    selectedBaristaFilter,
    selectedCustomerFilter,
    activeBaristaId,
  ]);

  const groupedShots = useMemo(
    () => groupHistoryShots(filteredShots, groupBy),
    [filteredShots, groupBy]
  );

  const kpiSummary = useMemo(() => computeHistoryKpiSummary(filteredShots), [filteredShots]);

  const advancedFilterCount = useMemo(() => {
    let n = 0;
    if (selectedBean) n++;
    if (selectedProfile) n++;
    if (selectedBaristaFilter !== "all") n++;
    if (selectedCustomerFilter !== "all") n++;
    if (dateRange !== "all") n++;
    return n;
  }, [selectedBean, selectedProfile, selectedBaristaFilter, selectedCustomerFilter, dateRange]);

  // Keep selectedShot synced to a valid shot in filteredShots (or all shots)
  useEffect(() => {
    if (filteredShots.length === 0) {
      setSelectedShotId(null);
      return;
    }
    if (!selectedShotId || !filteredShots.some((s) => s.id === selectedShotId)) {
      setSelectedShotId(filteredShots[0].id);
      setInspectScrubTime(null);
    }
  }, [filteredShots, selectedShotId]);

  // Prune deleted shots from compareIds
  useEffect(() => {
    setCompareIds((prev) => {
      const next = prev.filter((id) => shots.some((s) => s.id === id));
      return next.length === prev.length ? prev : next;
    });
  }, [shots]);

  const selectedShot = useMemo(() => {
    if (!selectedShotId) return filteredShots[0] || null;
    return filteredShots.find((s) => s.id === selectedShotId) || shots.find((s) => s.id === selectedShotId) || null;
  }, [selectedShotId, filteredShots, shots]);

  const selectedShotIndex = useMemo(
    () => (selectedShot ? filteredShots.findIndex((s) => s.id === selectedShot.id) : -1),
    [selectedShot, filteredShots]
  );

  const compareShots = useMemo(() => {
    const byId = new Map(shots.map((s) => [s.id, s]));
    return compareIds.map((id) => byId.get(id)).filter((s): s is ShotRecord => Boolean(s));
  }, [compareIds, shots]);

  const effectiveBaselineId = useMemo(() => {
    if (baselineShotId && compareShots.some((s) => s.id === baselineShotId)) return baselineShotId;
    return compareShots.find((s) => s.isGoldenShot)?.id || compareShots[0]?.id || "";
  }, [baselineShotId, compareShots]);

  // Auto-fallback to inspect mode if fewer than 2 compare shots remain
  useEffect(() => {
    if (rightPaneMode === "compare" && compareShots.length < 2) {
      setRightPaneMode("inspect");
    }
  }, [rightPaneMode, compareShots.length]);

  const handleToggleCompare = useCallback((shotId: string) => {
    setCompareIds((prev) => {
      if (prev.includes(shotId)) {
        return prev.filter((id) => id !== shotId);
      }
      if (prev.length >= MAX_COMPARE_SHOTS) {
        setCompareLimitToast(true);
        setTimeout(() => setCompareLimitToast(false), 1800);
        return prev;
      }
      return [...prev, shotId];
    });
  }, []);

  const handleRemoveCompareShot = useCallback((shotId: string) => {
    setCompareIds((prev) => prev.filter((id) => id !== shotId));
  }, []);

  const handleClearCompare = useCallback(() => {
    setCompareIds([]);
    setBaselineShotId(null);
    setRightPaneMode("inspect");
  }, []);

  const handleCompareLast3 = useCallback(() => {
    const targetBean = selectedBean || activeBeanName || selectedShot?.beanName;
    const trio = findLastNShotsOfSameBean(shots, targetBean, 3);
    if (trio.length < 2) return;
    setCompareIds(trio.map((s) => s.id));
    const golden = trio.find((s) => s.isGoldenShot);
    setBaselineShotId(golden?.id || trio[0].id);
    setEditingShot(null);
    setRightPaneMode("compare");
  }, [shots, selectedBean, activeBeanName, selectedShot?.beanName]);

  const handleCompareVsGolden = useCallback(
    (shot: ShotRecord) => {
      const golden = findGoldenShot(
        shots.filter((s) => s.id !== shot.id),
        {
          beanId: shot.beanId,
          beanName: shot.beanName,
          profileTitle: shot.profileTitle,
        }
      );
      const other =
        golden ||
        shots.find((s) => s.id !== shot.id && Array.isArray(s.telemetry) && s.telemetry.length >= 2);
      if (!other) return;
      setCompareIds([shot.id, other.id]);
      setBaselineShotId(other.id);
      setEditingShot(null);
      setRightPaneMode("compare");
    },
    [shots]
  );

  const handleSelectPrevNext = (delta: number) => {
    if (filteredShots.length === 0) return;
    const nextIdx = Math.max(0, Math.min(filteredShots.length - 1, selectedShotIndex + delta));
    setSelectedShotId(filteredShots[nextIdx].id);
    setInspectScrubTime(null);
  };

  const toggleInspectSeries = (key: keyof CompareChannelVisibility) => {
    setInspectVisibility((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleInspectSensitivityChange = (next: ChannelSensitivity) => {
    setInspectSensitivity(next);
    saveChannelSensitivity(next);
  };

  // Single-shot dR/dt and channeling analytics
  const inspectingDRdt = useMemo(() => {
    const pts = selectedShot?.telemetry;
    if (!pts || pts.length < 2) return [];
    return computeDRdtSeries(pts);
  }, [selectedShot]);

  const inspectingChannelEvents = useMemo(() => {
    const pts = selectedShot?.telemetry;
    if (!pts || pts.length < 5) return [];
    return detectChannelingEvents(pts, inspectingDRdt, inspectSensitivity);
  }, [selectedShot, inspectingDRdt, inspectSensitivity]);

  const selectedProfileSteps = useMemo(() => {
    if (!selectedShot || profiles.length === 0) return undefined;
    const match =
      (selectedShot.profileId && profiles.find((p) => p.id === selectedShot.profileId)) ||
      profiles.find(
        (p) =>
          p.title.trim().toLowerCase() === (selectedShot.profileTitle || "").trim().toLowerCase()
      );
    return match?.steps;
  }, [selectedShot, profiles]);

  const inspectingStepExits = useMemo(() => {
    const pts = selectedShot?.telemetry;
    if (!pts || pts.length < 2) return [];
    return inferStepExitReasons(pts, selectedProfileSteps);
  }, [selectedShot, selectedProfileSteps]);

  const inspectStepTriggers = useMemo(() => {
    const pts = selectedShot?.telemetry;
    if (!pts || pts.length < 2) return [];
    return extractStepTriggerProgression(pts, selectedProfileSteps, {
      targetYield: selectedShot?.targetYield || selectedShot?.actualYield,
    });
  }, [selectedShot, selectedProfileSteps]);

  // Consume deep-link compare request (e.g. "Open in Multi-Shot Comparator" from Last Shot / Summary)
  useEffect(() => {
    if (!initialCompareShotIds || initialCompareShotIds.length === 0) return;
    const valid = initialCompareShotIds
      .filter((id) => shots.some((s) => s.id === id))
      .slice(0, MAX_COMPARE_SHOTS);
    if (valid.length >= 2) {
      setCompareIds(valid);
      setBaselineShotId(valid[1] || valid[0]);
      setEditingShot(null);
      setRightPaneMode("compare");
    } else if (valid.length === 1) {
      setSelectedShotId(valid[0]);
      setRightPaneMode("inspect");
    }
    onConsumeInitialCompare?.();
  }, [initialCompareShotIds, shots, onConsumeInitialCompare]);

  // Reference Envelope & % deviation alerts for single-shot Inspector
  const effectiveRefConfig = refAlertConfig || DEFAULT_REF_ALERT_CONFIG;
  const inspectRefResolution = useMemo(
    () =>
      resolveReferenceShots(shots, selectedShot?.beanName, selectedShot?.profileTitle, {
        excludeShotId: selectedShot?.id,
        registry: pinnedRefRegistry,
        maxRefs: effectiveRefConfig.maxRefs,
      }),
    [shots, selectedShot?.beanName, selectedShot?.profileTitle, selectedShot?.id, pinnedRefRegistry, effectiveRefConfig.maxRefs]
  );
  const inspectRefEnvelope = useMemo(
    () =>
      selectedShot?.telemetry?.length
        ? buildReferenceEnvelope(inspectRefResolution.refShots, selectedShot.telemetry, {
            key: inspectRefResolution.key,
            mode: inspectRefResolution.mode,
          })
        : null,
    [inspectRefResolution, selectedShot?.telemetry]
  );
  const inspectDeviationAlerts = useMemo(() => {
    if (!effectiveRefConfig.enabled || !selectedShot?.telemetry?.length) return [];
    const alerts = detectReferenceDeviations(selectedShot.telemetry, inspectRefEnvelope, effectiveRefConfig);
    return alerts.filter((a) =>
      a.metric === "pressure" ? inspectVisibility.pressure : inspectVisibility.waterFlow
    );
  }, [effectiveRefConfig, selectedShot?.telemetry, inspectRefEnvelope, inspectVisibility.pressure, inspectVisibility.waterFlow]);
  const showInspectTunnel = useMemo(
    () => shouldRenderReferenceTunnel(inspectRefEnvelope, effectiveRefConfig, "static"),
    [inspectRefEnvelope, effectiveRefConfig]
  );

  useEffect(() => {
    if (!isOpen || embedded) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, embedded, onClose]);

  useEffect(() => {
    setActiveRefAlert(null);
    setShowRefOverlay(false);
    setSelectedInspectTrigger(null);
  }, [selectedShot?.id]);

  const isSelectedPinnedRef = useMemo(() => {
    if (!selectedShot?.id || !inspectRefResolution.key) return false;
    const entry = pinnedRefRegistry?.[inspectRefResolution.key];
    return Boolean(entry?.mode === "pinned" && entry.shotIds.includes(selectedShot.id));
  }, [selectedShot?.id, inspectRefResolution.key, pinnedRefRegistry]);

  const handleTogglePinSelectedShot = () => {
    if (!selectedShot?.id || !inspectRefResolution.key || !onUpdatePinnedRefRegistry) return;
    const current = pinnedRefRegistry?.[inspectRefResolution.key];
    const baseIds =
      current?.mode === "pinned"
        ? [...current.shotIds]
        : inspectRefResolution.refShots.map((s) => s.id);
    const nextIds = isSelectedPinnedRef
      ? baseIds.filter((id) => id !== selectedShot.id)
      : [selectedShot.id, ...baseIds.filter((id) => id !== selectedShot.id)].slice(0, 3);
    const nextReg: PinnedReferenceRegistry = { ...(pinnedRefRegistry || {}) };
    if (nextIds.length === 0) delete nextReg[inspectRefResolution.key];
    else nextReg[inspectRefResolution.key] = { mode: "pinned", shotIds: nextIds, updatedAt: Date.now() };
    onUpdatePinnedRefRegistry(nextReg);
  };

  const inspectMaxT = useMemo(() => {
    const pts = selectedShot?.telemetry;
    if (!pts || pts.length < 2) return 30;
    const finalT = Math.max(1, pts[pts.length - 1].timeSeconds);
    return Math.ceil(finalT / 5) * 5;
  }, [selectedShot?.telemetry]);

  // Edit handlers
  const handleStartEdit = (shot: ShotRecord) => {
    setEditingShot(shot);
    setEditBeanName(shot.beanName);
    setEditRoaster(shot.roaster);
    setEditCountry(shot.countryOfOrigin || "");
    setEditProcess(shot.process || "");
    setEditRoastDate(shot.roastDate || "");
    setEditGrindSetting(shot.grindSetting);
    setEditBasket(shot.basket || shot.equipment?.basket || "CB 18g");
    setEditGrinder(shot.equipment?.grinder || "");
    setEditBurrs(shot.equipment?.burrs || "");
    setEditScale(shot.equipment?.scale || "");
    setEditTampers(shot.equipment?.tampers ? shot.equipment.tampers.join(", ") : "");
    setEditDistributors(shot.equipment?.distributors ? shot.equipment.distributors.join(", ") : "");
    setEditWdt(shot.equipment?.wdt ? shot.equipment.wdt.join(", ") : "");
    setEditRdt(shot.equipment?.rdt ? shot.equipment.rdt.join(", ") : "");
    setEditWaterTemp(shot.waterTemperature || 93.0);
    setEditActualDose(shot.actualDose);
    setEditActualYield(shot.actualYield);
    const initialTds = shot.tds ?? 0;
    setEditTds(initialTds);
    const initialEy =
      shot.ey ??
      (shot.actualDose > 0 && initialTds > 0
        ? Math.round(((shot.actualYield * initialTds) / shot.actualDose) * 100) / 100
        : 0);
    setEditEy(initialEy);
    setEditRating(shot.rating);
    setEditTags(shot.tags ? [...shot.tags] : []);
    setEditBaristaNotes(shot.baristaNotes || "");
    setIsAddingEditTag(false);
    setNewEditTagInput("");
    setShowSavedToast(false);
  };

  const handleTdsChange = (newTds: number) => {
    setEditTds(newTds);
    if (editActualDose > 0) {
      setEditEy(Math.round(((editActualYield * newTds) / editActualDose) * 100) / 100);
    }
  };

  const handleYieldChange = (newYield: number) => {
    setEditActualYield(newYield);
    if (editActualDose > 0 && editTds > 0) {
      setEditEy(Math.round(((newYield * editTds) / editActualDose) * 100) / 100);
    }
  };

  const handleDoseChange = (newDose: number) => {
    setEditActualDose(newDose);
    if (newDose > 0 && editTds > 0) {
      setEditEy(Math.round(((editActualYield * editTds) / newDose) * 100) / 100);
    }
  };

  const handleAddEditTag = (tag: string) => {
    const trimmed = tag.trim();
    if (!trimmed) return;
    if (!editTags.includes(trimmed)) setEditTags([...editTags, trimmed]);
    setNewEditTagInput("");
    setIsAddingEditTag(false);
  };

  const handleRemoveEditTag = (tag: string) => {
    setEditTags(editTags.filter((t) => t !== tag));
  };

  const handleSaveEdit = () => {
    if (!editingShot) return;
    const updated: ShotRecord = {
      ...editingShot,
      beanName: editBeanName.trim() || editingShot.beanName,
      roaster: editRoaster.trim() || editingShot.roaster,
      countryOfOrigin: editCountry.trim() || undefined,
      process: editProcess.trim() || undefined,
      roastDate: editRoastDate.trim() || undefined,
      grindSetting: editGrindSetting.trim() || editingShot.grindSetting,
      basket: editBasket.trim() || editingShot.basket,
      waterTemperature: editWaterTemp,
      actualDose: editActualDose,
      actualYield: editActualYield,
      ratio:
        editActualDose > 0
          ? Math.round((editActualYield / editActualDose) * 100) / 100
          : editingShot.ratio,
      tds: editTds > 0 ? editTds : undefined,
      ey: editTds > 0 ? editEy : 0,
      rating: editRating,
      tags: editTags,
      baristaNotes: editBaristaNotes.trim() || undefined,
      equipment: {
        grinder: editGrinder.trim() || undefined,
        burrs: editBurrs.trim() || undefined,
        basket: editBasket.trim() || undefined,
        scale: editScale.trim() || undefined,
        tampers: editTampers.split(",").map((s) => s.trim()).filter(Boolean),
        distributors: editDistributors.split(",").map((s) => s.trim()).filter(Boolean),
        wdt: editWdt.split(",").map((s) => s.trim()).filter(Boolean),
        rdt: editRdt.split(",").map((s) => s.trim()).filter(Boolean),
      },
    };
    onUpdateShot?.(updated);
    setSelectedShotId(updated.id);
    setShowSavedToast(true);
    setTimeout(() => {
      setShowSavedToast(false);
      setEditingShot(null);
    }, 650);
  };

  // Single-shot scrubbed readout helper
  const inspectScrubbedSample = useMemo(() => {
    if (inspectScrubTime === null || !selectedShot?.telemetry?.length) return null;
    const pts = selectedShot.telemetry;
    let best = pts[0];
    let bestDist = Math.abs(pts[0].timeSeconds - inspectScrubTime);
    for (let i = 1; i < pts.length; i++) {
      const d = Math.abs(pts[i].timeSeconds - inspectScrubTime);
      if (d < bestDist) {
        best = pts[i];
        bestDist = d;
      }
    }
    let drVal: number | null = null;
    if (inspectingDRdt.length > 0) {
      let bestDr = inspectingDRdt[0];
      let drDist = Math.abs(bestDr.timeSeconds - best.timeSeconds);
      for (let i = 1; i < inspectingDRdt.length; i++) {
        const d = Math.abs(inspectingDRdt[i].timeSeconds - best.timeSeconds);
        if (d < drDist) {
          bestDr = inspectingDRdt[i];
          drDist = d;
        }
      }
      drVal = bestDr.valid === false ? null : bestDr.dRdt;
    }
    return { pt: best, dRdt: drVal };
  }, [inspectScrubTime, selectedShot, inspectingDRdt]);

  // High-DPI Single-Shot Inspector Canvas Renderer
  useEffect(() => {
    if (rightPaneMode !== "inspect" || editingShot || !selectedShot || !inspectCanvasRef.current) {
      return;
    }
    const canvas = inspectCanvasRef.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (w <= 0 || h <= 0) return;
    const targetW = Math.round(w * dpr);
    const targetH = Math.round(h * dpr);
    const forceKey = `${theme}:${inspectRepaintTick}`;
    if (
      canvas.width !== targetW ||
      canvas.height !== targetH ||
      lastInspectForceKeyRef.current !== forceKey
    ) {
      canvas.width = targetW;
      canvas.height = targetH;
      lastInspectForceKeyRef.current = forceKey;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const pal = getCanvasThemePalette(theme);
    ctx.fillStyle = pal.plotBg;
    ctx.fillRect(0, 0, w, h);

    const padLeft = 40;
    const padBottom = 26;
    const padTop = 18;
    const padRight = inspectVisibility.weight || inspectVisibility.temperature ? 38 : 18;
    const plotW = Math.max(40, w - padLeft - padRight);
    const plotH = Math.max(40, h - padTop - padBottom);

    const pts = selectedShot.telemetry || [];
    if (pts.length < 2) return;

    const finalT = Math.max(1, pts[pts.length - 1].timeSeconds);
    const maxT = Math.ceil(finalT / 5) * 5;
    const maxP = 12;
    const maxF = 8;
    const maxW = Math.max(45, (selectedShot.actualYield || 36) * 1.15);
    const minTemp = 75;
    const maxTemp = 100;

    const toX = (t: number) => padLeft + (t / maxT) * plotW;
    const toYP = (p: number) => padTop + plotH - (Math.max(0, Math.min(maxP, p)) / maxP) * plotH;
    const toYF = (f: number) => padTop + plotH - (Math.max(0, Math.min(maxF, f)) / maxF) * plotH;
    const toYW = (wt: number) => padTop + plotH - (Math.max(0, Math.min(maxW, wt)) / maxW) * plotH;
    const toYTemp = (tmp: number) =>
      padTop + plotH - (Math.max(0, Math.min(1, (tmp - minTemp) / (maxTemp - minTemp)))) * plotH;
    const toYDR = (dr: number) => {
      const clamped = Math.max(-2.5, Math.min(2.5, dr));
      return padTop + plotH * (0.5 - clamped / 5.0);
    };

    // Gridlines
    ctx.strokeStyle = pal.gridMajor;
    ctx.lineWidth = 1;
    ctx.font = "9.5px monospace";
    for (let p = 0; p <= maxP; p += 3) {
      const y = toYP(p);
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(padLeft + plotW, y);
      ctx.stroke();
      ctx.fillStyle = pal.textMuted;
      ctx.textAlign = "right";
      ctx.fillText(`${p}b`, padLeft - 6, y + 3);
    }

    // Time ticks
    ctx.textAlign = "center";
    const tStep = maxT > 45 ? 10 : 5;
    for (let t = 0; t <= maxT; t += tStep) {
      const x = toX(t);
      ctx.beginPath();
      ctx.moveTo(x, padTop + plotH);
      ctx.lineTo(x, padTop + plotH + 4);
      ctx.stroke();
      ctx.fillStyle = pal.textMuted;
      ctx.fillText(`${t}s`, x, padTop + plotH + 16);
    }

    // Right axis labels for Weight or Temperature
    const tempColor = isLight ? "#ea580c" : "#fb923c";
    if (inspectVisibility.weight || inspectVisibility.temperature) {
      ctx.textAlign = "left";
      ctx.fillStyle = inspectVisibility.weight ? pal.weight : tempColor;
      const steps = [0, 0.5, 1];
      steps.forEach((frac) => {
        const y = padTop + plotH * (1 - frac);
        const label = inspectVisibility.weight
          ? `${Math.round(maxW * frac)}g`
          : `${Math.round(minTemp + (maxTemp - minTemp) * frac)}°`;
        ctx.fillText(label, padLeft + plotW + 5, y + 3);
      });
    }

    // Highlight hovered/selected step trigger span behind curves
    if (selectedInspectTrigger) {
      const sx = toX(selectedInspectTrigger.startTime);
      const ex = toX(selectedInspectTrigger.endTime);
      if (ex > sx) {
        ctx.save();
        ctx.fillStyle = getTriggerMetricColors(selectedInspectTrigger.metric, theme).bg;
        ctx.fillRect(sx, padTop, ex - sx, plotH);
        ctx.restore();
      }
    }

    // Step boundary dashed verticals
    if (inspectingStepExits.length > 1) {
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = isLight ? "rgba(100,116,139,0.35)" : "rgba(148,163,184,0.28)";
      ctx.lineWidth = 1;
      inspectingStepExits.forEach((step, idx) => {
        if (idx === 0 || step.startTime <= 0.2) return;
        const x = toX(step.startTime);
        if (x > padLeft + 4 && x < padLeft + plotW - 4) {
          ctx.beginPath();
          ctx.moveTo(x, padTop);
          ctx.lineTo(x, padTop + plotH);
          ctx.stroke();
        }
      });
      ctx.restore();
    }

    // Bollinger Guardrail Tunnel + Optional Faint Reference Curves (behind primary trace)
    if (inspectRefEnvelope && (showRefOverlay || showInspectTunnel)) {
      drawReferenceEnvelopeOnCanvas(ctx, inspectRefEnvelope, {
        config: effectiveRefConfig,
        getX: toX,
        getYPressure: toYP,
        getYFlow: toYF,
        getYWeight: toYW,
        showPressure: inspectVisibility.pressure,
        showFlow: inspectVisibility.waterFlow,
        showWeightFlow: inspectVisibility.weightFlow,
        showWeight: inspectVisibility.weight,
        showTunnel: showInspectTunnel || showRefOverlay,
        showRefCurves: showRefOverlay,
        theme,
        padLeft,
        padTop,
        plotW,
        plotH,
        activeAlert: showRefOverlay ? activeRefAlert : null,
      });
    }

    // Helper to plot series
    const drawCurve = (
      color: string,
      widthPx: number,
      getY: (pt: ShotRecord["telemetry"][number]) => number,
      dash: number[] = []
    ) => {
      ctx.save();
      ctx.beginPath();
      ctx.strokeStyle = color;
      ctx.lineWidth = widthPx;
      ctx.setLineDash(dash);
      pts.forEach((pt, idx) => {
        const x = toX(pt.timeSeconds);
        const y = getY(pt);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.restore();
    };

    if (inspectVisibility.weight) drawCurve(pal.weight, 1.8, (pt) => toYW(pt.weight || 0), [2, 3]);
    if (inspectVisibility.temperature) {
      drawCurve(tempColor, 1.5, (pt) => toYTemp(pt.groupTemperature || 93), [2, 2]);
    }
    if (inspectVisibility.weightFlow) drawCurve(pal.weightFlow, 2.0, (pt) => toYF(pt.weightFlow || 0), [3, 3]);
    if (inspectVisibility.waterFlow) drawCurve(pal.waterFlow, 2.0, (pt) => toYF(pt.flow || 0));
    if (inspectVisibility.pressure) drawCurve(pal.pressure, 2.4, (pt) => toYP(pt.pressure || 0));

    // dR/dt curve
    if (inspectVisibility.dRdt && inspectingDRdt.length >= 2) {
      ctx.save();
      ctx.beginPath();
      ctx.strokeStyle = isLight ? "#e11d48" : "#fb7185";
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 3, 2, 3]);
      let started = false;
      inspectingDRdt.forEach((dr) => {
        if (dr.valid === false || !Number.isFinite(dr.dRdt)) {
          started = false;
          return;
        }
        const x = toX(dr.timeSeconds);
        const y = toYDR(dr.dRdt);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      });
      ctx.stroke();
      ctx.restore();
    }

    // Channeling flags
    if (inspectVisibility.channelFlags) {
      inspectingChannelEvents.forEach((ev) => {
        const x = toX(ev.timeSeconds);
        const y = toYP(ev.pressure);
        ctx.fillStyle = pal.channelFlag;
        ctx.beginPath();
        ctx.arc(x, y, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = isLight ? "#ffffff" : "#020617";
        ctx.lineWidth = 1.2;
        ctx.stroke();
      });
    }

    // Hover crosshair
    if (inspectScrubTime !== null && inspectScrubTime >= 0 && inspectScrubTime <= maxT) {
      const cx = toX(inspectScrubTime);
      ctx.save();
      ctx.strokeStyle = isLight ? "rgba(15,23,42,0.45)" : "rgba(248,250,252,0.45)";
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(cx, padTop);
      ctx.lineTo(cx, padTop + plotH);
      ctx.stroke();
      ctx.restore();
    }
  }, [
    rightPaneMode,
    editingShot,
    selectedShot,
    inspectVisibility,
    inspectingDRdt,
    inspectingChannelEvents,
    inspectingStepExits,
    inspectScrubTime,
    showRefOverlay,
    showInspectTunnel,
    effectiveRefConfig,
    inspectRefEnvelope,
    activeRefAlert,
    selectedInspectTrigger,
    inspectCanvasSize,
    inspectRepaintTick,
    theme,
    isLight,
  ]);

  const handleInspectPointer = (clientX: number) => {
    const canvas = inspectCanvasRef.current;
    if (!canvas || !selectedShot?.telemetry?.length) return;
    const rect = canvas.getBoundingClientRect();
    const padLeft = 40;
    const padRight = inspectVisibility.weight || inspectVisibility.temperature ? 38 : 18;
    const plotW = Math.max(40, rect.width - padLeft - padRight);
    const rel = Math.max(0, Math.min(1, (clientX - rect.left - padLeft) / plotW));
    const finalT = Math.max(1, selectedShot.telemetry[selectedShot.telemetry.length - 1].timeSeconds);
    const maxT = Math.ceil(finalT / 5) * 5;
    setInspectScrubTime(rel * maxT);
  };

  const canCompareLast3 = useMemo(() => {
    const targetBean = selectedBean || activeBeanName || selectedShot?.beanName;
    return findLastNShotsOfSameBean(shots, targetBean, 3).length >= 2;
  }, [shots, selectedBean, activeBeanName, selectedShot?.beanName]);

  if (!isOpen) return null;

  const drawerContent = (
    <div
      className={
        embedded
          ? `w-full h-full flex flex-col min-h-0 border rounded-2xl p-3 lg:p-4 shadow-2xl overflow-hidden select-none ${cPanel}`
          : `w-[min(1180px,96vw)] h-full border-r shadow-2xl flex flex-col p-4 min-h-0 select-none ${cPanel}`
      }
    >
      {/* TOP HEADER & KPI STRIP */}
      <div className={`flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b shrink-0 ${cBorder}`}>
        <div className="flex items-center gap-3 min-w-0">
          <div className="min-w-0">
            <h2 className={`text-sm sm:text-base font-bold flex items-center space-x-2 ${cText}`}>
              <History className="w-4 h-4 text-amber-500 shrink-0" />
              <span className="truncate">Shot History & Multi-Shot Comparator</span>
            </h2>
            <div className={`text-[10.5px] font-mono flex flex-wrap items-center gap-x-2 mt-0.5 ${cMuted}`}>
              <span>
                <strong className={cText}>{kpiSummary.count}</strong> shots
              </span>
              {kpiSummary.avgDuration > 0 && (
                <span>
                  · Avg <strong className={cText}>{kpiSummary.avgDuration.toFixed(1)}s</strong>
                </span>
              )}
              {kpiSummary.avgEy !== null && (
                <span>
                  · Avg EY <strong className="text-amber-500">{kpiSummary.avgEy.toFixed(1)}%</strong>
                </span>
              )}
              {kpiSummary.bestShot && (
                <span>
                  · Best{" "}
                  <strong className="text-amber-500">
                    ★ {(kpiSummary.bestShot.rating || 0).toFixed(1)}
                  </strong>
                  {kpiSummary.topGrind ? ` @ ${kpiSummary.topGrind}` : ""}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={!canCompareLast3}
            onClick={handleCompareLast3}
            className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold flex items-center space-x-1.5 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              isLight
                ? "bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-800"
                : "bg-amber-500/15 hover:bg-amber-500/25 border-amber-500/50 text-amber-300"
            }`}
            title="Select & overlay the last 3 shots of the active or selected coffee bean"
          >
            <Layers className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Compare Last 3</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className={`px-2.5 py-1.5 rounded-xl border text-xs font-semibold flex items-center space-x-1 cursor-pointer transition-colors shadow-sm ${
              isLight
                ? "bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-300"
                : "bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white border-slate-600"
            }`}
            title="Return to cockpit graph"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Back</span>
          </button>
        </div>
      </div>

      {/* STICKY MULTI-SHOT COMPARE TRAY (hidden in compare mode since MultiShotComparePanel renders the rich interactive legend) */}
      {compareIds.length > 0 && rightPaneMode !== "compare" && (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 my-2 px-2.5 py-1.5 rounded-xl border shrink-0 ${
            isLight
              ? "bg-slate-50 border-slate-300"
              : "bg-slate-950/75 border-slate-700/80"
          }`}
        >
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <span className={`text-[10px] font-mono uppercase font-bold tracking-wider ${cMuted}`}>
              Compare ({compareIds.length}/{MAX_COMPARE_SHOTS}):
            </span>
            {compareShots.map((shot, idx) => {
              const colorHex = getShotColorHex(idx, theme);
              return (
                <span
                  key={shot.id}
                  className={`inline-flex items-center space-x-1 pl-1.5 pr-1 py-0.5 rounded-lg border text-[10.5px] font-mono ${
                    isLight ? "bg-white text-slate-800 border-slate-300" : "bg-slate-900 text-slate-100 border-slate-700"
                  }`}
                  style={{ borderColor: colorHex }}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: colorHex }}
                  />
                  <span className="font-bold" style={{ color: colorHex }}>
                    #{idx + 1}
                  </span>
                  <span className="truncate max-w-[110px]">{shot.beanName}</span>
                  <span className={`text-[9.5px] ${cMuted}`}>@{shot.grindSetting}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveCompareShot(shot.id)}
                    className="ml-0.5 p-0.5 rounded hover:bg-rose-500/20 hover:text-rose-400 cursor-pointer"
                    title="Remove from comparison"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </span>
              );
            })}
            {compareLimitToast && (
              <span className="text-[10px] font-semibold text-rose-400">
                Max {MAX_COMPARE_SHOTS} shots
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={compareShots.length < 2}
              onClick={() => {
                setEditingShot(null);
                setRightPaneMode("compare");
              }}
              className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px] flex items-center space-x-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-all"
              title={
                compareShots.length < 2
                  ? "Select at least 2 shots to overlay"
                  : "Open Multi-Shot Graph Overlay Comparator"
              }
            >
              <Layers className="w-3 h-3" />
              <span>Overlay ({compareShots.length})</span>
            </button>
            <button
              type="button"
              onClick={handleClearCompare}
              className={`px-2 py-1 rounded-lg border text-[10.5px] font-semibold cursor-pointer ${cPillIdle}`}
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* SPLIT-PANE MASTER-DETAIL BODY */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 min-h-0 flex-1 overflow-hidden mt-2">
        {/* LEFT MASTER LIST */}
        <div className="lg:col-span-5 flex flex-col min-h-0 overflow-hidden pr-0.5">
          {/* Search Input (touch-safe autoFocus) */}
          <div className="relative shrink-0">
            <Search className={`w-3.5 h-3.5 absolute left-2.5 top-2.5 ${cMuted}`} />
            <input
              type="text"
              autoFocus={shouldAutoFocusSearch()}
              placeholder="Search coffee, roaster, profile, notes, grind..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className={`w-full pl-8 pr-7 py-1.5 rounded-xl border text-xs focus:outline-none focus:border-amber-500/70 ${cInput}`}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className={`absolute right-2 top-2 cursor-pointer ${cMuted} hover:text-amber-500`}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Quick Filter Pills */}
          <div className="flex flex-wrap items-center gap-1 my-1.5 shrink-0 text-[10px]">
            {activeBeanName && (
              <button
                type="button"
                onClick={() =>
                  setSelectedBean(selectedBean === activeBeanName ? undefined : activeBeanName)
                }
                className={`px-2 py-0.5 rounded-md border font-semibold cursor-pointer transition-all ${
                  selectedBean === activeBeanName
                    ? "bg-amber-500/25 border-amber-400 text-amber-500 font-bold"
                    : cPillIdle
                }`}
              >
                Active Bean
              </button>
            )}
            <button
              type="button"
              onClick={() => setGoldenOnly((v) => !v)}
              className={`px-2 py-0.5 rounded-md border font-semibold flex items-center space-x-1 cursor-pointer transition-all ${
                goldenOnly
                  ? "bg-amber-500/25 border-amber-400 text-amber-500 font-bold"
                  : cPillIdle
              }`}
            >
              <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400" />
              <span>Golden</span>
            </button>
            <button
              type="button"
              onClick={() => setMinRating(minRating === 9.0 ? undefined : 9.0)}
              className={`px-2 py-0.5 rounded-md border font-semibold cursor-pointer transition-all ${
                minRating === 9.0
                  ? "bg-amber-500/25 border-amber-400 text-amber-500 font-bold"
                  : cPillIdle
              }`}
            >
              9.0+
            </button>
            <button
              type="button"
              onClick={() => setChannelFilter(channelFilter === "clean" ? "all" : "clean")}
              className={`px-2 py-0.5 rounded-md border font-semibold cursor-pointer transition-all ${
                channelFilter === "clean"
                  ? "bg-emerald-500/20 border-emerald-500 text-emerald-500 font-bold"
                  : cPillIdle
              }`}
            >
              Clean
            </button>
            <button
              type="button"
              onClick={() =>
                setChannelFilter(channelFilter === "channeled" ? "all" : "channeled")
              }
              className={`px-2 py-0.5 rounded-md border font-semibold flex items-center space-x-0.5 cursor-pointer transition-all ${
                channelFilter === "channeled"
                  ? "bg-rose-500/20 border-rose-500 text-rose-400 font-bold"
                  : cPillIdle
              }`}
            >
              <AlertTriangle className="w-2.5 h-2.5" />
              <span>Channeled</span>
            </button>
            {activeBaristaId && (
              <button
                type="button"
                onClick={() =>
                  setSelectedBaristaFilter(selectedBaristaFilter === "mine" ? "all" : "mine")
                }
                className={`px-2 py-0.5 rounded-md border font-semibold cursor-pointer transition-all ${
                  selectedBaristaFilter === "mine"
                    ? "bg-cyan-500/20 border-cyan-400 text-cyan-400 font-bold"
                    : cPillIdle
                }`}
              >
                My Shots
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowAdvancedFilters((v) => !v)}
              className={`px-2 py-0.5 rounded-md border font-semibold flex items-center space-x-1 cursor-pointer transition-all ${
                showAdvancedFilters || advancedFilterCount > 0
                  ? "bg-cyan-500/20 border-cyan-500/60 text-cyan-500 font-bold"
                  : cPillIdle
              }`}
            >
              <SlidersHorizontal className="w-2.5 h-2.5" />
              <span>Filters{advancedFilterCount > 0 ? ` (${advancedFilterCount})` : ""}</span>
              {showAdvancedFilters ? (
                <ChevronUp className="w-2.5 h-2.5" />
              ) : (
                <ChevronDown className="w-2.5 h-2.5" />
              )}
            </button>
          </div>

          {/* Collapsible Advanced Filters */}
          {showAdvancedFilters && (
            <div className={`space-y-2 p-2.5 mb-1.5 rounded-xl border shrink-0 text-[10px] ${cSub}`}>
              {/* Coffee Bean chips */}
              <div className="flex flex-wrap items-center gap-1">
                <span className="text-amber-500 font-bold uppercase mr-0.5">Bean:</span>
                <button
                  type="button"
                  onClick={() => setSelectedBean(undefined)}
                  className={`px-1.5 py-0.5 rounded border cursor-pointer ${
                    !selectedBean ? "bg-amber-500/25 border-amber-400 text-amber-500 font-bold" : cPillIdle
                  }`}
                >
                  All
                </button>
                {distinctBeans.map((b) => (
                  <button
                    key={b.name}
                    type="button"
                    onClick={() => setSelectedBean(selectedBean === b.name ? undefined : b.name)}
                    className={`px-1.5 py-0.5 rounded border cursor-pointer ${
                      selectedBean === b.name
                        ? "bg-amber-500/25 border-amber-400 text-amber-500 font-bold"
                        : cPillIdle
                    }`}
                  >
                    {b.name}
                  </button>
                ))}
                {customCoffeeTags.map((tag) => (
                  <span key={tag} className="inline-flex items-center">
                    <button
                      type="button"
                      onClick={() => setSelectedBean(selectedBean === tag ? undefined : tag)}
                      className={`px-1.5 py-0.5 rounded border cursor-pointer ${
                        selectedBean === tag
                          ? "bg-amber-500/25 border-amber-400 text-amber-500 font-bold"
                          : cPillIdle
                      }`}
                    >
                      {tag}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveCoffeeTag(tag)}
                      className="ml-0.5 w-3 h-3 rounded-full bg-rose-500/30 text-rose-300 flex items-center justify-center cursor-pointer"
                      title={`Remove tag "${tag}"`}
                    >
                      ×
                    </button>
                  </span>
                ))}
                {isAddingCoffeeTag ? (
                  <span className="inline-flex items-center space-x-1">
                    <input
                      type="text"
                      autoFocus
                      placeholder="Tag..."
                      value={newCoffeeTagInput}
                      onChange={(e) => setNewCoffeeTagInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleAddCoffeeTag(newCoffeeTagInput);
                        else if (e.key === "Escape") setIsAddingCoffeeTag(false);
                      }}
                      className={`w-16 px-1 py-0.5 rounded border ${cInput}`}
                    />
                    <button type="button" onClick={() => handleAddCoffeeTag(newCoffeeTagInput)} className="text-amber-500 cursor-pointer">
                      <Check className="w-3 h-3" />
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsAddingCoffeeTag(true)}
                    className="px-1.5 py-0.5 rounded border border-dashed border-amber-500/40 text-amber-500 cursor-pointer flex items-center"
                  >
                    <Plus className="w-2.5 h-2.5" />
                  </button>
                )}
              </div>

              {/* Profile chips */}
              <div className="flex flex-wrap items-center gap-1">
                <span className="text-cyan-500 font-bold uppercase mr-0.5">Profile:</span>
                <button
                  type="button"
                  onClick={() => setSelectedProfile(undefined)}
                  className={`px-1.5 py-0.5 rounded border cursor-pointer ${
                    !selectedProfile ? "bg-cyan-500/25 border-cyan-400 text-cyan-500 font-bold" : cPillIdle
                  }`}
                >
                  All
                </button>
                {distinctProfiles.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setSelectedProfile(selectedProfile === p ? undefined : p)}
                    className={`px-1.5 py-0.5 rounded border cursor-pointer ${
                      selectedProfile === p
                        ? "bg-cyan-500/25 border-cyan-400 text-cyan-500 font-bold"
                        : cPillIdle
                    }`}
                  >
                    {p}
                  </button>
                ))}
                {customProfileTags.map((tag) => (
                  <span key={tag} className="inline-flex items-center">
                    <button
                      type="button"
                      onClick={() => setSelectedProfile(selectedProfile === tag ? undefined : tag)}
                      className={`px-1.5 py-0.5 rounded border cursor-pointer ${
                        selectedProfile === tag
                          ? "bg-cyan-500/25 border-cyan-400 text-cyan-500 font-bold"
                          : cPillIdle
                      }`}
                    >
                      {tag}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveProfileTag(tag)}
                      className="ml-0.5 w-3 h-3 rounded-full bg-rose-500/30 text-rose-300 flex items-center justify-center cursor-pointer"
                    >
                      ×
                    </button>
                  </span>
                ))}
                {isAddingProfileTag ? (
                  <span className="inline-flex items-center space-x-1">
                    <input
                      type="text"
                      autoFocus
                      placeholder="Tag..."
                      value={newProfileTagInput}
                      onChange={(e) => setNewProfileTagInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleAddProfileTag(newProfileTagInput);
                        else if (e.key === "Escape") setIsAddingProfileTag(false);
                      }}
                      className={`w-16 px-1 py-0.5 rounded border ${cInput}`}
                    />
                    <button type="button" onClick={() => handleAddProfileTag(newProfileTagInput)} className="text-cyan-500 cursor-pointer">
                      <Check className="w-3 h-3" />
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsAddingProfileTag(true)}
                    className="px-1.5 py-0.5 rounded border border-dashed border-cyan-500/40 text-cyan-500 cursor-pointer flex items-center"
                  >
                    <Plus className="w-2.5 h-2.5" />
                  </button>
                )}
              </div>

              {/* Date Range + Barista/Guest */}
              <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-500/20">
                <div className="flex items-center space-x-0.5">
                  {(
                    [
                      { id: "all", label: "All" },
                      { id: "today", label: "Today" },
                      { id: "week", label: "7d" },
                      { id: "month", label: "30d" },
                    ] as const
                  ).map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setDateRange(r.id)}
                      className={`px-1.5 py-0.5 rounded font-mono cursor-pointer ${
                        dateRange === r.id
                          ? "bg-amber-500/30 text-amber-500 font-bold"
                          : cMuted
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
                {baristas.length > 0 && (
                  <select
                    value={selectedBaristaFilter}
                    onChange={(e) => setSelectedBaristaFilter(e.target.value)}
                    className={`rounded border px-1.5 py-0.5 ${cInput}`}
                  >
                    <option value="all">All Baristas</option>
                    {activeBaristaId && <option value="mine">My Shots</option>}
                    {baristas.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                )}
                {customers.length > 0 && (
                  <select
                    value={selectedCustomerFilter}
                    onChange={(e) => setSelectedCustomerFilter(e.target.value)}
                    className={`rounded border px-1.5 py-0.5 ${cInput}`}
                  >
                    <option value="all">All Drinkers</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.fullName}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>
          )}

          {/* Grouping, Density & Sort Bar */}
          <div className={`flex items-center justify-between gap-1.5 pb-1.5 border-b shrink-0 text-[10px] ${cBorder}`}>
            <div className="flex items-center gap-1">
              <span className={cMuted}>Group:</span>
              {(
                [
                  { id: "none", label: "All" },
                  { id: "day", label: "Day" },
                  { id: "bean", label: "Bean" },
                ] as const
              ).map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setGroupBy(g.id)}
                  className={`px-1.5 py-0.5 rounded border font-semibold cursor-pointer ${
                    groupBy === g.id
                      ? "bg-amber-500/25 border-amber-400 text-amber-500 font-bold"
                      : cPillIdle
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setDensity((d) => (d === "compact" ? "cards" : "compact"))}
                className={`p-1 rounded border cursor-pointer ${cPillIdle}`}
                title={`Switch to ${density === "compact" ? "Card" : "Compact"} view`}
              >
                {density === "compact" ? (
                  <LayoutList className="w-3 h-3" />
                ) : (
                  <Rows3 className="w-3 h-3" />
                )}
              </button>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                className={`rounded border px-1.5 py-0.5 text-[10px] focus:outline-none ${cInput}`}
              >
                <option value="newest">Newest</option>
                <option value="oldest">Oldest</option>
                <option value="rating">Rating</option>
                <option value="fastest">Fastest</option>
                <option value="time">Longest</option>
                <option value="yield">Yield</option>
              </select>
            </div>
          </div>

          {/* Scrollable Grouped Shot List */}
          <ScrollHintArea
            className="flex-1 overflow-y-auto space-y-2 mt-1.5 pr-1 min-h-0"
            theme={theme}
            compact
          >
            {filteredShots.length === 0 ? (
              <div className={`h-40 flex flex-col items-center justify-center text-center p-4 rounded-2xl border ${cSub}`}>
                <Coffee className={`w-7 h-7 mb-1.5 opacity-50 ${cMuted}`} />
                <span className={`text-xs font-semibold ${cText}`}>No shots match your filters</span>
                <p className={`text-[10.5px] mt-0.5 ${cMuted}`}>
                  Try clearing search or filter chips to browse the full archive.
                </p>
              </div>
            ) : (
              groupedShots.map((group) => (
                <div key={group.key} className="space-y-1.5">
                  {groupBy !== "none" && (
                    <div
                      className={`sticky top-0 z-10 flex items-center justify-between px-2 py-0.5 rounded-md text-[10px] font-mono uppercase tracking-wider backdrop-blur-sm ${
                        isLight
                          ? "bg-slate-100/95 text-slate-600"
                          : "bg-slate-950/90 text-slate-400"
                      }`}
                    >
                      <span className="font-bold truncate">{group.label}</span>
                      <span className="shrink-0 ml-2">{group.subtitle}</span>
                    </div>
                  )}

                  {group.shots.map((shot) => {
                    const compareIdx = compareIds.indexOf(shot.id);
                    const isCompared = compareIdx >= 0;
                    const compareColor = isCompared ? getShotColorHex(compareIdx, theme) : undefined;
                    const isSelected = selectedShot?.id === shot.id && rightPaneMode === "inspect";

                    return (
                      <div
                        key={shot.id}
                        onClick={() => {
                          setSelectedShotId(shot.id);
                          setInspectScrubTime(null);
                          setEditingShot(null);
                          setRightPaneMode("inspect");
                        }}
                        className={`rounded-xl border transition-all cursor-pointer ${
                          density === "compact" ? "p-2" : "p-2.5 space-y-1.5"
                        } ${isSelected ? cRowActive : cRowIdle}`}
                        style={
                          isCompared && !isSelected
                            ? { borderColor: compareColor }
                            : undefined
                        }
                      >
                        <div className="flex items-center gap-2">
                          {/* Color-coded Compare Checkbox (#1..#5) */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleCompare(shot.id);
                            }}
                            className={`w-6 h-6 rounded-lg border flex items-center justify-center text-[10px] font-mono font-bold shrink-0 cursor-pointer transition-all ${
                              isCompared
                                ? "text-slate-950 border-transparent shadow-sm"
                                : isLight
                                ? "bg-slate-50 border-slate-300 text-slate-400 hover:border-amber-500 hover:text-amber-600"
                                : "bg-decent-dark border-decent-border text-slate-400 hover:border-amber-400 hover:text-amber-300"
                            }`}
                            style={
                              isCompared
                                ? { backgroundColor: compareColor }
                                : undefined
                            }
                            title={
                              isCompared
                                ? `Shot #${compareIdx + 1} in Compare — click to remove`
                                : `Add to Overlay Compare (up to ${MAX_COMPARE_SHOTS})`
                            }
                          >
                            {isCompared ? `#${compareIdx + 1}` : "+"}
                          </button>

                          {/* Core Text Block */}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1">
                              <div className="flex items-center gap-1 min-w-0">
                                {shot.isGoldenShot && (
                                  <Star className="w-3 h-3 fill-amber-400 text-amber-400 shrink-0" />
                                )}
                                <span className={`text-[11.5px] font-bold truncate ${cText}`}>
                                  {shot.beanName}
                                </span>
                                {shot.channelDetected && (
                                  <AlertTriangle className="w-3 h-3 text-rose-400 shrink-0" />
                                )}
                              </div>
                              <span className="text-[10.5px] font-mono font-bold text-amber-500 shrink-0">
                                ★{(shot.rating != null ? shot.rating : 5).toFixed(1)}
                              </span>
                            </div>

                            <div className={`text-[9.5px] font-mono truncate flex items-center gap-x-1.5 ${cMuted}`}>
                              <span className={isLight ? "text-cyan-700" : "text-cyan-300"}>
                                {shot.profileTitle}
                              </span>
                              <span>·</span>
                              <span>
                                {(shot.actualDose ?? 18).toFixed(1)}→{(shot.actualYield ?? 0).toFixed(1)}g
                              </span>
                              <span>·</span>
                              <span>{(shot.durationSeconds ?? 0).toFixed(1)}s</span>
                              {shot.grindSetting && (
                                <>
                                  <span>·</span>
                                  <span>@{shot.grindSetting}</span>
                                </>
                              )}
                            </div>

                            {density === "cards" && (
                              <div className={`text-[9.5px] mt-1 flex flex-wrap items-center gap-1 ${cMuted}`}>
                                <span>{shot.roaster}</span>
                                <span>·</span>
                                <span>{shot.dateFormatted}</span>
                                {Boolean(shot.extras?.baristaName) && (
                                  <span className="px-1 rounded bg-amber-500/15 text-amber-500 font-semibold">
                                    {String(shot.extras?.baristaName)}
                                  </span>
                                )}
                                {Boolean(shot.extras?.customerName) && (
                                  <span className="px-1 rounded bg-cyan-500/15 text-cyan-500 font-semibold">
                                    {String(shot.extras?.customerName)}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>

                          {/* Mini Sparkline */}
                          <ShotMiniCurve
                            telemetry={shot.telemetry}
                            width={density === "compact" ? 56 : 86}
                            height={density === "compact" ? 24 : 32}
                            theme={theme}
                          />
                        </div>

                        {density === "cards" && shot.baristaNotes && (
                          <p className={`text-[10px] italic truncate pl-8 ${cMuted}`}>
                            "{shot.baristaNotes}"
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))
            )}
          </ScrollHintArea>
        </div>

        {/* RIGHT LIVE STAGE: INSPECTOR / MULTI-SHOT OVERLAY / EDIT FORM */}
        <div
          className={`lg:col-span-7 flex flex-col min-h-0 overflow-hidden rounded-2xl border p-3 ${
            isLight
              ? "bg-slate-50/70 border-slate-200"
              : "bg-slate-950/55 border-slate-800/80"
          }`}
        >
          {/* MODE 3: FULL 4-SECTION EDIT SHOT FORM */}
          {editingShot ? (
            <div className="flex flex-col h-full min-h-0 space-y-2.5">
              <div className={`flex items-center justify-between pb-2 border-b shrink-0 ${cBorder}`}>
                <button
                  type="button"
                  onClick={() => setEditingShot(null)}
                  className={`flex items-center space-x-1 text-xs cursor-pointer ${cMuted} hover:text-amber-500`}
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Back to Shot</span>
                </button>
                <span className="text-xs font-bold text-amber-500 font-mono uppercase tracking-wider flex items-center space-x-1.5">
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit Shot Data</span>
                </span>
                <span className={`text-[10px] font-mono ${cMuted}`}>{editingShot.dateFormatted}</span>
              </div>

              <ScrollHintArea
                className="flex-1 overflow-y-auto space-y-3 pr-1 text-xs min-h-0"
                theme={theme}
              >
                {/* SECTION 1: Coffee Bean & Terroir */}
                <div className={`p-3 rounded-2xl border space-y-2 ${cSub}`}>
                  <div className="flex items-center space-x-2 text-amber-500 font-bold uppercase tracking-wider text-[11px]">
                    <Coffee className="w-3.5 h-3.5" />
                    <span>Coffee & Terroir</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className={`text-[10px] block mb-0.5 ${cMuted}`}>Coffee / Lot Name</label>
                      <input
                        type="text"
                        value={editBeanName}
                        onChange={(e) => setEditBeanName(e.target.value)}
                        placeholder="e.g. Worka Sakaro"
                        className={`w-full px-2 py-1 rounded-lg border text-xs ${cInput}`}
                      />
                    </div>
                    <div>
                      <label className={`text-[10px] block mb-0.5 ${cMuted}`}>Roaster</label>
                      <input
                        type="text"
                        value={editRoaster}
                        onChange={(e) => setEditRoaster(e.target.value)}
                        placeholder="e.g. Sey Coffee"
                        className={`w-full px-2 py-1 rounded-lg border text-xs ${cInput}`}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className={`text-[10px] block mb-0.5 ${cMuted}`}>Country / Origin</label>
                      <input
                        type="text"
                        value={editCountry}
                        onChange={(e) => setEditCountry(e.target.value)}
                        placeholder="e.g. Ethiopia"
                        className={`w-full px-2 py-1 rounded-lg border text-xs ${cInput}`}
                      />
                    </div>
                    <div>
                      <label className={`text-[10px] block mb-0.5 ${cMuted}`}>Process</label>
                      <input
                        type="text"
                        value={editProcess}
                        onChange={(e) => setEditProcess(e.target.value)}
                        placeholder="e.g. Washed / Natural"
                        className={`w-full px-2 py-1 rounded-lg border text-xs ${cInput}`}
                      />
                    </div>
                    <div>
                      <label className={`text-[10px] block mb-0.5 ${cMuted}`}>Roast Date</label>
                      <input
                        type="date"
                        value={editRoastDate}
                        onChange={(e) => setEditRoastDate(e.target.value)}
                        className={`w-full px-2 py-1 rounded-lg border text-xs ${cInput}`}
                      />
                    </div>
                  </div>
                </div>

                {/* SECTION 2: Equipment & Recipe */}
                <div className={`p-3 rounded-2xl border space-y-2 ${cSub}`}>
                  <div className="flex items-center justify-between text-cyan-500 font-bold uppercase tracking-wider text-[11px]">
                    <div className="flex items-center space-x-1.5">
                      <Wrench className="w-3.5 h-3.5" />
                      <span>Equipment & Recipe</span>
                    </div>
                    <span className={`font-mono text-[10px] truncate max-w-[220px] ${cMuted}`}>
                      {editingShot.profileTitle}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className={`text-[10px] block mb-0.5 ${cMuted}`}>Grinder</label>
                      <input
                        type="text"
                        value={editGrinder}
                        onChange={(e) => setEditGrinder(e.target.value)}
                        placeholder="e.g. Lagom P64"
                        className={`w-full px-2 py-1 rounded-lg border text-xs ${cInput}`}
                      />
                    </div>
                    <div>
                      <label className={`text-[10px] block mb-0.5 ${cMuted}`}>Burrs</label>
                      <input
                        type="text"
                        value={editBurrs}
                        onChange={(e) => setEditBurrs(e.target.value)}
                        placeholder="e.g. SSP 64mm Cast"
                        className={`w-full px-2 py-1 rounded-lg border text-xs ${cInput}`}
                      />
                    </div>
                    <div>
                      <label className={`text-[10px] block mb-0.5 ${cMuted}`}>Scale</label>
                      <input
                        type="text"
                        value={editScale}
                        onChange={(e) => setEditScale(e.target.value)}
                        placeholder="e.g. Decent Scale"
                        className={`w-full px-2 py-1 rounded-lg border text-xs ${cInput}`}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className={`text-[10px] block mb-0.5 ${cMuted}`}>Basket</label>
                      <input
                        type="text"
                        value={editBasket}
                        onChange={(e) => setEditBasket(e.target.value)}
                        placeholder="e.g. CB 18g"
                        className={`w-full px-2 py-1 rounded-lg border text-xs ${cInput}`}
                      />
                    </div>
                    <div>
                      <label className={`text-[10px] block mb-0.5 ${cMuted}`}>Grind Setting</label>
                      <input
                        type="text"
                        value={editGrindSetting}
                        onChange={(e) => setEditGrindSetting(e.target.value)}
                        placeholder="e.g. 4.2"
                        className={`w-full px-2 py-1 rounded-lg border text-xs font-mono ${cInput}`}
                      />
                    </div>
                    <div>
                      <label className={`text-[10px] block mb-0.5 ${cMuted}`}>Water Temp (°C)</label>
                      <input
                        type="number"
                        step="0.5"
                        value={editWaterTemp}
                        onChange={(e) => setEditWaterTemp(parseFloat(e.target.value) || 93.0)}
                        className={`w-full px-2 py-1 rounded-lg border text-xs font-mono ${cInput}`}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    <div>
                      <label className={`text-[10px] block mb-0.5 ${cMuted}`}>Tamper(s)</label>
                      <input
                        type="text"
                        value={editTampers}
                        onChange={(e) => setEditTampers(e.target.value)}
                        placeholder="Normcore V4"
                        className={`w-full px-2 py-1 rounded-lg border text-xs ${cInput}`}
                      />
                    </div>
                    <div>
                      <label className={`text-[10px] block mb-0.5 ${cMuted}`}>Distributor(s)</label>
                      <input
                        type="text"
                        value={editDistributors}
                        onChange={(e) => setEditDistributors(e.target.value)}
                        placeholder="OCD"
                        className={`w-full px-2 py-1 rounded-lg border text-xs ${cInput}`}
                      />
                    </div>
                    <div>
                      <label className={`text-[10px] block mb-0.5 ${cMuted}`}>WDT Tool(s)</label>
                      <input
                        type="text"
                        value={editWdt}
                        onChange={(e) => setEditWdt(e.target.value)}
                        placeholder="AutoComb"
                        className={`w-full px-2 py-1 rounded-lg border text-xs ${cInput}`}
                      />
                    </div>
                    <div>
                      <label className={`text-[10px] block mb-0.5 ${cMuted}`}>RDT Prep</label>
                      <input
                        type="text"
                        value={editRdt}
                        onChange={(e) => setEditRdt(e.target.value)}
                        placeholder="2 Sprays"
                        className={`w-full px-2 py-1 rounded-lg border text-xs ${cInput}`}
                      />
                    </div>
                  </div>
                  <div className={`grid grid-cols-3 gap-2 pt-1.5 border-t items-center ${cBorder}`}>
                    <div>
                      <label className={`text-[10px] block mb-0.5 ${cMuted}`}>Dose (g)</label>
                      <input
                        type="number"
                        step="0.1"
                        value={editActualDose}
                        onChange={(e) => handleDoseChange(parseFloat(e.target.value) || 18.0)}
                        className={`w-full px-2 py-1 rounded-lg border text-xs font-mono font-bold ${cInput}`}
                      />
                    </div>
                    <div>
                      <label className={`text-[10px] block mb-0.5 ${cMuted}`}>Actual Yield (g)</label>
                      <input
                        type="number"
                        step="0.1"
                        value={editActualYield}
                        onChange={(e) => handleYieldChange(parseFloat(e.target.value) || 36.0)}
                        className={`w-full px-2 py-1 rounded-lg border text-xs font-mono font-bold ${cInput}`}
                      />
                    </div>
                    <div className="pt-2 text-center">
                      <span className={`text-[10px] block uppercase ${cMuted}`}>Ratio</span>
                      <span className="text-amber-500 font-mono font-bold text-sm">
                        1:{editActualDose > 0 ? (editActualYield / editActualDose).toFixed(2) : "2.0"}
                      </span>
                    </div>
                  </div>
                </div>

                {/* SECTION 3: Refractometer & Extraction */}
                <div className={`p-3 rounded-2xl border space-y-2 ${cSub}`}>
                  <div className="flex items-center justify-between text-emerald-500 font-bold uppercase tracking-wider text-[11px]">
                    <span>Refractometer & Extraction</span>
                    <span className={`font-mono text-[10px] ${cMuted}`}>
                      EY% = (Yield × TDS) / Dose
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 items-center">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className={`text-[10px] ${cMuted}`}>TDS (%)</label>
                        <span className="font-mono font-bold text-cyan-500 text-xs">
                          {editTds.toFixed(1)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min="6.0"
                        max="14.0"
                        step="0.1"
                        value={editTds}
                        onChange={(e) => handleTdsChange(parseFloat(e.target.value))}
                        className="w-full accent-cyan-400 h-1.5 rounded cursor-pointer"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className={`text-[10px] ${cMuted}`}>Extraction Yield (EY%)</label>
                        <span className="font-mono font-bold text-amber-500 text-xs">
                          {editEy.toFixed(2)}%
                        </span>
                      </div>
                      <input
                        type="number"
                        step="0.1"
                        value={editEy}
                        onChange={(e) => setEditEy(parseFloat(e.target.value) || 0)}
                        className={`w-full px-2 py-1 rounded-lg border text-xs font-mono font-bold ${cInput}`}
                      />
                    </div>
                  </div>
                </div>

                {/* SECTION 4: Sensory Descriptors & Rating */}
                <div className={`p-3 rounded-2xl border space-y-2 ${cSub}`}>
                  <div className="flex items-center justify-between text-amber-500 font-bold uppercase tracking-wider text-[11px]">
                    <span>Sensory Descriptors & Rating</span>
                    <span className={`font-mono font-bold text-sm flex items-center gap-1 ${cText}`}>
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                      {editRating.toFixed(1)} / 10
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0.0"
                    max="10.0"
                    step="0.5"
                    value={editRating}
                    onChange={(e) => setEditRating(parseFloat(e.target.value))}
                    className="w-full accent-amber-400 h-1.5 rounded cursor-pointer"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {editTags.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center space-x-1 text-xs px-2 py-0.5 rounded-lg bg-amber-500/20 text-amber-500 border border-amber-500/40"
                      >
                        <span>{tag}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveEditTag(tag)}
                          className="hover:text-rose-400 font-bold ml-1 cursor-pointer"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                    {isAddingEditTag ? (
                      <span className="inline-flex items-center space-x-1">
                        <input
                          type="text"
                          autoFocus
                          placeholder="Add tag..."
                          value={newEditTagInput}
                          onChange={(e) => setNewEditTagInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") handleAddEditTag(newEditTagInput);
                            else if (e.key === "Escape") setIsAddingEditTag(false);
                          }}
                          className={`w-20 px-1.5 py-0.5 rounded border text-xs ${cInput}`}
                        />
                        <button type="button" onClick={() => handleAddEditTag(newEditTagInput)} className="text-amber-500 cursor-pointer">
                          <Check className="w-3 h-3" />
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setIsAddingEditTag(true)}
                        className="px-2 py-0.5 rounded-lg border border-dashed border-amber-500/40 text-amber-500 text-xs flex items-center space-x-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Add Tag</span>
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {["Sweet", "Bright", "Floral", "Fruity", "Chocolate", "Clean", "Complex", "Juicy", "Balanced"].map(
                      (s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => handleAddEditTag(s)}
                          className={`text-[9.5px] px-2 py-0.5 rounded-md border cursor-pointer ${
                            editTags.includes(s)
                              ? "bg-amber-500/30 text-amber-500 border-amber-400 font-semibold"
                              : cPillIdle
                          }`}
                        >
                          +{s}
                        </button>
                      )
                    )}
                  </div>
                  <textarea
                    rows={2}
                    value={editBaristaNotes}
                    onChange={(e) => setEditBaristaNotes(e.target.value)}
                    placeholder="Describe puck prep, channel resistance, mouthfeel, or finish..."
                    className={`w-full px-2.5 py-1.5 rounded-xl border text-xs ${cInput}`}
                  />
                </div>
              </ScrollHintArea>

              <div className={`pt-2 flex items-center justify-between border-t shrink-0 ${cBorder}`}>
                <button
                  type="button"
                  onClick={() => setEditingShot(null)}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${cPillIdle}`}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveEdit}
                  className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-slate-950 text-xs font-bold flex items-center space-x-1.5 shadow-md cursor-pointer"
                >
                  <Check className="w-4 h-4 stroke-[3]" />
                  <span>
                    {showSavedToast ? "✓ Saved to Decaid & DYE2!" : "Save & Sync to Decaid & DYE2"}
                  </span>
                </button>
              </div>
            </div>
          ) : (
            /* RIGHT STAGE TABS: INSPECT vs OVERLAY COMPARE */
            <>
              <div className={`flex flex-wrap items-center justify-between gap-2 pb-2 mb-2 border-b shrink-0 ${cBorder}`}>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setRightPaneMode("inspect")}
                    className={`px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer transition-all ${
                      rightPaneMode === "inspect"
                        ? isLight
                          ? "bg-amber-50 border-amber-500 text-amber-800 font-bold"
                          : "bg-amber-500/20 border-amber-400 text-amber-200 font-bold"
                        : cPillIdle
                    }`}
                  >
                    Inspect Shot
                  </button>
                  <button
                    type="button"
                    disabled={compareShots.length < 2}
                    onClick={() => setRightPaneMode("compare")}
                    className={`px-2.5 py-1 rounded-lg border text-xs font-semibold flex items-center space-x-1 cursor-pointer transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
                      rightPaneMode === "compare"
                        ? isLight
                          ? "bg-cyan-50 border-cyan-500 text-cyan-800 font-bold"
                          : "bg-cyan-500/20 border-cyan-400 text-cyan-200 font-bold"
                        : cPillIdle
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>Overlay Compare ({compareShots.length})</span>
                  </button>
                </div>

                {rightPaneMode === "inspect" && filteredShots.length > 1 && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={selectedShotIndex <= 0}
                      onClick={() => handleSelectPrevNext(-1)}
                      className={`p-1 rounded-lg border cursor-pointer disabled:opacity-35 ${cPillIdle}`}
                      title="Previous shot"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <span className={`text-[10px] font-mono px-1 ${cMuted}`}>
                      {selectedShotIndex + 1}/{filteredShots.length}
                    </span>
                    <button
                      type="button"
                      disabled={selectedShotIndex >= filteredShots.length - 1}
                      onClick={() => handleSelectPrevNext(1)}
                      className={`p-1 rounded-lg border cursor-pointer disabled:opacity-35 ${cPillIdle}`}
                      title="Next shot"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {/* MODE 2: MULTI-SHOT OVERLAY COMPARATOR */}
              {rightPaneMode === "compare" && compareShots.length >= 2 ? (
                <ScrollHintArea
                  className="flex-1 overflow-y-auto pr-0.5 min-h-0"
                  theme={theme}
                >
                  <MultiShotComparePanel
                    shots={compareShots}
                    baselineId={effectiveBaselineId}
                    onChangeBaseline={(id) => setBaselineShotId(id)}
                    onRemoveShot={handleRemoveCompareShot}
                    onClearAll={handleClearCompare}
                    theme={theme}
                  />
                </ScrollHintArea>
              ) : selectedShot ? (
                /* MODE 1: SINGLE-SHOT INSPECTOR */
                <ScrollHintArea
                  className="flex-1 overflow-y-auto pr-1 space-y-2.5 min-h-0"
                  theme={theme}
                  label="Actions below"
                  contentProps={{ "data-ref-popover-bounds": "true" }}
                >
                  {/* Shot Identity Header */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {selectedShot.isGoldenShot && (
                          <Star className="w-4 h-4 fill-amber-400 text-amber-400 shrink-0" />
                        )}
                        <h3 className={`text-sm font-bold truncate ${cText}`}>
                          {selectedShot.beanName}
                        </h3>
                        <span className="text-xs text-amber-500 font-medium">
                          · {selectedShot.roaster}
                        </span>
                      </div>
                      <div className={`text-[10.5px] font-mono flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5 ${cMuted}`}>
                        <span className={isLight ? "text-cyan-700 font-semibold" : "text-cyan-300 font-semibold"}>
                          {selectedShot.profileTitle}
                        </span>
                        <span>· {selectedShot.dateFormatted}</span>
                        {Boolean(selectedShot.extras?.baristaName) && (
                          <span className="px-1.5 py-0.2 rounded bg-amber-500/15 border border-amber-500/30 text-amber-500 font-semibold">
                            Barista: {String(selectedShot.extras?.baristaName)}
                          </span>
                        )}
                        {Boolean(selectedShot.extras?.customerName) && (
                          <span className="px-1.5 py-0.2 rounded bg-cyan-500/15 border border-cyan-500/30 text-cyan-500 font-semibold">
                            Guest: {String(selectedShot.extras?.customerName)}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-mono font-bold text-amber-500">
                        ★ {(selectedShot.rating != null ? selectedShot.rating : 5).toFixed(1)} / 10
                      </div>
                      <div className={`text-[9.5px] font-mono ${cMuted}`}>
                        {selectedShot.telemetry?.length || 0} pts
                      </div>
                    </div>
                  </div>

                  {/* Cockpit-style Channel Visibility Pills */}
                  <div
                    className={`flex flex-wrap items-center gap-1 py-1 px-1.5 rounded-xl border text-[9.5px] font-mono ${
                      isLight
                        ? "bg-white border-slate-300"
                        : "bg-decent-dark/70 border-decent-border/40"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleInspectSeries("pressure")}
                      className={`flex items-center space-x-1 px-1.5 py-0.5 rounded-md border cursor-pointer transition-all ${
                        inspectVisibility.pressure
                          ? "bg-emerald-500/20 border-emerald-500/60 text-emerald-500 font-bold"
                          : cLegendOff
                      }`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${inspectVisibility.pressure ? "bg-emerald-500" : "bg-gray-500"}`} />
                      <span>Pressure (0-9b)</span>
                      {inspectVisibility.pressure ? <Eye className="w-2.5 h-2.5 opacity-75" /> : <EyeOff className="w-2.5 h-2.5" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleInspectSeries("waterFlow")}
                      className={`flex items-center space-x-1 px-1.5 py-0.5 rounded-md border cursor-pointer transition-all ${
                        inspectVisibility.waterFlow
                          ? "bg-sky-500/20 border-sky-500/60 text-sky-500 font-bold"
                          : cLegendOff
                      }`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${inspectVisibility.waterFlow ? "bg-sky-400" : "bg-gray-500"}`} />
                      <span>Flow (ml/s)</span>
                      {inspectVisibility.waterFlow ? <Eye className="w-2.5 h-2.5 opacity-75" /> : <EyeOff className="w-2.5 h-2.5" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleInspectSeries("weightFlow")}
                      className={`flex items-center space-x-1 px-1.5 py-0.5 rounded-md border cursor-pointer transition-all ${
                        inspectVisibility.weightFlow
                          ? isLight
                            ? "bg-amber-100 border-amber-700/60 text-amber-900 font-bold"
                            : "bg-amber-950/40 border-amber-800/80 text-amber-500 font-bold"
                          : cLegendOff
                      }`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${inspectVisibility.weightFlow ? "bg-[#78350f]" : "bg-gray-500"}`} />
                      <span>Wt Flow (g/s)</span>
                      {inspectVisibility.weightFlow ? <Eye className="w-2.5 h-2.5 opacity-75" /> : <EyeOff className="w-2.5 h-2.5" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleInspectSeries("weight")}
                      className={`flex items-center space-x-1 px-1.5 py-0.5 rounded-md border cursor-pointer transition-all ${
                        inspectVisibility.weight
                          ? "bg-purple-500/20 border-purple-500/60 text-purple-500 font-bold"
                          : cLegendOff
                      }`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${inspectVisibility.weight ? "bg-purple-500" : "bg-gray-500"}`} />
                      <span>Weight (g)</span>
                      {inspectVisibility.weight ? <Eye className="w-2.5 h-2.5 opacity-75" /> : <EyeOff className="w-2.5 h-2.5" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleInspectSeries("temperature")}
                      className={`flex items-center space-x-1 px-1.5 py-0.5 rounded-md border cursor-pointer transition-all ${
                        inspectVisibility.temperature
                          ? "bg-orange-500/20 border-orange-500/60 text-orange-500 font-bold"
                          : cLegendOff
                      }`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${inspectVisibility.temperature ? "bg-orange-400" : "bg-gray-500"}`} />
                      <span>Temp (°C)</span>
                      {inspectVisibility.temperature ? <Eye className="w-2.5 h-2.5 opacity-75" /> : <EyeOff className="w-2.5 h-2.5" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleInspectSeries("dRdt")}
                      className={`flex items-center space-x-1 px-1.5 py-0.5 rounded-md border cursor-pointer transition-all ${
                        inspectVisibility.dRdt
                          ? "bg-rose-500/20 border-rose-500/60 text-rose-500 font-bold"
                          : cLegendOff
                      }`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${inspectVisibility.dRdt ? "bg-rose-500" : "bg-gray-500"}`} />
                      <span>dR/dt</span>
                      {inspectVisibility.dRdt ? <Eye className="w-2.5 h-2.5 opacity-75" /> : <EyeOff className="w-2.5 h-2.5" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleInspectSeries("channelFlags")}
                      className={`flex items-center space-x-1 px-1.5 py-0.5 rounded-md border cursor-pointer transition-all ${
                        inspectVisibility.channelFlags
                          ? "bg-red-500/25 border-red-500/70 text-red-500 font-bold"
                          : cLegendOff
                      }`}
                    >
                      <AlertTriangle className="w-2.5 h-2.5" />
                      <span>
                        Flags
                        {inspectVisibility.channelFlags
                          ? ` (${inspectSensitivity === "sensitive" ? "High" : inspectSensitivity === "moderate" ? "Med" : "Low"})`
                          : ""}
                      </span>
                      {inspectVisibility.channelFlags ? <Eye className="w-2.5 h-2.5 opacity-75" /> : <EyeOff className="w-2.5 h-2.5" />}
                    </button>

                    {inspectVisibility.channelFlags && (
                      <div className={`flex items-center gap-0.5 pl-1 ml-0.5 border-l ${cBorder}`}>
                        <span className={`text-[9px] mr-0.5 ${cMuted}`}>Sens:</span>
                        {(
                          [
                            { id: "sensitive", label: "High" },
                            { id: "moderate", label: "Med" },
                            { id: "low", label: "Low" },
                          ] as const
                        ).map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => handleInspectSensitivityChange(s.id)}
                            className={`px-1 py-0.2 rounded text-[9px] font-bold cursor-pointer ${
                              inspectSensitivity === s.id
                                ? "bg-red-500 text-white"
                                : cMuted
                            }`}
                          >
                            {s.label}
                          </button>
                        ))}
                      </div>
                    )}

                    {selectedShot.beanName && selectedShot.profileTitle && (
                      <div className="ml-auto">
                        <RefPillAndPopover
                          resolution={inspectRefResolution}
                          alertCount={inspectDeviationAlerts.length}
                          showOverlay={showRefOverlay}
                          onToggleOverlay={() => setShowRefOverlay((v) => !v)}
                          config={effectiveRefConfig}
                          onUpdateConfig={onUpdateRefAlertConfig}
                          registry={pinnedRefRegistry || {}}
                          onUpdateRegistry={onUpdatePinnedRefRegistry}
                          currentShotId={selectedShot.id}
                          onOpenInComparator={(ids) => {
                            const valid = ids.slice(0, MAX_COMPARE_SHOTS);
                            if (valid.length >= 2) {
                              setCompareIds(valid);
                              setBaselineShotId(valid[1] || valid[0]);
                              setRightPaneMode("compare");
                            }
                          }}
                          beanName={selectedShot.beanName}
                          profileTitle={selectedShot.profileTitle}
                          theme={theme}
                        />
                      </div>
                    )}
                  </div>

                  {showRefOverlay && inspectRefResolution.refShots.length > 0 && (
                    <RefOverlayDiagnosticBar
                      refShots={inspectRefResolution.refShots}
                      activeAlert={activeRefAlert}
                      alignmentShiftActive={inspectRefEnvelope?.alignmentShiftActive}
                      currentShotId={selectedShot.id}
                      onOpenInComparator={(ids) => {
                        const valid = ids.slice(0, MAX_COMPARE_SHOTS);
                        if (valid.length >= 2) {
                          setCompareIds(valid);
                          setBaselineShotId(valid[1] || valid[0]);
                          setRightPaneMode("compare");
                        }
                      }}
                      onClose={() => {
                        setShowRefOverlay(false);
                        setActiveRefAlert(null);
                      }}
                      theme={theme}
                    />
                  )}

                  {/* Scrubbed Interactive Canvas */}
                  <div className={`h-56 w-full rounded-2xl border overflow-hidden relative shrink-0 ${cSub}`}>
                    <canvas
                      ref={inspectCanvasRef}
                      className="w-full h-full block cursor-crosshair touch-none"
                      onPointerDown={(e) => handleInspectPointer(e.clientX)}
                      onPointerMove={(e) => {
                        if (e.buttons > 0 || e.pointerType === "mouse") {
                          handleInspectPointer(e.clientX);
                        }
                      }}
                      onPointerLeave={() => setInspectScrubTime(null)}
                    />
                    {inspectDeviationAlerts.length > 0 && (
                      <FloatingDeviationBadges
                        alerts={inspectDeviationAlerts}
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
                          const w = inspectCanvasRef.current?.clientWidth || 620;
                          const padL = 40;
                          const padR = inspectVisibility.weight || inspectVisibility.temperature ? 38 : 18;
                          const plotW = Math.max(40, w - padL - padR);
                          return ((padL + (t / inspectMaxT) * plotW) / w) * 100;
                        }}
                        getTopPct={(alert) => {
                          const h = inspectCanvasRef.current?.clientHeight || 224;
                          const padT = 18;
                          const plotH = Math.max(40, h - padT - 26);
                          const y =
                            alert.metric === "pressure"
                              ? padT + plotH - (alert.value / 12) * plotH
                              : padT + plotH - (alert.value / 8) * plotH;
                          return (y / h) * 100;
                        }}
                      />
                    )}
                    {inspectScrubbedSample && (
                      <div
                        className={`absolute top-2 left-12 px-2.5 py-1 rounded-lg border text-[10px] font-mono backdrop-blur-md pointer-events-none flex flex-wrap gap-x-2.5 ${
                          isLight
                            ? "bg-white/95 border-slate-300 text-slate-900 shadow"
                            : "bg-slate-950/90 border-slate-700 text-slate-100 shadow-lg"
                        }`}
                      >
                        <span className="font-bold text-amber-500">
                          {inspectScrubbedSample.pt.timeSeconds.toFixed(1)}s
                        </span>
                        <span className="text-emerald-500">
                          P {inspectScrubbedSample.pt.pressure.toFixed(1)}b
                        </span>
                        <span className="text-sky-500">
                          F {inspectScrubbedSample.pt.flow.toFixed(1)}
                        </span>
                        <span className="text-amber-600">
                          WF {(inspectScrubbedSample.pt.weightFlow || 0).toFixed(1)}
                        </span>
                        <span className="text-purple-500">
                          W {(inspectScrubbedSample.pt.weight || 0).toFixed(1)}g
                        </span>
                        {inspectScrubbedSample.dRdt !== null && (
                          <span className="text-rose-400">
                            dR/dt {inspectScrubbedSample.dRdt.toFixed(2)}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Interactive X-Aligned Step Trigger Progression Rail */}
                  {inspectStepTriggers.length > 0 && (
                    <StepTriggerProgressionRail
                      triggers={inspectStepTriggers}
                      maxSeconds={inspectMaxT}
                      padLeftPx={40}
                      padRightPx={inspectVisibility.weight || inspectVisibility.temperature ? 38 : 18}
                      containerWidthPx={inspectCanvasSize.width || inspectCanvasRef.current?.clientWidth || 620}
                      selectedTriggerId={selectedInspectTrigger?.id ?? null}
                      onSelectTrigger={setSelectedInspectTrigger}
                      theme={theme}
                    />
                  )}

                  {/* 8-Metric Grid */}
                  <div className={`grid grid-cols-4 gap-2 text-xs p-2.5 rounded-2xl border font-mono ${cSub}`}>
                    <div>
                      <span className={`text-[9.5px] ${cMuted}`}>Input Dose</span>
                      <div className={`font-bold ${cText}`}>{(selectedShot.actualDose ?? 18).toFixed(1)}g</div>
                    </div>
                    <div>
                      <span className={`text-[9.5px] ${cMuted}`}>Final Yield</span>
                      <div className={`font-bold ${cText}`}>{(selectedShot.actualYield ?? 36).toFixed(1)}g</div>
                    </div>
                    <div>
                      <span className={`text-[9.5px] ${cMuted}`}>Brew Ratio</span>
                      <div className="text-amber-500 font-bold">
                        1:{(selectedShot.ratio ?? (selectedShot.actualDose ? selectedShot.actualYield / selectedShot.actualDose : 2)).toFixed(2)}
                      </div>
                    </div>
                    <div>
                      <span className={`text-[9.5px] ${cMuted}`}>Shot Time</span>
                      <div className={`font-bold ${cText}`}>{(selectedShot.durationSeconds ?? 25).toFixed(1)}s</div>
                    </div>
                    <div>
                      <span className={`text-[9.5px] ${cMuted}`}>Peak Pressure</span>
                      <div className="text-emerald-500 font-bold">{(selectedShot.peakPressure ?? 8).toFixed(1)} bar</div>
                    </div>
                    <div>
                      <span className={`text-[9.5px] ${cMuted}`}>Avg Flow</span>
                      <div className="text-sky-500 font-bold">{(selectedShot.avgFlow ?? 2).toFixed(1)} ml/s</div>
                    </div>
                    <div>
                      <span className={`text-[9.5px] ${cMuted}`}>Grind</span>
                      <div className={`font-bold ${cText}`}>{selectedShot.grindSetting || "—"}</div>
                    </div>
                    <div>
                      <span className={`text-[9.5px] ${cMuted}`}>EY%</span>
                      <div className="text-amber-500 font-bold">
                        {selectedShot.ey ? `${selectedShot.ey}%` : "—"}
                      </div>
                    </div>
                  </div>

                  {/* Puck Integrity Banner */}
                  <div className={`px-2.5 py-1.5 rounded-xl border flex items-center justify-between text-xs ${cSub}`}>
                    <span className={cMuted}>Puck Integrity ({inspectSensitivity}):</span>
                    {(selectedShot.telemetry?.length >= 5
                      ? inspectingChannelEvents.length > 0
                      : selectedShot.channelDetected) ? (
                      <span className="text-rose-500 font-bold flex items-center space-x-1">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>
                          Channeling (
                          {selectedShot.telemetry?.length >= 5
                            ? inspectingChannelEvents.length
                            : selectedShot.channelCount}{" "}
                          events)
                        </span>
                      </span>
                    ) : (
                      <span className="text-emerald-500 font-bold flex items-center space-x-1">
                        <Check className="w-3.5 h-3.5" />
                        <span>Uniform Flow & Extraction</span>
                      </span>
                    )}
                  </div>

                  {/* Equipment, Tags & Notes */}
                  {selectedShot.equipment && (
                    <div className={`px-2.5 py-1.5 rounded-xl border text-[11px] flex items-center space-x-2 ${cSub} text-amber-500`}>
                      <Wrench className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{formatEquipmentSummary(selectedShot.equipment)}</span>
                    </div>
                  )}

                  {selectedShot.tags && selectedShot.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {selectedShot.tags.map((tag) => (
                        <span
                          key={tag}
                          className="text-[10.5px] px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-500 border border-amber-500/35 font-medium"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}

                  {selectedShot.baristaNotes && (
                    <p className={`text-xs p-2.5 rounded-xl border leading-relaxed italic ${cSub} ${cText}`}>
                      "{selectedShot.baristaNotes}"
                    </p>
                  )}

                  {/* Actions Bar */}
                  <div className={`pt-2 flex flex-wrap items-center justify-between gap-1.5 border-t ${cBorder}`}>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {onUpdateShot && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateShot({
                              ...selectedShot,
                              isGoldenShot: !selectedShot.isGoldenShot,
                            })
                          }
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold flex items-center space-x-1 cursor-pointer ${
                            selectedShot.isGoldenShot
                              ? "bg-amber-500/25 border-amber-400 text-amber-500"
                              : cPillIdle
                          }`}
                        >
                          <Star className={`w-3 h-3 ${selectedShot.isGoldenShot ? "fill-amber-400 text-amber-400" : ""}`} />
                          <span>{selectedShot.isGoldenShot ? "Golden ★" : "Mark Golden"}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleToggleCompare(selectedShot.id)}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold flex items-center space-x-1 cursor-pointer ${
                          compareIds.includes(selectedShot.id)
                            ? "text-slate-950 border-transparent font-bold"
                            : cPillIdle
                        }`}
                        style={
                          compareIds.includes(selectedShot.id)
                            ? { backgroundColor: getShotColorHex(compareIds.indexOf(selectedShot.id), theme) }
                            : undefined
                        }
                      >
                        <Layers className="w-3 h-3" />
                        <span>
                          {compareIds.includes(selectedShot.id)
                            ? `In Compare #${compareIds.indexOf(selectedShot.id) + 1}`
                            : "+ Compare"}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleCompareVsGolden(selectedShot)}
                        disabled={shots.length < 2 || (selectedShot.telemetry?.length || 0) < 2}
                        className="px-2.5 py-1 rounded-lg border bg-sky-500/15 border-sky-500/45 text-sky-500 hover:bg-sky-500/25 text-[11px] font-semibold cursor-pointer disabled:opacity-40"
                      >
                        vs Golden ★
                      </button>

                      {onUpdatePinnedRefRegistry && inspectRefResolution.key && (
                        <button
                          type="button"
                          onClick={handleTogglePinSelectedShot}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold flex items-center space-x-1 cursor-pointer ${
                            isSelectedPinnedRef
                              ? "bg-cyan-500/25 border-cyan-400 text-cyan-500 font-bold"
                              : cPillIdle
                          }`}
                          title="Pin or unpin this shot in the shared (Bean + Profile) Reference Set"
                        >
                          <Layers className="w-3 h-3" />
                          <span>{isSelectedPinnedRef ? "Pinned Ref" : "Pin Ref"}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleStartEdit(selectedShot)}
                        className="px-2.5 py-1 rounded-lg border bg-amber-500/15 border-amber-500/45 text-amber-500 hover:bg-amber-500/25 text-[11px] font-semibold flex items-center space-x-1 cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onRedialShot(selectedShot);
                          onClose();
                        }}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold flex items-center space-x-1 cursor-pointer ${cPillIdle}`}
                      >
                        <RotateCcw className="w-3 h-3 text-amber-500" />
                        <span>Re-dial</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onSelectShotAsReference(selectedShot);
                          onClose();
                        }}
                        className="px-3 py-1 rounded-lg bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-slate-950 text-[11px] font-bold flex items-center space-x-1 cursor-pointer shadow-sm"
                      >
                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                        <span>Load Reference</span>
                      </button>

                      {onDeleteShot && (
                        <button
                          type="button"
                          onClick={() => onDeleteShot(selectedShot.id)}
                          className={`p-1.5 rounded-lg border cursor-pointer hover:text-rose-400 hover:border-rose-400/50 ${cPillIdle}`}
                          title="Delete shot"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </ScrollHintArea>
              ) : (
                <div className={`flex-1 flex flex-col items-center justify-center text-center p-6 ${cMuted}`}>
                  <History className="w-8 h-8 mb-2 opacity-40" />
                  <p className="text-xs font-semibold">Select a shot from the left list to inspect or compare</p>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );

  if (embedded) return drawerContent;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex justify-start bg-black/75 backdrop-blur-sm select-none animate-in fade-in duration-150"
    >
      <div onClick={(e) => e.stopPropagation()} className="h-full flex">
        {drawerContent}
      </div>
    </div>
  );
};

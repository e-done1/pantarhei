import React, { useEffect, useMemo, useRef, useState } from "react";
import { ScrollHintArea } from "./ScrollHintArea.tsx";
import {
  SETTINGS_HYDRATED_EVENT,
  scheduleSettingsBundleSync,
} from "../services/settingsPersistence.ts";
import type {
  CockpitTabId,
  CoffeeTabConfig,
  SteamTabConfig,
  WaterTabConfig,
  MaintenanceTabConfig,
} from "../types/cockpitTabs.ts";
import type { PantaBean } from "../types/bean.ts";
import { formatVarietals, calculateRestDays } from "../types/bean.ts";
import {
  Coffee,
  Wind,
  Droplets,
  Wrench,
  ChevronRight,
  BookOpen,
  Sliders,
  History,
  FolderArchive,
  Plus,
  Minus,
  Snowflake,
  Sun,
  Pencil,
  Check,
  Settings as SettingsIcon,
  Zap,
  Play,
  SkipForward,
  Square,
  ListChecks,
  Timer,
  Sparkles,
} from "lucide-react";
import {
  DEFAULT_CLEANING_PROFILE_TITLE,
  formatTimeAgo,
  type MachineMaintenanceConfig,
  type MaintenanceStatus,
} from "../types/maintenance.ts";
import type { ProfileItem } from "../types/profile.ts";
import type { MachineActivity } from "../services/machineActivity.ts";
import type { SetupAttentionIndicators } from "../types/setupProgress.ts";
import type { PluginSurfaceItem } from "../services/pluginSurfaces.ts";
import {
  MAX_BAG_SHORTCUT_PILLS,
  calculateSteamSecondsFromMilkWeight,
} from "../utils/barAudioAndDisplay.ts";
import type {
  ActiveDrinkRun,
  DecaidSteamRecord,
  DrinkCombo,
  DrinkWorkflow,
  SteamTimerPreset,
} from "../types/drinkWorkflow.ts";
import { getStageSummaryLabel } from "../types/drinkWorkflow.ts";
import type { ActiveEquipmentSelection } from "../types/equipment.ts";
import { formatEquipmentSummary, loadEquipmentInventory } from "../types/equipment.ts";
import type { GrindMemoryEntry } from "../services/grindersService.ts";
import {
  DOSE_STEP_STORAGE_KEY,
  YIELD_STEP_STORAGE_KEY,
  applyRecipeStep,
  formatStepScaleLabel,
  loadRecipeStepScale,
  saveRecipeStepScale,
  toggleRecipeStepScale,
  type RecipeStepScale,
} from "../utils/recipeStep.ts";
import type { ShotRecord } from "../types/shot.ts";
import type { AppTheme } from "../utils/themePalette.ts";
import { computeSmartGrindRange } from "../utils/smartGrindRange.ts";
import { computeRatioYieldPresets } from "../utils/rulerMath.ts";
import { TactileRulerSlider } from "./TactileRulerSlider.tsx";

interface LeftMenuPaneProps {
  activeTab: CockpitTabId;
  onTabChange: (tab: CockpitTabId) => void;
  coffeeConfig: CoffeeTabConfig;
  onCoffeeConfigChange: (newConfig: CoffeeTabConfig) => void;
  steamConfig: SteamTabConfig;
  onSteamConfigChange: (newConfig: SteamTabConfig) => void;
  waterConfig: WaterTabConfig;
  onWaterConfigChange: (newConfig: WaterTabConfig) => void;
  maintenanceConfig: MaintenanceTabConfig;
  onMaintenanceConfigChange: (newConfig: MaintenanceTabConfig) => void;
  activeBean?: PantaBean;
  availableCoffeeSummary?: {
    availableCount: number;
    totalGrams: number;
    formattedText: string;
  };
  activeProfileTitle: string;
  onOpenBeanDrawer: () => void;
  onOpenProfileDrawer: () => void;
  onOpenHistory: () => void;
  onOpenSettings: () => void;
  onTriggerFlush: (durationSeconds?: number) => void;
  machineMaintenanceConfig?: MachineMaintenanceConfig;
  maintenanceStatus?: MaintenanceStatus;
  onMachineMaintenanceConfigChange?: (config: MachineMaintenanceConfig) => void;
  availableCleaningProfiles?: ProfileItem[];
  isCleaningProfileActive?: boolean;
  onLoadCleaningProfile?: (titleOverride?: string) => void;
  onOpenMaintenanceAssistant?: (tab: "cleaning" | "descale" | "transport") => void;
  onStartDescale?: () => Promise<{ ok: boolean; error?: string }>;
  onStopMachine?: () => Promise<boolean> | void;
  machineActivity?: MachineActivity;
  setupIndicators?: SetupAttentionIndicators;
  activeEquipment?: ActiveEquipmentSelection;
  onOpenEquipmentSelection?: () => void;
  onOpenSettingsEquipment?: () => void;
  activeSection?: "graph" | "beans" | "profiles" | "equipment" | "history";
  activeGrindSetting?: string;
  recalledGrindEntry?: GrindMemoryEntry | null;
  onGrindSettingChange?: (setting: string) => void;
  connectedGrinderName?: string | null;
  onSendGrindToConnectedGrinder?: () => Promise<boolean> | void;
  // Multi-Step Drink Workflows & Steam Timers
  paneMode?: "manual" | "drink";
  onPaneModeChange?: (mode: "manual" | "drink") => void;
  drinkWorkflows?: DrinkWorkflow[];
  drinkCombos?: DrinkCombo[];
  activeDrinkRun?: ActiveDrinkRun | null;
  onStartDrinkWorkflow?: (workflowId: string, comboId?: string) => void;
  onNextDrinkStep?: () => void;
  onSkipDrinkStep?: () => void;
  onAbortDrinkRun?: () => void;
  steamTimerPresets?: SteamTimerPreset[];
  onApplySteamTimerPreset?: (preset: SteamTimerPreset) => void;
  recentSteams?: DecaidSteamRecord[];
  // v1.1.2 Quick Bar & Plugin Surfaces
  bagShortcuts?: PantaBean[];
  onQuickSelectBean?: (bean: PantaBean) => void;
  dontTrackNextShot?: boolean;
  onToggleDontTrackNextShot?: () => void;
  scaleWeightGrams?: number;
  pluginSurfaces?: PluginSurfaceItem[];
  onPluginSurfaceAction?: (surface: PluginSurfaceItem) => void;
  shots?: ShotRecord[];
  theme?: AppTheme;
}

export const LeftMenuPane: React.FC<LeftMenuPaneProps> = ({
  activeTab,
  onTabChange,
  coffeeConfig,
  onCoffeeConfigChange,
  steamConfig,
  onSteamConfigChange,
  waterConfig,
  onWaterConfigChange,
  maintenanceConfig,
  onMaintenanceConfigChange,
  activeBean,
  availableCoffeeSummary,
  activeProfileTitle,
  onOpenBeanDrawer,
  onOpenProfileDrawer,
  onOpenHistory,
  onOpenSettings,
  onTriggerFlush,
  machineMaintenanceConfig,
  maintenanceStatus,
  onMachineMaintenanceConfigChange,
  availableCleaningProfiles = [],
  isCleaningProfileActive = false,
  onLoadCleaningProfile,
  onOpenMaintenanceAssistant,
  onStartDescale,
  onStopMachine,
  machineActivity,
  setupIndicators,
  activeEquipment,
  onOpenEquipmentSelection,
  onOpenSettingsEquipment,
  activeSection = "graph",
  activeGrindSetting = "",
  recalledGrindEntry,
  onGrindSettingChange,
  connectedGrinderName,
  onSendGrindToConnectedGrinder,
  paneMode = "manual",
  onPaneModeChange,
  drinkWorkflows = [],
  drinkCombos = [],
  activeDrinkRun = null,
  onStartDrinkWorkflow,
  onNextDrinkStep,
  onSkipDrinkStep,
  onAbortDrinkRun,
  steamTimerPresets = [],
  onApplySteamTimerPreset,
  recentSteams = [],
  bagShortcuts = [],
  onQuickSelectBean,
  dontTrackNextShot = false,
  onToggleDontTrackNextShot,
  scaleWeightGrams = 0,
  pluginSurfaces = [],
  onPluginSurfaceAction,
  shots = [],
  theme = "dark",
}) => {
  const [openRulerKey, setOpenRulerKey] = useState<string | null>(null);
  const [isGrindFreeText, setIsGrindFreeText] = useState(false);
  const doseAnchorRef = useRef<HTMLDivElement | null>(null);
  const yieldAnchorRef = useRef<HTMLDivElement | null>(null);
  const grindAnchorRef = useRef<HTMLDivElement | null>(null);
  const steamTempAnchorRef = useRef<HTMLDivElement | null>(null);
  const purgeAnchorRef = useRef<HTMLDivElement | null>(null);
  const steamFlowAnchorRef = useRef<HTMLDivElement | null>(null);
  const steamDurAnchorRef = useRef<HTMLDivElement | null>(null);
  const milkTempAnchorRef = useRef<HTMLDivElement | null>(null);
  const waterTempAnchorRef = useRef<HTMLDivElement | null>(null);
  const waterVolAnchorRef = useRef<HTMLDivElement | null>(null);
  const waterFlowAnchorRef = useRef<HTMLDivElement | null>(null);
  const flushAnchorRef = useRef<HTMLDivElement | null>(null);

  const toggleRuler = (key: string) => {
    setOpenRulerKey((prev) => (prev === key ? null : key));
  };

  const smartGrindRange = useMemo(
    () =>
      computeSmartGrindRange(shots, {
        activeGrinder: activeEquipment?.grinder,
        currentValue: activeGrindSetting,
        recalledValue: recalledGrindEntry?.setting,
        beanGrind: activeBean?.targetGrind,
      }),
    [shots, activeEquipment?.grinder, activeGrindSetting, recalledGrindEntry?.setting, activeBean?.targetGrind]
  );

  const yieldRatioPresets = useMemo(
    () => computeRatioYieldPresets(coffeeConfig.dose, 15.0, 100.0),
    [coffeeConfig.dose]
  );
  const equipmentInv = loadEquipmentInventory();
  const rest = activeBean ? calculateRestDays(activeBean, new Date(), equipmentInv.freezers) : null;

  // Steam Temp Presets
  const [steamTempPresets, setSteamTempPresets] = useState<number[]>(() => {
    try {
      const saved = localStorage.getItem("pantarhei_steam_temp_presets");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const clean = parsed.filter((n): n is number => typeof n === "number" && Number.isFinite(n));
          if (clean.length > 0) return clean;
        }
      }
    } catch {}
    return [145, 150, 155, 160];
  });
  const [isEditingSteamPresets, setIsEditingSteamPresets] = useState(false);

  const handleAddSteamTemp = () => {
    if (!steamTempPresets.includes(steamConfig.temperature)) {
      const updated = [...steamTempPresets, steamConfig.temperature].sort((a, b) => a - b);
      setSteamTempPresets(updated);
      try {
        localStorage.setItem("pantarhei_steam_temp_presets", JSON.stringify(updated));
      scheduleSettingsBundleSync();
      } catch {}
    }
  };

  const handleRemoveSteamTemp = (temp: number) => {
    const updated = steamTempPresets.filter((t) => t !== temp);
    setSteamTempPresets(updated);
    try {
      localStorage.setItem("pantarhei_steam_temp_presets", JSON.stringify(updated));
      scheduleSettingsBundleSync();
    } catch {}
  };

  // Water Temp Presets
  const [waterTempPresets, setWaterTempPresets] = useState<number[]>(() => {
    try {
      const saved = localStorage.getItem("pantarhei_water_temp_presets");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const clean = parsed.filter((n): n is number => typeof n === "number" && Number.isFinite(n));
          if (clean.length > 0) return clean;
        }
      }
    } catch {}
    return [75, 80, 85, 90, 95];
  });
  const [isEditingWaterTempPresets, setIsEditingWaterTempPresets] = useState(false);

  const handleAddWaterTemp = () => {
    if (!waterTempPresets.includes(waterConfig.temperature)) {
      const updated = [...waterTempPresets, waterConfig.temperature].sort((a, b) => a - b);
      setWaterTempPresets(updated);
      try {
        localStorage.setItem("pantarhei_water_temp_presets", JSON.stringify(updated));
      scheduleSettingsBundleSync();
      } catch {}
    }
  };

  const handleRemoveWaterTemp = (temp: number) => {
    const updated = waterTempPresets.filter((t) => t !== temp);
    setWaterTempPresets(updated);
    try {
      localStorage.setItem("pantarhei_water_temp_presets", JSON.stringify(updated));
      scheduleSettingsBundleSync();
    } catch {}
  };

  // Water Vol Presets
  const [waterVolPresets, setWaterVolPresets] = useState<number[]>(() => {
    try {
      const saved = localStorage.getItem("pantarhei_water_vol_presets");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const clean = parsed.filter((n): n is number => typeof n === "number" && Number.isFinite(n));
          if (clean.length > 0) return clean;
        }
      }
    } catch {}
    return [60, 120, 180, 250, 350];
  });
  const [isEditingWaterVolPresets, setIsEditingWaterVolPresets] = useState(false);

  const handleAddWaterVol = () => {
    if (!waterVolPresets.includes(waterConfig.volumeMl)) {
      const updated = [...waterVolPresets, waterConfig.volumeMl].sort((a, b) => a - b);
      setWaterVolPresets(updated);
      try {
        localStorage.setItem("pantarhei_water_vol_presets", JSON.stringify(updated));
      scheduleSettingsBundleSync();
      } catch {}
    }
  };

  const handleRemoveWaterVol = (vol: number) => {
    const updated = waterVolPresets.filter((v) => v !== vol);
    setWaterVolPresets(updated);
    try {
      localStorage.setItem("pantarhei_water_vol_presets", JSON.stringify(updated));
      scheduleSettingsBundleSync();
    } catch {}
  };

  const [doseStep, setDoseStep] = useState<RecipeStepScale>(() =>
    loadRecipeStepScale(DOSE_STEP_STORAGE_KEY)
  );
  const [yieldStep, setYieldStep] = useState<RecipeStepScale>(() =>
    loadRecipeStepScale(YIELD_STEP_STORAGE_KEY)
  );

  useEffect(() => {
    const readArr = (key: string): number[] | null => {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const clean = parsed.filter((n): n is number => typeof n === "number" && Number.isFinite(n));
          if (clean.length > 0) return clean;
        }
      } catch {}
      return null;
    };
    const onHydrated = () => {
      const s = readArr("pantarhei_steam_temp_presets");
      if (s) setSteamTempPresets(s);
      const wt = readArr("pantarhei_water_temp_presets");
      if (wt) setWaterTempPresets(wt);
      const wv = readArr("pantarhei_water_vol_presets");
      if (wv) setWaterVolPresets(wv);
      setDoseStep(loadRecipeStepScale(DOSE_STEP_STORAGE_KEY));
      setYieldStep(loadRecipeStepScale(YIELD_STEP_STORAGE_KEY));
    };
    window.addEventListener(SETTINGS_HYDRATED_EVENT, onHydrated);
    return () => window.removeEventListener(SETTINGS_HYDRATED_EVENT, onHydrated);
  }, []);

  const handleToggleDoseStep = () => {
    setDoseStep((prev) => {
      const next = toggleRecipeStepScale(prev);
      saveRecipeStepScale(DOSE_STEP_STORAGE_KEY, next);
      return next;
    });
  };

  const handleToggleYieldStep = () => {
    setYieldStep((prev) => {
      const next = toggleRecipeStepScale(prev);
      saveRecipeStepScale(YIELD_STEP_STORAGE_KEY, next);
      return next;
    });
  };

  // Micro-stepper helpers
  const stepDose = (delta: number) => {
    const nextDose = applyRecipeStep(coffeeConfig.dose, delta, 10.0, 26.0);
    const ratio = (coffeeConfig.targetYield / nextDose).toFixed(1);
    onCoffeeConfigChange({
      ...coffeeConfig,
      dose: nextDose,
      ratioText: `1:${ratio}`,
    });
  };

  const stepYield = (delta: number) => {
    const nextYield = applyRecipeStep(coffeeConfig.targetYield, delta, 15.0, 100.0);
    const ratio = (nextYield / coffeeConfig.dose).toFixed(1);
    onCoffeeConfigChange({
      ...coffeeConfig,
      targetYield: nextYield,
      ratioText: `1:${ratio}`,
    });
  };

  return (
    <aside className="w-[270px] sm:w-[290px] lg:w-[330px] xl:w-[370px] shrink-0 h-full flex flex-col bg-slate-950 border-r border-slate-700/80 p-2 lg:p-3.5 select-none z-20 shadow-xl overflow-hidden">
      {/* 0. Compact 28px Manual | Drink Toggle */}
      {onPaneModeChange && (
        <div className="shrink-0 mb-1.5 flex items-center justify-between gap-2">
          <div className="grid grid-cols-2 flex-1 h-7 p-0.5 bg-slate-900 rounded-lg border border-slate-700/80">
            <button
              type="button"
              onClick={() => onPaneModeChange("manual")}
              className={`rounded-md text-[11px] font-bold flex items-center justify-center space-x-1 cursor-pointer transition-all ${
                paneMode === "manual"
                  ? "bg-amber-400 text-slate-950 shadow-sm"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              <Sliders className="w-3 h-3" />
              <span>Manual</span>
            </button>
            <button
              type="button"
              onClick={() => onPaneModeChange("drink")}
              className={`rounded-md text-[11px] font-bold flex items-center justify-center space-x-1 cursor-pointer transition-all ${
                paneMode === "drink"
                  ? "bg-emerald-400 text-slate-950 shadow-sm"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              <ListChecks className="w-3 h-3" />
              <span>Drink{activeDrinkRun && !activeDrinkRun.completedAt ? " ●" : ""}</span>
            </button>
          </div>
        </div>
      )}

      {/* 1. Top 4 Operational Tabs (Shown in Manual mode or during active Drink review) */}
      {paneMode === "manual" && (
        <div className="shrink-0 mb-2">
          <div className="grid grid-cols-[1fr_1fr_1fr_1.2fr] gap-1 p-1 bg-slate-900 rounded-xl border border-slate-700/80 shadow-inner">
          <button
            type="button"
            onClick={() => onTabChange("coffee")}
            className={`flex items-center justify-center py-2 px-1 rounded-lg text-xs font-bold transition-all duration-200 cursor-pointer ${
              activeTab === "coffee"
                ? "bg-amber-400 text-slate-950 font-black shadow-md border border-amber-300"
                : "text-slate-200 hover:text-white hover:bg-slate-800/60 font-semibold"
            }`}
          >
            <Coffee className={`w-4 h-4 mr-1 shrink-0 ${activeTab === "coffee" ? "text-slate-950 stroke-[2.5]" : "text-amber-400"}`} />
            <span>Coffee</span>
          </button>

          <button
            type="button"
            onClick={() => onTabChange("steam")}
            className={`flex items-center justify-center py-2 px-1 rounded-lg text-xs font-bold transition-all duration-200 cursor-pointer ${
              activeTab === "steam"
                ? "bg-amber-400 text-slate-950 font-black shadow-md border border-amber-300"
                : "text-slate-200 hover:text-white hover:bg-slate-800/60 font-semibold"
            }`}
          >
            <Wind className={`w-4 h-4 mr-1 shrink-0 ${activeTab === "steam" ? "text-slate-950 stroke-[2.5]" : "text-amber-400"}`} />
            <span>Steam</span>
          </button>

          <button
            type="button"
            onClick={() => onTabChange("water")}
            className={`flex items-center justify-center py-2 px-1 rounded-lg text-xs font-bold transition-all duration-200 cursor-pointer ${
              activeTab === "water"
                ? "bg-sky-400 text-slate-950 font-black shadow-md border border-sky-300"
                : "text-slate-200 hover:text-white hover:bg-slate-800/60 font-semibold"
            }`}
          >
            <Droplets className={`w-4 h-4 mr-1 shrink-0 ${activeTab === "water" ? "text-slate-950 stroke-[2.5]" : "text-sky-400"}`} />
            <span>Water</span>
          </button>

          <button
            type="button"
            onClick={() => onTabChange("maintenance")}
            title={
              setupIndicators?.maintenance
                ? "Configure Group Head Cleaning & Descale reminders"
                : "Maintenance & Cleaning"
            }
            className={`relative flex items-center justify-center py-2 px-1 rounded-lg text-xs font-bold transition-all duration-200 cursor-pointer ${
              activeTab === "maintenance"
                ? "bg-emerald-400 text-slate-950 font-black shadow-md border border-emerald-300"
                : "text-slate-200 hover:text-white hover:bg-slate-800/60 font-semibold"
            }`}
          >
            {setupIndicators?.maintenance && (
              <span
                aria-hidden="true"
                className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-rose-500 ring-2 ring-slate-950 shadow-[0_0_8px_rgba(244,63,94,0.85)] pointer-events-none"
              />
            )}
            <Wrench className={`w-4 h-4 mr-1 shrink-0 ${activeTab === "maintenance" ? "text-slate-950 stroke-[2.5]" : "text-emerald-400"}`} />
            <span>Clean</span>
          </button>
        </div>
        </div>
      )}

      {/* 2. Scrollable Middle Content Section */}
      <ScrollHintArea
        className="flex-1 overflow-y-auto min-h-0 space-y-2 pr-0.5"
        theme={theme}
        compact
      >
        {/* DRINK WORKFLOW RUNNER & COMBOS VIEW */}
        {paneMode === "drink" ? (
          <div className="space-y-2.5">
            {activeDrinkRun ? (
              <div className="p-3 rounded-xl bg-decent-card border border-emerald-500/40 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-[10px] font-mono uppercase tracking-wider text-emerald-400 font-bold">
                      Active Drink Workflow
                    </div>
                    <div className="text-sm font-bold text-white">{activeDrinkRun.workflowName}</div>
                  </div>
                  {onAbortDrinkRun && (
                    <button
                      type="button"
                      onClick={onAbortDrinkRun}
                      className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-rose-900/60 border border-slate-700 text-[10px] font-bold text-slate-300 flex items-center space-x-1 cursor-pointer"
                    >
                      <Square className="w-2.5 h-2.5" />
                      <span>Reset</span>
                    </button>
                  )}
                </div>

                {/* Stage Checklist */}
                <div className="space-y-1.5">
                  {activeDrinkRun.stages.map((st, idx) => {
                    const status = activeDrinkRun.stageStatuses[idx] || "pending";
                    const isCurrent = idx === activeDrinkRun.currentStageIndex && !activeDrinkRun.completedAt;
                    return (
                      <div
                        key={st.id}
                        className={`p-2 rounded-lg border text-xs flex items-center justify-between ${
                          isCurrent
                            ? "bg-emerald-950/40 border-emerald-400 text-white"
                            : status === "completed"
                            ? "bg-slate-900/70 border-emerald-800/50 text-emerald-300/80"
                            : status === "skipped"
                            ? "bg-slate-900/50 border-slate-800 text-slate-500 line-through"
                            : "bg-slate-950/60 border-slate-800 text-slate-400"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-semibold truncate">
                            {idx + 1}. {getStageSummaryLabel(st)}
                          </div>
                          {isCurrent && st.prompt && (
                            <div className="text-[10px] text-emerald-300/90 mt-0.5">{st.prompt}</div>
                          )}
                        </div>
                        <span className="text-[10px] font-mono uppercase ml-2 shrink-0">
                          {status}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {activeDrinkRun.ghcPrompt && (
                  <div className="p-2 rounded-lg bg-amber-950/50 border border-amber-500/50 text-[11px] text-amber-200">
                    {activeDrinkRun.ghcPrompt}
                  </div>
                )}

                {activeDrinkRun.completedAt ? (
                  <div className="p-2 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-xs text-emerald-200 font-semibold flex items-center justify-between gap-2">
                    <span>{activeDrinkRun.aborted ? "Workflow stopped." : "Drink workflow complete!"}</span>
                    {onAbortDrinkRun && (
                      <button
                        type="button"
                        onClick={onAbortDrinkRun}
                        className="px-2 py-0.5 rounded-md bg-slate-900/70 hover:bg-slate-800 text-[10px] font-bold text-slate-200 border border-white/10 cursor-pointer"
                      >
                        Dismiss
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="flex gap-1.5 pt-1">
                    {onNextDrinkStep && (
                      <button
                        type="button"
                        onClick={onNextDrinkStep}
                        className="flex-1 py-2.5 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center justify-center space-x-1.5 shadow-md cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>
                          {activeDrinkRun.stageStatuses[activeDrinkRun.currentStageIndex] === "running"
                            ? "Stage Running · Advance"
                            : activeDrinkRun.stageStatuses[activeDrinkRun.currentStageIndex] === "completed"
                            ? "Next Step"
                            : activeDrinkRun.currentStageIndex === 0
                            ? `Start Step 1 (${activeDrinkRun.stages[0]?.label || ""})`
                            : "Next Step"}
                        </span>
                      </button>
                    )}
                    {onSkipDrinkStep && (
                      <button
                        type="button"
                        onClick={onSkipDrinkStep}
                        className="px-2.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 text-xs font-bold flex items-center cursor-pointer"
                        title="Skip Current Stage"
                      >
                        <SkipForward className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            ) : null}

            {/* Drink Workflows & Named Combos Launcher */}
            <div className="space-y-1.5">
              <div className="text-[10px] font-mono uppercase tracking-wider text-amber-400 font-bold px-1">
                Multi-Step Drinks
              </div>
              {drinkWorkflows.map((wf) => (
                <button
                  key={wf.id}
                  type="button"
                  onClick={() => onStartDrinkWorkflow?.(wf.id)}
                  className="w-full p-2.5 rounded-xl bg-decent-card hover:border-emerald-400/60 border border-decent-border/70 text-left transition-all cursor-pointer flex items-center justify-between"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">{wf.name}</div>
                    <div className="text-[10px] text-decent-muted truncate">
                      {wf.subtitle || `${wf.stages.length} steps`}
                    </div>
                  </div>
                  <span className="px-2 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 text-[10px] font-bold shrink-0">
                    Load
                  </span>
                </button>
              ))}

              {drinkCombos.length > 0 && (
                <>
                  <div className="text-[10px] font-mono uppercase tracking-wider text-sky-400 font-bold px-1 pt-1">
                    Saved Drink Combos
                  </div>
                  {drinkCombos.map((combo) => (
                    <button
                      key={combo.id}
                      type="button"
                      onClick={() => onStartDrinkWorkflow?.(combo.workflowId, combo.id)}
                      className="w-full p-2.5 rounded-xl bg-decent-card hover:border-sky-400/60 border border-decent-border/70 text-left transition-all cursor-pointer flex items-center justify-between"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">{combo.name}</div>
                        <div className="text-[10px] text-decent-muted truncate">
                          {combo.dose ? `${combo.dose}g` : ""}{combo.targetYield ? ` → ${combo.targetYield}g` : ""}
                        </div>
                      </div>
                      <span className="px-2 py-1 rounded-lg bg-sky-500/20 text-sky-300 text-[10px] font-bold shrink-0">
                        Go
                      </span>
                    </button>
                  ))}
                </>
              )}
            </div>
          </div>
        ) : (
        <>
        {activeTab === "coffee" && (
          <div className="space-y-2">
            {/* Quick-Switch Bag Shortcut Pills (1–2 row grid, zero horizontal scrolling) */}
            {bagShortcuts.length > 0 && onQuickSelectBean && (
              <div
                className={`grid gap-1.5 pb-0.5 ${
                  bagShortcuts.length === 1 ? "grid-cols-1" : "grid-cols-2"
                }`}
              >
                {bagShortcuts.slice(0, MAX_BAG_SHORTCUT_PILLS).map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => onQuickSelectBean(b)}
                    title={`Switch to ${b.name} (${b.roaster}) & restore its dialed recipe`}
                    className="w-full min-w-0 inline-flex items-center justify-between gap-1 px-2 py-1 rounded-lg bg-slate-900 hover:bg-amber-950/50 border border-slate-700 hover:border-amber-400/60 text-[10px] font-semibold text-slate-200 hover:text-amber-200 cursor-pointer transition-colors active:scale-95"
                  >
                    <span className="inline-flex items-center gap-1 min-w-0">
                      {b.isFavorite && <span className="text-amber-400 leading-none shrink-0">★</span>}
                      <span className="truncate">{b.name}</span>
                    </span>
                    {typeof b.remainingGrams === "number" && b.remainingGrams > 0 && (
                      <span className="font-mono text-[9px] text-emerald-400 shrink-0">
                        {Math.round(b.remainingGrams)}g
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}

            {/* Active Coffee Card (or prompt to add/select) */}
            {activeBean ? (
              <div
                onClick={onOpenBeanDrawer}
                className="p-2.5 lg:p-3.5 rounded-xl bg-decent-card border border-decent-border/60 hover:border-amber-500/50 cursor-pointer transition-all duration-200 shadow-sm"
              >
                <div className="flex items-center justify-between text-xs text-amber-400 font-semibold mb-1">
                  <span className="truncate">{activeBean.roaster}</span>
                  {rest && (
                    <div className="flex items-center space-x-1.5 text-[10px] px-2 py-0.5 rounded-full bg-decent-dark border border-decent-border shrink-0">
                      <span className="font-mono text-slate-300 font-medium">{rest.roastAgeText}</span>
                      <span className="text-decent-muted">·</span>
                      <span className={`flex items-center font-semibold ${activeBean.isFrozen ? "text-cyan-400" : "text-amber-300"}`}>
                        {activeBean.isFrozen ? (
                          <Snowflake className="w-2.5 h-2.5 mr-0.5 text-cyan-400" />
                        ) : (
                          <Sun className="w-2.5 h-2.5 mr-0.5 text-amber-400" />
                        )}
                        <span>{rest.storageLabel}</span>
                      </span>
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {activeBean.bagImageDataUrl && (
                    <img
                      src={activeBean.bagImageDataUrl}
                      alt={activeBean.name}
                      className="w-8 h-8 rounded-lg object-cover border border-amber-400/40 shrink-0"
                    />
                  )}
                  <div className="text-sm lg:text-base font-bold text-white truncate flex-1 flex items-center justify-between">
                    <span className="truncate">{activeBean.name}</span>
                    <ChevronRight className="w-4 h-4 text-decent-muted shrink-0" />
                  </div>
                </div>
                <div className="text-xs text-decent-muted mt-0.5 flex items-center justify-between gap-2">
                  <span className="truncate">
                    {formatVarietals(activeBean.varietal)}{activeBean.process ? ` · ${activeBean.process}` : ""}
                  </span>
                  {typeof activeBean.scaScore === "number" && activeBean.scaScore > 0 && (
                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 font-mono font-bold shrink-0">
                      SCA {activeBean.scaScore}
                    </span>
                  )}
                </div>
                {activeBean.isFrozen && rest && (
                  <div className="flex items-center flex-wrap gap-1.5 mt-2 pt-2 border-t border-decent-border/50">
                    {rest.freezerAgeText && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-cyan-950/40 border border-cyan-500/40 font-mono text-cyan-300 font-medium flex items-center space-x-1">
                        <Snowflake className="w-2.5 h-2.5 text-cyan-400" />
                        <span>{rest.freezerAgeText}</span>
                      </span>
                    )}
                    {rest.actualAgeText && (
                      <span
                        className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-950/40 border border-emerald-500/40 font-mono text-emerald-300 font-bold flex items-center space-x-1"
                        title="Physiological aging based on storage conditions and temperature slowdown factor"
                      >
                        <Zap className="w-2.5 h-2.5 text-emerald-400" />
                        <span>~{rest.actualAgeText}</span>
                      </span>
                    )}
                  </div>
                )}
                <div className="mt-1.5 pt-1.5 border-t border-decent-border/40 flex items-center justify-between text-[10px] font-mono">
                  <span className={(activeBean.remainingGrams || 0) > 0 || (typeof activeBean.singleDosePortions === "number" && activeBean.singleDosePortions > 0) ? "text-emerald-400 font-semibold" : "text-slate-400"}>
                    {(activeBean.remainingGrams || 0) > 0
                      ? `${Math.round((activeBean.remainingGrams || 0) * 10) / 10}g left`
                      : "0g · Finished"}
                    {typeof activeBean.singleDosePortions === "number" && (
                      <span className={activeBean.singleDosePortions > 0 ? " text-cyan-300" : " text-slate-500"}>
                        {" "}· {activeBean.singleDosePortions}{" "}
                        {activeBean.singleDosePortions === 1 ? "dose" : "doses"}
                      </span>
                    )}
                  </span>
                  {availableCoffeeSummary && (
                    <span className="text-amber-300/90 truncate ml-2">
                      Available: {availableCoffeeSummary.formattedText}
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <div
                onClick={onOpenBeanDrawer}
                className="p-2.5 lg:p-3 rounded-xl bg-decent-card/60 hover:bg-decent-card border border-dashed border-decent-border/70 hover:border-amber-400/60 cursor-pointer transition-all duration-200 shadow-sm group"
              >
                <div className="flex items-center justify-between text-xs text-amber-400 font-semibold mb-0.5">
                  <span>Coffee Beans</span>
                  <Plus className="w-3.5 h-3.5 text-amber-400 group-hover:scale-110 transition-transform" />
                </div>
                <div className="text-sm lg:text-base font-bold text-slate-200 group-hover:text-white flex items-center justify-between">
                  <span>Select or Add Bean</span>
                  <ChevronRight className="w-4 h-4 text-decent-muted shrink-0" />
                </div>
                <div className="text-[11px] text-decent-muted mt-0.5">
                  Tap to choose coffee, dose & grind presets
                </div>
              </div>
            )}

            {/* One-Off / Don't Track Next Shot Toggle */}
            {onToggleDontTrackNextShot && (
              <button
                type="button"
                onClick={onToggleDontTrackNextShot}
                aria-pressed={dontTrackNextShot}
                className={`w-full px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold flex items-center justify-between transition-all cursor-pointer ${
                  dontTrackNextShot
                    ? "bg-amber-500/20 border-amber-400/70 text-amber-200"
                    : "bg-slate-900/70 hover:bg-slate-800 border-slate-700/80 text-slate-300"
                }`}
                title="Skip deducting from the active bean bag, SD canister count, Smart Grind Memory, and Visualizer auto-upload for the next shot only"
              >
                <span>
                  {dontTrackNextShot
                    ? "One-Off Active · Next shot won't track"
                    : "One-Off / Don't Track Next Shot"}
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono font-bold ${
                    dontTrackNextShot
                      ? "bg-amber-400 text-slate-950"
                      : "bg-slate-800 text-slate-400"
                  }`}
                >
                  {dontTrackNextShot ? "ON" : "OFF"}
                </span>
              </button>
            )}

            {/* Dose Stepper + Option C Precision Ruler */}
            <div>
              <div
                ref={doseAnchorRef}
                className={`p-3 rounded-xl bg-decent-card border flex items-center justify-between gap-2 transition-colors ${
                  openRulerKey === "dose"
                    ? "border-amber-400 shadow-[0_0_0_2px_rgba(251,191,36,0.18)]"
                    : "border-decent-border/60"
                }`}
              >
                <button
                  type="button"
                  onClick={() => toggleRuler("dose")}
                  aria-expanded={openRulerKey === "dose"}
                  title="Tap to open precision dose ruler"
                  className="min-w-0 flex-1 text-left rounded-lg px-1.5 py-0.5 -ml-1.5 hover:bg-white/5 cursor-pointer transition-colors"
                >
                  <span className="text-xs text-decent-muted uppercase font-medium flex items-center gap-1.5">
                    <span>Dose</span>
                    <span className="text-[10px] text-amber-400/80 font-mono">▾</span>
                  </span>
                  <div className="text-xl font-bold font-mono text-white mt-0.5">
                    {coffeeConfig.dose.toFixed(1)} <span className="text-xs text-decent-muted font-normal">g</span>
                  </div>
                </button>
                <div className="shrink-0 flex items-center space-x-1.5">
                  <button
                    type="button"
                    onClick={handleToggleDoseStep}
                    title={`Step size: ${formatStepScaleLabel(doseStep)} g (tap to switch between ±0.1 and ±1)`}
                    aria-label={`Dose step size ${formatStepScaleLabel(doseStep)} g`}
                    className={`h-9 min-w-[44px] px-2 rounded-lg border text-xs font-mono font-bold transition-all active:scale-95 cursor-pointer ${
                      doseStep === 1
                        ? "bg-amber-500/20 border-amber-400/70 text-amber-300"
                        : "bg-decent-dark border-decent-border text-slate-300 hover:bg-slate-800 hover:text-white"
                    }`}
                  >
                    {formatStepScaleLabel(doseStep)}
                  </button>
                  <button
                    type="button"
                    onClick={() => stepDose(-doseStep)}
                    aria-label={`Decrease dose by ${doseStep} g`}
                    className="w-9 h-9 rounded-lg bg-decent-dark border border-decent-border flex items-center justify-center hover:bg-slate-800 active:scale-95 text-white cursor-pointer"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => stepDose(doseStep)}
                    aria-label={`Increase dose by ${doseStep} g`}
                    className="w-9 h-9 rounded-lg bg-decent-dark border border-decent-border flex items-center justify-center hover:bg-slate-800 active:scale-95 text-white cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>
              {openRulerKey === "dose" && (
                <TactileRulerSlider
                  label="Dose"
                  unit="g"
                  value={coffeeConfig.dose}
                  min={10.0}
                  max={26.0}
                  step={0.1}
                  majorStep={0.5}
                  decimals={1}
                  accentColor="amber"
                  theme={theme}
                  anchorRef={doseAnchorRef}
                  presets={[15, 18, 20, 22].map((g) => ({ label: `${g}g`, value: g }))}
                  onChange={(next) => {
                    const ratio = (coffeeConfig.targetYield / next).toFixed(1);
                    onCoffeeConfigChange({ ...coffeeConfig, dose: next, ratioText: `1:${ratio}` });
                  }}
                  onClose={() => setOpenRulerKey(null)}
                />
              )}
            </div>

            {/* Profile Selection Card */}
            <div
              onClick={onOpenProfileDrawer}
              className="p-3.5 rounded-xl bg-decent-card border border-decent-border/60 hover:border-amber-500/50 cursor-pointer transition-all duration-200 shadow-sm"
            >
              <span className="text-xs text-decent-muted uppercase font-medium">Extraction Profile</span>
              <div className="text-sm font-bold text-white truncate mt-1 flex items-center justify-between">
                <span>{activeProfileTitle}</span>
                <ChevronRight className="w-4 h-4 text-decent-muted" />
              </div>
            </div>

            {/* Desired Yield (Target Weight) Stepper + Option C Precision Ruler */}
            <div>
              <div
                ref={yieldAnchorRef}
                className={`p-3 rounded-xl bg-decent-card border flex items-center justify-between gap-2 transition-colors ${
                  openRulerKey === "yield"
                    ? "border-amber-400 shadow-[0_0_0_2px_rgba(251,191,36,0.18)]"
                    : "border-decent-border/60"
                }`}
              >
                <button
                  type="button"
                  onClick={() => toggleRuler("yield")}
                  aria-expanded={openRulerKey === "yield"}
                  title="Tap to open precision yield ruler"
                  className="min-w-0 flex-1 text-left rounded-lg px-1.5 py-0.5 -ml-1.5 hover:bg-white/5 cursor-pointer transition-colors"
                >
                  <div className="flex flex-wrap items-center gap-x-1.5">
                    <span className="text-xs text-decent-muted uppercase font-medium">Desired Yield</span>
                    <span className="text-xs text-amber-400 font-mono font-semibold">
                      {coffeeConfig.ratioText}
                    </span>
                    <span className="text-[10px] text-amber-400/80 font-mono">▾</span>
                  </div>
                  <div className="text-xl font-bold font-mono text-white mt-0.5">
                    {coffeeConfig.targetYield.toFixed(1)} <span className="text-xs text-decent-muted font-normal">g</span>
                  </div>
                </button>
                <div className="shrink-0 flex items-center space-x-1.5">
                  <button
                    type="button"
                    onClick={handleToggleYieldStep}
                    title={`Step size: ${formatStepScaleLabel(yieldStep)} g/ml (tap to switch between ±0.1 and ±1)`}
                    aria-label={`Desired yield step size ${formatStepScaleLabel(yieldStep)} g/ml`}
                    className={`h-9 min-w-[44px] px-2 rounded-lg border text-xs font-mono font-bold transition-all active:scale-95 cursor-pointer ${
                      yieldStep === 1
                        ? "bg-amber-500/20 border-amber-400/70 text-amber-300"
                        : "bg-decent-dark border-decent-border text-slate-300 hover:bg-slate-800 hover:text-white"
                    }`}
                  >
                    {formatStepScaleLabel(yieldStep)}
                  </button>
                  <button
                    type="button"
                    onClick={() => stepYield(-yieldStep)}
                    aria-label={`Decrease desired yield by ${yieldStep} g`}
                    className="w-9 h-9 rounded-lg bg-decent-dark border border-decent-border flex items-center justify-center hover:bg-slate-800 active:scale-95 text-white cursor-pointer"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => stepYield(yieldStep)}
                    aria-label={`Increase desired yield by ${yieldStep} g`}
                    className="w-9 h-9 rounded-lg bg-decent-dark border border-decent-border flex items-center justify-center hover:bg-slate-800 active:scale-95 text-white cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>
              {openRulerKey === "yield" && (
                <TactileRulerSlider
                  label="Desired Yield"
                  unit="g"
                  value={coffeeConfig.targetYield}
                  min={15.0}
                  max={100.0}
                  step={0.1}
                  majorStep={0.5}
                  decimals={1}
                  accentColor="amber"
                  theme={theme}
                  anchorRef={yieldAnchorRef}
                  badgeText={coffeeConfig.ratioText}
                  presets={yieldRatioPresets.map((p) => ({
                    label: p.label,
                    wideLabel: p.wideLabel,
                    value: p.value,
                  }))}
                  onChange={(next) => {
                    const ratio = (next / coffeeConfig.dose).toFixed(1);
                    onCoffeeConfigChange({ ...coffeeConfig, targetYield: next, ratioText: `1:${ratio}` });
                  }}
                  onClose={() => setOpenRulerKey(null)}
                />
              )}
            </div>

            {/* Next Shot Equipment & Prep Bubble */}
            <div
              onClick={onOpenEquipmentSelection}
              className="p-3 rounded-xl bg-decent-card border border-decent-border/60 hover:border-amber-500/50 transition-all cursor-pointer group shadow-sm"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-1.5 text-xs text-amber-400 uppercase font-semibold">
                  <Wrench className="w-3.5 h-3.5" />
                  <span>Next Shot Gear & Prep</span>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (onOpenSettingsEquipment) {
                      onOpenSettingsEquipment();
                    } else {
                      onOpenSettings();
                    }
                  }}
                  className="relative p-1 rounded-md text-decent-muted hover:text-amber-300 hover:bg-decent-dark transition-colors cursor-pointer"
                  title={
                    setupIndicators?.gear
                      ? "Configure Equipment & Puck Prep Catalog in Settings (initial setup recommended)"
                      : "Configure Equipment Catalog in Settings"
                  }
                >
                  {setupIndicators?.gear && (
                    <span
                      aria-hidden="true"
                      className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-slate-950 shadow-[0_0_8px_rgba(244,63,94,0.85)] pointer-events-none"
                    />
                  )}
                  <SettingsIcon className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="text-xs font-semibold text-white truncate mt-1 flex items-center justify-between">
                <span className="truncate" title={activeEquipment ? formatEquipmentSummary(activeEquipment) : "No gear selected"}>
                  {activeEquipment ? formatEquipmentSummary(activeEquipment) : "Select gear & puck prep"}
                </span>
                <ChevronRight className="w-4 h-4 text-decent-muted group-hover:text-amber-400 group-hover:translate-x-0.5 transition-all shrink-0 ml-1" />
              </div>
            </div>

            {/* Smart Grind Setting & Recall Bar + Smart Clustered Range Ruler */}
            {onGrindSettingChange && (
              <div>
                <div
                  ref={grindAnchorRef}
                  className={`p-2.5 rounded-xl bg-decent-card border space-y-1.5 transition-colors ${
                    openRulerKey === "grind"
                      ? "border-amber-400 shadow-[0_0_0_2px_rgba(251,191,36,0.18)]"
                      : "border-decent-border/60"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => toggleRuler("grind")}
                      aria-expanded={openRulerKey === "grind"}
                      className="text-[11px] text-decent-muted hover:text-amber-300 uppercase font-semibold flex items-center gap-1 cursor-pointer"
                      title="Open smart clustered grind ruler"
                    >
                      <span>Grind Setting</span>
                      <span className="text-[10px] text-amber-400/80 font-mono">▾ Ruler</span>
                    </button>
                    {recalledGrindEntry ? (
                      <span
                        className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 font-mono truncate max-w-[165px]"
                        title={`Auto-recalled from memory (${recalledGrindEntry.profileTitle})`}
                      >
                        Recalled · {recalledGrindEntry.profileTitle}
                      </span>
                    ) : smartGrindRange.hasCluster ? (
                      <span className="text-[9.5px] px-1.5 py-0.5 rounded-full bg-slate-800/80 text-slate-300 font-mono truncate max-w-[155px]">
                        {smartGrindRange.summaryBadge}
                      </span>
                    ) : null}
                  </div>
                  <div className="flex items-center space-x-2">
                    {isGrindFreeText ? (
                      <input
                        type="text"
                        autoFocus
                        value={activeGrindSetting}
                        onChange={(e) => onGrindSettingChange(e.target.value)}
                        onBlur={() => setIsGrindFreeText(false)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === "Escape") {
                            setIsGrindFreeText(false);
                          }
                        }}
                        placeholder="e.g. 5.2 or 4B"
                        className="flex-1 min-w-0 px-2.5 py-1 rounded-lg bg-decent-dark border border-amber-400 text-xs font-mono font-bold text-white focus:outline-none"
                      />
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => toggleRuler("grind")}
                          title="Tap to open smart grind ruler & keypad without OS keyboard"
                          className="flex-1 min-w-0 px-2.5 py-1 rounded-lg bg-decent-dark hover:bg-slate-800/80 border border-decent-border text-xs font-mono font-bold text-left cursor-pointer transition-colors"
                        >
                          {activeGrindSetting.trim() ? (
                            <span className="text-white">{activeGrindSetting}</span>
                          ) : (
                            <span className="text-slate-500 font-normal">Tap to dial grind…</span>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setOpenRulerKey(null);
                            setIsGrindFreeText(true);
                          }}
                          title="Type custom alphanumeric grind setting (opens keyboard)"
                          className="px-2 py-1 rounded-lg bg-decent-dark hover:bg-slate-800 border border-decent-border text-[10px] font-mono text-slate-300 hover:text-amber-300 cursor-pointer shrink-0"
                        >
                          Abc
                        </button>
                      </>
                    )}
                    {connectedGrinderName && activeGrindSetting.trim() && onSendGrindToConnectedGrinder && (
                      <button
                        type="button"
                        onClick={() => void onSendGrindToConnectedGrinder()}
                        className="px-2.5 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-300 text-[10px] font-bold cursor-pointer shrink-0"
                        title={`Send setting to connected grinder: ${connectedGrinderName}`}
                      >
                        Send → {connectedGrinderName}
                      </button>
                    )}
                  </div>
                  {/* Optional Declarative Plugin Surfaces for Grind Tile */}
                  {pluginSurfaces.filter((s) => s.tile === "grind").length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-1">
                      {pluginSurfaces
                        .filter((s) => s.tile === "grind")
                        .map((s) => (
                          <button
                            key={`${s.pluginId}:${s.id}`}
                            type="button"
                            onClick={() => s.action && onPluginSurfaceAction?.(s)}
                            title={s.title || s.text}
                            className={`text-[10px] px-2 py-0.5 rounded-full border transition-colors ${
                              s.active
                                ? "bg-sky-500/25 border-sky-400 text-sky-200 font-bold"
                                : "bg-slate-900 border-slate-700 text-slate-300"
                            } ${s.action ? "cursor-pointer hover:border-sky-400" : "cursor-default"}`}
                          >
                            {s.text}
                          </button>
                        ))}
                    </div>
                  )}
                </div>
                {openRulerKey === "grind" && (
                  <TactileRulerSlider
                    label="Grind Setting"
                    value={(() => {
                      const normalized = (activeGrindSetting || "").trim().replace(",", ".");
                      const parsed = parseFloat(normalized);
                      return Number.isFinite(parsed)
                        ? parsed
                        : smartGrindRange.coreMin + (smartGrindRange.coreMax - smartGrindRange.coreMin) / 2;
                    })()}
                    min={smartGrindRange.min}
                    max={smartGrindRange.max}
                    step={smartGrindRange.step}
                    majorStep={smartGrindRange.majorStep}
                    decimals={smartGrindRange.decimals}
                    accentColor="amber"
                    theme={theme}
                    anchorRef={grindAnchorRef}
                    badgeText={smartGrindRange.summaryBadge}
                    presets={smartGrindRange.presets.map((val) => ({
                      label:
                        smartGrindRange.decimals > 0
                          ? val.toFixed(smartGrindRange.decimals)
                          : String(Math.round(val)),
                      value: val,
                    }))}
                    onChange={(next) =>
                      onGrindSettingChange(
                        smartGrindRange.decimals > 0
                          ? next.toFixed(smartGrindRange.decimals)
                          : String(Math.round(next))
                      )
                    }
                    onClose={() => setOpenRulerKey(null)}
                  />
                )}
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Steam Content */}
        {activeTab === "steam" && (
          <div className="space-y-3.5">
            {/* Steam Element Heater Preheating 3-Way Mode (Off / Auto / On) */}
            {(() => {
              const mode: "off" | "auto" | "on" =
                steamConfig.heaterMode || (steamConfig.heaterEnabled === false ? "off" : "on");
              return (
                <div className="p-3 rounded-xl bg-decent-card border border-decent-border/60 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-amber-400 uppercase font-semibold">Steam Heater</span>
                    <div className="inline-flex p-0.5 rounded-lg bg-decent-dark border border-decent-border text-[10.5px] font-bold">
                      {(["off", "auto", "on"] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() =>
                            onSteamConfigChange({
                              ...steamConfig,
                              heaterMode: m,
                              heaterEnabled: m !== "off",
                            })
                          }
                          className={`px-2.5 py-1 rounded-md uppercase transition-all cursor-pointer ${
                            mode === m
                              ? m === "off"
                                ? "bg-slate-700 text-white"
                                : m === "auto"
                                ? "bg-sky-500 text-slate-950"
                                : "bg-amber-500 text-slate-950"
                              : "text-decent-muted hover:text-white"
                          }`}
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                  </div>
                  <p className="text-[11px] text-decent-muted">
                    {mode === "off"
                      ? "Cold / Off (0°C) — saves power, espresso heats normally."
                      : mode === "auto"
                      ? "Smart Auto — heats steam only when a milk drink workflow or customer preference is active."
                      : `Always On — preheats steam boiler to ${steamConfig.temperature}°C on wake & profile load.`}
                  </p>
                </div>
              );
            })()}

            {/* Steam Temperature (Dynamic Presets + Option C Ruler) */}
            <div>
              <div ref={steamTempAnchorRef} className="p-3.5 rounded-xl bg-decent-card border border-decent-border/60 transition-all">
                <div className="flex items-center justify-between mb-1">
                  <button
                    type="button"
                    onClick={() => toggleRuler("steam_temp")}
                    className="text-xs text-amber-400 uppercase font-semibold flex items-center gap-1 cursor-pointer hover:underline"
                    title="Open precision ruler"
                  >
                    <span>Steam Temperature</span>
                    <span className="font-mono text-[10px]">▾</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleRuler("steam_temp")}
                    className="text-xl font-bold font-mono text-white cursor-pointer hover:text-amber-300"
                  >
                    {steamConfig.temperature} <span className="text-xs text-decent-muted font-normal">°C</span>
                  </button>
                </div>
              <input
                type="range"
                min="140"
                max="170"
                step="1"
                value={steamConfig.temperature}
                onChange={(e) =>
                  onSteamConfigChange({
                    ...steamConfig,
                    temperature: parseInt(e.target.value, 10),
                    activePresetId: undefined,
                  })
                }
                className="w-full accent-amber-400 h-1.5 rounded bg-decent-dark mt-1.5 mb-2.5 cursor-pointer"
              />

              {/* Dynamic Wrapping Preset Buttons with Add/Remove */}
              <div className="flex flex-wrap gap-1.5 items-center">
                {steamTempPresets.map((temp) => (
                  <div key={temp} className="relative group inline-flex">
                    <button
                      type="button"
                      onClick={() => onSteamConfigChange({ ...steamConfig, temperature: temp })}
                      className={`px-3 py-1 text-[11px] font-semibold rounded-lg border transition-all cursor-pointer ${
                        steamConfig.temperature === temp
                          ? "bg-amber-500/30 text-amber-300 border-amber-400 font-bold"
                          : "bg-decent-dark text-decent-muted border-decent-border hover:border-slate-500"
                      }`}
                    >
                      {temp}°C
                    </button>
                    {isEditingSteamPresets && steamTempPresets.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRemoveSteamTemp(temp);
                        }}
                        className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-rose-600 text-white flex items-center justify-center text-[10px] font-bold shadow-md hover:bg-rose-500 cursor-pointer"
                        title="Remove preset"
                      >
                        ×
                      </button>
                    )}
                  </div>
                ))}

                <button
                  type="button"
                  onClick={handleAddSteamTemp}
                  className="px-2 py-1 text-[10.5px] font-semibold rounded-lg border border-dashed border-amber-500/50 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 transition-all flex items-center space-x-1 cursor-pointer"
                  title="Add current slider temperature as preset"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add {steamConfig.temperature}°</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsEditingSteamPresets(!isEditingSteamPresets)}
                  className={`p-1 rounded-lg border text-[10px] transition-all cursor-pointer ${
                    isEditingSteamPresets
                      ? "bg-rose-500/20 text-rose-300 border-rose-400"
                      : "bg-decent-dark text-decent-muted border-decent-border hover:text-white"
                  }`}
                  title={isEditingSteamPresets ? "Done editing" : "Edit presets"}
                >
                  {isEditingSteamPresets ? <Check className="w-3.5 h-3.5" /> : <Pencil className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
            {openRulerKey === "steam_temp" && (
              <TactileRulerSlider
                label="Steam Temp"
                unit="°C"
                value={steamConfig.temperature}
                min={140}
                max={170}
                step={1}
                majorStep={5}
                decimals={0}
                accentColor="amber"
                theme={theme}
                anchorRef={steamTempAnchorRef}
                presets={steamTempPresets.map((t) => ({ label: `${t}°`, value: t }))}
                onChange={(next) =>
                  onSteamConfigChange({ ...steamConfig, temperature: next, activePresetId: undefined })
                }
                onClose={() => setOpenRulerKey(null)}
              />
            )}
            </div>

            {/* Auto-Purge & Timeout Setting */}
            <div className="p-3.5 rounded-xl bg-decent-card border border-decent-border/60 transition-all">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs font-semibold text-amber-400 uppercase">Auto-Purge Wand</div>
                  <div className="text-[10px] text-decent-muted mt-0.5">
                    Automatically clears milk residue upon steam finish
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onSteamConfigChange({ ...steamConfig, autoPurge: !steamConfig.autoPurge })
                  }
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                    steamConfig.autoPurge
                      ? "bg-amber-500/30 text-amber-300 border-amber-400"
                      : "bg-decent-dark text-decent-muted border-decent-border"
                  }`}
                >
                  {steamConfig.autoPurge ? "Enabled" : "Disabled"}
                </button>
              </div>

              {steamConfig.autoPurge && (
                <div ref={purgeAnchorRef} className="mt-3 pt-2.5 border-t border-decent-border/50 animate-in fade-in duration-150">
                  <div className="flex items-center justify-between text-xs">
                    <button
                      type="button"
                      onClick={() => toggleRuler("purge")}
                      className="text-decent-muted font-medium hover:text-amber-300 cursor-pointer flex items-center gap-1"
                    >
                      <span>Purge Timeout</span>
                      <span className="font-mono text-[10px] text-amber-400">▾</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleRuler("purge")}
                      className="font-bold font-mono text-white hover:text-amber-300 cursor-pointer"
                    >
                      {steamConfig.autoPurgeSeconds ?? 3} <span className="text-[10px] text-decent-muted">s</span>
                    </button>
                  </div>
                  <input
                    type="range"
                    min="1"
                    max="10"
                    step="1"
                    value={steamConfig.autoPurgeSeconds ?? 3}
                    onChange={(e) =>
                      onSteamConfigChange({
                        ...steamConfig,
                        autoPurgeSeconds: parseInt(e.target.value, 10),
                      })
                    }
                    className="w-full accent-amber-400 h-1.5 rounded bg-decent-dark mt-2 cursor-pointer"
                  />
                  <div className="flex items-center justify-between text-[9.5px] font-mono text-decent-muted mt-1">
                    <span>1s (Quick blast)</span>
                    <span>3s</span>
                    <span>10s (Extended)</span>
                  </div>
                  {openRulerKey === "purge" && (
                    <TactileRulerSlider
                      label="Purge Timeout"
                      unit="s"
                      value={steamConfig.autoPurgeSeconds ?? 3}
                      min={1}
                      max={10}
                      step={1}
                      majorStep={2}
                      decimals={0}
                      accentColor="amber"
                      theme={theme}
                      anchorRef={purgeAnchorRef}
                      presets={[1, 3, 5, 8].map((s) => ({ label: `${s}s`, value: s }))}
                      onChange={(next) =>
                        onSteamConfigChange({ ...steamConfig, autoPurgeSeconds: next })
                      }
                      onClose={() => setOpenRulerKey(null)}
                    />
                  )}
                </div>
              )}
            </div>

            {/* Steam Flow Rate */}
            <div>
              <div ref={steamFlowAnchorRef} className="p-3.5 rounded-xl bg-decent-card border border-decent-border/60">
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => toggleRuler("steam_flow")}
                    className="text-xs text-decent-muted uppercase font-medium hover:text-amber-300 cursor-pointer flex items-center gap-1"
                  >
                    <span>Steam Flow Rate</span>
                    <span className="font-mono text-[10px] text-amber-400">▾</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleRuler("steam_flow")}
                    className="text-lg font-bold font-mono text-white hover:text-amber-300 cursor-pointer"
                  >
                    {steamConfig.flowRate.toFixed(1)} <span className="text-xs text-decent-muted font-normal">ml/s</span>
                  </button>
                </div>
                <input
                  type="range"
                  min="0.8"
                  max="2.5"
                  step="0.1"
                  value={steamConfig.flowRate}
                  onChange={(e) =>
                    onSteamConfigChange({ ...steamConfig, flowRate: parseFloat(e.target.value) })
                  }
                  className="w-full accent-amber-400 h-1.5 rounded bg-decent-dark mt-2.5 cursor-pointer"
                />
              </div>
              {openRulerKey === "steam_flow" && (
                <TactileRulerSlider
                  label="Steam Flow"
                  unit="ml/s"
                  value={steamConfig.flowRate}
                  min={0.8}
                  max={2.5}
                  step={0.1}
                  majorStep={0.5}
                  decimals={1}
                  accentColor="amber"
                  theme={theme}
                  anchorRef={steamFlowAnchorRef}
                  presets={[0.8, 1.2, 1.6, 2.0].map((v) => ({ label: v.toFixed(1), value: v }))}
                  onChange={(next) => onSteamConfigChange({ ...steamConfig, flowRate: next })}
                  onClose={() => setOpenRulerKey(null)}
                />
              )}
            </div>

            {/* Steam Duration Cutoff (1 second increments) + Milk Weight Auto-Timer */}
            <div>
              <div ref={steamDurAnchorRef} className="p-3.5 rounded-xl bg-decent-card border border-decent-border/60 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => toggleRuler("steam_dur")}
                    className="text-xs text-decent-muted uppercase font-medium hover:text-amber-300 cursor-pointer flex items-center gap-1"
                  >
                    <span>Auto-Cutoff Timer</span>
                    <span className="font-mono text-[10px] text-amber-400">▾</span>
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={scaleWeightGrams < 20}
                      onClick={() => {
                        const secs = calculateSteamSecondsFromMilkWeight(
                          scaleWeightGrams,
                          steamConfig.flowRate,
                          steamConfig.temperature
                        );
                        onSteamConfigChange({
                          ...steamConfig,
                          durationSeconds: secs,
                          activePresetId: undefined,
                        });
                      }}
                      title="Set steam cutoff timer from current milk weight on the scale"
                      className="px-2 py-0.5 rounded-md bg-sky-500/20 hover:bg-sky-500/30 disabled:opacity-40 border border-sky-400/50 text-sky-300 text-[10px] font-bold cursor-pointer"
                    >
                      From Scale{scaleWeightGrams >= 20 ? ` (${Math.round(scaleWeightGrams)}g)` : ""}
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleRuler("steam_dur")}
                      className="text-lg font-bold font-mono text-white hover:text-amber-300 cursor-pointer"
                    >
                      {steamConfig.durationSeconds} <span className="text-xs text-decent-muted font-normal">s</span>
                    </button>
                  </div>
                </div>
                <input
                  type="range"
                  min="10"
                  max="90"
                  step="1"
                  value={steamConfig.durationSeconds}
                  onChange={(e) =>
                    onSteamConfigChange({
                      ...steamConfig,
                      durationSeconds: parseInt(e.target.value, 10),
                      activePresetId: undefined,
                    })
                  }
                  className="w-full accent-amber-400 h-1.5 rounded bg-decent-dark cursor-pointer"
                />
              </div>
              {openRulerKey === "steam_dur" && (
                <TactileRulerSlider
                  label="Auto-Cutoff"
                  unit="s"
                  value={steamConfig.durationSeconds}
                  min={10}
                  max={90}
                  step={1}
                  majorStep={5}
                  decimals={0}
                  accentColor="amber"
                  theme={theme}
                  anchorRef={steamDurAnchorRef}
                  presets={[20, 35, 45, 60].map((s) => ({ label: `${s}s`, value: s }))}
                  onChange={(next) =>
                    onSteamConfigChange({ ...steamConfig, durationSeconds: next, activePresetId: undefined })
                  }
                  onClose={() => setOpenRulerKey(null)}
                />
              )}
            </div>

            {/* Named Milk-Pitcher Steam Timers & Stop-at-Temp */}
            {steamTimerPresets.length > 0 && (
              <div className="p-3.5 rounded-xl bg-decent-card border border-decent-border/60 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-amber-400 uppercase font-semibold flex items-center space-x-1.5">
                    <Timer className="w-3.5 h-3.5" />
                    <span>Milk Pitcher Timers</span>
                  </span>
                  {steamConfig.heaterEnabled === false && (
                    <div className="px-2.5 py-1.5 rounded-lg bg-amber-950/40 border border-amber-500/40 text-[10px] text-amber-200">
                      Steam heater is OFF — tapping a pitcher timer enables steam preheat.
                    </div>
                  )}
                  {recentSteams.length > 0 && (
                    <span className="text-[10px] font-mono text-slate-400">
                      {recentSteams.length} recent steams
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {steamTimerPresets.map((preset) => {
                    const isSelected = steamConfig.activePresetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onApplySteamTimerPreset?.(preset)}
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition-all ${
                          isSelected
                            ? "bg-amber-400 text-slate-950 border-amber-300 font-bold"
                            : "bg-decent-dark text-slate-200 border-decent-border hover:border-amber-400/50"
                        }`}
                      >
                        {preset.name} ({preset.durationSeconds}s)
                      </button>
                    );
                  })}
                </div>
                <div ref={milkTempAnchorRef}>
                  <div className="flex items-center justify-between text-[11px]">
                    <button
                      type="button"
                      onClick={() => toggleRuler("milk_temp")}
                      className="text-decent-muted uppercase hover:text-amber-300 cursor-pointer flex items-center gap-1"
                    >
                      <span>Stop At Milk Temp</span>
                      <span className="font-mono text-[10px] text-amber-400">▾</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleRuler("milk_temp")}
                      className="font-mono font-bold text-white hover:text-amber-300 cursor-pointer"
                    >
                      {steamConfig.stopAtTemperature && steamConfig.stopAtTemperature > 0
                        ? `${steamConfig.stopAtTemperature}°C`
                        : "Timer Only"}
                    </button>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="75"
                    step="1"
                    value={steamConfig.stopAtTemperature ?? 0}
                    onChange={(e) =>
                      onSteamConfigChange({
                        ...steamConfig,
                        stopAtTemperature: parseInt(e.target.value, 10),
                        activePresetId: undefined,
                      })
                    }
                    className="w-full accent-amber-400 h-1.5 rounded bg-decent-dark mt-1.5 cursor-pointer"
                  />
                  {openRulerKey === "milk_temp" && (
                    <TactileRulerSlider
                      label="Milk Temp"
                      unit="°C"
                      value={steamConfig.stopAtTemperature ?? 0}
                      min={0}
                      max={75}
                      step={1}
                      majorStep={5}
                      decimals={0}
                      accentColor="amber"
                      theme={theme}
                      anchorRef={milkTempAnchorRef}
                      presets={[0, 55, 60, 65].map((t) => ({ label: t === 0 ? "Off" : `${t}°`, value: t }))}
                      onChange={(next) =>
                        onSteamConfigChange({
                          ...steamConfig,
                          stopAtTemperature: next,
                          activePresetId: undefined,
                        })
                      }
                      onClose={() => setOpenRulerKey(null)}
                    />
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Water Content */}
        {activeTab === "water" && (
          <div className="space-y-3.5">
            {/* Dispense Temperature (Dynamic Presets + Option C Ruler) */}
            <div>
              <div ref={waterTempAnchorRef} className="p-3.5 rounded-xl bg-decent-card border border-decent-border/60 transition-all">
                <div className="flex items-center justify-between mb-1">
                  <button
                    type="button"
                    onClick={() => toggleRuler("water_temp")}
                    className="text-xs text-sky-400 uppercase font-semibold flex items-center gap-1 cursor-pointer hover:underline"
                  >
                    <span>Dispense Temperature</span>
                    <span className="font-mono text-[10px]">▾</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleRuler("water_temp")}
                    className="text-xl font-bold font-mono text-white cursor-pointer hover:text-sky-300"
                  >
                    {waterConfig.temperature} <span className="text-xs text-decent-muted font-normal">°C</span>
                  </button>
                </div>
              <input
                type="range"
                min="70"
                max="98"
                step="1"
                value={waterConfig.temperature}
                onChange={(e) =>
                  onWaterConfigChange({ ...waterConfig, temperature: parseInt(e.target.value, 10) })
                }
                className="w-full accent-sky-400 h-1.5 rounded bg-decent-dark mt-1.5 mb-2.5 cursor-pointer"
              />

              {/* Dynamic Wrapping Preset Buttons with Add/Remove */}
              <div className="flex flex-wrap gap-1.5 items-center">
                {waterTempPresets.map((temp) => (
                  <div key={temp} className="relative group inline-flex">
                    <button
                      type="button"
                      onClick={() => onWaterConfigChange({ ...waterConfig, temperature: temp })}
                      className={`px-3 py-1 text-[11px] font-semibold rounded-lg border transition-all cursor-pointer ${
                        waterConfig.temperature === temp
                          ? "bg-sky-500/30 text-sky-300 border-sky-400 font-bold"
                          : "bg-decent-dark text-decent-muted border-decent-border hover:border-slate-500"
                      }`}
                    >
                      {temp}°C
                    </button>
                    {isEditingWaterTempPresets && waterTempPresets.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRemoveWaterTemp(temp);
                        }}
                        className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-rose-600 text-white flex items-center justify-center text-[10px] font-bold shadow-md hover:bg-rose-500 cursor-pointer"
                        title="Remove preset"
                      >
                        ×
                      </button>
                    )}
                  </div>
                ))}

                <button
                  type="button"
                  onClick={handleAddWaterTemp}
                  className="px-2 py-1 text-[10.5px] font-semibold rounded-lg border border-dashed border-sky-500/50 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20 transition-all flex items-center space-x-1 cursor-pointer"
                  title="Add current temperature as preset"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add {waterConfig.temperature}°</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsEditingWaterTempPresets(!isEditingWaterTempPresets)}
                  className={`p-1 rounded-lg border text-[10px] transition-all cursor-pointer ${
                    isEditingWaterTempPresets
                      ? "bg-rose-500/20 text-rose-300 border-rose-400"
                      : "bg-decent-dark text-decent-muted border-decent-border hover:text-white"
                  }`}
                  title={isEditingWaterTempPresets ? "Done editing" : "Edit presets"}
                >
                  {isEditingWaterTempPresets ? <Check className="w-3.5 h-3.5" /> : <Pencil className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
            {openRulerKey === "water_temp" && (
              <TactileRulerSlider
                label="Water Temp"
                unit="°C"
                value={waterConfig.temperature}
                min={70}
                max={98}
                step={1}
                majorStep={5}
                decimals={0}
                accentColor="sky"
                theme={theme}
                anchorRef={waterTempAnchorRef}
                presets={waterTempPresets.map((t) => ({ label: `${t}°`, value: t }))}
                onChange={(next) => onWaterConfigChange({ ...waterConfig, temperature: next })}
                onClose={() => setOpenRulerKey(null)}
              />
            )}
            </div>

            {/* Target Volume (1 ml slider increments + Option C Ruler) */}
            <div>
              <div ref={waterVolAnchorRef} className="p-3.5 rounded-xl bg-decent-card border border-decent-border/60 transition-all">
                <div className="flex items-center justify-between mb-1">
                  <button
                    type="button"
                    onClick={() => toggleRuler("water_vol")}
                    className="text-xs text-sky-400 uppercase font-semibold flex items-center gap-1 cursor-pointer hover:underline"
                  >
                    <span>Target Volume</span>
                    <span className="font-mono text-[10px]">▾</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleRuler("water_vol")}
                    className="text-xl font-bold font-mono text-white cursor-pointer hover:text-sky-300"
                  >
                    {waterConfig.volumeMl} <span className="text-xs text-decent-muted font-normal">ml</span>
                  </button>
                </div>
              <input
                type="range"
                min="30"
                max="450"
                step="1"
                value={waterConfig.volumeMl}
                onChange={(e) =>
                  onWaterConfigChange({ ...waterConfig, volumeMl: parseInt(e.target.value, 10) })
                }
                className="w-full accent-sky-400 h-1.5 rounded bg-decent-dark mt-1.5 mb-2.5 cursor-pointer"
              />

              {/* Dynamic Wrapping Preset Buttons with Add/Remove */}
              <div className="flex flex-wrap gap-1.5 items-center">
                {waterVolPresets.map((vol) => (
                  <div key={vol} className="relative group inline-flex">
                    <button
                      type="button"
                      onClick={() => onWaterConfigChange({ ...waterConfig, volumeMl: vol })}
                      className={`px-3 py-1 text-[11px] font-semibold rounded-lg border transition-all cursor-pointer ${
                        waterConfig.volumeMl === vol
                          ? "bg-sky-500/30 text-sky-300 border-sky-400 font-bold"
                          : "bg-decent-dark text-decent-muted border-decent-border hover:border-slate-500"
                      }`}
                    >
                      {vol}ml
                    </button>
                    {isEditingWaterVolPresets && waterVolPresets.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRemoveWaterVol(vol);
                        }}
                        className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-rose-600 text-white flex items-center justify-center text-[10px] font-bold shadow-md hover:bg-rose-500 cursor-pointer"
                        title="Remove preset"
                      >
                        ×
                      </button>
                    )}
                  </div>
                ))}

                <button
                  type="button"
                  onClick={handleAddWaterVol}
                  className="px-2 py-1 text-[10.5px] font-semibold rounded-lg border border-dashed border-sky-500/50 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20 transition-all flex items-center space-x-1 cursor-pointer"
                  title="Add current volume as preset"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add {waterConfig.volumeMl}ml</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsEditingWaterVolPresets(!isEditingWaterVolPresets)}
                  className={`p-1 rounded-lg border text-[10px] transition-all cursor-pointer ${
                    isEditingWaterVolPresets
                      ? "bg-rose-500/20 text-rose-300 border-rose-400"
                      : "bg-decent-dark text-decent-muted border-decent-border hover:text-white"
                  }`}
                  title={isEditingWaterVolPresets ? "Done editing" : "Edit presets"}
                >
                  {isEditingWaterVolPresets ? <Check className="w-3.5 h-3.5" /> : <Pencil className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
            {openRulerKey === "water_vol" && (
              <TactileRulerSlider
                label="Water Vol"
                unit="ml"
                value={waterConfig.volumeMl}
                min={30}
                max={450}
                step={1}
                majorStep={10}
                decimals={0}
                accentColor="sky"
                theme={theme}
                anchorRef={waterVolAnchorRef}
                presets={waterVolPresets.map((v) => ({ label: `${v}`, value: v }))}
                onChange={(next) => onWaterConfigChange({ ...waterConfig, volumeMl: next })}
                onClose={() => setOpenRulerKey(null)}
              />
            )}
            </div>

            {/* Water Flow Rate (0.1 ml/s slider increments + Option C Ruler) */}
            <div>
              <div ref={waterFlowAnchorRef} className="p-3.5 rounded-xl bg-decent-card border border-decent-border/60">
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => toggleRuler("water_flow")}
                    className="text-xs text-decent-muted uppercase font-medium hover:text-sky-300 cursor-pointer flex items-center gap-1"
                  >
                    <span>Water Flow Rate</span>
                    <span className="font-mono text-[10px] text-sky-400">▾</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleRuler("water_flow")}
                    className="text-lg font-bold font-mono text-white hover:text-sky-300 cursor-pointer"
                  >
                    {waterConfig.flowRate.toFixed(1)} <span className="text-xs text-decent-muted font-normal">ml/s</span>
                  </button>
                </div>
                <input
                  type="range"
                  min="1.0"
                  max="8.0"
                  step="0.1"
                  value={waterConfig.flowRate}
                  onChange={(e) =>
                    onWaterConfigChange({ ...waterConfig, flowRate: parseFloat(e.target.value) })
                  }
                  className="w-full accent-sky-400 h-1.5 rounded bg-decent-dark mt-2.5 cursor-pointer"
                />
              </div>
              {openRulerKey === "water_flow" && (
                <TactileRulerSlider
                  label="Water Flow"
                  unit="ml/s"
                  value={waterConfig.flowRate}
                  min={1.0}
                  max={8.0}
                  step={0.1}
                  majorStep={0.5}
                  decimals={1}
                  accentColor="sky"
                  theme={theme}
                  anchorRef={waterFlowAnchorRef}
                  presets={[2, 4, 6, 8].map((v) => ({ label: `${v.toFixed(1)}`, value: v }))}
                  onChange={(next) => onWaterConfigChange({ ...waterConfig, flowRate: next })}
                  onClose={() => setOpenRulerKey(null)}
                />
              )}
            </div>
          </div>
        )}

        {/* Tab 4: Maintenance Content */}
        {activeTab === "maintenance" && (() => {
          const isDescaling = machineActivity?.kind === "descaling";
          const isAirPurging = machineActivity?.kind === "airPurge";
          const cleaningEnabled = machineMaintenanceConfig?.cleaningReminderEnabled !== false;
          const descaleEnabled = machineMaintenanceConfig?.descaleReminderEnabled !== false;
          const selectedCleanTitle =
            machineMaintenanceConfig?.cleaningProfileTitle || DEFAULT_CLEANING_PROFILE_TITLE;
          const cleanOptions = (() => {
            const seen = new Set<string>();
            const list: string[] = [];
            for (const p of availableCleaningProfiles) {
              const t = (p.title || "").trim();
              if (t && !seen.has(t.toLowerCase())) {
                seen.add(t.toLowerCase());
                list.push(t);
              }
            }
            if (!seen.has(DEFAULT_CLEANING_PROFILE_TITLE.toLowerCase())) {
              list.unshift(DEFAULT_CLEANING_PROFILE_TITLE);
            }
            if (selectedCleanTitle && !seen.has(selectedCleanTitle.toLowerCase())) {
              list.push(selectedCleanTitle);
            }
            return list;
          })();
          return (
          <div className="space-y-3">
            <div>
              <div ref={flushAnchorRef} className="p-3.5 rounded-xl bg-decent-card border border-decent-border/60 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => toggleRuler("flush_dur")}
                    className="text-left cursor-pointer group"
                    title="Open flush duration ruler"
                  >
                    <span className="text-xs text-emerald-400 font-semibold uppercase flex items-center gap-1">
                      <span>Shower Screen Flush</span>
                      <span className="font-mono text-[10px]">▾</span>
                    </span>
                    <div className="text-sm font-bold text-white group-hover:text-emerald-300 mt-0.5">
                      {maintenanceConfig.flushDurationSeconds}s Flush ({maintenanceConfig.flushVolumeMl}ml)
                    </div>
                  </button>
                <div className="flex items-center space-x-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      onMaintenanceConfigChange({
                        ...maintenanceConfig,
                        flushDurationSeconds: Math.max(1, maintenanceConfig.flushDurationSeconds - 1),
                      })
                    }
                    className="w-7 h-7 rounded-lg bg-decent-dark border border-decent-border flex items-center justify-center text-decent-muted hover:text-white"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onMaintenanceConfigChange({
                        ...maintenanceConfig,
                        flushDurationSeconds: Math.min(10, maintenanceConfig.flushDurationSeconds + 1),
                      })
                    }
                    className="w-7 h-7 rounded-lg bg-decent-dark border border-decent-border flex items-center justify-center text-decent-muted hover:text-white"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onTriggerFlush()}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs active:scale-95 transition-all ml-1"
                  >
                    Flush
                  </button>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onTriggerFlush(20)}
                className="w-full py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-[11px] font-semibold transition-colors"
              >
                Quick 20s Cleaning Flush
              </button>
              </div>
              {openRulerKey === "flush_dur" && (
                <TactileRulerSlider
                  label="Flush Time"
                  unit="s"
                  value={maintenanceConfig.flushDurationSeconds}
                  min={1}
                  max={10}
                  step={1}
                  majorStep={2}
                  decimals={0}
                  accentColor="emerald"
                  theme={theme}
                  anchorRef={flushAnchorRef}
                  presets={[2, 4, 6, 10].map((s) => ({ label: `${s}s`, value: s }))}
                  onChange={(next) =>
                    onMaintenanceConfigChange({ ...maintenanceConfig, flushDurationSeconds: next })
                  }
                  onClose={() => setOpenRulerKey(null)}
                />
              )}
            </div>

            {/* Live Group Head Cleaning Card */}
            <div className="p-3.5 rounded-xl bg-decent-card border border-amber-500/35 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center space-x-1.5 min-w-0">
                  <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="text-xs text-amber-300 font-semibold uppercase truncate">Group Head Cleaning</span>
                </div>
                {maintenanceStatus && (
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded font-bold shrink-0 ${
                      !cleaningEnabled
                        ? "bg-slate-800 text-slate-400"
                        : maintenanceStatus.isCleaningDue
                        ? "bg-rose-500/25 text-rose-300 border border-rose-500/40"
                        : "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                    }`}
                  >
                    {!cleaningEnabled
                      ? "Muted"
                      : maintenanceStatus.isCleaningDue
                      ? `Due (${maintenanceStatus.cleaningDaysPassed}d)`
                      : `${maintenanceStatus.cleaningDaysRemaining}d left`}
                  </span>
                )}
              </div>

              {machineMaintenanceConfig && onMachineMaintenanceConfigChange && (
                <>
                  <select
                    value={selectedCleanTitle}
                    onChange={(e) =>
                      onMachineMaintenanceConfigChange({
                        ...machineMaintenanceConfig,
                        cleaningProfileTitle: e.target.value,
                      })
                    }
                    className="w-full px-2 py-1.5 rounded-lg bg-decent-dark border border-decent-border text-[11px] text-white focus:outline-none focus:border-amber-400"
                  >
                    {cleanOptions.map((title) => (
                      <option key={title} value={title}>
                        {title}
                      </option>
                    ))}
                  </select>
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 7].map((days) => (
                        <button
                          key={days}
                          type="button"
                          onClick={() =>
                            onMachineMaintenanceConfigChange({
                              ...machineMaintenanceConfig,
                              cleaningIntervalDays: days,
                            })
                          }
                          className={`px-2 py-0.5 rounded text-[10px] font-bold border transition-colors ${
                            machineMaintenanceConfig.cleaningIntervalDays === days
                              ? "bg-amber-500/25 border-amber-400 text-amber-200"
                              : "bg-decent-dark border-decent-border text-decent-muted hover:text-white"
                          }`}
                        >
                          {days}d
                        </button>
                      ))}
                    </div>
                    <span className="text-[10px] text-decent-muted font-mono">
                      {formatTimeAgo(machineMaintenanceConfig.lastCleaningTimestamp)}
                    </span>
                  </div>
                </>
              )}

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onLoadCleaningProfile?.(selectedCleanTitle)}
                  className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border transition-colors ${
                    isCleaningProfileActive
                      ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-300"
                      : "bg-amber-500/25 hover:bg-amber-500/35 border-amber-400/50 text-amber-200"
                  }`}
                >
                  {isCleaningProfileActive ? "Loaded ✓" : "Load Profile"}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenMaintenanceAssistant?.("cleaning")}
                  className="py-1.5 px-2 rounded-lg bg-decent-dark hover:bg-white/10 border border-decent-border text-[11px] font-semibold text-slate-200 transition-colors"
                >
                  Guide
                </button>
              </div>
              {machineMaintenanceConfig && onMachineMaintenanceConfigChange && (
                <button
                  type="button"
                  onClick={() =>
                    onMachineMaintenanceConfigChange({
                      ...machineMaintenanceConfig,
                      lastCleaningTimestamp: Date.now(),
                    })
                  }
                  className="w-full py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-[11px] font-semibold transition-colors"
                >
                  Mark Cleaned
                </button>
              )}
            </div>

            {/* Live Machine Descale Card */}
            <div className="p-3.5 rounded-xl bg-decent-card border border-sky-500/35 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center space-x-1.5 min-w-0">
                  <Droplets className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span className="text-xs text-sky-300 font-semibold uppercase truncate">Machine Descale</span>
                </div>
                {maintenanceStatus && (
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded font-bold shrink-0 ${
                      isDescaling
                        ? "bg-sky-500/30 text-sky-200 border border-sky-400/50 animate-pulse"
                        : !descaleEnabled
                        ? "bg-slate-800 text-slate-400"
                        : maintenanceStatus.isDescaleDue
                        ? "bg-rose-500/25 text-rose-300 border border-rose-500/40"
                        : "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                    }`}
                  >
                    {isDescaling
                      ? "Running"
                      : !descaleEnabled
                      ? "Muted"
                      : maintenanceStatus.isDescaleDue
                      ? `Due (${maintenanceStatus.descaleMonthsPassed}m)`
                      : `${maintenanceStatus.descaleMonthsRemaining}m left`}
                  </span>
                )}
              </div>

              {machineMaintenanceConfig && onMachineMaintenanceConfigChange && (
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 6].map((months) => (
                      <button
                        key={months}
                        type="button"
                        onClick={() =>
                          onMachineMaintenanceConfigChange({
                            ...machineMaintenanceConfig,
                            descaleIntervalMonths: months,
                          })
                        }
                        className={`px-2 py-0.5 rounded text-[10px] font-bold border transition-colors ${
                          machineMaintenanceConfig.descaleIntervalMonths === months
                            ? "bg-sky-500/25 border-sky-400 text-sky-200"
                            : "bg-decent-dark border-decent-border text-decent-muted hover:text-white"
                        }`}
                      >
                        {months}m
                      </button>
                    ))}
                  </div>
                  <span className="text-[10px] text-decent-muted font-mono">
                    {formatTimeAgo(machineMaintenanceConfig.lastDescaleTimestamp)}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-1.5">
                {isDescaling ? (
                  <button
                    type="button"
                    onClick={() => void onStopMachine?.()}
                    className="py-1.5 px-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold transition-colors"
                  >
                    Stop Descale
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      if (onOpenMaintenanceAssistant) {
                        onOpenMaintenanceAssistant("descale");
                      } else if (onStartDescale) {
                        void onStartDescale();
                      }
                    }}
                    className="py-1.5 px-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold transition-colors"
                  >
                    Descale
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onOpenMaintenanceAssistant?.("descale")}
                  className="py-1.5 px-2 rounded-lg bg-decent-dark hover:bg-white/10 border border-decent-border text-[11px] font-semibold text-slate-200 transition-colors"
                >
                  Guide
                </button>
              </div>
              {machineMaintenanceConfig && onMachineMaintenanceConfigChange && (
                <button
                  type="button"
                  onClick={() =>
                    onMachineMaintenanceConfigChange({
                      ...machineMaintenanceConfig,
                      lastDescaleTimestamp: Date.now(),
                    })
                  }
                  className="w-full py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-[11px] font-semibold transition-colors"
                >
                  Mark Descaled
                </button>
              )}
            </div>

            <div className="p-3.5 rounded-xl bg-decent-card border border-decent-border/60">
              <div className="flex items-center justify-between">
                <span className="text-xs text-decent-muted font-semibold uppercase">
                  Transport Mode (Air Purge)
                </span>
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                    isAirPurging
                      ? "bg-rose-500/30 text-rose-200 border border-rose-400/50 animate-pulse"
                      : "bg-slate-800 text-slate-300 border border-slate-700"
                  }`}
                >
                  {isAirPurging ? "Draining" : "Air Purge"}
                </span>
              </div>
              <p className="text-[11px] text-decent-muted mt-1">
                Drains boilers &amp; thermoblocks for winter transit or shipping (requires empty/removed water tank).
              </p>
              {isAirPurging ? (
                <button
                  type="button"
                  onClick={() => void onStopMachine?.()}
                  className="w-full mt-2 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white transition-colors"
                >
                  Stop Transport Drain
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onOpenMaintenanceAssistant?.("transport")}
                  className="w-full mt-2 py-1.5 rounded-lg bg-rose-600/25 hover:bg-rose-600/40 border border-rose-500/50 text-xs font-semibold text-rose-200 transition-colors"
                >
                  Open Transport Drain
                </button>
              )}
            </div>
          </div>
          );
        })()}
        </>
        )}
      </ScrollHintArea>

      {/* 3. Bottom Navigation Shortcuts */}
      <div className="shrink-0 mt-auto pt-2 lg:pt-2.5 border-t border-slate-700/80 grid grid-cols-4 gap-1.5">
        <button
          type="button"
          onClick={onOpenBeanDrawer}
          className={`flex flex-col items-center justify-center py-2 lg:py-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer active:scale-95 shadow-sm ${
            activeSection === "beans"
              ? "bg-amber-400 text-slate-950 border-amber-300 font-black shadow-md"
              : "bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200 hover:text-white"
          }`}
          title="Toggle Coffee Beans in Main View"
        >
          <FolderArchive className={`w-4 h-4 mb-0.5 shrink-0 ${activeSection === "beans" ? "text-slate-950" : "text-amber-400"}`} />
          <span>Beans</span>
        </button>
        <button
          type="button"
          onClick={onOpenProfileDrawer}
          className={`flex flex-col items-center justify-center py-2 lg:py-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer active:scale-95 shadow-sm ${
            activeSection === "profiles"
              ? "bg-sky-400 text-slate-950 border-sky-300 font-black shadow-md"
              : "bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200 hover:text-white"
          }`}
          title="Toggle Extraction Profiles in Main View"
        >
          <BookOpen className={`w-4 h-4 mb-0.5 shrink-0 ${activeSection === "profiles" ? "text-slate-950" : "text-sky-400"}`} />
          <span>Profiles</span>
        </button>
        <button
          type="button"
          onClick={onOpenHistory}
          className={`flex flex-col items-center justify-center py-2 lg:py-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer active:scale-95 shadow-sm ${
            activeSection === "history"
              ? "bg-emerald-400 text-slate-950 border-emerald-300 font-black shadow-md"
              : "bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200 hover:text-white"
          }`}
          title="Toggle Shot History in Main View"
        >
          <History className={`w-4 h-4 mb-0.5 shrink-0 ${activeSection === "history" ? "text-slate-950" : "text-emerald-400"}`} />
          <span>History</span>
        </button>
        <button
          type="button"
          onClick={onOpenSettings}
          className="relative flex flex-col items-center justify-center py-2 lg:py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 hover:text-white text-xs font-bold transition-all cursor-pointer active:scale-95 shadow-sm"
          title={
            setupIndicators?.settings
              ? `Initial setup recommended: ${[
                  setupIndicators.gear ? "Gear & Prep" : null,
                  setupIndicators.maintenance ? "Maintenance triggers" : null,
                ]
                  .filter(Boolean)
                  .join(", ")}`
              : "Open Settings"
          }
        >
          {setupIndicators?.settings && (
            <span
              aria-hidden="true"
              className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-rose-500 ring-2 ring-slate-950 shadow-[0_0_8px_rgba(244,63,94,0.85)] pointer-events-none"
            />
          )}
          <Sliders className="w-4 h-4 mb-0.5 text-purple-400 shrink-0" />
          <span>Settings</span>
        </button>
      </div>
    </aside>
  );
};

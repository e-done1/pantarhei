import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, LogOut, Moon, Plus, Scale, Settings, SlidersHorizontal, User, Users, X, AlertTriangle } from "lucide-react";
import { decaid, exitDecaidSkin } from "./services/decaidConnection.ts";
import { decaidStore } from "./services/decaidStore.ts";
import {
  applyThemeToDocument,
  loadAppTheme,
  normalizeAppTheme,
  saveAppTheme,
  THEME_STORAGE_KEY,
  THEME_STORE_KEY,
  type AppTheme,
} from "./utils/themePalette.ts";
import {
  deriveMachineActivity,
  isWarmingActivity,
  isActiveOpActivity,
  activityBadgeLabel,
} from "./services/machineActivity.ts";
import { simulator, type TelemetryPoint, type MachineSnapshot, type ScaleSnapshot } from "./services/telemetrySimulator.ts";
import type { CockpitTabId, CoffeeTabConfig, SteamTabConfig, WaterTabConfig, MaintenanceTabConfig } from "./types/cockpitTabs.ts";
import {
  loadSteamConfigFromStorage,
  saveSteamConfigToStorage,
  resolveEffectiveSteamHeaterEnabled,
} from "./types/cockpitTabs.ts";
import {
  findGoldenShot,
} from "./utils/shotComparison.ts";
import {
  loadStopPredictionStore,
  saveStopPredictionStore,
  computeShotWaterInMl,
  recordShotDripObservation,
  recordVirtualScaleObservation,
  predictVirtualScaleTargetVolumeMl,
  type StopPredictionStore,
} from "./utils/stopPrediction.ts";
import {
  MAX_BAG_SHORTCUT_PILLS,
  loadBarDisplayPrefs,
  saveBarDisplayPrefs,
  applyUiScalePercent,
  playBarCue,
  selectBagShortcuts,
  isViewportAlreadyFullscreen,
  shouldShowFullscreenPrompt,
  type BarDisplayPrefs,
} from "./utils/barAudioAndDisplay.ts";
import {
  SOUND_PREFS_STORAGE_KEY,
  SOUND_PREFS_STORE_KEY,
  loadSoundPreferences,
  normalizeSoundPreferences,
  playSoundEvent,
  primeSoundEngine,
  resolveEffectiveSoundPreferences,
  saveSoundPreferences,
  setActiveSoundPreferences,
  type SoundPreferences,
} from "./services/soundEngine.ts";
import {
  pluginSurfaceManager,
  type PluginSurfaceItem,
} from "./services/pluginSurfaces.ts";
import type { PantaBean } from "./types/bean.ts";
import { loadBeansFromStorage, saveBeansToStorage, createNewBeanEntry, extractBeansFromShots, deductBeanDose, addBagToBean, computeAvailableCoffeeSummary, upsertBeanInList, generateUUID } from "./types/bean.ts";
import type { CafeHeaderConfig } from "./types/header.ts";
import { uploadShotToVisualizer, loadVisualizerSettings } from "./services/visualizerBridge.ts";
import { extractCoffeeDetails, loadDYESettings } from "./services/dyeBridge.ts";
import {
  assembleBackupSettingsPayload,
  buildBackupEnvelope,
  executeBackupImport,
  mergeBaristasList,
  mergeCustomersList,
  saveAutoBackup,
} from "./services/backupManager.ts";
import type { PantaRheiBackupEnvelope } from "./types/backup.ts";
import {
  getBundledCuratedProfiles,
  hasGatewaySyncPayload,
  seedBundledProfilesToDecaid,
} from "./services/profileSeeder.ts";
import {
  loadCustomProfilesFromStorage,
  saveCustomProfilesToStorage,
  loadRecentProfileUsage,
  saveRecentProfileUsage,
  mergeRecentProfileUsage,
  recordRecentProfileUsage,
  deduplicateProfileLibrary,
  compareProfileTitlesAZ,
  type ProfileItem,
  type ProfileStep,
  type RecentProfileEntry,
} from "./types/profile.ts";
import { syncFromDecaidGateway, saveBeanToDecaid, reconcilePostShotBeanWeight, addNewBagBatchToDecaid, fetchDecaidBeanConsumption, parseDecaidProfile, parseTclProfile } from "./services/legacyMigration.ts";
import {
  loadSimplicityMode,
  saveSimplicityMode,
  loadSimplicityPresets,
  saveSimplicityPresets,
  updatePresetSlot,
  clearPresetSlot,
  type PresetSlotIndex,
  type SimplicityPreset,
  type SimplicityPresetSlots,
} from "./types/presets.ts";

// Components
import { FluidBackground } from "./components/FluidBackground.tsx";
import {
  loadFluidDockConfig,
  saveFluidDockConfig,
  resolveEffectiveFluidSize,
  type FluidDockConfig,
} from "./utils/fluidDockConfig.ts";
import { HomeCafeHeader } from "./components/HomeCafeHeader.tsx";
import { LeftMenuPane } from "./components/LeftMenuPane.tsx";
import { CenterStatusPane } from "./components/CenterStatusPane.tsx";
import { SimplicityMainPane } from "./components/SimplicityMainPane.tsx";
import { PresetEditorModal } from "./components/PresetEditorModal.tsx";
import { LiveExtractionDashboard } from "./components/LiveExtractionDashboard.tsx";
import { PostShotSummaryModal } from "./components/PostShotSummaryModal.tsx";
import { BeanDrawer, type NewBagFormPayload } from "./components/BeanDrawer.tsx";
import { ProfileDrawer } from "./components/ProfileDrawer.tsx";
import { ShotHistoryDrawer } from "./components/ShotHistoryDrawer.tsx";
import { SettingsModal } from "./components/SettingsModal.tsx";
import type { SettingsTabId } from "./utils/settingsNavigation.ts";
import {
  REF_ALERT_CONFIG_STORE_KEY,
  REF_PINNED_REGISTRY_STORE_KEY,
  loadPinnedRefRegistry,
  loadRefAlertConfig,
  normalizePinnedRefRegistry,
  normalizeRefAlertConfig,
  savePinnedRefRegistry,
  saveRefAlertConfig,
  type PinnedReferenceRegistry,
  type ReferenceAlertConfig,
} from "./utils/referenceEnvelope.ts";
import { MaintenanceAssistantModal } from "./components/MaintenanceAssistantModal.tsx";
import { DeviceStatusPopover } from "./components/DeviceStatusPopover.tsx";
import { MadballDoserModal, type MadballApplyResult } from "./components/MadballDoserModal.tsx";
import {
  checkMadballPluginStatus,
  isMadballAvailable,
  isMadballDeviceRecord,
  loadMadballEnabledPref,
  loadMadballPrefs,
  saveMadballEnabledPref,
  saveMadballPrefs,
  rememberMadballDevice,
  reconnectMadballDevice,
  listMadballDevices,
  type MadballPrefs,
} from "./services/madballDoser.ts";
import { ScreensaverOverlay } from "./components/ScreensaverOverlay.tsx";
import { dispatchCanvasRepaint } from "./hooks/useCanvasRepaintSignal.ts";
import { resolveNoticeAutoDismissMs } from "./utils/uiNotice.ts";
import {
  SETTINGS_BUNDLE_STORE_KEY,
  SETTINGS_DIRTY_EVENT,
  applySettingsBundleToLocal,
  collectLocalSettingsBundle,
  isValidPersistedCoffeeConfig,
  resolveBootCoffeeConfig,
} from "./services/settingsPersistence.ts";
import { EquipmentSelectionModal } from "./components/EquipmentSelectionModal.tsx";
import { BaristaAvatarBadge, resolveBaristaAvatarDataUrl } from "./components/BaristaAvatarBadge.tsx";
import { BaristaSwitcherModal } from "./components/BaristaSwitcherModal.tsx";
import { BaristaEditorModal, type BaristaEditorSavePayload } from "./components/BaristaEditorModal.tsx";
import { CustomerDrawerModal, type CustomerFormPayload } from "./components/CustomerDrawerModal.tsx";
import {
  CustomerSummaryModal,
  type CustomerSummaryContextMode,
} from "./components/CustomerSummaryModal.tsx";
import { QrScannerModal } from "./components/QrScannerModal.tsx";
import {
  BARISTAS_STORAGE_KEY,
  ACTIVE_BARISTA_STORAGE_KEY,
  BARISTA_STARTUP_STORAGE_KEY,
  BARISTAS_STORE_KEY,
  ACTIVE_BARISTA_STORE_KEY,
  BARISTA_STARTUP_STORE_KEY,
  loadBaristasFromStorage,
  saveBaristasToStorage,
  loadActiveBaristaIdFromStorage,
  saveActiveBaristaIdToStorage,
  loadBaristaStartupPolicy,
  saveBaristaStartupPolicy,
  createBaristaAccount,
  createSharedPersonQrToken,
  hashBaristaPin,
  reassignAdminBarista,
  ensureSingleAdminBarista,
  canMutateGlobalEquipment,
  effectiveEquipmentForBarista,
  type BaristaAccount,
  type BaristaStartupPolicy,
} from "./types/barista.ts";
import {
  CUSTOMERS_STORAGE_KEY,
  ACTIVE_CUSTOMER_STORAGE_KEY,
  CUSTOMERS_STORE_KEY,
  ACTIVE_CUSTOMER_STORE_KEY,
  CUSTOMER_DRINK_STYLE_LABELS,
  loadCustomersFromStorage,
  saveCustomersToStorage,
  loadActiveCustomerIdFromStorage,
  saveActiveCustomerIdToStorage,
  createCustomerProfile,
  normalizePhoneDigits,
  recordCustomerDrink,
  matchClosestInStockBean,
  type CustomerProfile,
} from "./types/customer.ts";
import {
  PNG_CARD_CONFIG_STORAGE_KEY,
  PNG_CARD_CONFIG_STORE_KEY,
  loadPngCardConfig,
  savePngCardConfig,
  normalizePngCardConfig,
  type PngCardConfig,
} from "./types/pngCardConfig.ts";
import {
  loadGraphVisibility,
  saveGraphVisibility,
  loadChannelSensitivity,
  saveChannelSensitivity,
} from "./utils/graphAnalytics.ts";
import { resolveIdentityFromQr, type ParsedPantaRheiQr } from "./utils/qrScanner.ts";
import {
  DRINK_COMBOS_STORE_KEY,
  DRINK_WORKFLOWS_STORE_KEY,
  STEAM_TIMER_PRESETS_STORE_KEY,
  advanceToNextStage,
  loadDrinkCombosFromStorage,
  loadDrinkWorkflowsFromStorage,
  loadSteamTimerPresetsFromStorage,
  markStageFinished,
  markStageRunning,
  skipCurrentStage,
  startDrinkRun,
  type ActiveDrinkRun,
  type DecaidSteamRecord,
  type DrinkCombo,
  type DrinkWorkflow,
  type DrinkWorkflowStage,
  saveDrinkWorkflowsToStorage,
  saveSteamTimerPresetsToStorage,
  saveDrinkCombosToStorage,
  normalizeDrinkWorkflow,
  type SteamTimerPreset,
} from "./types/drinkWorkflow.ts";
import {
  AI_CONFIG_STORE_KEY,
  checkAndIncrementAiDailyQuota,
  isAiConfigured,
  loadAiConfig,
  sanitizeAiConfigForBackup,
  saveAiConfig,
  type AiConfig,
} from "./types/aiConfig.ts";
import {
  clearCompanionInbox,
  COMPANION_LOCAL_INBOX_KEY,
  ensureCompanionSession,
  publishCompanionCatalogSnapshot,
  publishCompanionLiveSnapshot,
  readCompanionInboxEvent,
  readCompanionTransferPackage,
  acknowledgeCompanionEvent,
  validateCompanionNonce,
  type CompanionRelayEvent,
} from "./services/companionBridge.ts";
import {
  parseVoiceCommandWithGemini,
  scanCoffeeBagLabelWithGemini,
} from "./services/geminiAiService.ts";
import {
  computeVoiceDiffs,
  type CockpitRollbackSnapshot,
  type VoiceBatchTransaction,
} from "./utils/voiceCommandExecutor.ts";
import {
  shouldShowPreShotScaleWarning,
  type ConnectedRuntimeGrinder,
} from "./utils/deviceRoles.ts";
import {
  createDecaidGrinder,
  fetchDecaidGrinders,
  GRIND_MEMORY_STORE_KEY,
  loadGrindMemory,
  mergeDecaidGrindersIntoInventory,
  recallGrindMemory,
  recordGrindMemory,
  saveGrindMemory,
  type DecaidGrinder,
  type GrindMemoryEntry,
} from "./services/grindersService.ts";
import type { ScreensaverConfig } from "./types/screensaver.ts";
import { loadScreensaverConfigFromStorage, saveScreensaverConfigToStorage } from "./types/screensaver.ts";
import type { ShotRecord } from "./types/shot.ts";
import type { EquipmentInventory, ActiveEquipmentSelection } from "./types/equipment.ts";
import type { MachineMaintenanceConfig } from "./types/maintenance.ts";
import {
  DEFAULT_CLEANING_PROFILE_TITLE,
  isCleaningProfile,
  loadMaintenanceConfig,
  saveMaintenanceConfig,
  getMaintenanceStatus,
} from "./types/maintenance.ts";
import {
  SETUP_PROGRESS_STORAGE_KEY,
  SETUP_PROGRESS_STORE_KEY,
  loadInitialSetupProgress,
  saveInitialSetupProgress,
  mergeInitialSetupProgress,
  computeSetupAttentionIndicators,
  type InitialSetupProgress,
} from "./types/setupProgress.ts";
import type { SystemVersionInfo, MachineConnectionStatus, ScaleConnectionStatus } from "./types/device.ts";
import {
  loadEquipmentInventory,
  saveEquipmentInventory,
  loadActiveEquipment,
  saveActiveEquipment,
} from "./types/equipment.ts";
import {
  loadShotHistoryFromStorage,
  saveShotHistoryToStorage,
  createShotRecord,
} from "./types/shot.ts";
import { mergeShots, mergeBeans, mergeProfiles, normalizeBeanKey } from "./types/backup.ts";



const FEATURE_BARISTA_USERS_ENABLED: boolean = true;
const FEATURE_CUSTOMERS_ENABLED: boolean = true;

export function App() {
  // Telemetry State
  const [currentPoint, setCurrentPoint] = useState<TelemetryPoint>({
    timestamp: Date.now(),
    timeSeconds: 0,
    pressure: 0,
    targetPressure: 0,
    flow: 0,
    targetFlow: 0,
    weightFlow: 0,
    weight: 0,
    groupTemperature: 93.0,
    targetGroupTemp: 93.0,
    steamTemperature: 150.0,
    puckResistance: 0,
    phase: "idle",
    channelDetected: false,
  });

  const [machine, setMachine] = useState<MachineSnapshot>({
    state: "idle",
    groupTemperature: 93.0,
    targetGroupTemp: 93.0,
    steamTemperature: 150.0,
    targetSteamTemp: 150.0,
    waterLevelMl: 1450,
    pressure: 0,
    flow: 0,
    profileFrame: 0,
  });

  const [scale, setScale] = useState<ScaleSnapshot>({
    weight: 0,
    weightFlow: 0,
    battery: 94,
    isTared: true,
  });

  // Persistent Shot History & Inventory Archive
  const [shots, setShots] = useState<ShotRecord[]>(() => loadShotHistoryFromStorage());
  const shotsRef = useRef<ShotRecord[]>(shots);
  shotsRef.current = shots;
  const [beans, setBeans] = useState<PantaBean[]>(() => {
    let loadedBeans = loadBeansFromStorage([]);
    const initialShots = loadShotHistoryFromStorage();
    if (loadedBeans.length === 0 && initialShots.length > 0) {
      loadedBeans = extractBeansFromShots(initialShots);
      saveBeansToStorage(loadedBeans);
    }
    return loadedBeans;
  });

  const [telemetryHistory, setTelemetryHistory] = useState<TelemetryPoint[]>([]);
  const [completedShotHistory, setCompletedShotHistory] = useState<TelemetryPoint[]>(() => {
    try {
      const saved = localStorage.getItem("pantarhei_last_shot_history");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    const initialShots = loadShotHistoryFromStorage();
    if (initialShots.length > 0 && initialShots[0].telemetry && initialShots[0].telemetry.length > 0) {
      return initialShots[0].telemetry;
    }
    return [];
  });
  const telemetryHistoryRef = useRef<TelemetryPoint[]>([]);
  const hadLiveScaleRef = useRef<boolean>(false);
  const [shotStartTime, setShotStartTime] = useState<number>(0);
  const shotStartTimeRef = useRef<number>(0);
  const shotSessionIdRef = useRef<number>(0);
  const isEspressoActiveRef = useRef<boolean>(false);
  const [showSummaryModal, setShowSummaryModal] = useState(false);
  const [summaryAutoCloseEnabled, setSummaryAutoCloseEnabled] = useState(false);
  const [summaryShot, setSummaryShot] = useState<ShotRecord | null>(null);

  const [lastShotBean, setLastShotBean] = useState<PantaBean | undefined>(() => {
    let loadedBeans = loadBeansFromStorage([]);
    const initialShots = loadShotHistoryFromStorage();
    if (loadedBeans.length === 0 && initialShots.length > 0) {
      loadedBeans = extractBeansFromShots(initialShots);
      saveBeansToStorage(loadedBeans);
    }
    if (initialShots.length > 0) {
      const s = initialShots[0];
      const matched = loadedBeans.find((b) => b.id === s.beanId || b.name === s.beanName);
      if (matched) return matched;
      if (s.beanName) {
        return createNewBeanEntry({
          id: s.beanId || `bean-${s.beanName.toLowerCase().replace(/[^a-z0-9]/g, "-")}`,
          name: s.beanName,
          roaster: s.roaster || "Decaid Synced",
          totalGrams: 250,
        });
      }
    }
    return loadedBeans.length > 0 ? loadedBeans[0] : undefined;
  });

  const [lastShotProfileTitle, setLastShotProfileTitle] = useState<string | undefined>(() => {
    const initialShots = loadShotHistoryFromStorage();
    if (initialShots.length > 0) {
      return initialShots[0].profileTitle;
    }
    return undefined;
  });

  const [lastShotSummary, setLastShotSummary] = useState<{
    id?: string;
    extractionTime: number;
    yieldGrams: number;
    peakPressure: number;
    eyPercentage?: number;
    dose?: number;
    avgFlow?: number;
  } | undefined>(() => {
    try {
      const saved = localStorage.getItem("pantarhei_last_shot_summary");
      if (saved) return JSON.parse(saved);
    } catch {}
    const initialShots = loadShotHistoryFromStorage();
    if (initialShots.length > 0) {
      const s = initialShots[0];
      return {
        id: s.id,
        extractionTime: s.durationSeconds,
        yieldGrams: s.actualYield,
        peakPressure: s.peakPressure,
        eyPercentage: s.ey,
        dose: s.actualDose,
        avgFlow: s.avgFlow,
      };
    }
    return undefined;
  });

  const persistLastShotCache = useCallback(
    (
      summary:
        | {
            id?: string;
            extractionTime: number;
            yieldGrams: number;
            peakPressure: number;
            eyPercentage?: number;
            dose?: number;
            avgFlow?: number;
          }
        | undefined,
      history: TelemetryPoint[]
    ) => {
      try {
        if (summary) {
          localStorage.setItem("pantarhei_last_shot_summary", JSON.stringify(summary));
          localStorage.setItem("pantarhei_last_shot_history", JSON.stringify(history));
        } else {
          localStorage.removeItem("pantarhei_last_shot_summary");
          localStorage.removeItem("pantarhei_last_shot_history");
        }
      } catch {}
    },
    []
  );

  // Operational Tabs & Multi-Step Drink Workflows State
  const [activeTab, setActiveTab] = useState<CockpitTabId>("coffee");
  const [leftPaneMode, setLeftPaneMode] = useState<"manual" | "drink">("manual");
  const [drinkWorkflows, setDrinkWorkflows] = useState<DrinkWorkflow[]>(() =>
    loadDrinkWorkflowsFromStorage()
  );
  const [drinkCombos, setDrinkCombos] = useState<DrinkCombo[]>(() =>
    loadDrinkCombosFromStorage()
  );
  const [steamTimerPresets, setSteamTimerPresets] = useState<SteamTimerPreset[]>(() =>
    loadSteamTimerPresetsFromStorage()
  );
  const [activeDrinkRun, setActiveDrinkRun] = useState<ActiveDrinkRun | null>(null);
  const [recentSteams, setRecentSteams] = useState<DecaidSteamRecord[]>([]);
  const readSavedLocalCoffeeConfig = (): CoffeeTabConfig | null => {
    try {
      const saved = localStorage.getItem("pantarhei_coffee_config");
      if (!saved) return null;
      const parsed = JSON.parse(saved);
      return isValidPersistedCoffeeConfig(parsed) ? (parsed as CoffeeTabConfig) : null;
    } catch {
      return null;
    }
  };

  const hasPersistedCoffeeConfigRef = useRef<boolean>(readSavedLocalCoffeeConfig() !== null);
  const [coffeeConfig, setCoffeeConfig] = useState<CoffeeTabConfig>(() => {
    const def: CoffeeTabConfig = {
      dose: 18.0,
      targetYield: 36.0,
      profileId: "default-espresso",
      ratioText: "1:2.0",
    };
    const saved = readSavedLocalCoffeeConfig();
    if (saved) return saved;
    const initialShots = loadShotHistoryFromStorage();
    if (initialShots.length > 0) {
      const s = initialShots[0];
      const dose = s.actualDose || s.targetDose || 18.0;
      const targetYield = s.actualYield || s.targetYield || 36.0;
      const ratio = dose > 0 ? Math.round((targetYield / dose) * 10) / 10 : 2.0;
      return {
        ...def,
        dose,
        targetYield,
        ratioText: `1:${ratio}`,
        profileId: s.profileId || s.profileTitle || "default-espresso",
      };
    }
    return def;
  });

  const targetYieldDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const persistCoffeeConfig = useCallback(
    (nextCfg: CoffeeTabConfig, opts?: { syncWorkflow?: boolean }) => {
      hasPersistedCoffeeConfigRef.current = true;
      setCoffeeConfig(nextCfg);
      try {
        localStorage.setItem("pantarhei_coffee_config", JSON.stringify(nextCfg));
      } catch {}
      void decaidStore.set("coffee_config", nextCfg, {
        legacyLocalKey: "pantarhei_coffee_config",
      });
      if (opts?.syncWorkflow) {
        if (targetYieldDebounceRef.current) {
          clearTimeout(targetYieldDebounceRef.current);
        }
        targetYieldDebounceRef.current = setTimeout(() => {
          void decaid.setWorkflowDoseAndYield({
            targetDoseWeight: nextCfg.dose,
            targetYield: nextCfg.targetYield,
          });
        }, 250);
      }
    },
    []
  );

  const handleCoffeeConfigChange = (newConfig: CoffeeTabConfig) => {
    const prevDose = coffeeConfig.dose;
    const prevYield = coffeeConfig.targetYield;
    const shouldSyncWorkflow =
      (Number.isFinite(newConfig.dose) && newConfig.dose > 0 && newConfig.dose !== prevDose) ||
      (Number.isFinite(newConfig.targetYield) &&
        newConfig.targetYield > 0 &&
        newConfig.targetYield !== prevYield);
    persistCoffeeConfig(newConfig, { syncWorkflow: shouldSyncWorkflow });
  };

  const [steamConfig, setSteamConfig] = useState<SteamTabConfig>(loadSteamConfigFromStorage);
  const steamDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const waterDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rinseDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeProfileRef = useRef<ProfileItem | null>(null);
  const isMachineActiveRef = useRef(false);
  const hasMilkContextRef = useRef(false);

  const handleSteamConfigChange = useCallback(
    (newConfig: SteamTabConfig) => {
      setSteamConfig(newConfig);
      saveSteamConfigToStorage(newConfig);
      void decaidStore.set("steam_config", newConfig);
      const targetGroupTemp = Number(
        activeProfileRef.current?.target_temperature ||
          activeProfileRef.current?.steps?.[0]?.temperature ||
          93.0
      );
      const safeTemp = Number.isFinite(newConfig.temperature) ? newConfig.temperature : 150;
      const safeDuration = Math.max(10, Math.min(90, Math.round(newConfig.durationSeconds ?? 45)));
      const safeFlow = Math.max(0.4, Math.min(2.5, Number(newConfig.flowRate ?? 1.2)));
      const safeStopAt = Math.max(0, Math.min(80, Number(newConfig.stopAtTemperature ?? 0)));
      const effEnabled = resolveEffectiveSteamHeaterEnabled(newConfig, hasMilkContextRef.current);
      const targetSteamTemp = effEnabled && safeTemp >= 135 ? safeTemp : 0;
      if (!decaid.isLiveConnected()) {
        simulator.setTargetTemperatures(targetGroupTemp, targetSteamTemp);
      }
      if (steamDebounceRef.current) clearTimeout(steamDebounceRef.current);
      steamDebounceRef.current = setTimeout(() => {
        decaid.updateWorkflowPartial({
          steamSettings: {
            targetTemperature: targetSteamTemp,
            duration: safeDuration,
            flow: safeFlow,
            stopAtTemperature: safeStopAt,
          },
        });
      }, 350);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (targetYieldDebounceRef.current) clearTimeout(targetYieldDebounceRef.current);
      if (steamDebounceRef.current) clearTimeout(steamDebounceRef.current);
      if (waterDebounceRef.current) clearTimeout(waterDebounceRef.current);
      if (rinseDebounceRef.current) clearTimeout(rinseDebounceRef.current);
    };
  }, []);
  const [waterConfig, setWaterConfig] = useState<WaterTabConfig>(() => {
    const def: WaterTabConfig = {
      temperature: 85,
      flowRate: 4.0,
      volumeMl: 150,
      autoStopOnScale: true,
    };
    try {
      const saved = localStorage.getItem("pantarhei_water_config");
      if (saved) return { ...def, ...JSON.parse(saved) };
    } catch {}
    return def;
  });
  const handleWaterConfigChange = (newConfig: WaterTabConfig) => {
    setWaterConfig(newConfig);
    try {
      localStorage.setItem("pantarhei_water_config", JSON.stringify(newConfig));
    } catch {}
    void decaidStore.set("water_config", newConfig, {
      legacyLocalKey: "pantarhei_water_config",
    });
    if (waterDebounceRef.current) clearTimeout(waterDebounceRef.current);
    waterDebounceRef.current = setTimeout(() => {
      decaid.updateHotWaterSettings({
        temperature: newConfig.temperature,
        volumeMl: newConfig.volumeMl,
        flowRate: newConfig.flowRate,
      });
    }, 350);
  };
  const [maintenanceConfig, setMaintenanceConfig] = useState<MaintenanceTabConfig>(() => {
    const def: MaintenanceTabConfig = {
      flushDurationSeconds: 3,
      flushVolumeMl: 40,
      preferredCleaningProfileId: DEFAULT_CLEANING_PROFILE_TITLE,
      transportArmed: false,
    };
    try {
      const saved = localStorage.getItem("pantarhei_cockpit_maintenance_config");
      if (saved) return { ...def, ...JSON.parse(saved) };
    } catch {}
    return def;
  });
  const handleCockpitMaintenanceConfigChange = (newConfig: MaintenanceTabConfig) => {
    setMaintenanceConfig(newConfig);
    try {
      localStorage.setItem("pantarhei_cockpit_maintenance_config", JSON.stringify(newConfig));
    } catch {}
    void decaidStore.set("cockpit_maintenance_config", newConfig, {
      legacyLocalKey: "pantarhei_cockpit_maintenance_config",
    });
    if (rinseDebounceRef.current) clearTimeout(rinseDebounceRef.current);
    rinseDebounceRef.current = setTimeout(() => {
      decaid.updateRinseSettings({
        flushDurationSeconds: newConfig.flushDurationSeconds,
      });
    }, 350);
  };

  // Coffee & Profiles Selection
  const [activeBean, setActiveBean] = useState<PantaBean | undefined>(() => {
    let loaded = loadBeansFromStorage([]);
    const initialShots = loadShotHistoryFromStorage();
    if (loaded.length === 0 && initialShots.length > 0) {
      loaded = extractBeansFromShots(initialShots);
      saveBeansToStorage(loaded);
    }
    try {
      const savedActiveId = localStorage.getItem("pantarhei_active_bean_id");
      if (savedActiveId) {
        const found = loaded.find((b) => b.id === savedActiveId);
        if (found) return found;
      }
    } catch {}
    if (initialShots.length > 0) {
      const s = initialShots[0];
      const matched = loaded.find((b) => b.id === s.beanId || b.name === s.beanName);
      if (matched) return matched;
      if (s.beanName) {
        return createNewBeanEntry({
          id: s.beanId || `bean-${s.beanName.toLowerCase().replace(/[^a-z0-9]/g, "-")}`,
          name: s.beanName,
          roaster: s.roaster || "Decaid Synced",
          totalGrams: 250,
        });
      }
    }
    return loaded.length > 0 ? loaded[0] : undefined;
  });

  const [activeProfileTitle, setActiveProfileTitle] = useState<string>(() => {
    try {
      const saved = localStorage.getItem("pantarhei_active_profile_title");
      if (saved) return saved;
    } catch {}
    const initialShots = loadShotHistoryFromStorage();
    if (initialShots.length > 0 && initialShots[0].profileTitle) {
      return initialShots[0].profileTitle;
    }
    return "Default Espresso";
  });
  const [activeProfile, setActiveProfile] = useState<ProfileItem | null>(null);
  activeProfileRef.current = activeProfile;
  const [recentProfileUsage, setRecentProfileUsage] = useState<RecentProfileEntry[]>(() =>
    loadRecentProfileUsage()
  );
  const [lastShotProfileSteps, setLastShotProfileSteps] = useState<ProfileStep[] | undefined>(
    undefined
  );

  // Home Cafe Header & Theming (persisted cleanly across reloads)
  const [headerConfig, setHeaderConfig] = useState<CafeHeaderConfig>(() => {
    const def: CafeHeaderConfig = {
      enabled: true,
      text: "Caffè Panta Rhei",
      fontFamily: "system-ui, -apple-system, sans-serif",
      fontSize: 28,
      color: "#ffffff",
      letterSpacing: 2,
      subtitleText: "Specialty Espresso Bar",
      subtitleColor: "#94a3b8",
    };
    try {
      const saved = localStorage.getItem("pantarhei_header_config");
      if (saved) return { ...def, ...JSON.parse(saved) };
    } catch {}
    return def;
  });
  const [theme, setTheme] = useState<AppTheme>(() => loadAppTheme());
  useEffect(() => {
    applyThemeToDocument(theme);
    dispatchCanvasRepaint("theme-change");
  }, [theme]);

  const handleThemeChange = useCallback((nextTheme: AppTheme) => {
    const normalized = normalizeAppTheme(nextTheme);
    setTheme(normalized);
    saveAppTheme(normalized);
    applyThemeToDocument(normalized);
    void decaidStore.set(THEME_STORE_KEY, normalized, {
      legacyLocalKey: THEME_STORAGE_KEY,
    });
  }, []);

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: AppTheme = prev === "dark" ? "light" : "dark";
      saveAppTheme(next);
      applyThemeToDocument(next);
      void decaidStore.set(THEME_STORE_KEY, next, {
        legacyLocalKey: THEME_STORAGE_KEY,
      });
      return next;
    });
  }, []);

  const handleHeaderConfigChange = useCallback((nextCfg: CafeHeaderConfig) => {
    setHeaderConfig(nextCfg);
    try {
      localStorage.setItem("pantarhei_header_config", JSON.stringify(nextCfg));
    } catch {}
    void decaidStore.set("header_config", nextCfg, {
      legacyLocalKey: "pantarhei_header_config",
    });
  }, []);

  const [clockPaletteId, setClockPaletteId] = useState<string>(() => {
    try {
      return localStorage.getItem("pantarhei_clock_palette") || "cyberpunk";
    } catch {
      return "cyberpunk";
    }
  });
  const handleClockPaletteChange = useCallback((id: string) => {
    setClockPaletteId(id);
    try {
      localStorage.setItem("pantarhei_clock_palette", id);
    } catch {}
    void decaidStore.set("clock_palette", id, {
      legacyLocalKey: "pantarhei_clock_palette",
    });
  }, []);

  const [fluidEnabled, setFluidEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem("pantarhei_fluid_enabled");
      return saved === null ? true : saved !== "false";
    } catch {
      return true;
    }
  });
  const [fluidDockConfig, setFluidDockConfig] = useState<FluidDockConfig>(() =>
    loadFluidDockConfig()
  );
  const handleFluidEnabledChange = useCallback((enabled: boolean) => {
    setFluidEnabled(enabled);
    try {
      localStorage.setItem("pantarhei_fluid_enabled", String(enabled));
    } catch {}
    void decaidStore.set("fluid_enabled", enabled, {
      legacyLocalKey: "pantarhei_fluid_enabled",
    });
    if (enabled) {
      setFluidDockConfig((prev) => {
        if (prev.sizePercent === 0) {
          return saveFluidDockConfig({ ...prev, sizePercent: 18 });
        }
        return prev;
      });
    }
  }, []);
  const handleFluidDockConfigChange = useCallback(
    (next: FluidDockConfig) => {
      const saved = saveFluidDockConfig(next);
      setFluidDockConfig(saved);
      if (saved.sizePercent === 0) {
        setFluidEnabled(false);
        try {
          localStorage.setItem("pantarhei_fluid_enabled", "false");
        } catch {}
        void decaidStore.set("fluid_enabled", false, {
          legacyLocalKey: "pantarhei_fluid_enabled",
        });
      } else {
        setFluidEnabled(true);
        try {
          localStorage.setItem("pantarhei_fluid_enabled", "true");
        } catch {}
        void decaidStore.set("fluid_enabled", true, {
          legacyLocalKey: "pantarhei_fluid_enabled",
        });
      }
    },
    []
  );
  const handleToggleFluidDockCollapsed = useCallback(() => {
    setFluidDockConfig((prev) =>
      saveFluidDockConfig({ ...prev, collapsed: !prev.collapsed })
    );
  }, []);

  // Drawers & Main Pane Embedded Views
  type MainPaneView = "graph" | "beans" | "profiles" | "equipment" | "history";
  const [mainPaneView, setMainPaneView] = useState<MainPaneView>("graph");
  const [isSimplicityMode, setIsSimplicityMode] = useState<boolean>(() => loadSimplicityMode());
  const [isLeftPaneCollapsed, setIsLeftPaneCollapsed] = useState<boolean>(() => loadSimplicityMode());
  const [simplicityPresets, setSimplicityPresets] = useState<SimplicityPresetSlots>(() =>
    loadSimplicityPresets()
  );
  const [activePresetSlot, setActivePresetSlot] = useState<PresetSlotIndex | null>(null);
  const [editingPresetSlot, setEditingPresetSlot] = useState<PresetSlotIndex | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [manualScreensaverCount, setManualScreensaverCount] = useState(0);
  const [isDevicePopoverOpen, setIsDevicePopoverOpen] = useState(false);
  const [isMadballDoserOpen, setIsMadballDoserOpen] = useState(false);
  const [madballInitialTab, setMadballInitialTab] = useState<"dosing" | "calibration">("dosing");
  const [madballEnabledPref, setMadballEnabledPref] = useState<boolean>(() => loadMadballEnabledPref());
  const [madballPrefs, setMadballPrefs] = useState<MadballPrefs>(() => loadMadballPrefs());
  const [madballPluginInstalled, setMadballPluginInstalled] = useState<boolean>(false);
  const madballManualDisconnectRef = useRef(false);
  const madballBgReconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const madballBgInFlightRef = useRef(false);
  const madballBgAttemptsRef = useRef(0);
  const madballBgStartupTriedRef = useRef(false);
  const madballLastConnectedRef = useRef(false);
  const showMadballDoser = isMadballAvailable({
    enabledPref: madballEnabledPref,
    pluginInstalled: madballPluginInstalled,
  });

  useEffect(() => {
    let cancelled = false;
    const baseUrl = decaid.getBaseUrl();
    if (!baseUrl) return;
    void checkMadballPluginStatus(baseUrl).then((status) => {
      if (!cancelled) setMadballPluginInstalled(status.installed);
    });
    return () => {
      cancelled = true;
    };
  }, [isMadballDoserOpen]);

  // Machine & Scale Connection Status (reactive from Decaid Gateway)
  const [machineStatus, setMachineStatus] = useState<MachineConnectionStatus>(() => decaid.getMachineStatus());
  const [scaleStatus, setScaleStatus] = useState<ScaleConnectionStatus>(() => decaid.getScaleStatus());

  // Background Madball MD1 connection watcher & auto-reconnect (pauses while MadballDoserModal is open)
  useEffect(() => {
    const clearBgTimer = () => {
      if (madballBgReconnectTimerRef.current) {
        clearTimeout(madballBgReconnectTimerRef.current);
        madballBgReconnectTimerRef.current = null;
      }
    };
    if (machineStatus === "disconnected" || !madballPluginInstalled) {
      clearBgTimer();
      return;
    }

    const baseUrl = decaid.getBaseUrl();
    if (!baseUrl) return;
    let cancelled = false;

    const scheduleBgReconnect = () => {
      if (cancelled || isMadballDoserOpen || madballManualDisconnectRef.current) return;
      if (!madballPrefs.autoReconnect || !madballPrefs.preferredDeviceId) return;
      if (madballBgAttemptsRef.current >= madballPrefs.maxReconnectAttempts) return;
      if (madballBgReconnectTimerRef.current || madballBgInFlightRef.current) return;
      madballBgReconnectTimerRef.current = setTimeout(() => {
        madballBgReconnectTimerRef.current = null;
        if (cancelled || isMadballDoserOpen || madballManualDisconnectRef.current || madballBgInFlightRef.current) return;
        madballBgInFlightRef.current = true;
        madballBgAttemptsRef.current += 1;
        const attempt = madballBgAttemptsRef.current;
        void reconnectMadballDevice(baseUrl, {
          preferredDeviceId: madballPrefs.preferredDeviceId,
          forceResetStale: attempt > 1,
        })
          .then((res) => {
            if (cancelled) return;
            if (res.ok && res.device) {
              madballLastConnectedRef.current = true;
              madballBgAttemptsRef.current = 0;
            } else {
              scheduleBgReconnect();
            }
          })
          .finally(() => {
            madballBgInFlightRef.current = false;
          });
      }, madballPrefs.reconnectIntervalSec * 1000);
    };

    const handleDevices = (rawList: any[]) => {
      if (cancelled) return;
      const mdList = rawList.filter((d) =>
        isMadballDeviceRecord({ id: d?.id, name: d?.name, vendor: d?.vendor })
      );
      const connected = mdList.find((d) => String(d?.state || "").toLowerCase() === "connected");
      if (connected && connected.id) {
        const wasConnected = madballLastConnectedRef.current;
        madballLastConnectedRef.current = true;
        madballBgAttemptsRef.current = 0;
        clearBgTimer();
        if (
          !wasConnected &&
          (madballPrefs.preferredDeviceId !== connected.id ||
            (connected.name && madballPrefs.preferredDeviceName !== connected.name))
        ) {
          setMadballPrefs(rememberMadballDevice(String(connected.id), connected.name ? String(connected.name) : undefined));
        }
      } else if (madballLastConnectedRef.current) {
        madballLastConnectedRef.current = false;
        scheduleBgReconnect();
      }
    };

    const unsubRaw = decaid.subscribeRawDevicesList(handleDevices);

    // One-shot startup auto-connect if enabled & a preferred MD1 is remembered
    if (
      madballPrefs.autoConnectOnLaunch &&
      madballPrefs.preferredDeviceId &&
      !madballBgStartupTriedRef.current &&
      !isMadballDoserOpen &&
      !madballManualDisconnectRef.current
    ) {
      madballBgStartupTriedRef.current = true;
      void listMadballDevices(baseUrl).then((list) => {
        if (cancelled) return;
        const connected = list.find((d) => d.state === "connected");
        if (connected) {
          madballLastConnectedRef.current = true;
          return;
        }
        if (madballBgInFlightRef.current || isMadballDoserOpen || madballManualDisconnectRef.current) return;
        madballBgInFlightRef.current = true;
        void reconnectMadballDevice(baseUrl, { preferredDeviceId: madballPrefs.preferredDeviceId })
          .then((res) => {
            if (!cancelled && res.ok && res.device) {
              madballLastConnectedRef.current = true;
            }
          })
          .finally(() => {
            madballBgInFlightRef.current = false;
          });
      });
    }

    return () => {
      cancelled = true;
      clearBgTimer();
      unsubRaw();
    };
  }, [machineStatus, madballPluginInstalled, isMadballDoserOpen, madballPrefs]);

  // Screensaver Configuration
  const [screensaverConfig, setScreensaverConfig] = useState<ScreensaverConfig>(() => loadScreensaverConfigFromStorage());
  const [ulNotice, setUlNotice] = useState<string | null>(null);

  useEffect(() => {
    const ms = resolveNoticeAutoDismissMs(ulNotice);
    if (!ms) return;
    const timer = window.setTimeout(() => {
      setUlNotice((prev) => (prev === ulNotice ? null : prev));
    }, ms);
    return () => window.clearTimeout(timer);
  }, [ulNotice]);

  // Equipment Inventory & Active Extraction Gear Selection
  const [equipmentInventory, setEquipmentInventory] = useState<EquipmentInventory>(loadEquipmentInventory);
  const [activeEquipment, setActiveEquipment] = useState<ActiveEquipmentSelection>(loadActiveEquipment);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTabId>("appearance");
  const [settingsFocusSection, setSettingsFocusSection] = useState<"water" | null>(null);
  const [aiConfig, setAiConfig] = useState<AiConfig>(() => loadAiConfig());
  const pendingVoiceTxRef = useRef<VoiceBatchTransaction | null>(null);

  const handleAiConfigChange = useCallback((nextCfg: AiConfig) => {
    const saved = saveAiConfig(nextCfg);
    setAiConfig(saved);
    // CRITICAL security invariant: NEVER sync plaintext geminiApiKey to unauthenticated Decaid KV store
    void decaidStore.set(AI_CONFIG_STORE_KEY, sanitizeAiConfigForBackup(saved));
  }, []);

  // Multi-Barista, Customer & Shot Card PNG Configuration State
  const [baristas, setBaristas] = useState<BaristaAccount[]>(() => loadBaristasFromStorage());
  const [baristaStartupPolicy, setBaristaStartupPolicy] = useState<BaristaStartupPolicy>(() =>
    loadBaristaStartupPolicy()
  );
  const [activeBaristaId, setActiveBaristaId] = useState<string | null>(() => {
    const list = loadBaristasFromStorage();
    const policy = loadBaristaStartupPolicy();
    if (
      policy.mode === "fixed" &&
      policy.fixedBaristaId &&
      list.some((b) => b.id === policy.fixedBaristaId)
    ) {
      return policy.fixedBaristaId;
    }
    const saved = loadActiveBaristaIdFromStorage();
    if (saved && list.some((b) => b.id === saved)) return saved;
    return list[0]?.id || null;
  });
  const [customers, setCustomers] = useState<CustomerProfile[]>(() => loadCustomersFromStorage());
  const [activeCustomerId, setActiveCustomerId] = useState<string | null>(() => {
    const list = loadCustomersFromStorage();
    const saved = loadActiveCustomerIdFromStorage();
    return saved && list.some((c) => c.id === saved) ? saved : null;
  });
  const [pngCardConfig, setPngCardConfig] = useState<PngCardConfig>(() => loadPngCardConfig());

  const [isBaristaSwitcherOpen, setIsBaristaSwitcherOpen] = useState(false);
  const [editingBaristaState, setEditingBaristaState] = useState<{
    isOpen: boolean;
    barista: BaristaAccount | null;
  }>({ isOpen: false, barista: null });
  const [isCustomerDrawerOpen, setIsCustomerDrawerOpen] = useState(false);
  const [customerDrawerInitialMode, setCustomerDrawerInitialMode] = useState<"browse" | "new">("browse");
  const [customerSummaryModal, setCustomerSummaryModal] = useState<{
    isOpen: boolean;
    customerId: string | null;
    mode: CustomerSummaryContextMode;
  }>({ isOpen: false, customerId: null, mode: "profile" });
  const [isSystemDrawerOpen, setIsSystemDrawerOpen] = useState(false);
  const [qrScannerState, setQrScannerState] = useState<{
    isOpen: boolean;
    mode: "any" | "barista" | "customer";
  }>({ isOpen: false, mode: "any" });

  // Native Decaid Grinders, Connected Runtime Grinder, Smart Grind Memory & Pre-Shot Scale Warning
  const [decaidGrinders, setDecaidGrinders] = useState<DecaidGrinder[]>([]);
  const [connectedRuntimeGrinder, setConnectedRuntimeGrinder] = useState<ConnectedRuntimeGrinder | null>(() =>
    decaid.getConnectedGrinder()
  );
  const [grindMemory, setGrindMemory] = useState<GrindMemoryEntry[]>(() => loadGrindMemory());
  const [activeGrindSetting, setActiveGrindSetting] = useState<string>(
    () => activeBean?.targetGrind || ""
  );
  const [recalledGrindEntry, setRecalledGrindEntry] = useState<GrindMemoryEntry | null>(null);
  const lastGrindRecallSignatureRef = useRef<string>("");
  const [scalePreShotWarning, setScalePreShotWarning] = useState<{
    targetYield: number;
    profileTitle: string;
    isReconnecting: boolean;
    error?: string;
  } | null>(null);

  const matchedDecaidGrinder = useMemo(() => {
    const target = (activeEquipment?.grinder || connectedRuntimeGrinder?.name || "")
      .trim()
      .toLowerCase();
    if (!target || decaidGrinders.length === 0) return undefined;
    return decaidGrinders.find((g) => !g.archived && g.model.trim().toLowerCase() === target);
  }, [activeEquipment?.grinder, connectedRuntimeGrinder?.name, decaidGrinders]);

  const handleSyncDecaidGrinders = useCallback(async () => {
    if (!decaid.isGatewayReachable() && !decaid.isLiveConnected()) return;
    const list = await fetchDecaidGrinders(decaid.getBaseUrl());
    setDecaidGrinders(list);
    if (list.length > 0) {
      setEquipmentInventory((prev) => {
        const merged = mergeDecaidGrindersIntoInventory(prev, list);
        saveEquipmentInventory(merged);
        return merged;
      });
    }
  }, []);

  const handleCreateDecaidGrinder = useCallback(async (model: string) => {
    const trimmed = model.trim();
    if (!trimmed || (!decaid.isGatewayReachable() && !decaid.isLiveConnected())) return;
    const created = await createDecaidGrinder(decaid.getBaseUrl(), { model: trimmed });
    if (created) {
      setDecaidGrinders((prev) => [created, ...prev.filter((g) => g.id !== created.id)]);
    }
  }, []);

  useEffect(() => {
    return decaid.addDeviceListener(() => {
      setConnectedRuntimeGrinder(decaid.getConnectedGrinder());
    });
  }, []);

  useEffect(() => {
    if (machineStatus === "connected") {
      void handleSyncDecaidGrinders();
    }
  }, [machineStatus, handleSyncDecaidGrinders]);

  useEffect(() => {
    const sig = [
      activeBean?.batchId || "",
      activeBean?.id || "",
      activeBean?.name || "",
      activeProfileTitle || "",
      matchedDecaidGrinder?.id || activeEquipment?.grinder || "",
    ].join("|");
    if (sig === lastGrindRecallSignatureRef.current) return;
    lastGrindRecallSignatureRef.current = sig;

    const hit = recallGrindMemory(grindMemory, {
      beanBatchId: activeBean?.batchId,
      beanId: activeBean?.id,
      beanName: activeBean?.name,
      profileTitle: activeProfileTitle,
      grinderId: matchedDecaidGrinder?.id,
      grinderModel: activeEquipment?.grinder,
    });
    setRecalledGrindEntry(hit);
    setActiveGrindSetting(hit?.setting || activeBean?.targetGrind || "");
  }, [
    activeBean?.batchId,
    activeBean?.id,
    activeBean?.name,
    activeBean?.targetGrind,
    activeProfileTitle,
    matchedDecaidGrinder?.id,
    activeEquipment?.grinder,
    grindMemory,
  ]);

  const handleGrindSettingChange = useCallback(
    (setting: string) => {
      setActiveGrindSetting(setting);
      setRecalledGrindEntry(null);
      if (setting.trim() && activeBean && activeProfileTitle) {
        setGrindMemory((prev) => {
          const next = recordGrindMemory(prev, {
            beanBatchId: activeBean.batchId,
            beanId: activeBean.id,
            beanName: activeBean.name,
            profileTitle: activeProfileTitle,
            grinderId: matchedDecaidGrinder?.id,
            grinderModel: activeEquipment?.grinder,
            setting,
          });
          saveGrindMemory(next);
          return next;
        });
      }
    },
    [activeBean, activeProfileTitle, matchedDecaidGrinder?.id, activeEquipment?.grinder]
  );

  const handleSendGrindToConnectedGrinder = useCallback(async () => {
    const clean = activeGrindSetting.trim();
    if (!clean) return false;
    const ok = await decaid.setConnectedGrinderSetting(clean);
    setUlNotice(
      ok
        ? `Sent grind setting ${clean} to ${connectedRuntimeGrinder?.name || "connected grinder"}`
        : "Connected grinder did not accept the setting command."
    );
    return ok;
  }, [activeGrindSetting, connectedRuntimeGrinder?.name]);

  const activeBarista = useMemo(
    () => baristas.find((b) => b.id === activeBaristaId) || null,
    [baristas, activeBaristaId]
  );
  const activeCustomer = useMemo(
    () => customers.find((c) => c.id === activeCustomerId) || null,
    [customers, activeCustomerId]
  );
  const activeBaristaAvatarUrl = useMemo(
    () => resolveBaristaAvatarDataUrl(activeBarista?.avatar),
    [activeBarista]
  );
  const isAdminBarista = useMemo(
    () => canMutateGlobalEquipment(activeBarista ?? undefined, baristas),
    [activeBarista, baristas]
  );
  const effectiveEquipmentInventory = useMemo(
    () => (activeBarista ? effectiveEquipmentForBarista(equipmentInventory, activeBarista) : equipmentInventory),
    [equipmentInventory, activeBarista]
  );
  const isExtractingRef = useRef(false);

  const persistBaristas = useCallback((next: BaristaAccount[]) => {
    const normalized = ensureSingleAdminBarista(next);
    setBaristas(normalized);
    saveBaristasToStorage(normalized);
    void decaidStore.set(BARISTAS_STORE_KEY, normalized, {
      legacyLocalKey: BARISTAS_STORAGE_KEY,
    });
    return normalized;
  }, []);

  const persistActiveBaristaId = useCallback((id: string | null) => {
    setActiveBaristaId(id);
    saveActiveBaristaIdToStorage(id);
    void decaidStore.set(ACTIVE_BARISTA_STORE_KEY, id, {
      legacyLocalKey: ACTIVE_BARISTA_STORAGE_KEY,
    });
  }, []);

  const handleBaristaStartupPolicyChange = useCallback((policy: BaristaStartupPolicy) => {
    setBaristaStartupPolicy(policy);
    saveBaristaStartupPolicy(policy);
    void decaidStore.set(BARISTA_STARTUP_STORE_KEY, policy, {
      legacyLocalKey: BARISTA_STARTUP_STORAGE_KEY,
    });
  }, []);

  const persistCustomers = useCallback((next: CustomerProfile[]) => {
    setCustomers(next);
    saveCustomersToStorage(next);
    void decaidStore.set(CUSTOMERS_STORE_KEY, next, {
      legacyLocalKey: CUSTOMERS_STORAGE_KEY,
    });
    return next;
  }, []);

  const persistActiveCustomerId = useCallback((id: string | null) => {
    setActiveCustomerId(id);
    saveActiveCustomerIdToStorage(id);
    void decaidStore.set(ACTIVE_CUSTOMER_STORE_KEY, id, {
      legacyLocalKey: ACTIVE_CUSTOMER_STORAGE_KEY,
    });
    if (id) playSoundEvent("drinker_load");
  }, []);

  const handlePngCardConfigChange = useCallback((cfg: PngCardConfig) => {
    const normalized = normalizePngCardConfig(cfg);
    setPngCardConfig(normalized);
    savePngCardConfig(normalized);
    void decaidStore.set(PNG_CARD_CONFIG_STORE_KEY, normalized, {
      legacyLocalKey: PNG_CARD_CONFIG_STORAGE_KEY,
    });
  }, []);

  // Machine Maintenance Configuration State & live 60s overdue clock
  const [machineMaintenanceConfig, setMachineMaintenanceConfig] = useState<MachineMaintenanceConfig>(loadMaintenanceConfig);
  const [setupProgress, setSetupProgress] = useState<InitialSetupProgress>(loadInitialSetupProgress);
  const markSetupConfigured = useCallback((field: keyof InitialSetupProgress) => {
    setSetupProgress((prev) => {
      if (prev[field]) return prev;
      const next = { ...prev, [field]: true };
      saveInitialSetupProgress(next);
      void decaidStore.set(SETUP_PROGRESS_STORE_KEY, next, {
        legacyLocalKey: SETUP_PROGRESS_STORAGE_KEY,
      });
      return next;
    });
  }, []);
  const setupIndicators = useMemo(
    () =>
      computeSetupAttentionIndicators({
        progress: setupProgress,
        baristasCount: baristas.length,
        customersCount: customers.length,
      }),
    [setupProgress, baristas.length, customers.length]
  );

  const [maintenanceClockTick, setMaintenanceClockTick] = useState<number>(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setMaintenanceClockTick(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  const maintenanceStatus = useMemo(
    () => getMaintenanceStatus(machineMaintenanceConfig, maintenanceClockTick),
    [machineMaintenanceConfig, maintenanceClockTick]
  );

  const handleMaintenanceConfigChange = (newCfg: MachineMaintenanceConfig) => {
    setMachineMaintenanceConfig(newCfg);
    saveMaintenanceConfig(newCfg);
    markSetupConfigured("maintenanceConfigured");
    setMaintenanceClockTick(Date.now());
  };

  const [previousEspressoProfile, setPreviousEspressoProfile] = useState<ProfileItem | null>(() => {
    if (typeof localStorage === "undefined") return null;
    try {
      const raw = localStorage.getItem("pantarhei_pre_cleaning_profile_v1");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.title === "string") return parsed as ProfileItem;
      }
    } catch {}
    return null;
  });
  const [cleaningSnoozedThisSession, setCleaningSnoozedThisSession] = useState(false);
  const [maintenanceModalState, setMaintenanceModalState] = useState<{
    isOpen: boolean;
    tab: "cleaning" | "descale" | "transport";
  }>({ isOpen: false, tab: "cleaning" });

  // v1.1.2 State: Bar prefs, Stop Prediction, One-Off Don't Track, Gateway Mode, Plugin Surfaces, Fullscreen
  const [barDisplayPrefs, setBarDisplayPrefs] = useState<BarDisplayPrefs>(loadBarDisplayPrefs);
  const [soundPrefs, setSoundPrefs] = useState<SoundPreferences>(loadSoundPreferences);
  const [refAlertConfig, setRefAlertConfig] = useState<ReferenceAlertConfig>(loadRefAlertConfig);
  const [pinnedRefRegistry, setPinnedRefRegistry] = useState<PinnedReferenceRegistry>(loadPinnedRefRegistry);
  const [pendingCompareShotIds, setPendingCompareShotIds] = useState<string[] | null>(null);

  const handleUpdateRefAlertConfig = useCallback((next: ReferenceAlertConfig) => {
    setRefAlertConfig(saveRefAlertConfig(next));
  }, []);

  const handleUpdatePinnedRefRegistry = useCallback((next: PinnedReferenceRegistry) => {
    setPinnedRefRegistry(savePinnedRefRegistry(next));
  }, []);

  const handleOpenInMultiShotComparator = useCallback((shotIds: string[]) => {
    if (!Array.isArray(shotIds) || shotIds.length < 2) return;
    setSummaryShot(null);
    setSummaryAutoCloseEnabled(false);
    setShowSummaryModal(false);
    setPendingCompareShotIds(shotIds);
    setMainPaneView("history");
  }, []);

  const handleBarDisplayPrefsChange = useCallback((next: BarDisplayPrefs) => {
    setBarDisplayPrefs(next);
    saveBarDisplayPrefs(next);
    applyUiScalePercent(next.uiScalePercent);
  }, []);

  const handleSoundPrefsChange = useCallback((next: SoundPreferences) => {
    const saved = saveSoundPreferences(next);
    setSoundPrefs(saved);
    void decaidStore.set(SOUND_PREFS_STORE_KEY, saved, {
      legacyLocalKey: SOUND_PREFS_STORAGE_KEY,
    });
  }, []);

  const effectiveSoundPrefs = useMemo(
    () => resolveEffectiveSoundPreferences(soundPrefs, activeBarista?.preferences.soundOverride),
    [soundPrefs, activeBarista]
  );

  useEffect(() => {
    setActiveSoundPreferences(effectiveSoundPrefs);
  }, [effectiveSoundPrefs]);

  // Global gesture priming & subtle tactile button click feedback
  useEffect(() => {
    if (typeof document === "undefined") return;
    const onPointerDown = () => primeSoundEngine();
    const onTouchStart = () => primeSoundEngine();
    const onKeyDown = () => primeSoundEngine();
    const onVisChange = () => {
      if (document.visibilityState === "visible") primeSoundEngine();
    };
    const onClick = (ev: MouseEvent) => {
      const target =
        ev.target instanceof Element
          ? ev.target.closest('button:not(:disabled), a[href], [role="button"]:not([aria-disabled="true"])')
          : null;
      if (!target) return;
      if (target.hasAttribute("data-silent-click")) return;
      playSoundEvent("button_click");
    };
    document.addEventListener("pointerdown", onPointerDown, { capture: true, passive: true });
    document.addEventListener("touchstart", onTouchStart, { capture: true, passive: true });
    document.addEventListener("keydown", onKeyDown, { capture: true, passive: true });
    document.addEventListener("visibilitychange", onVisChange);
    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("touchstart", onTouchStart, true);
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("visibilitychange", onVisChange);
      document.removeEventListener("click", onClick, true);
    };
  }, []);
  useEffect(() => {
    applyUiScalePercent(barDisplayPrefs.uiScalePercent);
  }, [barDisplayPrefs.uiScalePercent]);

  const [stopPredictionStore, setStopPredictionStore] = useState<StopPredictionStore>(loadStopPredictionStore);
  const handleStopPredictionStoreChange = useCallback((next: StopPredictionStore) => {
    setStopPredictionStore(next);
    saveStopPredictionStore(next);
  }, []);

  const [dontTrackNextShot, setDontTrackNextShot] = useState(false);
  const [gatewayMode, setGatewayMode] = useState<"disabled" | "full" | "tracking" | null>(null);
  const [pluginSurfaces, setPluginSurfaces] = useState<PluginSurfaceItem[]>([]);
  const [fullscreenDismissed, setFullscreenDismissed] = useState(false);
  const [isViewportFullscreen, setIsViewportFullscreen] = useState<boolean>(() =>
    isViewportAlreadyFullscreen()
  );

  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") return;
    const syncFullscreen = () => setIsViewportFullscreen(isViewportAlreadyFullscreen());
    syncFullscreen();
    document.addEventListener("fullscreenchange", syncFullscreen);
    document.addEventListener("webkitfullscreenchange", syncFullscreen);
    window.addEventListener("resize", syncFullscreen);
    return () => {
      document.removeEventListener("fullscreenchange", syncFullscreen);
      document.removeEventListener("webkitfullscreenchange", syncFullscreen);
      window.removeEventListener("resize", syncFullscreen);
    };
  }, []);

  const handleSetGatewayMode = useCallback(async (mode: "disabled" | "full" | "tracking") => {
    const res = await decaid.setDecaidGatewayMode(mode);
    if (res.ok) setGatewayMode(mode);
    return res;
  }, []);

  const handleToggleSimplicityMode = useCallback(() => {
    setIsSimplicityMode((prev) => {
      const next = !prev;
      saveSimplicityMode(next);
      void decaidStore.set("simplicity_mode", next);
      if (next) {
        setMainPaneView("graph");
        setIsLeftPaneCollapsed(true);
      } else {
        setIsLeftPaneCollapsed(false);
      }
      return next;
    });
  }, []);

  const [profileLibraryRev, setProfileLibraryRev] = useState(0);
  const allAvailableProfiles = useMemo(() => {
    const custom = loadCustomProfilesFromStorage();
    const curated = getBundledCuratedProfiles();
    const combined = deduplicateProfileLibrary(custom, curated);
    combined.sort(compareProfileTitlesAZ);
    return combined;
  }, [activeProfileTitle, mainPaneView, recentProfileUsage, profileLibraryRev]);

  const availableCleaningProfiles = useMemo(() => {
    const filtered = allAvailableProfiles.filter((p) =>
      isCleaningProfile(p.title, p.beverage_type)
    );
    if (
      !filtered.some(
        (p) =>
          p.title.trim().toLowerCase() ===
          DEFAULT_CLEANING_PROFILE_TITLE.toLowerCase()
      )
    ) {
      const bundled = getBundledCuratedProfiles().find(
        (p) =>
          p.title.trim().toLowerCase() ===
          DEFAULT_CLEANING_PROFILE_TITLE.toLowerCase()
      );
      if (bundled) return [bundled, ...filtered];
    }
    return filtered;
  }, [allAvailableProfiles]);

  const isCleaningProfileActive = useMemo(
    () => isCleaningProfile(activeProfileTitle, activeProfile?.beverage_type),
    [activeProfileTitle, activeProfile?.beverage_type]
  );

  useEffect(() => {
    decaid.setActiveProfileSteps(activeProfile?.steps);
  }, [activeProfile]);

  const prepareDrinkStageSettings = useCallback(
    async (
      stage: DrinkWorkflowStage,
      overrides?: {
        bean?: PantaBean;
        profile?: ProfileItem | null;
        dose?: number;
        targetYield?: number;
        barista?: BaristaAccount | null;
        customer?: CustomerProfile | null;
        steamConfigOverride?: SteamTabConfig;
      }
    ) => {
      const effBean = overrides && "bean" in overrides ? overrides.bean : activeBean;
      const effBaseProfile = overrides && "profile" in overrides ? overrides.profile : activeProfile;
      const effBarista = overrides && "barista" in overrides ? overrides.barista : activeBarista;
      const effCustomer = overrides && "customer" in overrides ? overrides.customer : activeCustomer;
      const baseDose = overrides?.dose ?? coffeeConfig.dose;
      const baseYield = overrides?.targetYield ?? coffeeConfig.targetYield;
      const effSteam = overrides?.steamConfigOverride ?? steamConfig;

      if (stage.type === "espresso") {
        setActiveTab("coffee");
        const nextDose = stage.doseGrams ?? baseDose;
        const nextYield = stage.targetYieldGrams ?? baseYield;
        const nextRatio = nextDose > 0 ? (nextYield / nextDose).toFixed(1) : "2.0";
        const prof =
          (stage.profileId
            ? allAvailableProfiles.find(
                (p) => p.id === stage.profileId || p.title.toLowerCase() === stage.profileId?.toLowerCase()
              )
            : undefined) || effBaseProfile;
        if (prof) {
          setActiveProfile(prof);
          setActiveProfileTitle(prof.title);
          try {
            localStorage.setItem("pantarhei_active_profile_title", prof.title);
          } catch {}
          await decaid.selectProfile(prof, {
            dose: nextDose,
            targetYield: nextYield,
            coffeeName: effBean?.name,
            coffeeRoaster: effBean?.roaster,
            beanBatchId: effBean?.batchId,
            beanId: effBean?.id,
            coffeeDetails: extractCoffeeDetails(effBean),
            steamConfig: effSteam,
            baristaId: effBarista?.id,
            baristaName: effBarista?.name,
            customerId: effCustomer?.id,
            customerName: effCustomer?.fullName,
            drinkStyle: effCustomer?.defaultDrinkStyle,
          });
        }
        const nextCoffeeCfg: CoffeeTabConfig = {
          ...coffeeConfig,
          dose: nextDose,
          targetYield: nextYield,
          ratioText: `1:${nextRatio}`,
          profileId: prof?.id || prof?.title || coffeeConfig.profileId,
        };
        persistCoffeeConfig(nextCoffeeCfg, { syncWorkflow: true });
      } else if (stage.type === "steam") {
        setActiveTab("steam");
        const nextSteam: SteamTabConfig = {
          ...effSteam,
          heaterEnabled: true,
          temperature: stage.steamTemperature ?? effSteam.temperature,
          durationSeconds: stage.steamDurationSeconds ?? effSteam.durationSeconds,
          flowRate: stage.steamFlowRate ?? effSteam.flowRate,
          stopAtTemperature: stage.stopAtTemperature ?? effSteam.stopAtTemperature ?? 0,
          activePresetId: stage.steamPresetId || effSteam.activePresetId,
        };
        setSteamConfig(nextSteam);
        saveSteamConfigToStorage(nextSteam);
        await decaid.updateSteamSettings({
          temperature: nextSteam.temperature,
          durationSeconds: nextSteam.durationSeconds,
          flowRate: nextSteam.flowRate,
          stopAtTemperature: nextSteam.stopAtTemperature,
        });
      } else if (stage.type === "hotWater") {
        setActiveTab("water");
        const nextWater: WaterTabConfig = {
          ...waterConfig,
          temperature: stage.waterTemperature ?? waterConfig.temperature,
          volumeMl: stage.waterVolumeMl ?? waterConfig.volumeMl,
          flowRate: stage.waterFlowRate ?? waterConfig.flowRate,
        };
        setWaterConfig(nextWater);
        await decaid.updateHotWaterSettings({
          temperature: nextWater.temperature,
          volumeMl: nextWater.volumeMl,
          flowRate: nextWater.flowRate,
        });
      } else if (stage.type === "flush") {
        setActiveTab("maintenance");
        const nextMaint: MaintenanceTabConfig = {
          ...maintenanceConfig,
          flushDurationSeconds: stage.flushDurationSeconds ?? maintenanceConfig.flushDurationSeconds,
        };
        setMaintenanceConfig(nextMaint);
        await decaid.updateRinseSettings({
          flushDurationSeconds: nextMaint.flushDurationSeconds,
        });
      }
    },
    [
      activeBean,
      activeProfile,
      allAvailableProfiles,
      activeBarista,
      activeCustomer,
      coffeeConfig,
      steamConfig,
      waterConfig,
      maintenanceConfig,
    ]
  );

  const handleApplySteamTimerPreset = useCallback(
    (preset: SteamTimerPreset) => {
      const nextSteam: SteamTabConfig = {
        ...steamConfig,
        heaterEnabled: true,
        temperature: preset.temperature,
        durationSeconds: preset.durationSeconds,
        flowRate: preset.flowRate,
        stopAtTemperature: preset.stopAtTemperature,
        activePresetId: preset.id,
      };
      handleSteamConfigChange(nextSteam);
      setUlNotice(`Steam timer set: ${preset.name} (${preset.durationSeconds}s · ${preset.stopAtTemperature}°C)`);
    },
    [steamConfig, handleSteamConfigChange]
  );

  const handleStartDrinkWorkflow = useCallback(
    (
      workflowId: string,
      comboId?: string,
      overrides?: {
        bean?: PantaBean;
        profile?: ProfileItem | null;
        dose?: number;
        targetYield?: number;
        barista?: BaristaAccount | null;
        customer?: CustomerProfile | null;
      }
    ) => {
      const wf = drinkWorkflows.find((w) => w.id === workflowId);
      if (!wf) return;
      const combo = comboId ? drinkCombos.find((c) => c.id === comboId) : undefined;
      let resolvedBean = overrides?.bean;
      if (!resolvedBean && combo?.beanId) {
        resolvedBean = beans.find((x) => x.id === combo.beanId);
      }
      if (resolvedBean) {
        setActiveBean(resolvedBean);
        try {
          localStorage.setItem("pantarhei_active_bean_id", resolvedBean.id);
        } catch {}
      }
      const resolvedProfile =
        overrides?.profile ||
        (combo?.profileId
          ? allAvailableProfiles.find(
              (p) => p.id === combo.profileId || p.title.toLowerCase() === combo.profileId?.toLowerCase()
            )
          : undefined);
      let nextSteamOverride: SteamTabConfig | undefined;
      if (combo?.steamPresetId) {
        const sp = steamTimerPresets.find((s) => s.id === combo.steamPresetId);
        if (sp) {
          nextSteamOverride = {
            ...steamConfig,
            heaterEnabled: true,
            temperature: sp.temperature,
            durationSeconds: sp.durationSeconds,
            flowRate: sp.flowRate,
            stopAtTemperature: sp.stopAtTemperature,
            activePresetId: sp.id,
          };
          setSteamConfig(nextSteamOverride);
          saveSteamConfigToStorage(nextSteamOverride);
        }
      }
      const nextRun = startDrinkRun(wf);
      setActiveDrinkRun(nextRun);
      setLeftPaneMode("drink");
      setIsLeftPaneCollapsed(false);
      if (nextRun.stages[0]) {
        void prepareDrinkStageSettings(nextRun.stages[0], {
          ...overrides,
          ...(resolvedBean ? { bean: resolvedBean } : {}),
          ...(resolvedProfile ? { profile: resolvedProfile } : {}),
          ...(combo?.dose ? { dose: combo.dose } : {}),
          ...(combo?.targetYield ? { targetYield: combo.targetYield } : {}),
          ...(nextSteamOverride ? { steamConfigOverride: nextSteamOverride } : {}),
        });
      }
    },
    [
      drinkWorkflows,
      drinkCombos,
      beans,
      allAvailableProfiles,
      steamTimerPresets,
      steamConfig,
      prepareDrinkStageSettings,
    ]
  );

  const handleNextDrinkStep = useCallback(async () => {
    if (!activeDrinkRun || activeDrinkRun.completedAt !== undefined) return;
    const curIdx = activeDrinkRun.currentStageIndex;
    const curStage = activeDrinkRun.stages[curIdx];
    const curStatus = activeDrinkRun.stageStatuses[curIdx];
    if (!curStage) return;

    if (curStatus === "running" || curStatus === "completed") {
      if (isMachineActiveRef.current) {
        setUlNotice("Wait for current stage to finish (or stop on DE1) before advancing.");
        return;
      }
      const advanced = advanceToNextStage(activeDrinkRun);
      setActiveDrinkRun(advanced);
      const nextStage = advanced.stages[advanced.currentStageIndex];
      if (nextStage && !advanced.completedAt) {
        void prepareDrinkStageSettings(nextStage);
      }
      return;
    }

    // Current stage is "ready" -> await DE1 workflow settings sync first, then execute
    await prepareDrinkStageSettings(curStage);
    let result: { ok: boolean; ulRestricted?: boolean; error?: string } = { ok: false };
    if (curStage.type === "espresso") {
      const prof =
        (curStage.profileId
          ? allAvailableProfiles.find(
              (p) => p.id === curStage.profileId || p.title.toLowerCase() === curStage.profileId?.toLowerCase()
            )
          : undefined) || activeProfile;
      result = await decaid.startEspresso(curStage.targetYieldGrams ?? coffeeConfig.targetYield, prof || undefined);
    } else if (curStage.type === "steam") {
      result = await decaid.startSteam();
    } else if (curStage.type === "hotWater") {
      result = await decaid.startWater();
    } else if (curStage.type === "flush") {
      result = await decaid.startFlush(curStage.flushDurationSeconds ?? maintenanceConfig.flushDurationSeconds);
    }

    if (result.ok) {
      setActiveDrinkRun((prev) => (prev ? markStageRunning(prev) : null));
    } else if (result.ulRestricted) {
      const ulMsg =
        result.error || "UL Safety Mode: Start this stage physically on the DE1 Group Head Controller.";
      setUlNotice(ulMsg);
      setActiveDrinkRun((prev) => (prev ? { ...prev, ghcPrompt: ulMsg } : null));
    } else if (result.error) {
      setUlNotice(result.error);
    }
  }, [
    activeDrinkRun,
    prepareDrinkStageSettings,
    allAvailableProfiles,
    activeProfile,
    coffeeConfig.targetYield,
    maintenanceConfig.flushDurationSeconds,
  ]);

  const handleSkipDrinkStep = useCallback(() => {
    if (!activeDrinkRun) return;
    const skipped = skipCurrentStage(activeDrinkRun);
    setActiveDrinkRun(skipped);
    const nextStage = skipped.stages[skipped.currentStageIndex];
    if (nextStage && !skipped.completedAt) {
      void prepareDrinkStageSettings(nextStage);
    }
  }, [activeDrinkRun, prepareDrinkStageSettings]);

  const handleAbortDrinkRun = useCallback(() => {
    setActiveDrinkRun(null);
  }, []);

  const handleActivatePreset = useCallback(
    (preset: SimplicityPreset) => {
      const matchedBean =
        beans.find((b) => b.id === preset.beanId) ||
        beans.find((b) => b.name.toLowerCase() === preset.beanName.toLowerCase());
      if (matchedBean) {
        setActiveBean(matchedBean);
        try {
          localStorage.setItem("pantarhei_active_bean_id", matchedBean.id);
        } catch {}
      }

      const matchedProfile =
        allAvailableProfiles.find((p) => p.id === preset.profileId) ||
        allAvailableProfiles.find(
          (p) => p.title.toLowerCase() === preset.profileTitle.toLowerCase()
        ) ||
        activeProfile ||
        allAvailableProfiles[0];

      const ratio = preset.dose > 0 ? (preset.output / preset.dose).toFixed(1) : "2.0";
      const nextCfg: CoffeeTabConfig = {
        ...coffeeConfig,
        dose: preset.dose,
        targetYield: preset.output,
        ratioText: `1:${ratio}`,
        profileId: matchedProfile?.id || matchedProfile?.title || preset.profileId,
      };
      persistCoffeeConfig(nextCfg, { syncWorkflow: true });

      if (matchedProfile) {
        setActiveProfileTitle(matchedProfile.title);
        setActiveProfile(matchedProfile);
        try {
          localStorage.setItem("pantarhei_active_profile_title", matchedProfile.title);
        } catch {}
        setRecentProfileUsage(recordRecentProfileUsage(matchedProfile.title));
        if (!preset.workflowId) {
          void decaid.selectProfile(matchedProfile, {
            dose: preset.dose,
            targetYield: preset.output,
            coffeeName: matchedBean?.name || preset.beanName,
            coffeeRoaster: matchedBean?.roaster || preset.beanRoaster,
            beanBatchId: matchedBean?.batchId,
            beanId: matchedBean?.id || preset.beanId || undefined,
            coffeeDetails: extractCoffeeDetails(matchedBean),
            grinderModel: activeEquipment?.grinder,
            grinderBurrs: activeEquipment?.burrs,
            grinderSetting: matchedBean?.targetGrind,
            basketName: activeEquipment?.basket,
            equipment: activeEquipment,
            steamConfig,
            baristaId: activeBarista?.id,
            baristaName: activeBarista?.name,
            customerId: activeCustomer?.id,
            customerName: activeCustomer?.fullName,
            drinkStyle: activeCustomer?.defaultDrinkStyle,
          });
        }
      }

      setActivePresetSlot(preset.slotIndex);
      setActiveTab("coffee");
      if (preset.workflowId) {
        handleStartDrinkWorkflow(preset.workflowId, preset.comboId, {
          bean: matchedBean,
          profile: matchedProfile,
          dose: preset.dose,
          targetYield: preset.output,
        });
      }
    },
    [beans, allAvailableProfiles, activeProfile, coffeeConfig, activeEquipment, steamConfig, activeBarista, activeCustomer, handleStartDrinkWorkflow]
  );

  const handleSavePresetSlot = useCallback(
    (slotIndex: PresetSlotIndex, presetData: Omit<SimplicityPreset, "slotIndex">) => {
      setSimplicityPresets((prev) => {
        const next = updatePresetSlot(prev, slotIndex, presetData);
        saveSimplicityPresets(next);
        void decaidStore.set("simplicity_presets", next);
        return next;
      });
    },
    []
  );

  const handleClearPresetSlot = useCallback((slotIndex: PresetSlotIndex) => {
    setSimplicityPresets((prev) => {
      const next = clearPresetSlot(prev, slotIndex);
      saveSimplicityPresets(next);
      void decaidStore.set("simplicity_presets", next);
      return next;
    });
    setActivePresetSlot((prev) => (prev === slotIndex ? null : prev));
  }, []);

  const handleLoadCleaningProfile = useCallback(
    (titleOverride?: string) => {
      const targetTitle = (
        titleOverride ||
        machineMaintenanceConfig.cleaningProfileTitle ||
        DEFAULT_CLEANING_PROFILE_TITLE
      ).trim();
      const targetLower = targetTitle.toLowerCase();
      const matched =
        availableCleaningProfiles.find(
          (p) => p.title.trim().toLowerCase() === targetLower
        ) ||
        allAvailableProfiles.find(
          (p) => p.title.trim().toLowerCase() === targetLower
        ) ||
        availableCleaningProfiles[0] ||
        null;

      if (!isCleaningProfile(activeProfileTitle, activeProfile?.beverage_type)) {
        if (activeProfile) {
          setPreviousEspressoProfile(activeProfile);
          try {
            localStorage.setItem("pantarhei_pre_cleaning_profile_v1", JSON.stringify(activeProfile));
          } catch {}
        }
      }

      if (matched) {
        setActiveProfileTitle(matched.title);
        setActiveProfile(matched);
        void decaid.selectProfile(matched);
        setCleaningSnoozedThisSession(false);
        if (matched.title !== machineMaintenanceConfig.cleaningProfileTitle) {
          handleMaintenanceConfigChange({
            ...machineMaintenanceConfig,
            cleaningProfileTitle: matched.title,
          });
        }
      } else {
        setActiveProfileTitle(targetTitle || DEFAULT_CLEANING_PROFILE_TITLE);
      }
    },
    [
      machineMaintenanceConfig,
      availableCleaningProfiles,
      allAvailableProfiles,
      activeProfileTitle,
      activeProfile,
    ]
  );

  const handleRestoreEspressoProfile = useCallback(
    (markCleaned: boolean) => {
      if (markCleaned) {
        handleMaintenanceConfigChange({
          ...machineMaintenanceConfig,
          lastCleaningTimestamp: Date.now(),
        });
      }
      setCleaningSnoozedThisSession(true);
      const restore =
        previousEspressoProfile ||
        allAvailableProfiles.find(
          (p) => !isCleaningProfile(p.title, p.beverage_type)
        ) ||
        null;
      if (restore) {
        setActiveProfileTitle(restore.title);
        setActiveProfile(restore);
        void decaid.selectProfile(restore);
      }
      setPreviousEspressoProfile(null);
      try {
        localStorage.removeItem("pantarhei_pre_cleaning_profile_v1");
      } catch {}
      setMaintenanceModalState((prev) =>
        prev.tab === "cleaning" ? { ...prev, isOpen: false } : prev
      );
      if (markCleaned) {
        setUlNotice("Group head marked clean & espresso profile restored.");
      }
    },
    [machineMaintenanceConfig, previousEspressoProfile, allAvailableProfiles]
  );

  const handleNavigateToMaintenanceContext = (actionType: "cleaning" | "descale" | "both" | "none") => {
    setIsLeftPaneCollapsed(false);
    setActiveTab("maintenance");
    if (actionType === "descale") {
      setMaintenanceModalState({ isOpen: true, tab: "descale" });
      return;
    }
    if (actionType === "cleaning" || actionType === "both") {
      handleLoadCleaningProfile();
      setMaintenanceModalState({ isOpen: true, tab: "cleaning" });
    }
  };

  // Decaid Software & DE1 Machine Version State
  const [systemVersion, setSystemVersion] = useState<SystemVersionInfo>(() => decaid.getSystemVersion());
  const [isFirmwareFlashing, setIsFirmwareFlashing] = useState<boolean>(() => decaid.isFirmwareUpdating());
  const [gatewayReachable, setGatewayReachable] = useState<boolean>(() => decaid.isGatewayReachable());
  const [kvHydrationNonce, setKvHydrationNonce] = useState(0);
  const handleReloadFromDecaidKv = useCallback(() => {
    decaidStore.resetEtagCache();
    kvHydratedRef.current = false;
    setKvHydrationNonce((n) => n + 1);
  }, []);
  const hasUpdateAvailable = Boolean(
    machineStatus === "connected" &&
      (systemVersion.softwareUpdateAvailable || systemVersion.firmwareUpdateAvailable)
  );

  // Automated daily check for software & firmware updates & device synchronization
  useEffect(() => {
    const unsubDevice = decaid.addDeviceListener(() => {
      setSystemVersion(decaid.getSystemVersion());
      setIsFirmwareFlashing(decaid.isFirmwareUpdating());
      setGatewayReachable(decaid.isGatewayReachable());
    });

    if (decaid.isLiveConnected()) {
      decaid.checkDailyUpdates().catch(() => {});
    }

    // Periodic check every hour if >24 hours have elapsed while live-connected
    const interval = setInterval(() => {
      if (decaid.isLiveConnected()) {
        decaid.checkDailyUpdates().catch(() => {});
      }
    }, 60 * 60 * 1000);

    return () => {
      unsubDevice();
      clearInterval(interval);
    };
  }, []);

  // Screensaver State Transitions: Sleep on activation (triggers scale displayOff in Decaid), Heat on wake
  const [isScreensaverActive, setIsScreensaverActive] = useState(false);
  const handleScreensaverActivate = useCallback(() => {
    setIsScreensaverActive(true);
    // Never sleep or dim while a DE1 firmware flash is active over BLE
    if (decaid.isFirmwareUpdating()) return;
    decaid.setScreensaverIdle();
    // Keep WakeLock held for the in-app dimmed slideshow so Android does not background
    // Decaid and load about:blank; only release WakeLock when delegating to native Android screensaver.
    decaid.setWakeLock(!screensaverConfig.nativeAndroidScreensaver);
    decaid.setDisplayBrightness(Math.round((screensaverConfig.dimmingLevel ?? 0.3) * 100));
  }, [screensaverConfig.dimmingLevel, screensaverConfig.nativeAndroidScreensaver]);

  const handleScreensaverWake = useCallback(() => {
    setIsScreensaverActive(false);
    primeSoundEngine();
    dispatchCanvasRepaint("screensaver-wake");
    // Never send wake/heating BLE writes while a DE1 firmware flash is active
    if (decaid.isFirmwareUpdating()) return;
    decaid.setWakeLock(true);
    decaid.setDisplayBrightness(100);
    const targetGroupTemp = Number(activeProfile?.target_temperature || activeProfile?.steps?.[0]?.temperature || 93.0);
    const targetSteamTemp = steamConfig.heaterEnabled === false ? 0 : (steamConfig.temperature >= 135 ? steamConfig.temperature : 0);
    decaid.triggerHeating({
      targetGroupTemp,
      targetSteamTemp,
      steamConfig,
    });
  }, [activeProfile, steamConfig]);

  // Initial Profile Resolution & Safe Live-Connect Sync (includes curated library profiles)
  const bootSyncedRef = useRef(false);
  const seedingProfilesRef = useRef(false);
  const runBundledProfileSeed = useCallback(async () => {
    if (seedingProfilesRef.current) return;
    seedingProfilesRef.current = true;
    try {
      const result = await seedBundledProfilesToDecaid(decaid.getBaseUrl());
      if (result.injected > 0) {
        console.log(
          `[PantaRhei] Injected ${result.injected} bundled profiles to Decaid (${result.skippedExisting} already present).`
        );
      }
    } catch {} finally {
      seedingProfilesRef.current = false;
    }
  }, []);
  useEffect(() => {
    const matched = allAvailableProfiles.find(
      (p: ProfileItem) => p.title.toLowerCase() === activeProfileTitle.toLowerCase() || p.id === activeProfileTitle
    );
    const profToUse = matched || activeProfile || allAvailableProfiles[0] || null;
    if (profToUse && !activeProfile) {
      setActiveProfile(profToUse);
      if (profToUse.title && profToUse.title !== activeProfileTitle) {
        setActiveProfileTitle(profToUse.title);
      }
    }
    const targetGroupTemp = Number(profToUse?.target_temperature || profToUse?.steps?.[0]?.temperature || 93.0);
    const targetSteamTemp = steamConfig.heaterEnabled === false ? 0 : (steamConfig.temperature >= 135 ? steamConfig.temperature : 0);

    if (!decaid.isLiveConnected()) {
      simulator.setTargetTemperatures(targetGroupTemp, targetSteamTemp);
    }
  }, []);

  useEffect(() => {
    if (machineStatus !== "connected" || bootSyncedRef.current) return;
    bootSyncedRef.current = true;
    void decaid.ensureGatewayModeTracking();
    void runBundledProfileSeed();
    void (async () => {
      const wf = await decaid.fetchWorkflow();
      if (!wf) return;

      let resolvedProfileId: string | undefined;
      if (wf.profile) {
        const parsed = parseDecaidProfile(wf.profile);
        if (parsed) {
          const matched = allAvailableProfiles.find(
            (p) => p.title.toLowerCase() === parsed.title.toLowerCase() || p.id === parsed.id
          );
          const resolved: ProfileItem =
            parsed.steps && parsed.steps.length > 0
              ? { ...(matched || {}), ...parsed, id: matched?.id || parsed.id }
              : matched || parsed;
          resolvedProfileId = resolved.id || resolved.title;
          setActiveProfile(resolved);
          setActiveProfileTitle(resolved.title);
          try {
            localStorage.setItem("pantarhei_active_profile_title", resolved.title);
          } catch {}
        }
      }

      if (wf.context || wf.profile?.target_weight != null) {
        const rawDose = Number(wf.context?.targetDoseWeight);
        const rawYield = Number(wf.context?.targetYield ?? wf.profile?.target_weight);
        const persistedCoffee = await decaidStore.get<CoffeeTabConfig>("coffee_config", {
          legacyLocalKey: "pantarhei_coffee_config",
        });
        const hasPersisted = isValidPersistedCoffeeConfig(persistedCoffee);
        if (hasPersisted) {
          hasPersistedCoffeeConfigRef.current = true;
        }
        setCoffeeConfig((prev) => {
          const resolved = resolveBootCoffeeConfig({
            persisted: hasPersisted ? persistedCoffee : null,
            incomingDose: rawDose,
            incomingYield: rawYield,
            incomingProfileId: resolvedProfileId,
            fallback: prev,
          });
          const nextCfg: CoffeeTabConfig = {
            ...prev,
            dose: resolved.dose,
            targetYield: resolved.targetYield,
            ratioText: resolved.ratioText,
            profileId: resolved.profileId,
          };
          try {
            localStorage.setItem("pantarhei_coffee_config", JSON.stringify(nextCfg));
          } catch {}
          return nextCfg;
        });

        // Reconcile Decaid workflow if it holds stale dose/targetYield compared to persisted coffee_config
        if (hasPersisted) {
          const driftDose = !Number.isFinite(rawDose) || Math.abs(rawDose - persistedCoffee.dose) > 0.01;
          const driftYield =
            !Number.isFinite(rawYield) || Math.abs(rawYield - persistedCoffee.targetYield) > 0.01;
          if (driftDose || driftYield) {
            void decaid.setWorkflowDoseAndYield({
              targetDoseWeight: persistedCoffee.dose,
              targetYield: persistedCoffee.targetYield,
            });
          }
        }

        const ctxBeanId = wf.context?.extras?.dye?.beanId ?? wf.context?.beanId;
        const ctxCoffeeName = wf.context?.coffeeName;
        if (ctxBeanId || ctxCoffeeName) {
          const matchedBean =
            beans.find((b) => ctxBeanId && b.id === ctxBeanId) ||
            beans.find(
              (b) => ctxCoffeeName && b.name.toLowerCase() === String(ctxCoffeeName).toLowerCase()
            );
          if (matchedBean) {
            setActiveBean(matchedBean);
            try {
              localStorage.setItem("pantarhei_active_bean_id", matchedBean.id);
            } catch {}
          }
        }
      }

      if (wf.steamSettings && typeof wf.steamSettings === "object") {
        const ss = wf.steamSettings;
        const targetTemp = Number(ss.targetTemperature);
        const dur = Number(ss.duration);
        const fl = Number(ss.flow);
        setSteamConfig((prev) => {
          const heaterEnabled = Number.isFinite(targetTemp) ? targetTemp >= 135 : prev.heaterEnabled;
          const prevMode = prev.heaterMode || (prev.heaterEnabled === false ? "off" : "on");
          const nextMode: "off" | "auto" | "on" =
            prevMode === "auto" ? "auto" : heaterEnabled === false ? "off" : "on";
          const nextSteam: SteamTabConfig = {
            ...prev,
            heaterEnabled,
            heaterMode: nextMode,
            temperature:
              Number.isFinite(targetTemp) && targetTemp >= 135 ? targetTemp : prev.temperature,
            durationSeconds: Number.isFinite(dur) && dur > 0 ? dur : prev.durationSeconds,
            flowRate: Number.isFinite(fl) && fl > 0 ? fl : prev.flowRate,
          };
          saveSteamConfigToStorage(nextSteam);
          return nextSteam;
        });
      }

      if (wf.hotWaterData && typeof wf.hotWaterData === "object") {
        const hw = wf.hotWaterData;
        const t = Number(hw.targetTemperature);
        const v = Number(hw.volume);
        const fl = Number(hw.flow);
        setWaterConfig((prev) => ({
          ...prev,
          temperature: Number.isFinite(t) && t > 0 ? t : prev.temperature,
          volumeMl: Number.isFinite(v) && v > 0 ? v : prev.volumeMl,
          flowRate: Number.isFinite(fl) && fl > 0 ? fl : prev.flowRate,
        }));
      }

      if (wf.rinseData && typeof wf.rinseData === "object") {
        const dur = Number(wf.rinseData.duration);
        if (Number.isFinite(dur) && dur > 0) {
          setMaintenanceConfig((prev) => ({
            ...prev,
            flushDurationSeconds: dur,
          }));
        }
      }
    })();
  }, [machineStatus]);

  const handleEquipmentSelectionChange = (newSelection: ActiveEquipmentSelection) => {
    setActiveEquipment(newSelection);
    saveActiveEquipment(newSelection);
    markSetupConfigured("gearConfigured");
  };

  const handleEquipmentInventoryChange = (newInv: EquipmentInventory) => {
    setEquipmentInventory(newInv);
    saveEquipmentInventory(newInv);
    markSetupConfigured("gearConfigured");
  };

  const handleOpenSettingsWithTab = (tab: SettingsTabId) => {
    setSettingsInitialTab(tab);
    setIsSettingsOpen(true);
  };

  // Switch active barista: snapshots outgoing barista prefs/usage/equipment and hydrates incoming defaults
  const switchActiveBarista = useCallback(
    (targetId: string | null, overrideList?: BaristaAccount[]) => {
      if (isExtractingRef.current) {
        setUlNotice("Finish the active extraction before switching baristas.");
        return;
      }
      const list = [...(overrideList || baristas)];
      const now = Date.now();
      const outgoingIdx = activeBaristaId ? list.findIndex((b) => b.id === activeBaristaId) : -1;
      if (outgoingIdx >= 0) {
        const out = list[outgoingIdx];
        list[outgoingIdx] = {
          ...out,
          updatedAt: new Date(now).toISOString(),
          preferences: {
            ...out.preferences,
            theme,
            isSimplicityMode,
            simplicityPresets,
            clockPaletteId,
            fluidEnabled,
            graphVisibility: loadGraphVisibility(),
            channelSensitivity: loadChannelSensitivity(),
          },
          profileState: {
            ...out.profileState,
            recentProfileUsage,
          },
          toolOverrides: {
            ...out.toolOverrides,
            activeEquipment,
          },
        };
      }

      if (!targetId) {
        persistBaristas(list);
        persistActiveBaristaId(null);
        return;
      }

      const incomingIdx = list.findIndex((b) => b.id === targetId);
      if (incomingIdx < 0) return;

      const inc = list[incomingIdx];
      const updatedInc: BaristaAccount = {
        ...inc,
        usageCount: (inc.usageCount || 0) + 1,
        lastActiveAt: now,
        updatedAt: new Date(now).toISOString(),
      };
      list[incomingIdx] = updatedInc;
      persistBaristas(list);
      persistActiveBaristaId(updatedInc.id);

      // Apply incoming barista preferences
      if (updatedInc.preferences) {
        const p = updatedInc.preferences;
        handleThemeChange(p.theme);
        if (p.clockPaletteId) handleClockPaletteChange(p.clockPaletteId);
        handleFluidEnabledChange(p.fluidEnabled);
        if (p.isSimplicityMode !== undefined) {
          setIsSimplicityMode(p.isSimplicityMode);
          setIsLeftPaneCollapsed(p.isSimplicityMode);
          saveSimplicityMode(p.isSimplicityMode);
          void decaidStore.set("simplicity_mode", p.isSimplicityMode);
        }
        if (Array.isArray(p.simplicityPresets) && p.simplicityPresets.length === 4) {
          setSimplicityPresets(p.simplicityPresets);
          saveSimplicityPresets(p.simplicityPresets);
          void decaidStore.set("simplicity_presets", p.simplicityPresets);
          setActivePresetSlot(null);
          setEditingPresetSlot(null);
        }
        if (p.headerConfig) {
          handleHeaderConfigChange(p.headerConfig);
        }
        if (p.graphVisibility) saveGraphVisibility(p.graphVisibility);
        if (p.channelSensitivity) saveChannelSensitivity(p.channelSensitivity);
      }
      if (Array.isArray(updatedInc.profileState?.recentProfileUsage)) {
        setRecentProfileUsage(updatedInc.profileState.recentProfileUsage);
        saveRecentProfileUsage(updatedInc.profileState.recentProfileUsage);
      }
      const nextEq = updatedInc.toolOverrides?.activeEquipment || loadActiveEquipment();
      setActiveEquipment(nextEq);
      saveActiveEquipment(nextEq);

      // Push barista defaults to machine & UI when applyDefaultsOnSwitch is enabled
      if (updatedInc.defaults?.applyDefaultsOnSwitch) {
        const def = updatedInc.defaults;
        const targetBean =
          (def.defaultBeanId ? beans.find((b) => b.id === def.defaultBeanId) : undefined) ||
          activeBean;
        if (targetBean) {
          setActiveBean(targetBean);
          try {
            localStorage.setItem("pantarhei_active_bean_id", targetBean.id);
          } catch {}
        }
        const targetProf =
          (def.defaultProfileId
            ? allAvailableProfiles.find(
                (pr) => pr.id === def.defaultProfileId || pr.title === def.defaultProfileTitle
              )
            : undefined) ||
          (def.defaultProfileTitle
            ? allAvailableProfiles.find(
                (pr) => pr.title.toLowerCase() === def.defaultProfileTitle?.toLowerCase()
              )
            : undefined) ||
          activeProfile;

        const nextDose = def.defaultDose || coffeeConfig.dose;
        const nextYield = def.defaultYield || coffeeConfig.targetYield;
        const nextRatio = nextDose > 0 ? (nextYield / nextDose).toFixed(1) : "2.0";

        if (targetProf) {
          setActiveProfile(targetProf);
          setActiveProfileTitle(targetProf.title);
          try {
            localStorage.setItem("pantarhei_active_profile_title", targetProf.title);
          } catch {}
          decaid.selectProfile(targetProf, {
            dose: nextDose,
            targetYield: nextYield,
            coffeeName: targetBean?.name,
            coffeeRoaster: targetBean?.roaster,
            beanBatchId: targetBean?.batchId,
            beanId: targetBean?.id,
            coffeeDetails: extractCoffeeDetails(targetBean),
            grinderModel: nextEq?.grinder,
            grinderBurrs: nextEq?.burrs,
            grinderSetting: targetBean?.targetGrind,
            basketName: nextEq?.basket,
            equipment: nextEq,
            steamConfig,
            baristaId: updatedInc.id,
            baristaName: updatedInc.name,
            customerId: activeCustomer?.id,
            customerName: activeCustomer?.fullName,
            drinkStyle: activeCustomer?.defaultDrinkStyle,
          });
        }
        const nextCoffeeCfg: CoffeeTabConfig = {
          ...coffeeConfig,
          dose: nextDose,
          targetYield: nextYield,
          ratioText: `1:${nextRatio}`,
          profileId: targetProf?.id || targetProf?.title || coffeeConfig.profileId,
        };
        persistCoffeeConfig(nextCoffeeCfg, { syncWorkflow: true });
      }
      setUlNotice(`Switched barista to ${updatedInc.name}`);
      playSoundEvent("barista_load");
    },
    [
      baristas,
      activeBaristaId,
      theme,
      isSimplicityMode,
      simplicityPresets,
      clockPaletteId,
      fluidEnabled,
      recentProfileUsage,
      activeEquipment,
      beans,
      activeBean,
      allAvailableProfiles,
      activeProfile,
      coffeeConfig,
      steamConfig,
      activeCustomer,
      persistBaristas,
      persistActiveBaristaId,
      handleThemeChange,
      handleClockPaletteChange,
      handleFluidEnabledChange,
    ]
  );

  const handleSaveBaristaEditor = useCallback(
    (payload: BaristaEditorSavePayload): BaristaAccount => {
      if (payload.id) {
        const existing = baristas.find((b) => b.id === payload.id);
        if (existing) {
          let nextList = baristas.map((b) => {
            if (b.id !== payload.id) return b;
            return {
              ...b,
              name: payload.name.trim() || b.name,
              avatar: payload.avatar,
              pinHash: payload.clearPin
                ? undefined
                : payload.pin && payload.pin.trim()
                ? hashBaristaPin(payload.pin)
                : b.pinHash,
              defaults: {
                ...b.defaults,
                defaultProfileId: payload.defaultProfileId,
                defaultProfileTitle: payload.defaultProfileTitle,
                defaultBeanId: payload.defaultBeanId,
                defaultDose: payload.defaultDose,
                defaultYield: payload.defaultYield,
                applyDefaultsOnSwitch: payload.applyDefaultsOnSwitch,
              },
              preferences: {
                ...b.preferences,
                ...(payload.soundOverride ? { soundOverride: payload.soundOverride } : {}),
              },
              updatedAt: new Date().toISOString(),
            };
          });
          if (payload.isAdmin) {
            nextList = reassignAdminBarista(nextList, payload.id);
          }
          const persisted = persistBaristas(nextList);
          const updated = persisted.find((b) => b.id === payload.id) || existing;
          return updated;
        }
      }

      const created = createBaristaAccount({
        name: payload.name,
        existingBaristas: baristas,
        avatar: payload.avatar,
        isAdmin: payload.isAdmin,
        pin: payload.pin,
        preferences: {
          theme,
          isSimplicityMode,
          simplicityPresets,
          clockPaletteId,
          fluidEnabled,
          graphVisibility: loadGraphVisibility(),
          channelSensitivity: loadChannelSensitivity(),
          ...(payload.soundOverride ? { soundOverride: payload.soundOverride } : {}),
        },
        defaults: {
          defaultProfileId: payload.defaultProfileId,
          defaultProfileTitle: payload.defaultProfileTitle,
          defaultBeanId: payload.defaultBeanId,
          defaultDose: payload.defaultDose,
          defaultYield: payload.defaultYield,
          applyDefaultsOnSwitch: payload.applyDefaultsOnSwitch,
        },
      });
      const baseList = payload.isAdmin
        ? reassignAdminBarista([...baristas, created], created.id)
        : [...baristas, created];
      const persisted = persistBaristas(baseList);
      if (!activeBaristaId) {
        switchActiveBarista(created.id, persisted);
      }
      return persisted.find((b) => b.id === created.id) || created;
    },
    [
      baristas,
      theme,
      isSimplicityMode,
      simplicityPresets,
      clockPaletteId,
      fluidEnabled,
      activeBaristaId,
      persistBaristas,
      switchActiveBarista,
    ]
  );

  const handleDeleteBarista = useCallback(
    (id: string) => {
      const remaining = ensureSingleAdminBarista(baristas.filter((b) => b.id !== id));
      persistBaristas(remaining);
      if (activeBaristaId === id) {
        const nextActive = remaining[0]?.id || null;
        if (nextActive) {
          switchActiveBarista(nextActive, remaining);
        } else {
          persistActiveBaristaId(null);
        }
      }
    },
    [baristas, activeBaristaId, persistBaristas, persistActiveBaristaId, switchActiveBarista]
  );

  const handleSetAdminBarista = useCallback(
    (id: string) => {
      persistBaristas(reassignAdminBarista(baristas, id));
    },
    [baristas, persistBaristas]
  );

  const handleUpdateBaristaToolOverrides = useCallback(
    (baristaId: string, updater: (barista: BaristaAccount) => BaristaAccount) => {
      persistBaristas(baristas.map((b) => (b.id === baristaId ? updater(b) : b)));
      markSetupConfigured("gearConfigured");
    },
    [baristas, persistBaristas, markSetupConfigured]
  );

  const handleSaveCustomer = useCallback(
    (payload: CustomerFormPayload): CustomerProfile => {
      if (payload.id) {
        const existing = customers.find((c) => c.id === payload.id);
        if (existing) {
          const updated: CustomerProfile = {
            ...existing,
            fullName: payload.fullName.trim() || existing.fullName,
            nickname: payload.nickname?.trim() || undefined,
            phone: payload.phone?.trim() || undefined,
            phoneDigits: payload.phone ? payload.phone.replace(/\D/g, "") : "",
            notes: payload.notes?.trim() || undefined,
            defaultDrinkStyle: payload.defaultDrinkStyle,
            milkPreference: payload.milkPreference,
            preferredBeanIds: payload.preferredBeanIds,
            preferredTerroirTags: payload.preferredTerroirTags,
            preferredProfileIds: payload.preferredProfileIds,
            defaultWorkflowId: payload.defaultWorkflowId,
            recipeOverrides: payload.recipeOverrides,
            updatedAt: new Date().toISOString(),
          };
          persistCustomers(customers.map((c) => (c.id === updated.id ? updated : c)));
          return updated;
        }
      }

      const created = createCustomerProfile({
        fullName: payload.fullName,
        nickname: payload.nickname,
        phone: payload.phone,
        notes: payload.notes,
        defaultDrinkStyle: payload.defaultDrinkStyle,
        milkPreference: payload.milkPreference,
        preferredBeanIds: payload.preferredBeanIds,
        preferredTerroirTags: payload.preferredTerroirTags,
        preferredProfileIds: payload.preferredProfileIds,
        defaultWorkflowId: payload.defaultWorkflowId,
        recipeOverrides: payload.recipeOverrides,
      });
      persistCustomers([created, ...customers]);
      return created;
    },
    [customers, persistCustomers]
  );

  const handleDeleteCustomer = useCallback(
    (customerId: string) => {
      persistCustomers(customers.filter((c) => c.id !== customerId));
      if (activeCustomerId === customerId) {
        persistActiveCustomerId(null);
      }
    },
    [customers, activeCustomerId, persistCustomers, persistActiveCustomerId]
  );

  const handleServeCustomer = useCallback(
    (customer: CustomerProfile, loadUsual: boolean) => {
      persistActiveCustomerId(customer.id);
      if (!loadUsual) {
        if (activeProfile) {
          decaid.selectProfile(activeProfile, {
            dose: coffeeConfig.dose,
            targetYield: coffeeConfig.targetYield,
            coffeeName: activeBean?.name,
            coffeeRoaster: activeBean?.roaster,
            beanBatchId: activeBean?.batchId,
            beanId: activeBean?.id,
            coffeeDetails: extractCoffeeDetails(activeBean),
            grinderModel: activeEquipment?.grinder,
            grinderBurrs: activeEquipment?.burrs,
            grinderSetting: activeBean?.targetGrind,
            basketName: activeEquipment?.basket,
            equipment: activeEquipment,
            steamConfig,
            baristaId: activeBarista?.id,
            baristaName: activeBarista?.name,
            customerId: customer.id,
            customerName: customer.fullName,
            drinkStyle: customer.defaultDrinkStyle,
          });
        }
        setUlNotice(`Serving: ${customer.fullName}`);
        return;
      }

      const match = matchClosestInStockBean(customer, beans, shots);
      const nextBean = match.exactBean || match.recommendedBean || activeBean;
      if (nextBean) {
        setActiveBean(nextBean);
        try {
          localStorage.setItem("pantarhei_active_bean_id", nextBean.id);
        } catch {}
      }

      const favProfId =
        customer.preferredProfileIds?.[0] || customer.lastOrderSummary?.profileTitle;
      const nextProf =
        (favProfId
          ? allAvailableProfiles.find(
              (p) => p.id === favProfId || p.title.toLowerCase() === favProfId.toLowerCase()
            )
          : undefined) ||
        activeProfile;

      const nextDose =
        customer.recipeOverrides?.dose || nextBean?.targetDose || coffeeConfig.dose;
      const nextYield =
        customer.recipeOverrides?.targetYield || nextBean?.targetYield || coffeeConfig.targetYield;
      const nextRatio = nextDose > 0 ? (nextYield / nextDose).toFixed(1) : "2.0";

      const nextCoffeeCfg: CoffeeTabConfig = {
        ...coffeeConfig,
        dose: nextDose,
        targetYield: nextYield,
        ratioText: `1:${nextRatio}`,
        profileId: nextProf?.id || nextProf?.title || coffeeConfig.profileId,
      };
      setCoffeeConfig(nextCoffeeCfg);
      persistCoffeeConfig(nextCoffeeCfg);
      if (nextProf) {
        setActiveProfile(nextProf);
        setActiveProfileTitle(nextProf.title);
        try {
          localStorage.setItem("pantarhei_active_profile_title", nextProf.title);
        } catch {}
      }
      if (!customer.defaultWorkflowId && nextProf) {
        decaid.selectProfile(nextProf, {
          dose: nextDose,
          targetYield: nextYield,
          coffeeName: nextBean?.name,
          coffeeRoaster: nextBean?.roaster,
          beanBatchId: nextBean?.batchId,
          beanId: nextBean?.id,
          coffeeDetails: extractCoffeeDetails(nextBean),
          grinderModel: activeEquipment?.grinder,
          grinderBurrs: activeEquipment?.burrs,
          grinderSetting: nextBean?.targetGrind,
          basketName: activeEquipment?.basket,
          equipment: activeEquipment,
          steamConfig,
          baristaId: activeBarista?.id,
          baristaName: activeBarista?.name,
          customerId: customer.id,
          customerName: customer.fullName,
          drinkStyle: customer.defaultDrinkStyle,
        });
      }
      if (customer.defaultWorkflowId) {
        handleStartDrinkWorkflow(customer.defaultWorkflowId, customer.defaultComboId, {
          bean: nextBean,
          profile: nextProf,
          dose: nextDose,
          targetYield: nextYield,
          customer,
        });
      }
      setUlNotice(`Serving ${customer.fullName} — Loaded their usual`);
    },
    [
      persistActiveCustomerId,
      beans,
      activeBean,
      allAvailableProfiles,
      activeProfile,
      coffeeConfig,
      activeEquipment,
      steamConfig,
      activeBarista,
      shots,
      handleStartDrinkWorkflow,
    ]
  );

  const handleLinkBaristaAsCustomer = useCallback(
    (barista: BaristaAccount) => {
      const personId = barista.personId || barista.id;
      const sharedToken = createSharedPersonQrToken(personId);
    const baristasRefCurrent = baristas.map((b) =>
      b.id === barista.id ? { ...b, personId, qrToken: sharedToken } : b
    );
    persistBaristas(baristasRefCurrent);
    setEditingBaristaState((prev) =>
      prev.isOpen && prev.barista?.id === barista.id
        ? { ...prev, barista: { ...prev.barista, personId, qrToken: sharedToken } }
        : prev
    );
      const existingCustomer = customers.find(
        (c) =>
          c.personId === personId ||
          c.fullName.toLowerCase() === barista.name.toLowerCase()
      );
      if (existingCustomer) {
        persistCustomers(
          customers.map((c) =>
            c.id === existingCustomer.id ? { ...c, personId, qrToken: sharedToken } : c
          )
        );
      } else {
        const linkedCust = createCustomerProfile({
          fullName: barista.name,
          personId,
          qrToken: sharedToken,
        });
        persistCustomers([linkedCust, ...customers]);
      }
      setUlNotice(`Linked ${barista.name} with Shared Barista + Drinker QR`);
    },
    [baristas, customers, persistBaristas, persistCustomers]
  );

  const handleLinkCustomerAsBarista = useCallback(
    (customer: CustomerProfile) => {
      const personId = customer.personId || customer.id;
      const sharedToken = createSharedPersonQrToken(personId);
      persistCustomers(
        customers.map((c) =>
          c.id === customer.id ? { ...c, personId, qrToken: sharedToken } : c
        )
      );
      const existingBarista = baristas.find(
        (b) =>
          b.personId === personId ||
          b.name.toLowerCase() === customer.fullName.toLowerCase()
      );
      if (existingBarista) {
        persistBaristas(
          baristas.map((b) =>
            b.id === existingBarista.id ? { ...b, personId, qrToken: sharedToken } : b
          )
        );
      } else {
        const linkedBarista = createBaristaAccount({
          name: customer.fullName,
          existingBaristas: baristas,
          personId,
          qrToken: sharedToken,
        });
        persistBaristas([...baristas, linkedBarista]);
      }
      setUlNotice(`Linked ${customer.fullName} with Shared Barista + Drinker QR`);
    },
    [baristas, customers, persistBaristas, persistCustomers]
  );

  const openCustomerSummary = useCallback(
    (customerId: string, mode: CustomerSummaryContextMode) => {
      if (isExtractingRef.current) return;
      setIsSystemDrawerOpen(false);
      setIsBaristaSwitcherOpen(false);
      setIsCustomerDrawerOpen(false);
      setQrScannerState((prev) => ({ ...prev, isOpen: false }));
      setCustomerSummaryModal({ isOpen: true, customerId, mode });
    },
    []
  );

  const handleScanQrResolved = useCallback(
    (parsed: ParsedPantaRheiQr, chosenRole?: "barista" | "customer") => {
      const preferred =
        chosenRole || (qrScannerState.mode === "any" ? undefined : qrScannerState.mode);
      const resolved = resolveIdentityFromQr(parsed, baristas, customers, preferred);
      if (!resolved || !resolved.effectiveRole) {
        setUlNotice(
          parsed.kind === "barista"
            ? "Scanned Barista QR does not match a local account."
            : parsed.kind === "customer"
            ? "Scanned Customer QR does not match a registered drinker."
            : "Scanned Shared Person QR is not linked to a Barista or Drinker yet."
        );
        return;
      }
      if (resolved.barista && (preferred === "barista" || resolved.effectiveRole === "barista" || resolved.effectiveRole === "both")) {
        switchActiveBarista(resolved.barista.id);
      }
      if (resolved.customer && (preferred === "customer" || resolved.effectiveRole === "customer" || resolved.effectiveRole === "both")) {
        handleServeCustomer(resolved.customer, false);
        openCustomerSummary(resolved.customer.id, "checked_in");
        return;
      }
      setQrScannerState((prev) => ({ ...prev, isOpen: false }));
      setIsBaristaSwitcherOpen(false);
      setIsCustomerDrawerOpen(false);
    },
    [baristas, customers, qrScannerState.mode, switchActiveBarista, handleServeCustomer, openCustomerSummary]
  );

  // Subscribe to live/simulated Decaid telemetry and device connection events
  useEffect(() => {
    const unsubDevice = decaid.addDeviceListener(() => {
      setMachineStatus(decaid.getMachineStatus());
      setScaleStatus(decaid.getScaleStatus());
    });

    let wasSubEspresso = false;
    const unsubscribe = decaid.subscribe((point, mach, sc) => {
      setCurrentPoint(point);
      setMachine(mach);
      setScale(sc);

      if (mach.state === "espresso") {
        if (!wasSubEspresso) {
          wasSubEspresso = true;
          telemetryHistoryRef.current = [];
        }
        if (decaid.getScaleStatus() === "connected") {
          hadLiveScaleRef.current = true;
        }
        const isPreheat =
          (mach.activity?.kind === "espresso" && mach.activity.phase === "heating") ||
          point.phase === "idle";
        if (!isPreheat) {
          telemetryHistoryRef.current.push(point);
          setTelemetryHistory([...telemetryHistoryRef.current]);
        }
      } else if (mach.state !== "skipStep") {
        wasSubEspresso = false;
      }
    });

    return () => {
      unsubDevice();
      unsubscribe();
    };
  }, []);

  // Monitor shot completion & canonical 20-state MachineActivity
  const machineActivity = useMemo(
    () => machine.activity ?? deriveMachineActivity(machine.rawState ?? machine.state, machine.rawSubstate),
    [machine.activity, machine.rawState, machine.state, machine.rawSubstate]
  );

  // Sync display brightness/wakelock when external sleep transitions
  const prevExternalSleepingRef = useRef(false);
  useEffect(() => {
    const isSleeping = machineActivity.kind === "sleeping";
    if (isSleeping && !prevExternalSleepingRef.current) {
      decaid.setWakeLock(false);
      decaid.setDisplayBrightness(Math.round((screensaverConfig.dimmingLevel ?? 0.3) * 100));
    } else if (!isSleeping && prevExternalSleepingRef.current) {
      decaid.setWakeLock(true);
      decaid.setDisplayBrightness(100);
    }
    prevExternalSleepingRef.current = isSleeping;
  }, [machineActivity.kind, screensaverConfig.dimmingLevel]);

  const isExtracting =
    machine.state === "espresso" ||
    (isEspressoActiveRef.current && machine.state === "skipStep");
  isEspressoActiveRef.current = isExtracting;
  const isWarmingUp = useMemo(() => {
    if (!machine) return false;
    // Explicitly false when sleeping, heaterOff, error, needsWater, fwUpgrade, or offline
    if (
      machineActivity.kind === "sleeping" ||
      machineActivity.kind === "heaterOff" ||
      machineActivity.kind === "error" ||
      machineActivity.kind === "needsWater" ||
      machineActivity.kind === "fwUpgrade" ||
      machineActivity.kind === "offline"
    ) {
      return false;
    }
    if (isWarmingActivity(machineActivity)) return true;
    if (machineActivity.kind === "idle") {
      const isTargetSet = (machine.targetGroupTemp ?? 0) >= 50;
      return isTargetSet && machine.groupTemperature < machine.targetGroupTemp - 1.0;
    }
    return false;
  }, [machine, machineActivity]);

  isExtractingRef.current = isExtracting;

  const isMachineActive =
    isExtracting ||
    isActiveOpActivity(machineActivity) ||
    machine.state === "steam" ||
    machine.state === "water" ||
    machine.state === "rinse" ||
    currentPoint.phase === "preinfusion" ||
    currentPoint.phase === "soak" ||
    currentPoint.phase === "extraction";
  isMachineActiveRef.current = isMachineActive;
  const wasExtractingRef = useRef(false);
  const wasMachineActiveRef = useRef(false);

  // Immediately close Post-Shot Summary & open overlays when a new shot/operation starts (e.g. GHC press)
  useEffect(() => {
    if (!wasMachineActiveRef.current && isMachineActive) {
      setSummaryAutoCloseEnabled(false);
      setShowSummaryModal(false);
      setSummaryShot(null);
      setCustomerSummaryModal((prev) => ({ ...prev, isOpen: false }));
      setIsBaristaSwitcherOpen(false);
      setIsCustomerDrawerOpen(false);
      setIsSystemDrawerOpen(false);
      setIsSettingsOpen(false);
      setMaintenanceModalState((prev) => ({ ...prev, isOpen: false }));
      setEditingBaristaState({ isOpen: false, barista: null });
      setIsMadballDoserOpen(false);
      setEditingPresetSlot(null);
      setScalePreShotWarning(null);
      setQrScannerState((prev) => ({ ...prev, isOpen: false }));
      setIsDevicePopoverOpen(false);
    }
    wasMachineActiveRef.current = isMachineActive;
  }, [isMachineActive]);

  // Keep fresh snapshot of UI state so shot-completion effect never reads stale closures
  const latestShotContextRef = useRef({
    activeBean,
    activeProfileTitle,
    activeEquipment,
    equipmentInventory,
    coffeeConfig,
    beans,
    shots,
    theme,
    pngCardConfig,
    headerConfig,
    clockPaletteId,
    fluidEnabled,
    screensaverConfig,
    steamConfig,
    waterConfig,
    maintenanceConfig,
    machineMaintenanceConfig,
    activeBarista,
    activeCustomer,
    baristas,
    customers,
    activeGrindSetting,
    matchedDecaidGrinder,
    grindMemory,
    dontTrackNextShot,
    stopPredictionStore,
    barDisplayPrefs,
  });
  latestShotContextRef.current = {
    activeBean,
    activeProfileTitle,
    activeEquipment,
    equipmentInventory,
    coffeeConfig,
    beans,
    shots,
    theme,
    pngCardConfig,
    headerConfig,
    clockPaletteId,
    fluidEnabled,
    screensaverConfig,
    steamConfig,
    waterConfig,
    maintenanceConfig,
    machineMaintenanceConfig,
    activeBarista,
    activeCustomer,
    baristas,
    customers,
    activeGrindSetting,
    matchedDecaidGrinder,
    grindMemory,
    dontTrackNextShot,
    stopPredictionStore,
    barDisplayPrefs,
  };

  const baristasRef = useRef<BaristaAccount[]>(baristas);
  baristasRef.current = baristas;
  const customersRef = useRef<CustomerProfile[]>(customers);
  customersRef.current = customers;

  useEffect(() => {
    if (!wasExtractingRef.current && isExtracting) {
      // Shot just started (via software Go button OR physical Group Head Controller on DE1!)
      setSummaryAutoCloseEnabled(false);
      setShowSummaryModal(false);
      setSummaryShot(null);
      shotSessionIdRef.current += 1;
      setTelemetryHistory([...telemetryHistoryRef.current]);
      hadLiveScaleRef.current = decaid.getScaleStatus() === "connected";
      decaid.clearLatestShotId();
      const startedAt = Date.now();
      shotStartTimeRef.current = startedAt;
      setShotStartTime(startedAt);
      setUlNotice(null);
      playSoundEvent("shot_start");
      if (activeTab !== "coffee") {
        setActiveTab("coffee");
      }
    } else if (wasExtractingRef.current && !isExtracting) {
      const snapCtx = latestShotContextRef.current;
      const isLive = decaid.isLiveConnected();
      const completedSessionId = shotSessionIdRef.current;

      const finalizeShot = async () => {
        // NEVER fall back to simulator telemetry when connected to a real DE1
        const points =
          telemetryHistoryRef.current.length > 0
            ? [...telemetryHistoryRef.current]
            : isLive
            ? []
            : simulator.getTelemetryHistory();

        if (points.length === 0) return;

        // Resolve canonical Decaid shotId if connected to live gateway (strictly within this shot window)
        const excludeIds = new Set<string>(snapCtx.shots.map((s) => s.id));
        if (lastShotSummary?.id) excludeIds.add(lastShotSummary.id);
        const resolvedShotId = isLive
          ? (await decaid.resolveCompletedShotId(shotStartTimeRef.current, 6000, 1000, excludeIds)) || undefined
          : undefined;
        if (completedSessionId !== shotSessionIdRef.current) return;

        const finalPt = points[points.length - 1];
        const isScalelessLiveShot = isLive && (!hadLiveScaleRef.current || finalPt.weight < 0);
        const safeFinalYield = isScalelessLiveShot ? 0 : finalPt.weight;
        const peakP = points.reduce((max, p) => Math.max(max, p.pressure), 0);
        const ey = isScalelessLiveShot
          ? undefined
          : (safeFinalYield * 9.5) / (snapCtx.coffeeConfig.dose || 18.0);

        const shotMatchedProf = allAvailableProfiles.find(
          (p) => p.title.trim().toLowerCase() === (snapCtx.activeProfileTitle || "").trim().toLowerCase()
        );
        if (isCleaningProfile(snapCtx.activeProfileTitle, shotMatchedProf?.beverage_type || activeProfileRef.current?.beverage_type)) {
          setUlNotice("Cleaning cycle complete — excluded from espresso history and bean inventory.");
          return;
        }
        setCompletedShotHistory(points);
        setLastShotBean(snapCtx.activeBean);
        setLastShotProfileTitle(snapCtx.activeProfileTitle);
        setLastShotProfileSteps(shotMatchedProf?.steps || activeProfile?.steps);
        if (snapCtx.activeProfileTitle) {
          setRecentProfileUsage(recordRecentProfileUsage(snapCtx.activeProfileTitle));
        }

        const baseRecord = createShotRecord({
          telemetry: points,
          bean: snapCtx.activeBean,
          profileTitle: snapCtx.activeProfileTitle,
          profileId: snapCtx.coffeeConfig.profileId,
          targetDose: snapCtx.coffeeConfig.dose,
          targetYield: snapCtx.coffeeConfig.targetYield,
          grindSetting: snapCtx.activeGrindSetting || snapCtx.activeBean?.targetGrind,
          basket: snapCtx.activeEquipment.basket || snapCtx.activeBean?.preferredBasket,
          equipment: snapCtx.activeEquipment,
        });

        const isUntrackedOneOff = Boolean(snapCtx.dontTrackNextShot);
        if (isUntrackedOneOff) {
          setDontTrackNextShot(false);
        }

        const resolvedShotGrind = (snapCtx.activeGrindSetting || snapCtx.activeBean?.targetGrind || "").trim();
        if (!isUntrackedOneOff && resolvedShotGrind && snapCtx.activeBean && snapCtx.activeProfileTitle) {
          const updatedMem = recordGrindMemory(snapCtx.grindMemory, {
            beanBatchId: snapCtx.activeBean.batchId,
            beanId: snapCtx.activeBean.id,
            beanName: snapCtx.activeBean.name,
            profileTitle: snapCtx.activeProfileTitle,
            grinderId: snapCtx.matchedDecaidGrinder?.id,
            grinderModel: snapCtx.activeEquipment.grinder,
            setting: resolvedShotGrind,
            timestamp: baseRecord.timestamp,
          });
          setGrindMemory(updatedMem);
          saveGrindMemory(updatedMem);
        }
        const attributionExtras: Record<string, string | boolean> = {};
        if (isUntrackedOneOff) {
          attributionExtras.untrackedOneOff = true;
        }
        if (snapCtx.activeBarista) {
          attributionExtras.baristaId = snapCtx.activeBarista.id;
          attributionExtras.baristaName = snapCtx.activeBarista.name;
        }
        if (snapCtx.activeCustomer) {
          attributionExtras.customerId = snapCtx.activeCustomer.id;
          attributionExtras.customerName = snapCtx.activeCustomer.fullName;
          attributionExtras.drinkStyle = snapCtx.activeCustomer.defaultDrinkStyle;
        }

        // Update learned Stop-Early & Virtual Scale models from scaled real espresso pulls
        if (!isUntrackedOneOff && !isScalelessLiveShot && safeFinalYield >= 5) {
          const waterInMl = computeShotWaterInMl(points);
          const flowAtStop = Math.max(0.2, finalPt.flow || baseRecord.avgFlow || 1.5);
          const measuredOvershoot = safeFinalYield - (snapCtx.coffeeConfig.targetYield || safeFinalYield);
          let nextPred = snapCtx.stopPredictionStore;
          if (measuredOvershoot >= 0 && measuredOvershoot <= 10) {
            nextPred = recordShotDripObservation(nextPred, {
              profileTitle: snapCtx.activeProfileTitle,
              flowAtStop,
              measuredOvershootGrams: measuredOvershoot,
              timestamp: baseRecord.timestamp,
            });
          }
          nextPred = recordVirtualScaleObservation(nextPred, {
            beanName: snapCtx.activeBean?.name,
            profileTitle: snapCtx.activeProfileTitle,
            dose: baseRecord.actualDose || baseRecord.targetDose || snapCtx.coffeeConfig.dose || 18.0,
            waterInMl,
            yieldGrams: safeFinalYield,
            timestamp: baseRecord.timestamp,
          });
          setStopPredictionStore(nextPred);
          saveStopPredictionStore(nextPred);
        }
        playSoundEvent("shot_end");
        const newRecord: ShotRecord = {
          ...baseRecord,
          ...(resolvedShotId ? { id: resolvedShotId } : {}),
          ...(isScalelessLiveShot ? { actualYield: 0, ey: 0, ratio: 0 } : {}),
          ...(Object.keys(attributionExtras).length > 0
            ? {
                extras: {
                  ...(baseRecord.extras || {}),
                  ...attributionExtras,
                },
              }
            : {}),
        };

        // Increment per-barista profile usage counter & record customer drink cadence (use refs after await!)
        if (snapCtx.activeBarista && (shotMatchedProf?.id || snapCtx.coffeeConfig.profileId)) {
          const profKey = shotMatchedProf?.id || snapCtx.coffeeConfig.profileId || snapCtx.activeProfileTitle;
          const updatedBaristas = baristasRef.current.map((b) =>
            b.id === snapCtx.activeBarista?.id
              ? {
                  ...b,
                  profileState: {
                    ...b.profileState,
                    profileUsageCounts: {
                      ...(b.profileState?.profileUsageCounts || {}),
                      [profKey]: ((b.profileState?.profileUsageCounts || {})[profKey] || 0) + 1,
                    },
                  },
                }
              : b
          );
          persistBaristas(updatedBaristas);
        }

        if (snapCtx.activeCustomer) {
          const updatedCustomers = customersRef.current.map((c) =>
            c.id === snapCtx.activeCustomer?.id
              ? recordCustomerDrink(c, {
                  shotId: newRecord.id,
                  beanId: snapCtx.activeBean?.id,
                  beanName: newRecord.beanName,
                  roaster: newRecord.roaster,
                  profileTitle: newRecord.profileTitle,
                  profileId: newRecord.profileId,
                  drinkStyle: snapCtx.activeCustomer.defaultDrinkStyle,
                  timestamp: newRecord.timestamp,
                })
              : c
          );
          persistCustomers(updatedCustomers);
        }

        const summaryObj = {
          id: newRecord.id,
          extractionTime: finalPt.timeSeconds,
          yieldGrams: safeFinalYield,
          peakPressure: peakP,
          eyPercentage: ey !== undefined ? Math.round(ey * 10) / 10 : undefined,
          dose: newRecord.actualDose,
          avgFlow: newRecord.avgFlow,
        };
        setLastShotSummary(summaryObj);
        try {
          localStorage.setItem("pantarhei_last_shot_history", JSON.stringify(points));
          localStorage.setItem("pantarhei_last_shot_summary", JSON.stringify(summaryObj));
        } catch {}

        const updatedShots = [newRecord, ...shotsRef.current];
        shotsRef.current = updatedShots;
        setShots(updatedShots);
        saveShotHistoryToStorage(updatedShots);
        setSummaryShot(newRecord);

        // Persist ShotAnnotations to Decaid ONLY when Decaid returned a matching live shot ID
        if (isLive && resolvedShotId) {
          decaid.saveShot(newRecord).catch((e) => console.warn("[PantaRhei] Error updating shot in Decaid:", e));
        }

        // Deduct used dose from active bean locally and reconcile BeanBatch.weightRemaining with Decaid
        const shotBean = snapCtx.activeBean;
        const usedDose =
          newRecord.actualDose ||
          newRecord.targetDose ||
          snapCtx.coffeeConfig.dose ||
          shotBean?.targetDose ||
          18.0;
        let nextBeansForBackup = snapCtx.beans;
        if (!isUntrackedOneOff && shotBean && usedDose > 0) {
          const preShotRemaining =
            typeof shotBean.remainingGrams === "number" && Number.isFinite(shotBean.remainingGrams)
              ? shotBean.remainingGrams
              : shotBean.totalGrams || 250;
          const deductedBean = deductBeanDose(shotBean, usedDose, new Date().toISOString(), {
            incrementShotStats: true,
          });
          const baseBeans = loadBeansFromStorage(snapCtx.beans);
          nextBeansForBackup = upsertBeanInList(baseBeans, deductedBean, shotBean.id);
          saveBeansToStorage(nextBeansForBackup);
          setBeans(nextBeansForBackup);
          setActiveBean((prev) => (!prev || prev.id === shotBean.id ? deductedBean : prev));
          setLastShotBean(deductedBean);

          if (isLive) {
            reconcilePostShotBeanWeight(decaid.getBaseUrl(), shotBean, preShotRemaining, usedDose)
              .then((reconciled) => {
                const resolvedSingleDoses =
                  reconciled.singleDosePortions !== undefined
                    ? reconciled.singleDosePortions
                    : deductedBean.singleDosePortions;
                const targetBatchId = reconciled.batchId ?? deductedBean.batchId;
                const syncedBatches =
                  deductedBean.batches && resolvedSingleDoses !== undefined
                    ? deductedBean.batches.map((b) =>
                        targetBatchId && b.id === targetBatchId
                          ? {
                              ...b,
                              extras: {
                                ...(b.extras && typeof b.extras === "object" && !Array.isArray(b.extras)
                                  ? b.extras
                                  : {}),
                                ...(typeof b.singleDosePortions === "number"
                                  ? { singleDosePortions: b.singleDosePortions }
                                  : { singleDosePortions: resolvedSingleDoses }),
                              },
                            }
                          : b
                      )
                    : deductedBean.batches;
                const syncedBean: PantaBean = {
                  ...deductedBean,
                  ...(reconciled.beanId ? { id: reconciled.beanId } : {}),
                  ...(reconciled.batchId ? { batchId: reconciled.batchId } : {}),
                  ...(syncedBatches ? { batches: syncedBatches } : {}),
                  remainingGrams: reconciled.remainingGrams,
                  ...(resolvedSingleDoses !== undefined
                    ? { singleDosePortions: resolvedSingleDoses }
                    : {}),
                };
                setBeans((prev) => {
                  const updated = upsertBeanInList(prev, syncedBean, shotBean.id, deductedBean.id);
                  saveBeansToStorage(updated);
                  return updated;
                });
                setActiveBean((prev) => {
                  if (prev && (prev.id === shotBean.id || prev.id === deductedBean.id)) {
                    if (syncedBean.id !== prev.id) {
                      try {
                        localStorage.setItem("pantarhei_active_bean_id", syncedBean.id);
                      } catch {}
                    }
                    return syncedBean;
                  }
                  return prev;
                });
                setLastShotBean((prev) =>
                  prev && (prev.id === shotBean.id || prev.id === deductedBean.id) ? syncedBean : prev
                );
              })
              .catch(() => {});
          }
        }

        const visCfg = loadVisualizerSettings();
        if (!isUntrackedOneOff && visCfg.autoUpload && visCfg.userToken.trim()) {
          uploadShotToVisualizer(decaid.getBaseUrl(), newRecord, visCfg).catch(() => {});
        }

        try {
          const finalShots = updatedShots.length > 0 ? updatedShots : [newRecord, ...snapCtx.shots];
          const autoEnvelope = buildBackupEnvelope({
            type: "full",
            settings: assembleBackupSettingsPayload({
              theme: snapCtx.theme,
              pngCardConfig: snapCtx.pngCardConfig,
              headerConfig: snapCtx.headerConfig,
              clockPaletteId: snapCtx.clockPaletteId,
              fluidEnabled: snapCtx.fluidEnabled,
              screensaverConfig: snapCtx.screensaverConfig,
              cockpitConfigs: {
                coffee: snapCtx.coffeeConfig,
                steam: snapCtx.steamConfig,
                water: snapCtx.waterConfig,
                maintenance: snapCtx.maintenanceConfig,
              },
              scaleConfig: {
                autoTareShot: true,
                autoTareCup: false,
              },
              deviceConfig: {
                host: decaid.getHost(),
                port: decaid.getPort(),
                dontShowStartupModal: localStorage.getItem("pantarhei_dont_show_startup_connect") === "true",
              },
              equipmentInventory: snapCtx.equipmentInventory,
              activeEquipment: snapCtx.activeEquipment,
              machineMaintenanceConfig: snapCtx.machineMaintenanceConfig,
              baristaStartupPolicy,
              drinkWorkflows,
              steamTimerPresets,
              drinkCombos,
              soundPrefs,
              refAlertConfig,
              pinnedRefRegistry,
              barDisplayPrefs,
              stopPredictionStore,
              simplicityMode: isSimplicityMode,
              simplicityPresets,
              grindMemory,
              settingsBundle: collectLocalSettingsBundle(),
              visualizerConfig: visCfg,
              dyeConfig: loadDYESettings(),
            }),
            profiles: loadCustomProfilesFromStorage(),
            beans: nextBeansForBackup,
            shots: finalShots,
            baristas: snapCtx.baristas,
            customers: snapCtx.customers,
          });
          saveAutoBackup(autoEnvelope);
        } catch {}

        setSummaryAutoCloseEnabled(true);
        setShowSummaryModal(true);
      };

      finalizeShot().catch(() => {});
    }
    if (isExtracting) {
      pendingVoiceTxRef.current = null;
    }
    wasExtractingRef.current = isExtracting;
  }, [isExtracting]);

  // Track active->idle transitions for Multi-Step Drink Workflows & Steam History refresh
  const prevDrinkMachineActiveRef = useRef<{
    active: boolean;
    kind: string;
    sawSteam: boolean;
  }>({
    active: false,
    kind: "idle",
    sawSteam: false,
  });
  useEffect(() => {
    const prev = prevDrinkMachineActiveRef.current;
    const curKind = machineActivity.kind || machine.state || "idle";
    if (prev.active && !isMachineActive) {
      if (curKind !== "error") {
        setActiveDrinkRun((cur) => {
          if (!cur || cur.completedAt !== undefined) return cur;
          const curStage = cur.stages[cur.currentStageIndex];
          const curStatus = cur.stageStatuses[cur.currentStageIndex];
          if (!curStage || curStatus !== "running") return cur;
          const kindMatchesStage =
            (curStage.type === "espresso" && prev.kind === "espresso") ||
            (curStage.type === "steam" && (prev.kind === "steam" || prev.kind === "steamRinse")) ||
            (curStage.type === "hotWater" && (prev.kind === "water" || prev.kind === "hotWater")) ||
            (curStage.type === "flush" && (prev.kind === "rinse" || prev.kind === "flush"));
          return kindMatchesStage ? markStageFinished(cur) : cur;
        });
      }
      if (prev.sawSteam || prev.kind === "steam" || prev.kind === "steamRinse") {
        void decaid.fetchRecentSteams(5).then((rows) => {
          if (Array.isArray(rows)) setRecentSteams(rows);
        });
      }
    }
    prevDrinkMachineActiveRef.current = {
      active: isMachineActive,
      kind: curKind,
      sawSteam: isMachineActive
        ? prev.sawSteam || curKind === "steam" || curKind === "steamRinse"
        : false,
    };
  }, [isMachineActive, machineActivity.kind, machine.state]);

  useEffect(() => {
    if (machineStatus === "connected") {
      void decaid.fetchRecentSteams(5).then((rows) => {
        if (Array.isArray(rows)) setRecentSteams(rows);
      });
    }
  }, [machineStatus]);

  // Auto-load cleaning profile on tablet when group head cleaning is overdue
  useEffect(() => {
    if (
      maintenanceStatus.isCleaningDue &&
      machineMaintenanceConfig.autoLoadCleaningProfileWhenDue !== false &&
      !cleaningSnoozedThisSession &&
      !isExtracting &&
      !isCleaningProfileActive &&
      allAvailableProfiles.length > 0
    ) {
      handleLoadCleaningProfile();
    }
  }, [
    maintenanceStatus.isCleaningDue,
    machineMaintenanceConfig.autoLoadCleaningProfileWhenDue,
    cleaningSnoozedThisSession,
    isExtracting,
    isCleaningProfileActive,
    allAvailableProfiles.length,
    handleLoadCleaningProfile,
  ]);

  // Smart Steam Auto Mode context (heats steam when a milk workflow or customer milk preference is active)
  const hasMilkContext = useMemo(() => {
    if (activeDrinkRun && !activeDrinkRun.completedAt) {
      const wf = drinkWorkflows.find((w) => w.id === activeDrinkRun.workflowId);
      if (wf?.stages?.some((s) => s.type === "steam")) return true;
    }
    if (activeCustomer?.milkPreference && activeCustomer.milkPreference !== "none") {
      return true;
    }
    return false;
  }, [activeDrinkRun, drinkWorkflows, activeCustomer]);
  hasMilkContextRef.current = hasMilkContext;

  const bagShortcuts = useMemo(
    () => selectBagShortcuts(beans, activeBean?.id, barDisplayPrefs.bagShortcutsMode, MAX_BAG_SHORTCUT_PILLS),
    [beans, activeBean?.id, barDisplayPrefs.bagShortcutsMode]
  );

  const activeGoldenShot = useMemo(
    () =>
      findGoldenShot(shots, {
        beanId: activeBean?.id,
        beanName: activeBean?.name,
        profileTitle: activeProfileTitle,
      }),
    [shots, activeBean?.id, activeBean?.name, activeProfileTitle]
  );

  const handleQuickSelectBean = useCallback(
    (selectedBean: PantaBean) => {
      setActiveBean(selectedBean);
      try {
        localStorage.setItem("pantarhei_active_bean_id", selectedBean.id);
      } catch {}
      const nextDose = selectedBean.targetDose || coffeeConfig.dose;
      const nextYield = selectedBean.targetYield || coffeeConfig.targetYield;
      const matchedProf = selectedBean.preferredProfileId
        ? allAvailableProfiles.find(
            (p) =>
              p.id === selectedBean.preferredProfileId ||
              p.title.toLowerCase() === selectedBean.preferredProfileId?.toLowerCase()
          )
        : undefined;
      const nextProfTitle = matchedProf?.title || activeProfileTitle;
      if (matchedProf) {
        setActiveProfileTitle(matchedProf.title);
        setActiveProfile(matchedProf);
        setRecentProfileUsage(recordRecentProfileUsage(matchedProf.title));
      }
      const nextCoffeeCfg = {
        ...coffeeConfig,
        beanId: selectedBean.id,
        dose: nextDose,
        targetYield: nextYield,
        ratioText: nextDose > 0 ? `1:${(nextYield / nextDose).toFixed(1)}` : coffeeConfig.ratioText,
        ...(matchedProf ? { profileId: matchedProf.id } : {}),
      };
      setCoffeeConfig(nextCoffeeCfg);
      persistCoffeeConfig(nextCoffeeCfg);
      const recalled = recallGrindMemory(grindMemory, {
        beanBatchId: selectedBean.batchId,
        beanId: selectedBean.id,
        beanName: selectedBean.name,
        profileTitle: nextProfTitle,
        grinderId: matchedDecaidGrinder?.id,
        grinderModel: activeEquipment?.grinder,
      });
      if (recalled?.setting) {
        setActiveGrindSetting(recalled.setting);
        setRecalledGrindEntry(recalled);
      } else if (selectedBean.targetGrind) {
        setActiveGrindSetting(selectedBean.targetGrind);
      }
      const targetProf = matchedProf || activeProfile;
      if (targetProf) {
        void decaid.selectProfile(targetProf, {
          dose: nextDose,
          targetYield: nextYield,
          coffeeName: selectedBean.name,
          coffeeRoaster: selectedBean.roaster,
          beanBatchId: selectedBean.batchId,
          beanId: selectedBean.id,
          grinderModel: activeEquipment?.grinder,
          grinderBurrs: activeEquipment?.burrs,
          grinderSetting: recalled?.setting || selectedBean.targetGrind,
          basketName: activeEquipment?.basket,
          equipment: activeEquipment,
          steamConfig,
        });
      }
      setUlNotice(`Switched to ${selectedBean.name} (${nextDose.toFixed(1)}g → ${nextYield.toFixed(1)}g)`);
    },
    [
      coffeeConfig.dose,
      coffeeConfig.targetYield,
      allAvailableProfiles,
      activeProfileTitle,
      activeProfile,
      grindMemory,
      matchedDecaidGrinder?.id,
      activeEquipment,
      steamConfig,
    ]
  );

  // Sync Smart Steam heater mode + read Decaid gatewayMode + manage Declarative Plugin Surfaces
  useEffect(() => {
    const effEnabled = resolveEffectiveSteamHeaterEnabled(steamConfig, hasMilkContext);
    const targetSteam = effEnabled && steamConfig.temperature >= 135 ? steamConfig.temperature : 0;
    const targetGroup = Number(activeProfile?.target_temperature || activeProfile?.steps?.[0]?.temperature || 93.0);
    if (machineStatus === "simulator") {
      simulator.setTargetTemperatures(targetGroup, targetSteam);
    }
  }, [steamConfig.heaterMode, steamConfig.heaterEnabled, steamConfig.temperature, hasMilkContext, activeProfile, machineStatus]);

  useEffect(() => {
    if (machineStatus !== "connected") {
      setGatewayMode(null);
      pluginSurfaceManager.stop();
      return;
    }
    void decaid.fetchDecaidSettings().then((s) => {
      if (s && (s.gatewayMode === "disabled" || s.gatewayMode === "full" || s.gatewayMode === "tracking")) {
        setGatewayMode(s.gatewayMode);
      }
    });
    if (barDisplayPrefs.pluginSurfacesEnabled) {
      const unsub = pluginSurfaceManager.subscribe(setPluginSurfaces);
      pluginSurfaceManager.start(decaid.getBaseUrl());
      return () => {
        unsub();
        pluginSurfaceManager.stop();
      };
    } else {
      pluginSurfaceManager.stop();
      setPluginSurfaces([]);
    }
  }, [machineStatus, barDisplayPrefs.pluginSurfacesEnabled]);

  const handlePluginSurfaceAction = useCallback(
    (surface: PluginSurfaceItem) => {
      const act = surface.action;
      if (!act) return;
      if (act.type === "open") {
        if (act.view === "beans" || act.view === "profiles" || act.view === "history" || act.view === "equipment" || act.view === "graph") {
          setMainPaneView(act.view);
        } else if (act.view === "settings") {
          handleOpenSettingsWithTab("plugins");
        } else if (act.view === "madball-doser") {
          setMadballInitialTab("dosing");
          setIsMadballDoserOpen(true);
        }
      } else if (act.type === "set" && act.field) {
        if (act.field === "dose" && typeof act.value === "number") {
          handleCoffeeConfigChange({ ...coffeeConfig, dose: Math.max(10, Math.min(26, act.value)) });
        } else if (act.field === "targetYield" && typeof act.value === "number") {
          handleCoffeeConfigChange({ ...coffeeConfig, targetYield: Math.max(15, Math.min(100, act.value)) });
        } else if (act.field === "grinderSetting" && (typeof act.value === "string" || typeof act.value === "number")) {
          handleGrindSettingChange(String(act.value));
        }
      } else if (act.type === "step" && act.field && typeof act.delta === "number") {
        if (act.field === "dose") {
          handleCoffeeConfigChange({ ...coffeeConfig, dose: Math.max(10, Math.min(26, Math.round((coffeeConfig.dose + act.delta) * 10) / 10)) });
        } else if (act.field === "targetYield") {
          handleCoffeeConfigChange({ ...coffeeConfig, targetYield: Math.max(15, Math.min(100, Math.round((coffeeConfig.targetYield + act.delta) * 10) / 10)) });
        }
      }
    },
    [coffeeConfig, handleCoffeeConfigChange, handleGrindSettingChange]
  );

  // Audio cue on machine-ready transition & low-water / cleaning alerts
  const prevWarmingRef = useRef(isWarmingUp);
  useEffect(() => {
    if (prevWarmingRef.current && !isWarmingUp && !isExtracting) {
      playBarCue("machine_ready", effectiveSoundPrefs.enabled);
    }
    prevWarmingRef.current = isWarmingUp;
  }, [isWarmingUp, isExtracting, effectiveSoundPrefs.enabled]);

  useEffect(() => {
    if (maintenanceStatus.isCleaningDue) {
      playBarCue("cleaning_due", effectiveSoundPrefs.enabled);
    }
  }, [maintenanceStatus.isCleaningDue, effectiveSoundPrefs.enabled]);

  // Action Triggers
  const handleTriggerFlush = async (overrideDurationSeconds?: number) => {
    setUlNotice(null);
    const dur =
      typeof overrideDurationSeconds === "number" && Number.isFinite(overrideDurationSeconds)
        ? overrideDurationSeconds
        : maintenanceConfig.flushDurationSeconds;
    const res = await decaid.startFlush(dur);
    if (res && !res.ok) {
      setUlNotice(
        res.error ||
          (res.ulRestricted
            ? "UL Safety Mode Active: Please tap the Group Head Controller to flush."
            : "Flush command failed — check DE1 connection and try again.")
      );
    }
  };

  const handleStartDescale = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    setUlNotice(null);
    const res = await decaid.startDescale();
    if (!res.ok) {
      setUlNotice(res.error || "Descale command failed — check DE1 connection.");
    }
    return res;
  }, []);

  const handleStartAirPurge = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    setUlNotice(null);
    const res = await decaid.startAirPurge();
    if (!res.ok) {
      setUlNotice(res.error || "Transport Mode failed — check DE1 connection.");
    }
    return res;
  }, []);

  const handleStopMachine = useCallback(async (): Promise<boolean> => {
    return decaid.stop();
  }, []);

  const handleStartAction = async (options?: { bypassScaleWarning?: boolean }) => {
    setUlNotice(null);
    const effectiveTab: CockpitTabId = isSimplicityMode ? "coffee" : activeTab;
    if (effectiveTab === "coffee") {
      if (isWarmingUp) {
        setUlNotice(
          `Group head is warming up (${machine.groupTemperature.toFixed(1)}°C / ${machine.targetGroupTemp.toFixed(1)}°C). Extraction is disabled until target temperature is reached.`
        );
        return;
      }
      if (
        !options?.bypassScaleWarning &&
        shouldShowPreShotScaleWarning({
          activeTab: effectiveTab,
          isLiveConnected: decaid.isLiveConnected(),
          scaleStatus,
          targetYield: coffeeConfig.targetYield,
        })
      ) {
        setScalePreShotWarning({
          targetYield: coffeeConfig.targetYield,
          profileTitle: activeProfileTitle,
          isReconnecting: false,
        });
        return;
      }
      telemetryHistoryRef.current = [];
      setTelemetryHistory([]);
      setShotStartTime(Date.now());
      const res = await decaid.startEspresso(coffeeConfig.targetYield, activeProfile || undefined);
      if (res && !res.ok && res.error) {
        setUlNotice(res.error);
      }
    } else if (effectiveTab === "steam") {
      const res = await decaid.startSteam();
      if (res && res.ulRestricted) {
        setUlNotice(res.error || "UL Safety Mode Active: Please flip the steam switch on your DE1.");
      }
    } else if (effectiveTab === "water") {
      const res = await decaid.startWater();
      if (res && res.ulRestricted) {
        setUlNotice(res.error || "UL Safety Mode Active: Please engage the water tap on your DE1.");
      }
    } else if (effectiveTab === "maintenance") {
      await handleTriggerFlush();
    }
  };

  const handleStopShot = async () => {
    const ok = await decaid.stop();
    if (!ok) {
      setUlNotice("Stop command failed — tap Stop again or press the DE1 Group Head Controller.");
    }
  };

  const handleUpdateShot = (updatedShot: ShotRecord) => {
    const newShotsList = shotsRef.current.map((s) => (s.id === updatedShot.id ? updatedShot : s));
    shotsRef.current = newShotsList;
    setShots(newShotsList);
    saveShotHistoryToStorage(newShotsList);
    setSummaryShot((prev) => (prev && prev.id === updatedShot.id ? updatedShot : prev));

    // Write updated shot to Decaid system-defined history location (triggers DYE2 via events.shots natively)
    decaid.saveShot(updatedShot).catch((e) => console.warn("[PantaRhei] Error updating shot in Decaid system folder:", e));

    // If Visualizer auto-upload is configured, also update
    const visCfg = loadVisualizerSettings();
    if (visCfg.autoUpload && visCfg.userToken.trim()) {
      uploadShotToVisualizer(decaid.getBaseUrl(), updatedShot, visCfg).catch(() => {});
    }

    // Update lastShotSummary if it corresponds to the updated shot
    if (lastShotSummary && (!lastShotSummary.id || lastShotSummary.id === updatedShot.id)) {
      const nextSummary = {
        ...lastShotSummary,
        id: updatedShot.id,
        eyPercentage: updatedShot.ey,
      };
      setLastShotSummary(nextSummary);
      try {
        localStorage.setItem("pantarhei_last_shot_summary", JSON.stringify(nextSummary));
      } catch {}
    }

    // Trigger rolling auto-backup using shared settings serializer
    try {
      const autoEnvelope = buildBackupEnvelope({
        type: "full",
        settings: assembleBackupSettingsPayload({
          theme,
          pngCardConfig,
          headerConfig,
          clockPaletteId,
          fluidEnabled,
          screensaverConfig,
          cockpitConfigs: {
            coffee: coffeeConfig,
            steam: steamConfig,
            water: waterConfig,
            maintenance: maintenanceConfig,
          },
          scaleConfig: {
            autoTareShot: true,
            autoTareCup: false,
          },
          deviceConfig: {
            host: decaid.getHost(),
            port: decaid.getPort(),
            dontShowStartupModal: localStorage.getItem("pantarhei_dont_show_startup_connect") === "true",
          },
          equipmentInventory,
          activeEquipment,
          machineMaintenanceConfig,
          baristaStartupPolicy,
          drinkWorkflows,
          steamTimerPresets,
          drinkCombos,
          soundPrefs,
          refAlertConfig,
          pinnedRefRegistry,
          barDisplayPrefs,
          stopPredictionStore,
          simplicityMode: isSimplicityMode,
          simplicityPresets,
          grindMemory,
          settingsBundle: collectLocalSettingsBundle(),
          visualizerConfig: visCfg,
          dyeConfig: loadDYESettings(),
        }),
        profiles: loadCustomProfilesFromStorage(),
        beans,
        shots: newShotsList.length > 0 ? newShotsList : shots,
        baristas,
        customers,
      });
      saveAutoBackup(autoEnvelope);
    } catch {}
  };

  const handleImportMigratedData = (data: {
    profiles: ProfileItem[];
    shots: ShotRecord[];
    beans?: PantaBean[];
    equipment?: Partial<EquipmentInventory>;
    activeEquipment?: Partial<ActiveEquipmentSelection>;
    latestShot?: ShotRecord;
    latestShotProfileSteps?: ProfileStep[];
    recentProfiles?: RecentProfileEntry[];
    activeBean?: PantaBean;
    activeProfileTitle?: string;
    activeDose?: number;
    activeTargetYield?: number;
    isAutoSync?: boolean;
  }) => {
    let mergedShotsList: ShotRecord[] = shotsRef.current;
    if (data.shots && data.shots.length > 0) {
      mergedShotsList = mergeShots(shotsRef.current, data.shots, "merge_deduplicate");
      shotsRef.current = mergedShotsList;
      setShots(mergedShotsList);
      // Persist compacted shots first to free WebView localStorage space before profiles
      saveShotHistoryToStorage(mergedShotsList);
    }

    if (data.profiles && data.profiles.length > 0) {
      const mergedProfs = mergeProfiles(
        loadCustomProfilesFromStorage(),
        data.profiles,
        "merge_deduplicate"
      );
      saveCustomProfilesToStorage(mergedProfs);
      setProfileLibraryRev((r) => r + 1);
    }

    const shotRecentEntries: RecentProfileEntry[] = (data.shots || [])
      .filter((s) => Boolean(s?.profileTitle))
      .map((s) => ({ title: s.profileTitle, timestamp: s.timestamp || 0 }));
    const incomingRecent = [...(data.recentProfiles || []), ...shotRecentEntries];
    if (incomingRecent.length > 0) {
      setRecentProfileUsage((prev) => {
        const mergedRecent = mergeRecentProfileUsage(prev, incomingRecent);
        saveRecentProfileUsage(mergedRecent);
        return mergedRecent;
      });
    }

    let mergedBeansList: PantaBean[] = loadBeansFromStorage(beans);
    if (data.beans && data.beans.length > 0) {
      mergedBeansList = mergeBeans(mergedBeansList, data.beans, "merge_deduplicate");
      saveBeansToStorage(mergedBeansList);
      setBeans(mergedBeansList);
    }

    if (data.equipment) {
      setEquipmentInventory((prev) => {
        const updated: EquipmentInventory = {
          ...prev,
          grinders: Array.from(new Set([...prev.grinders, ...(data.equipment?.grinders || [])])),
          burrs: Array.from(new Set([...prev.burrs, ...(data.equipment?.burrs || [])])),
          baskets: Array.from(new Set([...prev.baskets, ...(data.equipment?.baskets || [])])),
          scales: Array.from(new Set([...prev.scales, ...(data.equipment?.scales || [])])),
          tampers: Array.from(new Set([...prev.tampers, ...(data.equipment?.tampers || [])])),
          distributors: Array.from(new Set([...prev.distributors, ...(data.equipment?.distributors || [])])),
        };
        saveEquipmentInventory(updated);
        return updated;
      });
      markSetupConfigured("gearConfigured");
    }

    if (data.activeEquipment) {
      setActiveEquipment((prev) => {
        const updated: ActiveEquipmentSelection = {
          ...prev,
          grinder: data.activeEquipment?.grinder || prev.grinder,
          burrs: data.activeEquipment?.burrs || prev.burrs,
          basket: data.activeEquipment?.basket || prev.basket,
          tampers: data.activeEquipment?.tampers && data.activeEquipment.tampers.length > 0 ? data.activeEquipment.tampers : prev.tampers,
          distributors: data.activeEquipment?.distributors && data.activeEquipment.distributors.length > 0 ? data.activeEquipment.distributors : prev.distributors,
        };
        saveActiveEquipment(updated);
        return updated;
      });
      markSetupConfigured("gearConfigured");
    }

    // Cockpit transition from latest shot
    const latest = data.latestShot || (data.shots && data.shots.length > 0 ? data.shots[0] : mergedShotsList[0]);
    if (latest) {
      // 1. Telemetry points for the middle pane extraction graph
      if (latest.telemetry && latest.telemetry.length > 0) {
        setCompletedShotHistory(latest.telemetry);
        try {
          localStorage.setItem("pantarhei_last_shot_history", JSON.stringify(latest.telemetry));
        } catch {}
      }

      // 2. Post-shot summary pill
      const summary = {
        id: latest.id,
        extractionTime: latest.durationSeconds,
        yieldGrams: latest.actualYield,
        peakPressure: latest.peakPressure,
        eyPercentage: latest.ey,
        dose: latest.actualDose,
        avgFlow: latest.avgFlow,
      };
      setLastShotSummary(summary);
      try {
        localStorage.setItem("pantarhei_last_shot_summary", JSON.stringify(summary));
      } catch {}

      // 3. Active bean & last shot bean (always prefer merged record so local weight is preserved)
      const allAvailableBeans = mergedBeansList.length > 0 ? mergedBeansList : data.beans || [];
      const targetBean =
        (data.activeBean &&
          allAvailableBeans.find(
            (b) =>
              b.id === data.activeBean!.id ||
              (data.activeBean!.batchId && b.batchId === data.activeBean!.batchId) ||
              normalizeBeanKey(b) === normalizeBeanKey(data.activeBean!)
          )) ||
        allAvailableBeans.find((b) => b.id === latest.beanId || b.name === latest.beanName) ||
        data.activeBean ||
        (allAvailableBeans.length > 0 ? allAvailableBeans[0] : undefined);

      if (targetBean) {
        setActiveBean(targetBean);
        setLastShotBean(targetBean);
        try {
          localStorage.setItem("pantarhei_active_bean_id", targetBean.id);
        } catch {}
      }

      // 4. Active profile & last shot profile
      const profTitle = data.activeProfileTitle || latest.profileTitle;
      const syncedPool = [...(data.profiles || []), ...loadCustomProfilesFromStorage()];
      const matchedProf = profTitle
        ? syncedPool.find((p) => p.title.trim().toLowerCase() === profTitle.trim().toLowerCase())
        : undefined;
      if (profTitle) {
        setActiveProfileTitle(profTitle);
        setLastShotProfileTitle(profTitle);
        if (matchedProf) {
          setActiveProfile(matchedProf);
        }
        try {
          localStorage.setItem("pantarhei_active_profile_title", profTitle);
        } catch {}
      }
      if (data.latestShotProfileSteps && data.latestShotProfileSteps.length > 0) {
        setLastShotProfileSteps(data.latestShotProfileSteps);
      } else if (matchedProf?.steps && matchedProf.steps.length > 0) {
        setLastShotProfileSteps(matchedProf.steps);
      }

      // 5. Active dose & target yield for Cockpit
      // Never clobber persisted user dose/targetYield during background startup auto-sync!
      const savedLocal = readSavedLocalCoffeeConfig();
      if (!(data.isAutoSync && (hasPersistedCoffeeConfigRef.current || savedLocal !== null))) {
        const dose = data.activeDose || latest.actualDose || latest.targetDose || 18.0;
        const targetYield = data.activeTargetYield || latest.actualYield || latest.targetYield || 36.0;
        const ratio = dose > 0 ? Math.round((targetYield / dose) * 10) / 10 : 2.0;

        setCoffeeConfig((prev) => {
          const updated = {
            ...prev,
            dose,
            targetYield,
            ratioText: `1:${ratio}`,
            profileId: latest.profileId || latest.profileTitle || prev.profileId,
          };
          try {
            localStorage.setItem("pantarhei_coffee_config", JSON.stringify(updated));
          } catch {}
          if (!data.isAutoSync) {
            hasPersistedCoffeeConfigRef.current = true;
            void decaidStore.set("coffee_config", updated, {
              legacyLocalKey: "pantarhei_coffee_config",
            });
          }
          return updated;
        });
      }
    }
  };

  const availableCoffeeSummary = useMemo(() => computeAvailableCoffeeSummary(beans), [beans]);
  const hydratedConsumptionRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!decaid.isLiveConnected()) return;
    let cancelled = false;
    const baseUrl = decaid.getBaseUrl();

    const targets: PantaBean[] = [];
    if (activeBean && !hydratedConsumptionRef.current.has(activeBean.id)) {
      targets.push(activeBean);
    }
    if (mainPaneView === "beans") {
      for (const b of beans) {
        if ((b.remainingGrams || 0) > 0 && !hydratedConsumptionRef.current.has(b.id) && !targets.some((t) => t.id === b.id)) {
          targets.push(b);
          if (targets.length >= 10) break;
        }
      }
    }
    if (targets.length === 0) return;

    const hydrate = async () => {
      for (const target of targets) {
        if (cancelled) return;
        const stats = await fetchDecaidBeanConsumption(baseUrl, target);
        hydratedConsumptionRef.current.add(target.id);
        if (cancelled || !stats) continue;

        const applyStats = (b: PantaBean): PantaBean => ({
          ...b,
          lifetimeShotCount: Math.max(b.lifetimeShotCount ?? 0, stats.shotCount),
          lifetimeConsumedGrams: Math.max(b.lifetimeConsumedGrams ?? 0, stats.consumedGrams),
        });

        setBeans((prev) => {
          let changed = false;
          const next = prev.map((b) => {
            if (b.id !== target.id) return b;
            const updated = applyStats(b);
            if (
              updated.lifetimeShotCount !== b.lifetimeShotCount ||
              updated.lifetimeConsumedGrams !== b.lifetimeConsumedGrams
            ) {
              changed = true;
            }
            return updated;
          });
          if (changed) saveBeansToStorage(next);
          return changed ? next : prev;
        });
        setActiveBean((prev) => (prev && prev.id === target.id ? applyStats(prev) : prev));
        setLastShotBean((prev) => (prev && prev.id === target.id ? applyStats(prev) : prev));
      }
    };

    hydrate().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeBean?.id, mainPaneView, beans.length]);

  const handleAddNewBag = useCallback(
    (targetBean: PantaBean, bagParams: NewBagFormPayload) => {
      const baseUpdated = addBagToBean(targetBean, bagParams);
      const updated =
        bagParams.recommendedRestDays != null
          ? { ...baseUpdated, recommendedRestDays: bagParams.recommendedRestDays }
          : baseUpdated;
      const addedLocalBatchId = updated.batches?.[updated.batches.length - 1]?.id;

      setBeans((prev) => {
        const next = upsertBeanInList(prev, updated, targetBean.id);
        saveBeansToStorage(next);
        return next;
      });
      setActiveBean((prev) => (prev && prev.id === targetBean.id ? updated : prev));
      setLastShotBean((prev) => (prev && prev.id === targetBean.id ? updated : prev));

      if (decaid.isLiveConnected()) {
        addNewBagBatchToDecaid(decaid.getBaseUrl(), targetBean, {
          weight: bagParams.weight,
          remainingGrams: bagParams.remainingGrams,
          singleDosePortions: bagParams.singleDosePortions,
          roastDate: bagParams.roastDate,
          roastProfile: targetBean.roastProfile,
          scaScore: bagParams.scaScore,
          isFrozen: bagParams.isFrozen,
          frozenDate: bagParams.frozenDate,
        })
          .then((res) => {
            if (!res) return;
            const reconcileBagIds = (b: PantaBean): PantaBean => {
              const nextBatches = (b.batches || []).map((batch) => {
                if (addedLocalBatchId && batch.id === addedLocalBatchId && res.batchId) {
                  return { ...batch, id: res.batchId };
                }
                if (res.archivedOldBatchId && batch.id === res.archivedOldBatchId) {
                  return { ...batch, archived: true, weightRemaining: 0 };
                }
                return batch;
              });
              const activePrimary =
                b.batchId === addedLocalBatchId && res.batchId ? res.batchId : b.batchId || res.batchId;
              return {
                ...b,
                id: res.beanId || b.id,
                batchId: activePrimary,
                batches: nextBatches,
              };
            };

            setBeans((prev) => {
              const target =
                prev.find((b) => b.id === updated.id || b.id === res.beanId) || updated;
              const reconciled = reconcileBagIds(target);
              const next = upsertBeanInList(prev, reconciled, updated.id, targetBean.id);
              saveBeansToStorage(next);
              return next;
            });
            setActiveBean((prev) => {
              if (prev && (prev.id === updated.id || prev.id === res.beanId)) {
                const reconciled = reconcileBagIds(prev);
                if (reconciled.id !== prev.id) {
                  try {
                    localStorage.setItem("pantarhei_active_bean_id", reconciled.id);
                  } catch {}
                }
                return reconciled;
              }
              return prev;
            });
            setLastShotBean((prev) =>
              prev && (prev.id === updated.id || prev.id === res.beanId) ? reconcileBagIds(prev) : prev
            );
          })
          .catch(() => {});
      }
    },
    []
  );

  // Automated Gateway Sync on Startup: Automatically queries Decaid Gateway for real shots,
  // beans, equipment, active workflow & profiles even when a machine has 0 shots yet, and
  // injects PantaRhei's bundled signature profiles to Decaid's shared /api/v1/profiles library.
  useEffect(() => {
    let isMounted = true;
    const runAutoSync = async () => {
      try {
        const baseUrl = decaid.getBaseUrl();
        const data = await syncFromDecaidGateway(baseUrl, 100);
        if (!isMounted || !data) return;

        void runBundledProfileSeed();

        const { hasData, realShots } = hasGatewaySyncPayload(data);
        if (hasData) {
          console.log(
            `[PantaRhei] Auto-synced ${realShots.length} shots, ${data.profiles.length} profiles & ${data.beans.length} beans from Decaid Gateway (${baseUrl}).`
          );
          handleImportMigratedData({
            profiles: data.profiles,
            shots: realShots,
            beans: data.beans,
            equipment: data.equipment,
            activeEquipment: data.activeEquipment,
            latestShot: realShots.length > 0 ? data.latestShot || realShots[0] : undefined,
            latestShotProfileSteps: data.latestShotProfileSteps,
            recentProfiles: data.recentProfiles,
            activeBean: data.activeBean,
            activeProfileTitle: data.activeProfileTitle,
            activeDose: data.activeDose,
            activeTargetYield: data.activeTargetYield,
            isAutoSync: true,
          });
        }
      } catch (err) {
        // Decaid Gateway might be in simulator mode or not yet reachable
        console.log("[PantaRhei] Gateway auto-sync standby:", err);
      }
    };

    const timer = setTimeout(runAutoSync, 600);
    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, []);

  // Sync PantaRhei UI preferences with Decaid KV Store (/api/v1/store/pantarhei/*)
  const kvHydratedRef = useRef(false);
  useEffect(() => {
    if (!decaid.isGatewayReachable() || kvHydratedRef.current) return;
    let cancelled = false;

    const hydrateKvStore = async () => {
      const snap = await decaidStore.loadNamespaceSnapshot();
      if (cancelled || snap.status !== "ok") return;
      kvHydratedRef.current = true;
      const remote = snap.data;

      if (remote[SETUP_PROGRESS_STORE_KEY] && typeof remote[SETUP_PROGRESS_STORE_KEY] === "object") {
        setSetupProgress((prev) => {
          const merged = mergeInitialSetupProgress(
            prev,
            remote[SETUP_PROGRESS_STORE_KEY] as Partial<InitialSetupProgress>
          );
          if (
            merged.gearConfigured !== prev.gearConfigured ||
            merged.maintenanceConfigured !== prev.maintenanceConfigured
          ) {
            saveInitialSetupProgress(merged);
          }
          return merged;
        });
      }

      if (remote[THEME_STORE_KEY] === "light" || remote[THEME_STORE_KEY] === "dark") {
        const nextTheme = normalizeAppTheme(remote[THEME_STORE_KEY]);
        setTheme(nextTheme);
        saveAppTheme(nextTheme);
        applyThemeToDocument(nextTheme);
        decaidStore.setLocal(THEME_STORE_KEY, nextTheme, THEME_STORAGE_KEY);
      } else {
        void decaidStore.set(THEME_STORE_KEY, theme, { legacyLocalKey: THEME_STORAGE_KEY });
      }

      if (remote.header_config && typeof remote.header_config === "object") {
        const nextHeader = { ...headerConfig, ...(remote.header_config as Partial<CafeHeaderConfig>) };
        setHeaderConfig(nextHeader);
        decaidStore.setLocal("header_config", nextHeader, "pantarhei_header_config");
      } else {
        void decaidStore.set("header_config", headerConfig, { legacyLocalKey: "pantarhei_header_config" });
      }

      if (typeof remote.clock_palette === "string" && remote.clock_palette.trim()) {
        setClockPaletteId(remote.clock_palette);
        decaidStore.setLocal("clock_palette", remote.clock_palette, "pantarhei_clock_palette");
      } else {
        void decaidStore.set("clock_palette", clockPaletteId, { legacyLocalKey: "pantarhei_clock_palette" });
      }

      if (typeof remote.fluid_enabled === "boolean") {
        setFluidEnabled(remote.fluid_enabled);
        decaidStore.setLocal("fluid_enabled", remote.fluid_enabled, "pantarhei_fluid_enabled");
      } else {
        void decaidStore.set("fluid_enabled", fluidEnabled, { legacyLocalKey: "pantarhei_fluid_enabled" });
      }

      if (typeof remote.simplicity_mode === "boolean") {
        setIsSimplicityMode(remote.simplicity_mode);
        setIsLeftPaneCollapsed(remote.simplicity_mode);
        saveSimplicityMode(remote.simplicity_mode);
        decaidStore.setLocal("simplicity_mode", remote.simplicity_mode);
      } else {
        void decaidStore.set("simplicity_mode", isSimplicityMode);
      }

      if (Array.isArray(remote.simplicity_presets) && remote.simplicity_presets.length === 4) {
        const remotePresets = remote.simplicity_presets as SimplicityPresetSlots;
        setSimplicityPresets(remotePresets);
        saveSimplicityPresets(remotePresets);
        decaidStore.setLocal("simplicity_presets", remotePresets);
      } else {
        void decaidStore.set("simplicity_presets", simplicityPresets);
      }

      {
        const localBaristas = loadBaristasFromStorage();
        const remoteBaristasRaw = Array.isArray(remote[BARISTAS_STORE_KEY])
          ? (remote[BARISTAS_STORE_KEY] as BaristaAccount[])
          : [];
        if (remoteBaristasRaw.length > 0) {
          const mergedBaristas = ensureSingleAdminBarista(
            mergeBaristasList(localBaristas, remoteBaristasRaw, "merge_deduplicate")
          );
          setBaristas(mergedBaristas);
          saveBaristasToStorage(mergedBaristas);
          decaidStore.setLocal(BARISTAS_STORE_KEY, mergedBaristas, BARISTAS_STORAGE_KEY);
          if (mergedBaristas.length > remoteBaristasRaw.length) {
            void decaidStore.set(BARISTAS_STORE_KEY, mergedBaristas, {
              legacyLocalKey: BARISTAS_STORAGE_KEY,
            });
          }
        } else if (localBaristas.length > 0) {
          void decaidStore.set(BARISTAS_STORE_KEY, localBaristas, {
            legacyLocalKey: BARISTAS_STORAGE_KEY,
          });
        }
      }

      if (typeof remote[ACTIVE_BARISTA_STORE_KEY] === "string" && remote[ACTIVE_BARISTA_STORE_KEY]) {
        setActiveBaristaId(remote[ACTIVE_BARISTA_STORE_KEY]);
        saveActiveBaristaIdToStorage(remote[ACTIVE_BARISTA_STORE_KEY]);
      } else if (activeBaristaId) {
        void decaidStore.set(ACTIVE_BARISTA_STORE_KEY, activeBaristaId, {
          legacyLocalKey: ACTIVE_BARISTA_STORAGE_KEY,
        });
      }

      if (remote[SOUND_PREFS_STORE_KEY] && typeof remote[SOUND_PREFS_STORE_KEY] === "object") {
        const sp = normalizeSoundPreferences(remote[SOUND_PREFS_STORE_KEY] as Partial<SoundPreferences>);
        setSoundPrefs(sp);
        saveSoundPreferences(sp);
      } else {
        void decaidStore.set(SOUND_PREFS_STORE_KEY, soundPrefs);
      }
      if (remote[REF_ALERT_CONFIG_STORE_KEY] && typeof remote[REF_ALERT_CONFIG_STORE_KEY] === "object") {
        const rc = normalizeRefAlertConfig(remote[REF_ALERT_CONFIG_STORE_KEY] as Partial<ReferenceAlertConfig>);
        setRefAlertConfig(rc);
        try { localStorage.setItem("pantarhei_ref_alert_config_v1", JSON.stringify(rc)); } catch {}
      } else {
        void decaidStore.set(REF_ALERT_CONFIG_STORE_KEY, refAlertConfig);
      }
      if (remote[REF_PINNED_REGISTRY_STORE_KEY] && typeof remote[REF_PINNED_REGISTRY_STORE_KEY] === "object") {
        const pr = normalizePinnedRefRegistry(remote[REF_PINNED_REGISTRY_STORE_KEY]);
        setPinnedRefRegistry(pr);
        try { localStorage.setItem("pantarhei_ref_pinned_shots_v1", JSON.stringify(pr)); } catch {}
      } else {
        void decaidStore.set(REF_PINNED_REGISTRY_STORE_KEY, pinnedRefRegistry);
      }
      if (remote[BARISTA_STARTUP_STORE_KEY] && typeof remote[BARISTA_STARTUP_STORE_KEY] === "object") {
        const pol = remote[BARISTA_STARTUP_STORE_KEY] as BaristaStartupPolicy;
        setBaristaStartupPolicy(pol);
        saveBaristaStartupPolicy(pol);
        if (pol.mode === "fixed" && pol.fixedBaristaId) {
          const latestBaristas = loadBaristasFromStorage();
          if (latestBaristas.some((b) => b.id === pol.fixedBaristaId)) {
            setActiveBaristaId(pol.fixedBaristaId);
            saveActiveBaristaIdToStorage(pol.fixedBaristaId);
          }
        }
      } else {
        void decaidStore.set(BARISTA_STARTUP_STORE_KEY, baristaStartupPolicy, {
          legacyLocalKey: BARISTA_STARTUP_STORAGE_KEY,
        });
      }

      {
        const localCustomers = loadCustomersFromStorage();
        const remoteCustomersRaw = Array.isArray(remote[CUSTOMERS_STORE_KEY])
          ? (remote[CUSTOMERS_STORE_KEY] as CustomerProfile[])
          : [];
        if (remoteCustomersRaw.length > 0) {
          const mergedCustomers = mergeCustomersList(
            localCustomers,
            remoteCustomersRaw,
            "merge_deduplicate"
          );
          setCustomers(mergedCustomers);
          saveCustomersToStorage(mergedCustomers);
          decaidStore.setLocal(CUSTOMERS_STORE_KEY, mergedCustomers, CUSTOMERS_STORAGE_KEY);
          if (mergedCustomers.length > remoteCustomersRaw.length) {
            void decaidStore.set(CUSTOMERS_STORE_KEY, mergedCustomers, {
              legacyLocalKey: CUSTOMERS_STORAGE_KEY,
            });
          }
        } else if (localCustomers.length > 0) {
          void decaidStore.set(CUSTOMERS_STORE_KEY, localCustomers, {
            legacyLocalKey: CUSTOMERS_STORAGE_KEY,
          });
        }
      }

      if (typeof remote[ACTIVE_CUSTOMER_STORE_KEY] === "string" && remote[ACTIVE_CUSTOMER_STORE_KEY]) {
        setActiveCustomerId(remote[ACTIVE_CUSTOMER_STORE_KEY]);
        saveActiveCustomerIdToStorage(remote[ACTIVE_CUSTOMER_STORE_KEY]);
      } else if (activeCustomerId) {
        void decaidStore.set(ACTIVE_CUSTOMER_STORE_KEY, activeCustomerId, {
          legacyLocalKey: ACTIVE_CUSTOMER_STORAGE_KEY,
        });
      }

      if (Array.isArray(remote[DRINK_WORKFLOWS_STORE_KEY]) && remote[DRINK_WORKFLOWS_STORE_KEY].length > 0) {
        const wfs = (remote[DRINK_WORKFLOWS_STORE_KEY] as DrinkWorkflow[]).map(normalizeDrinkWorkflow);
        setDrinkWorkflows(wfs);
        saveDrinkWorkflowsToStorage(wfs);
      } else if (drinkWorkflows.length > 0) {
        void decaidStore.set(DRINK_WORKFLOWS_STORE_KEY, drinkWorkflows);
      }
      if (Array.isArray(remote[STEAM_TIMER_PRESETS_STORE_KEY]) && remote[STEAM_TIMER_PRESETS_STORE_KEY].length > 0) {
        const sps = remote[STEAM_TIMER_PRESETS_STORE_KEY] as SteamTimerPreset[];
        setSteamTimerPresets(sps);
        saveSteamTimerPresetsToStorage(sps);
      } else if (steamTimerPresets.length > 0) {
        void decaidStore.set(STEAM_TIMER_PRESETS_STORE_KEY, steamTimerPresets);
      }
      if (Array.isArray(remote[DRINK_COMBOS_STORE_KEY])) {
        const cbs = remote[DRINK_COMBOS_STORE_KEY] as DrinkCombo[];
        setDrinkCombos(cbs);
        saveDrinkCombosToStorage(cbs);
      } else if (drinkCombos.length > 0) {
        void decaidStore.set(DRINK_COMBOS_STORE_KEY, drinkCombos);
      }
      if (remote[AI_CONFIG_STORE_KEY] && typeof remote[AI_CONFIG_STORE_KEY] === "object") {
        // Merge remote non-secret preferences while strictly keeping geminiApiKey local on tablet
        const localAi = loadAiConfig();
        const mergedAi = saveAiConfig({
          ...localAi,
          ...(remote[AI_CONFIG_STORE_KEY] as Partial<AiConfig>),
          geminiApiKey: localAi.geminiApiKey,
        });
        setAiConfig(mergedAi);
      } else {
        const { geminiApiKey: _gk, ...safeAi } = aiConfig as AiConfig & { geminiApiKey?: string };
        void decaidStore.set(AI_CONFIG_STORE_KEY, safeAi);
      }

      if (remote[PNG_CARD_CONFIG_STORE_KEY] && typeof remote[PNG_CARD_CONFIG_STORE_KEY] === "object") {
        const remotePng = normalizePngCardConfig(remote[PNG_CARD_CONFIG_STORE_KEY] as Partial<PngCardConfig>);
        setPngCardConfig(remotePng);
        savePngCardConfig(remotePng);
      } else {
        void decaidStore.set(PNG_CARD_CONFIG_STORE_KEY, pngCardConfig, {
          legacyLocalKey: PNG_CARD_CONFIG_STORAGE_KEY,
        });
      }

      if (Array.isArray(remote[GRIND_MEMORY_STORE_KEY])) {
        const remoteMem = remote[GRIND_MEMORY_STORE_KEY] as GrindMemoryEntry[];
        setGrindMemory(remoteMem);
        saveGrindMemory(remoteMem);
      } else if (grindMemory.length > 0) {
        void decaidStore.set(GRIND_MEMORY_STORE_KEY, grindMemory);
      }

      if (remote.coffee_config && isValidPersistedCoffeeConfig(remote.coffee_config)) {
        const nextCoffee = { ...coffeeConfig, ...(remote.coffee_config as Partial<CoffeeTabConfig>) };
        hasPersistedCoffeeConfigRef.current = true;
        setCoffeeConfig(nextCoffee);
        decaidStore.setLocal("coffee_config", nextCoffee, "pantarhei_coffee_config");
        if (decaid.isLiveConnected()) {
          void decaid.setWorkflowDoseAndYield({
            targetDoseWeight: nextCoffee.dose,
            targetYield: nextCoffee.targetYield,
          });
        }
      } else {
        void decaidStore.set("coffee_config", coffeeConfig, { legacyLocalKey: "pantarhei_coffee_config" });
      }

      if (remote.steam_config && typeof remote.steam_config === "object") {
        const nextSteam = { ...steamConfig, ...(remote.steam_config as Partial<SteamTabConfig>) };
        setSteamConfig(nextSteam);
        saveSteamConfigToStorage(nextSteam);
      } else {
        void decaidStore.set("steam_config", steamConfig, { legacyLocalKey: "pantarhei_steam_config" });
      }

      if (remote.water_config && typeof remote.water_config === "object") {
        const nextWater = { ...waterConfig, ...(remote.water_config as Partial<WaterTabConfig>) };
        setWaterConfig(nextWater);
        decaidStore.setLocal("water_config", nextWater, "pantarhei_water_config");
      } else {
        void decaidStore.set("water_config", waterConfig, { legacyLocalKey: "pantarhei_water_config" });
      }

      if (remote.cockpit_maintenance_config && typeof remote.cockpit_maintenance_config === "object") {
        const nextMaint = {
          ...maintenanceConfig,
          ...(remote.cockpit_maintenance_config as Partial<MaintenanceTabConfig>),
        };
        setMaintenanceConfig(nextMaint);
        decaidStore.setLocal(
          "cockpit_maintenance_config",
          nextMaint,
          "pantarhei_cockpit_maintenance_config"
        );
      } else {
        void decaidStore.set("cockpit_maintenance_config", maintenanceConfig, {
          legacyLocalKey: "pantarhei_cockpit_maintenance_config",
        });
      }

      if (remote[SETTINGS_BUNDLE_STORE_KEY] && typeof remote[SETTINGS_BUNDLE_STORE_KEY] === "object") {
        const hydrated = applySettingsBundleToLocal(remote[SETTINGS_BUNDLE_STORE_KEY]);
        if (hydrated) {
          if (hydrated.screensaverConfig) {
            setScreensaverConfig(loadScreensaverConfigFromStorage());
          }
          if (hydrated.barDisplayPrefs) {
            const nextBar = loadBarDisplayPrefs();
            setBarDisplayPrefs(nextBar);
            applyUiScalePercent(nextBar.uiScalePercent);
          }
          if (hydrated.machineMaintenanceConfig) {
            setMachineMaintenanceConfig(loadMaintenanceConfig());
          }
          if (hydrated.stopPredictionStore) {
            setStopPredictionStore(loadStopPredictionStore());
          }
          if (hydrated.equipmentInventory) {
            setEquipmentInventory(loadEquipmentInventory());
          }
          if (hydrated.activeEquipment) {
            setActiveEquipment(loadActiveEquipment());
          }
          if (typeof hydrated.madballEnabled === "boolean") {
            setMadballEnabledPref(loadMadballEnabledPref());
          }
          if (hydrated.madballPrefs) {
            setMadballPrefs(loadMadballPrefs());
          }
          if (hydrated.fluidDockConfig) {
            setFluidDockConfig(loadFluidDockConfig());
          }
          if (hydrated.activeSelections?.activeBeanId) {
            const matchedBean = beans.find((b) => b.id === hydrated.activeSelections!.activeBeanId);
            if (matchedBean) setActiveBean(matchedBean);
          }
          if (hydrated.activeSelections?.activeProfileTitle) {
            setActiveProfileTitle(hydrated.activeSelections.activeProfileTitle);
            const matchedProf = allAvailableProfiles.find(
              (p) =>
                p.title.toLowerCase() ===
                hydrated.activeSelections!.activeProfileTitle!.toLowerCase()
            );
            if (matchedProf) setActiveProfile(matchedProf);
          }
        }
      } else {
        void decaidStore.set(SETTINGS_BUNDLE_STORE_KEY, collectLocalSettingsBundle());
      }
    };

    void hydrateKvStore();
    return () => {
      cancelled = true;
    };
  }, [machineStatus, gatewayReachable, kvHydrationNonce]);

  // Flush debounced upgrade-safe settings bundle whenever any local-only setting changes
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onSettingsDirty = () => {
      if (!decaid.isGatewayReachable()) return;
      void decaidStore.set(SETTINGS_BUNDLE_STORE_KEY, collectLocalSettingsBundle());
    };
    window.addEventListener(SETTINGS_DIRTY_EVENT, onSettingsDirty);
    return () => window.removeEventListener(SETTINGS_DIRTY_EVENT, onSettingsDirty);
  }, []);

  // Mobile Companion Relay: polls Decaid KV inbox + listens to cross-tab storage for Simulator testing
  const processedCompanionEventsRef = useRef<Set<string>>(new Set());
  const isProcessingCompanionRef = useRef(false);
  const processCompanionEventRef = useRef<(event: CompanionRelayEvent) => Promise<void>>(async () => {});

  processCompanionEventRef.current = async (event: CompanionRelayEvent) => {
    if (!event?.eventId || processedCompanionEventsRef.current.has(event.eventId)) return;
    if (isProcessingCompanionRef.current) return;
    isProcessingCompanionRef.current = true;
    try {
      // Bound processed event cache to 200 items
      if (processedCompanionEventsRef.current.size >= 200) {
        const oldest = processedCompanionEventsRef.current.values().next().value;
        if (oldest) processedCompanionEventsRef.current.delete(oldest);
      }
      processedCompanionEventsRef.current.add(event.eventId);

      // Clear inbox immediately on claim so reloads or duplicates cannot replay stale events
      await clearCompanionInbox();

      // Reject stale messages older than 2 minutes (when createdAt provided)
      if (typeof event.createdAt === "number" && event.createdAt > 0 && Date.now() - event.createdAt > 120_000) {
        await acknowledgeCompanionEvent({
          eventId: event.eventId,
          status: "rejected",
          message: "Companion command expired — please resend from phone.",
          processedAt: Date.now(),
        });
        return;
      }

      const isKnownDevice =
        Boolean(event.deviceId) &&
        (baristas.some((b) => b.companionDeviceIds.includes(event.deviceId)) ||
          customers.some((c) => c.companionDeviceIds.includes(event.deviceId)));
      const nonceValid = await validateCompanionNonce(event.nonce, decaidStore, {
        allowKnownReturningDevice: isKnownDevice,
      });
      if (!nonceValid) {
        await acknowledgeCompanionEvent({
          eventId: event.eventId,
          status: "rejected",
          message: "Invalid pairing session — re-scan tablet Companion QR.",
          processedAt: Date.now(),
        });
        return;
      }

    if (event.type === "register_barista") {
      const created = createBaristaAccount({
        name: event.payload.name,
        existingBaristas: baristas,
        avatar: event.payload.avatar,
        accentColor: event.payload.accentColor,
        pin: event.payload.pin,
        companionDeviceIds: event.deviceId ? [event.deviceId] : [],
        defaults: {
          defaultProfileTitle: event.payload.defaultProfileTitle,
        },
      });
      const nextList = persistBaristas([...baristas, created]);
      if (!isExtracting) {
        switchActiveBarista(created.id, nextList);
      }
      await acknowledgeCompanionEvent({
        eventId: event.eventId,
        status: "applied",
        message: `Registered barista ${created.name}`,
        entityId: created.id,
        qrToken: created.qrToken,
        name: created.name,
        role: "barista",
        processedAt: Date.now(),
      });
      setUlNotice(`Companion registered barista: ${created.name}`);
      setIsBaristaSwitcherOpen(false);
      setQrScannerState((prev) => ({ ...prev, isOpen: false }));
      return;
    }

    if (event.type === "barista_checkin") {
      const matched =
        baristas.find(
          (b) =>
            (event.payload.baristaId && b.id === event.payload.baristaId) ||
            (event.payload.qrToken && b.qrToken === event.payload.qrToken) ||
            (event.deviceId && b.companionDeviceIds.includes(event.deviceId))
        ) || null;
      if (!matched) {
        await acknowledgeCompanionEvent({
          eventId: event.eventId,
          status: "rejected",
          message: "Barista account not found on this machine.",
          processedAt: Date.now(),
        });
        return;
      }
      const enriched =
        event.deviceId && !matched.companionDeviceIds.includes(event.deviceId)
          ? persistBaristas(
              baristas.map((b) =>
                b.id === matched.id
                  ? { ...b, companionDeviceIds: [...b.companionDeviceIds, event.deviceId] }
                  : b
              )
            )
          : baristas;
      if (!isExtracting) {
        switchActiveBarista(matched.id, enriched);
      }
      await acknowledgeCompanionEvent({
        eventId: event.eventId,
        status: "applied",
        message: `Checked in barista ${matched.name}`,
        entityId: matched.id,
        qrToken: matched.qrToken,
        name: matched.name,
        role: "barista",
        processedAt: Date.now(),
      });
      setIsBaristaSwitcherOpen(false);
      setQrScannerState((prev) => ({ ...prev, isOpen: false }));
      return;
    }

    if (event.type === "register_customer") {
      const created = createCustomerProfile({
        fullName: event.payload.fullName,
        nickname: event.payload.nickname,
        phone: event.payload.phone,
        notes: event.payload.notes,
        defaultDrinkStyle: event.payload.defaultDrinkStyle,
        milkPreference: event.payload.milkPreference,
        companionDeviceIds: event.deviceId ? [event.deviceId] : [],
      });
      persistCustomers([created, ...customers]);
      persistActiveCustomerId(created.id);
      await acknowledgeCompanionEvent({
        eventId: event.eventId,
        status: "applied",
        message: `Checked in ${created.fullName}`,
        entityId: created.id,
        qrToken: created.qrToken,
        name: created.fullName,
        role: "customer",
        processedAt: Date.now(),
      });
      setUlNotice(`Guest checked in via phone: ${created.fullName}`);
      openCustomerSummary(created.id, "registered");
      return;
    }

    if (event.type === "customer_checkin") {
      const matched =
        customers.find(
          (c) =>
            (event.payload.customerId && c.id === event.payload.customerId) ||
            (event.payload.qrToken && c.qrToken === event.payload.qrToken) ||
            (event.deviceId && c.companionDeviceIds.includes(event.deviceId))
        ) || null;
      if (!matched) {
        await acknowledgeCompanionEvent({
          eventId: event.eventId,
          status: "rejected",
          message: "Customer profile not found on this machine.",
          processedAt: Date.now(),
        });
        return;
      }
      if (event.deviceId && !matched.companionDeviceIds.includes(event.deviceId)) {
        persistCustomers(
          customers.map((c) =>
            c.id === matched.id
              ? { ...c, companionDeviceIds: [...c.companionDeviceIds, event.deviceId] }
              : c
          )
        );
      }
      persistActiveCustomerId(matched.id);
      await acknowledgeCompanionEvent({
        eventId: event.eventId,
        status: "applied",
        message: `Now serving ${matched.fullName}`,
        entityId: matched.id,
        qrToken: matched.qrToken,
        name: matched.fullName,
        role: "customer",
        selfCustomer: {
          id: matched.id,
          fullName: matched.fullName,
          phone: matched.phone,
          defaultDrinkStyle: matched.defaultDrinkStyle,
          milkPreference: matched.milkPreference,
          notes: matched.notes,
        },
        processedAt: Date.now(),
      });
      setUlNotice(`Serving guest: ${matched.fullName}`);
      openCustomerSummary(matched.id, "checked_in");
      return;
    }

    if (event.type === "register_person") {
      const personId = generateUUID().replace(/-/g, "").slice(0, 14);
      const roles = event.payload.roles;
      const qrToken =
        roles === "both"
          ? createSharedPersonQrToken(personId)
          : undefined;
      let createdBarista: BaristaAccount | null = null;
      let createdCustomer: CustomerProfile | null = null;
      let nextBaristasList = baristas;

      if (roles === "customer" || roles === "both") {
        createdCustomer = createCustomerProfile({
          fullName: event.payload.name,
          phone: event.payload.phone,
          notes: event.payload.notes,
          defaultDrinkStyle: event.payload.defaultDrinkStyle,
          milkPreference: event.payload.milkPreference,
          personId: roles === "both" ? personId : undefined,
          qrToken,
          companionDeviceIds: event.deviceId ? [event.deviceId] : [],
        });
        persistCustomers([createdCustomer, ...customers]);
        if (
          event.payload.activateAs === "customer" ||
          event.payload.activateAs === "both"
        ) {
          persistActiveCustomerId(createdCustomer.id);
        }
      }

      if (roles === "barista" || roles === "both") {
        createdBarista = createBaristaAccount({
          name: event.payload.name,
          existingBaristas: baristas,
          avatar: event.payload.avatar,
          accentColor: event.payload.accentColor,
          pin: event.payload.pin,
          personId: roles === "both" ? personId : undefined,
          qrToken,
          companionDeviceIds: event.deviceId ? [event.deviceId] : [],
        });
        nextBaristasList = persistBaristas([...baristas, createdBarista]);
        if (
          !isExtractingRef.current &&
          (event.payload.activateAs === "barista" || event.payload.activateAs === "both")
        ) {
          switchActiveBarista(createdBarista.id, nextBaristasList);
        }
      }

      const finalToken =
        qrToken || createdBarista?.qrToken || createdCustomer?.qrToken || `pr:p:${personId}`;
      await acknowledgeCompanionEvent({
        eventId: event.eventId,
        status: "applied",
        message:
          roles === "both"
            ? `Created Shared Barista + Drinker ID for ${event.payload.name}`
            : `Checked in ${event.payload.name}`,
        entityId: createdBarista?.id || createdCustomer?.id || personId,
        baristaId: createdBarista?.id,
        customerId: createdCustomer?.id,
        personId: roles === "both" ? personId : undefined,
        qrToken: finalToken,
        name: event.payload.name,
        role: roles,
        ...(createdCustomer
          ? {
              selfCustomer: {
                id: createdCustomer.id,
                fullName: createdCustomer.fullName,
                phone: createdCustomer.phone,
                defaultDrinkStyle: createdCustomer.defaultDrinkStyle,
                milkPreference: createdCustomer.milkPreference,
                notes: createdCustomer.notes,
              },
            }
          : {}),
        processedAt: Date.now(),
      });
      setUlNotice(`Companion checked in ${event.payload.name}`);
      if (
        createdCustomer &&
        (event.payload.activateAs === "customer" || event.payload.activateAs === "both")
      ) {
        openCustomerSummary(createdCustomer.id, "registered");
      } else {
        setIsBaristaSwitcherOpen(false);
        setIsCustomerDrawerOpen(false);
        setQrScannerState((prev) => ({ ...prev, isOpen: false }));
      }
      return;
    }

    if (event.type === "dual_checkin") {
      const parsed = {
        kind: event.payload.qrToken.startsWith("pr:p:")
          ? ("person" as const)
          : event.payload.qrToken.startsWith("pr:u:")
          ? ("barista" as const)
          : ("customer" as const),
        token: event.payload.qrToken,
        idPart: event.payload.qrToken.slice(5),
        raw: event.payload.qrToken,
      };
      const resolved = resolveIdentityFromQr(parsed, baristas, customers, "any");
      if (!resolved || (!resolved.barista && !resolved.customer)) {
        await acknowledgeCompanionEvent({
          eventId: event.eventId,
          status: "rejected",
          message: "Shared identity not found on this machine.",
          processedAt: Date.now(),
        });
        return;
      }
      if (
        resolved.customer &&
        (event.payload.role === "customer" || event.payload.role === "both")
      ) {
        persistActiveCustomerId(resolved.customer.id);
      }
      if (
        resolved.barista &&
        !isExtractingRef.current &&
        (event.payload.role === "barista" || event.payload.role === "both")
      ) {
        switchActiveBarista(resolved.barista.id);
      }
      // Bind returning device ID on dual-role check-ins so PWA/rotated nonces recognize this device
      if (event.deviceId) {
        if (resolved.barista && !(resolved.barista.companionDeviceIds || []).includes(event.deviceId)) {
          const nextBaristas = baristas.map((b) =>
            b.id === resolved.barista!.id
              ? { ...b, companionDeviceIds: [...(b.companionDeviceIds || []), event.deviceId] }
              : b
          );
          persistBaristas(nextBaristas);
        }
        if (resolved.customer && !(resolved.customer.companionDeviceIds || []).includes(event.deviceId)) {
          const nextCustomers = customers.map((c) =>
            c.id === resolved.customer!.id
              ? { ...c, companionDeviceIds: [...(c.companionDeviceIds || []), event.deviceId] }
              : c
          );
          persistCustomers(nextCustomers);
        }
      }
      const trueRole: "barista" | "customer" | "both" =
        resolved.barista && resolved.customer ? "both" : resolved.barista ? "barista" : "customer";
      await acknowledgeCompanionEvent({
        eventId: event.eventId,
        status: "applied",
        message: `Checked in ${resolved.barista?.name || resolved.customer?.fullName || ""}`,
        entityId: resolved.barista?.id || resolved.customer?.id,
        baristaId: resolved.barista?.id,
        customerId: resolved.customer?.id,
        ...(resolved.barista?.personId || resolved.customer?.personId
          ? { personId: resolved.barista?.personId || resolved.customer?.personId }
          : {}),
        qrToken: event.payload.qrToken,
        role: trueRole,
        ...(resolved.customer
          ? {
              selfCustomer: {
                id: resolved.customer.id,
                fullName: resolved.customer.fullName,
                phone: resolved.customer.phone,
                defaultDrinkStyle: resolved.customer.defaultDrinkStyle,
                milkPreference: resolved.customer.milkPreference,
                notes: resolved.customer.notes,
              },
            }
          : {}),
        processedAt: Date.now(),
      });
      setUlNotice(
        `Companion checked in ${resolved.barista?.name || resolved.customer?.fullName || ""}`
      );
      if (
        resolved.customer &&
        (event.payload.role === "customer" || event.payload.role === "both")
      ) {
        openCustomerSummary(resolved.customer.id, "checked_in");
      } else {
        setIsBaristaSwitcherOpen(false);
        setIsCustomerDrawerOpen(false);
        setQrScannerState((prev) => ({ ...prev, isOpen: false }));
      }
      return;
    }

    if (event.type === "update_customer_profile") {
      const target =
        customers.find(
          (c) =>
            (event.payload.customerId && c.id === event.payload.customerId) ||
            (event.payload.qrToken && c.qrToken === event.payload.qrToken) ||
            (event.deviceId && c.companionDeviceIds.includes(event.deviceId))
        ) || null;
      if (!target) {
        await acknowledgeCompanionEvent({
          eventId: event.eventId,
          status: "rejected",
          message: "Drinker profile not found on this machine.",
          processedAt: Date.now(),
        });
        return;
      }
      const nextPhone =
        event.payload.phone !== undefined ? event.payload.phone.trim() || undefined : target.phone;
      const updatedCustomer: CustomerProfile = {
        ...target,
        fullName: event.payload.fullName?.trim() || target.fullName,
        phone: nextPhone,
        phoneDigits: normalizePhoneDigits(nextPhone),
        defaultDrinkStyle: event.payload.defaultDrinkStyle || target.defaultDrinkStyle,
        milkPreference: event.payload.milkPreference || target.milkPreference,
        notes:
          event.payload.notes !== undefined ? event.payload.notes.trim() || undefined : target.notes,
        updatedAt: new Date().toISOString(),
      };
      persistCustomers(customers.map((c) => (c.id === target.id ? updatedCustomer : c)));
      await acknowledgeCompanionEvent({
        eventId: event.eventId,
        status: "applied",
        message: `Updated profile for ${updatedCustomer.fullName}`,
        entityId: updatedCustomer.id,
        customerId: updatedCustomer.id,
        qrToken: updatedCustomer.qrToken,
        name: updatedCustomer.fullName,
        role: target.personId ? "both" : "customer",
        selfCustomer: {
          id: updatedCustomer.id,
          fullName: updatedCustomer.fullName,
          phone: updatedCustomer.phone,
          defaultDrinkStyle: updatedCustomer.defaultDrinkStyle,
          milkPreference: updatedCustomer.milkPreference,
          notes: updatedCustomer.notes,
        },
        processedAt: Date.now(),
      });
      setUlNotice(`Updated drinker profile: ${updatedCustomer.fullName}`);
      return;
    }

    if (event.type === "plan_recipe") {
      if (isExtractingRef.current) {
        await acknowledgeCompanionEvent({
          eventId: event.eventId,
          status: "rejected",
          message: "Cannot apply shot plan while extracting.",
          processedAt: Date.now(),
        });
        return;
      }
      const nextBean = event.payload.beanId
        ? beans.find((b) => b.id === event.payload.beanId) || activeBean
        : activeBean;
      if (nextBean && event.payload.beanId) {
        setActiveBean(nextBean);
        try {
          localStorage.setItem("pantarhei_active_bean_id", nextBean.id);
        } catch {}
      }
      const nextProfile = event.payload.profileId
        ? allAvailableProfiles.find(
            (p) =>
              p.id === event.payload.profileId ||
              p.title.toLowerCase() === event.payload.profileId?.toLowerCase()
          ) || activeProfile
        : activeProfile;
      const nextDose = event.payload.dose ?? coffeeConfig.dose;
      const nextYield = event.payload.targetYield ?? coffeeConfig.targetYield;
      const nextRatio = nextDose > 0 ? (nextYield / nextDose).toFixed(1) : "2.0";

      if (nextProfile) {
        setActiveProfile(nextProfile);
        setActiveProfileTitle(nextProfile.title);
        try {
          localStorage.setItem("pantarhei_active_profile_title", nextProfile.title);
        } catch {}
        void decaid.selectProfile(nextProfile, {
          dose: nextDose,
          targetYield: nextYield,
          coffeeName: nextBean?.name,
          coffeeRoaster: nextBean?.roaster,
          beanBatchId: nextBean?.batchId,
          beanId: nextBean?.id,
          grinderSetting: event.payload.grind || nextBean?.targetGrind,
          steamConfig,
          baristaId: activeBarista?.id,
          baristaName: activeBarista?.name,
          customerId: activeCustomer?.id,
          customerName: activeCustomer?.fullName,
        });
      }
      if (event.payload.grind) {
        handleGrindSettingChange(event.payload.grind);
      }
      const nextCoffeeCfg: CoffeeTabConfig = {
        ...coffeeConfig,
        dose: nextDose,
        targetYield: nextYield,
        ratioText: `1:${nextRatio}`,
        profileId: nextProfile?.id || nextProfile?.title || coffeeConfig.profileId,
      };
      setCoffeeConfig(nextCoffeeCfg);
      persistCoffeeConfig(nextCoffeeCfg);
      if (event.payload.workflowId) {
        handleStartDrinkWorkflow(event.payload.workflowId);
      }
      await acknowledgeCompanionEvent({
        eventId: event.eventId,
        status: "applied",
        message: `Loaded recipe: ${nextBean?.name || nextProfile?.title || "Updated"} (${nextDose}g → ${nextYield}g)`,
        processedAt: Date.now(),
      });
      setUlNotice("Recipe planned from Mobile Companion");
      return;
    }

    if (event.type === "review_shot") {
      const target = shotsRef.current.find((s) => s.id === event.payload.shotId);
      if (!target) {
        await acknowledgeCompanionEvent({
          eventId: event.eventId,
          status: "rejected",
          message: "Shot not found in history yet.",
          processedAt: Date.now(),
        });
        return;
      }
      const nextTds = typeof event.payload.tds === "number" ? event.payload.tds : target.tds;
      const nextEy =
        typeof event.payload.tds === "number" && target.actualDose > 0
          ? event.payload.tds > 0
            ? Math.round(((target.actualYield * event.payload.tds) / target.actualDose) * 100) / 100
            : 0
          : target.ey;
      const updatedShot: ShotRecord = {
        ...target,
        ...(typeof event.payload.rating === "number" ? { rating: event.payload.rating } : {}),
        ...(typeof event.payload.tds === "number" ? { tds: nextTds, ey: nextEy } : {}),
        ...(event.payload.notes !== undefined ? { baristaNotes: event.payload.notes } : {}),
        ...(Array.isArray(event.payload.tasteTags)
          ? { tags: event.payload.tasteTags }
          : {}),
      };
      const updatedList = shotsRef.current.map((s) =>
        s.id === updatedShot.id ? updatedShot : s
      );
      shotsRef.current = updatedList;
      setShots(updatedList);
      saveShotHistoryToStorage(updatedList);
      void decaid.saveShot(updatedShot);
      await acknowledgeCompanionEvent({
        eventId: event.eventId,
        status: "applied",
        message: "Shot review saved to tablet & Decaid.",
        processedAt: Date.now(),
      });
      setUlNotice("Post-shot review updated from Mobile Companion");
      return;
    }

    if (event.type === "upsert_bean") {
      const existing = event.payload.id
        ? beans.find((b) => b.id === event.payload.id)
        : undefined;
      const beanToSave = existing
        ? {
            ...existing,
            name: event.payload.name,
            roaster: event.payload.roaster,
            ...(event.payload.countryOfOrigin ? { countryOfOrigin: event.payload.countryOfOrigin } : {}),
            ...(event.payload.region ? { region: event.payload.region } : {}),
            ...(event.payload.farm ? { farm: event.payload.farm } : {}),
            ...(event.payload.altitude ? { altitude: event.payload.altitude } : {}),
            ...(Array.isArray(event.payload.varietal) && event.payload.varietal.length > 0
              ? { varietal: event.payload.varietal }
              : {}),
            ...(event.payload.process ? { process: event.payload.process } : {}),
            ...(event.payload.roastDate ? { roastDate: event.payload.roastDate } : {}),
            ...(event.payload.roastProfile ? { roastProfile: event.payload.roastProfile } : {}),
            ...(typeof event.payload.scaScore === "number" ? { scaScore: event.payload.scaScore } : {}),
            totalGrams: event.payload.totalGrams ?? existing.totalGrams,
            remainingGrams: event.payload.remainingGrams ?? existing.remainingGrams,
            targetDose: event.payload.targetDose ?? existing.targetDose,
            targetYield: event.payload.targetYield ?? existing.targetYield,
            targetGrind: event.payload.targetGrind ?? existing.targetGrind,
            ...(event.payload.baristaNotes !== undefined
              ? { baristaNotes: event.payload.baristaNotes }
              : {}),
            ...(Array.isArray(event.payload.tastingNotes)
              ? { tastingNotes: event.payload.tastingNotes }
              : {}),
            ...(event.payload.bagImageDataUrl
              ? { bagImageDataUrl: event.payload.bagImageDataUrl }
              : {}),
            updatedAt: new Date().toISOString(),
          }
        : createNewBeanEntry({
            name: event.payload.name,
            roaster: event.payload.roaster,
            countryOfOrigin: event.payload.countryOfOrigin,
            region: event.payload.region,
            farm: event.payload.farm,
            altitude: event.payload.altitude,
            varietal: event.payload.varietal,
            process: event.payload.process,
            roastDate: event.payload.roastDate,
            roastProfile: event.payload.roastProfile,
            scaScore: event.payload.scaScore,
            totalGrams: event.payload.totalGrams ?? 250,
            remainingGrams: event.payload.totalGrams ?? 250,
            targetDose: event.payload.targetDose ?? 18,
            targetYield: event.payload.targetYield ?? 36,
            targetGrind: event.payload.targetGrind ?? "4.0",
            baristaNotes: event.payload.baristaNotes,
            tastingNotes: event.payload.tastingNotes,
            bagImageDataUrl: event.payload.bagImageDataUrl,
          });
      setBeans((prev) => {
        const next = upsertBeanInList(prev, beanToSave, beanToSave.id);
        saveBeansToStorage(next);
        return next;
      });
      if (decaid.isLiveConnected()) {
        void saveBeanToDecaid(decaid.getBaseUrl(), beanToSave);
      }
      await acknowledgeCompanionEvent({
        eventId: event.eventId,
        status: "applied",
        message: `${existing ? "Updated" : "Added"} bean: ${beanToSave.name}`,
        entityId: beanToSave.id,
        processedAt: Date.now(),
      });
      setUlNotice(`Saved bean from phone: ${beanToSave.name}`);
      return;
    }

    if (event.type === "upload_profile") {
      try {
        const parsedProf = parseTclProfile(
          event.payload.rawContent,
          event.payload.filename,
          "profiles"
        );
        if (!parsedProf || !parsedProf.title) {
          await acknowledgeCompanionEvent({
            eventId: event.eventId,
            status: "rejected",
            message: "Could not parse uploaded profile file.",
            processedAt: Date.now(),
          });
          return;
        }
        const existingCustom = loadCustomProfilesFromStorage();
        const merged = mergeProfiles(existingCustom, [parsedProf], "merge_deduplicate");
        saveCustomProfilesToStorage(merged);
        setProfileLibraryRev((r) => r + 1);
        void decaid.saveProfile(parsedProf);
        await acknowledgeCompanionEvent({
          eventId: event.eventId,
          status: "applied",
          message: `Imported profile "${parsedProf.title}" into Decaid library.`,
          processedAt: Date.now(),
        });
        setUlNotice(`Profile imported from phone: ${parsedProf.title}`);
      } catch {
        await acknowledgeCompanionEvent({
          eventId: event.eventId,
          status: "rejected",
          message: "Invalid profile format (.json / .tcl required).",
          processedAt: Date.now(),
        });
      }
      return;
    }

    if (event.type === "import_transfer") {
      try {
        const pkg = event.payload.transferId
          ? await readCompanionTransferPackage(event.payload.transferId)
          : null;
        const rawPayload = (pkg?.payload ||
          (event.payload.rawJson ? JSON.parse(event.payload.rawJson) : null)) as
          | PantaRheiBackupEnvelope
          | null;
        if (!rawPayload || rawPayload.format !== "pantarhei_backup") {
          await acknowledgeCompanionEvent({
            eventId: event.eventId,
            status: "rejected",
            message: "Uploaded transfer file is not a valid PantaRhei backup.",
            processedAt: Date.now(),
          });
          return;
        }
        const res = executeBackupImport(
          rawPayload,
          {
            profiles: loadCustomProfilesFromStorage(),
            beans,
            shots: shotsRef.current,
            baristas,
            customers,
          },
          "merge_deduplicate"
        );
        if (!res.success) {
          await acknowledgeCompanionEvent({
            eventId: event.eventId,
            status: "rejected",
            message: res.message,
            processedAt: Date.now(),
          });
          return;
        }
        if (rawPayload.type !== "settings") {
          saveCustomProfilesToStorage(res.importedProfiles);
          setProfileLibraryRev((r) => r + 1);
          setBeans(res.importedBeans);
          saveBeansToStorage(res.importedBeans);
          shotsRef.current = res.importedShots;
          setShots(res.importedShots);
          saveShotHistoryToStorage(res.importedShots);
          if (res.importedBaristas) persistBaristas(res.importedBaristas);
          if (res.importedCustomers) persistCustomers(res.importedCustomers);
        } else {
          if (res.importedBaristas && Array.isArray(res.restoredSettings?.baristas)) {
            persistBaristas(res.importedBaristas);
          }
          if (res.importedCustomers && Array.isArray(res.restoredSettings?.customers)) {
            persistCustomers(res.importedCustomers);
          }
        }
        if (res.restoredSettings) {
          const s = res.restoredSettings;
          if (s.settingsBundle) {
            const hydrated = applySettingsBundleToLocal(s.settingsBundle);
            if (hydrated) {
              if (hydrated.screensaverConfig) setScreensaverConfig(loadScreensaverConfigFromStorage());
              if (hydrated.barDisplayPrefs) {
                const nextBar = loadBarDisplayPrefs();
                setBarDisplayPrefs(nextBar);
                applyUiScalePercent(nextBar.uiScalePercent);
              }
              if (hydrated.machineMaintenanceConfig) setMachineMaintenanceConfig(loadMaintenanceConfig());
              if (hydrated.stopPredictionStore) setStopPredictionStore(loadStopPredictionStore());
              if (hydrated.activeSelections?.activeProfileTitle) {
                setActiveProfileTitle(hydrated.activeSelections.activeProfileTitle);
              }
            }
          }
          if (s.theme) handleThemeChange(normalizeAppTheme(s.theme));
          if (s.pngCardConfig) handlePngCardConfigChange(s.pngCardConfig);
          if (s.headerConfig) handleHeaderConfigChange(s.headerConfig);
          if (s.clockPaletteId) handleClockPaletteChange(s.clockPaletteId);
          if (typeof s.fluidEnabled === "boolean") handleFluidEnabledChange(s.fluidEnabled);
          if (typeof s.simplicityMode === "boolean") {
            setIsSimplicityMode(s.simplicityMode);
            setIsLeftPaneCollapsed(s.simplicityMode);
            saveSimplicityMode(s.simplicityMode);
            void decaidStore.set("simplicity_mode", s.simplicityMode);
          }
          if (Array.isArray(s.simplicityPresets) && s.simplicityPresets.length === 4) {
            setSimplicityPresets(s.simplicityPresets);
            saveSimplicityPresets(s.simplicityPresets);
            void decaidStore.set("simplicity_presets", s.simplicityPresets);
          }
          if (Array.isArray(s.grindMemory)) {
            setGrindMemory(s.grindMemory);
            saveGrindMemory(s.grindMemory);
            void decaidStore.set(GRIND_MEMORY_STORE_KEY, s.grindMemory);
          }
          if (s.screensaverConfig) {
            saveScreensaverConfigToStorage(s.screensaverConfig);
            setScreensaverConfig(s.screensaverConfig);
          }
          if (s.cockpitConfigs) {
            if (s.cockpitConfigs.coffee) handleCoffeeConfigChange(s.cockpitConfigs.coffee);
            if (s.cockpitConfigs.steam) handleSteamConfigChange(s.cockpitConfigs.steam);
            if (s.cockpitConfigs.water) handleWaterConfigChange(s.cockpitConfigs.water);
            if (s.cockpitConfigs.maintenance) handleCockpitMaintenanceConfigChange(s.cockpitConfigs.maintenance);
          }
          if (s.equipmentInventory) handleEquipmentInventoryChange(s.equipmentInventory);
          if (s.activeEquipment) saveActiveEquipment(s.activeEquipment);
          if (s.machineMaintenanceConfig) handleMaintenanceConfigChange(s.machineMaintenanceConfig);
          if (s.baristaStartupPolicy) handleBaristaStartupPolicyChange(s.baristaStartupPolicy);
          if (Array.isArray(s.drinkWorkflows)) {
            const wfs = s.drinkWorkflows.map(normalizeDrinkWorkflow);
            setDrinkWorkflows(wfs);
            saveDrinkWorkflowsToStorage(wfs);
            void decaidStore.set(DRINK_WORKFLOWS_STORE_KEY, wfs);
          }
          if (Array.isArray(s.steamTimerPresets)) {
            setSteamTimerPresets(s.steamTimerPresets);
            saveSteamTimerPresetsToStorage(s.steamTimerPresets);
            void decaidStore.set(STEAM_TIMER_PRESETS_STORE_KEY, s.steamTimerPresets);
          }
          if (Array.isArray(s.drinkCombos)) {
            setDrinkCombos(s.drinkCombos);
            saveDrinkCombosToStorage(s.drinkCombos);
            void decaidStore.set(DRINK_COMBOS_STORE_KEY, s.drinkCombos);
          }
          if (s.soundPrefs) handleSoundPrefsChange(normalizeSoundPreferences(s.soundPrefs));
          if (s.refAlertConfig) handleUpdateRefAlertConfig(normalizeRefAlertConfig(s.refAlertConfig));
          if (s.pinnedRefRegistry) handleUpdatePinnedRefRegistry(normalizePinnedRefRegistry(s.pinnedRefRegistry));
          if (s.barDisplayPrefs) handleBarDisplayPrefsChange(s.barDisplayPrefs);
          if (s.stopPredictionStore) handleStopPredictionStoreChange(s.stopPredictionStore);
          void decaidStore.set(SETTINGS_BUNDLE_STORE_KEY, collectLocalSettingsBundle());
        }
        await acknowledgeCompanionEvent({
          eventId: event.eventId,
          status: "applied",
          message: res.message,
          processedAt: Date.now(),
        });
        setUlNotice(
          rawPayload.type === "settings"
            ? "Settings restored from Mobile Companion"
            : "Backup restored from Mobile Companion"
        );
      } catch {
        await acknowledgeCompanionEvent({
          eventId: event.eventId,
          status: "rejected",
          message: "Failed to import backup transfer.",
          processedAt: Date.now(),
        });
      }
      return;
    }

    if (event.type === "voice_command") {
      if (isExtractingRef.current) {
        await acknowledgeCompanionEvent({
          eventId: event.eventId,
          status: "rejected",
          message: "Cannot run voice commands while DE1 is extracting.",
          processedAt: Date.now(),
        });
        return;
      }
      if (!isAiConfigured(aiConfig)) {
        await acknowledgeCompanionEvent({
          eventId: event.eventId,
          status: "rejected",
          message: "Gemini AI Key is not enabled in Tablet Settings -> AI & Voice.",
          processedAt: Date.now(),
        });
        return;
      }
      if (
        Array.isArray(aiConfig.allowedBaristaIds) &&
        aiConfig.allowedBaristaIds.length > 0 &&
        (!activeBaristaId || !aiConfig.allowedBaristaIds.includes(activeBaristaId))
      ) {
        await acknowledgeCompanionEvent({
          eventId: event.eventId,
          status: "rejected",
          message: "Active barista is not authorized to run AI voice commands.",
          processedAt: Date.now(),
        });
        return;
      }
      const quotaCheck = checkAndIncrementAiDailyQuota(aiConfig.dailyRequestLimit);
      if (!quotaCheck.allowed) {
        await acknowledgeCompanionEvent({
          eventId: event.eventId,
          status: "rejected",
          message: `Daily AI request limit (${aiConfig.dailyRequestLimit}) reached on this tablet.`,
          processedAt: Date.now(),
        });
        return;
      }

      const beforeSnap: CockpitRollbackSnapshot = {
        activeBeanId: activeBean?.id,
        activeBeanName: activeBean ? `${activeBean.roaster} ${activeBean.name}` : undefined,
        activeProfileId: activeProfile?.id || activeProfileTitle,
        activeProfileTitle,
        dose: coffeeConfig.dose,
        targetYield: coffeeConfig.targetYield,
        grindSetting: activeGrindSetting,
        activeBaristaId,
        activeBaristaName: activeBarista?.name,
        activeCustomerId,
        activeCustomerName: activeCustomer?.fullName,
        leftPaneMode,
        activeTab,
        activeDrinkRun,
        steamConfig: { ...steamConfig },
        waterConfig: { ...waterConfig },
        mainPaneView,
        theme,
        isSimplicityMode,
        simplicityPresets: [...simplicityPresets] as SimplicityPresetSlots,
        activeEquipment: { ...activeEquipment },
        grindMemory: [...grindMemory],
      };

      const parsed = await parseVoiceCommandWithGemini({
        config: aiConfig,
        transcript: event.payload.transcript,
        audioBase64: event.payload.audioBase64,
        audioMimeType: event.payload.audioMimeType,
        context: {
          activeBarista: activeBarista ? { id: activeBarista.id, name: activeBarista.name } : null,
          activeCustomer: activeCustomer
            ? { id: activeCustomer.id, fullName: activeCustomer.fullName }
            : null,
          activeBean: activeBean
            ? { id: activeBean.id, name: activeBean.name, roaster: activeBean.roaster }
            : null,
          activeProfileTitle,
          dose: coffeeConfig.dose,
          targetYield: coffeeConfig.targetYield,
          beans: beans
            .filter((b) => !b.archived)
            .map((b) => ({
              id: b.id,
              name: b.name,
              roaster: b.roaster,
              remainingGrams: b.remainingGrams,
            })),
          profiles: allAvailableProfiles.map((p) => ({ id: p.id || p.title, title: p.title })),
          baristas: baristas.map((b) => ({ id: b.id, name: b.name })),
          customers: customers.map((c) => ({
            id: c.id,
            fullName: c.fullName,
            defaultDrinkStyle: c.defaultDrinkStyle,
          })),
          workflows: drinkWorkflows.map((w) => ({
            id: w.id,
            name: w.name,
            drinkStyle: w.drinkStyle,
          })),
          steamPresets: steamTimerPresets.map((s) => ({
            id: s.id,
            name: s.name,
            durationSeconds: s.durationSeconds,
          })),
        },
      });

      if (isExtractingRef.current) {
        await acknowledgeCompanionEvent({
          eventId: event.eventId,
          status: "rejected",
          message: "Shot started on DE1 while processing voice command — cancelled.",
          processedAt: Date.now(),
        });
        return;
      }

      if (!parsed.ok) {
        await acknowledgeCompanionEvent({
          eventId: event.eventId,
          status: "rejected",
          message: parsed.error || "Could not understand voice command.",
          processedAt: Date.now(),
        });
        return;
      }

      if (parsed.calls.length === 0) {
        await acknowledgeCompanionEvent({
          eventId: event.eventId,
          status: "rejected",
          message: `No allowed cockpit action found in "${parsed.interpretedText || "command"}".`,
          processedAt: Date.now(),
        });
        return;
      }

      const afterSnap: CockpitRollbackSnapshot = { ...beforeSnap };
      let nextBeanObj = activeBean;
      let nextProfObj = activeProfile;
      let nextBaristaObj = activeBarista;
      let nextCustomerObj = activeCustomer;
      let pendingWorkflowToStart: { workflowId: string; comboId?: string } | null = null;
      let pendingGrindToRecord: string | null = null;

      for (const call of parsed.calls) {
        const a = call.args || {};
        if (call.name === "switch_barista") {
          const q = String(a.baristaId || "").trim().toLowerCase();
          const b = q
            ? baristas.find((x) => x.id.toLowerCase() === q || x.name.toLowerCase() === q)
            : undefined;
          if (b) {
            nextBaristaObj = b;
            afterSnap.activeBaristaId = b.id;
            afterSnap.activeBaristaName = b.name;
            switchActiveBarista(b.id);
          }
        } else if (call.name === "serve_customer") {
          const q = String(a.customerId || "").trim().toLowerCase();
          const c = q
            ? customers.find(
                (x) =>
                  x.id.toLowerCase() === q ||
                  x.fullName.toLowerCase() === q ||
                  x.fullName.toLowerCase().includes(q)
              )
            : undefined;
          if (c) {
            const loadUsual = a.loadUsual !== false;
            nextCustomerObj = c;
            afterSnap.activeCustomerId = c.id;
            afterSnap.activeCustomerName = c.fullName;
            persistActiveCustomerId(c.id);
            if (loadUsual) {
              const custBeanMatch = matchClosestInStockBean(c, beans);
              const resolvedCustBean =
                custBeanMatch.exactBean || custBeanMatch.recommendedBean || nextBeanObj;
              if (resolvedCustBean) {
                nextBeanObj = resolvedCustBean;
                afterSnap.activeBeanId = resolvedCustBean.id;
                afterSnap.activeBeanName = `${resolvedCustBean.roaster} ${resolvedCustBean.name}`;
                setActiveBean(resolvedCustBean);
                try {
                  localStorage.setItem("pantarhei_active_bean_id", resolvedCustBean.id);
                } catch {}
              }
              const favProfId = c.preferredProfileIds?.[0];
              if (favProfId) {
                const resolvedCustProf = allAvailableProfiles.find(
                  (p) => p.id === favProfId || p.title.toLowerCase() === favProfId.toLowerCase()
                );
                if (resolvedCustProf) {
                  nextProfObj = resolvedCustProf;
                  afterSnap.activeProfileId = resolvedCustProf.id || resolvedCustProf.title;
                  afterSnap.activeProfileTitle = resolvedCustProf.title;
                  setActiveProfile(resolvedCustProf);
                  setActiveProfileTitle(resolvedCustProf.title);
                  try {
                    localStorage.setItem("pantarhei_active_profile_title", resolvedCustProf.title);
                  } catch {}
                }
              }
              const custDose = c.recipeOverrides?.dose || resolvedCustBean?.targetDose;
              const custYield = c.recipeOverrides?.targetYield || resolvedCustBean?.targetYield;
              if (custDose) afterSnap.dose = Math.max(5, Math.min(40, Math.round(custDose * 10) / 10));
              if (custYield) afterSnap.targetYield = Math.max(10, Math.min(200, Math.round(custYield * 10) / 10));
              if (c.defaultWorkflowId) {
                pendingWorkflowToStart = { workflowId: c.defaultWorkflowId, comboId: c.defaultComboId };
              }
            }
          }
        } else if (call.name === "set_bean") {
          const q = String(a.beanId || "").trim().toLowerCase();
          const foundBean = q
            ? beans.find(
                (b) =>
                  b.id.toLowerCase() === q ||
                  b.name.toLowerCase() === q ||
                  `${b.roaster} ${b.name}`.toLowerCase().includes(q)
              )
            : undefined;
          if (foundBean) {
            nextBeanObj = foundBean;
            afterSnap.activeBeanId = foundBean.id;
            afterSnap.activeBeanName = `${foundBean.roaster} ${foundBean.name}`;
            setActiveBean(foundBean);
            try {
              localStorage.setItem("pantarhei_active_bean_id", foundBean.id);
            } catch {}
          }
        } else if (call.name === "set_profile") {
          const q = String(a.profileId || "").trim().toLowerCase();
          const foundProf = q
            ? allAvailableProfiles.find(
                (p) =>
                  (p.id && p.id.toLowerCase() === q) ||
                  p.title.toLowerCase() === q ||
                  p.title.toLowerCase().includes(q)
              )
            : undefined;
          if (foundProf) {
            nextProfObj = foundProf;
            afterSnap.activeProfileId = foundProf.id || foundProf.title;
            afterSnap.activeProfileTitle = foundProf.title;
            setActiveProfile(foundProf);
            setActiveProfileTitle(foundProf.title);
            try {
              localStorage.setItem("pantarhei_active_profile_title", foundProf.title);
            } catch {}
          }
        } else if (call.name === "set_recipe") {
          if (typeof a.doseGrams === "number" && Number.isFinite(a.doseGrams)) {
            afterSnap.dose = Math.max(5, Math.min(40, Math.round(a.doseGrams * 10) / 10));
          }
          if (typeof a.targetYieldGrams === "number" && Number.isFinite(a.targetYieldGrams)) {
            afterSnap.targetYield = Math.max(10, Math.min(200, Math.round(a.targetYieldGrams * 10) / 10));
          }
          if (typeof a.grindSetting === "string" && a.grindSetting.trim()) {
            afterSnap.grindSetting = a.grindSetting.trim();
            pendingGrindToRecord = a.grindSetting.trim();
          }
        } else if (call.name === "start_drink_workflow") {
          const q = String(a.workflowId || "").trim().toLowerCase();
          const wf = q
            ? drinkWorkflows.find(
                (w) =>
                  w.id.toLowerCase() === q ||
                  w.name.toLowerCase() === q ||
                  w.drinkStyle.toLowerCase() === q ||
                  w.name.toLowerCase().includes(q)
              )
            : undefined;
          if (wf) {
            pendingWorkflowToStart = {
              workflowId: wf.id,
              comboId: typeof a.comboId === "string" ? a.comboId : undefined,
            };
          }
        } else if (call.name === "set_steam_preset") {
          const q = String(a.presetId || "").trim().toLowerCase();
          const preset = q
            ? steamTimerPresets.find(
                (s) => s.id.toLowerCase() === q || s.name.toLowerCase().includes(q)
              )
            : undefined;
          const rawTemp = typeof a.temperature === "number" ? a.temperature : undefined;
          const nextSteam: SteamTabConfig = {
            ...afterSnap.steamConfig,
            heaterEnabled: rawTemp !== undefined && rawTemp < 135 ? false : true,
            ...(preset
              ? {
                  temperature: preset.temperature,
                  durationSeconds: preset.durationSeconds,
                  flowRate: preset.flowRate,
                  stopAtTemperature: preset.stopAtTemperature,
                  activePresetId: preset.id,
                }
              : {}),
            ...(rawTemp !== undefined && Number.isFinite(rawTemp)
              ? { temperature: Math.max(140, Math.min(170, Math.round(rawTemp))) }
              : {}),
            ...(typeof a.durationSeconds === "number" && Number.isFinite(a.durationSeconds)
              ? { durationSeconds: Math.max(10, Math.min(90, Math.round(a.durationSeconds))) }
              : {}),
            ...(typeof a.stopAtTemperature === "number" && Number.isFinite(a.stopAtTemperature)
              ? { stopAtTemperature: Math.max(0, Math.min(80, Math.round(a.stopAtTemperature))) }
              : {}),
          };
          afterSnap.steamConfig = nextSteam;
          handleSteamConfigChange(nextSteam);
        } else if (call.name === "set_water_settings") {
          const nextWater: WaterTabConfig = {
            ...afterSnap.waterConfig,
            ...(typeof a.volumeMl === "number" && Number.isFinite(a.volumeMl)
              ? { volumeMl: Math.max(30, Math.min(400, Math.round(a.volumeMl))) }
              : {}),
            ...(typeof a.temperature === "number" && Number.isFinite(a.temperature)
              ? { temperature: Math.max(70, Math.min(98, Math.round(a.temperature))) }
              : {}),
            ...(typeof a.flowRate === "number" && Number.isFinite(a.flowRate)
              ? { flowRate: Math.max(1.5, Math.min(8.0, Math.round(a.flowRate * 10) / 10)) }
              : {}),
          };
          afterSnap.waterConfig = nextWater;
          handleWaterConfigChange(nextWater);
        } else if (call.name === "navigate_view") {
          const sec = String(a.section || "graph");
          if (["graph", "beans", "profiles", "equipment", "history"].includes(sec)) {
            const view = sec as CockpitRollbackSnapshot["mainPaneView"];
            afterSnap.mainPaneView = view;
            setMainPaneView(view);
          }
        }
      }

      if (pendingGrindToRecord) {
        setActiveGrindSetting(pendingGrindToRecord);
        setRecalledGrindEntry(null);
        if (nextBeanObj && nextProfObj?.title) {
          const recordedMem = recordGrindMemory(grindMemory, {
            beanBatchId: nextBeanObj.batchId,
            beanId: nextBeanObj.id,
            beanName: nextBeanObj.name,
            profileTitle: nextProfObj.title,
            grinderId: matchedDecaidGrinder?.id,
            grinderModel: activeEquipment?.grinder,
            setting: pendingGrindToRecord,
          });
          setGrindMemory(recordedMem);
          saveGrindMemory(recordedMem);
        }
      }

      const nextRatio = afterSnap.dose > 0 ? (afterSnap.targetYield / afterSnap.dose).toFixed(1) : "2.0";
      const finalCoffeeCfg: CoffeeTabConfig = {
        ...coffeeConfig,
        dose: afterSnap.dose,
        targetYield: afterSnap.targetYield,
        ratioText: `1:${nextRatio}`,
        profileId: nextProfObj?.id || nextProfObj?.title || coffeeConfig.profileId,
      };
      setCoffeeConfig(finalCoffeeCfg);
      try {
        localStorage.setItem("pantarhei_coffee_config", JSON.stringify(finalCoffeeCfg));
      } catch {}

      if (pendingWorkflowToStart) {
        const wf = drinkWorkflows.find((w) => w.id === pendingWorkflowToStart!.workflowId);
        if (wf) {
          const run = startDrinkRun(wf);
          afterSnap.leftPaneMode = "drink";
          afterSnap.activeDrinkRun = run;
          handleStartDrinkWorkflow(wf.id, pendingWorkflowToStart.comboId, {
            bean: nextBeanObj,
            profile: nextProfObj,
            dose: afterSnap.dose,
            targetYield: afterSnap.targetYield,
            barista: nextBaristaObj,
            customer: nextCustomerObj,
          });
        }
      } else if (nextProfObj) {
        void decaid.selectProfile(nextProfObj, {
          dose: afterSnap.dose,
          targetYield: afterSnap.targetYield,
          coffeeName: nextBeanObj?.name,
          coffeeRoaster: nextBeanObj?.roaster,
          beanBatchId: nextBeanObj?.batchId,
          beanId: nextBeanObj?.id,
          coffeeDetails: extractCoffeeDetails(nextBeanObj),
          grinderModel: activeEquipment?.grinder,
          grinderBurrs: activeEquipment?.burrs,
          grinderSetting: afterSnap.grindSetting || nextBeanObj?.targetGrind,
          basketName: activeEquipment?.basket,
          equipment: activeEquipment,
          steamConfig: afterSnap.steamConfig,
          baristaId: nextBaristaObj?.id,
          baristaName: nextBaristaObj?.name,
          customerId: nextCustomerObj?.id,
          customerName: nextCustomerObj?.fullName,
          drinkStyle: nextCustomerObj?.defaultDrinkStyle,
        });
      }

      const diffs = computeVoiceDiffs(beforeSnap, afterSnap);
      const txId = generateUUID().slice(0, 12);
      pendingVoiceTxRef.current = {
        txId,
        createdAt: Date.now(),
        interpretedText: parsed.interpretedText,
        snapshot: beforeSnap,
        diffs,
      };

      await acknowledgeCompanionEvent({
        eventId: event.eventId,
        status: "applied",
        message:
          diffs.length > 0
            ? `Applied: ${diffs.map((d) => `${d.field} -> ${d.after}`).join(", ")}`
            : `Interpreted: ${parsed.interpretedText}`,
        voiceTxId: txId,
        interpretedText: parsed.interpretedText,
        diffs,
        processedAt: Date.now(),
      });
      setUlNotice(`Voice command applied (${diffs.length} change${diffs.length === 1 ? "" : "s"})`);
      return;
    }

    if (event.type === "verify_voice_batch") {
      if (pendingVoiceTxRef.current?.txId === event.payload.txId) {
        pendingVoiceTxRef.current = null;
      }
      await acknowledgeCompanionEvent({
        eventId: event.eventId,
        status: "applied",
        message: "Voice changes confirmed.",
        processedAt: Date.now(),
      });
      return;
    }

    if (event.type === "rollback_voice_batch") {
      const tx = pendingVoiceTxRef.current;
      if (!tx || tx.txId !== event.payload.txId) {
        await acknowledgeCompanionEvent({
          eventId: event.eventId,
          status: "rejected",
          message: "Rollback window expired or already confirmed.",
          processedAt: Date.now(),
        });
        return;
      }
      const snap = tx.snapshot;
      pendingVoiceTxRef.current = null;

      if (snap.activeBaristaId !== activeBaristaId) {
        switchActiveBarista(snap.activeBaristaId);
      }
      if (!snap.activeBaristaId) {
        if (snap.theme) handleThemeChange(snap.theme);
        if (typeof snap.isSimplicityMode === "boolean") {
          setIsSimplicityMode(snap.isSimplicityMode);
          setIsLeftPaneCollapsed(snap.isSimplicityMode);
          saveSimplicityMode(snap.isSimplicityMode);
        }
        if (snap.simplicityPresets) {
          setSimplicityPresets(snap.simplicityPresets);
          saveSimplicityPresets(snap.simplicityPresets);
        }
        if (snap.activeEquipment) {
          setActiveEquipment(snap.activeEquipment);
          saveActiveEquipment(snap.activeEquipment);
        }
      }
      if (snap.activeCustomerId !== activeCustomerId) {
        persistActiveCustomerId(snap.activeCustomerId);
      }
      const prevBean = snap.activeBeanId ? beans.find((b) => b.id === snap.activeBeanId) : undefined;
      setActiveBean(prevBean);
      try {
        if (prevBean) localStorage.setItem("pantarhei_active_bean_id", prevBean.id);
        else localStorage.removeItem("pantarhei_active_bean_id");
      } catch {}

      const prevProf =
        allAvailableProfiles.find(
          (p) => p.id === snap.activeProfileId || p.title === snap.activeProfileTitle
        ) || activeProfile;
      if (prevProf) {
        setActiveProfile(prevProf);
        setActiveProfileTitle(prevProf.title);
        try {
          localStorage.setItem("pantarhei_active_profile_title", prevProf.title);
        } catch {}
      }
      const prevRatio = snap.dose > 0 ? (snap.targetYield / snap.dose).toFixed(1) : "2.0";
      const restoredCoffeeCfg: CoffeeTabConfig = {
        ...coffeeConfig,
        dose: snap.dose,
        targetYield: snap.targetYield,
        ratioText: `1:${prevRatio}`,
        profileId: prevProf?.id || prevProf?.title || coffeeConfig.profileId,
      };
      setCoffeeConfig(restoredCoffeeCfg);
      try {
        localStorage.setItem("pantarhei_coffee_config", JSON.stringify(restoredCoffeeCfg));
      } catch {}

      if (snap.grindMemory) {
        setGrindMemory(snap.grindMemory);
        saveGrindMemory(snap.grindMemory);
      }
      setActiveGrindSetting(snap.grindSetting);
      setLeftPaneMode(snap.leftPaneMode);
      setActiveTab(snap.activeTab);
      setActiveDrinkRun(snap.activeDrinkRun);
      setMainPaneView(snap.mainPaneView);
      handleSteamConfigChange(snap.steamConfig);
      handleWaterConfigChange(snap.waterConfig);

      // [D4=A] Re-push full previous profile & hardware settings to DE1
      if (prevProf) {
        void decaid.selectProfile(prevProf, {
          dose: snap.dose,
          targetYield: snap.targetYield,
          coffeeName: prevBean?.name,
          coffeeRoaster: prevBean?.roaster,
          beanBatchId: prevBean?.batchId,
          beanId: prevBean?.id,
          coffeeDetails: extractCoffeeDetails(prevBean),
          grinderModel: snap.activeEquipment?.grinder || activeEquipment?.grinder,
          grinderBurrs: snap.activeEquipment?.burrs || activeEquipment?.burrs,
          grinderSetting: snap.grindSetting || prevBean?.targetGrind,
          basketName: snap.activeEquipment?.basket || activeEquipment?.basket,
          equipment: snap.activeEquipment || activeEquipment,
          steamConfig: snap.steamConfig,
          baristaId: snap.activeBaristaId || undefined,
          baristaName: snap.activeBaristaName,
          customerId: snap.activeCustomerId || undefined,
          customerName: snap.activeCustomerName,
        });
      }

      await acknowledgeCompanionEvent({
        eventId: event.eventId,
        status: "applied",
        message: "Rolled back voice changes & restored previous DE1 setup.",
        processedAt: Date.now(),
      });
      setUlNotice("Voice changes rolled back to prior setup");
      return;
    }

    if (event.type === "scan_bean_label") {
      if (
        Array.isArray(aiConfig.allowedBaristaIds) &&
        aiConfig.allowedBaristaIds.length > 0 &&
        (!activeBaristaId || !aiConfig.allowedBaristaIds.includes(activeBaristaId))
      ) {
        await acknowledgeCompanionEvent({
          eventId: event.eventId,
          status: "rejected",
          message: "Active barista is not authorized to use AI label scanning.",
          processedAt: Date.now(),
        });
        return;
      }
      const quotaCheck = checkAndIncrementAiDailyQuota(aiConfig.dailyRequestLimit);
      if (!quotaCheck.allowed) {
        await acknowledgeCompanionEvent({
          eventId: event.eventId,
          status: "rejected",
          message: `Daily AI request limit (${aiConfig.dailyRequestLimit}) reached on this tablet.`,
          processedAt: Date.now(),
        });
        return;
      }
      const scanRes = await scanCoffeeBagLabelWithGemini({
        config: aiConfig,
        frontImageBase64: event.payload.frontImageBase64,
        backImageBase64: event.payload.backImageBase64,
      });
      if (!scanRes.ok || !scanRes.draft) {
        await acknowledgeCompanionEvent({
          eventId: event.eventId,
          status: "rejected",
          message: scanRes.error || "Could not read coffee bag label.",
          processedAt: Date.now(),
        });
        return;
      }
      await acknowledgeCompanionEvent({
        eventId: event.eventId,
        status: "applied",
        message: `Scanned "${scanRes.draft.roaster} — ${scanRes.draft.name}". Review & tap Save Bean Bag.`,
        scannedBeanDraft: scanRes.draft,
        processedAt: Date.now(),
      });
      return;
    }
    } finally {
      isProcessingCompanionRef.current = false;
    }
  };

  // Publish compact Catalog Snapshot for the 5-tab Mobile Companion
  useEffect(() => {
    const timer = setTimeout(() => {
      void publishCompanionCatalogSnapshot({
        updatedAt: Date.now(),
        activeBeanId: activeBean?.id,
        activeProfileId: activeProfile?.id || activeProfileTitle,
        activeDose: coffeeConfig.dose,
        activeTargetYield: coffeeConfig.targetYield,
        activeGrind: activeGrindSetting,
        activeWorkflowId: activeDrinkRun?.workflowId,
        activeBaristaName: activeBarista?.name,
        activeCustomerName: activeCustomer?.fullName,
        adminBaristaId: baristas.find((b) => b.isAdmin)?.id,
        baristaRoles: baristas.map((b) => ({
          id: b.id,
          name: b.name,
          isAdmin: Boolean(b.isAdmin),
          ...(b.personId ? { personId: b.personId } : {}),
        })),
        aiReady: isAiConfigured(aiConfig),
        aiVoiceMode: aiConfig.voiceInputMode,
        beans: beans.slice(0, 60).map((b) => ({
          id: b.id,
          name: b.name,
          roaster: b.roaster,
          countryOfOrigin: b.countryOfOrigin,
          region: b.region,
          farm: b.farm,
          altitude: b.altitude,
          varietal: b.varietal,
          process: b.process,
          roastDate: b.roastDate,
          scaScore: b.scaScore,
          tastingNotes: b.tastingNotes,
          baristaNotes: b.baristaNotes,
          remainingGrams: b.remainingGrams,
          totalGrams: b.totalGrams,
          targetDose: b.targetDose,
          targetYield: b.targetYield,
          targetGrind: b.targetGrind,
          preferredProfileId: b.preferredProfileId,
          bagImageDataUrl: b.bagImageDataUrl,
          isFrozen: b.isFrozen,
          archived: b.archived,
        })),
        profiles: allAvailableProfiles.slice(0, 80).map((p) => ({
          id: p.id || p.title,
          title: p.title,
          author: p.author,
          beverageType: p.beverage_type,
          notes: p.notes,
        })),
        workflows: drinkWorkflows.map((w) => ({
          id: w.id,
          name: w.name,
          drinkStyle: w.drinkStyle,
          subtitle: w.subtitle,
          stageCount: w.stages.length,
        })),
        recentShots: shots.slice(0, 40).map((s) => ({
          id: s.id,
          timestamp: s.timestamp,
          profileTitle: s.profileTitle,
          beanName: s.beanName,
          beanRoaster: s.roaster,
          dose: s.actualDose,
          actualYield: s.actualYield,
          durationSeconds: s.durationSeconds,
          rating: s.rating,
          tds: s.tds,
          extractionYield: s.ey,
          notes: s.baristaNotes,
          baristaName: typeof s.extras?.baristaName === "string" ? s.extras.baristaName : undefined,
          customerId: typeof s.extras?.customerId === "string" ? s.extras.customerId : undefined,
          customerName: typeof s.extras?.customerName === "string" ? s.extras.customerName : undefined,
        })),
      });
    }, 900);
    return () => clearTimeout(timer);
  }, [
    beans,
    allAvailableProfiles,
    shots,
    drinkWorkflows,
    activeBean,
    activeProfile,
    activeProfileTitle,
    coffeeConfig.dose,
    coffeeConfig.targetYield,
    activeGrindSetting,
    activeDrinkRun?.workflowId,
    activeBarista?.name,
    activeCustomer?.fullName,
    baristas,
    aiConfig.enabled,
    aiConfig.geminiApiKey,
    aiConfig.voiceInputMode,
  ]);

  // Publish Throttled Live Telemetry Snapshot for the Phone Companion Live tab
  const lastLivePublishMsRef = useRef(0);
  useEffect(() => {
    const now = Date.now();
    const minInterval = isExtracting ? 750 : 2500;
    if (now - lastLivePublishMsRef.current < minInterval && isExtracting) return;
    lastLivePublishMsRef.current = now;

    const latestShot = shots[0];
    const trail = telemetryHistory.slice(-40).map((pt) => ({
      t: Math.round(pt.timeSeconds * 10) / 10,
      p: Math.round(pt.pressure * 10) / 10,
      f: Math.round(pt.flow * 10) / 10,
      w: Math.round(pt.weight * 10) / 10,
    }));

    void publishCompanionLiveSnapshot({
      updatedAt: now,
      machineState: machineActivity.kind || machine.state || "idle",
      isExtracting,
      elapsedSeconds: currentPoint.timeSeconds || 0,
      pressureBar: currentPoint.pressure || 0,
      flowRate: currentPoint.flow || 0,
      weightGrams: currentPoint.weight || scale.weight || 0,
      targetYield: coffeeConfig.targetYield,
      groupTemp: machine.groupTemperature || currentPoint.groupTemperature || 93,
      steamTemp: machine.steamTemperature || currentPoint.steamTemperature || 150,
      activeProfileTitle,
      activeBeanName: activeBean?.name,
      latestCompletedShotId: latestShot?.id,
      latestCompletedShotSummary: latestShot
        ? {
            id: latestShot.id,
            profileTitle: latestShot.profileTitle,
            beanName: latestShot.beanName,
            dose: latestShot.actualDose,
            actualYield: latestShot.actualYield,
            durationSeconds: latestShot.durationSeconds,
            rating: latestShot.rating,
            tds: latestShot.tds,
            notes: latestShot.baristaNotes,
          }
        : undefined,
      sampleTrail: trail,
    });
  }, [
    isExtracting,
    currentPoint.timeSeconds,
    currentPoint.pressure,
    currentPoint.flow,
    currentPoint.weight,
    scale.weight,
    machine.groupTemperature,
    machine.steamTemperature,
    machine.state,
    machineActivity.kind,
    coffeeConfig.targetYield,
    activeProfileTitle,
    activeBean?.name,
    shots,
    telemetryHistory,
  ]);

  useEffect(() => {
    void ensureCompanionSession();
    const poll = () => {
      void readCompanionInboxEvent().then((ev) => {
        if (ev) void processCompanionEventRef.current(ev);
      });
    };
    poll();
    const interval = setInterval(poll, 800);
    const onStorage = (e: StorageEvent) => {
      if (e.key === COMPANION_LOCAL_INBOX_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue) as CompanionRelayEvent;
          void processCompanionEventRef.current(parsed);
        } catch {}
      }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      clearInterval(interval);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const canShowBottomControls =
    !isExtracting &&
    mainPaneView === "graph" &&
    !isSettingsOpen &&
    !showSummaryModal &&
    editingPresetSlot === null &&
    !isDevicePopoverOpen;

  useEffect(() => {
    if (!canShowBottomControls && isSystemDrawerOpen) {
      setIsSystemDrawerOpen(false);
    }
  }, [canShowBottomControls, isSystemDrawerOpen]);

  useEffect(() => {
    if (!isSystemDrawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsSystemDrawerOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isSystemDrawerOpen]);

  const bottomQuickControls = (
    <>
      {FEATURE_BARISTA_USERS_ENABLED && (
        <button
          type="button"
          onClick={() => {
            setIsSystemDrawerOpen(false);
            setIsBaristaSwitcherOpen(true);
          }}
          aria-label="Barista Account"
          title={
            activeBarista
              ? `Active Barista: ${activeBarista.name}`
              : setupIndicators.barista
              ? "Add or Switch Barista · Setup recommended"
              : "Add or Switch Barista"
          }
          className="relative h-9 sm:h-10 px-2.5 rounded-xl bg-decent-surface/95 hover:bg-amber-950/60 border border-amber-400/60 text-amber-300 hover:text-amber-200 flex items-center gap-2 shadow-md active:scale-95 transition-all cursor-pointer shrink-0"
        >
          {setupIndicators.barista && (
            <span
              aria-hidden="true"
              className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-rose-500 ring-2 ring-slate-950 shadow-[0_0_8px_rgba(244,63,94,0.85)] pointer-events-none"
            />
          )}
          {activeBarista ? (
            <BaristaAvatarBadge
              name={activeBarista.name}
              initials={activeBarista.initials}
              avatar={activeBarista.avatar}
              accentColor={activeBarista.accentColor}
              isAdmin={activeBarista.isAdmin}
              sizePx={24}
            />
          ) : (
            <span className="relative flex items-center justify-center">
              <User className="w-4 h-4" />
              <Plus className="w-2.5 h-2.5 absolute -top-1 -right-1.5 text-amber-400" />
            </span>
          )}
          <span className="text-xs font-semibold max-w-[92px] truncate hidden sm:inline">
            {activeBarista ? activeBarista.name : "Barista"}
          </span>
        </button>
      )}

      {FEATURE_CUSTOMERS_ENABLED && (
        <button
          type="button"
          onClick={() => {
            setIsSystemDrawerOpen(false);
            if (activeCustomer) {
              openCustomerSummary(activeCustomer.id, "profile");
            } else {
              setCustomerDrawerInitialMode("browse");
              setIsCustomerDrawerOpen(true);
            }
          }}
          aria-label="Customers (Drinkers)"
          title={
            activeCustomer
              ? `Serving: ${activeCustomer.fullName} · ${CUSTOMER_DRINK_STYLE_LABELS[activeCustomer.defaultDrinkStyle] || activeCustomer.defaultDrinkStyle}`
              : setupIndicators.customers
              ? "Customers (Drinkers) · Setup recommended"
              : "Customers (Drinkers)"
          }
          className="relative h-9 sm:h-10 px-2.5 rounded-xl bg-decent-surface/95 hover:bg-emerald-950/60 border border-emerald-400/60 text-emerald-300 hover:text-emerald-200 flex items-center gap-1.5 shadow-md active:scale-95 transition-all cursor-pointer shrink-0"
        >
          {setupIndicators.customers && (
            <span
              aria-hidden="true"
              className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-rose-500 ring-2 ring-slate-950 shadow-[0_0_8px_rgba(244,63,94,0.85)] pointer-events-none"
            />
          )}
          <Users className="w-4 h-4 shrink-0" />
          <span className="text-xs font-semibold max-w-[92px] truncate hidden sm:inline">
            {activeCustomer ? activeCustomer.fullName : "Guest"}
          </span>
          {activeCustomer && (
            <span className="px-1.5 py-0.5 rounded-full bg-emerald-500 text-black text-[9px] font-bold leading-none shrink-0">
              {activeCustomer.fullName.slice(0, 2).toUpperCase()}
            </span>
          )}
        </button>
      )}

      <button
        type="button"
        onClick={() => setIsSystemDrawerOpen((prev) => !prev)}
        aria-label="System Controls"
        aria-expanded={isSystemDrawerOpen}
        title={
          setupIndicators.settings
            ? "Open System Controls (Initial setup recommended in Settings)"
            : "Open System Controls (Sleep, Settings, Exit)"
        }
        className={`relative h-9 sm:h-10 px-3 rounded-xl border flex items-center gap-1.5 shadow-md active:scale-95 transition-all cursor-pointer shrink-0 ${
          isSystemDrawerOpen
            ? "bg-sky-500/20 border-sky-400 text-sky-200"
            : "bg-decent-surface/95 hover:bg-slate-800 border-sky-400/60 text-sky-300 hover:text-white"
        }`}
      >
        {setupIndicators.settings && (
          <span
            aria-hidden="true"
            className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-rose-500 ring-2 ring-slate-950 shadow-[0_0_8px_rgba(244,63,94,0.85)] pointer-events-none"
          />
        )}
        <SlidersHorizontal className="w-4 h-4 shrink-0" />
        <span className="text-xs font-semibold">System</span>
        {isSystemDrawerOpen ? (
          <ChevronDown className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <ChevronUp className="w-3.5 h-3.5 shrink-0" />
        )}
      </button>
    </>
  );

  return (
    <div className="relative w-screen h-screen overflow-hidden flex flex-col bg-decent-dark text-decent-text">
      {/* 1. Ambient Optical Water Dock (Calm Ripples + Sunlit Caustics along bottom edge) */}
      {fluidEnabled && resolveEffectiveFluidSize(fluidEnabled, fluidDockConfig) > 0 && !isExtracting && !isScreensaverActive && (
        <FluidBackground
          isExtractionActive={isExtracting}
          theme={theme}
          sizePercent={fluidDockConfig.sizePercent}
          opacityPercent={fluidDockConfig.opacityPercent}
          isCollapsed={Boolean(fluidDockConfig.collapsed)}
          onToggleCollapsed={handleToggleFluidDockCollapsed}
        />
      )}

      {/* Floating UL Compliance, Command Error, or Safety Notice (visible across both cockpit & live extraction) */}
      {ulNotice && (
        <div className="fixed bottom-16 left-1/2 -translate-x-1/2 z-[60] pointer-events-none max-w-[90vw]">
          <div className="pointer-events-auto px-3.5 py-2 rounded-xl bg-slate-950/95 border border-amber-400/60 text-amber-200 text-xs font-medium shadow-2xl animate-fade-in flex items-center space-x-2">
            <span>{ulNotice}</span>
            <button
              type="button"
              aria-label="Dismiss notice"
              onClick={() => setUlNotice(null)}
              className="ml-2 p-1 -mr-1 rounded-lg text-amber-400 hover:text-white hover:bg-amber-500/20 text-sm font-bold cursor-pointer leading-none"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* 2. Mode B: Live Extraction Dashboard (Full Screen Gauge Cluster & 60fps Graph) */}
      {isExtracting ? (
        <LiveExtractionDashboard
          currentPoint={currentPoint}
          history={telemetryHistory}
          machine={machine}
          scale={scale}
          isScaleConnected={machineStatus === "simulator" || scaleStatus === "connected"}
          targetYield={coffeeConfig.targetYield}
          shotStartTime={shotStartTime}
          onStopShot={handleStopShot}
          bean={activeBean}
          profileTitle={activeProfileTitle}
          profileSteps={activeProfile?.steps}
          goldenShot={activeGoldenShot}
          allShots={shots}
          refAlertConfig={refAlertConfig}
          onUpdateRefAlertConfig={handleUpdateRefAlertConfig}
          pinnedRefRegistry={pinnedRefRegistry}
          isSimplicityMode={isSimplicityMode}
          theme={theme}
        />
      ) : (
        /* 3. Mode A: Ready / Idle Cockpit */
        <div className="w-full h-full flex flex-col justify-between relative z-10">
          {/* Top Stripe: Customizable Home Cafe Header with Single Switch-Target Clock & Theme Toggle */}
          <HomeCafeHeader
            config={headerConfig}
            onOpenSettings={() => handleOpenSettingsWithTab("appearance")}
            clockPaletteId={clockPaletteId}
            hasUpdateAvailable={hasUpdateAvailable}
            onOpenUpdates={() => handleOpenSettingsWithTab("machine_care")}
            maintenanceStatus={maintenanceStatus}
            onNavigateToMaintenance={handleNavigateToMaintenanceContext}
            isMachineConnected={machineStatus === "connected"}
            isSimulatorMode={machineStatus === "simulator"}
            onOpenPairing={() => setIsDevicePopoverOpen((o) => !o)}
            onStartAction={() => void handleStartAction()}
            isExtracting={isExtracting}
            groupTemperature={machine.groupTemperature}
            targetGroupTemp={machine.targetGroupTemp}
            isWarmingUp={isWarmingUp}
            machineActivity={machineActivity}
            isSimplicityMode={isSimplicityMode}
            onToggleSimplicityMode={handleToggleSimplicityMode}
            theme={theme}
            onToggleTheme={handleToggleTheme}
            pluginHeaderSurfaces={pluginSurfaces.filter((s) => s.kind === "header-button")}
            onPluginSurfaceAction={handlePluginSurfaceAction}
          />

          {/* Optional dismissible fullscreen prompt (only when actually windowed with browser chrome) */}
          {shouldShowFullscreenPrompt({
            prefEnabled: barDisplayPrefs.showFullscreenPrompt,
            dismissed: fullscreenDismissed,
            fullscreenEnabled: typeof document !== "undefined" && Boolean(document.fullscreenEnabled),
            innerWidth: typeof window !== "undefined" ? window.innerWidth : 0,
            alreadyFullscreen: isViewportFullscreen,
          }) && (
              <div className="mx-3 mt-1 px-3 py-1 rounded-xl bg-sky-950/70 border border-sky-500/40 text-sky-200 text-[11px] flex items-center justify-between gap-2 shrink-0">
                <span>Tip: Switch to fullscreen for edge-to-edge tablet view.</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      void document.documentElement
                        .requestFullscreen?.()
                        .catch(() => {})
                        .finally(() => setIsViewportFullscreen(isViewportAlreadyFullscreen()))
                    }
                    className="px-2.5 py-0.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-[10.5px] cursor-pointer"
                  >
                    Enter Fullscreen
                  </button>
                  <button
                    type="button"
                    onClick={() => setFullscreenDismissed(true)}
                    className="px-1.5 py-0.5 text-sky-300 hover:text-white cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              </div>
            )}

          {/* Persistent tablet safety banner whenever a cleaning profile is loaded (Standard & Simplicity) */}
          {isCleaningProfileActive && (
            <div
              role="alert"
              className="mx-3 mt-1.5 px-3.5 py-2 rounded-xl bg-rose-600/95 border-2 border-rose-300 text-white shadow-lg flex flex-wrap items-center justify-between gap-2 shrink-0 z-20"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <AlertTriangle className="w-5 h-5 text-amber-200 shrink-0 animate-pulse" />
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-black tracking-wide uppercase truncate">
                    CLEANING PROFILE LOADED — DO NOT BREW COFFEE
                  </div>
                  <div className="text-[10px] sm:text-[11px] text-rose-100 truncate">
                    Insert blind basket + 3g detergent before pressing Start ({activeProfileTitle})
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setMaintenanceModalState({ isOpen: true, tab: "cleaning" })}
                  className="px-2.5 py-1 rounded-lg bg-white/20 hover:bg-white/30 text-white text-[11px] font-bold transition-colors"
                >
                  6-Step Guide
                </button>
                <button
                  type="button"
                  onClick={() => handleRestoreEspressoProfile(true)}
                  className="px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-white text-[11px] font-bold transition-colors"
                >
                  Done · Mark Cleaned &amp; Restore
                </button>
                <button
                  type="button"
                  onClick={() => handleRestoreEspressoProfile(false)}
                  className="px-2.5 py-1 rounded-lg bg-slate-900/70 hover:bg-slate-900 text-slate-100 text-[11px] font-semibold transition-colors"
                >
                  Switch Back to Coffee
                </button>
              </div>
            </div>
          )}

          {/* Non-blocking Decaid Gateway / DE1 connection banner when disconnected or checking */}
          {(machineStatus === "disconnected" || machineStatus === "connecting") && (
            <div className="mx-3 mt-1 px-3 py-1 rounded-xl bg-slate-900/90 border border-slate-700/80 text-slate-200 text-xs flex items-center justify-between gap-2 shrink-0">
              <span className="truncate">
                {machineStatus === "connecting"
                  ? `Checking Decaid Gateway (${decaid.getHost()}:${decaid.getPort()})...`
                  : decaid.isGatewayReachable()
                  ? `Decaid Gateway online (${decaid.getHost()}:${decaid.getPort()}) — waiting for DE1 connection`
                  : `Decaid Gateway unreachable (${decaid.getHost()}:${decaid.getPort()}) — machine telemetry offline`}
              </span>
              <div className="flex items-center space-x-1.5 shrink-0">
                <button
                  type="button"
                  disabled={machineStatus === "connecting"}
                  onClick={() => void decaid.connectLiveMachine()}
                  className="px-2.5 py-0.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-60 border border-amber-500/40 text-amber-300 font-semibold text-[11px] cursor-pointer disabled:cursor-not-allowed"
                >
                  {machineStatus === "connecting" ? "Checking..." : "Reconnect"}
                </button>
                <button
                  type="button"
                  onClick={() => decaid.enableSimulatorMode()}
                  className="px-2.5 py-0.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 font-semibold text-[11px] cursor-pointer"
                >
                  Demo Mode
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenSettingsWithTab("pairing")}
                  className="px-2.5 py-0.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-sky-300 font-semibold text-[11px] cursor-pointer"
                >
                  Settings
                </button>
              </div>
            </div>
          )}

          {/* Floating Active Operation or Machine Fault Banner */}
          {(machineActivity.kind === "heaterOff" ||
            machineActivity.kind === "needsWater" ||
            machineActivity.kind === "error" ||
            (isActiveOpActivity(machineActivity) && !isExtracting)) && (
            <div className="mx-3 mt-1.5 px-3.5 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs font-semibold flex items-center justify-between shadow-lg">
              <span>{activityBadgeLabel(machineActivity)}</span>
              {isActiveOpActivity(machineActivity) && (
                <button
                  type="button"
                  onClick={handleStopShot}
                  className="px-2.5 py-0.5 rounded-lg bg-red-600 hover:bg-red-500 text-white font-bold text-[11px] cursor-pointer"
                >
                  Stop
                </button>
              )}
            </div>
          )}

          {/* Main 2-Pane Cockpit Body: Recipe & Controls (Left), Expanded Live Telemetry & Full-Room Views (Right) */}
          <main className="flex-1 w-full min-h-0 flex items-stretch overflow-hidden">
            {/* Left Pane: 4 Dedicated Tabs (Coffee, Steam, Water, Maintenance) */}
            <div className={isLeftPaneCollapsed ? "hidden" : "flex h-full shrink-0"}>
              <LeftMenuPane
                activeTab={activeTab}
                onTabChange={(tab) => {
                  setActiveTab(tab);
                  setMainPaneView("graph");
                }}
                coffeeConfig={coffeeConfig}
                onCoffeeConfigChange={handleCoffeeConfigChange}
                steamConfig={steamConfig}
                onSteamConfigChange={handleSteamConfigChange}
                waterConfig={waterConfig}
                onWaterConfigChange={handleWaterConfigChange}
                maintenanceConfig={maintenanceConfig}
                onMaintenanceConfigChange={handleCockpitMaintenanceConfigChange}
                activeBean={activeBean}
                availableCoffeeSummary={availableCoffeeSummary}
                activeProfileTitle={activeProfileTitle}
                onOpenBeanDrawer={() => setMainPaneView((v) => (v === "beans" ? "graph" : "beans"))}
                onOpenProfileDrawer={() => setMainPaneView((v) => (v === "profiles" ? "graph" : "profiles"))}
                onOpenHistory={() => setMainPaneView((v) => (v === "history" ? "graph" : "history"))}
                onOpenSettings={() => handleOpenSettingsWithTab("appearance")}
                onTriggerFlush={(dur) => void handleTriggerFlush(dur)}
                machineMaintenanceConfig={machineMaintenanceConfig}
                maintenanceStatus={maintenanceStatus}
                onMachineMaintenanceConfigChange={handleMaintenanceConfigChange}
                availableCleaningProfiles={availableCleaningProfiles}
                isCleaningProfileActive={isCleaningProfileActive}
                onLoadCleaningProfile={handleLoadCleaningProfile}
                onOpenMaintenanceAssistant={(tab) => setMaintenanceModalState({ isOpen: true, tab })}
                onStartDescale={handleStartDescale}
                onStopMachine={handleStopMachine}
                machineActivity={machineActivity}
                setupIndicators={setupIndicators}
                activeEquipment={activeEquipment}
                onOpenEquipmentSelection={() => setMainPaneView((v) => (v === "equipment" ? "graph" : "equipment"))}
                onOpenSettingsEquipment={() => handleOpenSettingsWithTab("equipment")}
                activeSection={mainPaneView}
                activeGrindSetting={activeGrindSetting}
                recalledGrindEntry={recalledGrindEntry}
                onGrindSettingChange={handleGrindSettingChange}
                connectedGrinderName={connectedRuntimeGrinder?.name}
                onSendGrindToConnectedGrinder={handleSendGrindToConnectedGrinder}
                paneMode={leftPaneMode}
                onPaneModeChange={setLeftPaneMode}
                drinkWorkflows={drinkWorkflows}
                drinkCombos={drinkCombos}
                activeDrinkRun={activeDrinkRun}
                onStartDrinkWorkflow={handleStartDrinkWorkflow}
                onNextDrinkStep={() => void handleNextDrinkStep()}
                onSkipDrinkStep={handleSkipDrinkStep}
                onAbortDrinkRun={handleAbortDrinkRun}
                steamTimerPresets={steamTimerPresets}
                onApplySteamTimerPreset={handleApplySteamTimerPreset}
                recentSteams={recentSteams}
                bagShortcuts={bagShortcuts}
                onQuickSelectBean={handleQuickSelectBean}
                dontTrackNextShot={dontTrackNextShot}
                onToggleDontTrackNextShot={() => setDontTrackNextShot((v) => !v)}
                scaleWeightGrams={scale.weight}
                pluginSurfaces={pluginSurfaces.filter((s) => s.kind !== "header-button")}
                onPluginSurfaceAction={handlePluginSurfaceAction}
                shots={shots}
                theme={theme}
              />
            </div>

            {/* Divider with Centered Minimize / Maximize Toggle Handle */}
            <div
              className={
                isLeftPaneCollapsed
                  ? "relative w-5 shrink-0 z-30 flex items-center justify-center bg-slate-950/90 border-r border-slate-700/80 select-none"
                  : "relative w-0 shrink-0 z-30 flex items-center justify-center select-none"
              }
            >
              <button
                type="button"
                onClick={() => setIsLeftPaneCollapsed((collapsed) => !collapsed)}
                aria-label={isLeftPaneCollapsed ? "Restore left pane" : "Maximize main pane"}
                aria-expanded={!isLeftPaneCollapsed}
                title={isLeftPaneCollapsed ? "Restore left panel" : "Maximize main pane (hide left panel)"}
                className={
                  isLeftPaneCollapsed
                    ? "w-5 h-16 rounded-r-lg bg-slate-900/95 hover:bg-slate-800 border border-l-0 border-slate-600/90 hover:border-amber-400/80 text-amber-300 hover:text-amber-200 shadow-lg flex items-center justify-center cursor-pointer transition-all active:scale-95"
                    : "absolute left-0 -translate-x-1/2 w-6 h-14 rounded-full bg-slate-900/95 hover:bg-slate-800 border border-slate-600/90 hover:border-amber-400/80 text-slate-300 hover:text-amber-300 shadow-lg flex items-center justify-center cursor-pointer transition-all active:scale-95"
                }
              >
                {isLeftPaneCollapsed ? (
                  <ChevronRight className="w-4 h-4 shrink-0" />
                ) : (
                  <ChevronLeft className="w-4 h-4 shrink-0" />
                )}
              </button>
            </div>

            {/* Main Content Area: Seamlessly switches between Telemetry Graph and Full-Room Data Views (Beans, Profiles, Equipment, History) */}
            <div className="flex-1 min-w-0 h-full p-2 lg:p-3 overflow-hidden flex flex-col min-h-0">
              {mainPaneView === "graph" && (
                isSimplicityMode ? (
                  <div className="flex-1 min-h-0 flex flex-col gap-2">
                    <div className="flex-1 min-h-0 overflow-hidden">
                      <SimplicityMainPane
                        machine={machine}
                        isWarmingUp={isWarmingUp}
                        presets={simplicityPresets}
                        activePresetSlot={activePresetSlot}
                        onActivatePreset={handleActivatePreset}
                        onEditPreset={(slotIdx) => setEditingPresetSlot(slotIdx)}
                        lastShotSummary={lastShotSummary}
                        lastShotBean={lastShotBean}
                        lastShotProfileTitle={lastShotProfileTitle}
                        onOpenSummaryModal={() => {
                          setSummaryAutoCloseEnabled(false);
                          setShowSummaryModal(true);
                        }}
                        activeBeanName={activeBean?.name}
                        activeProfileTitle={activeProfileTitle}
                        activeDose={coffeeConfig.dose}
                        activeTargetYield={coffeeConfig.targetYield}
                        theme={theme}
                        pngConfig={pngCardConfig}
                        baristaName={activeBarista?.name}
                        baristaAvatarPresetId={
                          activeBarista?.avatar.kind === "cartoon"
                            ? activeBarista.avatar.presetId
                            : undefined
                        }
                        customerName={activeCustomer?.fullName}
                      />
                    </div>
                    <div className="w-full flex items-center justify-end gap-2 shrink-0 pt-0.5">
                      {bottomQuickControls}
                    </div>
                  </div>
                ) : (
                  <CenterStatusPane
                    machine={machine}
                    lastShotSummary={lastShotSummary}
                    lastShotBean={lastShotBean}
                    lastShotProfileTitle={lastShotProfileTitle}
                    lastShotProfileSteps={
                      lastShotProfileSteps && lastShotProfileSteps.length > 0
                        ? lastShotProfileSteps
                        : allAvailableProfiles.find(
                            (p) =>
                              p.title.trim().toLowerCase() ===
                              (lastShotProfileTitle || "").trim().toLowerCase()
                          )?.steps
                    }
                    lastShotHistory={completedShotHistory}
                    onOpenSummaryModal={() => {
                      setSummaryAutoCloseEnabled(false);
                      setShowSummaryModal(true);
                    }}
                    theme={theme}
                    pngConfig={pngCardConfig}
                    baristaName={activeBarista?.name}
                    baristaAvatarPresetId={
                      activeBarista?.avatar.kind === "cartoon"
                        ? activeBarista.avatar.presetId
                        : undefined
                    }
                    customerName={activeCustomer?.fullName}
                    isLiveConnected={machineStatus === "connected"}
                    allShots={shots}
                    lastShotId={lastShotSummary?.id || shots[0]?.id}
                    refAlertConfig={refAlertConfig}
                    onUpdateRefAlertConfig={handleUpdateRefAlertConfig}
                    pinnedRefRegistry={pinnedRefRegistry}
                    onUpdatePinnedRefRegistry={handleUpdatePinnedRefRegistry}
                    onOpenInComparator={handleOpenInMultiShotComparator}
                    isSimplicityMode={isSimplicityMode}
                    onOpenWaterSettings={() => {
                      setSettingsInitialTab("machine_care");
                      setSettingsFocusSection("water");
                      setIsSettingsOpen(true);
                    }}
                    steamConfig={steamConfig}
                    onSteamConfigChange={handleSteamConfigChange}
                    hasMilkContext={hasMilkContext}
                    onOpenSteamTab={() => {
                      setLeftPaneMode("manual");
                      setActiveTab("steam");
                      setIsLeftPaneCollapsed(false);
                      setMainPaneView("graph");
                    }}
                    onOpenHistory={() => setMainPaneView("history")}
                    footerControls={bottomQuickControls}
                  />
                )
              )}

              {mainPaneView === "beans" && (
                <BeanDrawer
                  isOpen={true}
                  embedded={true}
                  onClose={() => setMainPaneView("graph")}
                  beans={beans}
                  shots={shots}
                  activeBeanId={activeBean?.id}
                  onAddNewBag={handleAddNewBag}
                  showMadballDoser={showMadballDoser}
                  onSelectBean={(selected) => {
                    handleQuickSelectBean(selected);
                    setMainPaneView("graph");
                  }}
                  onSaveBean={(newBean) => {
                    setBeans((prev) => {
                      const updated = upsertBeanInList(prev, newBean);
                      saveBeansToStorage(updated);
                      return updated;
                    });
                    setActiveBean((prev) => (prev && prev.id === newBean.id ? newBean : prev));
                    setLastShotBean((prev) => (prev && prev.id === newBean.id ? newBean : prev));
                    if (decaid.isLiveConnected()) {
                      saveBeanToDecaid(decaid.getBaseUrl(), newBean)
                        .then((res) => {
                          if (!res) return;
                          const synced: PantaBean = {
                            ...newBean,
                            id: res.beanId || newBean.id,
                            batchId: res.batchId ?? newBean.batchId,
                          };
                          setBeans((prev) => {
                            const updated = upsertBeanInList(prev, synced, newBean.id);
                            saveBeansToStorage(updated);
                            return updated;
                          });
                          setActiveBean((prev) => {
                            if (prev && (prev.id === newBean.id || prev.id === synced.id)) {
                              if (synced.id !== prev.id) {
                                try {
                                  localStorage.setItem("pantarhei_active_bean_id", synced.id);
                                } catch {}
                              }
                              return synced;
                            }
                            return prev;
                          });
                          setLastShotBean((prev) =>
                            prev && (prev.id === newBean.id || prev.id === synced.id) ? synced : prev
                          );
                        })
                        .catch(() => {});
                    }
                  }}
                />
              )}

              {mainPaneView === "profiles" && (
                <ProfileDrawer
                  isOpen={true}
                  embedded={true}
                  onClose={() => setMainPaneView("graph")}
                  activeProfileTitle={activeProfileTitle}
                  shots={shots}
                  recentProfileUsage={recentProfileUsage}
                  onRecentProfileUsageChange={setRecentProfileUsage}
                  hiddenProfileIds={activeBarista?.profileState?.hiddenProfileIds}
                  onHiddenProfileIdsChange={(ids) => {
                    if (!activeBarista) return;
                    persistBaristas(
                      baristas.map((b) =>
                        b.id === activeBarista.id
                          ? { ...b, profileState: { ...b.profileState, hiddenProfileIds: ids } }
                          : b
                      )
                    );
                  }}
                  profileUsageCounts={activeBarista?.profileState?.profileUsageCounts}
                  activeBaristaName={activeBarista?.name}
                  onSelectProfile={(p) => {
                    setActiveProfileTitle(p.title);
                    setActiveProfile(p);
                    setRecentProfileUsage(recordRecentProfileUsage(p.title));
                    const targetDose = Number(p.target_dose) || coffeeConfig.dose;
                    const targetYield = Number(p.target_weight) || coffeeConfig.targetYield;
                    decaid.selectProfile(p, {
                      dose: targetDose,
                      targetYield: targetYield,
                      coffeeName: activeBean?.name,
                      coffeeRoaster: activeBean?.roaster,
                      beanBatchId: activeBean?.batchId,
                      beanId: activeBean?.id,
                      coffeeDetails: extractCoffeeDetails(activeBean),
                      grinderModel: activeEquipment?.grinder,
                      grinderBurrs: activeEquipment?.burrs,
                      grinderSetting: activeBean?.targetGrind,
                      basketName: activeEquipment?.basket,
                      equipment: activeEquipment,
                      steamConfig,
                      baristaId: activeBarista?.id,
                      baristaName: activeBarista?.name,
                      customerId: activeCustomer?.id,
                      customerName: activeCustomer?.fullName,
                      drinkStyle: activeCustomer?.defaultDrinkStyle,
                    });
                    persistCoffeeConfig(
                      {
                        ...coffeeConfig,
                        profileId: p.id || p.title,
                        targetYield: targetYield || coffeeConfig.targetYield,
                        dose: targetDose || coffeeConfig.dose,
                      },
                      { syncWorkflow: true }
                    );
                    try {
                      localStorage.setItem("pantarhei_active_profile_title", p.title);
                    } catch {}
                    setMainPaneView("graph");
                  }}
                    onSaveProfile={(p) => {
                    decaid
                      .saveProfile(p)
                      .then((res) => {
                        if (!res.ok && res.error) {
                          setUlNotice(res.error);
                        }
                      })
                      .catch((e) => console.warn("[PantaRhei] Error saving profile to Decaid:", e));
                  }}
                />
              )}

              {mainPaneView === "equipment" && (
                <EquipmentSelectionModal
                  isOpen={true}
                  embedded={true}
                  onClose={() => setMainPaneView("graph")}
                  inventory={effectiveEquipmentInventory}
                  selection={activeEquipment}
                  onSelectionChange={handleEquipmentSelectionChange}
                  activeBaristaName={activeBarista?.name}
                  isAdminBarista={isAdminBarista}
                  onOpenSettingsEquipment={() => {
                    setMainPaneView("graph");
                    handleOpenSettingsWithTab("equipment");
                  }}
                />
              )}

              {mainPaneView === "history" && (
                <ShotHistoryDrawer
                  isOpen={true}
                  embedded={true}
                  onClose={() => setMainPaneView("graph")}
                  shots={shots}
                  activeBeanName={activeBean?.name}
                  profiles={allAvailableProfiles}
                  refAlertConfig={refAlertConfig}
                  onUpdateRefAlertConfig={handleUpdateRefAlertConfig}
                  pinnedRefRegistry={pinnedRefRegistry}
                  onUpdatePinnedRefRegistry={handleUpdatePinnedRefRegistry}
                  initialCompareShotIds={pendingCompareShotIds}
                  onConsumeInitialCompare={() => setPendingCompareShotIds(null)}
                  onSelectShotAsReference={(selectedShot) => {
                    setCompletedShotHistory(selectedShot.telemetry);
                    const matchingBean: PantaBean = beans.find((b) => b.id === selectedShot.beanId) || createNewBeanEntry({
                      name: selectedShot.beanName,
                      roaster: selectedShot.roaster,
                      countryOfOrigin: selectedShot.countryOfOrigin || "Various",
                      process: selectedShot.process || "Washed",
                      totalGrams: 250,
                    });
                    setLastShotBean(matchingBean);
                    setLastShotProfileTitle(selectedShot.profileTitle);
                    const refProf = allAvailableProfiles.find(
                      (p) =>
                        p.title.trim().toLowerCase() ===
                        (selectedShot.profileTitle || "").trim().toLowerCase()
                    );
                    setLastShotProfileSteps(refProf?.steps);
                    setLastShotSummary({
                      id: selectedShot.id,
                      extractionTime: selectedShot.durationSeconds,
                      yieldGrams: selectedShot.actualYield,
                      peakPressure: selectedShot.peakPressure,
                      eyPercentage: selectedShot.ey,
                    });
                    setMainPaneView("graph");
                  }}
                  onRedialShot={(selectedShot) => {
                    const matchingBean = beans.find(
                      (b) => b.id === selectedShot.beanId || b.name === selectedShot.beanName
                    );
                    const nextDose =
                      selectedShot.actualDose > 0 ? selectedShot.actualDose : coffeeConfig.dose;
                    const nextYield =
                      selectedShot.targetYield > 0
                        ? selectedShot.targetYield
                        : coffeeConfig.targetYield;
                    const nextRatio = nextDose > 0 ? `1:${(nextYield / nextDose).toFixed(1)}` : "1:2.0";

                    if (matchingBean) {
                      setActiveBean(matchingBean);
                    }
                    setActiveGrindSetting(selectedShot.grindSetting || "");
                    setRecalledGrindEntry(null);
                    if (selectedShot.equipment) {
                      setActiveEquipment(selectedShot.equipment);
                      saveActiveEquipment(selectedShot.equipment);
                    }

                    // Resolve across full profile library (curated + custom): ID first, then case-insensitive title
                    const matchedProf =
                      (selectedShot.profileId &&
                        allAvailableProfiles.find((p) => p.id === selectedShot.profileId)) ||
                      allAvailableProfiles.find(
                        (p) =>
                          p.title.toLowerCase() === (selectedShot.profileTitle || "").toLowerCase()
                      );

                    if (matchedProf) {
                      setActiveProfileTitle(matchedProf.title);
                      setActiveProfile(matchedProf);
                      setRecentProfileUsage(recordRecentProfileUsage(matchedProf.title));
                      persistCoffeeConfig(
                        {
                          ...coffeeConfig,
                          dose: nextDose,
                          targetYield: nextYield,
                          ratioText: nextRatio,
                          profileId: matchedProf.id || matchedProf.title,
                        },
                        { syncWorkflow: true }
                      );
                      decaid.selectProfile(matchedProf, {
                        dose: nextDose,
                        targetYield: nextYield,
                        coffeeName: selectedShot.beanName,
                        coffeeRoaster: selectedShot.roaster,
                        beanBatchId: matchingBean?.batchId,
                        beanId: matchingBean?.id,
                        coffeeDetails: extractCoffeeDetails(matchingBean),
                        grinderModel: selectedShot.equipment?.grinder,
                        grinderSetting: selectedShot.grindSetting,
                        steamConfig,
                        baristaId: activeBarista?.id,
                        baristaName: activeBarista?.name,
                        customerId: activeCustomer?.id,
                        customerName: activeCustomer?.fullName,
                        drinkStyle: activeCustomer?.defaultDrinkStyle,
                      });
                    } else {
                      persistCoffeeConfig(
                        {
                          ...coffeeConfig,
                          dose: nextDose,
                          targetYield: nextYield,
                          ratioText: nextRatio,
                        },
                        { syncWorkflow: true }
                      );
                      setUlNotice(
                        `Profile "${selectedShot.profileTitle}" was not found in the library — kept current profile with recipe ${nextDose.toFixed(1)}g → ${nextYield.toFixed(1)}g.`
                      );
                    }
                    setActiveTab("coffee");
                    setMainPaneView("graph");
                  }}
                  onDeleteShot={(shotId) => {
                    const prevShots = shotsRef.current;
                    const prevSummary = lastShotSummary;
                    const prevCompletedHistory = completedShotHistory;
                    const prevProfileTitle = lastShotProfileTitle;
                    const prevBean = lastShotBean;

                    const updated = prevShots.filter((s) => s.id !== shotId);
                    shotsRef.current = updated;
                    setShots(updated);
                    saveShotHistoryToStorage(updated);
                    if (prevSummary?.id === shotId || (!prevSummary?.id && updated.length === 0)) {
                      const fallback = updated[0];
                      if (fallback) {
                        const nextSummary = {
                          id: fallback.id,
                          extractionTime: fallback.durationSeconds,
                          yieldGrams: fallback.actualYield,
                          peakPressure: fallback.peakPressure,
                          eyPercentage: fallback.ey,
                          dose: fallback.actualDose,
                          avgFlow: fallback.avgFlow,
                        };
                        const nextHistory = fallback.telemetry || [];
                        setLastShotSummary(nextSummary);
                        setCompletedShotHistory(nextHistory);
                        setLastShotProfileTitle(fallback.profileTitle);
                        persistLastShotCache(nextSummary, nextHistory);
                      } else {
                        setLastShotSummary(undefined);
                        setCompletedShotHistory([]);
                        persistLastShotCache(undefined, []);
                      }
                    }
                    void decaid.deleteShot(shotId).then((res) => {
                      if (res && !res.ok) {
                        const restored = prevShots.find((s) => s.id === shotId);
                        if (restored && !shotsRef.current.some((s) => s.id === shotId)) {
                          const mergedBack = [restored, ...shotsRef.current];
                          shotsRef.current = mergedBack;
                          setShots(mergedBack);
                          saveShotHistoryToStorage(mergedBack);
                        }
                        setLastShotSummary(prevSummary);
                        setCompletedShotHistory(prevCompletedHistory);
                        setLastShotProfileTitle(prevProfileTitle);
                        setLastShotBean(prevBean);
                        persistLastShotCache(prevSummary, prevCompletedHistory);
                        setUlNotice(
                          "Could not delete shot from Decaid server — restored shot. Tap delete again to retry."
                        );
                      }
                    });
                  }}
                  onUpdateShot={handleUpdateShot}
                  theme={theme}
                  baristas={baristas}
                  customers={customers}
                  activeBaristaId={activeBaristaId}
                />
              )}
            </div>
          </main>
        </div>
      )}

      {/* Pop-Up System Controls Drawer (anchored above bottom-right footer bar; zero graph overlap) */}
      {canShowBottomControls && isSystemDrawerOpen && (
        <>
          <div
            className="fixed inset-0 z-40 bg-black/25 backdrop-blur-[1px]"
            onClick={() => setIsSystemDrawerOpen(false)}
          />
          <div
            role="dialog"
            aria-label="Quick System Controls"
            className="fixed bottom-16 right-4 z-50 w-[300px] sm:w-[320px] rounded-2xl bg-decent-surface/95 border border-decent-border shadow-2xl backdrop-blur-md p-3.5"
          >
            <div className="flex items-center justify-between pb-2.5 mb-2.5 border-b border-decent-border/60">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                  System Controls
                </h3>
                <p className="text-[10px] text-decent-muted">Machine &amp; App Actions</p>
              </div>
              <button
                type="button"
                onClick={() => setIsSystemDrawerOpen(false)}
                aria-label="Close System Controls"
                className="w-7 h-7 rounded-lg bg-decent-dark/70 hover:bg-slate-800 border border-decent-border/60 text-decent-muted hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setIsSystemDrawerOpen(false);
                  setManualScreensaverCount((c) => c + 1);
                }}
                disabled={isMachineActive}
                aria-label="Sleep (Screensaver)"
                title="Trigger Screensaver (Sleep)"
                className="flex flex-col items-center justify-center gap-1.5 py-3.5 px-2 rounded-xl bg-decent-dark/80 hover:bg-indigo-950/70 border border-indigo-400/60 text-indigo-300 hover:text-indigo-200 shadow-md active:scale-95 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Moon className="w-6 h-6" />
                <span className="text-[11px] font-semibold">Sleep</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsSystemDrawerOpen(false);
                  handleOpenSettingsWithTab("appearance");
                }}
                aria-label="Open Settings"
                title={
                  setupIndicators.settings
                    ? "Settings · Complete initial Gear & Prep / Maintenance setup"
                    : "Settings"
                }
                className="relative flex flex-col items-center justify-center gap-1.5 py-3.5 px-2 rounded-xl bg-decent-dark/80 hover:bg-slate-800 border border-sky-400/60 text-sky-300 hover:text-white shadow-md active:scale-95 transition-all cursor-pointer"
              >
                {setupIndicators.settings && (
                  <span
                    aria-hidden="true"
                    className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-rose-500 ring-2 ring-slate-950 shadow-[0_0_8px_rgba(244,63,94,0.85)] pointer-events-none"
                  />
                )}
                <Settings className="w-6 h-6" />
                <span className="text-[11px] font-semibold">Settings</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsSystemDrawerOpen(false);
                  exitDecaidSkin();
                }}
                aria-label="Exit PantaRhei"
                title="Exit PantaRhei to Decaid"
                className="flex flex-col items-center justify-center gap-1.5 py-3.5 px-2 rounded-xl bg-decent-dark/80 hover:bg-rose-950/70 border border-rose-500/60 text-rose-300 hover:text-rose-200 shadow-md active:scale-95 transition-all cursor-pointer"
              >
                <LogOut className="w-6 h-6" />
                <span className="text-[11px] font-semibold">Exit</span>
              </button>
            </div>
          </div>
        </>
      )}

      {/* Post-Shot Summary Modal */}
      {showSummaryModal && !isExtracting && (() => {
        const modalShot =
          summaryShot ??
          (lastShotSummary?.id ? shots.find((s) => s.id === lastShotSummary.id) : undefined) ??
          shots[0];
        const modalBean =
          (modalShot && beans.find((b) => b.id === modalShot.beanId || b.name === modalShot.beanName)) ||
          lastShotBean ||
          activeBean;
        const modalProfileSteps =
          allAvailableProfiles.find(
            (p) =>
              p.title.trim().toLowerCase() ===
              (modalShot?.profileTitle || lastShotProfileTitle || activeProfileTitle).trim().toLowerCase()
          )?.steps ||
          lastShotProfileSteps ||
          activeProfile?.steps;
        const modalGrinderParts = [
          modalShot?.equipment?.grinder || activeEquipment?.grinder,
          modalShot?.equipment?.burrs || activeEquipment?.burrs,
          (modalShot?.grindSetting || modalBean?.targetGrind)
            ? `@ ${modalShot?.grindSetting || modalBean?.targetGrind}`
            : "",
        ].filter(Boolean);
        return (
          <PostShotSummaryModal
            history={
              completedShotHistory.length > 0
                ? completedShotHistory
                : modalShot?.telemetry && modalShot.telemetry.length > 0
                ? modalShot.telemetry
                : telemetryHistory
            }
            bean={modalBean}
            dose={modalShot?.actualDose || coffeeConfig.dose}
            targetYield={modalShot?.targetYield || coffeeConfig.targetYield}
            shotId={modalShot?.id}
            profileTitle={modalShot?.profileTitle || lastShotProfileTitle || activeProfileTitle}
            profileSteps={modalProfileSteps}
            shotTimestamp={modalShot?.timestamp}
            grinderSummary={modalGrinderParts.join(" · ") || undefined}
            initialTds={modalShot?.tds}
            initialRating={modalShot?.rating}
            initialTags={modalShot?.tags}
            isGoldenShot={Boolean(modalShot?.isGoldenShot)}
            onToggleGoldenShot={(nextGolden) => {
              const target = summaryShot ?? shotsRef.current[0];
              if (target) {
                const updatedShot: ShotRecord = { ...target, isGoldenShot: nextGolden };
                setSummaryShot(updatedShot);
                handleUpdateShot(updatedShot);
              }
            }}
            onClose={() => {
              setSummaryShot(null);
              setSummaryAutoCloseEnabled(false);
              setShowSummaryModal(false);
            }}
            autoCloseSeconds={
              summaryAutoCloseEnabled ? barDisplayPrefs.postShotAutoCloseSeconds : 0
            }
            onUpdateShot={(updatedSensory) => {
              const target = summaryShot ?? shotsRef.current[0];
              if (target) {
                const updatedShot: ShotRecord = {
                  ...target,
                  tds: updatedSensory.tds,
                  ey: updatedSensory.ey,
                  rating: updatedSensory.rating,
                  tags: updatedSensory.tags,
                };
                handleUpdateShot(updatedShot);
              }
            }}
            theme={theme}
            pngConfig={pngCardConfig}
            baristaName={(modalShot?.extras?.baristaName as string | undefined) || activeBarista?.name}
            baristaAvatarDataUrl={activeBaristaAvatarUrl}
            baristaAvatarPresetId={
              activeBarista?.avatar.kind === "cartoon"
                ? activeBarista.avatar.presetId
                : undefined
            }
            customerId={(modalShot?.extras?.customerId as string | undefined) || activeCustomer?.id || null}
            customerName={(modalShot?.extras?.customerName as string | undefined) || activeCustomer?.fullName}
            customers={customers}
            onCustomerChange={(nextCustId) => {
              persistActiveCustomerId(nextCustId);
              const nextCust = nextCustId ? customers.find((c) => c.id === nextCustId) : null;
              if (modalShot) {
                const nextExtras = { ...(modalShot.extras || {}) };
                if (nextCust) {
                  nextExtras.customerId = nextCust.id;
                  nextExtras.customerName = nextCust.fullName;
                  nextExtras.drinkStyle = nextCust.defaultDrinkStyle;
                } else {
                  delete nextExtras.customerId;
                  delete nextExtras.customerName;
                  delete nextExtras.drinkStyle;
                }
                const updated: ShotRecord = { ...modalShot, extras: nextExtras };
                handleUpdateShot(updated);
                setSummaryShot(updated);
              }
            }}
            allShots={shots}
            refAlertConfig={refAlertConfig}
            onUpdateRefAlertConfig={handleUpdateRefAlertConfig}
            pinnedRefRegistry={pinnedRefRegistry}
            onUpdatePinnedRefRegistry={handleUpdatePinnedRefRegistry}
            onOpenInComparator={handleOpenInMultiShotComparator}
          />
        );
      })()}

      {/* Settings Modal */}
      <SettingsModal
        isOpen={isSettingsOpen}
        focusSection={settingsFocusSection}
        onClose={() => {
          setIsSettingsOpen(false);
          setSettingsFocusSection(null);
        }}
        theme={theme}
        onThemeChange={handleThemeChange}
        headerConfig={headerConfig}
        onHeaderConfigChange={handleHeaderConfigChange}
        clockPaletteId={clockPaletteId}
        onClockPaletteChange={handleClockPaletteChange}
        fluidEnabled={fluidEnabled}
        onFluidEnabledChange={handleFluidEnabledChange}
        fluidDockConfig={fluidDockConfig}
        onFluidDockConfigChange={handleFluidDockConfigChange}
        screensaverConfig={screensaverConfig}
        onScreensaverConfigChange={setScreensaverConfig}
        beans={beans}
        onBeansChange={(newBeans) => {
          setBeans(newBeans);
          saveBeansToStorage(newBeans);
        }}
        shots={shots}
        onShotsChange={(nextShots) => {
          shotsRef.current = nextShots;
          setShots(nextShots);
        }}
        cockpitConfigs={{
          coffee: coffeeConfig,
          steam: steamConfig,
          water: waterConfig,
          maintenance: maintenanceConfig,
        }}
        onCockpitConfigsChange={(cfgs) => {
          if (cfgs.coffee) handleCoffeeConfigChange(cfgs.coffee);
          if (cfgs.steam) handleSteamConfigChange(cfgs.steam);
          if (cfgs.water) handleWaterConfigChange(cfgs.water);
          if (cfgs.maintenance) handleCockpitMaintenanceConfigChange(cfgs.maintenance);
        }}
        equipmentInventory={equipmentInventory}
        onEquipmentInventoryChange={handleEquipmentInventoryChange}
        maintenanceConfig={machineMaintenanceConfig}
        onMaintenanceConfigChange={handleMaintenanceConfigChange}
        onNavigateToMaintenanceContext={handleNavigateToMaintenanceContext}
        availableCleaningProfiles={availableCleaningProfiles}
        setupIndicators={setupIndicators}
        onMarkGearConfigured={() => markSetupConfigured("gearConfigured")}
        onMarkMaintenanceConfigured={() => markSetupConfigured("maintenanceConfigured")}
        barDisplayPrefs={barDisplayPrefs}
        onBarDisplayPrefsChange={handleBarDisplayPrefsChange}
        stopPredictionStore={stopPredictionStore}
        onStopPredictionStoreChange={handleStopPredictionStoreChange}
        gatewayMode={gatewayMode}
        onSetGatewayMode={handleSetGatewayMode}
        activePluginSurfaceCount={pluginSurfaces.length}
        initialTab={settingsInitialTab}
        onImportData={handleImportMigratedData}
        pngCardConfig={pngCardConfig}
        onPngCardConfigChange={handlePngCardConfigChange}
        baristas={baristas}
        activeBaristaId={activeBaristaId}
        activeBarista={activeBarista}
        baristaStartupPolicy={baristaStartupPolicy}
        onBaristaStartupPolicyChange={handleBaristaStartupPolicyChange}
        onAddBarista={() => setEditingBaristaState({ isOpen: true, barista: null })}
        onEditBarista={(b) => setEditingBaristaState({ isOpen: true, barista: b })}
        onDeleteBarista={handleDeleteBarista}
        onSetAdminBarista={handleSetAdminBarista}
        onSwitchBarista={(id) => switchActiveBarista(id)}
        onBaristasChange={persistBaristas}
        onUpdateBaristaToolOverrides={handleUpdateBaristaToolOverrides}
        customers={customers}
        activeCustomerId={activeCustomerId}
        onCustomersChange={persistCustomers}
        onSelectCustomer={persistActiveCustomerId}
        onOpenAddCustomer={() => {
          setCustomerDrawerInitialMode("new");
          setIsCustomerDrawerOpen(true);
        }}
        decaidGrinders={decaidGrinders}
        connectedGrinderName={connectedRuntimeGrinder?.name}
        onSyncDecaidGrinders={handleSyncDecaidGrinders}
        onCreateDecaidGrinder={handleCreateDecaidGrinder}
        aiConfig={aiConfig}
        onAiConfigChange={handleAiConfigChange}
        soundPrefs={soundPrefs}
        onSoundPrefsChange={handleSoundPrefsChange}
        refAlertConfig={refAlertConfig}
        onUpdateRefAlertConfig={handleUpdateRefAlertConfig}
        pinnedRefRegistry={pinnedRefRegistry}
        onUpdatePinnedRefRegistry={handleUpdatePinnedRefRegistry}
        isSimplicityMode={isSimplicityMode}
        onSimplicityModeChange={(next) => {
          setIsSimplicityMode(next);
          setIsLeftPaneCollapsed(next);
          if (next) setMainPaneView("graph");
          saveSimplicityMode(next);
          void decaidStore.set("simplicity_mode", next);
        }}
        simplicityPresets={simplicityPresets}
        onSimplicityPresetsChange={(next) => {
          setSimplicityPresets(next);
          saveSimplicityPresets(next);
          void decaidStore.set("simplicity_presets", next);
        }}
        grindMemory={grindMemory}
        onGrindMemoryChange={(next) => {
          setGrindMemory(next);
          saveGrindMemory(next);
          void decaidStore.set(GRIND_MEMORY_STORE_KEY, next);
        }}
        onReloadFromDecaidKv={handleReloadFromDecaidKv}
        isMadballEnabled={madballEnabledPref}
        onMadballEnabledChange={(v) => {
          setMadballEnabledPref(v);
          saveMadballEnabledPref(v);
        }}
        madballPrefs={madballPrefs}
        onMadballPrefsChange={(next) => {
          setMadballPrefs(next);
          saveMadballPrefs(next);
        }}
        onMadballPluginStatusChange={setMadballPluginInstalled}
        onOpenMadballDoser={(tab) => {
          setMadballEnabledPref(true);
          saveMadballEnabledPref(true);
          setMadballInitialTab(tab ?? "dosing");
          setIsSettingsOpen(false);
          setIsMadballDoserOpen(true);
        }}
        canViewPrivateDetails={isAdminBarista}
      />

      {/* Pre-Shot Stop-at-Weight Scale Warning Modal */}
      {scalePreShotWarning && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 select-none">
          <div className="w-[460px] max-w-[95vw] rounded-3xl bg-decent-surface border border-amber-500/50 shadow-2xl p-5 space-y-4">
            <div className="flex items-start space-x-3">
              <div className="w-10 h-10 rounded-2xl bg-amber-500/20 border border-amber-400/50 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-amber-400" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">No Primary Espresso Scale Connected</h3>
                <p className="text-xs text-decent-muted mt-1 leading-relaxed">
                  Stop-at-Weight (<span className="font-mono text-amber-300">{scalePreShotWarning.targetYield.toFixed(1)}g</span> on{" "}
                  <span className="text-white font-semibold">{scalePreShotWarning.profileTitle}</span>) cannot auto-stop without an active primary BLE scale.
                </p>
              </div>
            </div>

            {scalePreShotWarning.error && (
              <div className="p-2.5 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200">
                {scalePreShotWarning.error}
              </div>
            )}

            {(() => {
              const vs = predictVirtualScaleTargetVolumeMl(stopPredictionStore, {
                beanName: activeBean?.name,
                profileTitle: scalePreShotWarning.profileTitle,
                dose: coffeeConfig.dose,
                targetYield: scalePreShotWarning.targetYield,
              });
              return (
                <div className="p-2.5 rounded-xl bg-sky-950/40 border border-sky-500/40 flex items-center justify-between gap-2 text-xs">
                  <div className="text-sky-200">
                    <strong>Virtual Scale fallback:</strong> stop at{" "}
                    <span className="font-mono font-bold text-white">~{vs.targetVolumeMl} ml</span>{" "}
                    <span className="text-[10px] text-sky-300/80">
                      ({vs.confidence === "learned" ? `learned · ${vs.sampleCount} shots` : "estimated"})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const targetProf = activeProfile;
                      if (targetProf) {
                        void decaid.selectProfile({
                          ...targetProf,
                          target_volume: vs.targetVolumeMl,
                        });
                      }
                      setScalePreShotWarning(null);
                      setUlNotice(`Virtual Scale active — target volume set to ${vs.targetVolumeMl} ml.`);
                      void handleStartAction({ bypassScaleWarning: true });
                    }}
                    className="px-2.5 py-1 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-[11px] shrink-0 cursor-pointer"
                  >
                    Pull ~{vs.targetVolumeMl}ml
                  </button>
                </div>
              );
            })()}

            <div className="flex items-center justify-end gap-2 pt-1 flex-wrap">
              <button
                type="button"
                onClick={() => setScalePreShotWarning(null)}
                className="px-3.5 py-2 rounded-xl bg-decent-card border border-decent-border text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={scalePreShotWarning.isReconnecting}
                onClick={async () => {
                  setScalePreShotWarning((prev) =>
                    prev ? { ...prev, isReconnecting: true, error: undefined } : prev
                  );
                  const ok = await decaid.reconnectPreferredScale({ triggerScan: true });
                  if (ok || decaid.getScaleStatus() === "connected") {
                    setScalePreShotWarning(null);
                    void handleStartAction({ bypassScaleWarning: true });
                  } else {
                    setScalePreShotWarning((prev) =>
                      prev
                        ? {
                            ...prev,
                            isReconnecting: false,
                            error: "Could not reconnect preferred scale. Check scale power/Bluetooth or pull manually.",
                          }
                        : prev
                    );
                  }
                }}
                className="px-3.5 py-2 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/60 text-sky-200 text-xs font-bold flex items-center space-x-1.5 cursor-pointer disabled:opacity-50"
              >
                <Scale className="w-3.5 h-3.5" />
                <span>{scalePreShotWarning.isReconnecting ? "Connecting Scale..." : "Reconnect Scale & Brew"}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setScalePreShotWarning(null);
                  void handleStartAction({ bypassScaleWarning: true });
                }}
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-bold cursor-pointer"
              >
                Pull Anyway (Manual Stop)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Barista Switcher Modal */}
      <BaristaSwitcherModal
        isOpen={isBaristaSwitcherOpen}
        baristas={baristas}
        customers={customers}
        activeBaristaId={activeBaristaId}
        isMachineBusy={isMachineActive}
        onClose={() => setIsBaristaSwitcherOpen(false)}
        onSelectBarista={(id) => {
          switchActiveBarista(id);
          setIsBaristaSwitcherOpen(false);
        }}
        onOpenAddBarista={() => {
          setIsBaristaSwitcherOpen(false);
          setEditingBaristaState({ isOpen: true, barista: null });
        }}
        onOpenEditBarista={(b) => {
          setIsBaristaSwitcherOpen(false);
          setEditingBaristaState({ isOpen: true, barista: b });
        }}
        onOpenScanQr={() => setQrScannerState({ isOpen: true, mode: "barista" })}
        onOpenManageInSettings={() => {
          setIsBaristaSwitcherOpen(false);
          handleOpenSettingsWithTab("baristas");
        }}
      />

      {/* Guided Cleaning & Descale Assistant Modal */}
      <MaintenanceAssistantModal
        isOpen={maintenanceModalState.isOpen}
        initialTab={maintenanceModalState.tab}
        onClose={() => setMaintenanceModalState((prev) => ({ ...prev, isOpen: false }))}
        theme={theme}
        maintenanceConfig={machineMaintenanceConfig}
        maintenanceStatus={maintenanceStatus}
        onMaintenanceConfigChange={handleMaintenanceConfigChange}
        availableCleaningProfiles={availableCleaningProfiles}
        isCleaningProfileActive={isCleaningProfileActive}
        activeProfileTitle={activeProfileTitle}
        onLoadCleaningProfile={handleLoadCleaningProfile}
        onRestoreEspressoProfile={handleRestoreEspressoProfile}
        onTriggerFlush={handleTriggerFlush}
        onStartDescale={handleStartDescale}
        onStartAirPurge={handleStartAirPurge}
        onStopMachine={handleStopMachine}
        machineActivity={machineActivity}
      />

      {/* Barista Create / Edit Modal */}
      <BaristaEditorModal
        isOpen={editingBaristaState.isOpen}
        editingBarista={editingBaristaState.barista}
        existingBaristas={baristas}
        customers={customers}
        profiles={allAvailableProfiles}
        beans={beans}
        canManageAdmin={isAdminBarista}
        onClose={() => setEditingBaristaState({ isOpen: false, barista: null })}
        onSave={handleSaveBaristaEditor}
        onLinkBaristaAsCustomer={handleLinkBaristaAsCustomer}
      />

      {/* Customer (Drinker) Directory & Preferences Modal */}
      {(() => {
        const handleRedialCustomerShot = (selectedShot: ShotRecord) => {
          const matchingBean = beans.find(
            (b) => b.id === selectedShot.beanId || b.name === selectedShot.beanName
          );
          if (matchingBean) setActiveBean(matchingBean);
          setActiveProfileTitle(selectedShot.profileTitle);
          const matchedProf = allAvailableProfiles.find(
            (p) => p.title.toLowerCase() === selectedShot.profileTitle.toLowerCase()
          );
          if (matchedProf) {
            setActiveProfile(matchedProf);
            decaid.selectProfile(matchedProf, {
              dose: selectedShot.actualDose,
              targetYield: selectedShot.targetYield,
              coffeeName: selectedShot.beanName,
              coffeeRoaster: selectedShot.roaster,
              beanId: matchingBean?.id,
              baristaId: activeBarista?.id,
              baristaName: activeBarista?.name,
              customerId: activeCustomer?.id,
              customerName: activeCustomer?.fullName,
              drinkStyle: activeCustomer?.defaultDrinkStyle,
            });
          }
          persistCoffeeConfig(
            {
              ...coffeeConfig,
              dose: selectedShot.actualDose,
              targetYield: selectedShot.targetYield,
            },
            { syncWorkflow: true }
          );
          setIsCustomerDrawerOpen(false);
          setCustomerSummaryModal((prev) => ({ ...prev, isOpen: false }));
        };
        const summaryTargetCustomer =
          customers.find((c) => c.id === customerSummaryModal.customerId) || activeCustomer;
        return (
          <>
            <CustomerDrawerModal
              isOpen={isCustomerDrawerOpen}
              initialMode={customerDrawerInitialMode}
              customers={customers}
              activeCustomerId={activeCustomerId}
              beans={beans}
              profiles={allAvailableProfiles}
              shots={shots}
              workflows={drinkWorkflows}
              onClose={() => {
                setIsCustomerDrawerOpen(false);
                setCustomerDrawerInitialMode("browse");
              }}
              onSaveCustomer={handleSaveCustomer}
              onDeleteCustomer={handleDeleteCustomer}
              onServeCustomer={handleServeCustomer}
              onClearActiveCustomer={() => persistActiveCustomerId(null)}
              onOpenScanQr={() => setQrScannerState({ isOpen: true, mode: "customer" })}
              onLinkCustomerAsBarista={handleLinkCustomerAsBarista}
              canViewPrivateDetails={Boolean(activeBarista?.isAdmin)}
              onRedialShot={handleRedialCustomerShot}
            />

            <CustomerSummaryModal
              isOpen={customerSummaryModal.isOpen}
              customer={summaryTargetCustomer}
              customers={customers}
              baristas={baristas}
              contextMode={customerSummaryModal.mode}
              beans={beans}
              profiles={allAvailableProfiles}
              shots={shots}
              canViewPrivateDetails={Boolean(activeBarista?.isAdmin)}
              onClose={() => setCustomerSummaryModal((prev) => ({ ...prev, isOpen: false }))}
              onSelectCustomer={(cust) => {
                handleServeCustomer(cust, false);
                setCustomerSummaryModal({ isOpen: true, customerId: cust.id, mode: "profile" });
              }}
              onLoadUsual={(cust) => handleServeCustomer(cust, true)}
              onOpenScanQr={() => {
                setCustomerSummaryModal((prev) => ({ ...prev, isOpen: false }));
                setQrScannerState({ isOpen: true, mode: "customer" });
              }}
              onOpenAddCustomer={() => {
                setCustomerSummaryModal((prev) => ({ ...prev, isOpen: false }));
                setCustomerDrawerInitialMode("new");
                setIsCustomerDrawerOpen(true);
              }}
              onOpenDirectory={() => {
                setCustomerSummaryModal((prev) => ({ ...prev, isOpen: false }));
                setCustomerDrawerInitialMode("browse");
                setIsCustomerDrawerOpen(true);
              }}
              onSignOutCustomer={() => {
                persistActiveCustomerId(null);
                setCustomerSummaryModal({ isOpen: false, customerId: null, mode: "profile" });
              }}
              onRedialShot={handleRedialCustomerShot}
            />
          </>
        );
      })()}

      {/* 2-Way Identity QR Scanner Modal (Camera + Emulator/Token Input) */}
      <QrScannerModal
        isOpen={qrScannerState.isOpen}
        mode={qrScannerState.mode}
        baristas={baristas}
        customers={customers}
        onClose={() => setQrScannerState((prev) => ({ ...prev, isOpen: false }))}
        onScanResolved={handleScanQrResolved}
      />

      {/* Ambient Screensaver Overlay */}
      <ScreensaverOverlay
        config={screensaverConfig}
        cafeHeader={headerConfig}
        isMachineActive={isMachineActive || isFirmwareFlashing || machineActivity.kind === "fwUpgrade"}
        isMachineSleeping={machineActivity.kind === "sleeping" && !isFirmwareFlashing}
        manualTriggerCount={manualScreensaverCount}
        onActiveChange={setIsScreensaverActive}
        onScreensaverActivate={handleScreensaverActivate}
        onScreensaverWake={handleScreensaverWake}
      />

      {/* Non-blocking Decaid Hardware Status Popover */}
      <DeviceStatusPopover
        isOpen={isDevicePopoverOpen}
        onClose={() => setIsDevicePopoverOpen(false)}
        onOpenConnectionSettings={() => handleOpenSettingsWithTab("pairing")}
        onOpenMadballDoser={() => {
          setMadballInitialTab("dosing");
          setIsMadballDoserOpen(true);
        }}
        showMadballDoser={showMadballDoser}
        theme={theme}
        onToggleTheme={handleToggleTheme}
      />

      {/* Madball MD1 Single-Dose Station (Quick Access from Hardware Popover) */}
      <MadballDoserModal
        isOpen={isMadballDoserOpen}
        onClose={() => setIsMadballDoserOpen(false)}
        initialTab={madballInitialTab}
        madballPrefs={madballPrefs}
        onMadballPrefsChange={(next) => {
          setMadballPrefs(next);
          saveMadballPrefs(next);
        }}
        onManualDisconnectChange={(paused) => {
          madballManualDisconnectRef.current = paused;
        }}
        onPluginInstalled={() => {
          setMadballPluginInstalled(true);
          setMadballEnabledPref(true);
          saveMadballEnabledPref(true);
        }}
        coffeeContext={
          activeBean
            ? {
                name: activeBean.name,
                roaster: activeBean.roaster,
                targetDoseGrams: activeBean.targetDose || coffeeConfig.dose || 18.0,
                existingPortions: activeBean.singleDosePortions ?? 0,
                existingRemainingGrams: activeBean.remainingGrams ?? 0,
                bagTotalGrams: activeBean.totalGrams ?? 0,
                isUndosedBag: !(
                  typeof activeBean.singleDosePortions === "number" &&
                  activeBean.singleDosePortions > 0
                ),
                mode: "bean",
              }
            : {
                name: "",
                targetDoseGrams: coffeeConfig.dose || 18.0,
                mode: "standalone",
              }
        }
        onApplyToCoffee={
          activeBean
            ? (result: MadballApplyResult) => {
                const updatedBean: PantaBean =
                  result.action === "deduct_single"
                    ? deductBeanDose(activeBean, result.addedGrams)
                    : {
                        ...activeBean,
                        weightTracked: true,
                        singleDosePortions: result.singleDosePortions,
                        remainingGrams: result.totalWeighedGrams,
                        totalGrams:
                          result.applyMode === "replace"
                            ? result.totalWeighedGrams
                            : Math.max(activeBean.totalGrams || 0, result.totalWeighedGrams),
                        targetDose: result.targetDoseGrams,
                        updatedAt: new Date().toISOString(),
                      };
                setBeans((prev) => {
                  const next = upsertBeanInList(prev, updatedBean);
                  saveBeansToStorage(next);
                  return next;
                });
                setActiveBean(updatedBean);
                if (decaid.isLiveConnected()) {
                  void saveBeanToDecaid(decaid.getBaseUrl(), updatedBean);
                }
              }
            : undefined
        }
      />

      {/* Simplicity Mode Quick-Shot Preset Editor */}
      {editingPresetSlot !== null && (
        <PresetEditorModal
          isOpen={true}
          slotIndex={editingPresetSlot}
          initialPreset={simplicityPresets[editingPresetSlot]}
          beans={beans}
          profiles={allAvailableProfiles}
          workflows={drinkWorkflows}
          currentBean={activeBean}
          currentProfileTitle={activeProfileTitle}
          currentDose={coffeeConfig.dose}
          currentOutput={coffeeConfig.targetYield}
          onClose={() => setEditingPresetSlot(null)}
          onSave={(presetData) => handleSavePresetSlot(editingPresetSlot, presetData)}
          onClear={() => handleClearPresetSlot(editingPresetSlot)}
        />
      )}
    </div>
  );
}

export default App;

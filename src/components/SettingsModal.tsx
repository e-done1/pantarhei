import React, { useState, useEffect, useMemo, useRef } from "react";
import { ScrollHintArea } from "./ScrollHintArea.tsx";
import {
  SETTINGS_GROUPS,
  getDefaultTabForGroup,
  getSettingsGroupForTab,
  getSubTabsForGroup,
  type SettingsMainGroupId,
  type SettingsTabId,
} from "../utils/settingsNavigation.ts";
import type { CafeHeaderConfig } from "../types/header.ts";
import { calculateHeaderFit } from "../services/headerFit.ts";
import { CLOCK_PALETTES } from "./DigitalClock.tsx";
import { decaid } from "../services/decaidConnection.ts";
import type {
  MachineConnectionStatus,
  DE1MachineInfo,
  DiscoveredMachine,
  PairedScaleInfo,
  DiscoveredScale,
} from "../types/device.ts";
import { SUPPORTED_SCALE_MODELS } from "../types/device.ts";
import {
  SCREENSAVER_IDLE_MAX_MINUTES,
  SCREENSAVER_IDLE_MIN_MINUTES,
  SCREENSAVER_IDLE_STEP_MINUTES,
  loadScreensaverConfigFromStorage,
  normalizeScreensaverCafeBrandMode,
  normalizeScreensaverIdleTimeoutMinutes,
  saveScreensaverConfigToStorage,
  type ScreensaverCafeBrandMode,
  type ScreensaverConfig,
} from "../types/screensaver.ts";
import type { DecaidPluginManifest } from "../types/plugin.ts";
import {
  loadPluginsFromStorage,
  savePluginsToStorage,
  discoverDecaidPlugins,
  setDecaidPluginEnabled,
} from "../types/plugin.ts";
import {
  loadCustomProfilesFromStorage,
  saveCustomProfilesToStorage,
  type ProfileItem,
} from "../types/profile.ts";
import type { PantaBean } from "../types/bean.ts";
import {
  loadBeansFromStorage,
  saveBeansToStorage,
} from "../types/bean.ts";
import {
  loadEquipmentInventory,
  saveEquipmentInventory,
  loadActiveEquipment,
  saveActiveEquipment,
  getFreezerSlowdownFactor,
  type EquipmentInventory,
  type FreezerEquipmentItem,
} from "../types/equipment.ts";
import type { ShotRecord } from "../types/shot.ts";
import { saveShotHistoryToStorage } from "../types/shot.ts";
import type {
  CoffeeTabConfig,
  SteamTabConfig,
  WaterTabConfig,
  MaintenanceTabConfig,
} from "../types/cockpitTabs.ts";
import type {
  PantaRheiSettingsPayload,
  PantaRheiBackupEnvelope,
  ImportPreviewResult,
  ImportStrategy,
} from "../types/backup.ts";
import { previewBackupImport, mergeProfiles, mergeShots, mergeBeans } from "../types/backup.ts";
import {
  syncFromDecaidGateway,
  type DecaidGatewaySyncResult,
} from "../services/legacyMigration.ts";
import { seedBundledProfilesToDecaid } from "../services/profileSeeder.ts";
import {
  assembleBackupSettingsPayload,
  buildBackupEnvelope,
  downloadBackupFile,
  downloadDecaidFullArchive,
  importDecaidFullArchive,
  pushBackupToNetworkDevice,
  saveAutoBackup,
  getAutoBackups,
  executeBackupImport,
  mergeBaristasList,
  mergeCustomersList,
  loadSettingsSnapshotsFromDecaid,
  saveSettingsSnapshotToDecaid,
  deleteSettingsSnapshotFromDecaid,
  type AutoBackupEntry,
  type SettingsSnapshotEntry,
} from "../services/backupManager.ts";
import {
  WATER_REFILL_MIN_RAW_MM,
  WATER_REFILL_MAX_RAW_MM,
  WATER_REFILL_PRESETS,
  DE1_WATER_TANK_MAX_ML,
  applyWaterLevelCorrection,
  waterMmToMl,
  clampRefillRawMm,
  loadWaterRefillPrefs,
  saveWaterRefillPrefs,
  type WaterRefillPrefs,
} from "../utils/waterLevel.ts";
import {
  FLUID_DOCK_SIZE_OPTIONS,
  FLUID_DOCK_OPACITY_OPTIONS,
  DEFAULT_FLUID_DOCK_CONFIG,
  resolveEffectiveFluidSize,
  type FluidDockConfig,
  type FluidDockOpacityPercent,
  type FluidDockSizePercent,
} from "../utils/fluidDockConfig.ts";
import {
  collectLocalSettingsBundle,
  applySettingsBundleToLocal,
  scheduleSettingsBundleSync,
} from "../services/settingsPersistence.ts";
import type { SimplicityPresetSlots } from "../types/presets.ts";
import type { GrindMemoryEntry } from "../services/grindersService.ts";
import {
  loadDYESettings,
  saveDYESettings,
  syncHistoryToDYE,
  type DYEPluginConfig,
} from "../services/dyeBridge.ts";
import {
  loadVisualizerSettings,
  saveVisualizerSettings,
  persistVisualizerSettings,
  testVisualizerConnection,
  type VisualizerPluginConfig,
} from "../services/visualizerBridge.ts";
import {
  buildCompanionApkDownloadUrl,
  buildCompanionShareUrl,
  buildIosSiriShortcutGuide,
  ensureCompanionSession,
  publishCompanionTransferPackage,
} from "../services/companionBridge.ts";
import { decaidStore } from "../services/decaidStore.ts";
import {
  DRINK_COMBOS_STORE_KEY,
  DRINK_WORKFLOWS_STORE_KEY,
  STEAM_TIMER_PRESETS_STORE_KEY,
  loadDrinkCombosFromStorage,
  loadDrinkWorkflowsFromStorage,
  loadSteamTimerPresetsFromStorage,
  saveDrinkCombosToStorage,
  saveDrinkWorkflowsToStorage,
  saveSteamTimerPresetsToStorage,
} from "../types/drinkWorkflow.ts";
import {
  AI_TOOL_LABELS,
  ALL_SAFE_AI_TOOLS,
  DEFAULT_AI_CONFIG,
  normalizeAiConfig,
  type AiConfig,
} from "../types/aiConfig.ts";
import { testGeminiConnection } from "../services/geminiAiService.ts";
import { generateUUID } from "../types/bean.ts";
import QRCode from "qrcode";
import {
  X,
  Sparkles,
  Droplets,
  Sliders,
  Type,
  Clock,
  Eye,
  Coffee,
  Scale,
  Wifi,
  Bluetooth,
  RefreshCw,
  Moon,
  Sun,
  Battery,
  Check,
  AlertTriangle,
  Monitor,
  Folder,
  Puzzle,
  ExternalLink,
  Download,
  Upload,
  Database,
  HardDrive,
  Settings as SettingsIcon,
  Send,
  CheckCircle2,
  Layers,
  ArrowLeft,
  ShieldCheck,
  Wrench,
  Plus,
  Cpu,
  FolderOpen,
  Snowflake,
  Trash2,
  Image as ImageIcon,
  User,
  Users,
  Crown,
  QrCode,
  Search,
  Lock,
  Smartphone,
  Mic,
  Volume2,
  Play,
  RotateCcw,
  Archive,
  ChevronDown,
} from "lucide-react";
import {
  SOUND_EVENT_META,
  SOUND_PACKS,
  normalizeSoundPreferences,
  playSoundEvent,
  primeSoundEngine,
  getSoundEngineStatus,
  saveSoundPreferences,
  type SoundEventId,
  type SoundPackId,
  type SoundPreferences,
  type SoundVariantChoice,
} from "../services/soundEngine.ts";
import {
  saveScreensaverImages,
  loadScreensaverImages,
  getScreensaverImageCount,
  clearScreensaverImages,
  DEFAULT_OFFLINE_SCREENSAVER_IMAGES,
} from "../services/screensaverImageStore.ts";
import type { SystemVersionInfo, ReleaseChannel, FirmwareFlashProgress } from "../types/device.ts";
import type { ScalePowerMode } from "../services/decaidConnection.ts";
import type { MachineMaintenanceConfig } from "../types/maintenance.ts";
import {
  DEFAULT_CLEANING_PROFILE_TITLE,
  loadMaintenanceConfig,
  saveMaintenanceConfig,
  getMaintenanceStatus,
  formatTimeAgo,
} from "../types/maintenance.ts";
import type { SetupAttentionIndicators } from "../types/setupProgress.ts";
import {
  POST_SHOT_AUTO_CLOSE_OPTIONS,
  type BarDisplayPrefs,
  type PostShotAutoCloseSeconds,
} from "../utils/barAudioAndDisplay.ts";
import type { StopPredictionStore } from "../utils/stopPrediction.ts";
import { normalizeAppTheme, type AppTheme } from "../utils/themePalette.ts";
import { BaristaAvatarBadge, resolveBaristaAvatarDataUrl } from "./BaristaAvatarBadge.tsx";
import { DeviceLinkCodeModal, type DeviceLinkTarget } from "./DeviceLinkCodeModal.tsx";
import { generateShotCardBlob } from "../services/shotCardGenerator.ts";
import { CustomerSearchIndex } from "../services/customerSearch.ts";
import {
  canMutateGlobalEquipment,
  effectiveEquipmentForBarista,
  addBaristaPersonalTool,
  hideBaristaTool,
  loadBaristasFromStorage,
  saveBaristasToStorage,
  ensureSingleAdminBarista,
  type BaristaAccount,
  type BaristaStartupPolicy,
} from "../types/barista.ts";
import {
  computeCustomerDrinkCadence,
  loadCustomersFromStorage,
  saveCustomersToStorage,
  CUSTOMER_DRINK_STYLE_LABELS,
  type CustomerProfile,
} from "../types/customer.ts";
import {
  loadPngCardConfig,
  resizeWatermarkLogoFile,
  savePngCardConfig,
  type PngCardConfig,
  type PngGraphicStyle,
  type PngThemeMode,
} from "../types/pngCardConfig.ts";
import type { DecaidGrinder } from "../services/grindersService.ts";
import {
  checkMadballPluginStatus,
  installMadballPluginFromGitHub,
  isMadballDeviceRecord,
  listMadballDevices,
  loadMadballPrefs,
  reconnectMadballDevice,
  saveMadballPrefs,
  type MadballDeviceSummary,
  type MadballPrefs,
} from "../services/madballDoser.ts";
import { buildIdentityQrFilename, downloadDataUrlPng, generateIdentityQrPng } from "../utils/baristaAvatars.ts";
import type { ChannelSensitivity, GraphSeriesVisibility } from "../utils/graphAnalytics.ts";
import {
  REF_PRESET_THRESHOLDS,
  normalizePinnedRefRegistry,
  normalizeRefAlertConfig,
  savePinnedRefRegistry,
  saveRefAlertConfig,
  type PinnedReferenceRegistry,
  type ReferenceAlertConfig,
  type ReferenceAlertPreset,
} from "../utils/referenceEnvelope.ts";
import type { TelemetryPoint } from "../services/telemetrySimulator.ts";

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  theme?: AppTheme;
  onThemeChange?: (theme: AppTheme) => void;
  headerConfig: CafeHeaderConfig;
  onHeaderConfigChange: (config: CafeHeaderConfig) => void;
  clockPaletteId: string;
  onClockPaletteChange: (id: string) => void;
  fluidEnabled: boolean;
  onFluidEnabledChange: (enabled: boolean) => void;
  fluidDockConfig?: FluidDockConfig;
  onFluidDockConfigChange?: (config: FluidDockConfig) => void;
  screensaverConfig?: ScreensaverConfig;
  onScreensaverConfigChange?: (config: ScreensaverConfig) => void;
  beans?: PantaBean[];
  onBeansChange?: (beans: PantaBean[]) => void;
  shots?: ShotRecord[];
  onShotsChange?: (shots: ShotRecord[]) => void;
  cockpitConfigs?: {
    coffee: CoffeeTabConfig;
    steam: SteamTabConfig;
    water: WaterTabConfig;
    maintenance: MaintenanceTabConfig;
  };
  onCockpitConfigsChange?: (configs: {
    coffee: CoffeeTabConfig;
    steam: SteamTabConfig;
    water: WaterTabConfig;
    maintenance: MaintenanceTabConfig;
  }) => void;
  equipmentInventory?: EquipmentInventory;
  onEquipmentInventoryChange?: (inv: EquipmentInventory) => void;
  maintenanceConfig?: MachineMaintenanceConfig;
  onMaintenanceConfigChange?: (config: MachineMaintenanceConfig) => void;
  onNavigateToMaintenanceContext?: (actionType: "cleaning" | "descale") => void;
  availableCleaningProfiles?: ProfileItem[];
  setupIndicators?: SetupAttentionIndicators;
  onMarkGearConfigured?: () => void;
  onMarkMaintenanceConfigured?: () => void;
  barDisplayPrefs?: BarDisplayPrefs;
  onBarDisplayPrefsChange?: (prefs: BarDisplayPrefs) => void;
  stopPredictionStore?: StopPredictionStore;
  onStopPredictionStoreChange?: (store: StopPredictionStore) => void;
  gatewayMode?: "disabled" | "full" | "tracking" | null;
  onSetGatewayMode?: (mode: "disabled" | "full" | "tracking") => Promise<{ ok: boolean; error?: string }>;
  activePluginSurfaceCount?: number;
  initialTab?: SettingsTabId;
  focusSection?: "water" | null;
  onImportData?: (data: any) => void;
  pngCardConfig?: PngCardConfig;
  onPngCardConfigChange?: (cfg: PngCardConfig) => void;
  baristas?: BaristaAccount[];
  activeBaristaId?: string | null;
  activeBarista?: BaristaAccount | null;
  baristaStartupPolicy?: BaristaStartupPolicy;
  onBaristaStartupPolicyChange?: (policy: BaristaStartupPolicy) => void;
  onAddBarista?: () => void;
  onEditBarista?: (barista: BaristaAccount) => void;
  onDeleteBarista?: (baristaId: string) => void;
  onSetAdminBarista?: (baristaId: string) => void;
  onSwitchBarista?: (baristaId: string) => void;
  onBaristasChange?: (baristas: BaristaAccount[]) => void;
  onUpdateBaristaToolOverrides?: (
    baristaId: string,
    updater: (barista: BaristaAccount) => BaristaAccount
  ) => void;
  customers?: CustomerProfile[];
  activeCustomerId?: string | null;
  onCustomersChange?: (customers: CustomerProfile[]) => void;
  onSelectCustomer?: (customerId: string | null) => void;
  onOpenAddCustomer?: () => void;
  decaidGrinders?: DecaidGrinder[];
  connectedGrinderName?: string | null;
  onSyncDecaidGrinders?: () => Promise<void>;
  onCreateDecaidGrinder?: (model: string) => Promise<void>;
  aiConfig?: AiConfig;
  onAiConfigChange?: (cfg: AiConfig) => void;
  soundPrefs?: SoundPreferences;
  onSoundPrefsChange?: (prefs: SoundPreferences) => void;
  refAlertConfig?: ReferenceAlertConfig;
  onUpdateRefAlertConfig?: (next: ReferenceAlertConfig) => void;
  pinnedRefRegistry?: PinnedReferenceRegistry;
  onUpdatePinnedRefRegistry?: (next: PinnedReferenceRegistry) => void;
  isSimplicityMode?: boolean;
  onSimplicityModeChange?: (enabled: boolean) => void;
  simplicityPresets?: SimplicityPresetSlots;
  onSimplicityPresetsChange?: (presets: SimplicityPresetSlots) => void;
  grindMemory?: GrindMemoryEntry[];
  onGrindMemoryChange?: (entries: GrindMemoryEntry[]) => void;
  onReloadFromDecaidKv?: () => void;
  isMadballEnabled?: boolean;
  onMadballEnabledChange?: (enabled: boolean) => void;
  madballPrefs?: MadballPrefs;
  onMadballPrefsChange?: (next: MadballPrefs) => void;
  onOpenMadballDoser?: (tab?: "dosing" | "calibration") => void;
  onMadballPluginStatusChange?: (installed: boolean) => void;
  canViewPrivateDetails?: boolean;
}

interface CollapsibleSectionProps {
  title: string;
  subtitle?: string;
  badge?: string;
  icon?: React.ReactNode;
  defaultOpen?: boolean;
  children: React.ReactNode;
}

const CollapsibleSection: React.FC<CollapsibleSectionProps> = ({
  title,
  subtitle,
  badge,
  icon,
  defaultOpen = false,
  children,
}) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-2xl bg-decent-card border border-decent-border/60 overflow-hidden">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-white/5 transition-colors cursor-pointer"
      >
        <div className="flex items-center space-x-2 min-w-0">
          {icon}
          <div className="min-w-0">
            <div className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <span className="truncate">{title}</span>
              {badge && (
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full bg-white/10 text-slate-300 font-normal normal-case shrink-0">
                  {badge}
                </span>
              )}
            </div>
            {subtitle && (
              <div className="text-[10.5px] text-decent-muted truncate mt-0.5">
                {subtitle}
              </div>
            )}
          </div>
        </div>
        <ChevronDown
          className={`w-4 h-4 text-decent-muted shrink-0 transition-transform duration-150 ${
            open ? "rotate-180 text-white" : ""
          }`}
        />
      </button>
      {open && (
        <div className="px-4 pb-4 pt-2 border-t border-decent-border/40 space-y-3">
          {children}
        </div>
      )}
    </div>
  );
};

const FONT_OPTIONS = [
  { label: "Modern Sans", value: "system-ui, -apple-system, sans-serif" },
  { label: "Elegant Serif", value: "Georgia, 'Times New Roman', serif" },
  { label: "Tech Monospace", value: "ui-monospace, 'SF Mono', monospace" },
  { label: "Editorial Luxury", value: "'Playfair Display', Georgia, serif" },
  { label: "Geometric Display", value: "'Trebuchet MS', 'Segoe UI', sans-serif" },
];


export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  theme = "dark",
  onThemeChange,
  headerConfig,
  onHeaderConfigChange,
  clockPaletteId,
  onClockPaletteChange,
  fluidEnabled,
  onFluidEnabledChange,
  fluidDockConfig,
  onFluidDockConfigChange,
  screensaverConfig: propsScreensaverConfig,
  onScreensaverConfigChange,
  beans = [],
  onBeansChange,
  shots = [],
  onShotsChange,
  cockpitConfigs,
  onCockpitConfigsChange,
  equipmentInventory: propsEquipmentInventory,
  onEquipmentInventoryChange,
  maintenanceConfig: propsMaintenanceConfig,
  onMaintenanceConfigChange,
  onNavigateToMaintenanceContext,
  availableCleaningProfiles = [],
  setupIndicators,
  onMarkGearConfigured,
  onMarkMaintenanceConfigured,
  barDisplayPrefs,
  onBarDisplayPrefsChange,
  stopPredictionStore,
  onStopPredictionStoreChange,
  gatewayMode = null,
  onSetGatewayMode,
  activePluginSurfaceCount = 0,
  initialTab = "appearance",
  focusSection = null,
  onImportData,
  pngCardConfig: propsPngCardConfig,
  onPngCardConfigChange,
  baristas = [],
  activeBaristaId,
  activeBarista,
  baristaStartupPolicy = { mode: "last_active" },
  onBaristaStartupPolicyChange,
  onAddBarista,
  onEditBarista,
  onDeleteBarista,
  onSetAdminBarista,
  onSwitchBarista,
  onBaristasChange,
  onUpdateBaristaToolOverrides,
  customers = [],
  activeCustomerId,
  onCustomersChange,
  onSelectCustomer,
  onOpenAddCustomer,
  decaidGrinders = [],
  connectedGrinderName,
  onSyncDecaidGrinders,
  onCreateDecaidGrinder,
  aiConfig: propsAiConfig,
  onAiConfigChange,
  soundPrefs,
  onSoundPrefsChange,
  refAlertConfig,
  onUpdateRefAlertConfig,
  pinnedRefRegistry,
  onUpdatePinnedRefRegistry,
  isSimplicityMode,
  onSimplicityModeChange,
  simplicityPresets,
  onSimplicityPresetsChange,
  grindMemory,
  onGrindMemoryChange,
  onReloadFromDecaidKv,
  isMadballEnabled = false,
  onMadballEnabledChange,
  madballPrefs: propsMadballPrefs,
  onMadballPrefsChange,
  onOpenMadballDoser,
  onMadballPluginStatusChange,
  canViewPrivateDetails = false,
}) => {
  // Navigation: 4 Main Group Tabs + Contextual Sub-Tab Bar
  const [activeTab, setActiveTab] = useState<SettingsTabId>(initialTab);
  const lastTabByGroupRef = useRef<Record<SettingsMainGroupId, SettingsTabId>>({
    hardware: "pairing",
    cockpit: "brewing",
    people: "baristas",
    system: "plugins",
  });
  const activeGroup = getSettingsGroupForTab(activeTab);
  const activeSubTabs = getSubTabsForGroup(activeGroup);

  const handleSelectTab = (tab: SettingsTabId) => {
    lastTabByGroupRef.current[getSettingsGroupForTab(tab)] = tab;
    setActiveTab(tab);
    setSelectedPluginConfigId(null);
  };

  const handleSelectGroup = (group: SettingsMainGroupId) => {
    const target = lastTabByGroupRef.current[group] || getDefaultTabForGroup(group);
    setActiveTab(target);
    setSelectedPluginConfigId(null);
  };

  // PNG Card Config & Live Preview
  const [localPngConfig, setLocalPngConfig] = useState<PngCardConfig>(() =>
    propsPngCardConfig || loadPngCardConfig()
  );
  const [pngPreviewUrl, setPngPreviewUrl] = useState<string | null>(null);
  const [customerSearchQuery, setCustomerSearchQuery] = useState("");
  const [anonymizeCustomerPhones, setAnonymizeCustomerPhones] = useState(false);

  useEffect(() => {
    if (propsPngCardConfig) {
      setLocalPngConfig(propsPngCardConfig);
    }
  }, [propsPngCardConfig]);

  const updatePngConfig = (partial: Partial<PngCardConfig>) => {
    const next: PngCardConfig = {
      ...localPngConfig,
      ...partial,
      visibility: {
        ...localPngConfig.visibility,
        ...(partial.visibility || {}),
      },
    };
    setLocalPngConfig(next);
    savePngCardConfig(next);
    onPngCardConfigChange?.(next);
  };

  useEffect(() => {
    if (!isOpen || activeTab !== "png_card") return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const latest = shots[0];
        const sampleHistory: TelemetryPoint[] =
          latest?.telemetry && latest.telemetry.length >= 2
            ? latest.telemetry
            : [
                { timestamp: 0, timeSeconds: 0, pressure: 0.5, targetPressure: 2.0, flow: 1.0, targetFlow: 2.0, weight: 0, weightFlow: 0, groupTemperature: 93, targetGroupTemp: 93, steamTemperature: 145, puckResistance: 0.5, phase: "preinfusion", channelDetected: false },
                { timestamp: 5000, timeSeconds: 5, pressure: 2.5, targetPressure: 3.0, flow: 3.4, targetFlow: 3.5, weight: 1.5, weightFlow: 0.3, groupTemperature: 93, targetGroupTemp: 93, steamTemperature: 145, puckResistance: 0.7, phase: "preinfusion", channelDetected: false },
                { timestamp: 10000, timeSeconds: 10, pressure: 8.8, targetPressure: 9.0, flow: 2.2, targetFlow: 2.2, weight: 9.0, weightFlow: 1.6, groupTemperature: 93, targetGroupTemp: 93, steamTemperature: 145, puckResistance: 4.0, phase: "extraction", channelDetected: false },
                { timestamp: 18000, timeSeconds: 18, pressure: 8.4, targetPressure: 8.5, flow: 2.3, targetFlow: 2.3, weight: 23.0, weightFlow: 1.9, groupTemperature: 93, targetGroupTemp: 93, steamTemperature: 145, puckResistance: 3.6, phase: "extraction", channelDetected: false },
                { timestamp: 26000, timeSeconds: 26, pressure: 7.2, targetPressure: 7.5, flow: 2.6, targetFlow: 2.5, weight: 36.2, weightFlow: 2.1, groupTemperature: 93, targetGroupTemp: 93, steamTemperature: 145, puckResistance: 2.8, phase: "extraction", channelDetected: false },
              ];
        const baristaPreviewAvatar = activeBarista
          ? resolveBaristaAvatarDataUrl(activeBarista.avatar)
          : undefined;
        const activeGuest = activeCustomerId
          ? customers.find((c) => c.id === activeCustomerId)
          : customers[0];
        const { dataUrl } = await generateShotCardBlob({
          history: sampleHistory,
          dose: latest?.actualDose || 18.0,
          finalYield: latest?.actualYield || 36.2,
          extractionTime: latest?.durationSeconds || 26.0,
          peakPressure: latest?.peakPressure || 8.8,
          avgFlow: latest?.avgFlow || 2.3,
          tds: latest?.tds || 9.4,
          eyPercentage: latest?.ey ? String(latest.ey) : "18.9",
          rating: latest?.rating || 9.2,
          tags: latest?.tags || ["Sweet", "Balanced", "Clean"],
          profileTitle: latest?.profileTitle || "Londonium / Strega",
          shotTimestamp: latest?.timestamp || Date.now(),
          grinderSummary: latest?.equipment?.grinder || "Lagom P64",
          visibility: localPngConfig.visibility,
          channelSensitivity: localPngConfig.channelSensitivity,
          theme,
          pngConfig: localPngConfig,
          baristaName: activeBarista?.name || "Barista Demo",
          baristaAvatarDataUrl: baristaPreviewAvatar,
          customerName: activeGuest?.fullName || "Guest Drinker",
          cafeTagline: headerConfig?.subtitleText,
        });
        if (!cancelled) setPngPreviewUrl(dataUrl);
      } catch {}
    }, 140);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isOpen, activeTab, localPngConfig, theme, shots, activeBarista, activeCustomerId, customers, headerConfig?.subtitleText]);

  const customerSearchIndex = useMemo(() => new CustomerSearchIndex(customers), [customers]);
  const filteredSettingsCustomers = useMemo(() => {
    if (!customerSearchQuery.trim()) return customers;
    return customerSearchIndex.search(customerSearchQuery);
  }, [customerSearchIndex, customers, customerSearchQuery]);

  const isGlobalAdmin = useMemo(
    () => canMutateGlobalEquipment(activeBarista ?? undefined, baristas),
    [activeBarista, baristas]
  );

  useEffect(() => {
    if (isOpen && initialTab) {
      lastTabByGroupRef.current[getSettingsGroupForTab(initialTab)] = initialTab;
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  // Machine Maintenance Configuration State
  const [maintCfg, setMaintCfg] = useState<MachineMaintenanceConfig>(() => {
    return propsMaintenanceConfig || loadMaintenanceConfig();
  });

  useEffect(() => {
    if (propsMaintenanceConfig) {
      setMaintCfg(propsMaintenanceConfig);
    }
  }, [propsMaintenanceConfig]);

  const maintStatus = useMemo(() => getMaintenanceStatus(maintCfg), [maintCfg]);

  const handleUpdateCleaningInterval = (days: number) => {
    const clamped = Math.min(30, Math.max(1, days));
    const updated: MachineMaintenanceConfig = { ...maintCfg, cleaningIntervalDays: clamped };
    setMaintCfg(updated);
    saveMaintenanceConfig(updated);
    onMaintenanceConfigChange?.(updated);
  };

  const handleUpdateDescaleInterval = (months: number) => {
    const clamped = Math.min(12, Math.max(1, months));
    const updated: MachineMaintenanceConfig = { ...maintCfg, descaleIntervalMonths: clamped };
    setMaintCfg(updated);
    saveMaintenanceConfig(updated);
    onMaintenanceConfigChange?.(updated);
  };

  const handleMarkCleanedToday = () => {
    const updated: MachineMaintenanceConfig = { ...maintCfg, lastCleaningTimestamp: Date.now() };
    setMaintCfg(updated);
    saveMaintenanceConfig(updated);
    onMaintenanceConfigChange?.(updated);
  };

  const handleMarkDescaledToday = () => {
    const updated: MachineMaintenanceConfig = { ...maintCfg, lastDescaleTimestamp: Date.now() };
    setMaintCfg(updated);
    saveMaintenanceConfig(updated);
    onMaintenanceConfigChange?.(updated);
  };

  // Equipment Inventory State
  const [equipmentInv, setEquipmentInv] = useState<EquipmentInventory>(() => {
    return propsEquipmentInventory || loadEquipmentInventory();
  });
  const [newEquipInput, setNewEquipInput] = useState<Record<string, string>>({
    grinders: "",
    burrs: "",
    baskets: "",
    scales: "",
    tampers: "",
    distributors: "",
    wdt: "",
    rdt: "",
  });
  const [newFreezerName, setNewFreezerName] = useState("");
  const [newFreezerTemp, setNewFreezerTemp] = useState<number>(-18);

  useEffect(() => {
    if (propsEquipmentInventory) {
      setEquipmentInv(propsEquipmentInventory);
    }
  }, [propsEquipmentInventory]);

  const displayedEquipmentInv = useMemo(
    () => (activeBarista ? effectiveEquipmentForBarista(equipmentInv, activeBarista) : equipmentInv),
    [equipmentInv, activeBarista]
  );

  const handleAddEquipmentItem = (category: "grinders" | "burrs" | "baskets" | "scales" | "tampers" | "distributors" | "wdt" | "rdt") => {
    const text = (newEquipInput[category] || "").trim();
    if (!text) return;
    if (!isGlobalAdmin && activeBarista && onUpdateBaristaToolOverrides) {
      onUpdateBaristaToolOverrides(activeBarista.id, (b) => addBaristaPersonalTool(b, category, text));
      setNewEquipInput((prev) => ({ ...prev, [category]: "" }));
      return;
    }
    if (equipmentInv[category].includes(text)) {
      setNewEquipInput((prev) => ({ ...prev, [category]: "" }));
      return;
    }
    const updated: EquipmentInventory = {
      ...equipmentInv,
      [category]: [...equipmentInv[category], text],
    };
    setEquipmentInv(updated);
    saveEquipmentInventory(updated);
    onEquipmentInventoryChange?.(updated);
    setNewEquipInput((prev) => ({ ...prev, [category]: "" }));
    if (category === "grinders" && onCreateDecaidGrinder) {
      void onCreateDecaidGrinder(text);
    }
  };

  const handleRemoveEquipmentItem = (category: "grinders" | "burrs" | "baskets" | "scales" | "tampers" | "distributors" | "wdt" | "rdt", item: string) => {
    if (!isGlobalAdmin && activeBarista && onUpdateBaristaToolOverrides) {
      onUpdateBaristaToolOverrides(activeBarista.id, (b) => hideBaristaTool(b, category, item));
      return;
    }
    const updated: EquipmentInventory = {
      ...equipmentInv,
      [category]: equipmentInv[category].filter((x) => x !== item),
    };
    setEquipmentInv(updated);
    saveEquipmentInventory(updated);
    onEquipmentInventoryChange?.(updated);
  };

  const handleAddFreezer = () => {
    const name = newFreezerName.trim();
    if (!name) return;
    const newFreezer: FreezerEquipmentItem = {
      id: "freezer-" + Date.now(),
      name,
      temperatureC: Number(newFreezerTemp) || -18,
    };
    const updated: EquipmentInventory = {
      ...equipmentInv,
      freezers: [...(equipmentInv.freezers || []), newFreezer],
    };
    setEquipmentInv(updated);
    saveEquipmentInventory(updated);
    onEquipmentInventoryChange?.(updated);
    setNewFreezerName("");
    setNewFreezerTemp(-18);
  };

  const handleRemoveFreezer = (id: string) => {
    const list = equipmentInv.freezers || [];
    if (list.length <= 1) return; // Keep at least one freezer
    const updated: EquipmentInventory = {
      ...equipmentInv,
      freezers: list.filter((f) => f.id !== id),
    };
    setEquipmentInv(updated);
    saveEquipmentInventory(updated);
    onEquipmentInventoryChange?.(updated);
  };

  const handleUpdateFreezerTemp = (id: string, temp: number) => {
    const list = equipmentInv.freezers || [];
    const updated: EquipmentInventory = {
      ...equipmentInv,
      freezers: list.map((f) => (f.id === id ? { ...f, temperatureC: temp } : f)),
    };
    setEquipmentInv(updated);
    saveEquipmentInventory(updated);
    onEquipmentInventoryChange?.(updated);
  };

  // Screensaver Configuration State
  const [screensaver, setScreensaver] = useState<ScreensaverConfig>(() => {
    return propsScreensaverConfig || loadScreensaverConfigFromStorage();
  });

  useEffect(() => {
    if (propsScreensaverConfig) {
      setScreensaver(propsScreensaverConfig);
    }
  }, [propsScreensaverConfig]);

  const updateScreensaver = (partial: Partial<ScreensaverConfig>) => {
    const updated = { ...screensaver, ...partial };
    setScreensaver(updated);
    saveScreensaverConfigToStorage(updated);
    if (onScreensaverConfigChange) {
      onScreensaverConfigChange(updated);
    }
  };

  // Screensaver Custom Folder & Image Pool State
  const folderInputRef = useRef<HTMLInputElement>(null);
  const [customImagesCount, setCustomImagesCount] = useState<number>(0);
  const [imagePreviews, setImagePreviews] = useState<string[]>([]);
  const [isReadingFolder, setIsReadingFolder] = useState<boolean>(false);
  const [folderFeedback, setFolderFeedback] = useState<string | null>(null);

  useEffect(() => {
    getScreensaverImageCount().then((count) => setCustomImagesCount(count));
    loadScreensaverImages().then((imgs) => setImagePreviews(imgs.slice(0, 12)));
  }, []);

  const handleFolderSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setIsReadingFolder(true);
    setFolderFeedback("Reading images from selected folder...");

    try {
      const imageFiles = Array.from(files).filter((file) =>
        file.type.startsWith("image/") || /\.(jpe?g|png|webp|gif|bmp|avif)$/i.test(file.name)
      );

      if (imageFiles.length === 0) {
        setFolderFeedback("No image files (.jpg, .png, .webp) found in the selected folder.");
        setIsReadingFolder(false);
        return;
      }

      // Infer folder name from first relative path or input
      const firstPath = (imageFiles[0] as any).webkitRelativePath || "";
      const folderName = firstPath ? firstPath.split("/")[0] : "Custom Folder";

      // Read images into Data URLs
      const readPromises = imageFiles.map((file) => {
        return new Promise<{ name: string; dataUrl: string }>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve({ name: file.name, dataUrl: reader.result as string });
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(file);
        });
      });

      const loadedImages = await Promise.all(readPromises);
      await saveScreensaverImages(loadedImages);

      setCustomImagesCount(loadedImages.length);
      setImagePreviews(loadedImages.slice(0, 12).map((img) => img.dataUrl));
      updateScreensaver({ imageFolder: folderName, imageCount: loadedImages.length });
      setFolderFeedback(`✓ Loaded ${loadedImages.length} images from folder "${folderName}"!`);
      setTimeout(() => setFolderFeedback(null), 5000);
    } catch (err) {
      setFolderFeedback(`Error loading images: ${String(err)}`);
    } finally {
      setIsReadingFolder(false);
    }
  };

  const handleClearImages = async () => {
    await clearScreensaverImages();
    setCustomImagesCount(0);
    setImagePreviews(DEFAULT_OFFLINE_SCREENSAVER_IMAGES);
    updateScreensaver({ imageFolder: "Monochromatic Collection by Jeremy Clark", imageCount: 0 });
    setFolderFeedback("Reset to default monochromatic collection by Jeremy Clark.");
    setTimeout(() => setFolderFeedback(null), 3000);
  };

  // Reactive Device States from decaid (Pairing tab)
  const [machineStatus, setMachineStatus] = useState<MachineConnectionStatus>(() => decaid.getMachineStatus());
  const [machineInfo, setMachineInfo] = useState<DE1MachineInfo>(() => decaid.getMachineInfo());
  const [pairedScale, setPairedScale] = useState<PairedScaleInfo | null>(() => decaid.getPairedScale());
  const [preferredScaleId, setPreferredScaleId] = useState<string | null>(() => decaid.getPreferredScaleId());
  const [knownScaleName, setKnownScaleName] = useState<string | null>(() => decaid.getKnownScaleName());
  const [isReconnectingScale, setIsReconnectingScale] = useState<boolean>(() => decaid.isReconnectingScale());
  const [scaleReconnectFeedback, setScaleReconnectFeedback] = useState<string | null>(null);
  const [scalePowerMode, setScalePowerMode] = useState<ScalePowerMode>(() => decaid.getScalePowerMode());
  const [isSavingScalePowerMode, setIsSavingScalePowerMode] = useState(false);
  const [waterRefillPrefs, setWaterRefillPrefs] = useState<WaterRefillPrefs>(() => loadWaterRefillPrefs());
  const [waterRefillDraftMm, setWaterRefillDraftMm] = useState<number>(() => {
    const liveRaw = decaid.getWaterRefillRawMm();
    if (liveRaw !== null) return clampRefillRawMm(liveRaw);
    const saved = loadWaterRefillPrefs();
    return saved.refillRawMm ?? 5;
  });
  const [isSavingWaterRefill, setIsSavingWaterRefill] = useState(false);
  const [waterRefillToast, setWaterRefillToast] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const waterRefillSectionRef = useRef<HTMLDivElement | null>(null);
  const [systemVersion, setSystemVersion] = useState<SystemVersionInfo>(() => decaid.getSystemVersion());
  const [isCheckingUpdates, setIsCheckingUpdates] = useState(false);
  const [isUpdatingFirmware, setIsUpdatingFirmware] = useState(false);
  const [isCancellingFirmware, setIsCancellingFirmware] = useState(false);
  const [confirmFirmwareFlash, setConfirmFirmwareFlash] = useState(false);
  const [firmwareFlashProgress, setFirmwareFlashProgress] = useState<FirmwareFlashProgress | null>(null);
  const firmwareStatusRef = useRef<HTMLDivElement | null>(null);
  const [isUpdatingSoftware, setIsUpdatingSoftware] = useState(false);
  const [updateFeedback, setUpdateFeedback] = useState<{
    type: "success" | "error" | "info" | "loading";
    message: string;
  } | null>(null);

  const [hostInput, setHostInput] = useState<string>(() => decaid.getHost());
  const [portInput, setPortInput] = useState<number>(() => decaid.getPort());
  const [portInputText, setPortInputText] = useState<string>(() => String(decaid.getPort()));
  const [copiedFeedbackKey, setCopiedFeedbackKey] = useState<string | null>(null);

  const copyTextWithFeedback = async (key: string, text: string) => {
    let copied = false;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        copied = true;
      }
    } catch {}
    if (!copied && typeof document !== "undefined") {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand("copy");
        document.body.removeChild(ta);
      } catch {}
    }
    if (copied) {
      setCopiedFeedbackKey(key);
      setTimeout(() => {
        setCopiedFeedbackKey((prev) => (prev === key ? null : prev));
      }, 2000);
    }
  };

  const [isScanningMachines, setIsScanningMachines] = useState(false);
  const [discoveredMachines, setDiscoveredMachines] = useState<DiscoveredMachine[]>([]);
  const [isScanningScales, setIsScanningScales] = useState(false);
  const [discoveredScales, setDiscoveredScales] = useState<DiscoveredScale[]>([]);

  useEffect(() => {
    if (isOpen) {
      setHostInput(decaid.getHost());
      const p = decaid.getPort();
      setPortInput(p);
      setPortInputText(String(p));
      setSelectedPluginConfigId(null);
      setImportPreview(null);
      setParsedImportEnvelope(null);
      setPhoneBackupQrUrl("");
      setPhoneBackupShareUrl("");
      setAiTestStatus(null);
      setCopiedFeedbackKey(null);
    }
  }, [isOpen]);

  const [connectionMessage, setConnectionMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Decaid Plugins State
  const [plugins, setPlugins] = useState<DecaidPluginManifest[]>(() => loadPluginsFromStorage());
  const [isRefreshingPlugins, setIsRefreshingPlugins] = useState(false);

  // Plugin Sub-Panel Configuration State
  const [selectedPluginConfigId, setSelectedPluginConfigId] = useState<"visualizer" | "dye2" | null>(null);
  const [visualizerConfig, setVisualizerConfig] = useState<VisualizerPluginConfig>(() => loadVisualizerSettings());
  const [visualizerTestResult, setVisualizerTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [isTestingVisualizer, setIsTestingVisualizer] = useState(false);
  const [showToken, setShowToken] = useState(false);
  const [visualizerSavedFeedback, setVisualizerSavedFeedback] = useState<{
    synced: boolean;
    message: string;
  } | null>(null);

  const [dyeConfig, setDyeConfig] = useState<DYEPluginConfig>(() => loadDYESettings());
  const [dyeSyncProgress, setDyeSyncProgress] = useState<{ synced: number; total: number } | null>(null);
  const [isSyncingDye, setIsSyncingDye] = useState(false);
  const [dyeSyncResult, setDyeSyncResult] = useState<{ success: boolean; message: string } | null>(null);

  // Backup & Deduplication State
  const [autoBackups, setAutoBackups] = useState<AutoBackupEntry[]>(() => getAutoBackups());
  const [networkTargetHost, setNetworkTargetHost] = useState("192.168.1.");
  const [networkTargetPort, setNetworkTargetPort] = useState(8080);
  const [isPushingNetwork, setIsPushingNetwork] = useState(false);
  const [networkPushResult, setNetworkPushResult] = useState<{ success: boolean; message: string } | null>(null);
  const [phoneBackupQrUrl, setPhoneBackupQrUrl] = useState("");
  const [phoneBackupShareUrl, setPhoneBackupShareUrl] = useState("");
  const [phoneBackupMode, setPhoneBackupMode] = useState<"full" | "settings">("full");
  const [isGeneratingPhoneBackup, setIsGeneratingPhoneBackup] = useState(false);

  // Decaid Full Archive (.zip) State
  const [isExportingDecaidArchive, setIsExportingDecaidArchive] = useState(false);
  const [isImportingDecaidArchive, setIsImportingDecaidArchive] = useState(false);
  const [decaidArchiveConflict, setDecaidArchiveConflict] = useState<"overwrite" | "skip">("overwrite");
  const [decaidArchiveToast, setDecaidArchiveToast] = useState<{
    type: "success" | "warning" | "error";
    message: string;
  } | null>(null);

  // Server-Side Settings Restore Points (Decaid KV)
  const [serverSnapshots, setServerSnapshots] = useState<SettingsSnapshotEntry[]>([]);
  const [snapshotLabelInput, setSnapshotLabelInput] = useState("");
  const [isSavingSnapshot, setIsSavingSnapshot] = useState(false);
  const [isLoadingSnapshots, setIsLoadingSnapshots] = useState(false);
  const [snapshotToast, setSnapshotToast] = useState<{ type: "success" | "error"; message: string } | null>(null);

  // Madball MD1 Single Doser Pairing State
  const [md1PluginInstalled, setMd1PluginInstalled] = useState<boolean>(false);
  const [md1Devices, setMd1Devices] = useState<MadballDeviceSummary[]>([]);
  const [md1Installing, setMd1Installing] = useState<boolean>(false);
  const [md1Reconnecting, setMd1Reconnecting] = useState<boolean>(false);
  const [md1StatusMsg, setMd1StatusMsg] = useState<string | null>(null);
  const [localMd1Prefs, setLocalMd1Prefs] = useState<MadballPrefs>(() => loadMadballPrefs());
  const effectiveMd1Prefs = propsMadballPrefs ?? localMd1Prefs;
  const updateMd1Prefs = (patch: Partial<MadballPrefs>) => {
    const next = saveMadballPrefs(patch);
    setLocalMd1Prefs(next);
    onMadballPrefsChange?.(next);
  };
  const [deviceLinkTarget, setDeviceLinkTarget] = useState<DeviceLinkTarget | null>(null);

  // AI & Voice Configuration State (strictly on-tablet)
  const aiConfig = propsAiConfig || DEFAULT_AI_CONFIG;
  const [showGeminiKey, setShowGeminiKey] = useState(false);
  const [aiTestStatus, setAiTestStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [isTestingAi, setIsTestingAi] = useState(false);
  const [apkQrDataUrl, setApkQrDataUrl] = useState("");
  const [apkDownloadUrl, setApkDownloadUrl] = useState("");
  const [apkAvailableOnTablet, setApkAvailableOnTablet] = useState<boolean | null>(null);
  const [siriSessionNonce, setSiriSessionNonce] = useState("");

  useEffect(() => {
    if (!isOpen || activeTab !== "ai") return;
    const url = buildCompanionApkDownloadUrl({
      hostIp:
        decaid.getGatewayLocalIp() ||
        (typeof window !== "undefined" ? window.location.hostname : "localhost"),
      protocol: typeof window !== "undefined" ? window.location.protocol : "http:",
      fallbackHostname: typeof window !== "undefined" ? window.location.hostname : "localhost",
      webPort: typeof window !== "undefined" ? window.location.port : 27828,
      basePath: typeof window !== "undefined" ? window.location.pathname : "/",
    });
    setApkDownloadUrl(url);
    QRCode.toDataURL(url, {
      margin: 2,
      width: 320,
      errorCorrectionLevel: "L",
      color: { dark: "#000000", light: "#ffffff" },
    })
      .then(setApkQrDataUrl)
      .catch(() => {});

    void ensureCompanionSession().then((s) => setSiriSessionNonce(s.nonce));
    if (typeof fetch === "function") {
      fetch("./downloads/pantarhei-companion.apk", { method: "HEAD" })
        .then((res) => setApkAvailableOnTablet(res.ok))
        .catch(() => setApkAvailableOnTablet(false));
    }
  }, [isOpen, activeTab]);

  const [parsedImportEnvelope, setParsedImportEnvelope] = useState<PantaRheiBackupEnvelope | null>(null);
  const [importPreview, setImportPreview] = useState<ImportPreviewResult | null>(null);
  const [importStrategy, setImportStrategy] = useState<ImportStrategy>("merge_deduplicate");
  const [importToast, setImportToast] = useState<{ success: boolean; message: string } | null>(null);
  const [isImportFileError, setIsImportFileError] = useState<string | null>(null);

  // Decaid Gateway Direct Import State
  const [isSyncingMigrationGateway, setIsSyncingMigrationGateway] = useState(false);
  const [isSeedingBundledProfiles, setIsSeedingBundledProfiles] = useState(false);
  const [decaidSyncResult, setDecaidSyncResult] = useState<DecaidGatewaySyncResult | null>(null);
  const [migrationToast, setMigrationToast] = useState<{ type: "success" | "error" | "info"; message: string } | null>(null);

  // Sync with live decaid device updates
  useEffect(() => {
    const unsub = decaid.addDeviceListener(() => {
      setMachineStatus(decaid.getMachineStatus());
      setMachineInfo(decaid.getMachineInfo());
      setPairedScale(decaid.getPairedScale());
      setPreferredScaleId(decaid.getPreferredScaleId());
      setKnownScaleName(decaid.getKnownScaleName());
      setIsReconnectingScale(decaid.isReconnectingScale());
      if (decaid.getPairedScale()) {
        setScaleReconnectFeedback(null);
      }
      setScalePowerMode(decaid.getScalePowerMode());
      setSystemVersion(decaid.getSystemVersion());
      const liveRefillRaw = decaid.getWaterRefillRawMm();
      if (liveRefillRaw !== null) {
        setWaterRefillDraftMm((prev) => (isSavingWaterRefill ? prev : clampRefillRawMm(liveRefillRaw)));
      }
    });
    return unsub;
  }, [isSavingWaterRefill]);

  useEffect(() => {
    if (!isOpen) return;
    const saved = loadWaterRefillPrefs();
    setWaterRefillPrefs(saved);
    const liveRefillRaw = decaid.getWaterRefillRawMm();
    setWaterRefillDraftMm(liveRefillRaw !== null ? clampRefillRawMm(liveRefillRaw) : (saved.refillRawMm ?? 5));
    setWaterRefillToast(null);
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && activeTab === "machine_care" && focusSection === "water") {
      const t = window.setTimeout(() => {
        waterRefillSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 150);
      return () => window.clearTimeout(t);
    }
  }, [isOpen, activeTab, focusSection]);

  const handleApplyWaterRefill = async (rawMm: number) => {
    const clamped = clampRefillRawMm(rawMm);
    setWaterRefillDraftMm(clamped);
    setIsSavingWaterRefill(true);
    setWaterRefillToast(null);
    try {
      const res = await decaid.setWaterRefillLevel(clamped);
      const nextPrefs = saveWaterRefillPrefs({ ...waterRefillPrefs, refillRawMm: res.appliedRawMm });
      setWaterRefillPrefs(nextPrefs);
      const correctedMm = applyWaterLevelCorrection(res.appliedRawMm);
      const ml = Math.round(waterMmToMl(correctedMm));
      if (res.ok) {
        setWaterRefillToast({
          type: "success",
          message: `Refill cutoff set to ${res.appliedRawMm} mm raw (${correctedMm} mm tank · ~${ml} ml).`,
        });
      } else {
        setWaterRefillToast({
          type: "error",
          message: res.error || "Failed to send refill threshold to DE1.",
        });
      }
    } finally {
      setIsSavingWaterRefill(false);
    }
  };

  useEffect(() => {
    if (isOpen && activeTab === "pairing") {
      let cancelled = false;
      void decaid.fetchScalePowerMode().then((mode) => {
        if (!cancelled) setScalePowerMode(mode);
      });
      const baseUrl = decaid.getBaseUrl();
      let lastSig = "";
      const refreshMd1 = async () => {
        const status = await checkMadballPluginStatus(baseUrl);
        if (cancelled) return;
        setMd1PluginInstalled(status.installed);
        onMadballPluginStatusChange?.(status.installed);
        if (status.installed) {
          const list = await listMadballDevices(baseUrl);
          if (!cancelled) setMd1Devices(list);
        } else {
          setMd1Devices([]);
        }
      };
      void refreshMd1();
      const unsubRaw = decaid.subscribeRawDevicesList((rawList) => {
        const mdList = rawList.filter((d) =>
          isMadballDeviceRecord({ id: d?.id, name: d?.name, vendor: d?.vendor })
        );
        const sig = mdList
          .map((d) => `${String(d?.id || "")}:${String(d?.state || "")}`)
          .sort()
          .join("|");
        if (sig !== lastSig) {
          lastSig = sig;
          void refreshMd1();
        }
      });
      return () => {
        cancelled = true;
        unsubRaw();
      };
    }
  }, [isOpen, activeTab]);

  useEffect(() => {
    if (updateFeedback && (updateFeedback.type === "success" || updateFeedback.type === "error")) {
      firmwareStatusRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [updateFeedback]);

  const handleCheckUpdates = async () => {
    setIsCheckingUpdates(true);
    setUpdateFeedback(null);
    try {
      const ver = await decaid.checkSystemVersions();
      setSystemVersion(ver);
      if (ver.firmwareUpdateAvailable || ver.softwareUpdateAvailable) {
        setUpdateFeedback({
          type: "info",
          message: `Updates available: ${ver.firmwareUpdateAvailable ? `DE1 Firmware v${ver.latestFirmwareVersion} ` : ""}${ver.softwareUpdateAvailable ? `Decaid v${ver.latestSoftwareVersion}` : ""}`,
        });
      } else {
        setUpdateFeedback({
          type: "success",
          message: "All components are up to date (DE1 Machine & Decaid Software).",
        });
      }
    } catch (err: any) {
      setUpdateFeedback({
        type: "error",
        message: `Failed to check for updates: ${err.message || "Network error"}`,
      });
    } finally {
      setIsCheckingUpdates(false);
    }
  };

  const handleChannelChange = async (newChannel: ReleaseChannel) => {
    if (newChannel === systemVersion.targetChannel || isCheckingUpdates) return;
    setIsCheckingUpdates(true);
    setUpdateFeedback({
      type: "loading",
      message: `Switching update channel to ${newChannel.toUpperCase()} and checking for releases...`,
    });
    try {
      const ver = await decaid.setUpdateChannel(newChannel);
      setSystemVersion(ver);
      if (ver.firmwareUpdateAvailable || ver.softwareUpdateAvailable) {
        setUpdateFeedback({
          type: "info",
          message: `Updates available on ${newChannel.toUpperCase()} channel: ${ver.firmwareUpdateAvailable ? `DE1 Firmware v${ver.latestFirmwareVersion} ` : ""}${ver.softwareUpdateAvailable ? `Decaid v${ver.latestSoftwareVersion}` : ""}`,
        });
      } else {
        setUpdateFeedback({
          type: "success",
          message: `All components are up to date on the ${newChannel.toUpperCase()} channel.`,
        });
      }
    } catch (err: any) {
      setUpdateFeedback({
        type: "error",
        message: `Failed to switch channel: ${err.message || "Network error"}`,
      });
    } finally {
      setIsCheckingUpdates(false);
    }
  };

  const renderChannelBadge = (channel?: ReleaseChannel) => {
    const ch = channel || "stable";
    switch (ch) {
      case "beta":
        return (
          <span className="text-[8.5px] px-1.5 py-0.2 rounded font-bold uppercase tracking-wider bg-amber-500/20 text-amber-300 border border-amber-500/40">
            Beta
          </span>
        );
      case "nightly":
        return (
          <span className="text-[8.5px] px-1.5 py-0.2 rounded font-bold uppercase tracking-wider bg-purple-500/20 text-purple-300 border border-purple-500/40">
            Nightly
          </span>
        );
      case "stable":
      default:
        return (
          <span className="text-[8.5px] px-1.5 py-0.2 rounded font-bold uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
            Stable
          </span>
        );
    }
  };

  const handleUpdateFirmware = async () => {
    setConfirmFirmwareFlash(false);
    setIsUpdatingFirmware(true);
    setIsCancellingFirmware(false);
    setFirmwareFlashProgress({
      status: "erasing",
      progress: 0,
      message: "Starting DE1 firmware flash via BLE...",
    });
    setUpdateFeedback({
      type: "loading",
      message: "Flashing DE1 machine firmware via BLE... Please keep machine powered on (takes ~3–7 min).",
    });
    try {
      const res = await decaid.triggerFirmwareUpdate((prog) => {
        setFirmwareFlashProgress(prog);
        if (prog.message) {
          setUpdateFeedback({
            type: prog.status === "error" ? "error" : prog.status === "done" ? "success" : "loading",
            message: prog.message,
          });
        }
      });
      setSystemVersion(decaid.getSystemVersion());
      setMachineInfo(decaid.getMachineInfo());
      if (res.ok) {
        setFirmwareFlashProgress(null);
        setUpdateFeedback({
          type: "success",
          message: res.message,
        });
      } else {
        setUpdateFeedback({
          type: "error",
          message: res.message,
        });
      }
    } catch (err: any) {
      setUpdateFeedback({
        type: "error",
        message: `Firmware flash error: ${err.message || "Unknown error"}`,
      });
    } finally {
      setIsUpdatingFirmware(false);
      setIsCancellingFirmware(false);
    }
  };

  const handleCancelFirmwareFlash = async () => {
    setIsCancellingFirmware(true);
    try {
      const res = await decaid.cancelFirmwareUpdate();
      setUpdateFeedback({
        type: res.ok ? "info" : "error",
        message: res.message,
      });
    } finally {
      setIsCancellingFirmware(false);
    }
  };

  const handleUpdateSoftware = async () => {
    setIsUpdatingSoftware(true);
    setUpdateFeedback({
      type: "loading",
      message: "Downloading and updating Decaid software package...",
    });
    try {
      const res = await decaid.triggerSoftwareUpdate();
      setSystemVersion(decaid.getSystemVersion());
      setMachineInfo(decaid.getMachineInfo());
      if (res.ok) {
        setUpdateFeedback({
          type: "success",
          message: res.message,
        });
      } else {
        setUpdateFeedback({
          type: "error",
          message: res.message,
        });
      }
    } catch (err: any) {
      setUpdateFeedback({
        type: "error",
        message: `Software update error: ${err.message || "Unknown error"}`,
      });
    } finally {
      setIsUpdatingSoftware(false);
    }
  };

  // Discover plugins on opening or changing to plugins tab
  const handleRefreshPlugins = async () => {
    setIsRefreshingPlugins(true);
    try {
      const baseUrl = `http://${hostInput}:${portInput}`;
      const discovered = await discoverDecaidPlugins(baseUrl);
      setPlugins(discovered);
    } finally {
      setIsRefreshingPlugins(false);
    }
  };

  // Custom profiles cache for backup (refreshed on open, tab switch, import, or gateway sync)
  const [currentCustomProfiles, setCurrentCustomProfiles] = useState<ProfileItem[]>(() =>
    loadCustomProfilesFromStorage()
  );

  useEffect(() => {
    if (isOpen) {
      setAutoBackups(getAutoBackups());
      setCurrentCustomProfiles(loadCustomProfilesFromStorage());
      if (activeTab === "backup") {
        let cancelled = false;
        setIsLoadingSnapshots(true);
        void loadSettingsSnapshotsFromDecaid()
          .then((list) => {
            if (!cancelled) setServerSnapshots(list);
          })
          .finally(() => {
            if (!cancelled) setIsLoadingSnapshots(false);
          });
        return () => {
          cancelled = true;
        };
      }
    }
  }, [isOpen, activeTab]);

  if (!isOpen) return null;

  const headerFit = calculateHeaderFit(headerConfig);

  const handleConnectMachine = async () => {
    setConnectionMessage(null);
    const ok = await decaid.connectLiveMachine(hostInput, portInput);
    if (ok) {
      setConnectionMessage({ type: "success", text: "Connected successfully to Decaid live bridge!" });
      setTimeout(() => setConnectionMessage(null), 4000);
    } else {
      setConnectionMessage({ type: "error", text: `Could not connect to Decaid at ${hostInput}:${portInput}` });
    }
  };

  const handleScanMachines = async () => {
    setIsScanningMachines(true);
    try {
      const list = await decaid.scanForMachines();
      setDiscoveredMachines(list);
    } finally {
      setIsScanningMachines(false);
    }
  };

  const handleScanScales = async () => {
    setIsScanningScales(true);
    try {
      const list = await decaid.scanForScales();
      setDiscoveredScales(list);
    } finally {
      setIsScanningScales(false);
    }
  };

  const handlePairScale = async (scale: DiscoveredScale) => {
    await decaid.pairScale(scale);
  };

  const handleReconnectPreferredScale = async () => {
    setScaleReconnectFeedback(null);
    const ok = await decaid.reconnectPreferredScale({ triggerScan: true });
    if (!ok) {
      setScaleReconnectFeedback("Could not reach scale — make sure the scale is powered on.");
    }
  };

  const handleTogglePlugin = async (pluginId: string, currentEnabled: boolean) => {
    const next = !currentEnabled;
    const updated = plugins.map((p) => (p.id === pluginId ? { ...p, enabled: next } : p));
    setPlugins(updated);
    savePluginsToStorage(updated);
    const baseUrl = `http://${hostInput}:${portInput}`;
    await setDecaidPluginEnabled(baseUrl, pluginId, next);
  };

  // Visualizer Handlers
  const handleSaveVisualizer = async () => {
    const baseUrl = `http://${hostInput}:${portInput}`;
    const synced = await persistVisualizerSettings(baseUrl, visualizerConfig);
    setVisualizerSavedFeedback(
      synced
        ? { synced: true, message: "✓ Settings saved and synced with Decaid!" }
        : {
            synced: false,
            message: "⚠ Saved locally, but Decaid sync failed. Click Save to retry.",
          }
    );
    setTimeout(() => setVisualizerSavedFeedback(null), 4000);
  };

  const handleTestVisualizer = async () => {
    setIsTestingVisualizer(true);
    setVisualizerTestResult(null);
    try {
      const res = await testVisualizerConnection(visualizerConfig.userToken);
      setVisualizerTestResult(res);
    } finally {
      setIsTestingVisualizer(false);
    }
  };

  // DYE Handlers
  const handleSaveDyeConfig = (partial: Partial<DYEPluginConfig>) => {
    const updated = { ...dyeConfig, ...partial };
    setDyeConfig(updated);
    saveDYESettings(updated);
  };

  const handleSyncAllShotsToDye = async () => {
    if (shots.length === 0) {
      setDyeSyncResult({ success: false, message: "No shots in history to synchronize." });
      return;
    }
    setIsSyncingDye(true);
    setDyeSyncProgress({ synced: 0, total: shots.length });
    setDyeSyncResult(null);
    try {
      const baseUrl = `http://${hostInput}:${portInput}`;
      const res = await syncHistoryToDYE(baseUrl, shots, (synced, total) => {
        setDyeSyncProgress({ synced, total });
      });
      setDyeSyncResult({
        success: true,
        message: `Successfully synchronized ${res.synced} shot record${res.synced === 1 ? "" : "s"} to DYE2!`,
      });
    } catch (e: any) {
      setDyeSyncResult({
        success: false,
        message: `Synchronization error: ${e?.message || "Unknown error"}`,
      });
    } finally {
      setIsSyncingDye(false);
    }
  };

  // Backup & Restore Handlers
  const assembleCurrentSettingsPayload = (): PantaRheiSettingsPayload =>
    assembleBackupSettingsPayload({
      theme,
      pngCardConfig: localPngConfig,
      headerConfig,
      clockPaletteId,
      fluidEnabled,
      screensaverConfig: screensaver,
      cockpitConfigs: cockpitConfigs || {
        coffee: { dose: 18.0, targetYield: 36.0, profileId: "idan-strega-plus", ratioText: "1:2.0" },
        steam: { temperature: 150, flowRate: 1.2, durationSeconds: 45, autoPurge: true, autoPurgeSeconds: 3 },
        water: { temperature: 85, flowRate: 4.0, volumeMl: 150, autoStopOnScale: true },
        maintenance: { flushDurationSeconds: 3, flushVolumeMl: 40, preferredCleaningProfileId: "Clean Thorough Forward Flush", transportArmed: false },
      },
      scaleConfig: { autoTareShot: true, autoTareCup: false },
      deviceConfig: {
        host: hostInput,
        port: portInput,
        dontShowStartupModal: typeof window !== "undefined" && localStorage.getItem("pantarhei_dont_show_startup_connect") === "true",
      },
      equipmentInventory: equipmentInv,
      activeEquipment: loadActiveEquipment(),
      machineMaintenanceConfig: maintCfg,
      baristaStartupPolicy,
      drinkWorkflows: loadDrinkWorkflowsFromStorage(),
      steamTimerPresets: loadSteamTimerPresetsFromStorage(),
      drinkCombos: loadDrinkCombosFromStorage(),
      soundPrefs,
      refAlertConfig,
      pinnedRefRegistry,
      barDisplayPrefs,
      stopPredictionStore,
      simplicityMode: isSimplicityMode,
      simplicityPresets,
      grindMemory,
      settingsBundle: collectLocalSettingsBundle(),
      baristas: baristas.length > 0 ? baristas : loadBaristasFromStorage(),
      customers: customers.length > 0 ? customers : loadCustomersFromStorage(),
      anonymizeCustomerPhones,
      visualizerConfig,
      dyeConfig,
    });

  const applyRestoredSettingsToApp = (
    s: PantaRheiSettingsPayload,
    options?: { skipIdentityMerge?: boolean }
  ) => {
    if (s.settingsBundle) {
      const hydrated = applySettingsBundleToLocal(s.settingsBundle);
      if (hydrated) {
        if (hydrated.screensaverConfig) {
          const nextSs = loadScreensaverConfigFromStorage();
          setScreensaver(nextSs);
          onScreensaverConfigChange?.(nextSs);
        }
        if (hydrated.machineMaintenanceConfig) {
          const nextMaint = loadMaintenanceConfig();
          setMaintCfg(nextMaint);
          onMaintenanceConfigChange?.(nextMaint);
        }
        if (hydrated.dyeSettings) {
          setDyeConfig(loadDYESettings());
        }
        if (hydrated.visualizerPrefs) {
          setVisualizerConfig(loadVisualizerSettings());
        }
      }
    }
    if (s.pngCardConfig) {
      setLocalPngConfig(s.pngCardConfig);
      savePngCardConfig(s.pngCardConfig);
      onPngCardConfigChange?.(s.pngCardConfig);
    }
    if (s.theme && onThemeChange) onThemeChange(normalizeAppTheme(s.theme));
    if (s.headerConfig) onHeaderConfigChange(s.headerConfig);
    if (s.clockPaletteId) onClockPaletteChange(s.clockPaletteId);
    if (typeof s.fluidEnabled === "boolean") onFluidEnabledChange(s.fluidEnabled);
    if (typeof s.simplicityMode === "boolean") onSimplicityModeChange?.(s.simplicityMode);
    if (Array.isArray(s.simplicityPresets) && s.simplicityPresets.length === 4) {
      onSimplicityPresetsChange?.(s.simplicityPresets);
    }
    if (Array.isArray(s.grindMemory)) {
      onGrindMemoryChange?.(s.grindMemory);
    }
    if (s.screensaverConfig) {
      setScreensaver(s.screensaverConfig);
      saveScreensaverConfigToStorage(s.screensaverConfig);
      onScreensaverConfigChange?.(s.screensaverConfig);
    }
    if (s.cockpitConfigs && onCockpitConfigsChange) {
      onCockpitConfigsChange(s.cockpitConfigs);
    }
    if (s.equipmentInventory) {
      setEquipmentInv(s.equipmentInventory);
      saveEquipmentInventory(s.equipmentInventory);
      onEquipmentInventoryChange?.(s.equipmentInventory);
    }
    if (s.machineMaintenanceConfig) {
      setMaintCfg(s.machineMaintenanceConfig);
      saveMaintenanceConfig(s.machineMaintenanceConfig);
      onMaintenanceConfigChange?.(s.machineMaintenanceConfig);
    }
    if (s.activeEquipment) {
      saveActiveEquipment(s.activeEquipment);
    }
    if (s.baristaStartupPolicy) {
      onBaristaStartupPolicyChange?.(s.baristaStartupPolicy);
    }
    if (Array.isArray(s.drinkWorkflows)) {
      saveDrinkWorkflowsToStorage(s.drinkWorkflows);
      void decaidStore.set(DRINK_WORKFLOWS_STORE_KEY, s.drinkWorkflows);
    }
    if (Array.isArray(s.steamTimerPresets)) {
      saveSteamTimerPresetsToStorage(s.steamTimerPresets);
      void decaidStore.set(STEAM_TIMER_PRESETS_STORE_KEY, s.steamTimerPresets);
    }
    if (Array.isArray(s.drinkCombos)) {
      saveDrinkCombosToStorage(s.drinkCombos);
      void decaidStore.set(DRINK_COMBOS_STORE_KEY, s.drinkCombos);
    }
    if (s.soundPrefs) {
      const normalized = normalizeSoundPreferences(s.soundPrefs);
      saveSoundPreferences(normalized);
      onSoundPrefsChange?.(normalized);
    }
    if (s.refAlertConfig) {
      const normalized = normalizeRefAlertConfig(s.refAlertConfig);
      saveRefAlertConfig(normalized);
      onUpdateRefAlertConfig?.(normalized);
    }
    if (s.pinnedRefRegistry) {
      const normalized = normalizePinnedRefRegistry(s.pinnedRefRegistry);
      savePinnedRefRegistry(normalized);
      onUpdatePinnedRefRegistry?.(normalized);
    }
    if (s.barDisplayPrefs && onBarDisplayPrefsChange) {
      onBarDisplayPrefsChange(s.barDisplayPrefs);
    }
    if (s.stopPredictionStore && onStopPredictionStoreChange) {
      onStopPredictionStoreChange(s.stopPredictionStore);
    }
    if (s.pluginSettings?.visualizer) {
      const existingVz = loadVisualizerSettings();
      const restoredVis = {
        ...existingVz,
        ...s.pluginSettings.visualizer,
        userToken: s.pluginSettings.visualizer.userToken || existingVz.userToken || visualizerConfig.userToken || "",
      };
      setVisualizerConfig(restoredVis);
      saveVisualizerSettings(restoredVis);
    }
    if (!options?.skipIdentityMerge && Array.isArray(s.baristas) && s.baristas.length > 0) {
      const mergedBaristas = ensureSingleAdminBarista(
        mergeBaristasList(
          baristas.length > 0 ? baristas : loadBaristasFromStorage(),
          s.baristas,
          "merge_deduplicate"
        )
      );
      saveBaristasToStorage(mergedBaristas);
      onBaristasChange?.(mergedBaristas);
    }
    if (!options?.skipIdentityMerge && Array.isArray(s.customers) && s.customers.length > 0) {
      const mergedCustomers = mergeCustomersList(
        customers.length > 0 ? customers : loadCustomersFromStorage(),
        s.customers,
        "merge_deduplicate"
      );
      saveCustomersToStorage(mergedCustomers);
      onCustomersChange?.(mergedCustomers);
    }
    if (s.pluginSettings?.dye2) {
      setDyeConfig(s.pluginSettings.dye2);
      saveDYESettings(s.pluginSettings.dye2);
    }
    scheduleSettingsBundleSync(50);
  };

  const handleExportSettingsBackup = () => {
    const envelope = buildBackupEnvelope({
      type: "settings",
      settings: assembleCurrentSettingsPayload(),
      sourceMachine: {
        model: machineInfo.model,
        serialNumber: machineInfo.serialNumber,
        firmwareVersion: machineInfo.firmwareVersion,
      },
    });
    downloadBackupFile(envelope);
    saveAutoBackup(envelope);
    setAutoBackups(getAutoBackups());
  };

  const handleExportFullBackup = () => {
    const envelope = buildBackupEnvelope({
      type: "full",
      settings: assembleCurrentSettingsPayload(),
      profiles: currentCustomProfiles,
      beans,
      shots,
      baristas: baristas.length > 0 ? baristas : loadBaristasFromStorage(),
      customers: customers.length > 0 ? customers : loadCustomersFromStorage(),
      anonymizeCustomerPhones,
      sourceMachine: {
        model: machineInfo.model,
        serialNumber: machineInfo.serialNumber,
        firmwareVersion: machineInfo.firmwareVersion,
      },
    });
    downloadBackupFile(envelope);
    saveAutoBackup(envelope);
    setAutoBackups(getAutoBackups());
  };

  const handlePushBackupToNetwork = async () => {
    setIsPushingNetwork(true);
    setNetworkPushResult(null);
    try {
      const envelope = buildBackupEnvelope({
        type: "full",
        settings: assembleCurrentSettingsPayload(),
        profiles: currentCustomProfiles,
        beans,
        shots,
        baristas: baristas.length > 0 ? baristas : loadBaristasFromStorage(),
        customers: customers.length > 0 ? customers : loadCustomersFromStorage(),
        anonymizeCustomerPhones,
        sourceMachine: {
          model: machineInfo.model,
          serialNumber: machineInfo.serialNumber,
          firmwareVersion: machineInfo.firmwareVersion,
        },
      });
      const res = await pushBackupToNetworkDevice(networkTargetHost, networkTargetPort, envelope);
      setNetworkPushResult(res);
    } finally {
      setIsPushingNetwork(false);
    }
  };

  const handlePreparePhoneBackupTransfer = async (mode: "full" | "settings" = "full") => {
    setIsGeneratingPhoneBackup(true);
    setPhoneBackupMode(mode);
    try {
      const envelope =
        mode === "settings"
          ? buildBackupEnvelope({
              type: "settings",
              settings: assembleCurrentSettingsPayload(),
              sourceMachine: {
                model: machineInfo.model,
                serialNumber: machineInfo.serialNumber,
                firmwareVersion: machineInfo.firmwareVersion,
              },
            })
          : buildBackupEnvelope({
              type: "full",
              settings: assembleCurrentSettingsPayload(),
              profiles: currentCustomProfiles,
              beans,
              shots,
              baristas: baristas.length > 0 ? baristas : loadBaristasFromStorage(),
              customers: customers.length > 0 ? customers : loadCustomersFromStorage(),
              anonymizeCustomerPhones,
              sourceMachine: {
                model: machineInfo.model,
                serialNumber: machineInfo.serialNumber,
                firmwareVersion: machineInfo.firmwareVersion,
              },
            });
      const shortId = generateUUID().replace(/-/g, "").slice(0, 12);
      await publishCompanionTransferPackage({
        id: shortId,
        kind: "backup",
        title:
          mode === "settings"
            ? "Settings-Only Backup"
            : `Backup (${beans.length} beans · ${shots.length} shots)`,
        createdAt: Date.now(),
        payload: envelope,
      });
      const session = await ensureCompanionSession();
      const shareUrl = buildCompanionShareUrl({
        hostIp:
          decaid.getGatewayLocalIp() ||
          (typeof window !== "undefined" ? window.location.hostname : "localhost"),
        protocol: typeof window !== "undefined" ? window.location.protocol : "http:",
        fallbackHostname: typeof window !== "undefined" ? window.location.hostname : "localhost",
        webPort: typeof window !== "undefined" ? window.location.port : 27828,
        basePath: typeof window !== "undefined" ? window.location.pathname : "/",
        gatewayPort: Number(decaid.getPort() || 8080),
        nonce: session.nonce,
        tab: "transfer",
        transferId: shortId,
      });
      setPhoneBackupShareUrl(shareUrl);
      const qr = await QRCode.toDataURL(shareUrl, {
        margin: 2,
        width: 360,
        errorCorrectionLevel: "L",
        color: { dark: "#000000", light: "#ffffff" },
      });
      setPhoneBackupQrUrl(qr);
    } finally {
      setIsGeneratingPhoneBackup(false);
    }
  };

  const handleExportDecaidArchive = async () => {
    setIsExportingDecaidArchive(true);
    setDecaidArchiveToast(null);
    try {
      const res = await downloadDecaidFullArchive(decaid.getBaseUrl());
      if (res.ok) {
        const sizeKb = res.bytes ? ` (${(res.bytes / 1024).toFixed(1)} KB)` : "";
        setDecaidArchiveToast({
          type: "success",
          message: `Exported ${res.filename || "decent_export.zip"}${sizeKb} — includes store.json with all PantaRhei settings.`,
        });
      } else {
        setDecaidArchiveToast({
          type: "error",
          message: res.error || "Decaid archive export failed.",
        });
      }
    } finally {
      setIsExportingDecaidArchive(false);
    }
  };

  const handleImportDecaidArchiveFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setIsImportingDecaidArchive(true);
    setDecaidArchiveToast(null);
    try {
      const res = await importDecaidFullArchive(decaid.getBaseUrl(), file, decaidArchiveConflict);
      if (res.ok) {
        setDecaidArchiveToast({
          type: res.deferred || res.partial ? "warning" : "success",
          message: res.message,
        });
        if (!res.deferred) {
          onReloadFromDecaidKv?.();
          void onSyncDecaidGrinders?.();
          try {
            const synced = await syncFromDecaidGateway(decaid.getBaseUrl(), 100);
            if (synced) {
              setDecaidSyncResult(synced);
              onImportData?.(synced);
            }
          } catch {}
          const refreshed = await loadSettingsSnapshotsFromDecaid();
          setServerSnapshots(refreshed);
        }
      } else {
        setDecaidArchiveToast({
          type: "error",
          message: res.message,
        });
      }
    } finally {
      setIsImportingDecaidArchive(false);
    }
  };

  const handleSaveServerSnapshot = async () => {
    setIsSavingSnapshot(true);
    setSnapshotToast(null);
    try {
      const res = await saveSettingsSnapshotToDecaid({
        label: snapshotLabelInput,
        settings: assembleCurrentSettingsPayload(),
      });
      setServerSnapshots(res.snapshots);
      setSnapshotLabelInput("");
      setSnapshotToast({
        type: "success",
        message: res.synced
          ? `Saved "${res.entry.label}" to Decaid KV.`
          : `Saved "${res.entry.label}" locally (Decaid offline — will sync later).`,
      });
    } catch (err: any) {
      setSnapshotToast({
        type: "error",
        message: err?.message || "Failed to save restore point.",
      });
    } finally {
      setIsSavingSnapshot(false);
    }
  };

  const handleRestoreServerSnapshot = (snap: SettingsSnapshotEntry) => {
    applyRestoredSettingsToApp(snap.settings);
    setSnapshotToast({
      type: "success",
      message: `Restored settings from "${snap.label}".`,
    });
  };

  const handleDeleteServerSnapshot = async (snap: SettingsSnapshotEntry) => {
    const res = await deleteSettingsSnapshotFromDecaid(snap.id);
    setServerSnapshots(res.snapshots);
    setSnapshotToast({
      type: "success",
      message: `Deleted restore point "${snap.label}".`,
    });
  };

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsImportFileError(null);
    setImportToast(null);

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const text = event.target?.result as string;
        const parsed = JSON.parse(text);
        const preview = previewBackupImport(parsed, {
          profiles: currentCustomProfiles,
          beans,
          shots,
        });

        if (!preview.isValid) {
          setIsImportFileError(preview.error || "Invalid backup file.");
          setParsedImportEnvelope(null);
          setImportPreview(null);
          return;
        }

        setParsedImportEnvelope(parsed);
        setImportPreview(preview);
      } catch (err: any) {
        setIsImportFileError(`Failed to parse backup JSON: ${err.message}`);
        setParsedImportEnvelope(null);
        setImportPreview(null);
      }
    };
    reader.readAsText(file);
  };

  const handleExecuteImport = () => {
    if (!parsedImportEnvelope) return;

    const result = executeBackupImport(
      parsedImportEnvelope,
      {
        profiles: currentCustomProfiles,
        beans,
        shots,
        baristas,
        customers,
      },
      importStrategy
    );

    if (result.success) {
      if (parsedImportEnvelope.type !== "settings") {
        saveCustomProfilesToStorage(result.importedProfiles);
        setCurrentCustomProfiles(result.importedProfiles);
        if (onBeansChange) onBeansChange(result.importedBeans);
        saveBeansToStorage(result.importedBeans);
        if (onShotsChange) onShotsChange(result.importedShots);
        if (result.importedBaristas) {
          const normalizedBaristas = ensureSingleAdminBarista(result.importedBaristas);
          saveBaristasToStorage(normalizedBaristas);
          onBaristasChange?.(normalizedBaristas);
        }
        if (result.importedCustomers) {
          saveCustomersToStorage(result.importedCustomers);
          onCustomersChange?.(result.importedCustomers);
        }
      }

      if (result.restoredSettings) {
        applyRestoredSettingsToApp(result.restoredSettings, {
          skipIdentityMerge: parsedImportEnvelope.type !== "settings",
        });
      }

      setImportToast({ success: true, message: result.message });
      setParsedImportEnvelope(null);
      setImportPreview(null);
      setAutoBackups(getAutoBackups());
    } else {
      setImportToast({ success: false, message: result.message });
    }
  };

  const handleSyncMigrationGateway = async () => {
    setIsSyncingMigrationGateway(true);
    setMigrationToast(null);
    try {
      const gatewayUrl = decaid.getBaseUrl();
      const data = await syncFromDecaidGateway(gatewayUrl, 100);

      // 1. Merge and save profiles
      if (data.profiles.length > 0) {
        const existing = loadCustomProfilesFromStorage();
        const mergedProfs = mergeProfiles([...currentCustomProfiles, ...existing], data.profiles, "merge_deduplicate");
        saveCustomProfilesToStorage(mergedProfs);
        setCurrentCustomProfiles(mergedProfs);
      }

      // 2. Merge and save shots
      if (data.shots.length > 0) {
        const mergedShots = mergeShots(shots, data.shots, "merge_deduplicate");
        saveShotHistoryToStorage(mergedShots);
        if (onShotsChange) onShotsChange(mergedShots);
      }

      // 3. Merge and save beans
      if (data.beans.length > 0) {
        const currentBeans = loadBeansFromStorage();
        const mergedBeans = mergeBeans(currentBeans, data.beans, "merge_deduplicate");
        saveBeansToStorage(mergedBeans);
      }

      // 4. Merge and save equipment inventory
      if (data.equipment) {
        const currentInv = loadEquipmentInventory();
        const updatedInv: EquipmentInventory = {
          ...currentInv,
          grinders: Array.from(new Set([...currentInv.grinders, ...data.equipment.grinders])),
          burrs: Array.from(new Set([...currentInv.burrs, ...data.equipment.burrs])),
          baskets: Array.from(new Set([...currentInv.baskets, ...data.equipment.baskets])),
          scales: Array.from(new Set([...currentInv.scales, ...data.equipment.scales])),
          tampers: Array.from(new Set([...currentInv.tampers, ...data.equipment.tampers])),
          distributors: Array.from(new Set([...currentInv.distributors, ...data.equipment.distributors])),
        };
        saveEquipmentInventory(updatedInv);
      }

      // 5. Update active equipment if found
      if (data.activeEquipment) {
        const currentActive = loadActiveEquipment();
        saveActiveEquipment({
          ...currentActive,
          grinder: data.activeEquipment.grinder || currentActive.grinder,
          burrs: data.activeEquipment.burrs || currentActive.burrs,
          basket: data.activeEquipment.basket || currentActive.basket,
          tampers: data.activeEquipment.tampers && data.activeEquipment.tampers.length > 0 ? data.activeEquipment.tampers : currentActive.tampers,
          distributors: data.activeEquipment.distributors && data.activeEquipment.distributors.length > 0 ? data.activeEquipment.distributors : currentActive.distributors,
        });
      }

      setDecaidSyncResult(data);
      if (onImportData) {
        onImportData(data);
      }
      setMigrationToast({
        type: "success",
        message: `Successfully imported ${data.profiles.length} profiles, ${data.shots.length} shots, ${data.beans.length} coffees, and equipment from Decaid Gateway! Cockpit initialized with your last shot.`,
      });
    } catch (err: any) {
      setMigrationToast({
        type: "error",
        message: `Gateway sync failed: ${err.message || "Could not reach Decaid"}`,
      });
    } finally {
      setIsSyncingMigrationGateway(false);
    }
  };

  const handleSeedBundledProfilesToDecaid = async () => {
    setIsSeedingBundledProfiles(true);
    setMigrationToast(null);
    try {
      const gatewayUrl = `http://${decaid.getHost()}:${decaid.getPort()}`;
      const res = await seedBundledProfilesToDecaid(gatewayUrl, undefined, { force: true });
      if (res.failed > 0 && res.injected === 0 && res.skippedExisting === 0) {
        setMigrationToast({
          type: "error",
          message: `Could not reach Decaid at ${gatewayUrl} to inject bundled profiles.`,
        });
      } else if (res.injected > 0) {
        setMigrationToast({
          type: "success",
          message: `Injected ${res.injected} bundled profiles to Decaid (${res.skippedExisting} already present${res.failed > 0 ? `, ${res.failed} failed` : ""}).`,
        });
      } else {
        setMigrationToast({
          type: "info",
          message: `All ${res.skippedExisting} bundled PantaRhei profiles are already stored in Decaid.`,
        });
      }
    } finally {
      setIsSeedingBundledProfiles(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-6 select-none animate-in fade-in duration-150">
      <div className="w-[860px] max-h-[92vh] rounded-3xl bg-decent-surface border border-decent-border shadow-2xl flex flex-col p-6">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-decent-border/60">
          <div className="flex items-center space-x-2.5">
            <Sliders className="w-5 h-5 text-amber-500" />
            <div>
              <h2 className="text-base font-bold text-white">PantaRhei Settings</h2>
              <div className="text-xs text-decent-muted flex items-center space-x-2 mt-0.5">
                <span className="flex items-center space-x-1">
                  <span className={`w-2 h-2 rounded-full ${machineStatus === "connected" ? "bg-emerald-400" : "bg-rose-500"}`} />
                  <span>DE1: {machineStatus.toUpperCase()}</span>
                </span>
                <span>·</span>
                <span className="flex items-center space-x-1">
                  <span className={`w-2 h-2 rounded-full ${pairedScale ? "bg-emerald-400" : "bg-slate-500"}`} />
                  <span>Scale: {pairedScale ? pairedScale.name : "None"}</span>
                </span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-decent-muted hover:text-white hover:bg-decent-dark transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>


        {/* 2-Level Settings Navigation: 4 Main Category Tabs + Contextual Sub-Tab Bar */}
        <div className="space-y-1.5 p-1.5 bg-decent-dark/80 rounded-2xl border border-decent-border/60 my-3 shrink-0 text-xs">
          {/* Row 1: 4 Primary Group Tabs */}
          <div className="grid grid-cols-4 gap-1.5">
            {SETTINGS_GROUPS.map((group) => {
              const isGroupActive = activeGroup === group.id;
              const groupHasAlert =
                (group.id === "hardware" && Boolean(setupIndicators?.gear || setupIndicators?.maintenance)) ||
                (group.id === "people" && Boolean(setupIndicators?.barista || setupIndicators?.customers));
              const activeStyles =
                group.id === "hardware"
                  ? "bg-sky-500/25 text-sky-200 border border-sky-400/60 shadow-sm"
                  : group.id === "cockpit"
                  ? "bg-amber-500/25 text-amber-200 border border-amber-400/60 shadow-sm"
                  : group.id === "people"
                  ? "bg-emerald-500/25 text-emerald-200 border border-emerald-400/60 shadow-sm"
                  : "bg-purple-500/25 text-purple-200 border border-purple-400/60 shadow-sm";
              const groupIcon =
                group.id === "hardware" ? (
                  <Cpu className="w-3.5 h-3.5" />
                ) : group.id === "cockpit" ? (
                  <Sliders className="w-3.5 h-3.5" />
                ) : group.id === "people" ? (
                  <Users className="w-3.5 h-3.5" />
                ) : (
                  <Puzzle className="w-3.5 h-3.5" />
                );
              return (
                <button
                  key={group.id}
                  type="button"
                  data-settings-group={group.id}
                  onClick={() => handleSelectGroup(group.id)}
                  className={`relative py-2 px-2 rounded-xl font-bold flex items-center justify-center space-x-1.5 transition-all cursor-pointer ${
                    isGroupActive
                      ? activeStyles
                      : "text-decent-muted hover:text-white border border-transparent hover:bg-white/5"
                  }`}
                >
                  {groupHasAlert && (
                    <span
                      aria-hidden="true"
                      className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-rose-500 ring-2 ring-slate-950 pointer-events-none"
                    />
                  )}
                  {groupIcon}
                  <span>{group.label}</span>
                </button>
              );
            })}
          </div>

          {/* Row 2: Contextual Sub-Tabs for Active Group */}
          <div className="flex flex-wrap gap-1 pt-1 border-t border-decent-border/40">
            {activeSubTabs.map((sub) => {
              const isSubActive = activeTab === sub.id;
              const hasSubAlert =
                (sub.id === "machine_care" && Boolean(setupIndicators?.maintenance)) ||
                (sub.id === "equipment" && Boolean(setupIndicators?.gear)) ||
                (sub.id === "baristas" && Boolean(setupIndicators?.barista)) ||
                (sub.id === "customers" && Boolean(setupIndicators?.customers));
              const subIcon =
                sub.id === "pairing" ? (
                  <Bluetooth className="w-3 h-3" />
                ) : sub.id === "machine_care" ? (
                  <Droplets className="w-3 h-3" />
                ) : sub.id === "equipment" ? (
                  <Wrench className="w-3 h-3" />
                ) : sub.id === "brewing" ? (
                  <Volume2 className="w-3 h-3" />
                ) : sub.id === "appearance" ? (
                  <Type className="w-3 h-3" />
                ) : sub.id === "screensaver" ? (
                  <Monitor className="w-3 h-3" />
                ) : sub.id === "png_card" ? (
                  <ImageIcon className="w-3 h-3" />
                ) : sub.id === "baristas" ? (
                  <User className="w-3 h-3" />
                ) : sub.id === "customers" ? (
                  <Users className="w-3 h-3" />
                ) : sub.id === "plugins" ? (
                  <Puzzle className="w-3 h-3" />
                ) : sub.id === "ai" ? (
                  <Mic className="w-3 h-3" />
                ) : (
                  <Database className="w-3 h-3" />
                );
              const labelText =
                sub.id === "baristas"
                  ? `${sub.label} (${baristas.length})`
                  : sub.id === "customers"
                  ? `${sub.label} (${customers.length})`
                  : sub.label;
              return (
                <button
                  key={sub.id}
                  type="button"
                  data-settings-tab={sub.id}
                  onClick={() => handleSelectTab(sub.id)}
                  className={`relative flex-1 min-w-[120px] py-1.5 px-2.5 rounded-lg font-semibold flex items-center justify-center space-x-1.5 transition-all cursor-pointer text-[11.5px] ${
                    isSubActive
                      ? "bg-white/10 text-white border border-white/25 shadow-sm"
                      : "text-decent-muted hover:text-white border border-transparent hover:bg-white/5"
                  }`}
                >
                  {hasSubAlert && (
                    <span
                      aria-hidden="true"
                      className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-slate-950 pointer-events-none"
                    />
                  )}
                  {subIcon}
                  <span className="truncate">{labelText}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* TAB: BREWING & AUDIO (Cockpit) */}
        {activeTab === "brewing" && (
          <ScrollHintArea className="flex-1 overflow-y-auto space-y-4 py-1 pr-1 text-xs" theme={theme}>
            {barDisplayPrefs && onBarDisplayPrefsChange && (
              <div className="p-4 rounded-2xl bg-decent-card border border-decent-border/60 space-y-3">
                <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                  Bar Ergonomics, Scale &amp; Audio
                </h3>

                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="font-semibold text-white">UI Scale</div>
                    <div className="text-[11px] text-decent-muted">Adjust tablet density (85% – 115%)</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min="85"
                      max="115"
                      step="5"
                      value={barDisplayPrefs.uiScalePercent}
                      onChange={(e) =>
                        onBarDisplayPrefsChange({
                          ...barDisplayPrefs,
                          uiScalePercent: Number(e.target.value),
                        })
                      }
                      className="w-28 accent-amber-400 cursor-pointer"
                    />
                    <span className="font-mono font-bold text-amber-300 w-10 text-right">
                      {barDisplayPrefs.uiScalePercent}%
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4 pt-2 border-t border-decent-border/40">
                  <div>
                    <div className="font-semibold text-white">Bag Shortcut Pills</div>
                    <div className="text-[11px] text-decent-muted">Quick-switch dock above active bean card</div>
                  </div>
                  <select
                    value={barDisplayPrefs.bagShortcutsMode}
                    onChange={(e) =>
                      onBarDisplayPrefsChange({
                        ...barDisplayPrefs,
                        bagShortcutsMode: e.target.value as BarDisplayPrefs["bagShortcutsMode"],
                      })
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-decent-dark border border-decent-border text-xs text-white"
                  >
                    <option value="favorites_recent">Favorites + Recent</option>
                    <option value="favorites_only">Favorites Only</option>
                    <option value="off">Hidden</option>
                  </select>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-decent-border/40">
                  <div>
                    <div className="font-semibold text-white">Post-Shot Summary Auto-Close</div>
                    <div className="text-[11px] text-decent-muted">
                      Auto-return to cockpit after a shot — always reachable via top-left QR card
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {POST_SHOT_AUTO_CLOSE_OPTIONS.map((secs: PostShotAutoCloseSeconds) => {
                      const active = barDisplayPrefs.postShotAutoCloseSeconds === secs;
                      return (
                        <button
                          key={secs}
                          type="button"
                          onClick={() =>
                            onBarDisplayPrefsChange({
                              ...barDisplayPrefs,
                              postShotAutoCloseSeconds: secs,
                            })
                          }
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold border transition cursor-pointer ${
                            active
                              ? "bg-amber-500/25 border-amber-400/80 text-amber-200"
                              : "bg-decent-dark/70 border-decent-border/60 text-slate-300 hover:text-white"
                          }`}
                        >
                          {secs === 0 ? "Manual" : `${secs}s`}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-decent-border/40">
                  <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={soundPrefs ? soundPrefs.enabled : barDisplayPrefs.audioCuesEnabled}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        onBarDisplayPrefsChange({
                          ...barDisplayPrefs,
                          audioCuesEnabled: checked,
                        });
                        if (soundPrefs && onSoundPrefsChange) {
                          onSoundPrefsChange({ ...soundPrefs, enabled: checked });
                        }
                      }}
                      className="accent-amber-400 rounded"
                    />
                    <span>Enable tactile sounds &amp; audio cues</span>
                  </label>
                  <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={barDisplayPrefs.showFullscreenPrompt}
                      onChange={(e) =>
                        onBarDisplayPrefsChange({
                          ...barDisplayPrefs,
                          showFullscreenPrompt: e.target.checked,
                        })
                      }
                      className="accent-amber-400 rounded"
                    />
                    <span>Show fullscreen prompt (WebView)</span>
                  </label>
                </div>
              </div>
            )}

            {/* Decaid Gateway Mode & Stop-Prediction Precision */}
            {(gatewayMode !== null || (stopPredictionStore && onStopPredictionStoreChange)) && (
              <div className="p-4 rounded-2xl bg-decent-card border border-decent-border/60 space-y-3">
                {gatewayMode !== null && (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                        <span>Decaid Gateway Mode</span>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-bold border ${
                            gatewayMode === "tracking"
                              ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/50"
                              : "bg-amber-500/20 text-amber-300 border-amber-500/50"
                          }`}
                        >
                          {gatewayMode.toUpperCase()}
                        </span>
                      </div>
                      <p className="text-[11px] text-decent-muted mt-0.5">
                        {gatewayMode === "tracking"
                          ? "Tracking mode active — Decaid handles Stop-at-Weight while PantaRhei renders live telemetry."
                          : "Warning: Stop-at-Weight requires Tracking mode (Disabled hides skin shots; Full skips auto-stop)."}
                      </p>
                    </div>
                    {gatewayMode !== "tracking" && onSetGatewayMode && (
                      <button
                        type="button"
                        onClick={() => void onSetGatewayMode("tracking")}
                        className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs cursor-pointer shrink-0"
                      >
                        Switch to Tracking
                      </button>
                    )}
                  </div>
                )}

                {stopPredictionStore && onStopPredictionStoreChange && (
                  <div className={`space-y-2 ${gatewayMode !== null ? "pt-3 border-t border-decent-border/50" : ""}`}>
                    <div className="text-xs font-bold text-white uppercase tracking-wider">
                      Stop-Early Learning &amp; Virtual Scale Fallback
                    </div>
                    <label className="flex items-center justify-between gap-3 text-xs text-slate-200 cursor-pointer">
                      <span>
                        Auto-learn drip-after-stop offset per profile{" "}
                        <span className="text-[10px] font-mono text-slate-400">
                          ({Object.keys(stopPredictionStore.stopEarlyModels).length} learned)
                        </span>
                      </span>
                      <input
                        type="checkbox"
                        checked={stopPredictionStore.stopEarlyAutoTune}
                        onChange={(e) =>
                          onStopPredictionStoreChange({
                            ...stopPredictionStore,
                            stopEarlyAutoTune: e.target.checked,
                          })
                        }
                        className="accent-sky-400 rounded"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-3 text-xs text-slate-200 cursor-pointer">
                      <span>
                        Enable Virtual Scale (learned water-volume cutoff if scale offline){" "}
                        <span className="text-[10px] font-mono text-slate-400">
                          ({Object.keys(stopPredictionStore.virtualScaleModels).length} models)
                        </span>
                      </span>
                      <input
                        type="checkbox"
                        checked={stopPredictionStore.virtualScaleEnabled}
                        onChange={(e) =>
                          onStopPredictionStoreChange({
                            ...stopPredictionStore,
                            virtualScaleEnabled: e.target.checked,
                          })
                        }
                        className="accent-sky-400 rounded"
                      />
                    </label>
                  </div>
                )}
              </div>
            )}

            {/* Reference Envelope & % Deviation Alerts */}
            {refAlertConfig && onUpdateRefAlertConfig && (
              <div className="p-4 rounded-2xl bg-decent-card border border-decent-border/60 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                      Reference Envelope &amp; % Deviation Alerts
                    </h3>
                    <p className="text-[11px] text-decent-muted mt-0.5">
                      Compare live &amp; static shots against 2–3 matching (Bean + Profile) references using percentage thresholds.
                    </p>
                  </div>
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={refAlertConfig.enabled}
                      onChange={(e) =>
                        onUpdateRefAlertConfig({ ...refAlertConfig, enabled: e.target.checked })
                      }
                      className="accent-amber-400 rounded"
                    />
                    <span>Enabled</span>
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
                  {(["strict", "normal", "relaxed"] as const).map((preset: Exclude<ReferenceAlertPreset, "custom">) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() =>
                        onUpdateRefAlertConfig({
                          ...refAlertConfig,
                          preset,
                          pressurePct: REF_PRESET_THRESHOLDS[preset].pressurePct,
                          flowPct: REF_PRESET_THRESHOLDS[preset].flowPct,
                        })
                      }
                      className={`px-3 py-1 rounded-lg border font-bold capitalize cursor-pointer ${
                        refAlertConfig.preset === preset
                          ? "bg-amber-500/25 border-amber-400 text-amber-200"
                          : "bg-decent-dark border-decent-border text-decent-muted hover:text-white"
                      }`}
                    >
                      {preset} ({REF_PRESET_THRESHOLDS[preset].pressurePct}%/{REF_PRESET_THRESHOLDS[preset].flowPct}%)
                    </button>
                  ))}
                  <label className="flex items-center gap-1.5 ml-auto text-slate-200 cursor-pointer text-xs font-sans">
                    <input
                      type="checkbox"
                      checked={refAlertConfig.liveSoundEnabled}
                      onChange={(e) =>
                        onUpdateRefAlertConfig({
                          ...refAlertConfig,
                          liveSoundEnabled: e.target.checked,
                        })
                      }
                      className="accent-sky-400 rounded"
                    />
                    <span>Live Audio Cue</span>
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-200">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={refAlertConfig.showTunnelOnLive}
                      onChange={(e) =>
                        onUpdateRefAlertConfig({
                          ...refAlertConfig,
                          showTunnelOnLive: e.target.checked,
                        })
                      }
                      className="accent-emerald-400 rounded"
                    />
                    <span>Live Guardrail Tunnel</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={refAlertConfig.showTunnelOnStatic}
                      onChange={(e) =>
                        onUpdateRefAlertConfig({
                          ...refAlertConfig,
                          showTunnelOnStatic: e.target.checked,
                        })
                      }
                      className="accent-emerald-400 rounded"
                    />
                    <span>Static Guardrail Tunnel</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-mono">
                  <label className="space-y-1">
                    <div className="flex justify-between">
                      <span className="text-decent-muted">Pressure Threshold</span>
                      <span className="font-bold text-emerald-400">±{refAlertConfig.pressurePct}%</span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={40}
                      step={1}
                      value={refAlertConfig.pressurePct}
                      onChange={(e) =>
                        onUpdateRefAlertConfig({
                          ...refAlertConfig,
                          preset: "custom",
                          pressurePct: parseInt(e.target.value, 10),
                        })
                      }
                      className="w-full accent-emerald-400 cursor-pointer"
                    />
                  </label>
                  <label className="space-y-1">
                    <div className="flex justify-between">
                      <span className="text-decent-muted">Flow Threshold</span>
                      <span className="font-bold text-sky-400">±{refAlertConfig.flowPct}%</span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={50}
                      step={1}
                      value={refAlertConfig.flowPct}
                      onChange={(e) =>
                        onUpdateRefAlertConfig({
                          ...refAlertConfig,
                          preset: "custom",
                          flowPct: parseInt(e.target.value, 10),
                        })
                      }
                      className="w-full accent-sky-400 cursor-pointer"
                    />
                  </label>
                </div>
              </div>
            )}

            {/* Tactile Sound Library (5 Packs + Per-Event Overrides) */}
            {soundPrefs && onSoundPrefsChange && (
              <div className="p-4 rounded-2xl bg-decent-card border border-decent-border/60 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                      <Volume2 className="w-4 h-4 text-amber-400" />
                      <span>Tactile Sound Library</span>
                    </h3>
                    <p className="text-[11px] text-decent-muted mt-0.5">
                      Offline synthesized Web Audio feedback for buttons, precision rulers, barista/drinker check-in, and shots.
                    </p>
                  </div>
                  <div className="flex items-center flex-wrap gap-2">
                    <span
                      className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${
                        getSoundEngineStatus().state === "running"
                          ? "bg-emerald-500/15 border-emerald-400/50 text-emerald-300"
                          : "bg-amber-500/15 border-amber-400/50 text-amber-300"
                      }`}
                    >
                      Audio: {getSoundEngineStatus().state}
                    </span>
                    <button
                      type="button"
                      data-silent-click="true"
                      onClick={() => {
                        primeSoundEngine();
                        playSoundEvent("barista_load", {
                          forceEnable: true,
                          volumeOverride: soundPrefs.volume,
                          packOverride: soundPrefs.pack,
                        });
                        // Force light refresh so status pill reflects resumed AudioContext state
                        onSoundPrefsChange({ ...soundPrefs });
                      }}
                      className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/60 text-amber-200 text-[11px] font-bold cursor-pointer"
                    >
                      Test Sound
                    </button>
                    <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                      <span>Vol</span>
                      <input
                        type="range"
                        min="0"
                        max="100"
                        step="5"
                        value={soundPrefs.volume}
                        onChange={(e) =>
                          onSoundPrefsChange({ ...soundPrefs, volume: Number(e.target.value) })
                        }
                        className="w-24 accent-amber-400 cursor-pointer"
                      />
                      <span className="font-mono font-bold text-amber-300 w-9 text-right">
                        {soundPrefs.volume}%
                      </span>
                    </label>
                    <button
                      type="button"
                      data-silent-click="true"
                      onClick={() => onSoundPrefsChange({ ...soundPrefs, enabled: !soundPrefs.enabled })}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${
                        soundPrefs.enabled
                          ? "bg-emerald-500/20 border-emerald-400 text-emerald-300"
                          : "bg-slate-800 border-slate-700 text-slate-400"
                      }`}
                    >
                      {soundPrefs.enabled ? "ON" : "MUTED"}
                    </button>
                  </div>
                </div>

                {activeBarista?.preferences.soundOverride &&
                  activeBarista.preferences.soundOverride.mode !== "inherit" && (
                    <div className="px-3 py-2 rounded-xl bg-sky-950/50 border border-sky-500/40 text-[11px] text-sky-200 flex items-center justify-between gap-2">
                      <span>
                        Active barista <strong>{activeBarista.name}</strong> is using a personal{" "}
                        <strong>{activeBarista.preferences.soundOverride.mode}</strong> sound profile
                        {activeBarista.preferences.soundOverride.mode === "custom" &&
                        activeBarista.preferences.soundOverride.pack
                          ? ` (${SOUND_PACKS.find((p) => p.id === activeBarista.preferences.soundOverride?.pack)?.name || ""})`
                          : ""}.
                      </span>
                      {onEditBarista && (
                        <button
                          type="button"
                          onClick={() => onEditBarista(activeBarista)}
                          className="px-2 py-0.5 rounded bg-sky-500/25 hover:bg-sky-500/40 border border-sky-400/50 text-sky-100 text-[10px] font-bold cursor-pointer shrink-0"
                        >
                          Edit
                        </button>
                      )}
                    </div>
                  )}

                {/* 5 Curated Sound Packs */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {SOUND_PACKS.map((pack) => {
                    const isSelected = soundPrefs.pack === pack.id;
                    return (
                      <button
                        key={pack.id}
                        type="button"
                        data-silent-click="true"
                        onClick={() => {
                          onSoundPrefsChange({ ...soundPrefs, pack: pack.id });
                          playSoundEvent("barista_load", {
                            packOverride: pack.id,
                            volumeOverride: soundPrefs.volume,
                            forceEnable: true,
                          });
                        }}
                        className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                          isSelected
                            ? "bg-amber-500/20 border-amber-400 text-amber-100 shadow-sm"
                            : "bg-decent-dark border-decent-border text-slate-300 hover:border-slate-500"
                        }`}
                      >
                        <div className="text-xs font-bold leading-tight">{pack.name}</div>
                        <div className="text-[10px] text-decent-muted mt-0.5 leading-snug">
                          {pack.tagline}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <CollapsibleSection
                  title="Per-Event Sound Overrides"
                  subtitle="Customize individual sounds or mute specific events"
                  badge={Object.keys(soundPrefs.eventOverrides).length > 0 ? `${Object.keys(soundPrefs.eventOverrides).length} custom` : undefined}
                  defaultOpen={false}
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {SOUND_EVENT_META.map((ev) => {
                      const overrideVal: SoundVariantChoice = soundPrefs.eventOverrides[ev.id] || "pack";
                      const previewPack: SoundPackId =
                        overrideVal !== "pack" && overrideVal !== "off"
                          ? overrideVal
                          : soundPrefs.pack;
                      return (
                        <div
                          key={ev.id}
                          className="p-2 rounded-xl bg-decent-dark/80 border border-decent-border/60 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-[11.5px] font-semibold text-white truncate">
                              {ev.label}
                            </div>
                            <div className="text-[9.5px] text-decent-muted truncate">
                              {ev.description}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <select
                              value={overrideVal}
                              onChange={(e) => {
                                const val = e.target.value as SoundVariantChoice;
                                const nextOv = { ...soundPrefs.eventOverrides };
                                if (val === "pack") delete nextOv[ev.id];
                                else nextOv[ev.id] = val;
                                onSoundPrefsChange({ ...soundPrefs, eventOverrides: nextOv });
                              }}
                              className="px-1.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-[10px] text-slate-200 max-w-[112px]"
                            >
                              <option value="pack">Pack Default</option>
                              {SOUND_PACKS.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name}
                                </option>
                              ))}
                              <option value="off">Off</option>
                            </select>
                            <button
                              type="button"
                              disabled={overrideVal === "off"}
                              data-silent-click="true"
                              onClick={() =>
                                playSoundEvent(ev.id as SoundEventId, {
                                  packOverride: previewPack,
                                  volumeOverride: soundPrefs.volume,
                                  isMajor: ev.id === "ruler_tick",
                                  forceEnable: true,
                                })
                              }
                              title={`Preview ${ev.label}`}
                              className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-amber-500/25 border border-slate-700 hover:border-amber-400/60 text-amber-300 flex items-center justify-center cursor-pointer disabled:opacity-35"
                            >
                              <Play className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </CollapsibleSection>
              </div>
            )}
          </ScrollHintArea>
        )}

        {/* TAB: APPEARANCE (Cockpit) */}
        {activeTab === "appearance" && (
          <ScrollHintArea className="flex-1 overflow-y-auto space-y-4 py-1 pr-1 text-xs" theme={theme}>
            {/* Dark / Light UI & Exported PNG Theme */}
            {onThemeChange && (
              <div className="p-4 rounded-2xl bg-decent-card border border-decent-border/60 flex items-center justify-between gap-4">
                <div className="flex items-center space-x-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center shrink-0">
                    {theme === "dark" ? (
                      <Moon className="w-5 h-5 text-indigo-300" />
                    ) : (
                      <Sun className="w-5 h-5 text-amber-500" />
                    )}
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                      Cockpit Theme
                    </h4>
                    <p className="text-[11px] text-decent-muted">
                      Switch the tablet cockpit between Dark Obsidian and White Alabaster across UI, live graphs, and gauges. Exported Shot Card PNG theme is configured separately in Shot Card PNG.
                    </p>
                  </div>
                </div>
                <div className="flex items-center space-x-1.5 bg-decent-dark p-1 rounded-xl border border-decent-border shrink-0">
                  <button
                    type="button"
                    onClick={() => onThemeChange("dark")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center space-x-1.5 transition-all cursor-pointer ${
                      theme === "dark"
                        ? "bg-indigo-600 text-white shadow"
                        : "text-decent-muted hover:text-decent-text"
                    }`}
                  >
                    <Moon className="w-3.5 h-3.5" />
                    <span>Dark</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onThemeChange("light")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center space-x-1.5 transition-all cursor-pointer ${
                      theme === "light"
                        ? "bg-amber-400 text-slate-950 shadow"
                        : "text-decent-muted hover:text-decent-text"
                    }`}
                  >
                    <Sun className="w-3.5 h-3.5" />
                    <span>Light</span>
                  </button>
                </div>
              </div>
            )}

            {/* Home Cafe Header */}
            <div className="p-4 rounded-2xl bg-decent-card border border-decent-border/60">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center space-x-2">
                  <Type className="w-4 h-4 text-amber-400" />
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                    Home Cafe Top Header
                  </h3>
                </div>
                <label className="flex items-center space-x-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={headerConfig.enabled}
                    onChange={(e) =>
                      onHeaderConfigChange({ ...headerConfig, enabled: e.target.checked })
                    }
                    className="rounded bg-decent-dark border-decent-border text-amber-500"
                  />
                  <span className="text-xs text-decent-muted">Show in Ready Mode</span>
                </label>
              </div>

              {headerConfig.enabled && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs text-decent-muted block mb-1">Cafe Name</label>
                      <input
                        type="text"
                        value={headerConfig.text}
                        onChange={(e) =>
                          onHeaderConfigChange({ ...headerConfig, text: e.target.value })
                        }
                        placeholder="e.g. Caffè Panta Rhei, The Workshop"
                        className="w-full px-3 py-2 rounded-xl bg-decent-dark border border-decent-border text-xs text-white focus:outline-none focus:border-amber-500"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-decent-muted block mb-1">Subtitle / Tagline</label>
                      <input
                        type="text"
                        value={headerConfig.subtitleText || ""}
                        onChange={(e) =>
                          onHeaderConfigChange({ ...headerConfig, subtitleText: e.target.value })
                        }
                        placeholder="e.g. Specialty Espresso Bar"
                        className="w-full px-3 py-2 rounded-xl bg-decent-dark border border-decent-border text-xs text-white focus:outline-none focus:border-amber-500"
                      />
                    </div>
                  </div>

                  {/* Font Family Selection */}
                  <div>
                    <label className="text-xs text-decent-muted block mb-1.5">Typographic Font Family</label>
                    <div className="grid grid-cols-5 gap-2">
                      {FONT_OPTIONS.map((f) => (
                        <button
                          key={f.label}
                          type="button"
                          onClick={() => onHeaderConfigChange({ ...headerConfig, fontFamily: f.value })}
                          className={`py-1.5 px-2 rounded-xl border text-[11px] font-semibold transition-all truncate text-center cursor-pointer ${
                            (headerConfig.fontFamily || FONT_OPTIONS[0].value) === f.value
                              ? "bg-amber-500/30 text-amber-300 border-amber-400 shadow-sm"
                              : "bg-decent-dark text-decent-muted border-decent-border hover:text-white"
                          }`}
                          style={{ fontFamily: f.value }}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Font Size & Letter Spacing Controls */}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-xs text-decent-muted">Header Font Size</label>
                        <span className="font-mono text-xs font-bold text-white">{headerConfig.fontSize || 28}px</span>
                      </div>
                      <input
                        type="range"
                        min="16"
                        max="48"
                        step="1"
                        value={headerConfig.fontSize || 28}
                        onChange={(e) => {
                          const v = parseInt(e.target.value, 10);
                          if (Number.isFinite(v)) {
                            onHeaderConfigChange({ ...headerConfig, fontSize: v });
                          }
                        }}
                        className="w-full accent-amber-500 h-1.5 rounded bg-decent-dark cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-xs text-decent-muted">Letter Spacing (Tracking)</label>
                        <span className="font-mono text-xs font-bold text-white">{headerConfig.letterSpacing ?? 2}px</span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="8"
                        step="1"
                        value={headerConfig.letterSpacing ?? 2}
                        onChange={(e) => {
                          const v = parseInt(e.target.value, 10);
                          if (Number.isFinite(v)) {
                            onHeaderConfigChange({ ...headerConfig, letterSpacing: v });
                          }
                        }}
                        className="w-full accent-amber-500 h-1.5 rounded bg-decent-dark cursor-pointer"
                      />
                    </div>
                  </div>

                  {/* Header Title & Subtitle Colors */}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="p-2.5 rounded-xl bg-decent-dark border border-decent-border flex items-center justify-between">
                      <div>
                        <label className="text-[11px] font-semibold text-white block">Title Color</label>
                        <span className="text-[10px] text-decent-muted font-mono">{headerConfig.color || "#ffffff"}</span>
                      </div>
                      <input
                        type="color"
                        value={headerConfig.color || "#ffffff"}
                        onChange={(e) =>
                          onHeaderConfigChange({ ...headerConfig, color: e.target.value })
                        }
                        className="w-8 h-8 rounded-lg cursor-pointer bg-transparent border-0"
                      />
                    </div>

                    <div className="p-2.5 rounded-xl bg-decent-dark border border-decent-border flex items-center justify-between">
                      <div>
                        <label className="text-[11px] font-semibold text-white block">Subtitle Color</label>
                        <span className="text-[10px] text-decent-muted font-mono">{headerConfig.subtitleColor || "#94a3b8"}</span>
                      </div>
                      <input
                        type="color"
                        value={headerConfig.subtitleColor || "#94a3b8"}
                        onChange={(e) =>
                          onHeaderConfigChange({ ...headerConfig, subtitleColor: e.target.value })
                        }
                        className="w-8 h-8 rounded-lg cursor-pointer bg-transparent border-0"
                      />
                    </div>
                  </div>

                  {/* Live Typographic Preview */}
                  <div className="p-4 rounded-xl bg-decent-dark/90 border border-decent-border/60 flex flex-col items-center justify-center">
                    <div className="flex items-center space-x-1.5 text-[11px] text-decent-muted mb-2">
                      <Eye className="w-3.5 h-3.5 text-amber-400" />
                      <span>Live Header Preview ({headerFit.stripeHeight}px height allocated)</span>
                    </div>
                    <div className="flex flex-col items-center text-center">
                      <span
                        className="font-bold tracking-wider leading-tight"
                        style={{
                          fontFamily: headerConfig.fontFamily || "inherit",
                          fontSize: `${headerFit.actualFontSize}px`,
                          color: headerConfig.color || "#ffffff",
                          letterSpacing: `${headerConfig.letterSpacing || 2}px`,
                        }}
                      >
                        {headerConfig.text}
                      </span>
                      {headerConfig.subtitleText && (
                        <span
                          className="tracking-widest uppercase mt-0.5 font-medium"
                          style={{
                            fontSize: `${Math.max(10, Math.round(headerFit.actualFontSize * 0.52))}px`,
                            color: headerConfig.subtitleColor || "#94a3b8",
                          }}
                        >
                          {headerConfig.subtitleText}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Clock Palette */}
            <div className="p-4 rounded-2xl bg-decent-card border border-decent-border/60">
              <div className="flex items-center space-x-2 mb-3">
                <Clock className="w-4 h-4 text-sky-400" />
                <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                  Digital Clock Palette
                </h3>
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                {Object.values(CLOCK_PALETTES).map((pal) => (
                  <button
                    key={pal.id}
                    type="button"
                    onClick={() => onClockPaletteChange(pal.id)}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      clockPaletteId === pal.id
                        ? "bg-sky-500/20 border-sky-400 shadow-md scale-[1.02]"
                        : "bg-decent-dark border-decent-border hover:border-slate-600"
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-xs font-bold text-white">{pal.name}</span>
                    </div>
                    <div className="flex items-center space-x-1 font-mono text-sm font-bold">
                      <span style={{ color: pal.hours }}>12</span>
                      <span style={{ color: pal.separators }}>:</span>
                      <span style={{ color: pal.minutes }}>45</span>
                      <span style={{ color: pal.separators }}>:</span>
                      <span style={{ color: pal.seconds }}>08</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Aquatic Water Dock (Optical Ripples & Sunlit Caustics) */}
            {(() => {
              const curFluidCfg: FluidDockConfig = fluidDockConfig || DEFAULT_FLUID_DOCK_CONFIG;
              const effSize = resolveEffectiveFluidSize(fluidEnabled, curFluidCfg);
              const updateFluidCfg = (partial: Partial<FluidDockConfig>) => {
                const nextRaw: FluidDockConfig = { ...curFluidCfg, ...partial };
                const next: FluidDockConfig =
                  nextRaw.sizePercent > 0 ? { ...nextRaw, collapsed: false } : nextRaw;
                if (onFluidDockConfigChange) {
                  onFluidDockConfigChange(next);
                } else {
                  onFluidEnabledChange(next.sizePercent > 0);
                }
              };
              return (
                <div className="p-4 rounded-2xl bg-decent-card border border-decent-border/60 space-y-3">
                  <div className="flex items-center space-x-3">
                    <div className="w-10 h-10 rounded-xl bg-sky-500/20 border border-sky-400/40 flex items-center justify-center shrink-0">
                      <Droplets className="w-5 h-5 text-sky-400" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                          Aquatic Water Dock
                        </h4>
                        {effSize > 0 && curFluidCfg.collapsed && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 border border-amber-400/40 text-amber-300">
                            Hidden via drawer
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-decent-muted">
                        Calm sunlit caustics and touch-reactive optical ripples along the bottom dock (pauses during extraction).
                      </p>
                    </div>
                  </div>

                  {/* Bottom Dock Size */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div>
                      <div className="text-xs font-semibold text-white">Dock Size (Bottom %)</div>
                      <div className="text-[10.5px] text-decent-muted">Height of the water ribbon from the bottom edge</div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {FLUID_DOCK_SIZE_OPTIONS.map((sz: FluidDockSizePercent) => {
                        const active = effSize === sz;
                        return (
                          <button
                            key={sz}
                            type="button"
                            onClick={() => updateFluidCfg({ sizePercent: sz })}
                            className={`px-3 py-1.5 rounded-lg text-[11px] font-mono font-bold border transition cursor-pointer ${
                              active
                                ? "bg-sky-500/25 border-sky-400/80 text-sky-200"
                                : "bg-decent-dark/70 border-decent-border/60 text-slate-300 hover:text-white"
                            }`}
                          >
                            {sz === 0 ? "None" : `${sz}%`}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Water Opacity */}
                  <div
                    className={`flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-decent-border/40 transition-opacity ${
                      effSize === 0 ? "opacity-45 pointer-events-none" : ""
                    }`}
                  >
                    <div>
                      <div className="text-xs font-semibold text-white">Water Opacity</div>
                      <div className="text-[10.5px] text-decent-muted">Tune visibility against bottom cockpit controls</div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {FLUID_DOCK_OPACITY_OPTIONS.map((op: FluidDockOpacityPercent) => {
                        const active = curFluidCfg.opacityPercent === op;
                        return (
                          <button
                            key={op}
                            type="button"
                            onClick={() => updateFluidCfg({ opacityPercent: op })}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-mono font-bold border transition cursor-pointer ${
                              active
                                ? "bg-sky-500/25 border-sky-400/80 text-sky-200"
                                : "bg-decent-dark/70 border-decent-border/60 text-slate-300 hover:text-white"
                            }`}
                          >
                            {op}%
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })()}
          </ScrollHintArea>
        )}

        {/* TAB: SCREENSAVER (Cockpit) */}
        {activeTab === "screensaver" && (
          <ScrollHintArea className="flex-1 overflow-y-auto space-y-4 py-1 pr-1 text-xs" theme={theme}>
            {/* Master Toggle & Idle Timeout */}
            <div className="p-4 rounded-2xl bg-decent-card border border-decent-border/60 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <Monitor className="w-4 h-4 text-amber-400" />
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                    Ambient Screensaver
                  </h3>
                </div>
                <label className="flex items-center space-x-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={screensaver.enabled}
                    onChange={(e) => updateScreensaver({ enabled: e.target.checked })}
                    className="rounded bg-decent-dark border-decent-border text-amber-500"
                  />
                  <span className="text-xs text-white font-semibold">Enable Screensaver</span>
                </label>
              </div>

              {screensaver.enabled && (
                <div className="space-y-3 pt-1">
                  {/* Idle Timeout Step Slider (10 – 60 min, 5-min steps) */}
                  {(() => {
                    const idleMins = normalizeScreensaverIdleTimeoutMinutes(
                      screensaver.idleTimeoutMinutes
                    );
                    return (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <label
                            htmlFor="screensaver-idle-timeout-slider"
                            className="text-xs text-decent-muted"
                          >
                            Idle Activation Timeout
                          </label>
                          <span className="font-mono text-xs font-bold text-amber-300">
                            {idleMins} min
                          </span>
                        </div>
                        <input
                          id="screensaver-idle-timeout-slider"
                          data-testid="screensaver-idle-timeout-slider"
                          type="range"
                          min={SCREENSAVER_IDLE_MIN_MINUTES}
                          max={SCREENSAVER_IDLE_MAX_MINUTES}
                          step={SCREENSAVER_IDLE_STEP_MINUTES}
                          value={idleMins}
                          onChange={(e) =>
                            updateScreensaver({
                              idleTimeoutMinutes: normalizeScreensaverIdleTimeoutMinutes(
                                e.target.value
                              ),
                            })
                          }
                          className="w-full accent-amber-400 h-1.5 rounded bg-decent-dark cursor-pointer"
                        />
                        <div className="flex justify-between text-[10px] font-mono text-decent-muted px-0.5">
                          {[10, 20, 30, 40, 50, 60].map((mark) => (
                            <span
                              key={mark}
                              className={idleMins === mark ? "text-amber-300 font-bold" : ""}
                            >
                              {mark}m
                            </span>
                          ))}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Images Folder Picker & Pool Management */}
                  <div className="p-3 rounded-2xl bg-decent-dark border border-decent-border/70 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-2">
                        <FolderOpen className="w-4 h-4 text-amber-400" />
                        <div>
                          <span className="text-xs font-bold text-white uppercase tracking-wider block">
                            Screensaver Image Pool
                          </span>
                          <span className="text-[10.5px] text-decent-muted">
                            {customImagesCount > 0
                              ? `Loaded ${customImagesCount} custom images from "${screensaver.imageFolder}"`
                              : "Using default monochromatic collection (16 wallpapers by Jeremy Clark)"}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center space-x-2">
                        <input
                          ref={folderInputRef}
                          type="file"
                          // @ts-ignore
                          webkitdirectory=""
                          directory=""
                          multiple
                          accept="image/*"
                          className="hidden"
                          onChange={handleFolderSelect}
                        />
                        <button
                          type="button"
                          onClick={() => folderInputRef.current?.click()}
                          disabled={isReadingFolder}
                          className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/50 text-xs font-semibold flex items-center space-x-1.5 transition-all cursor-pointer active:scale-95"
                          title="Select a local folder on your tablet or computer containing screensaver images"
                        >
                          <FolderOpen className="w-3.5 h-3.5" />
                          <span>{isReadingFolder ? "Loading Folder..." : "Pick Image Folder"}</span>
                        </button>
                        {customImagesCount > 0 && (
                          <button
                            type="button"
                            onClick={handleClearImages}
                            className="px-2.5 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-xs transition-all cursor-pointer"
                            title="Reset to default specialty coffee collection"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Feedback message */}
                    {folderFeedback && (
                      <div className="text-[11px] px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 font-mono">
                        {folderFeedback}
                      </div>
                    )}

                    {/* Thumbnail Preview Strip */}
                    <div className="flex items-center space-x-2 overflow-x-auto pb-1 pt-0.5">
                      {imagePreviews.map((src, idx) => (
                        <div
                          key={idx}
                          className="w-14 h-10 rounded-lg overflow-hidden shrink-0 border border-decent-border/60 bg-black/40 relative shadow-sm"
                        >
                          <img
                            src={src}
                            alt={`Preview ${idx + 1}`}
                            className="w-full h-full object-cover block"
                          />
                        </div>
                      ))}
                      {imagePreviews.length === 0 && (
                        <span className="text-[11px] text-decent-muted italic py-1">
                          No images loaded. Click "Pick Image Folder" to select your photo folder.
                        </span>
                      )}
                    </div>

                    {/* Slideshow Interval Slider */}
                    <div className="pt-2 border-t border-decent-border/50 flex items-center justify-between">
                      <label className="text-xs text-decent-muted">
                        Slideshow Interval: <span className="font-mono text-amber-300 font-bold">{screensaver.slideshowIntervalSeconds}s</span>
                      </label>
                      <input
                        type="range"
                        min="5"
                        max="60"
                        step="5"
                        value={screensaver.slideshowIntervalSeconds}
                        onChange={(e) => {
                          const v = parseInt(e.target.value, 10);
                          if (Number.isFinite(v)) updateScreensaver({ slideshowIntervalSeconds: v });
                        }}
                        className="w-48 accent-amber-400 h-1.5 rounded bg-decent-dark cursor-pointer"
                      />
                    </div>
                  </div>

                  {/* Image Dimming & Fit Mode */}
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="text-xs text-decent-muted block mb-1">
                        Image Brightness / Dimming ({Math.round(screensaver.dimmingLevel * 100)}%)
                      </label>
                      <input
                        type="range"
                        min="0.1"
                        max="1.0"
                        step="0.05"
                        value={screensaver.dimmingLevel}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          if (Number.isFinite(v)) updateScreensaver({ dimmingLevel: v });
                        }}
                        className="w-full accent-amber-400 h-1.5 rounded bg-decent-dark mt-2 cursor-pointer"
                      />
                    </div>

                    <div>
                      <label className="text-xs text-decent-muted block mb-1">Image Presentation Fit</label>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => updateScreensaver({ imageFit: "contain_blur" })}
                          className={`py-1.5 px-2 rounded-xl border text-[11px] font-semibold transition-all cursor-pointer ${
                            screensaver.imageFit === "contain_blur"
                              ? "bg-amber-500/30 text-amber-300 border-amber-400"
                              : "bg-decent-dark text-decent-muted border-decent-border"
                          }`}
                        >
                          Ambient Blur
                        </button>
                        <button
                          type="button"
                          onClick={() => updateScreensaver({ imageFit: "cover" })}
                          className={`py-1.5 px-2 rounded-xl border text-[11px] font-semibold transition-all cursor-pointer ${
                            screensaver.imageFit === "cover"
                              ? "bg-amber-500/30 text-amber-300 border-amber-400"
                              : "bg-decent-dark text-decent-muted border-decent-border"
                          }`}
                        >
                          Fill / Cover
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Floating Anti-Burn-In Clock Customization */}
            {screensaver.enabled && (
              <div className="p-4 rounded-2xl bg-decent-card border border-decent-border/60 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <Clock className="w-4 h-4 text-sky-400" />
                    <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                      Floating Anti-Burn-In Clock
                    </h3>
                  </div>
                  <label className="flex items-center space-x-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={screensaver.antiBurnInDrift}
                      onChange={(e) => updateScreensaver({ antiBurnInDrift: e.target.checked })}
                      className="rounded bg-decent-dark border-decent-border text-sky-500"
                    />
                    <span className="text-xs text-white">Wall-Bounce Drift</span>
                  </label>
                </div>

                {screensaver.antiBurnInDrift && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold text-white">Drift Speed</div>
                      <div className="text-[10.5px] text-decent-muted">
                        Diagonal bounce speed across X &amp; Y walls
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {(["slow", "medium", "dynamic"] as const).map((spd) => (
                        <button
                          key={spd}
                          type="button"
                          onClick={() => updateScreensaver({ driftSpeed: spd })}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold capitalize transition-all cursor-pointer ${
                            screensaver.driftSpeed === spd
                              ? "bg-sky-500/25 border-sky-400 text-sky-200 font-bold"
                              : "bg-decent-dark border-decent-border text-decent-muted hover:text-white"
                          }`}
                        >
                          {spd}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {screensaver.antiBurnInDrift && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-decent-border/40">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        data-testid="screensaver-collision-sound-toggle"
                        checked={screensaver.collisionSoundEnabled !== false}
                        onChange={(e) =>
                          updateScreensaver({ collisionSoundEnabled: e.target.checked })
                        }
                        className="rounded bg-decent-dark border-decent-border accent-amber-400"
                      />
                      <div>
                        <div className="text-xs font-semibold text-white">Bubble Collision Sound</div>
                        <div className="text-[10.5px] text-decent-muted">
                          Play a soft chime when separate bubbles kiss &amp; bounce
                        </div>
                      </div>
                    </label>
                    <button
                      type="button"
                      data-silent-click="true"
                      onClick={() => playSoundEvent("screensaver_collide", { forceEnable: true })}
                      className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-amber-500/25 border border-slate-700 hover:border-amber-400/60 text-amber-300 text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-all"
                      title="Preview bubble collision chime"
                    >
                      <Play className="w-3 h-3" />
                      <span>Test</span>
                    </button>
                  </div>
                )}

                <CollapsibleSection
                  title="Clock Per-Section Color Pickers"
                  subtitle="Customize Date, Hours, Dots, Minutes & Seconds individually"
                  defaultOpen={false}
                >
                  <div className="grid grid-cols-5 gap-2">
                    {/* Date Color */}
                    <div className="p-2.5 rounded-xl bg-decent-dark border border-decent-border flex flex-col items-center">
                      <span className="text-[10px] text-decent-muted uppercase mb-1">Date</span>
                      <input
                        type="color"
                        value={screensaver.dateColor}
                        onChange={(e) => updateScreensaver({ dateColor: e.target.value })}
                        className="w-7 h-7 rounded cursor-pointer bg-transparent border-0"
                      />
                    </div>

                    {/* Hours Color */}
                    <div className="p-2.5 rounded-xl bg-decent-dark border border-decent-border flex flex-col items-center">
                      <span className="text-[10px] text-decent-muted uppercase mb-1">Hours</span>
                      <input
                        type="color"
                        value={screensaver.hoursColor}
                        onChange={(e) => updateScreensaver({ hoursColor: e.target.value })}
                        className="w-7 h-7 rounded cursor-pointer bg-transparent border-0"
                      />
                    </div>

                    {/* Separators Color */}
                    <div className="p-2.5 rounded-xl bg-decent-dark border border-decent-border flex flex-col items-center">
                      <span className="text-[10px] text-decent-muted uppercase mb-1">Dots (:)</span>
                      <input
                        type="color"
                        value={screensaver.separatorsColor}
                        onChange={(e) => updateScreensaver({ separatorsColor: e.target.value })}
                        className="w-7 h-7 rounded cursor-pointer bg-transparent border-0"
                      />
                    </div>

                    {/* Minutes Color */}
                    <div className="p-2.5 rounded-xl bg-decent-dark border border-decent-border flex flex-col items-center">
                      <span className="text-[10px] text-decent-muted uppercase mb-1">Minutes</span>
                      <input
                        type="color"
                        value={screensaver.minutesColor}
                        onChange={(e) => updateScreensaver({ minutesColor: e.target.value })}
                        className="w-7 h-7 rounded cursor-pointer bg-transparent border-0"
                      />
                    </div>

                    {/* Seconds Color */}
                    <div className="p-2.5 rounded-xl bg-decent-dark border border-decent-border flex flex-col items-center">
                      <span className="text-[10px] text-decent-muted uppercase mb-1">Seconds</span>
                      <input
                        type="color"
                        value={screensaver.secondsColor}
                        onChange={(e) => updateScreensaver({ secondsColor: e.target.value })}
                        className="w-7 h-7 rounded cursor-pointer bg-transparent border-0"
                      />
                    </div>
                  </div>
                </CollapsibleSection>

                {/* Cafe Title & Emblem Display Mode */}
                {(() => {
                  const brandMode = normalizeScreensaverCafeBrandMode(screensaver.cafeBrandMode);
                  const previewTitle = headerConfig.text?.trim() || "Panta Rhei";
                  const previewSubtitle =
                    headerConfig.subtitleText?.trim() ||
                    (headerConfig.text?.trim() ? "" : "Everything Flows");
                  const modeOptions: Array<{ id: ScreensaverCafeBrandMode; label: string }> = [
                    { id: "separate", label: "Separate Bubble" },
                    { id: "combined", label: "With Clock" },
                    { id: "off", label: "Off" },
                  ];
                  return (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div>
                          <div className="text-xs font-semibold text-white">Cafe Title &amp; Emblem</div>
                          <div className="text-[10.5px] text-decent-muted">
                            Hover your Home Cafe name and subtitle on the screensaver
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {modeOptions.map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => updateScreensaver({ cafeBrandMode: opt.id })}
                              className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold transition-all cursor-pointer ${
                                brandMode === opt.id
                                  ? "bg-amber-500/25 border-amber-400 text-amber-200 font-bold"
                                  : "bg-decent-dark border-decent-border text-decent-muted hover:text-white"
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Clock & Cafe Brand Preview */}
                      <div className="p-4 rounded-xl bg-black/90 border border-decent-border/60 flex flex-wrap items-center justify-center gap-4">
                        {brandMode === "separate" && (
                          <div className="px-3.5 py-2.5 rounded-2xl bg-black/75 border border-white/10 flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-400/35 flex items-center justify-center shrink-0">
                              <Coffee className="w-4 h-4 text-amber-400" />
                            </div>
                            <div className="min-w-0">
                              <div
                                className="text-sm font-bold leading-tight truncate max-w-[160px]"
                                style={{
                                  fontFamily: headerConfig.fontFamily || "inherit",
                                  color: headerConfig.color || "#f8fafc",
                                }}
                              >
                                {previewTitle}
                              </div>
                              {previewSubtitle && (
                                <div
                                  className="text-[9px] uppercase tracking-[0.18em] font-semibold truncate max-w-[160px]"
                                  style={{ color: headerConfig.subtitleColor || "#fbbf24" }}
                                >
                                  {previewSubtitle}
                                </div>
                              )}
                            </div>
                          </div>
                        )}

                        <div className="px-4 py-3 rounded-2xl bg-black/75 border border-white/10 flex flex-col items-center justify-center">
                          {brandMode === "combined" && (
                            <div className="flex items-center gap-2 pb-2 mb-2 border-b border-white/10">
                              <div className="w-7 h-7 rounded-lg bg-amber-500/15 border border-amber-400/35 flex items-center justify-center shrink-0">
                                <Coffee className="w-3.5 h-3.5 text-amber-400" />
                              </div>
                              <div className="min-w-0 text-left">
                                <div
                                  className="text-xs font-bold leading-tight truncate max-w-[160px]"
                                  style={{
                                    fontFamily: headerConfig.fontFamily || "inherit",
                                    color: headerConfig.color || "#f8fafc",
                                  }}
                                >
                                  {previewTitle}
                                </div>
                                {previewSubtitle && (
                                  <div
                                    className="text-[8.5px] uppercase tracking-[0.18em] font-semibold truncate max-w-[160px]"
                                    style={{ color: headerConfig.subtitleColor || "#fbbf24" }}
                                  >
                                    {previewSubtitle}
                                  </div>
                                )}
                              </div>
                            </div>
                          )}
                          <div className="text-[11px] font-semibold tracking-wider uppercase mb-1" style={{ color: screensaver.dateColor }}>
                            Monday, Nov 16
                          </div>
                          <div className="text-3xl font-bold font-mono flex items-baseline space-x-1">
                            <span style={{ color: screensaver.hoursColor }}>14</span>
                            <span style={{ color: screensaver.separatorsColor }}>:</span>
                            <span style={{ color: screensaver.minutesColor }}>28</span>
                            <span style={{ color: screensaver.separatorsColor }}>:</span>
                            <span className="text-2xl" style={{ color: screensaver.secondsColor }}>42</span>
                          </div>
                        </div>
                      </div>
                    </>
                  );
                })()}

                <CollapsibleSection
                  title="Sleep Behavior & Bar Safety"
                  subtitle="Hold-to-wake, auto-return dim & native Android screensaver"
                  defaultOpen={false}
                >
                  <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(screensaver.holdToWake)}
                      onChange={(e) => updateScreensaver({ holdToWake: e.target.checked })}
                      className="accent-amber-400 rounded"
                    />
                    <span>Hold-to-wake (650ms hold prevents accidental screen-wipe taps)</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={(screensaver.autoReturnDimMinutes || 0) > 0}
                      onChange={(e) =>
                        updateScreensaver({ autoReturnDimMinutes: e.target.checked ? 1 : 0 })
                      }
                      className="accent-amber-400 rounded"
                    />
                    <span>Auto-return to dim screen after 1 min if DE1 stays asleep</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(screensaver.nativeAndroidScreensaver)}
                      onChange={(e) =>
                        updateScreensaver({ nativeAndroidScreensaver: e.target.checked })
                      }
                      className="accent-amber-400 rounded"
                    />
                    <span>Hand off sleep screen to native Android screensaver</span>
                  </label>
                </CollapsibleSection>
              </div>
            )}
          </ScrollHintArea>
        )}

        {/* TAB: CONNECTIONS & PAIRING (Hardware) */}
        {activeTab === "pairing" && (
          <ScrollHintArea className="flex-1 overflow-y-auto space-y-4 py-1 pr-1 text-xs" theme={theme}>
            {connectionMessage && (
              <div
                className={`p-3 rounded-xl border flex items-center space-x-2 animate-in fade-in duration-150 ${
                  connectionMessage.type === "success"
                    ? "bg-emerald-950/60 border-emerald-500/80 text-emerald-300"
                    : "bg-rose-950/60 border-rose-500/80 text-rose-300"
                }`}
              >
                {connectionMessage.type === "success" ? (
                  <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                )}
                <span className="font-semibold">{connectionMessage.text}</span>
              </div>
            )}

            {/* Machine Section */}
            <div className="p-4 rounded-2xl bg-decent-card border border-decent-border/60 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <Coffee className="w-4 h-4 text-amber-400" />
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                    Decent DE1 Connection
                  </h3>
                </div>
                <span
                  className={`text-[10px] px-2.5 py-0.5 rounded-full font-mono font-bold border ${
                    machineStatus === "connected"
                      ? "bg-emerald-500/20 text-emerald-400 border-emerald-500/50"
                      : "bg-rose-500/20 text-rose-400 border-rose-500/50"
                  }`}
                >
                  {machineStatus.toUpperCase()}
                </span>
              </div>

              {/* Network Host & Port */}
              <div className="grid grid-cols-[1fr_120px_130px] gap-2 items-center">
                <div>
                  <label className="text-[10px] text-decent-muted block mb-0.5 uppercase tracking-wider">
                    Decaid Host / IP
                  </label>
                  <input
                    type="text"
                    value={hostInput}
                    onChange={(e) => setHostInput(e.target.value)}
                    placeholder="localhost or IP"
                    className="w-full px-3 py-1.5 rounded-xl bg-decent-dark border border-decent-border text-white text-xs font-mono focus:outline-none focus:border-amber-400"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-decent-muted block mb-0.5 uppercase tracking-wider">
                    Port
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={portInputText}
                    onChange={(e) => {
                      const raw = e.target.value.replace(/[^0-9]/g, "");
                      setPortInputText(raw);
                      const parsed = parseInt(raw, 10);
                      if (Number.isFinite(parsed) && parsed > 0 && parsed <= 65535) {
                        setPortInput(parsed);
                      }
                    }}
                    onBlur={() => {
                      const parsed = parseInt(portInputText, 10);
                      const valid = Number.isFinite(parsed) && parsed > 0 && parsed <= 65535 ? parsed : 8080;
                      setPortInput(valid);
                      setPortInputText(String(valid));
                    }}
                    className="w-full px-2.5 py-1.5 rounded-xl bg-decent-dark border border-decent-border text-white text-xs font-mono focus:outline-none focus:border-amber-400"
                  />
                </div>
                <div className="pt-3.5">
                  <button
                    type="button"
                    onClick={handleConnectMachine}
                    className="w-full py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center space-x-1 cursor-pointer transition-all shadow-md"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Connect</span>
                  </button>
                </div>
              </div>

              {/* Machine Specs: Model, Serial, Firmware & Software Versions */}
              {(() => {
                const isMachineReachable = machineStatus === "connected" || machineStatus === "simulator";
                return (
              <div className="grid grid-cols-4 gap-2.5 pt-1">
                <div className="p-2.5 rounded-xl bg-decent-dark border border-decent-border/60">
                  <span className="text-[10px] text-decent-muted uppercase">Model</span>
                  <div className="text-xs font-bold text-white font-mono mt-0.5">
                    {isMachineReachable ? machineInfo.model || "Decent DE1" : "Not connected"}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-decent-dark border border-decent-border/60">
                  <span className="text-[10px] text-decent-muted uppercase">Serial</span>
                  <div className="text-xs font-bold text-amber-400 font-mono mt-0.5">
                    {machineStatus === "connected" && machineInfo.serialNumber
                      ? machineInfo.serialNumber
                      : machineStatus === "simulator"
                      ? "SIM-DE1"
                      : "—"}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-decent-dark border border-decent-border/60">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] text-decent-muted uppercase">DE1 Firmware</span>
                    <div className="flex items-center space-x-1.5">
                      {isMachineReachable && renderChannelBadge(systemVersion.firmwareChannel)}
                      {systemVersion.firmwareUpdateAvailable && (
                        <span className="text-[9px] px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 font-bold">
                          v{systemVersion.latestFirmwareVersion}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="text-xs font-bold text-white font-mono mt-0.5">
                    {isMachineReachable && machineInfo.firmwareVersion ? (
                      <>
                        v{machineInfo.firmwareVersion}{" "}
                        {machineInfo.bleVersion && (
                          <span className="text-[10px] text-decent-muted font-normal">(BLE {machineInfo.bleVersion})</span>
                        )}
                      </>
                    ) : (
                      "—"
                    )}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-decent-dark border border-decent-border/60">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] text-decent-muted uppercase">Decaid Software</span>
                    <div className="flex items-center space-x-1.5">
                      {isMachineReachable && renderChannelBadge(systemVersion.softwareChannel)}
                      {systemVersion.softwareUpdateAvailable && (
                        <span className="text-[9px] px-1.5 py-0.2 rounded bg-sky-500/20 text-sky-300 font-bold">
                          v{systemVersion.latestSoftwareVersion}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="text-xs font-bold text-cyan-300 font-mono mt-0.5">
                    {isMachineReachable || decaid.isGatewayReachable()
                      ? `v${systemVersion.softwareVersion || machineInfo.softwareVersion || "—"}`
                      : "—"}
                  </div>
                </div>
              </div>
                );
              })()}

              {/* Power Controls & Machine Scan */}
              <div className="flex items-center justify-between pt-2 border-t border-decent-border/40">
                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={() => decaid.wakeMachine()}
                    className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center space-x-1 cursor-pointer"
                  >
                    <Sun className="w-3 h-3" />
                    <span>Wake</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => decaid.sleepMachine()}
                    className="px-3 py-1 rounded-lg bg-decent-dark hover:bg-slate-800 text-decent-muted hover:text-white border border-decent-border font-semibold flex items-center space-x-1 cursor-pointer"
                  >
                    <Moon className="w-3 h-3" />
                    <span>Sleep</span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleScanMachines}
                  disabled={isScanningMachines}
                  className="px-3 py-1 rounded-lg bg-decent-dark border border-decent-border text-slate-300 hover:text-white flex items-center space-x-1 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${isScanningMachines ? "animate-spin text-amber-400" : ""}`} />
                  <span>{isScanningMachines ? "Checking..." : "Refresh Status"}</span>
                </button>
              </div>

              {discoveredMachines.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  {discoveredMachines.map((m) => (
                    <div
                      key={m.id}
                      className="p-2.5 rounded-xl bg-decent-dark/80 border border-decent-border/60 flex items-center justify-between"
                    >
                      <div className="flex items-center space-x-2">
                        {m.connectionType === "ble" ? (
                          <Bluetooth className="w-4 h-4 text-cyan-400" />
                        ) : (
                          <Wifi className="w-4 h-4 text-amber-400" />
                        )}
                        <div>
                          <span className="text-xs font-bold text-white">{m.name}</span>
                          <span className="text-[10px] text-decent-muted ml-2 font-mono">{m.model} · {m.address}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          if (m.connectionType === "network") {
                            const [h, p] = m.address.split(":");
                            await decaid.connectLiveMachine(h, p ? parseInt(p, 10) : 8080);
                          } else {
                            await decaid.connectMachineDevice(m.id);
                          }
                        }}
                        className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 text-xs font-bold cursor-pointer"
                      >
                        Connect
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="p-4 rounded-2xl bg-decent-card border border-decent-border/60 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <Scale className="w-4 h-4 text-sky-400" />
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                    Bluetooth Scale Pairing
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={handleScanScales}
                  disabled={isScanningScales}
                  className="px-2.5 py-1 rounded-lg bg-decent-dark border border-decent-border text-xs text-slate-300 hover:text-white flex items-center space-x-1 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${isScanningScales ? "animate-spin text-sky-400" : ""}`} />
                  <span>{isScanningScales ? "Checking Decaid..." : "Check Scale Status"}</span>
                </button>
              </div>

              {pairedScale ? (
                <div className="p-3 rounded-xl bg-decent-dark border border-decent-border/60 space-y-2">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-sm font-bold text-white flex items-center space-x-2">
                        <span>{pairedScale.name}</span>
                        <span className="text-[10px] px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-400 font-mono">
                          CONNECTED
                        </span>
                      </div>
                      <div className="text-[10px] text-decent-muted font-mono mt-0.5">{pairedScale.address}</div>
                    </div>
                    <div className="flex items-center space-x-2">
                      <span className="text-xs font-mono text-emerald-400 flex items-center space-x-1">
                        <Battery className="w-4 h-4" />
                        <span>{pairedScale.batteryPercentage}%</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => decaid.tareScale()}
                        className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs cursor-pointer"
                      >
                        Tare (0.0g)
                      </button>
                      <button
                        type="button"
                        onClick={() => decaid.disconnectScale()}
                        className="px-2.5 py-1 rounded-lg bg-rose-950/40 hover:bg-rose-900/40 text-rose-300 border border-rose-800/40 text-xs font-semibold cursor-pointer"
                      >
                        Unpair
                      </button>
                    </div>
                  </div>
                </div>
              ) : preferredScaleId ? (
                <div className="p-3.5 rounded-xl bg-decent-dark border border-amber-500/40 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-bold text-white flex items-center space-x-2">
                        <span>{knownScaleName || "Registered Scale"}</span>
                        <span
                          className={`text-[10px] px-1.5 py-0.2 rounded font-mono ${
                            isReconnectingScale
                              ? "bg-sky-500/20 text-sky-300"
                              : "bg-amber-500/20 text-amber-300"
                          }`}
                        >
                          {isReconnectingScale ? "RECONNECTING..." : "DISCONNECTED"}
                        </span>
                      </div>
                      <div className="text-[10px] text-decent-muted font-mono mt-0.5">
                        {preferredScaleId}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleReconnectPreferredScale}
                      disabled={isReconnectingScale}
                      className="px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs flex items-center space-x-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isReconnectingScale ? "animate-spin" : ""}`} />
                      <span>{isReconnectingScale ? "Reconnecting..." : "Reconnect Scale"}</span>
                    </button>
                  </div>
                  {scaleReconnectFeedback && (
                    <div className="text-[11px] text-amber-300 leading-snug">
                      {scaleReconnectFeedback}
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-4 rounded-xl bg-decent-dark/60 border border-decent-border/60 text-center py-3.5 text-decent-muted text-xs leading-relaxed">
                  No Bluetooth scale is currently connected. Turn on your scale and pair it in <span className="text-sky-300 font-semibold">Decaid Settings → Devices → Scale</span>.
                </div>
              )}

              {/* Scale Sleep Mode (Decaid scalePowerMode) */}
              <div className="p-3 rounded-xl bg-decent-dark/70 border border-decent-border/60 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-white">Scale Sleep Mode (On DE1 Sleep)</span>
                  <div className="flex items-center space-x-1.5">
                    {(
                      [
                        { id: "displayOff", label: "Display Sleep" },
                        { id: "disconnect", label: "Disconnect" },
                        { id: "disabled", label: "Keep On" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={isSavingScalePowerMode}
                        onClick={async () => {
                          setIsSavingScalePowerMode(true);
                          try {
                            await decaid.setScalePowerMode(opt.id);
                          } finally {
                            setIsSavingScalePowerMode(false);
                          }
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                          scalePowerMode === opt.id
                            ? "bg-sky-500/20 text-sky-300 border-sky-400/60"
                            : "bg-decent-surface/70 text-slate-300 border-decent-border/60 hover:text-white"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
                <p className="text-[11px] text-decent-muted leading-snug">
                  <span className="text-sky-300 font-medium">Display Sleep</span> dims the scale screen on DE1 sleep while keeping BLE connected so the Decent Scale wakes automatically with the machine.
                </p>
              </div>

              {discoveredScales.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  {discoveredScales.map((s) => (
                    <div
                      key={s.id}
                      className="p-2.5 rounded-xl bg-decent-dark/80 border border-decent-border/60 flex items-center justify-between"
                    >
                      <div className="flex items-center space-x-2">
                        <Scale className="w-4 h-4 text-sky-400" />
                        <div>
                          <div className="text-xs font-bold text-white">{s.name}</div>
                          <div className="text-[10px] text-decent-muted font-mono">{s.address} · {s.rssi} dBm</div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handlePairScale(s)}
                        className="px-2.5 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 border border-sky-500/40 text-xs font-bold cursor-pointer"
                      >
                        Pair Scale
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Decaid-Managed Shot Sequencing */}
              <div className="pt-2 border-t border-decent-border/40">
                <div className="text-[11px] text-decent-muted leading-snug">
                  Pre-shot auto-tare and Stop-at-Weight are managed natively by Decaid&apos;s ShotSequencer during extraction.
                </div>
              </div>

              {/* Supported Bluetooth Scale Models */}
              <CollapsibleSection
                title="Supported Bluetooth Scale Models"
                subtitle={`${SUPPORTED_SCALE_MODELS.length} supported BLE & USB scale protocols`}
                defaultOpen={false}
              >
                <div className="flex flex-wrap gap-1">
                  {SUPPORTED_SCALE_MODELS.map((m) => (
                    <span
                      key={m.id}
                      className="text-[10px] px-2 py-0.5 rounded-md bg-decent-dark text-slate-300 border border-decent-border"
                    >
                      {m.name}
                    </span>
                  ))}
                </div>
              </CollapsibleSection>
            </div>

            {/* Madball MD1 Single Doser (BLE) */}
            <div className="p-4 rounded-2xl bg-decent-card border border-decent-border space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center space-x-2">
                  <Scale className="w-4 h-4 text-cyan-400" />
                  <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                    Madball MD1 Single Doser (BLE)
                  </h4>
                </div>
                <span
                  className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border ${
                    md1Devices.some((d) => d.state === "connected")
                      ? "bg-emerald-950/60 border-emerald-500/50 text-emerald-300"
                      : md1PluginInstalled
                      ? "bg-cyan-950/60 border-cyan-500/50 text-cyan-300"
                      : "bg-slate-900 border-slate-700 text-slate-400"
                  }`}
                >
                  {md1Devices.some((d) => d.state === "connected")
                    ? "CONNECTED"
                    : md1PluginInstalled
                    ? "PLUGIN READY"
                    : "NOT INSTALLED"}
                </span>
              </div>
              <p className="text-[11px] text-decent-muted leading-snug">
                Optional Bluetooth single-dose station. Bean Cellar <span className="font-mono text-cyan-300">MD1</span> buttons and the hardware popover shortcut stay hidden until the plugin is installed or enabled here.
              </p>

              <label className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-decent-dark border border-decent-border cursor-pointer">
                <span className="text-[11px] text-slate-200 font-semibold">
                  Show MD1 Controls (Bean Cellar &amp; Hardware Bar)
                </span>
                <input
                  type="checkbox"
                  checked={Boolean(isMadballEnabled || md1PluginInstalled)}
                  onChange={(e) => onMadballEnabledChange?.(e.target.checked)}
                  className="accent-cyan-400 w-4 h-4 cursor-pointer"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <label className="flex items-center justify-between gap-2 p-2 rounded-xl bg-decent-dark border border-decent-border cursor-pointer">
                  <span className="text-[10.5px] text-slate-200 font-semibold leading-tight">
                    Auto-Connect on Startup
                  </span>
                  <input
                    type="checkbox"
                    checked={effectiveMd1Prefs.autoConnectOnLaunch}
                    onChange={(e) => updateMd1Prefs({ autoConnectOnLaunch: e.target.checked })}
                    className="accent-emerald-400 w-4 h-4 cursor-pointer shrink-0"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 p-2 rounded-xl bg-decent-dark border border-decent-border cursor-pointer">
                  <span className="text-[10.5px] text-slate-200 font-semibold leading-tight">
                    Auto-Reconnect on Power Loss
                  </span>
                  <input
                    type="checkbox"
                    checked={effectiveMd1Prefs.autoReconnect}
                    onChange={(e) => updateMd1Prefs({ autoReconnect: e.target.checked })}
                    className="accent-emerald-400 w-4 h-4 cursor-pointer shrink-0"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 p-2 rounded-xl bg-decent-dark border border-decent-border cursor-pointer">
                  <span className="text-[10.5px] text-slate-200 font-semibold leading-tight">
                    Auto-Cup ON by Default (Auto-Tare)
                  </span>
                  <input
                    type="checkbox"
                    checked={effectiveMd1Prefs.autoCupDefaultOn}
                    onChange={(e) => updateMd1Prefs({ autoCupDefaultOn: e.target.checked })}
                    className="accent-emerald-400 w-4 h-4 cursor-pointer shrink-0"
                  />
                </label>
              </div>

              {md1StatusMsg && (
                <div className="text-[11px] text-cyan-300 bg-cyan-950/30 border border-cyan-500/30 rounded-lg px-2.5 py-1.5">
                  {md1StatusMsg}
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                {!md1PluginInstalled && (
                  <button
                    type="button"
                    disabled={md1Installing}
                    onClick={async () => {
                      setMd1Installing(true);
                      setMd1StatusMsg("Installing madball-md1.reaplugin…");
                      const res = await installMadballPluginFromGitHub(decaid.getBaseUrl(), {
                        mode: "release",
                        assetName: "madball-md1.reaplugin.zip",
                      });
                      setMd1Installing(false);
                      if (res.ok) {
                        setMd1PluginInstalled(true);
                        onMadballPluginStatusChange?.(true);
                        onMadballEnabledChange?.(true);
                        setMd1StatusMsg("Plugin installed! Tap Open MD1 Station & Calibration to connect over BLE.");
                      } else {
                        setMd1StatusMsg(`Install failed: ${res.error || "Unknown error"}`);
                      }
                    }}
                    className="px-3 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-xs cursor-pointer disabled:opacity-50"
                  >
                    {md1Installing ? "Installing…" : "Install MD1 Plugin"}
                  </button>
                )}
                {md1PluginInstalled && !md1Devices.some((d) => d.state === "connected") && (
                  <button
                    type="button"
                    disabled={md1Reconnecting}
                    onClick={async () => {
                      setMd1Reconnecting(true);
                      setMd1StatusMsg("Scanning & reconnecting to Madball MD1…");
                      const res = await reconnectMadballDevice(decaid.getBaseUrl(), {
                        preferredDeviceId: effectiveMd1Prefs.preferredDeviceId,
                        forceResetStale: true,
                      });
                      setMd1Reconnecting(false);
                      setMd1Devices(res.devices);
                      if (res.ok) {
                        setMd1StatusMsg(`Connected to ${res.device?.name || "MD1"}!`);
                      } else {
                        setMd1StatusMsg(res.error || "MD1 not found nearby.");
                      }
                    }}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs cursor-pointer disabled:opacity-50"
                  >
                    {md1Reconnecting ? "Reconnecting…" : "Reconnect Now"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onMadballEnabledChange?.(true);
                    onClose();
                    onOpenMadballDoser?.("calibration");
                  }}
                  className="px-3 py-1.5 rounded-xl bg-decent-dark hover:bg-slate-800 border border-cyan-500/50 text-cyan-200 font-bold text-xs cursor-pointer"
                >
                  Open MD1 Station &amp; Calibration
                </button>
              </div>
            </div>
          </ScrollHintArea>
        )}

        {/* TAB: MACHINE CARE & UPDATES (Hardware) */}
        {activeTab === "machine_care" && (
          <ScrollHintArea className="flex-1 overflow-y-auto space-y-4 py-1 pr-1 text-xs" theme={theme}>
            {/* Water Tank & Refill Warning (DE1 Hardware Cutoff + 2-Stage Refill Soon) */}
            <div
              ref={waterRefillSectionRef}
              className="p-4 rounded-2xl bg-decent-card border border-decent-border/60 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center space-x-2">
                  <Droplets className="w-4 h-4 text-sky-400" />
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                    Water Tank &amp; Refill Warning
                  </h3>
                </div>
                {machineInfo.hasRefillKit ? (
                  <span className="text-[10px] px-2 py-0.5 rounded-full font-mono font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                    PLUMBED IN
                  </span>
                ) : (
                  <span className="text-[10px] px-2 py-0.5 rounded-full font-mono font-bold bg-sky-500/15 text-sky-300 border border-sky-500/40">
                    {waterRefillDraftMm} mm raw · ~{Math.round(waterMmToMl(applyWaterLevelCorrection(waterRefillDraftMm)))} ml
                  </span>
                )}
              </div>

              {machineInfo.hasRefillKit ? (
                <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-[11px] text-emerald-200">
                  Plumbed-in Refill Kit detected — low-water tank warnings are automatically disabled.
                </div>
              ) : (
                <>
                  {/* Visual Tank Level Bar */}
                  {(() => {
                    const currentMl =
                      typeof machineInfo.waterLevelMm === "number"
                        ? waterMmToMl(machineInfo.waterLevelMm)
                        : (machineInfo.waterLevelMl ?? 0);
                    const cutoffCorrectedMm = applyWaterLevelCorrection(waterRefillDraftMm);
                    const cutoffMl = waterMmToMl(cutoffCorrectedMm);
                    const soonMl = Math.min(DE1_WATER_TANK_MAX_ML, cutoffMl + waterRefillPrefs.warnSoonMarginMl);
                    const currentPct = Math.max(0, Math.min(100, (currentMl / DE1_WATER_TANK_MAX_ML) * 100));
                    const cutoffPct = Math.max(0, Math.min(100, (cutoffMl / DE1_WATER_TANK_MAX_ML) * 100));
                    const soonPct = Math.max(cutoffPct, Math.min(100, (soonMl / DE1_WATER_TANK_MAX_ML) * 100));
                    return (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-decent-muted">
                            Current level:{" "}
                            <span className="font-mono font-bold text-white">
                              {typeof machineInfo.waterLevelMm === "number"
                                ? `${Math.round(currentMl)} ml · ${Math.round(machineInfo.waterLevelMm)} mm`
                                : `${Math.round(currentMl)} ml`}
                            </span>
                          </span>
                          <span className="text-[10px] font-mono text-slate-400">0 – {DE1_WATER_TANK_MAX_ML} ml</span>
                        </div>
                        <div className="relative h-5 rounded-lg bg-slate-950 border border-slate-700/80 overflow-hidden">
                          {/* Current Water Fill */}
                          <div
                            className="absolute inset-y-0 left-0 bg-gradient-to-r from-sky-600/80 to-cyan-400/75 transition-all duration-300"
                            style={{ width: `${currentPct}%` }}
                          />
                          {/* Amber Refill Soon Zone */}
                          {waterRefillPrefs.warnSoonEnabled && (
                            <div
                              className="absolute inset-y-0 bg-amber-400/25 border-r border-amber-400/60"
                              style={{ left: `${cutoffPct}%`, width: `${soonPct - cutoffPct}%` }}
                              title="Non-blocking amber Refill Soon heads-up zone"
                            />
                          )}
                          {/* Red Hardware Cutoff Line (GHC Blue Lockout) */}
                          <div
                            className="absolute inset-y-0 w-0.5 bg-rose-500 shadow-[0_0_6px_rgba(244,63,94,0.9)]"
                            style={{ left: `${cutoffPct}%` }}
                            title={`DE1 GHC Blue Lockout cutoff (~${Math.round(cutoffMl)} ml)`}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[10px] text-slate-400">
                          <span className="text-rose-300">
                            Red line: GHC Blue Lockout ({waterRefillDraftMm} mm raw / {cutoffCorrectedMm} mm tank ≈ {Math.round(cutoffMl)} ml)
                          </span>
                          {waterRefillPrefs.warnSoonEnabled && (
                            <span className="text-amber-300">
                              Amber: Refill Soon (≤ {Math.round(soonMl)} ml)
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Quick Presets */}
                  <div className="grid grid-cols-3 gap-2">
                    {WATER_REFILL_PRESETS.map((preset) => {
                      const presetTankMm = applyWaterLevelCorrection(preset.rawMm);
                      const presetMl = Math.round(waterMmToMl(presetTankMm));
                      const active = waterRefillDraftMm === preset.rawMm;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          disabled={isSavingWaterRefill}
                          onClick={() => void handleApplyWaterRefill(preset.rawMm)}
                          className={`p-2 rounded-xl border text-left transition cursor-pointer disabled:opacity-50 ${
                            active
                              ? "bg-sky-500/20 border-sky-400/70 text-sky-200"
                              : "bg-decent-dark/70 border-decent-border/60 text-slate-300 hover:border-slate-500"
                          }`}
                        >
                          <div className="text-[11px] font-bold">{preset.label}</div>
                          <div className="text-[10px] font-mono opacity-80">
                            {preset.rawMm} mm raw · ~{presetMl} ml
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Fine-Tune Slider + Apply Button */}
                  <div className="flex items-center gap-3">
                    <input
                      type="range"
                      min={WATER_REFILL_MIN_RAW_MM}
                      max={WATER_REFILL_MAX_RAW_MM}
                      step={1}
                      value={waterRefillDraftMm}
                      onChange={(e) => setWaterRefillDraftMm(clampRefillRawMm(Number(e.target.value)))}
                      aria-label="DE1 water refill cutoff in raw millimeters"
                      className="flex-1 accent-sky-400 cursor-pointer"
                    />
                    <button
                      type="button"
                      disabled={isSavingWaterRefill}
                      onClick={() => void handleApplyWaterRefill(waterRefillDraftMm)}
                      className="px-3 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs cursor-pointer shrink-0 disabled:opacity-50"
                    >
                      {isSavingWaterRefill ? "Saving..." : "Apply to DE1"}
                    </button>
                  </div>
                  <p className="text-[10.5px] text-decent-muted leading-snug">
                    Decaid retains this per machine and reapplies it automatically after every DE1 power cycle.
                  </p>

                  {waterRefillToast && (
                    <div
                      className={`p-2 rounded-xl text-[11px] border ${
                        waterRefillToast.type === "success"
                          ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                          : "bg-rose-500/15 border-rose-500/40 text-rose-300"
                      }`}
                    >
                      {waterRefillToast.message}
                    </div>
                  )}

                  {/* 2-Stage Non-Blocking Refill Soon Toggle & Margin */}
                  <div className="pt-2.5 border-t border-decent-border/50 space-y-2">
                    <label className="flex items-center justify-between gap-3 text-xs text-slate-200 cursor-pointer">
                      <span>Show amber &ldquo;Refill Soon&rdquo; heads-up before GHC lockout</span>
                      <input
                        type="checkbox"
                        checked={waterRefillPrefs.warnSoonEnabled}
                        onChange={(e) => {
                          const next = saveWaterRefillPrefs({
                            ...waterRefillPrefs,
                            warnSoonEnabled: e.target.checked,
                          });
                          setWaterRefillPrefs(next);
                        }}
                        className="accent-amber-400 rounded"
                      />
                    </label>
                    {waterRefillPrefs.warnSoonEnabled && (
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-[11px] text-decent-muted">Heads-up margin above cutoff:</span>
                        <div className="flex items-center gap-1.5">
                          {[100, 150, 200, 250].map((ml) => (
                            <button
                              key={ml}
                              type="button"
                              onClick={() => {
                                const next = saveWaterRefillPrefs({
                                  ...waterRefillPrefs,
                                  warnSoonMarginMl: ml,
                                });
                                setWaterRefillPrefs(next);
                              }}
                              className={`px-2 py-1 rounded-lg text-[10.5px] font-mono font-bold border cursor-pointer ${
                                waterRefillPrefs.warnSoonMarginMl === ml
                                  ? "bg-amber-500/20 border-amber-400/70 text-amber-200"
                                  : "bg-decent-dark/70 border-decent-border/60 text-slate-300 hover:text-white"
                              }`}
                            >
                              +{ml} ml
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>

            {/* Machine Maintenance Section */}
            <div className="p-4 rounded-2xl bg-decent-card border border-decent-border/60 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <Wrench className="w-4 h-4 text-amber-400" />
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                    Machine Maintenance
                  </h3>
                </div>
                <span
                  className={`text-[10px] px-2.5 py-0.5 rounded-full font-mono font-bold border ${
                    maintStatus.primaryActionType === "none"
                      ? "bg-emerald-500/20 text-emerald-400 border-emerald-500/50"
                      : "bg-amber-500/20 text-amber-300 border-amber-500/50"
                  }`}
                >
                  {maintStatus.primaryActionType === "none" ? "ALL GOOD" : "ATTENTION NEEDED"}
                </span>
              </div>

              {setupIndicators?.maintenance && (
                <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/40 flex items-center justify-between gap-3">
                  <span className="text-[11px] text-rose-200 leading-snug">
                    Initial setup recommended: review your cleaning &amp; descale reminder intervals or confirm the defaults (2 days / 2 months).
                  </span>
                  {onMarkMaintenanceConfigured && (
                    <button
                      type="button"
                      onClick={onMarkMaintenanceConfigured}
                      className="px-2.5 py-1 rounded-lg bg-rose-500/25 hover:bg-rose-500/35 border border-rose-400/60 text-rose-100 text-[11px] font-bold whitespace-nowrap cursor-pointer shrink-0 transition-colors"
                    >
                      Confirm Defaults
                    </button>
                  )}
                </div>
              )}

              {/* Group Head Cleaning Reminder */}
              <div className="p-3.5 rounded-xl bg-decent-dark/60 border border-decent-border/60 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                    <span className="font-bold text-white text-xs">Group Head Cleaning</span>
                  </div>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                      maintCfg.cleaningReminderEnabled === false
                        ? "bg-slate-700/60 text-slate-300 border border-slate-600"
                        : maintStatus.isCleaningDue
                        ? "bg-rose-500/20 text-rose-300 border border-rose-500/40"
                        : "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                    }`}
                  >
                    {maintCfg.cleaningReminderEnabled === false
                      ? "Muted"
                      : maintStatus.isCleaningDue
                      ? `Due now (${maintStatus.cleaningDaysPassed}d elapsed)`
                      : `Good (${maintStatus.cleaningDaysRemaining}d remaining)`}
                  </span>
                </div>
                <p className="text-[11px] text-decent-muted leading-tight">
                  Running a cleaning profile with a blind basket and a cleaning agent.
                </p>

                <div className="space-y-2 pt-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-2 text-[11px] text-slate-200 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={maintCfg.cleaningReminderEnabled !== false}
                        onChange={(e) => {
                          const updated: MachineMaintenanceConfig = {
                            ...maintCfg,
                            cleaningReminderEnabled: e.target.checked,
                          };
                          setMaintCfg(updated);
                          saveMaintenanceConfig(updated);
                          onMaintenanceConfigChange?.(updated);
                        }}
                        className="accent-amber-500 rounded"
                      />
                      <span>Enable reminder</span>
                    </label>
                    <label className="flex items-center gap-2 text-[11px] text-slate-200 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={maintCfg.autoLoadCleaningProfileWhenDue !== false}
                        onChange={(e) => {
                          const updated: MachineMaintenanceConfig = {
                            ...maintCfg,
                            autoLoadCleaningProfileWhenDue: e.target.checked,
                          };
                          setMaintCfg(updated);
                          saveMaintenanceConfig(updated);
                          onMaintenanceConfigChange?.(updated);
                        }}
                        className="accent-amber-500 rounded"
                      />
                      <span>Auto-load profile when due</span>
                    </label>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="text-[10px] text-decent-muted uppercase tracking-wider shrink-0">
                      Preset:
                    </label>
                    <select
                      value={maintCfg.cleaningProfileTitle || DEFAULT_CLEANING_PROFILE_TITLE}
                      onChange={(e) => {
                        const updated: MachineMaintenanceConfig = {
                          ...maintCfg,
                          cleaningProfileTitle: e.target.value,
                        };
                        setMaintCfg(updated);
                        saveMaintenanceConfig(updated);
                        onMaintenanceConfigChange?.(updated);
                      }}
                      className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-decent-card border border-decent-border text-[11px] text-white focus:outline-none focus:border-amber-400"
                    >
                      {Array.from(
                        new Set([
                          DEFAULT_CLEANING_PROFILE_TITLE,
                          ...availableCleaningProfiles.map((p) => p.title).filter(Boolean),
                          maintCfg.cleaningProfileTitle || DEFAULT_CLEANING_PROFILE_TITLE,
                        ])
                      ).map((title) => (
                        <option key={title} value={title}>
                          {title}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <div className="flex items-center space-x-2">
                    <label className="text-[10px] text-decent-muted uppercase tracking-wider">
                      Interval:
                    </label>
                    <div className="flex items-center space-x-1.5">
                      <input
                        type="range"
                        min="1"
                        max="30"
                        value={maintCfg.cleaningIntervalDays}
                        onChange={(e) => handleUpdateCleaningInterval(Number(e.target.value))}
                        className="w-24 accent-amber-500 cursor-pointer"
                      />
                      <span className="font-mono font-bold text-amber-400 text-xs w-14">
                        {maintCfg.cleaningIntervalDays} {maintCfg.cleaningIntervalDays === 1 ? "day" : "days"}
                      </span>
                    </div>
                  </div>
                  <span className="text-[10px] text-slate-400 font-mono">
                    Last: {formatTimeAgo(maintCfg.lastCleaningTimestamp)}
                  </span>
                </div>

                <div className="flex items-center space-x-2 pt-1 border-t border-decent-border/40">
                  <button
                    type="button"
                    onClick={handleMarkCleanedToday}
                    className="flex-1 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 font-semibold text-xs transition-colors cursor-pointer text-center"
                  >
                    Mark Cleaned Today
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigateToMaintenanceContext?.("cleaning");
                    }}
                    className="flex-1 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 font-semibold text-xs transition-colors cursor-pointer text-center flex items-center justify-center space-x-1"
                  >
                    <Sparkles className="w-3 h-3 text-amber-400" />
                    <span>Run Cleaning Profile</span>
                  </button>
                </div>
              </div>

              {/* Descale Reminder */}
              <div className="p-3.5 rounded-xl bg-decent-dark/60 border border-decent-border/60 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-1.5">
                    <Droplets className="w-3.5 h-3.5 text-sky-400" />
                    <span className="font-bold text-white text-xs">Machine Descale</span>
                  </div>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                      maintCfg.descaleReminderEnabled === false
                        ? "bg-slate-700/60 text-slate-300 border border-slate-600"
                        : maintStatus.isDescaleDue
                        ? "bg-rose-500/20 text-rose-300 border border-rose-500/40"
                        : "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                    }`}
                  >
                    {maintCfg.descaleReminderEnabled === false
                      ? "Muted"
                      : maintStatus.isDescaleDue
                      ? `Due now (${maintStatus.descaleMonthsPassed}m elapsed)`
                      : `Good (${maintStatus.descaleMonthsRemaining}m remaining)`}
                  </span>
                </div>
                <p className="text-[11px] text-decent-muted leading-tight">
                  Boiler and hydraulic circuit descaling reminder.
                </p>
                <label className="flex items-center gap-2 text-[11px] text-slate-200 cursor-pointer select-none pt-0.5">
                  <input
                    type="checkbox"
                    checked={maintCfg.descaleReminderEnabled !== false}
                    onChange={(e) => {
                      const updated: MachineMaintenanceConfig = {
                        ...maintCfg,
                        descaleReminderEnabled: e.target.checked,
                      };
                      setMaintCfg(updated);
                      saveMaintenanceConfig(updated);
                      onMaintenanceConfigChange?.(updated);
                    }}
                    className="accent-sky-500 rounded"
                  />
                  <span>Enable descale reminder</span>
                </label>

                <div className="flex items-center justify-between pt-1">
                  <div className="flex items-center space-x-2">
                    <label className="text-[10px] text-decent-muted uppercase tracking-wider">
                      Interval:
                    </label>
                    <div className="flex items-center space-x-1.5">
                      <input
                        type="range"
                        min="1"
                        max="12"
                        value={maintCfg.descaleIntervalMonths}
                        onChange={(e) => handleUpdateDescaleInterval(Number(e.target.value))}
                        className="w-24 accent-sky-500 cursor-pointer"
                      />
                      <span className="font-mono font-bold text-sky-400 text-xs w-18">
                        {maintCfg.descaleIntervalMonths} {maintCfg.descaleIntervalMonths === 1 ? "month" : "months"}
                      </span>
                    </div>
                  </div>
                  <span className="text-[10px] text-slate-400 font-mono">
                    Last: {formatTimeAgo(maintCfg.lastDescaleTimestamp)}
                  </span>
                </div>

                <div className="flex items-center space-x-2 pt-1 border-t border-decent-border/40">
                  <button
                    type="button"
                    onClick={handleMarkDescaledToday}
                    className="flex-1 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 font-semibold text-xs transition-colors cursor-pointer text-center"
                  >
                    Mark Descaled Today
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigateToMaintenanceContext?.("descale");
                    }}
                    className="flex-1 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 border border-sky-500/40 font-semibold text-xs transition-colors cursor-pointer text-center flex items-center justify-center space-x-1"
                  >
                    <Droplets className="w-3 h-3 text-sky-400" />
                    <span>Run Descale Context</span>
                  </button>
                </div>
              </div>
            </div>

            {/* System Updates (DE1 Firmware & Decaid Software) */}
            <div className="p-4 rounded-2xl bg-decent-card border border-decent-border/60 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2.5">
                    <div className="w-8 h-8 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center">
                      <Download className="w-4 h-4 text-amber-400" />
                    </div>
                    <div>
                      <div className="flex items-center space-x-2">
                        <span className="text-xs font-bold text-white">System Updates (DE1 & Decaid)</span>
                        <span className="text-[9.5px] px-1.5 py-0.2 rounded bg-slate-800 text-decent-muted font-mono">
                          REST /api/v1/info · /api/v1/update
                        </span>
                      </div>
                      <div className="text-[10px] text-decent-muted mt-0.5">
                        Query Decaid Gateway for software releases and flash DE1 machine firmware via BLE
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center space-x-2">
                    {/* Release Channel Selector (Simulator Demo Only — Decaid owns live update channel) */}
                    {machineStatus === "simulator" && (
                      <div className="flex items-center bg-slate-900/90 p-0.5 rounded-xl border border-decent-border/60">
                        {(["stable", "beta", "nightly"] as ReleaseChannel[]).map((ch) => {
                          const isActive = (systemVersion.targetChannel || "stable") === ch;
                          return (
                            <button
                              key={ch}
                              type="button"
                              onClick={() => handleChannelChange(ch)}
                              disabled={isCheckingUpdates || isUpdatingFirmware || isUpdatingSoftware}
                              className={`px-2 py-1 rounded-lg text-[9.5px] font-bold uppercase tracking-wider transition-all cursor-pointer ${
                                isActive
                                  ? ch === "stable"
                                    ? "bg-emerald-500/25 text-emerald-300 border border-emerald-500/50 shadow-sm"
                                    : ch === "beta"
                                    ? "bg-amber-500/25 text-amber-300 border border-amber-500/50 shadow-sm"
                                    : "bg-purple-500/25 text-purple-300 border border-purple-500/50 shadow-sm"
                                  : "text-decent-muted hover:text-white"
                              }`}
                              title={`Switch simulator update channel to ${ch.toUpperCase()}`}
                            >
                              {ch}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={handleCheckUpdates}
                      disabled={isCheckingUpdates || isUpdatingFirmware || isUpdatingSoftware}
                      className="px-3 py-1.5 rounded-xl bg-decent-surface hover:bg-slate-800 border border-decent-border text-xs font-semibold text-white flex items-center space-x-1.5 cursor-pointer disabled:opacity-50 transition-all active:scale-95 shadow-sm"
                      title="Check Decaid REST endpoint /api/v1/update and /api/v1/machine/firmware for updates"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isCheckingUpdates ? "animate-spin text-amber-400" : "text-decent-muted"}`} />
                      <span>{isCheckingUpdates ? "Checking..." : "Check"}</span>
                    </button>
                  </div>
                </div>

                {/* Update Action Buttons (Strictly active only when an update is available) */}
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setConfirmFirmwareFlash(true)}
                    disabled={!systemVersion.firmwareUpdateAvailable || isUpdatingFirmware || isCheckingUpdates || isUpdatingSoftware}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      systemVersion.firmwareUpdateAvailable
                        ? "bg-amber-500/15 border-amber-500/60 hover:bg-amber-500/25 shadow-sm cursor-pointer"
                        : "bg-decent-dark/40 border-decent-border/40 opacity-40 cursor-not-allowed"
                    } ${isUpdatingFirmware ? "opacity-75 cursor-wait" : ""}`}
                    title={systemVersion.firmwareUpdateAvailable ? "Flash new firmware" : "Machine firmware is up to date"}
                  >
                    <div>
                      <div className="flex items-center space-x-1.5">
                        <Cpu className={`w-3.5 h-3.5 ${systemVersion.firmwareUpdateAvailable ? "text-amber-400" : "text-decent-muted"}`} />
                        <span className="text-xs font-bold text-white">Update DE1 Firmware</span>
                        {systemVersion.firmwareUpdateAvailable && (
                          <span className="text-[9.5px] px-1.5 py-0.2 rounded-full bg-amber-500/30 text-amber-300 font-mono font-bold">
                            v{systemVersion.latestFirmwareVersion}
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-decent-muted mt-0.5 font-mono">
                        POST /api/v1/machine/firmware/apply · OTA BLE Flash
                      </div>
                    </div>
                    <div className="shrink-0 ml-2">
                      {isUpdatingFirmware ? (
                        <RefreshCw className="w-4 h-4 text-amber-400 animate-spin" />
                      ) : (
                        <span className={`px-2.5 py-1 rounded-lg text-[10px] font-bold ${
                          systemVersion.firmwareUpdateAvailable
                            ? "bg-amber-400 text-slate-950 shadow-sm"
                            : "bg-slate-800 text-decent-muted"
                        }`}>
                          {systemVersion.firmwareUpdateAvailable ? "Flash Firmware" : "Up to Date"}
                        </span>
                      )}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={handleUpdateSoftware}
                    disabled={!systemVersion.softwareUpdateAvailable || isUpdatingSoftware || isCheckingUpdates || isUpdatingFirmware}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      systemVersion.softwareUpdateAvailable
                        ? "bg-sky-500/15 border-sky-500/60 hover:bg-sky-500/25 shadow-sm cursor-pointer"
                        : "bg-decent-dark/40 border-decent-border/40 opacity-40 cursor-not-allowed"
                    } ${isUpdatingSoftware ? "opacity-75 cursor-wait" : ""}`}
                    title={systemVersion.softwareUpdateAvailable ? "Install Decaid software update" : "Decaid software is up to date"}
                  >
                    <div>
                      <div className="flex items-center space-x-1.5">
                        <Layers className={`w-3.5 h-3.5 ${systemVersion.softwareUpdateAvailable ? "text-sky-400" : "text-decent-muted"}`} />
                        <span className="text-xs font-bold text-white">Update Decaid Software</span>
                        {systemVersion.softwareUpdateAvailable && (
                          <span className="text-[9.5px] px-1.5 py-0.2 rounded-full bg-sky-500/30 text-sky-300 font-mono font-bold">
                            v{systemVersion.latestSoftwareVersion}
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-decent-muted mt-0.5 font-mono">
                        GET /api/v1/update · Tablet Gateway
                      </div>
                    </div>
                    <div className="shrink-0 ml-2">
                      {isUpdatingSoftware ? (
                        <RefreshCw className="w-4 h-4 text-sky-400 animate-spin" />
                      ) : (
                        <span className={`px-2.5 py-1 rounded-lg text-[10px] font-bold ${
                          systemVersion.softwareUpdateAvailable
                            ? "bg-sky-400 text-slate-950 shadow-sm"
                            : "bg-slate-800 text-decent-muted"
                        }`}>
                          {systemVersion.softwareUpdateAvailable ? "Update Decaid" : "Up to Date"}
                        </span>
                      )}
                    </div>
                  </button>
                </div>

                {/* Release Notes Hint for Pending DE1 Firmware */}
                {systemVersion.firmwareUpdateAvailable &&
                  systemVersion.latestFirmwareReleaseNotes &&
                  !confirmFirmwareFlash &&
                  !isUpdatingFirmware && (
                    <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-100/90 leading-snug">
                      <span className="font-bold text-amber-300">v{systemVersion.latestFirmwareVersion} notes: </span>
                      {systemVersion.latestFirmwareReleaseNotes}
                    </div>
                  )}

                {/* Inline Release Notes Hint (confirmation & live progress render in centered modal below) */}

                {/* Feedback & Status Message Banner */}
                {updateFeedback && (
                  <div
                    ref={firmwareStatusRef}
                    className={`p-2.5 rounded-xl text-xs flex items-center space-x-2 border animate-in fade-in duration-150 ${
                    updateFeedback.type === "success"
                      ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                      : updateFeedback.type === "error"
                      ? "bg-rose-500/15 border-rose-500/40 text-rose-300"
                      : "bg-amber-500/15 border-amber-500/40 text-amber-200"
                  }`}>
                    {updateFeedback.type === "success" ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    ) : updateFeedback.type === "error" ? (
                      <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                    ) : updateFeedback.type === "loading" ? (
                      <RefreshCw className="w-4 h-4 text-amber-400 animate-spin shrink-0" />
                    ) : (
                      <Download className="w-4 h-4 text-amber-400 shrink-0" />
                    )}
                    <span className="flex-1 font-medium">{updateFeedback.message}</span>
                  </div>
                )}
            </div>
          </ScrollHintArea>
        )}

        {/* TAB: SHOT CARD PNG CUSTOMIZER */}
        {activeTab === "png_card" && (
          <ScrollHintArea className="flex-1 overflow-y-auto space-y-4 py-1 pr-1 text-xs" theme={theme}>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Left Column: Controls */}
              <div className="space-y-3">
                <div className="p-3.5 rounded-2xl bg-decent-card border border-decent-border/70 space-y-2.5">
                  <div className="text-[11px] font-bold text-amber-400 uppercase tracking-wider">
                    Card Theme & Graphic Style
                  </div>
                  <div>
                    <label className="text-[10px] text-decent-muted uppercase block mb-0.5">
                      Shot Card PNG Theme (Independent of Cockpit)
                    </label>
                    <p className="text-[10px] text-decent-muted mb-1.5">
                      Applies only to exported PNG shot cards and QR links — does not change your cockpit theme.
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { id: "dark", label: "Dark PNG" },
                          { id: "light", label: "Light PNG" },
                        ] as Array<{ id: PngThemeMode; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updatePngConfig({ themeMode: opt.id })}
                          className={`py-2 px-3 rounded-xl border text-[11px] font-bold flex items-center justify-center space-x-1.5 cursor-pointer transition-all ${
                            localPngConfig.themeMode === opt.id
                              ? opt.id === "light"
                                ? "bg-amber-400/25 border-amber-400 text-amber-200 shadow-sm"
                                : "bg-indigo-500/30 border-indigo-400 text-indigo-200 shadow-sm"
                              : "bg-decent-dark border-decent-border text-decent-muted hover:text-white"
                          }`}
                        >
                          {opt.id === "dark" ? (
                            <Moon className="w-3.5 h-3.5" />
                          ) : (
                            <Sun className="w-3.5 h-3.5" />
                          )}
                          <span>{opt.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="text-[10px] text-decent-muted uppercase block mb-1">Graphic Overlay</label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          { id: "minimal", label: "Minimal" },
                          { id: "coffee_emblem", label: "Coffee Emblem" },
                          { id: "telemetry_grid", label: "Telemetry Grid" },
                          { id: "cafe_banner", label: "Cafe Banner" },
                        ] as Array<{ id: PngGraphicStyle; label: string }>
                      ).map((g) => (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => updatePngConfig({ graphicStyle: g.id })}
                          className={`py-1.5 px-2.5 rounded-xl border text-[11px] font-semibold cursor-pointer ${
                            localPngConfig.graphicStyle === g.id
                              ? "bg-amber-500/25 border-amber-400 text-amber-300"
                              : "bg-decent-dark border-decent-border text-decent-muted hover:text-white"
                          }`}
                        >
                          {g.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-decent-card border border-decent-border/70 space-y-2.5">
                  <div className="text-[11px] font-bold text-amber-400 uppercase tracking-wider">
                    Branding, Top Banner &amp; Bottom-Right Watermark
                  </div>
                  <label className="flex items-center justify-between p-2 rounded-xl bg-decent-dark border border-decent-border/60 cursor-pointer">
                    <span>Show &quot;PantaRhei&quot; Text</span>
                    <input
                      type="checkbox"
                      checked={localPngConfig.showPantaRheiBrand !== false}
                      onChange={(e) => updatePngConfig({ showPantaRheiBrand: e.target.checked })}
                      className="accent-amber-500 w-4 h-4"
                    />
                  </label>
                  <div>
                    <label className="text-[10px] text-decent-muted uppercase block mb-1">
                      Top Banner Custom Text (Right of/Replacing Brand)
                    </label>
                    <input
                      type="text"
                      maxLength={42}
                      value={localPngConfig.customHeaderTitle || ""}
                      onChange={(e) => updatePngConfig({ customHeaderTitle: e.target.value })}
                      placeholder="e.g. Caffè Idan · Home Espresso Bar"
                      className="w-full px-3 py-1.5 rounded-xl bg-decent-dark border border-decent-border text-white text-xs focus:outline-none focus:border-amber-400"
                    />
                  </div>

                  <div className="pt-1 border-t border-decent-border/40 space-y-2">
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="text-[11px] font-semibold text-white block">
                          Bottom-Right Logo Watermark
                        </span>
                        <span className="text-[10px] text-decent-muted">
                          Auto-sized in footer strip (max 136×56px) so graph curves stay clear.
                        </span>
                      </div>
                      <label className="px-2.5 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 text-[11px] font-bold cursor-pointer flex items-center space-x-1 shrink-0">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{localPngConfig.watermarkLogoDataUrl ? "Replace Logo" : "Upload Logo"}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/svg+xml"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            e.target.value = "";
                            if (!file) return;
                            try {
                              const resized = await resizeWatermarkLogoFile(file);
                              updatePngConfig({ watermarkLogoDataUrl: resized });
                            } catch {}
                          }}
                          className="hidden"
                        />
                      </label>
                    </div>

                    {localPngConfig.watermarkLogoDataUrl && (
                      <div className="p-2.5 rounded-xl bg-decent-dark border border-decent-border/60 flex items-center justify-between gap-3">
                        <div className="flex items-center space-x-3">
                          <img
                            src={localPngConfig.watermarkLogoDataUrl}
                            alt="Watermark preview"
                            className="h-9 max-w-[96px] object-contain rounded bg-white/5 p-1"
                          />
                          <div>
                            <div className="text-[10px] text-decent-muted">
                              Opacity ({Math.round(localPngConfig.watermarkOpacity * 100)}%)
                            </div>
                            <input
                              type="range"
                              min={0.15}
                              max={1}
                              step={0.05}
                              value={localPngConfig.watermarkOpacity}
                              onChange={(e) => {
                                const v = parseFloat(e.target.value);
                                if (Number.isFinite(v)) updatePngConfig({ watermarkOpacity: v });
                              }}
                              className="w-28 accent-amber-400"
                            />
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => updatePngConfig({ watermarkLogoDataUrl: undefined })}
                          className="p-1.5 rounded-lg bg-rose-950/40 hover:bg-rose-900/50 border border-rose-500/30 text-rose-300 cursor-pointer"
                          title="Remove logo watermark"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-decent-card border border-decent-border/70 space-y-2.5">
                  <div className="text-[11px] font-bold text-cyan-400 uppercase tracking-wider">
                    Identity Badges (Phone Never Exported)
                  </div>
                  <div className="space-y-1.5">
                    <label className="flex items-center justify-between p-2 rounded-xl bg-decent-dark border border-decent-border/60 cursor-pointer">
                      <span>Show Barista Name ("Extracted by")</span>
                      <input
                        type="checkbox"
                        checked={localPngConfig.showBaristaName}
                        onChange={(e) => updatePngConfig({ showBaristaName: e.target.checked })}
                        className="accent-amber-500 w-4 h-4"
                      />
                    </label>
                    <label className="flex items-center justify-between p-2 rounded-xl bg-decent-dark border border-decent-border/60 cursor-pointer">
                      <span>Show Barista Avatar Badge</span>
                      <input
                        type="checkbox"
                        checked={localPngConfig.showBaristaAvatar}
                        onChange={(e) => updatePngConfig({ showBaristaAvatar: e.target.checked })}
                        className="accent-amber-500 w-4 h-4"
                      />
                    </label>
                    <label className="flex items-center justify-between p-2 rounded-xl bg-decent-dark border border-decent-border/60 cursor-pointer">
                      <span>Show Drinker Name ("Prepared for")</span>
                      <input
                        type="checkbox"
                        checked={localPngConfig.showCustomerName}
                        onChange={(e) => updatePngConfig({ showCustomerName: e.target.checked })}
                        className="accent-emerald-500 w-4 h-4"
                      />
                    </label>
                  </div>

                  <div>
                    <label className="text-[10px] text-decent-muted uppercase block mb-1">
                      Custom Footer Tagline
                    </label>
                    <input
                      type="text"
                      value={localPngConfig.customFooterTag || ""}
                      onChange={(e) => updatePngConfig({ customFooterTag: e.target.value })}
                      placeholder="e.g. Dialed at Home Espresso Bar"
                      className="w-full px-3 py-1.5 rounded-xl bg-decent-dark border border-decent-border text-white text-xs focus:outline-none focus:border-amber-400"
                    />
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-decent-card border border-decent-border/70 space-y-2">
                  <div className="text-[11px] font-bold text-emerald-400 uppercase tracking-wider">
                    Exported Graph Lines & Channeling
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { key: "pressure", label: "Pressure (bar)" },
                        { key: "waterFlow", label: "Water Flow (ml/s)" },
                        { key: "weightFlow", label: "Weight Flow (g/s)" },
                        { key: "weight", label: "Yield Weight (g)" },
                        { key: "dRdt", label: "dR/dt Derivative" },
                        { key: "channelFlags", label: "Channeling Flags" },
                      ] as Array<{ key: keyof GraphSeriesVisibility; label: string }>
                    ).map((line) => (
                      <label
                        key={line.key}
                        className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-decent-dark border border-decent-border/60 cursor-pointer"
                      >
                        <span className="text-[11px]">{line.label}</span>
                      <input
                        type="checkbox"
                        checked={Boolean(localPngConfig.visibility[line.key])}
                        onChange={(e) =>
                          updatePngConfig({
                            visibility: {
                              ...localPngConfig.visibility,
                              [line.key]: e.target.checked,
                            },
                          })
                        }
                        className="accent-amber-500"
                      />
                    </label>
                  ))}
                  <label className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-decent-dark border border-decent-border/60 cursor-pointer col-span-2">
                    <span className="text-[11px]">Step Trigger Progression Rail (&gt;bars, ml/s, g →)</span>
                    <input
                      type="checkbox"
                      checked={Boolean(localPngConfig.showStepTriggers)}
                      onChange={(e) => updatePngConfig({ showStepTriggers: e.target.checked })}
                      className="accent-amber-500"
                    />
                  </label>
                </div>
                  <div className="pt-1 flex items-center justify-between">
                    <span className="text-[11px] text-decent-muted">Channeling Sensitivity</span>
                    <select
                      value={localPngConfig.channelSensitivity}
                      onChange={(e) =>
                        updatePngConfig({ channelSensitivity: e.target.value as ChannelSensitivity })
                      }
                      className="px-2.5 py-1 rounded-xl bg-decent-dark border border-decent-border text-white text-[11px]"
                    >
                      <option value="sensitive">Sensitive</option>
                      <option value="moderate">Moderate</option>
                      <option value="low">Low</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Right Column: Live Shot Card Preview */}
              <div className="p-3.5 rounded-2xl bg-decent-card border border-decent-border/70 flex flex-col space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-white uppercase tracking-wider">
                    Live 1200×675 Shot Card Preview
                  </span>
                  <span className="text-[10px] text-decent-muted">Synced to QR downloads</span>
                </div>
                <div className="rounded-xl overflow-hidden border border-decent-border bg-black/50 aspect-video flex items-center justify-center">
                  {pngPreviewUrl ? (
                    <img src={pngPreviewUrl} alt="Shot card PNG preview" className="w-full h-full object-contain" />
                  ) : (
                    <span className="text-[11px] text-decent-muted">Rendering preview...</span>
                  )}
                </div>
              </div>
            </div>
          </ScrollHintArea>
        )}

        {/* TAB: BARISTAS MANAGEMENT */}
        {activeTab === "baristas" && (
          <ScrollHintArea className="flex-1 overflow-y-auto space-y-4 py-1 pr-1 text-xs" theme={theme}>
            <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                  Barista Accounts & Startup Policy
                </h3>
                <p className="text-[11px] text-decent-muted mt-0.5">
                  Per-barista theme, presets, visible profiles, tool overrides, and downloadable QR badges.
                </p>
              </div>
              <div className="flex items-center space-x-2 shrink-0">
                <select
                  value={baristaStartupPolicy.mode}
                  onChange={(e) => {
                    const mode = e.target.value === "fixed" ? "fixed" : "last_active";
                    onBaristaStartupPolicyChange?.(
                      mode === "fixed"
                        ? {
                            mode: "fixed",
                            fixedBaristaId:
                              baristaStartupPolicy.fixedBaristaId ||
                              baristas.find((b) => b.isAdmin)?.id ||
                              baristas[0]?.id,
                          }
                        : { mode: "last_active" }
                    );
                  }}
                  className="px-2.5 py-1.5 rounded-xl bg-decent-dark border border-decent-border text-white text-[11px]"
                >
                  <option value="last_active">Startup: Remember Last</option>
                  <option value="fixed">Startup: Fixed Barista</option>
                </select>
                {baristaStartupPolicy.mode === "fixed" && baristas.length > 0 && (
                  <select
                    value={baristaStartupPolicy.fixedBaristaId || ""}
                    onChange={(e) =>
                      onBaristaStartupPolicyChange?.({
                        mode: "fixed",
                        fixedBaristaId: e.target.value || undefined,
                      })
                    }
                    className="px-2 py-1.5 rounded-xl bg-decent-dark border border-decent-border text-amber-300 text-[11px]"
                  >
                    {baristas.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                )}
                {onAddBarista && (
                  <button
                    type="button"
                    onClick={onAddBarista}
                    className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-bold text-xs flex items-center space-x-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Barista</span>
                  </button>
                )}
              </div>
            </div>

            {baristas.length === 0 ? (
              <div className="p-8 rounded-2xl bg-decent-card border border-decent-border text-center text-decent-muted">
                No baristas configured yet. Click Add Barista to create the first Administrator barista.
              </div>
            ) : (
              <div className="space-y-2">
                {baristas.map((b) => {
                  const isCurrent = b.id === activeBaristaId;
                  return (
                    <div
                      key={b.id}
                      className={`p-3 rounded-2xl border flex items-center justify-between gap-3 ${
                        isCurrent
                          ? "bg-amber-500/10 border-amber-400/60"
                          : "bg-decent-card border-decent-border/70"
                      }`}
                    >
                      <div className="flex items-center space-x-3 min-w-0">
                        <BaristaAvatarBadge
                          name={b.name}
                          initials={b.initials}
                          avatar={b.avatar}
                          accentColor={b.accentColor}
                          isAdmin={b.isAdmin}
                          sizePx={42}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center space-x-1.5 flex-wrap">
                            <span className="font-bold text-white truncate">{b.name}</span>
                            {b.isAdmin && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[9.5px] font-bold flex items-center space-x-0.5">
                                <Crown className="w-2.5 h-2.5" />
                                <span>Admin</span>
                              </span>
                            )}
                            {b.pinHash && (
                              <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 text-[9.5px] flex items-center space-x-0.5">
                                <Lock className="w-2.5 h-2.5" />
                                <span>PIN</span>
                              </span>
                            )}
                            {isCurrent && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[9.5px] font-bold">
                                Active
                              </span>
                            )}
                          </div>
                          <div className="text-[10.5px] text-decent-muted">
                            {b.usageCount} switches · {(b.profileState?.hiddenProfileIds || []).length} hidden profiles · {(b.defaults?.applyDefaultsOnSwitch ? "Auto-push defaults" : "UI prefs only")}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center space-x-1.5 shrink-0">
                        {!isCurrent && onSwitchBarista && (
                          <button
                            type="button"
                            onClick={() => onSwitchBarista(b.id)}
                            className="px-2.5 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 font-semibold cursor-pointer"
                          >
                            Switch
                          </button>
                        )}
                        {!b.isAdmin && onSetAdminBarista && canViewPrivateDetails && (
                          <button
                            type="button"
                            onClick={() => onSetAdminBarista(b.id)}
                            title="Make Administrator Barista"
                            className="px-2 py-1.5 rounded-xl bg-decent-dark hover:bg-slate-800 border border-decent-border text-amber-300 cursor-pointer flex items-center space-x-1"
                          >
                            <Crown className="w-3.5 h-3.5" />
                            <span>Make Admin</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            const linkedCust = b.personId
                              ? customers.find((x) => x.personId === b.personId)
                              : undefined;
                            setDeviceLinkTarget({
                              role: linkedCust ? "both" : "barista",
                              entityId: b.id,
                              baristaId: b.id,
                              ...(linkedCust ? { customerId: linkedCust.id } : {}),
                              ...(b.personId ? { personId: b.personId } : {}),
                              name: b.name,
                              qrToken: b.qrToken,
                            });
                          }}
                          title="Generate one-time 6-digit code & QR for phone, APK, or Safari"
                          className="px-2.5 py-1.5 rounded-xl bg-cyan-950/50 hover:bg-cyan-900/60 border border-cyan-500/40 text-cyan-200 font-semibold cursor-pointer inline-flex items-center space-x-1"
                        >
                          <Smartphone className="w-3.5 h-3.5" />
                          <span>Link Phone</span>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const qr = await generateIdentityQrPng({
                              role: "barista",
                              name: b.name,
                              qrToken: b.qrToken,
                              subtitle: b.isAdmin ? "Administrator Barista" : "Barista ID",
                              avatarDataUrl: resolveBaristaAvatarDataUrl(b.avatar),
                              initials: b.initials,
                              accentColor: b.accentColor,
                            });
                            downloadDataUrlPng(qr.dataUrl, buildIdentityQrFilename(b.name));
                          }}
                          title={`Download ${buildIdentityQrFilename(b.name)}`}
                          className="p-1.5 rounded-xl bg-decent-dark hover:bg-slate-800 border border-decent-border text-cyan-300 cursor-pointer"
                        >
                          <QrCode className="w-3.5 h-3.5" />
                        </button>
                        {onEditBarista && (
                          <button
                            type="button"
                            onClick={() => onEditBarista(b)}
                            className="px-2.5 py-1.5 rounded-xl bg-decent-dark hover:bg-slate-800 border border-decent-border text-white cursor-pointer"
                          >
                            Edit
                          </button>
                        )}
                        {onDeleteBarista && canViewPrivateDetails && (
                          <button
                            type="button"
                            onClick={() => onDeleteBarista(b.id)}
                            className="p-1.5 rounded-xl bg-rose-950/30 hover:bg-rose-900/50 border border-rose-500/30 text-rose-300 cursor-pointer"
                            title="Delete Barista"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </ScrollHintArea>
        )}

        {/* TAB: CUSTOMERS MANAGEMENT */}
        {activeTab === "customers" && (
          <ScrollHintArea className="flex-1 overflow-y-auto space-y-4 py-1 pr-1 text-xs" theme={theme}>
            <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                  Customer Directory & Drink Cadence
                </h3>
                <p className="text-[11px] text-decent-muted mt-0.5">
                  Search by phone number or full name. Phone numbers are never shared on PNG Shot Cards or QR exports.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <div className="relative w-52">
                  <Search className="w-3.5 h-3.5 text-decent-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={customerSearchQuery}
                    onChange={(e) => setCustomerSearchQuery(e.target.value)}
                    placeholder="Phone or full name..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-decent-dark border border-decent-border text-white text-xs focus:outline-none focus:border-emerald-400"
                  />
                </div>
                {onOpenAddCustomer && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAddCustomer();
                    }}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center space-x-1 cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Drinker</span>
                  </button>
                )}
              </div>
            </div>

            {filteredSettingsCustomers.length === 0 ? (
              <div className="p-8 rounded-2xl bg-decent-card border border-decent-border text-center text-decent-muted">
                No matching customers. Open Customers from the cockpit to add guests or scan QR check-ins.
              </div>
            ) : (
              <div className="space-y-2">
                {filteredSettingsCustomers.map((c) => {
                  const cadence = computeCustomerDrinkCadence(c);
                  const isServing = c.id === activeCustomerId;
                  return (
                    <div
                      key={c.id}
                      className={`p-3 rounded-2xl border flex items-center justify-between gap-3 ${
                        isServing
                          ? "bg-emerald-500/10 border-emerald-400/60"
                          : "bg-decent-card border-decent-border/70"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center space-x-2">
                          <span className="font-bold text-white truncate">{c.fullName}</span>
                          <span className="px-2 py-0.2 rounded-full bg-slate-800 text-cyan-300 text-[10px]">
                            {CUSTOMER_DRINK_STYLE_LABELS[c.defaultDrinkStyle] || c.defaultDrinkStyle}
                          </span>
                          {isServing && (
                            <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 text-[9.5px] font-bold">
                              Serving
                            </span>
                          )}
                        </div>
                        <div className="text-[10.5px] text-decent-muted mt-0.5 flex items-center space-x-2">
                          <span>{canViewPrivateDetails ? c.phone || "No phone" : "Phone hidden"}</span>
                          <span>·</span>
                          <span>{c.totalDrinksServed} cups</span>
                          {cadence && (
                            <>
                              <span>·</span>
                              <span className="text-emerald-300 font-mono">{cadence.label}</span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center space-x-1.5 shrink-0">
                        {onSelectCustomer && (
                          <button
                            type="button"
                            onClick={() => onSelectCustomer(isServing ? null : c.id)}
                            className={`px-2.5 py-1.5 rounded-xl border font-semibold cursor-pointer ${
                              isServing
                                ? "bg-slate-800 border-slate-600 text-slate-200"
                                : "bg-emerald-500/20 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/30"
                            }`}
                          >
                            {isServing ? "Clear" : "Serve"}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            const linkedBar = c.personId
                              ? baristas.find((x) => x.personId === c.personId)
                              : undefined;
                            setDeviceLinkTarget({
                              role: linkedBar ? "both" : "customer",
                              entityId: c.id,
                              ...(linkedBar ? { baristaId: linkedBar.id } : {}),
                              customerId: c.id,
                              ...(c.personId ? { personId: c.personId } : {}),
                              name: c.fullName,
                              qrToken: c.qrToken,
                            });
                          }}
                          title="Generate one-time 6-digit code & QR for phone, APK, or Safari"
                          className="px-2.5 py-1.5 rounded-xl bg-cyan-950/50 hover:bg-cyan-900/60 border border-cyan-500/40 text-cyan-200 font-semibold cursor-pointer inline-flex items-center space-x-1"
                        >
                          <Smartphone className="w-3.5 h-3.5" />
                          <span>Link Phone</span>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const qr = await generateIdentityQrPng({
                              role: "customer",
                              name: c.fullName,
                              qrToken: c.qrToken,
                              subtitle: CUSTOMER_DRINK_STYLE_LABELS[c.defaultDrinkStyle] || "Guest Drinker",
                              accentColor: "#059669",
                            });
                            downloadDataUrlPng(qr.dataUrl, buildIdentityQrFilename(c.fullName));
                          }}
                          title={`Download ${buildIdentityQrFilename(c.fullName)}`}
                          className="p-1.5 rounded-xl bg-decent-dark hover:bg-slate-800 border border-decent-border text-cyan-300 cursor-pointer"
                        >
                          <QrCode className="w-3.5 h-3.5" />
                        </button>
                        {onCustomersChange && (
                          <button
                            type="button"
                            onClick={() => {
                              const next = customers.filter((x) => x.id !== c.id);
                              saveCustomersToStorage(next);
                              onCustomersChange(next);
                              if (isServing) onSelectCustomer?.(null);
                            }}
                            className="p-1.5 rounded-xl bg-rose-950/30 hover:bg-rose-900/50 border border-rose-500/30 text-rose-300 cursor-pointer"
                            title="Remove Customer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </ScrollHintArea>
        )}

        {/* TAB 4: EQUIPMENT (Hardware Gear Inventory, Puck Prep & Shot Assignment Catalog) */}
        {activeTab === "equipment" && (
          <ScrollHintArea className="flex-1 overflow-y-auto space-y-4 py-1 pr-1 text-xs" theme={theme}>
            <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between">
                <div className="flex items-center space-x-2.5">
                  <Wrench className="w-5 h-5 text-amber-400 shrink-0" />
                  <div>
                    <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                      Equipment & Puck Prep Catalog
                    </h3>
                    <div className="text-[11px] text-decent-muted mt-0.5">
                      {!isGlobalAdmin && activeBarista
                        ? `Personal Tool View for ${activeBarista.name}: additions & removals only affect your own DYE2/shot list. Only the Administrator barista can remove global tools.`
                        : "Manage global coffee gear inventory: Grinders, Burrs, Baskets, Scales, Tampers, Distributors, WDT, and RDT."}
                    </div>
                  </div>
                </div>
              <span className="text-[10px] px-2.5 py-1 rounded-full bg-amber-500/20 text-amber-300 font-mono font-semibold border border-amber-500/30">
                9 Categories Active (Gear & Cold Storage)
              </span>
            </div>

            {setupIndicators?.gear && (
              <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/40 flex items-center justify-between gap-3">
                <span className="text-[11px] text-rose-200 leading-snug">
                  Initial setup recommended: customize your grinders, burrs, baskets, and puck prep tools or confirm the default list.
                </span>
                {onMarkGearConfigured && (
                  <button
                    type="button"
                    onClick={onMarkGearConfigured}
                    className="px-2.5 py-1 rounded-lg bg-rose-500/25 hover:bg-rose-500/35 border border-rose-400/60 text-rose-100 text-[11px] font-bold whitespace-nowrap cursor-pointer shrink-0 transition-colors"
                  >
                    Confirm Defaults
                  </button>
                )}
              </div>
            )}

            {/* Decaid Native Grinders Sync Strip (/api/v1/grinders) */}
            {(decaidGrinders.length > 0 || connectedGrinderName || onSyncDecaidGrinders) && (
              <div className="p-3 rounded-2xl bg-decent-card border border-decent-border/70 flex items-center justify-between gap-3">
                <div className="text-[11px]">
                  <span className="font-bold text-white">Decaid Native Grinders Sync: </span>
                  <span className="text-decent-muted">
                    {decaidGrinders.filter((g) => !g.archived).length} synced in Gateway
                    {connectedGrinderName ? ` · Connected BLE Grinder: ${connectedGrinderName}` : ""}
                  </span>
                </div>
                {onSyncDecaidGrinders && (
                  <button
                    type="button"
                    onClick={() => void onSyncDecaidGrinders()}
                    className="px-2.5 py-1 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 text-[11px] font-bold flex items-center space-x-1 cursor-pointer shrink-0"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Sync Grinders</span>
                  </button>
                )}
              </div>
            )}

            {/* Cold Storage & Freezers Section */}
            <div className="p-4 rounded-2xl bg-cyan-950/20 border border-cyan-500/40 space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-cyan-500/30">
                <div className="flex items-center space-x-2.5">
                  <div className="w-8 h-8 rounded-xl bg-cyan-500/20 border border-cyan-500/40 flex items-center justify-center">
                    <Snowflake className="w-4 h-4 text-cyan-400" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center space-x-2">
                      <span>Cold Storage & Freezers</span>
                      <span className="text-[10px] px-2 py-0.2 rounded-full bg-cyan-500/20 text-cyan-300 font-mono">
                        {(equipmentInv.freezers || []).length} Freezers
                      </span>
                    </h4>
                    <div className="text-[11px] text-cyan-200/70 mt-0.5">
                      Physics-based aging slowdown: -18°C slows aging by 12× (12d freezer = 1d room temp); -40°C slows aging by 50× (50d freezer = 1d room temp).
                    </div>
                  </div>
                </div>
              </div>

              {/* Freezers Grid */}
              <div className="grid grid-cols-2 gap-3">
                {(equipmentInv.freezers || []).map((f) => {
                  const factor = getFreezerSlowdownFactor(f.temperatureC);
                  return (
                    <div
                      key={f.id}
                      className="p-3 rounded-xl bg-decent-dark/80 border border-cyan-500/30 flex items-center justify-between"
                    >
                      <div className="min-w-0 pr-2">
                        <div className="flex items-center space-x-1.5 font-bold text-white text-xs">
                          <Snowflake className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                          <span className="truncate">{f.name}</span>
                        </div>
                        <div className="text-[10px] text-cyan-300/80 font-mono mt-0.5">
                          {factor}× slowdown ({factor}d = 1d room)
                        </div>
                      </div>

                      <div className="flex items-center space-x-2 shrink-0">
                        <div className="flex items-center space-x-1">
                          <input
                            type="number"
                            step="1"
                            max="0"
                            min="-100"
                            value={f.temperatureC}
                            onChange={(e) => handleUpdateFreezerTemp(f.id, Number(e.target.value) || -18)}
                            className="w-14 px-1.5 py-1 rounded bg-black/60 border border-cyan-500/50 text-xs font-mono text-cyan-300 text-center focus:outline-none focus:border-cyan-400"
                            title="Set cabin temperature (°C)"
                          />
                          <span className="text-xs text-decent-muted">°C</span>
                        </div>
                        {(equipmentInv.freezers || []).length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveFreezer(f.id)}
                            className="p-1 rounded text-decent-muted hover:text-rose-400 cursor-pointer transition-colors"
                            title={`Remove ${f.name}`}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Add New Freezer Row */}
              <div className="flex items-center space-x-2 pt-2 border-t border-cyan-500/30">
                <input
                  type="text"
                  value={newFreezerName}
                  onChange={(e) => setNewFreezerName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddFreezer();
                    }
                  }}
                  placeholder="e.g. Lab Ultra-Deep Freezer, Chest Freezer..."
                  className="flex-1 px-3 py-1.5 rounded-xl bg-decent-dark border border-cyan-500/40 text-xs text-white placeholder:text-decent-muted/60 focus:outline-none focus:border-cyan-400"
                />
                <div className="flex items-center space-x-1 shrink-0">
                  <input
                    type="number"
                    step="1"
                    max="0"
                    min="-100"
                    value={newFreezerTemp}
                    onChange={(e) => setNewFreezerTemp(Number(e.target.value) || -18)}
                    placeholder="-18"
                    className="w-16 px-2 py-1.5 rounded-xl bg-decent-dark border border-cyan-500/40 text-xs font-mono text-cyan-300 text-center focus:outline-none focus:border-cyan-400"
                  />
                  <span className="text-xs text-decent-muted">°C</span>
                </div>
                <button
                  type="button"
                  onClick={handleAddFreezer}
                  className="px-3.5 py-1.5 rounded-xl bg-cyan-500/25 hover:bg-cyan-500/35 text-cyan-300 border border-cyan-500/50 text-xs font-semibold flex items-center space-x-1 transition-all cursor-pointer active:scale-95 shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Freezer</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3.5">
              {[
                { key: "grinders" as const, title: "Grinder(s)", subtitle: "Single-choice per shot", placeholder: "e.g. Lagom P64, Niche Zero...", singleSelectRule: true },
                { key: "burrs" as const, title: "Burr Set(s)", subtitle: "Single-choice per shot", placeholder: "e.g. SSP 64mm Cast, Shuriken LM...", singleSelectRule: true },
                { key: "baskets" as const, title: "Basket(s)", subtitle: "Single-choice per shot", placeholder: "e.g. Decent CB 18g, Wafo Spirit...", singleSelectRule: true },
                { key: "scales" as const, title: "Scale(s)", subtitle: "Single-choice per shot", placeholder: "e.g. Decent Scale DS-104, Lunar...", singleSelectRule: true },
                { key: "tampers" as const, title: "Tamper(s)", subtitle: "Multi-choice puck prep", placeholder: "e.g. Normcore V4 58.5mm, Force Tamper...", singleSelectRule: false },
                { key: "distributors" as const, title: "Distributor(s)", subtitle: "Multi-choice puck prep", placeholder: "e.g. Wedge 58.5mm, Jack Leveler...", singleSelectRule: false },
                { key: "wdt" as const, title: "WDT Tool(s)", subtitle: "Multi-choice puck prep", placeholder: "e.g. AutoComb, 0.25mm Needle...", singleSelectRule: false },
                { key: "rdt" as const, title: "RDT Preparation(s)", subtitle: "Multi-choice puck prep", placeholder: "e.g. 2 Sprays Distilled Mist...", singleSelectRule: false },
              ].map((cat) => {
                const items = displayedEquipmentInv[cat.key];
                return (
                  <div
                    key={cat.key}
                    className="p-3.5 rounded-2xl bg-decent-card border border-decent-border/60 flex flex-col justify-between space-y-2.5"
                  >
                    <div>
                      <div className="flex items-center justify-between pb-1.5 border-b border-decent-border/40">
                        <div>
                          <div className="flex items-center space-x-1.5 font-bold text-white text-xs">
                            <span>{cat.title}</span>
                            <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-slate-800 text-decent-muted font-mono">
                              {items.length}
                            </span>
                          </div>
                          <div className="text-[10px] text-decent-muted">{cat.subtitle}</div>
                        </div>
                        <span
                          className={`text-[9.5px] px-2 py-0.5 rounded-full font-mono ${
                            cat.singleSelectRule
                              ? "bg-amber-500/15 text-amber-300"
                              : "bg-sky-500/15 text-sky-300"
                          }`}
                        >
                          {cat.singleSelectRule ? "Single Choice" : "Multi-Tool"}
                        </span>
                      </div>

                      {/* Badges list */}
                      <div className="flex flex-wrap gap-1.5 pt-2 min-h-[46px] max-h-[110px] overflow-y-auto">
                        {items.map((item) => (
                          <span
                            key={item}
                            className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-xl bg-decent-dark border border-decent-border/80 text-white text-[11px] group hover:border-amber-500/50 transition-colors"
                          >
                            <span className="truncate max-w-[140px]" title={item}>
                              {item}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleRemoveEquipmentItem(cat.key, item)}
                              className="text-decent-muted hover:text-rose-400 p-0.5 rounded cursor-pointer transition-colors"
                              title={`Remove ${item}`}
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                        {items.length === 0 && (
                          <span className="text-[11px] text-decent-muted italic py-1">
                            No items yet. Type below to add.
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Free text input + Add button */}
                    <div className="flex items-center space-x-1.5 pt-1 border-t border-decent-border/40">
                      <input
                        type="text"
                        value={newEquipInput[cat.key] || ""}
                        onChange={(e) =>
                          setNewEquipInput({ ...newEquipInput, [cat.key]: e.target.value })
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleAddEquipmentItem(cat.key);
                          }
                        }}
                        placeholder={cat.placeholder}
                        className="flex-1 px-2.5 py-1.5 rounded-xl bg-decent-dark border border-decent-border text-xs text-white placeholder:text-decent-muted/60 focus:outline-none focus:border-amber-400"
                      />
                      <button
                        type="button"
                        onClick={() => handleAddEquipmentItem(cat.key)}
                        className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 text-xs font-semibold flex items-center space-x-1 transition-all cursor-pointer active:scale-95 shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </ScrollHintArea>
        )}

        {/* TAB 5: PLUGINS (Decaid Extension Discovery & Management) */}
        {activeTab === "plugins" && (
          <ScrollHintArea className="flex-1 overflow-y-auto space-y-4 py-1 pr-1 text-xs" theme={theme}>
            {selectedPluginConfigId === "visualizer" ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between pb-2 border-b border-decent-border/40">
                  <button
                    type="button"
                    onClick={() => setSelectedPluginConfigId(null)}
                    className="flex items-center space-x-1.5 text-xs text-amber-400 hover:text-amber-300 font-semibold cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Back to Plugins List</span>
                  </button>
                  <span className="text-xs font-mono text-decent-muted">Decaid Extension: visualizer</span>
                </div>

                <div className="p-4 rounded-2xl bg-decent-card border border-decent-border/80 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-sm font-bold text-white flex items-center space-x-2">
                        <span>Visualizer.coffee Account & Settings</span>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-300 border border-sky-500/30 font-mono">v1.8.0</span>
                      </h4>
                      <p className="text-[11px] text-decent-muted mt-0.5">
                        Configure your user token to automatically synchronize extraction curves and telemetry to the cloud.
                      </p>
                    </div>
                    <a
                      href="https://visualizer.coffee/settings"
                      target="_blank"
                      rel="noreferrer"
                      className="px-2.5 py-1 rounded-lg bg-decent-dark border border-decent-border hover:border-slate-500 text-sky-400 hover:text-sky-300 text-[11px] flex items-center space-x-1"
                    >
                      <span>Get API Token</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>

                  {/* Token input */}
                  <div className="space-y-1">
                    <label className="text-[10px] text-decent-muted block uppercase tracking-wider font-semibold">
                      Private User Token (Bearer Authentication)
                    </label>
                    <div className="flex items-center space-x-2">
                      <div className="relative flex-1">
                        <input
                          type={showToken ? "text" : "password"}
                          value={visualizerConfig.userToken}
                          onChange={(e) => setVisualizerConfig({ ...visualizerConfig, userToken: e.target.value })}
                          placeholder="Paste user token from visualizer.coffee/settings"
                          className="w-full px-3 py-2 rounded-xl bg-decent-dark border border-decent-border text-white text-xs font-mono focus:outline-none focus:border-amber-400 pr-9"
                        />
                        <button
                          type="button"
                          onClick={() => setShowToken(!showToken)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-decent-muted hover:text-white text-xs cursor-pointer"
                        >
                          {showToken ? <Eye className="w-3.5 h-3.5 text-amber-400" /> : <Eye className="w-3.5 h-3.5 opacity-60" />}
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={handleTestVisualizer}
                        disabled={isTestingVisualizer || !visualizerConfig.userToken.trim()}
                        className="px-3 py-2 rounded-xl bg-decent-dark hover:bg-slate-800 border border-decent-border text-slate-300 hover:text-white font-semibold text-xs cursor-pointer disabled:opacity-50 shrink-0"
                      >
                        {isTestingVisualizer ? "Testing..." : "Test Connection"}
                      </button>
                    </div>
                    {visualizerTestResult && (
                      <div className={`p-2.5 rounded-xl border text-xs flex items-center space-x-2 mt-2 ${
                        visualizerTestResult.success ? "bg-emerald-950/40 border-emerald-500/60 text-emerald-300" : "bg-rose-950/40 border-rose-500/60 text-rose-300"
                      }`}>
                        {visualizerTestResult.success ? <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" /> : <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />}
                        <span>{visualizerTestResult.message}</span>
                      </div>
                    )}
                  </div>

                  {/* Options */}
                  <div className="grid grid-cols-2 gap-3 pt-2 border-t border-decent-border/40">
                    <label className="flex items-center justify-between p-2.5 rounded-xl bg-decent-dark/60 border border-decent-border/40 cursor-pointer">
                      <div>
                        <div className="font-semibold text-white">Auto-Upload Completed Shots</div>
                        <div className="text-[10px] text-decent-muted">Uploads curves automatically when shot completes.</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={visualizerConfig.autoUpload}
                        onChange={(e) => setVisualizerConfig({ ...visualizerConfig, autoUpload: e.target.checked })}
                        className="rounded bg-decent-dark border-decent-border text-amber-500 ml-2"
                      />
                    </label>

                    <div className="p-2.5 rounded-xl bg-decent-dark/60 border border-decent-border/40 space-y-1">
                      <label className="text-[10px] text-decent-muted block uppercase tracking-wider font-semibold">
                        Default Shot Visibility
                      </label>
                      <select
                        value={visualizerConfig.visibility}
                        onChange={(e) => setVisualizerConfig({ ...visualizerConfig, visibility: e.target.value as any })}
                        className="w-full px-2.5 py-1 rounded-lg bg-decent-dark border border-decent-border text-white text-xs font-semibold focus:outline-none focus:border-amber-400"
                      >
                        <option value="private">Private (Only You)</option>
                        <option value="unlisted">Unlisted (Shareable Link)</option>
                        <option value="public">Public (Community Feed)</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="text-[10px] text-decent-muted block mb-1 uppercase tracking-wider">
                        Default Grinder
                      </label>
                      <input
                        type="text"
                        value={visualizerConfig.defaultGrinder}
                        onChange={(e) => setVisualizerConfig({ ...visualizerConfig, defaultGrinder: e.target.value })}
                        placeholder="e.g. KafaTek Monolith Flat MAX"
                        className="w-full px-3 py-1.5 rounded-xl bg-decent-dark border border-decent-border text-white text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-decent-muted block mb-1 uppercase tracking-wider">
                        Default Burrs
                      </label>
                      <input
                        type="text"
                        value={visualizerConfig.defaultBurrs}
                        onChange={(e) => setVisualizerConfig({ ...visualizerConfig, defaultBurrs: e.target.value })}
                        placeholder="e.g. Shuriken LM, SSP Cast Red"
                        className="w-full px-3 py-1.5 rounded-xl bg-decent-dark border border-decent-border text-white text-xs"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-decent-border/40">
                    <span
                      className={`text-[11px] font-semibold ${
                        visualizerSavedFeedback?.synced === false ? "text-amber-300" : "text-emerald-400"
                      }`}
                    >
                      {visualizerSavedFeedback?.message || ""}
                    </span>
                    <button
                      type="button"
                      onClick={handleSaveVisualizer}
                      className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs shadow-md cursor-pointer transition-all"
                    >
                      Save Visualizer Settings
                    </button>
                  </div>
                </div>
              </div>
            ) : selectedPluginConfigId === "dye2" ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between pb-2 border-b border-decent-border/40">
                  <button
                    type="button"
                    onClick={() => setSelectedPluginConfigId(null)}
                    className="flex items-center space-x-1.5 text-xs text-amber-400 hover:text-amber-300 font-semibold cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Back to Plugins List</span>
                  </button>
                  <span className="text-xs font-mono text-decent-muted">Decaid Extension: dye2.reaplugin</span>
                </div>

                <div className="p-4 rounded-2xl bg-decent-card border border-decent-border/80 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-sm font-bold text-white flex items-center space-x-2">
                        <span>Describe Your Espresso (DYE2) Integration</span>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-mono">v2.4.1</span>
                      </h4>
                      <p className="text-[11px] text-decent-muted mt-0.5">
                        Sensory profiling, interactive flavor wheel annotations, and taste descriptors for pulled shots.
                      </p>
                    </div>
                  </div>

                  {/* Settings toggles */}
                  <div className="space-y-2 pt-1">
                    <label className="flex items-center justify-between p-2.5 rounded-xl bg-decent-dark/60 border border-decent-border/40 cursor-pointer">
                      <div>
                        <div className="font-semibold text-white">Auto-Sync Completed Shots</div>
                        <div className="text-[10px] text-decent-muted">Automatically forwards new extractions to DYE2 sensory log upon shot finish.</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={dyeConfig.autoSyncActiveShots}
                        onChange={(e) => handleSaveDyeConfig({ autoSyncActiveShots: e.target.checked })}
                        className="rounded bg-decent-dark border-decent-border text-amber-500 ml-2"
                      />
                    </label>

                    <label className="flex items-center justify-between p-2.5 rounded-xl bg-decent-dark/60 border border-decent-border/40 cursor-pointer">
                      <div>
                        <div className="font-semibold text-white">Include Telemetry Curve Samples</div>
                        <div className="text-[10px] text-decent-muted">Packages full pressure/flow/weight series for curve inspection inside DYE2.</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={dyeConfig.includeTelemetrySamples}
                        onChange={(e) => handleSaveDyeConfig({ includeTelemetrySamples: e.target.checked })}
                        className="rounded bg-decent-dark border-decent-border text-amber-500 ml-2"
                      />
                    </label>
                  </div>

                  {/* Sync Past History to DYE2 Section */}
                  <div className="p-3.5 rounded-xl bg-decent-dark/90 border border-decent-border/60 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-xs font-bold text-white flex items-center space-x-1.5">
                          <Layers className="w-3.5 h-3.5 text-amber-400" />
                          <span>Sync Historical Shots to DYE2</span>
                        </div>
                        <p className="text-[11px] text-decent-muted mt-0.5">
                          Pushes all {shots.length} past shot records from PantaRhei history into DYE2 per Decaid standards.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleSyncAllShotsToDye}
                        disabled={isSyncingDye || shots.length === 0}
                        className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-sm cursor-pointer disabled:opacity-50 transition-all shrink-0"
                      >
                        {isSyncingDye ? "Syncing..." : `Sync All ${shots.length} Shots`}
                      </button>
                    </div>

                    {dyeSyncProgress && (
                      <div className="space-y-1 pt-1">
                        <div className="flex items-center justify-between text-[11px] font-mono text-slate-300">
                          <span>Processing records...</span>
                          <span>{dyeSyncProgress.synced} / {dyeSyncProgress.total}</span>
                        </div>
                        <div className="w-full h-1.5 bg-decent-dark rounded-full overflow-hidden border border-decent-border">
                          <div
                            className="h-full bg-emerald-500 transition-all duration-150"
                            style={{ width: `${(dyeSyncProgress.synced / dyeSyncProgress.total) * 100}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {dyeSyncResult && (
                      <div className={`p-2 rounded-lg text-xs flex items-center space-x-2 ${
                        dyeSyncResult.success ? "bg-emerald-950/40 text-emerald-300 border border-emerald-500/50" : "bg-rose-950/40 text-rose-300 border border-rose-500/50"
                      }`}>
                        {dyeSyncResult.success ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" /> : <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />}
                        <span>{dyeSyncResult.message}</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between pb-2 border-b border-decent-border/40">
                  <div>
                    <h3 className="text-sm font-bold text-white flex items-center space-x-1.5">
                      <Puzzle className="w-4 h-4 text-emerald-400" />
                      <span>Decaid Community Plugins</span>
                    </h3>
                    <p className="text-[11px] text-decent-muted mt-0.5">
                      Official extension discovery via Decaid REST endpoint: <code className="text-amber-400 font-mono">/api/v1/plugins</code>
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleRefreshPlugins}
                    disabled={isRefreshingPlugins}
                    className="px-3 py-1.5 rounded-xl bg-decent-dark hover:bg-slate-800 border border-decent-border text-slate-300 hover:text-white flex items-center space-x-1.5 transition-all cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingPlugins ? "animate-spin text-emerald-400" : ""}`} />
                    <span>{isRefreshingPlugins ? "Discovering..." : "Scan & Discover"}</span>
                  </button>
                </div>

                {barDisplayPrefs && onBarDisplayPrefsChange && (
                  <div className="p-3.5 rounded-2xl bg-decent-card border border-decent-border/70 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-bold text-white flex items-center gap-2">
                        <span>Declarative Plugin Surfaces</span>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-300 border border-sky-500/30 font-mono">
                          {activePluginSurfaceCount} active
                        </span>
                      </div>
                      <p className="text-[11px] text-decent-muted mt-0.5">
                        Safely render validated hints &amp; buttons from <code className="font-mono text-amber-300">/api/v1/plugins/&#123;id&#125;/skin</code> with zero untrusted JS.
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={barDisplayPrefs.pluginSurfacesEnabled}
                      onChange={(e) =>
                        onBarDisplayPrefsChange({
                          ...barDisplayPrefs,
                          pluginSurfacesEnabled: e.target.checked,
                        })
                      }
                      className="accent-sky-400 rounded w-4 h-4 cursor-pointer shrink-0"
                    />
                  </div>
                )}

                {/* Plugin Cards List */}
                <div className="space-y-3">
                  {plugins.map((plugin) => (
                    <div
                      key={plugin.id}
                      className={`p-4 rounded-2xl border transition-all ${
                        plugin.enabled
                          ? "bg-decent-card border-decent-border/80 shadow-sm"
                          : "bg-decent-dark/60 border-decent-border/40 opacity-75"
                      }`}
                    >
                      <div className="flex items-start justify-between">
                        <div className="flex-1 min-w-0 pr-3">
                          <div className="flex items-center space-x-2">
                            <span className="text-sm font-bold text-white">{plugin.name}</span>
                            <span className="text-[9.5px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-mono border border-slate-700">
                              v{plugin.version}
                            </span>
                            {plugin.category && (
                              <span className="text-[9px] uppercase px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 font-mono">
                                {plugin.category}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-decent-muted mt-1 leading-relaxed">
                            {plugin.description}
                          </p>
                          <div className="text-[10.5px] text-decent-muted/80 mt-1.5 font-mono">
                            Author: <span className="text-slate-300">{plugin.author}</span> · ID: <span className="text-amber-400">{plugin.id}</span>
                          </div>
                        </div>

                        {/* Controls */}
                        <div className="flex flex-col items-end space-y-2 shrink-0">
                          <div className="flex items-center space-x-2">
                            {plugin.hasSettings && (
                              <button
                                type="button"
                                onClick={() =>
                                  setSelectedPluginConfigId(
                                    plugin.id.includes("visualizer")
                                      ? "visualizer"
                                      : plugin.id.includes("dye2")
                                      ? "dye2"
                                      : null
                                  )
                                }
                                className="px-2.5 py-1 rounded-lg bg-decent-dark hover:bg-slate-800 text-slate-300 hover:text-white border border-decent-border flex items-center space-x-1 text-[11px] font-semibold cursor-pointer transition-colors"
                              >
                                <SettingsIcon className="w-3 h-3 text-amber-400" />
                                <span>Settings</span>
                              </button>
                            )}

                            {plugin.id === "madball-md1.reaplugin" && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onMadballEnabledChange?.(true);
                                    onClose();
                                    onOpenMadballDoser?.("dosing");
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 hover:text-white border border-cyan-500/40 flex items-center space-x-1 text-[11px] font-semibold transition-colors cursor-pointer"
                                  title="Open Madball MD1 Dosing Station"
                                >
                                  <span>Open MD1 Station</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onMadballEnabledChange?.(true);
                                    onClose();
                                    onOpenMadballDoser?.("calibration");
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 hover:text-white border border-amber-500/40 flex items-center space-x-1 text-[11px] font-semibold transition-colors cursor-pointer"
                                  title="Open Madball MD1 Calibration & Error Direction (EDR)"
                                >
                                  <span>Calibration &amp; EDR</span>
                                </button>
                              </>
                            )}

                            {plugin.id.includes("dye2") && (
                              <a
                                href={`http://${hostInput}:${portInput}/api/v1/plugins/dye2.reaplugin/dashboard`}
                                target="_blank"
                                rel="noreferrer"
                                className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 hover:text-white border border-amber-500/40 flex items-center space-x-1 text-[11px] font-semibold transition-colors"
                                title="Open DYE2 Plugin Dashboard in new tab"
                              >
                                <span>Open DYE2 Dashboard</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}

                            <label className="relative inline-flex items-center cursor-pointer">
                              <input
                                type="checkbox"
                                checked={plugin.enabled}
                                onChange={() => handleTogglePlugin(plugin.id, plugin.enabled)}
                                className="sr-only peer"
                              />
                              <div className="w-10 h-5 bg-decent-dark peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-500"></div>
                            </label>
                          </div>

                          {plugin.homepageUrl && (
                            <a
                              href={plugin.homepageUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="text-[10px] text-decent-muted hover:text-white flex items-center space-x-1"
                            >
                              <span>Docs</span>
                              <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </ScrollHintArea>
        )}

        {/* TAB: COMPANION & AI (System) */}
        {activeTab === "ai" && (
          <ScrollHintArea className="flex-1 overflow-y-auto space-y-4 py-1 pr-1 text-xs" theme={theme}>
            {/* 3. Android Companion APK Download QR + iPhone Siri Shortcut Guide */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {/* Android Wrapper APK QR */}
              <div className="p-4 rounded-2xl bg-decent-card border border-decent-border/60 space-y-2.5">
                <div className="flex items-center space-x-2">
                  <Smartphone className="w-4 h-4 text-amber-400" />
                  <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                    Android Companion Wrapper APK
                  </h4>
                </div>
                <p className="text-[11px] text-decent-muted leading-snug">
                  Scan QR on your Android phone to download the tiny LAN WebView wrapper (native Mic &amp; Camera over plain HTTP, zero HTTPS certs).
                </p>
                <div className="flex items-center gap-3">
                  <div className="w-36 h-36 rounded-2xl bg-white p-2 shrink-0 flex items-center justify-center shadow-md">
                    {apkQrDataUrl ? (
                      <img
                        src={apkQrDataUrl}
                        alt="Android APK Download QR"
                        style={{ imageRendering: "pixelated" }}
                        className="w-full h-full"
                      />
                    ) : (
                      <span className="text-[10px] text-slate-500">Generating…</span>
                    )}
                  </div>
                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="text-[10px] font-mono text-slate-300 truncate bg-decent-dark border border-decent-border rounded-lg px-2 py-1">
                      {apkDownloadUrl}
                    </div>
                    <a
                      href="./downloads/pantarhei-companion.apk"
                      download="pantarhei-companion.apk"
                      className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px]"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download APK</span>
                    </a>
                    {apkAvailableOnTablet === false && (
                      <div className="text-[10px] text-amber-300">
                        Build APK via GitHub Actions or <code>scripts/build-companion-apk.ps1</code> to host it locally.
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* iPhone Siri Shortcut Setup Card */}
              <div className="p-4 rounded-2xl bg-decent-card border border-decent-border/60 space-y-2">
                <div className="flex items-center space-x-2">
                  <Mic className="w-4 h-4 text-sky-400" />
                  <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                    iPhone Siri &amp; Safari Setup (Plain LAN HTTP)
                  </h4>
                </div>
                <p className="text-[11px] text-decent-muted leading-snug">
                  Safari already supports bag scanning &amp; keyboard dictation. For hands-free <strong>&quot;Hey Siri&quot;</strong> over LAN Wi-Fi:
                </p>
                {(() => {
                  const guide = buildIosSiriShortcutGuide({
                    hostIp:
                      decaid.getGatewayLocalIp() ||
                      (typeof window !== "undefined" ? window.location.hostname : "localhost"),
                    protocol: typeof window !== "undefined" ? window.location.protocol : "http:",
                    fallbackHostname:
                      typeof window !== "undefined" ? window.location.hostname : "localhost",
                    gatewayPort: Number(decaid.getPort() || 8080),
                    nonce: siriSessionNonce,
                  });
                  return (
                    <div className="space-y-1.5">
                      <ol className="list-decimal list-inside text-[10.5px] text-slate-300 space-y-0.5">
                        {guide.steps.map((s, i) => (
                          <li key={i}>{s}</li>
                        ))}
                      </ol>
                      <div className="flex gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => void copyTextWithFeedback("siri-url", guide.inboxEndpoint)}
                          className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[10px] font-bold text-sky-300 cursor-pointer"
                        >
                          {copiedFeedbackKey === "siri-url" ? "Copied!" : "Copy Inbox URL"}
                        </button>
                        <button
                          type="button"
                          onClick={() => void copyTextWithFeedback("siri-json", guide.sampleBodyJson)}
                          className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[10px] font-bold text-emerald-300 cursor-pointer"
                        >
                          {copiedFeedbackKey === "siri-json" ? "Copied!" : "Copy JSON Template"}
                        </button>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>

            {/* 1. Tablet-Only Gemini Key & Provider */}
            <div className="p-4 rounded-2xl bg-decent-card border border-decent-border/60 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center space-x-2.5">
                  <div className="w-9 h-9 rounded-xl bg-sky-500/20 border border-sky-400/40 flex items-center justify-center shrink-0">
                    <Mic className="w-4 h-4 text-sky-400" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                      Tablet-Only Gemini / AI Hub
                    </h4>
                    <p className="text-[11px] text-decent-muted">
                      Key stays strictly on this tablet (never sent to phone Companion or backups). Supports Voice Cockpit Control &amp; Coffee Bag Label Scanning.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onAiConfigChange?.(
                      normalizeAiConfig({ ...aiConfig, enabled: !aiConfig.enabled })
                    )
                  }
                  className={`px-3 py-1.5 rounded-xl font-bold text-xs cursor-pointer shrink-0 ${
                    aiConfig.enabled
                      ? "bg-emerald-500 text-slate-950"
                      : "bg-slate-800 text-slate-300 border border-slate-700"
                  }`}
                >
                  {aiConfig.enabled ? "Enabled" : "Disabled"}
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] text-decent-muted uppercase block mb-1">
                    AI Engine Provider
                  </label>
                  <select
                    value={aiConfig.provider}
                    onChange={(e) =>
                      onAiConfigChange?.(
                        normalizeAiConfig({
                          ...aiConfig,
                          provider: e.target.value as AiConfig["provider"],
                        })
                      )
                    }
                    className="w-full px-3 py-2 rounded-xl bg-decent-dark border border-decent-border text-white text-xs"
                  >
                    <option value="gemini">Google Gemini Direct API (gemini-2.5-flash)</option>
                    <option value="openai_compatible">Custom / Local OpenAI-Compatible Endpoint</option>
                  </select>
                </div>

                <div>
                  <label className="text-[10px] text-decent-muted uppercase block mb-1">
                    {aiConfig.provider === "openai_compatible"
                      ? "Optional API / Bearer Key"
                      : "Gemini API Key"}
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type={showGeminiKey ? "text" : "password"}
                      value={aiConfig.geminiApiKey}
                      onChange={(e) =>
                        onAiConfigChange?.(
                          normalizeAiConfig({ ...aiConfig, geminiApiKey: e.target.value })
                        )
                      }
                      placeholder={aiConfig.provider === "openai_compatible" ? "Optional Bearer Token" : "AIza..."}
                      className="flex-1 px-3 py-2 rounded-xl bg-decent-dark border border-decent-border text-white font-mono focus:outline-none focus:border-sky-400"
                    />
                    <button
                      type="button"
                      onClick={() => setShowGeminiKey((v) => !v)}
                      className="px-2.5 py-2 rounded-xl bg-slate-800 text-slate-300 font-semibold cursor-pointer"
                    >
                      {showGeminiKey ? "Hide" : "Show"}
                    </button>
                  </div>
                </div>
              </div>

              {aiConfig.provider === "openai_compatible" && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-3 rounded-xl bg-decent-dark/70 border border-sky-500/30">
                  <div>
                    <label className="text-[10px] text-sky-300 uppercase block mb-1">
                      Custom Base URL (OpenAI v1)
                    </label>
                    <input
                      type="text"
                      value={aiConfig.customBaseUrl || ""}
                      onChange={(e) =>
                        onAiConfigChange?.(
                          normalizeAiConfig({ ...aiConfig, customBaseUrl: e.target.value })
                        )
                      }
                      placeholder="http://192.168.1.50:1234/v1"
                      className="w-full px-3 py-1.5 rounded-xl bg-decent-dark border border-decent-border text-white font-mono text-xs focus:outline-none focus:border-sky-400"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-sky-300 uppercase block mb-1">
                      Custom Model Identifier
                    </label>
                    <input
                      type="text"
                      value={aiConfig.customModel || ""}
                      onChange={(e) =>
                        onAiConfigChange?.(
                          normalizeAiConfig({ ...aiConfig, customModel: e.target.value })
                        )
                      }
                      placeholder="qwen2.5-coder-14b-instruct"
                      className="w-full px-3 py-1.5 rounded-xl bg-decent-dark border border-decent-border text-white font-mono text-xs focus:outline-none focus:border-sky-400"
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isTestingAi}
                    onClick={async () => {
                      setIsTestingAi(true);
                      setAiTestStatus(null);
                      const res = await testGeminiConnection(aiConfig);
                      setAiTestStatus(res);
                      setIsTestingAi(false);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold cursor-pointer disabled:opacity-50"
                  >
                    {isTestingAi
                      ? "Testing…"
                      : aiConfig.provider === "openai_compatible"
                      ? "Test Endpoint"
                      : "Test Gemini Key"}
                  </button>
                  {aiTestStatus && (
                    <span
                      className={`text-[11px] font-semibold ${
                        aiTestStatus.ok ? "text-emerald-400" : "text-rose-400"
                      }`}
                    >
                      {aiTestStatus.message}
                    </span>
                  )}
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="text-[10px] text-decent-muted uppercase block mb-1">
                    Voice Model
                  </label>
                  <select
                    value={aiConfig.geminiModel}
                    onChange={(e) =>
                      onAiConfigChange?.(
                        normalizeAiConfig({
                          ...aiConfig,
                          geminiModel: e.target.value as AiConfig["geminiModel"],
                        })
                      )
                    }
                    className="w-full px-2.5 py-2 rounded-xl bg-decent-dark border border-decent-border text-white"
                  >
                    <option value="gemini-2.5-flash-lite">gemini-2.5-flash-lite (Fast)</option>
                    <option value="gemini-2.5-flash">gemini-2.5-flash (Rich)</option>
                  </select>
                </div>

                <div>
                  <label className="text-[10px] text-decent-muted uppercase block mb-1">
                    Bag Label Vision Model
                  </label>
                  <select
                    value={aiConfig.visionModel}
                    onChange={(e) =>
                      onAiConfigChange?.(
                        normalizeAiConfig({
                          ...aiConfig,
                          visionModel: e.target.value as AiConfig["visionModel"],
                        })
                      )
                    }
                    className="w-full px-2.5 py-2 rounded-xl bg-decent-dark border border-decent-border text-white"
                  >
                    <option value="gemini-2.5-flash">gemini-2.5-flash (Accurate)</option>
                    <option value="gemini-2.5-flash-lite">gemini-2.5-flash-lite (Lite)</option>
                  </select>
                </div>

                <div>
                  <label className="text-[10px] text-decent-muted uppercase block mb-1">
                    Phone Mic Capture Mode
                  </label>
                  <select
                    value={aiConfig.voiceInputMode}
                    onChange={(e) =>
                      onAiConfigChange?.(
                        normalizeAiConfig({
                          ...aiConfig,
                          voiceInputMode: e.target.value as AiConfig["voiceInputMode"],
                        })
                      )
                    }
                    className="w-full px-2.5 py-2 rounded-xl bg-decent-dark border border-decent-border text-white"
                  >
                    <option value="audio_direct">Direct Audio -&gt; Gemini Multimodal</option>
                    <option value="stt_text">Phone STT -&gt; Gemini Text</option>
                  </select>
                </div>
              </div>
            </div>

            <CollapsibleSection
              title="Exposed Cockpit Tools & Access Control"
              subtitle="Per-tool AI permissions & daily request quota"
              defaultOpen={false}
            >
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center space-x-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                    <span>Exposed Cockpit Tools &amp; Access Control</span>
                  </h4>
                  <p className="text-[11px] text-decent-muted mt-0.5">
                    Hardware safety lock: brew, steam, hot water &amp; flush triggers can NEVER be invoked by AI.
                  </p>
                </div>
                <div className="flex items-center space-x-1.5">
                  <span className="text-[10px] text-decent-muted">Daily Limit:</span>
                  <input
                    type="number"
                    min="0"
                    placeholder="Unlimited"
                    value={aiConfig.dailyRequestLimit ?? ""}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      onAiConfigChange?.(
                        normalizeAiConfig({
                          ...aiConfig,
                          dailyRequestLimit: Number.isFinite(val) && val > 0 ? val : undefined,
                        })
                      );
                    }}
                    className="w-20 px-2 py-1 rounded-lg bg-decent-dark border border-decent-border text-white font-mono text-[11px]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {ALL_SAFE_AI_TOOLS.map((toolKey) => {
                  const checked = aiConfig.allowedTools[toolKey] !== false;
                  return (
                    <label
                      key={toolKey}
                      className={`p-2 rounded-xl border flex items-center space-x-2 cursor-pointer ${
                        checked
                          ? "bg-emerald-950/30 border-emerald-500/40 text-white"
                          : "bg-decent-dark border-decent-border text-decent-muted"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          onAiConfigChange?.(
                            normalizeAiConfig({
                              ...aiConfig,
                              allowedTools: {
                                ...aiConfig.allowedTools,
                                [toolKey]: e.target.checked,
                              },
                            })
                          )
                        }
                        className="rounded accent-emerald-400"
                      />
                      <span className="text-[11px] font-medium truncate">
                        {AI_TOOL_LABELS[toolKey]}
                      </span>
                    </label>
                  );
                })}
              </div>
            </CollapsibleSection>
          </ScrollHintArea>
        )}

        {/* TAB: BACKUP & SYNC (System) */}
        {activeTab === "backup" && (
          <ScrollHintArea className="flex-1 overflow-y-auto space-y-4 py-1 pr-1 text-xs" theme={theme}>
            {/* Header / Intro */}
            <div className="flex items-center justify-between pb-2 border-b border-decent-border/40">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center space-x-1.5">
                  <Database className="w-4 h-4 text-purple-400" />
                  <span>Backup, Sync & Migration Suite</span>
                </h3>
                <p className="text-[11px] text-decent-muted mt-0.5">
                  Automated rolling backups, full data export, local network device transfer, and deduplicating recovery.
                </p>
              </div>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-mono flex items-center space-x-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                <span>Auto-Backup Active</span>
              </span>
            </div>

            {/* 1. Export Backups */}
            <div className="p-4 rounded-2xl bg-decent-card border border-decent-border/80 space-y-3">
              <div className="flex items-center space-x-2">
                <Download className="w-4 h-4 text-amber-400" />
                <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                  Save & Download Backups
                </h4>
              </div>
              <p className="text-[11px] text-decent-muted">
                Export files directly to your device or external drive for safekeeping or migration to another machine. Barista PIN hashes are always excluded from exports.
              </p>

              <label className="flex items-center space-x-2 p-2.5 rounded-xl bg-decent-dark/80 border border-decent-border/70 cursor-pointer">
                <input
                  type="checkbox"
                  checked={anonymizeCustomerPhones}
                  onChange={(e) => setAnonymizeCustomerPhones(e.target.checked)}
                  className="accent-purple-400 w-4 h-4"
                />
                <span className="text-[11px] text-slate-200">
                  Anonymize customer phone numbers in exported backup JSON
                </span>
              </label>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleExportSettingsBackup}
                  className="p-3 rounded-xl bg-decent-dark hover:bg-slate-800 border border-decent-border hover:border-amber-500/60 text-left transition-all cursor-pointer group"
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-bold text-white group-hover:text-amber-300">Settings & Preferences</span>
                    <Download className="w-3.5 h-3.5 text-decent-muted group-hover:text-amber-400" />
                  </div>
                  <div className="text-[10px] text-decent-muted leading-relaxed">
                    All PantaRhei preferences (theme, screensaver, clock, presets, graph lines, sensitivity, triggers, water unit, tags, grind memory, Simplicity slots, sound, equipment, Baristas &amp; Drinkers with immutable QR IDs &amp; non-secret plugin prefs). Secrets &amp; PIN hashes are always excluded.
                  </div>
                </button>

                <button
                  type="button"
                  onClick={handleExportFullBackup}
                  className="p-3 rounded-xl bg-purple-950/20 hover:bg-purple-950/40 border border-purple-500/40 hover:border-purple-400 text-left transition-all cursor-pointer group shadow-sm"
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-bold text-white group-hover:text-purple-300">Complete Archive (Full Backup)</span>
                    <Download className="w-3.5 h-3.5 text-purple-400" />
                  </div>
                  <div className="text-[10px] text-decent-muted leading-relaxed">
                    Everything in Settings plus all custom profiles ({currentCustomProfiles.length}), bean inventory ({beans.length} coffees), and shot history ({shots.length} records).
                  </div>
                </button>
              </div>
            </div>

            {/* 1b. Decaid Full Archive (.zip) */}
            <div className="p-4 rounded-2xl bg-decent-card border border-decent-border/80 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center space-x-2">
                  <Archive className="w-4 h-4 text-emerald-400" />
                  <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                    Decaid Full Archive (.zip)
                  </h4>
                </div>
                <span className="text-[10px] text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded-full font-mono">
                  store.json + library
                </span>
              </div>
              <p className="text-[11px] text-decent-muted">
                Export or restore a native Decaid archive (<span className="font-mono text-slate-300">.zip</span>) containing <span className="font-mono text-slate-300">store.json</span> (all PantaRhei settings in KV) alongside Decaid shots, beans, profiles, steams, grinders, and settings.
              </p>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleExportDecaidArchive()}
                  disabled={isExportingDecaidArchive || isImportingDecaidArchive}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center space-x-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isExportingDecaidArchive ? "Exporting Archive…" : "Export Decaid Archive (.zip)"}</span>
                </button>

                <label className="px-3.5 py-2 rounded-xl bg-decent-dark hover:bg-slate-800 border border-decent-border text-white font-bold text-xs flex items-center space-x-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{isImportingDecaidArchive ? "Restoring Archive…" : "Restore Decaid Archive (.zip)"}</span>
                  <input
                    type="file"
                    accept=".zip,application/zip"
                    onChange={(e) => void handleImportDecaidArchiveFile(e)}
                    disabled={isImportingDecaidArchive || isExportingDecaidArchive}
                    className="hidden"
                  />
                </label>

                <div className="flex items-center rounded-xl bg-decent-dark border border-decent-border p-0.5 text-[10.5px]">
                  <button
                    type="button"
                    onClick={() => setDecaidArchiveConflict("overwrite")}
                    className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                      decaidArchiveConflict === "overwrite"
                        ? "bg-emerald-500/25 text-emerald-200"
                        : "text-decent-muted hover:text-white"
                    }`}
                  >
                    Overwrite Existing
                  </button>
                  <button
                    type="button"
                    onClick={() => setDecaidArchiveConflict("skip")}
                    className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                      decaidArchiveConflict === "skip"
                        ? "bg-sky-500/25 text-sky-200"
                        : "text-decent-muted hover:text-white"
                    }`}
                  >
                    Skip Existing
                  </button>
                </div>
              </div>

              {decaidArchiveToast && (
                <div
                  className={`p-2.5 rounded-xl text-xs flex items-center space-x-2 ${
                    decaidArchiveToast.type === "success"
                      ? "bg-emerald-950/40 text-emerald-300 border border-emerald-500/50"
                      : decaidArchiveToast.type === "warning"
                      ? "bg-amber-950/40 text-amber-200 border border-amber-500/50"
                      : "bg-rose-950/40 text-rose-300 border border-rose-500/50"
                  }`}
                >
                  {decaidArchiveToast.type === "success" ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                  )}
                  <span>{decaidArchiveToast.message}</span>
                </div>
              )}
            </div>

            {/* 1c. Server-Side Settings Restore Points (Decaid KV) */}
            <div className="p-4 rounded-2xl bg-decent-card border border-decent-border/80 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center space-x-2">
                  <RotateCcw className="w-4 h-4 text-purple-400" />
                  <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                    Server-Side Settings Restore Points (Decaid KV)
                  </h4>
                </div>
                <span className="text-[10px] text-decent-muted font-mono">
                  {serverSnapshots.length}/5 saved
                </span>
              </div>
              <p className="text-[11px] text-decent-muted">
                Store up to 5 timestamped settings snapshots inside Decaid KV (<span className="font-mono text-slate-300">settings_snapshots_v1</span>) so you can revert tweaks or recover after clearing WebView storage. Secrets are excluded.
              </p>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={snapshotLabelInput}
                  onChange={(e) => setSnapshotLabelInput(e.target.value)}
                  placeholder="Optional label (e.g. Before dialing light roast)"
                  className="flex-1 min-w-[200px] px-3 py-1.5 rounded-xl bg-decent-dark border border-decent-border text-white text-xs focus:outline-none focus:border-purple-400"
                />
                <button
                  type="button"
                  onClick={() => void handleSaveServerSnapshot()}
                  disabled={isSavingSnapshot}
                  className="px-3.5 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs cursor-pointer disabled:opacity-50"
                >
                  {isSavingSnapshot ? "Saving…" : "Save Restore Point"}
                </button>
              </div>

              {snapshotToast && (
                <div
                  className={`p-2.5 rounded-xl text-xs flex items-center space-x-2 ${
                    snapshotToast.type === "success"
                      ? "bg-emerald-950/40 text-emerald-300 border border-emerald-500/50"
                      : "bg-rose-950/40 text-rose-300 border border-rose-500/50"
                  }`}
                >
                  {snapshotToast.type === "success" ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                  )}
                  <span>{snapshotToast.message}</span>
                </div>
              )}

              {isLoadingSnapshots ? (
                <div className="text-[11px] text-decent-muted italic">Loading restore points…</div>
              ) : serverSnapshots.length === 0 ? (
                <div className="text-[11px] text-decent-muted italic">
                  No restore points saved yet. Click &ldquo;Save Restore Point&rdquo; to snapshot your current PantaRhei settings.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {serverSnapshots.map((snap) => (
                    <div
                      key={snap.id}
                      className="p-2.5 rounded-xl bg-decent-dark border border-decent-border/50 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate flex items-center gap-2">
                          <span>{snap.label}</span>
                          <span className="text-[9.5px] font-mono px-1.5 py-0.2 rounded bg-purple-500/20 text-purple-300">
                            v{snap.appVersion}
                          </span>
                        </div>
                        <div className="text-[10px] text-decent-muted mt-0.5 font-mono">
                          {new Date(snap.createdAt).toLocaleString()}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleRestoreServerSnapshot(snap)}
                          className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 text-[11px] font-bold cursor-pointer"
                        >
                          Restore
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteServerSnapshot(snap)}
                          className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 cursor-pointer"
                          title="Delete restore point"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 3. Import & Recovery Tool (with Deduplication) */}
            <div className="p-4 rounded-2xl bg-decent-card border border-decent-border/80 space-y-3">
              <div className="flex items-center space-x-2">
                <Upload className="w-4 h-4 text-emerald-400" />
                <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                  Import & Restore (Deduplicating Migration Tool)
                </h4>
              </div>
              <p className="text-[11px] text-decent-muted">
                Import a backup file to recover data or migrate from an older DE1. Intelligent deduplication prevents creating duplicate profiles, coffee cards, or past shots.
              </p>

              {/* File picker */}
              <div className="flex items-center space-x-3">
                <label className="px-3.5 py-2 rounded-xl bg-decent-dark hover:bg-slate-800 border border-decent-border text-white font-semibold text-xs flex items-center space-x-2 cursor-pointer transition-all">
                  <Folder className="w-3.5 h-3.5 text-amber-400" />
                  <span>Choose Backup File (.json)</span>
                  <input
                    type="file"
                    accept=".json,application/json"
                    onChange={handleFileSelected}
                    className="hidden"
                  />
                </label>
                <span className="text-[11px] text-decent-muted">
                  {parsedImportEnvelope ? `Selected: ${parsedImportEnvelope.id}` : "No file chosen"}
                </span>
              </div>

              {isImportFileError && (
                <div className="p-2.5 rounded-xl bg-rose-950/50 border border-rose-500/60 text-rose-300 text-xs flex items-center space-x-2">
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{isImportFileError}</span>
                </div>
              )}

              {/* Import Preview Diff */}
              {importPreview && importPreview.isValid && (
                <div className="p-3.5 rounded-xl bg-decent-dark/90 border border-decent-border/80 space-y-3 animate-in fade-in duration-150">
                  <div className="flex items-center justify-between pb-2 border-b border-decent-border/40">
                    <span className="text-xs font-bold text-white flex items-center space-x-1.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-400" />
                      <span>Backup Validated: {importPreview.type.toUpperCase()} ARCHIVE</span>
                    </span>
                    <span className="text-[10px] text-decent-muted font-mono">
                      {new Date(importPreview.createdAt).toLocaleString()}
                    </span>
                  </div>

                  {/* Diff metrics */}
                  <div className="grid grid-cols-3 gap-2 text-[11px]">
                    <div className="p-2.5 rounded-lg bg-decent-surface/60 border border-decent-border/40">
                      <div className="text-decent-muted font-semibold uppercase text-[9.5px]">Profiles</div>
                      <div className="text-white font-bold mt-0.5">
                        +{importPreview.profilesDiff.newCount} new
                      </div>
                      <div className="text-[9.5px] text-decent-muted">
                        {importPreview.profilesDiff.existingCount} already present
                      </div>
                    </div>

                    <div className="p-2.5 rounded-lg bg-decent-surface/60 border border-decent-border/40">
                      <div className="text-decent-muted font-semibold uppercase text-[9.5px]">Coffee Beans</div>
                      <div className="text-white font-bold mt-0.5">
                        +{importPreview.beansDiff.newCount} new
                      </div>
                      <div className="text-[9.5px] text-decent-muted">
                        {importPreview.beansDiff.existingCount} already present
                      </div>
                    </div>

                    <div className="p-2.5 rounded-lg bg-decent-surface/60 border border-decent-border/40">
                      <div className="text-decent-muted font-semibold uppercase text-[9.5px]">Shot Records</div>
                      <div className="text-white font-bold mt-0.5">
                        +{importPreview.shotsDiff.newCount} new
                      </div>
                      <div className="text-[9.5px] text-amber-400/90">
                        {importPreview.shotsDiff.duplicateCount} duplicates skipped
                      </div>
                    </div>
                  </div>

                  {/* Strategy Choice */}
                  {importPreview.isCompact && (
                    <div className="p-2.5 rounded-xl bg-sky-500/10 border border-sky-400/30 text-[10.5px] text-sky-200">
                      Compact rolling snapshot (curves omitted to fit quota) — matching existing shot telemetry curves will be preserved on restore.
                    </div>
                  )}
                  <div className="space-y-1.5 pt-1">
                    <label className="text-[10px] text-decent-muted block uppercase tracking-wider font-semibold">
                      Import Mode
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setImportStrategy("merge_deduplicate")}
                        className={`p-2.5 rounded-xl border text-left cursor-pointer transition-all ${
                          importStrategy === "merge_deduplicate"
                            ? "bg-emerald-500/20 border-emerald-400 text-white shadow-sm"
                            : "bg-decent-dark border-decent-border text-decent-muted hover:text-white"
                        }`}
                      >
                        <div className="font-bold text-xs flex items-center space-x-1.5">
                          <span>Merge & Deduplicate</span>
                          <span className="text-[9px] px-1.5 py-0.2 rounded bg-emerald-500/30 text-emerald-300">Recommended</span>
                        </div>
                        <div className="text-[10px] text-decent-muted mt-0.5">
                          Inserts new records and updates modified items without duplicating existing cards.
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setImportStrategy("replace_all")}
                        className={`p-2.5 rounded-xl border text-left cursor-pointer transition-all ${
                          importStrategy === "replace_all"
                            ? "bg-rose-500/20 border-rose-400 text-white shadow-sm"
                            : "bg-decent-dark border-decent-border text-decent-muted hover:text-white"
                        }`}
                      >
                        <div className="font-bold text-xs text-rose-300">
                          Replace All (Clean Restore)
                        </div>
                        <div className="text-[10px] text-decent-muted mt-0.5">
                          Clears existing library and restores exclusively from the backup file.
                        </div>
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-end pt-2">
                    <button
                      type="button"
                      onClick={handleExecuteImport}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-md cursor-pointer transition-all flex items-center space-x-1.5"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Execute Import</span>
                    </button>
                  </div>
                </div>
              )}

              {importToast && (
                <div className={`p-3 rounded-xl text-xs flex items-center space-x-2 ${
                  importToast.success ? "bg-emerald-950/40 text-emerald-300 border border-emerald-500/60" : "bg-rose-950/40 text-rose-300 border border-rose-500/60"
                }`}>
                  {importToast.success ? <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" /> : <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />}
                  <span>{importToast.message}</span>
                </div>
              )}
            </div>

            {/* 3.5. Import History & Profiles from Decaid Gateway */}
            <div className="p-4 rounded-2xl bg-decent-card border border-decent-border/80 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <RefreshCw className="w-4 h-4 text-sky-400" />
                  <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                    Import History & Profiles from Decaid
                  </h4>
                </div>
                <span className="text-[10px] text-sky-300 bg-sky-500/20 px-2 py-0.5 rounded-full font-mono font-semibold">
                  REST Gateway Sync
                </span>
              </div>

              <p className="text-[11px] text-decent-muted leading-relaxed">
                Directly import your past espresso shots, custom profiles, coffees, and hardware equipment (grinders, burrs, baskets, tampers) from the Decaid Gateway. All data is automatically indexed, tagged, and deduplicated.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleSyncMigrationGateway}
                  disabled={isSyncingMigrationGateway || isSeedingBundledProfiles}
                  className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-sky-600 via-indigo-600 to-purple-600 hover:from-sky-500 hover:to-purple-500 text-white font-bold text-xs flex items-center justify-center space-x-2 cursor-pointer transition-all active:scale-98 shadow-md disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncingMigrationGateway ? "animate-spin" : ""}`} />
                  <span>{isSyncingMigrationGateway ? "Importing from Decaid..." : "Import from Decaid Gateway"}</span>
                </button>

                <button
                  type="button"
                  onClick={handleSeedBundledProfilesToDecaid}
                  disabled={isSeedingBundledProfiles || isSyncingMigrationGateway}
                  className="w-full py-2.5 px-4 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/50 text-amber-200 font-bold text-xs flex items-center justify-center space-x-2 cursor-pointer transition-all active:scale-98 shadow-md disabled:opacity-60"
                  title="Inject Sey, Peony, Push, Tanat/Kawa, Filter3, Niche & HMC profiles into Decaid storage"
                >
                  <Upload className={`w-3.5 h-3.5 ${isSeedingBundledProfiles ? "animate-pulse" : ""}`} />
                  <span>{isSeedingBundledProfiles ? "Pushing Profiles..." : "Sync Bundled Profiles to Decaid"}</span>
                </button>
              </div>

              {migrationToast && (
                <div className={`p-2.5 rounded-xl text-xs flex items-center space-x-2 animate-in fade-in duration-150 ${
                  migrationToast.type === "success"
                    ? "bg-emerald-950/40 text-emerald-300 border border-emerald-500/60"
                    : migrationToast.type === "error"
                    ? "bg-rose-950/40 text-rose-300 border border-rose-500/60"
                    : "bg-purple-950/40 text-purple-200 border border-purple-500/50"
                }`}>
                  {migrationToast.type === "success" ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : migrationToast.type === "error" ? (
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                  ) : (
                    <RefreshCw className="w-4 h-4 text-purple-400 animate-spin shrink-0" />
                  )}
                  <span>{migrationToast.message}</span>
                </div>
              )}

              {decaidSyncResult && (
                <div className="p-3 rounded-xl bg-decent-dark/90 border border-decent-border space-y-2 animate-in fade-in duration-150">
                  <div className="grid grid-cols-4 gap-2 text-center text-xs">
                    <div className="p-2 rounded-lg bg-decent-surface border border-decent-border/60">
                      <div className="text-[10px] text-decent-muted">Profiles</div>
                      <div className="text-sm font-bold text-white font-mono">{decaidSyncResult.profiles.length}</div>
                    </div>
                    <div className="p-2 rounded-lg bg-decent-surface border border-decent-border/60">
                      <div className="text-[10px] text-decent-muted">Shots</div>
                      <div className="text-sm font-bold text-white font-mono">{decaidSyncResult.shots.length}</div>
                    </div>
                    <div className="p-2 rounded-lg bg-decent-surface border border-decent-border/60">
                      <div className="text-[10px] text-decent-muted">Coffees</div>
                      <div className="text-sm font-bold text-white font-mono">{decaidSyncResult.beans.length}</div>
                    </div>
                    <div className="p-2 rounded-lg bg-decent-surface border border-decent-border/60">
                      <div className="text-[10px] text-decent-muted">Gear Items</div>
                      <div className="text-sm font-bold text-white font-mono">
                        {decaidSyncResult.equipment.grinders.length +
                          decaidSyncResult.equipment.burrs.length +
                          decaidSyncResult.equipment.baskets.length +
                          decaidSyncResult.equipment.tampers.length +
                          decaidSyncResult.equipment.distributors.length}
                      </div>
                    </div>
                  </div>
                  {decaidSyncResult.activeEquipment?.grinder && (
                    <div className="text-[10.5px] text-slate-300">
                      <span className="text-amber-400 font-semibold">Active Gear: </span>
                      {[
                        decaidSyncResult.activeEquipment.grinder,
                        decaidSyncResult.activeEquipment.burrs ? `(${decaidSyncResult.activeEquipment.burrs})` : "",
                        decaidSyncResult.activeEquipment.basket,
                        ...(decaidSyncResult.activeEquipment.tampers || []),
                        ...(decaidSyncResult.activeEquipment.distributors || []),
                      ].filter(Boolean).join(" · ")}
                    </div>
                  )}
                </div>
              )}
            </div>

            <CollapsibleSection
              title="Local Network & Phone Transfer"
              subtitle="Send backups across LAN or share a download link to a phone"
              icon={<Send className="w-4 h-4 text-sky-400" />}
              defaultOpen={false}
            >
              <div className="space-y-4">
            {/* 2. Transfer to Another Device on Local Network */}
            <div className="p-4 rounded-2xl bg-decent-card border border-decent-border/80 space-y-3">
              <div className="flex items-center space-x-2">
                <Send className="w-4 h-4 text-sky-400" />
                <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                  Transfer to Device on Network
                </h4>
              </div>
              <p className="text-[11px] text-decent-muted">
                Pushes a full backup snapshot directly to another DE1 tablet running Decaid on your local Wi-Fi.
              </p>

              <div className="grid grid-cols-[1fr_90px_140px] gap-2 items-center">
                <div>
                  <label className="text-[10px] text-decent-muted block mb-0.5 uppercase tracking-wider">
                    Target Device IP Address
                  </label>
                  <input
                    type="text"
                    value={networkTargetHost}
                    onChange={(e) => setNetworkTargetHost(e.target.value)}
                    placeholder="192.168.1.X"
                    className="w-full px-3 py-1.5 rounded-xl bg-decent-dark border border-decent-border text-white text-xs font-mono focus:outline-none focus:border-sky-400"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-decent-muted block mb-0.5 uppercase tracking-wider">
                    Port
                  </label>
                  <input
                    type="number"
                    value={networkTargetPort}
                    onChange={(e) => setNetworkTargetPort(parseInt(e.target.value, 10) || 8080)}
                    className="w-full px-2.5 py-1.5 rounded-xl bg-decent-dark border border-decent-border text-white text-xs font-mono focus:outline-none focus:border-sky-400"
                  />
                </div>
                <div className="pt-3.5">
                  <button
                    type="button"
                    onClick={handlePushBackupToNetwork}
                    disabled={isPushingNetwork}
                    className="w-full py-1.5 px-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-md flex items-center justify-center space-x-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{isPushingNetwork ? "Pushing..." : "Push to Device"}</span>
                  </button>
                </div>
              </div>

              {networkPushResult && (
                <div className={`p-2.5 rounded-xl text-xs flex items-center space-x-2 ${
                  networkPushResult.success ? "bg-emerald-950/40 text-emerald-300 border border-emerald-500/50" : "bg-rose-950/40 text-rose-300 border border-rose-500/50"
                }`}>
                  {networkPushResult.success ? <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" /> : <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />}
                  <span>{networkPushResult.message}</span>
                </div>
              )}
            </div>

            {/* 2b. Send Backup to Phone (LAN Link / Mail) */}
            <div className="p-4 rounded-2xl bg-decent-card border border-decent-border/80 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center space-x-2">
                  <Smartphone className="w-4 h-4 text-amber-400" />
                  <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                    Send Backup to Phone (LAN Link / Mail)
                  </h4>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handlePreparePhoneBackupTransfer("settings")}
                    disabled={isGeneratingPhoneBackup}
                    className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-amber-400/50 text-amber-200 font-bold text-xs cursor-pointer disabled:opacity-50"
                  >
                    {isGeneratingPhoneBackup && phoneBackupMode === "settings" ? "Preparing…" : "Settings-Only QR"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handlePreparePhoneBackupTransfer("full")}
                    disabled={isGeneratingPhoneBackup}
                    className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs cursor-pointer disabled:opacity-50"
                  >
                    {isGeneratingPhoneBackup && phoneBackupMode === "full" ? "Preparing…" : "Full Backup QR"}
                  </button>
                </div>
              </div>
              <p className="text-[11px] text-decent-muted">
                Stages a Settings-Only or Full backup on your local Wi-Fi Companion Transfer tab so you can save or email it from your phone.
              </p>

              {phoneBackupQrUrl && phoneBackupShareUrl && (
                <div className="flex items-center gap-4 pt-1">
                  <div className="w-40 h-40 rounded-2xl bg-white p-2 shrink-0 shadow-md">
                    <img
                      src={phoneBackupQrUrl}
                      alt="Phone backup transfer QR"
                      style={{ imageRendering: "pixelated" }}
                      className="w-full h-full"
                    />
                  </div>
                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-200 border border-amber-400/40">
                        {phoneBackupMode === "settings" ? "Settings-Only" : "Full Backup"}
                      </span>
                    </div>
                    <div className="text-[10px] font-mono text-slate-300 truncate bg-decent-dark border border-decent-border rounded-lg px-2.5 py-1.5">
                      {phoneBackupShareUrl}
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          try {
                            navigator.clipboard?.writeText(phoneBackupShareUrl);
                          } catch {}
                        }}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white cursor-pointer"
                      >
                        Copy LAN Link
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (phoneBackupMode === "settings") {
                            handleExportSettingsBackup();
                          } else {
                            handleExportFullBackup();
                          }
                          const subject = encodeURIComponent(
                            phoneBackupMode === "settings"
                              ? "PantaRhei Settings-Only Backup"
                              : "PantaRhei Full Backup"
                          );
                          const body = encodeURIComponent(
                            `Open Companion Backup Transfer on your local Wi-Fi:\n${phoneBackupShareUrl}`
                          );
                          window.location.href = `mailto:?subject=${subject}&body=${body}`;
                        }}
                        className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-bold text-white cursor-pointer"
                      >
                        Email Backup
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
              </div>
            </CollapsibleSection>

            <CollapsibleSection
              title="Rolling Auto-Backups"
              subtitle="Automated local recovery snapshots (max 5 retained)"
              badge={`${autoBackups.length} saved`}
              icon={<HardDrive className="w-4 h-4 text-purple-400" />}
              defaultOpen={false}
            >
            {autoBackups.length > 0 && (
              <div className="p-4 rounded-2xl bg-decent-card border border-decent-border/60 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white flex items-center space-x-1.5">
                    <HardDrive className="w-3.5 h-3.5 text-purple-400" />
                    <span>Recent Rolling Auto-Backups</span>
                  </span>
                  <span className="text-[10px] text-decent-muted font-mono">
                    Max 5 snapshots retained
                  </span>
                </div>

                <div className="space-y-1.5">
                  {autoBackups.map((b) => (
                    <div
                      key={b.id}
                      className="p-2.5 rounded-xl bg-decent-dark border border-decent-border/40 flex items-center justify-between"
                    >
                      <div>
                        <div className="text-xs font-semibold text-white font-mono flex items-center space-x-2">
                          <span>{b.id}</span>
                          <span className="text-[9.5px] uppercase px-1.5 py-0.2 rounded bg-purple-500/20 text-purple-300 font-sans">
                            {b.type}
                          </span>
                          {b.envelope.compactTelemetry && (
                            <span className="text-[9.5px] px-1.5 py-0.2 rounded bg-sky-500/20 text-sky-300 font-sans">
                              Compact · No Curves
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-decent-muted mt-0.5">
                          {new Date(b.createdAt).toLocaleString()} · {b.itemCounts.profiles} profiles, {b.itemCounts.beans} coffees, {b.itemCounts.shots} shots
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setParsedImportEnvelope(b.envelope);
                          setImportPreview(previewBackupImport(b.envelope, { profiles: currentCustomProfiles, beans, shots }));
                        }}
                        className="px-2.5 py-1 rounded-lg bg-purple-500/20 hover:bg-purple-500/30 text-purple-300 border border-purple-500/40 text-[11px] font-bold cursor-pointer"
                      >
                        Inspect & Restore
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
            </CollapsibleSection>
          </ScrollHintArea>
        )}

      </div>

      {/* Centered DE1 Firmware Confirmation & Live Flash Progress Modal */}
      {((confirmFirmwareFlash && systemVersion.firmwareUpdateAvailable) ||
        (isUpdatingFirmware && firmwareFlashProgress)) && (
        <div
          className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="de1-firmware-modal-title"
          onClick={() => {
            if (!isUpdatingFirmware) setConfirmFirmwareFlash(false);
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-decent-surface border border-amber-400/60 shadow-2xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            {isUpdatingFirmware && firmwareFlashProgress ? (
              <>
                <div className="flex items-start space-x-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-400/50 flex items-center justify-center shrink-0">
                    <RefreshCw className="w-5 h-5 text-amber-400 animate-spin" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 id="de1-firmware-modal-title" className="text-sm font-bold text-white">
                      Flashing DE1 Firmware…
                    </h3>
                    <p className="text-xs text-amber-200 mt-0.5">
                      {firmwareFlashProgress.status === "erasing"
                        ? "Erasing DE1 flash memory…"
                        : firmwareFlashProgress.status === "verifying"
                        ? "Verifying CRC checksum…"
                        : `Uploading firmware via BLE (${Math.round(Math.max(0, firmwareFlashProgress.progress) * 100)}%)…`}
                    </p>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <div className="w-full h-3 rounded-full bg-slate-900 overflow-hidden border border-decent-border/60">
                    <div
                      className={`h-full transition-all duration-300 ${
                        firmwareFlashProgress.status === "erasing"
                          ? "bg-amber-400/70 animate-pulse w-1/4"
                          : "bg-amber-400"
                      }`}
                      style={
                        firmwareFlashProgress.status === "erasing"
                          ? undefined
                          : { width: `${Math.max(4, Math.min(100, Math.round(Math.max(0, firmwareFlashProgress.progress) * 100)))}%` }
                      }
                    />
                  </div>
                  {firmwareFlashProgress.message && (
                    <p className="text-[11px] text-decent-muted">{firmwareFlashProgress.message}</p>
                  )}
                  <p className="text-[11px] text-amber-300/90">
                    Keep the DE1 powered on and the tablet nearby until verification finishes (~3–7 min).
                  </p>
                </div>
                <div className="flex items-center justify-end pt-1">
                  <button
                    type="button"
                    onClick={handleCancelFirmwareFlash}
                    disabled={isCancellingFirmware}
                    className="px-4 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/50 text-rose-200 text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    {isCancellingFirmware ? "Cancelling…" : "Cancel Flash"}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-start space-x-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-400/50 flex items-center justify-center shrink-0">
                    <AlertTriangle className="w-5 h-5 text-amber-300" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 id="de1-firmware-modal-title" className="text-sm font-bold text-white">
                      Confirm DE1 Firmware Flash: v{machineInfo.firmwareVersion || "?"} → v{systemVersion.latestFirmwareVersion}
                    </h3>
                    <p className="text-xs text-decent-muted mt-0.5">
                      Bundled Decaid artifact ({systemVersion.latestFirmwareArtifactId || "recommended"})
                    </p>
                  </div>
                </div>
                {systemVersion.latestFirmwareReleaseNotes && (
                  <div className="p-3 rounded-xl bg-decent-dark border border-decent-border/70 text-xs text-amber-100/90 leading-relaxed">
                    <span className="font-bold text-amber-300">Release notes: </span>
                    {systemVersion.latestFirmwareReleaseNotes}
                  </div>
                )}
                <p className="text-xs text-amber-200/90 leading-relaxed">
                  BLE firmware flashing takes ~3–7 minutes. Keep the DE1 powered on and the tablet nearby until verification finishes.
                </p>
                <div className="flex items-center justify-end space-x-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setConfirmFirmwareFlash(false)}
                    className="px-4 py-2 rounded-xl bg-decent-dark border border-decent-border text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleUpdateFirmware}
                    className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold cursor-pointer shadow-md"
                  >
                    Confirm &amp; Flash v{systemVersion.latestFirmwareVersion}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
      <DeviceLinkCodeModal
        isOpen={Boolean(deviceLinkTarget)}
        target={deviceLinkTarget}
        onClose={() => setDeviceLinkTarget(null)}
      />
    </div>
  );
};

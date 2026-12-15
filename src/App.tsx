import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { ChevronLeft, ChevronRight, LogOut, Moon, Settings } from "lucide-react";
import { decaid, exitDecaidSkin } from "./services/decaidConnection.ts";
import {
  deriveMachineActivity,
  isWarmingActivity,
  isActiveOpActivity,
  activityBadgeLabel,
} from "./services/machineActivity.ts";
import { simulator, type TelemetryPoint, type MachineSnapshot, type ScaleSnapshot } from "./services/telemetrySimulator.ts";
import type { CockpitTabId, CoffeeTabConfig, SteamTabConfig, WaterTabConfig, MaintenanceTabConfig } from "./types/cockpitTabs.ts";
import { loadSteamConfigFromStorage, saveSteamConfigToStorage } from "./types/cockpitTabs.ts";
import type { PantaBean } from "./types/bean.ts";
import { loadBeansFromStorage, saveBeansToStorage, createNewBeanEntry, extractBeansFromShots, deductBeanDose, addBagToBean, computeAvailableCoffeeSummary, upsertBeanInList } from "./types/bean.ts";
import type { CafeHeaderConfig } from "./types/header.ts";
import { uploadShotToVisualizer, loadVisualizerSettings } from "./services/visualizerBridge.ts";
import { extractCoffeeDetails } from "./services/dyeBridge.ts";
import { buildBackupEnvelope, saveAutoBackup } from "./services/backupManager.ts";
import curatedProfilesData from "./assets/profiles/curated_profiles.json";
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
import { syncFromDecaidGateway, saveBeanToDecaid, reconcilePostShotBeanWeight, addNewBagBatchToDecaid, fetchDecaidBeanConsumption, parseDecaidProfile } from "./services/legacyMigration.ts";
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
import { DeviceStatusPopover } from "./components/DeviceStatusPopover.tsx";
import { ScreensaverOverlay } from "./components/ScreensaverOverlay.tsx";
import { EquipmentSelectionModal } from "./components/EquipmentSelectionModal.tsx";
import type { ScreensaverConfig } from "./types/screensaver.ts";
import { loadScreensaverConfigFromStorage } from "./types/screensaver.ts";
import type { ShotRecord } from "./types/shot.ts";
import type { EquipmentInventory, ActiveEquipmentSelection } from "./types/equipment.ts";
import type { MachineMaintenanceConfig } from "./types/maintenance.ts";
import {
  loadMaintenanceConfig,
  saveMaintenanceConfig,
  getMaintenanceStatus,
} from "./types/maintenance.ts";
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

  // Operational Tabs State
  const [activeTab, setActiveTab] = useState<CockpitTabId>("coffee");
  const [coffeeConfig, setCoffeeConfig] = useState<CoffeeTabConfig>(() => {
    const def: CoffeeTabConfig = {
      dose: 18.0,
      targetYield: 36.0,
      profileId: "default-espresso",
      ratioText: "1:2.0",
    };
    try {
      const saved = localStorage.getItem("pantarhei_coffee_config");
      if (saved) return JSON.parse(saved);
    } catch {}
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

  const handleCoffeeConfigChange = (newConfig: CoffeeTabConfig) => {
    const prevYield = coffeeConfig.targetYield;
    setCoffeeConfig(newConfig);
    try {
      localStorage.setItem("pantarhei_coffee_config", JSON.stringify(newConfig));
    } catch {}
    if (newConfig.targetYield && newConfig.targetYield !== prevYield) {
      if (targetYieldDebounceRef.current) {
        clearTimeout(targetYieldDebounceRef.current);
      }
      targetYieldDebounceRef.current = setTimeout(() => {
        decaid.setTargetYield(newConfig.targetYield);
      }, 300);
    }
  };

  const [steamConfig, setSteamConfig] = useState<SteamTabConfig>(loadSteamConfigFromStorage);
  const steamDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const waterDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rinseDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleSteamConfigChange = (newConfig: SteamTabConfig) => {
    setSteamConfig(newConfig);
    saveSteamConfigToStorage(newConfig);
    const targetGroupTemp = Number(activeProfile?.target_temperature || activeProfile?.steps?.[0]?.temperature || 93.0);
    const targetSteamTemp = newConfig.heaterEnabled === false ? 0 : (newConfig.temperature >= 135 ? newConfig.temperature : 0);
    if (!decaid.isLiveConnected()) {
      simulator.setTargetTemperatures(targetGroupTemp, targetSteamTemp);
    }
    if (steamDebounceRef.current) clearTimeout(steamDebounceRef.current);
    steamDebounceRef.current = setTimeout(() => {
      decaid.updateWorkflowPartial({
        steamSettings: {
          targetTemperature: targetSteamTemp,
          duration: Math.round(newConfig.durationSeconds ?? 45),
          flow: newConfig.flowRate ?? 0.8,
          stopAtTemperature: 0.0,
        },
      });
    }, 350);
  };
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
      preferredCleaningProfileId: "Clean Thorough Forward Flush",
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
  const handleHeaderConfigChange = useCallback((nextCfg: CafeHeaderConfig) => {
    setHeaderConfig(nextCfg);
    try {
      localStorage.setItem("pantarhei_header_config", JSON.stringify(nextCfg));
    } catch {}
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
  }, []);

  const [fluidEnabled, setFluidEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem("pantarhei_fluid_enabled");
      return saved === null ? true : saved !== "false";
    } catch {
      return true;
    }
  });
  const handleFluidEnabledChange = useCallback((enabled: boolean) => {
    setFluidEnabled(enabled);
    try {
      localStorage.setItem("pantarhei_fluid_enabled", String(enabled));
    } catch {}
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

  // Machine & Scale Connection Status (reactive from Decaid Gateway)
  const [machineStatus, setMachineStatus] = useState<MachineConnectionStatus>(() => decaid.getMachineStatus());
  const [scaleStatus, setScaleStatus] = useState<ScaleConnectionStatus>(() => decaid.getScaleStatus());

  // Screensaver Configuration
  const [screensaverConfig, setScreensaverConfig] = useState<ScreensaverConfig>(() => loadScreensaverConfigFromStorage());
  const [ulNotice, setUlNotice] = useState<string | null>(null);

  // Equipment Inventory & Active Extraction Gear Selection
  const [equipmentInventory, setEquipmentInventory] = useState<EquipmentInventory>(loadEquipmentInventory);
  const [activeEquipment, setActiveEquipment] = useState<ActiveEquipmentSelection>(loadActiveEquipment);
  const [settingsInitialTab, setSettingsInitialTab] = useState<"appearance" | "screensaver" | "pairing" | "plugins" | "backup" | "equipment">("appearance");

  // Machine Maintenance Configuration State
  const [machineMaintenanceConfig, setMachineMaintenanceConfig] = useState<MachineMaintenanceConfig>(loadMaintenanceConfig);
  const maintenanceStatus = useMemo(() => getMaintenanceStatus(machineMaintenanceConfig), [machineMaintenanceConfig]);

  const handleMaintenanceConfigChange = (newCfg: MachineMaintenanceConfig) => {
    setMachineMaintenanceConfig(newCfg);
    saveMaintenanceConfig(newCfg);
  };

  const handleToggleSimplicityMode = useCallback(() => {
    setIsSimplicityMode((prev) => {
      const next = !prev;
      saveSimplicityMode(next);
      if (next) {
        setMainPaneView("graph");
        setIsLeftPaneCollapsed(true);
      } else {
        setIsLeftPaneCollapsed(false);
      }
      return next;
    });
  }, []);

  const allAvailableProfiles = useMemo(() => {
    const custom = loadCustomProfilesFromStorage();
    const record = curatedProfilesData as Record<string, any[]>;
    const curated: ProfileItem[] = [];
    for (const [catKey, profileArray] of Object.entries(record)) {
      if (Array.isArray(profileArray)) {
        profileArray.forEach((p, idx) => {
          const step0Temp = p.steps?.[0]?.temperature ? parseFloat(p.steps[0].temperature) : 93.0;
          curated.push({
            id: `curated-${catKey}-${idx}-${p.title}`,
            title: p.title || "Untitled Profile",
            author: p.author || "Decent",
            category: catKey,
            beverage_type: p.beverage_type,
            notes: p.notes,
            target_temperature: Number.isFinite(step0Temp) ? step0Temp : 93.0,
            tank_temperature: (() => {
              const rawTank = p.tank_temperature ? parseFloat(p.tank_temperature) : 0;
              return Number.isFinite(rawTank) && rawTank > 0 && rawTank < 70 ? rawTank : 0;
            })(),
            target_weight: p.target_weight ? parseFloat(p.target_weight) : 36.0,
            steps: p.steps,
            isCustom: false,
          });
        });
      }
    }
    const combined = deduplicateProfileLibrary(custom, curated);
    combined.sort(compareProfileTitlesAZ);
    return combined;
  }, [activeProfileTitle, mainPaneView, recentProfileUsage]);

  useEffect(() => {
    decaid.setActiveProfileSteps(activeProfile?.steps);
  }, [activeProfile]);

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
      setCoffeeConfig((prev) => ({
        ...prev,
        dose: preset.dose,
        targetYield: preset.output,
        ratioText: `1:${ratio}`,
        profileId: matchedProfile?.id || matchedProfile?.title || preset.profileId,
      }));

      if (matchedProfile) {
        setActiveProfileTitle(matchedProfile.title);
        setActiveProfile(matchedProfile);
        setRecentProfileUsage(recordRecentProfileUsage(matchedProfile.title));
        decaid.selectProfile(matchedProfile, {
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
        });
      }

      setActivePresetSlot(preset.slotIndex);
    },
    [beans, allAvailableProfiles, activeProfile, activeEquipment, steamConfig]
  );

  const handleSavePresetSlot = useCallback(
    (slotIndex: PresetSlotIndex, presetData: Omit<SimplicityPreset, "slotIndex">) => {
      setSimplicityPresets((prev) => {
        const next = updatePresetSlot(prev, slotIndex, presetData);
        saveSimplicityPresets(next);
        return next;
      });
    },
    []
  );

  const handleClearPresetSlot = useCallback((slotIndex: PresetSlotIndex) => {
    setSimplicityPresets((prev) => {
      const next = clearPresetSlot(prev, slotIndex);
      saveSimplicityPresets(next);
      return next;
    });
    setActivePresetSlot((prev) => (prev === slotIndex ? null : prev));
  }, []);

  const handleNavigateToMaintenanceContext = (actionType: "cleaning" | "descale" | "both" | "none") => {
    setIsLeftPaneCollapsed(false);
    setActiveTab("maintenance");
    if (actionType === "cleaning" || actionType === "both") {
      const customProfs = loadCustomProfilesFromStorage();
      const cleanProf = customProfs.find(
        (p: ProfileItem) => p.title.toLowerCase().includes("cleaning") || p.title.toLowerCase().includes("forward flush")
      );
      if (cleanProf) {
        setActiveProfileTitle(cleanProf.title);
        setActiveProfile(cleanProf);
        decaid.selectProfile(cleanProf);
      } else {
        setActiveProfileTitle("Cleaning/Thorough Forward Flush");
      }
    }
  };

  // Decaid Software & DE1 Machine Version State
  const [systemVersion, setSystemVersion] = useState<SystemVersionInfo>(() => decaid.getSystemVersion());
  const hasUpdateAvailable = Boolean(
    machineStatus === "connected" &&
      (systemVersion.softwareUpdateAvailable || systemVersion.firmwareUpdateAvailable)
  );

  // Automated daily check for software & firmware updates & device synchronization
  useEffect(() => {
    const unsubDevice = decaid.addDeviceListener(() => {
      setSystemVersion(decaid.getSystemVersion());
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
  const handleScreensaverActivate = useCallback(() => {
    decaid.setScreensaverIdle();
    decaid.setWakeLock(false);
    decaid.setDisplayBrightness(Math.round((screensaverConfig.dimmingLevel ?? 0.3) * 100));
  }, [screensaverConfig.dimmingLevel]);

  const handleScreensaverWake = useCallback(() => {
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
  useEffect(() => {
    const matched = allAvailableProfiles.find(
      (p: ProfileItem) => p.title.toLowerCase() === activeProfileTitle.toLowerCase() || p.id === activeProfileTitle
    );
    const profToUse = matched || activeProfile || allAvailableProfiles[0] || null;
    if (profToUse && !activeProfile) {
      setActiveProfile(profToUse);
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
        setCoffeeConfig((prev) => {
          const nextDose = Number.isFinite(rawDose) && rawDose > 0 ? rawDose : prev.dose;
          const nextYield = Number.isFinite(rawYield) && rawYield > 0 ? rawYield : prev.targetYield;
          const ratio = nextDose > 0 ? (nextYield / nextDose).toFixed(1) : "2.0";
          const nextCfg = {
            ...prev,
            dose: nextDose,
            targetYield: nextYield,
            ratioText: `1:${ratio}`,
            profileId: resolvedProfileId || prev.profileId,
          };
          try {
            localStorage.setItem("pantarhei_coffee_config", JSON.stringify(nextCfg));
          } catch {}
          return nextCfg;
        });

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
          const nextSteam: SteamTabConfig = {
            ...prev,
            heaterEnabled,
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
  };

  const handleEquipmentInventoryChange = (newInv: EquipmentInventory) => {
    setEquipmentInventory(newInv);
    saveEquipmentInventory(newInv);
  };

  const handleOpenSettingsWithTab = (tab: "appearance" | "screensaver" | "pairing" | "plugins" | "backup" | "equipment") => {
    setSettingsInitialTab(tab);
    setIsSettingsOpen(true);
  };

  // Subscribe to live/simulated Decaid telemetry and device connection events
  useEffect(() => {
    const unsubDevice = decaid.addDeviceListener(() => {
      setMachineStatus(decaid.getMachineStatus());
      setScaleStatus(decaid.getScaleStatus());
    });

    const unsubscribe = decaid.subscribe((point, mach, sc) => {
      setCurrentPoint(point);
      setMachine(mach);
      setScale(sc);

      if (mach.state === "espresso") {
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

  const isMachineActive =
    isExtracting ||
    isActiveOpActivity(machineActivity) ||
    machine.state === "steam" ||
    machine.state === "water" ||
    machine.state === "rinse" ||
    currentPoint.phase === "preinfusion" ||
    currentPoint.phase === "soak" ||
    currentPoint.phase === "extraction";
  const wasExtractingRef = useRef(false);

  // Keep fresh snapshot of UI state so shot-completion effect never reads stale closures
  const latestShotContextRef = useRef({
    activeBean,
    activeProfileTitle,
    activeEquipment,
    coffeeConfig,
    beans,
    shots,
    headerConfig,
    clockPaletteId,
    fluidEnabled,
    screensaverConfig,
    steamConfig,
    waterConfig,
    maintenanceConfig,
    machineMaintenanceConfig,
  });
  latestShotContextRef.current = {
    activeBean,
    activeProfileTitle,
    activeEquipment,
    coffeeConfig,
    beans,
    shots,
    headerConfig,
    clockPaletteId,
    fluidEnabled,
    screensaverConfig,
    steamConfig,
    waterConfig,
    maintenanceConfig,
    machineMaintenanceConfig,
  };

  useEffect(() => {
    if (!wasExtractingRef.current && isExtracting) {
      // Shot just started (via software Go button OR physical Group Head Controller on DE1!)
      shotSessionIdRef.current += 1;
      telemetryHistoryRef.current = [];
      setTelemetryHistory([]);
      hadLiveScaleRef.current = decaid.getScaleStatus() === "connected";
      decaid.clearLatestShotId();
      const startedAt = Date.now();
      shotStartTimeRef.current = startedAt;
      setShotStartTime(startedAt);
      setUlNotice(null);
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
        const resolvedShotId = isLive
          ? (await decaid.resolveCompletedShotId(shotStartTimeRef.current)) || undefined
          : undefined;
        if (completedSessionId !== shotSessionIdRef.current) return;

        const finalPt = points[points.length - 1];
        const isScalelessLiveShot = isLive && (!hadLiveScaleRef.current || finalPt.weight < 0);
        const safeFinalYield = isScalelessLiveShot ? 0 : finalPt.weight;
        const peakP = points.reduce((max, p) => Math.max(max, p.pressure), 0);
        const ey = isScalelessLiveShot
          ? undefined
          : (safeFinalYield * 9.5) / (snapCtx.coffeeConfig.dose || 18.0);

        setCompletedShotHistory(points);
        setLastShotBean(snapCtx.activeBean);
        setLastShotProfileTitle(snapCtx.activeProfileTitle);
        const shotMatchedProf = allAvailableProfiles.find(
          (p) => p.title.trim().toLowerCase() === (snapCtx.activeProfileTitle || "").trim().toLowerCase()
        );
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
          grindSetting: snapCtx.activeBean?.targetGrind,
          basket: snapCtx.activeEquipment.basket || snapCtx.activeBean?.preferredBasket,
          equipment: snapCtx.activeEquipment,
        });
        const newRecord: ShotRecord = {
          ...baseRecord,
          ...(resolvedShotId ? { id: resolvedShotId } : {}),
          ...(isScalelessLiveShot ? { actualYield: 0, ey: 0, ratio: 0 } : {}),
        };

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
        if (shotBean && usedDose > 0) {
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
        if (visCfg.autoUpload && visCfg.userToken.trim()) {
          uploadShotToVisualizer(decaid.getBaseUrl(), newRecord, visCfg).catch(() => {});
        }

        try {
          const autoEnvelope = buildBackupEnvelope({
            type: "full",
            settings: {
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
              machineMaintenanceConfig: snapCtx.machineMaintenanceConfig,
              pluginSettings: {
                visualizer: visCfg,
              },
            },
            profiles: loadCustomProfilesFromStorage(),
            beans: nextBeansForBackup,
            shots: updatedShots.length > 0 ? updatedShots : [newRecord, ...snapCtx.shots],
          });
          saveAutoBackup(autoEnvelope);
        } catch {}

        setShowSummaryModal(true);
      };

      finalizeShot().catch(() => {});
    }
    wasExtractingRef.current = isExtracting;
  }, [isExtracting]);

  // Action Triggers
  const handleStartAction = async () => {
    setUlNotice(null);
    if (activeTab === "coffee") {
      if (isWarmingUp) {
        setUlNotice(
          `Group head is warming up (${machine.groupTemperature.toFixed(1)}°C / ${machine.targetGroupTemp.toFixed(1)}°C). Extraction is disabled until target temperature is reached.`
        );
        return;
      }
      telemetryHistoryRef.current = [];
      setTelemetryHistory([]);
      setShotStartTime(Date.now());
      const res = await decaid.startEspresso(coffeeConfig.targetYield, activeProfile || undefined);
      if (res && !res.ok && res.error) {
        setUlNotice(res.error);
      }
    } else if (activeTab === "steam") {
      const res = await decaid.startSteam();
      if (res && res.ulRestricted) {
        setUlNotice(res.error || "UL Safety Mode Active: Please flip the steam switch on your DE1.");
      }
    } else if (activeTab === "water") {
      const res = await decaid.startWater();
      if (res && res.ulRestricted) {
        setUlNotice(res.error || "UL Safety Mode Active: Please engage the water tap on your DE1.");
      }
    } else if (activeTab === "maintenance") {
      const res = await decaid.startFlush();
      if (res && res.ulRestricted) {
        setUlNotice(res.error || "UL Safety Mode Active: Please tap the Group Head Controller to flush.");
      }
    }
  };

  const handleStopShot = () => {
    decaid.stop();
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

    // Trigger rolling auto-backup
    try {
      const autoEnvelope = buildBackupEnvelope({
        type: "full",
        settings: {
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
          pluginSettings: {
            visualizer: visCfg,
          },
        },
        profiles: loadCustomProfilesFromStorage(),
        beans,
        shots: newShotsList.length > 0 ? newShotsList : shots,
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
  }) => {
    if (data.profiles && data.profiles.length > 0) {
      const mergedProfs = mergeProfiles(
        loadCustomProfilesFromStorage(),
        data.profiles,
        "merge_deduplicate"
      );
      saveCustomProfilesToStorage(mergedProfs);
    }

    let mergedShotsList: ShotRecord[] = shotsRef.current;
    if (data.shots && data.shots.length > 0) {
      mergedShotsList = mergeShots(shotsRef.current, data.shots, "merge_deduplicate");
      shotsRef.current = mergedShotsList;
      setShots(mergedShotsList);
      saveShotHistoryToStorage(mergedShotsList);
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
        return updated;
      });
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
        hydratedConsumptionRef.current.add(target.id);
        const stats = await fetchDecaidBeanConsumption(baseUrl, target);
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

  // Automated Gateway Sync on Startup: Automatically queries Decaid Gateway for the latest real shots,
  // beans (e.g. Peony Benti Nenka), equipment and profiles, transitioning the cockpit seamlessly!
  useEffect(() => {
    let isMounted = true;
    const runAutoSync = async () => {
      try {
        const baseUrl = decaid.getBaseUrl();
        const data = await syncFromDecaidGateway(baseUrl, 100);
        if (!isMounted || !data || data.shots.length === 0) return;

        // Purge any legacy mock shots if real Decaid shots are present
        const realShots = data.shots.filter((s) => !s.id.startsWith("shot-20261116-"));
        if (realShots.length > 0) {
          console.log(`[PantaRhei] Auto-synced ${realShots.length} real shots & ${data.beans.length} beans from Decaid Gateway (${baseUrl}).`);
          handleImportMigratedData({
            profiles: data.profiles,
            shots: realShots,
            beans: data.beans,
            equipment: data.equipment,
            activeEquipment: data.activeEquipment,
            latestShot: data.latestShot || realShots[0],
            latestShotProfileSteps: data.latestShotProfileSteps,
            recentProfiles: data.recentProfiles,
            activeBean: data.activeBean,
            activeProfileTitle: data.activeProfileTitle,
            activeDose: data.activeDose,
            activeTargetYield: data.activeTargetYield,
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

  return (
    <div className="relative w-screen h-screen overflow-hidden flex flex-col bg-decent-dark text-decent-text">
      {/* 1. Ambient Blue Fluid Canvas Background (Confined to Middle & Right Panes) */}
      {fluidEnabled && !isExtracting && <FluidBackground isExtractionActive={isExtracting} />}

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
        />
      ) : (
        /* 3. Mode A: Ready / Idle Cockpit */
        <div className="w-full h-full flex flex-col justify-between relative z-10">
          {/* Top Stripe: Customizable Home Cafe Header with Clock & Contextual Action Buttons */}
          <HomeCafeHeader
            config={headerConfig}
            onOpenSettings={() => setIsSettingsOpen(true)}
            clockPaletteId={clockPaletteId}
            hasUpdateAvailable={hasUpdateAvailable}
            onOpenUpdates={() => handleOpenSettingsWithTab("pairing")}
            maintenanceStatus={maintenanceStatus}
            onNavigateToMaintenance={handleNavigateToMaintenanceContext}
            isMachineConnected={machineStatus === "connected"}
            isSimulatorMode={machineStatus === "simulator"}
            onOpenPairing={() => setIsDevicePopoverOpen((o) => !o)}
            onStartAction={handleStartAction}
            isExtracting={isExtracting}
            groupTemperature={machine.groupTemperature}
            targetGroupTemp={machine.targetGroupTemp}
            isWarmingUp={isWarmingUp}
            machineActivity={machineActivity}
            isSimplicityMode={isSimplicityMode}
            onToggleSimplicityMode={handleToggleSimplicityMode}
          />

          {/* Non-blocking Decaid Gateway / DE1 connection banner when disconnected */}
          {machineStatus === "disconnected" && (
            <div className="mx-3 mt-1 px-3 py-1 rounded-xl bg-slate-900/90 border border-slate-700/80 text-slate-200 text-xs flex items-center justify-between gap-2 shrink-0">
              <span className="truncate">
                {decaid.isGatewayReachable()
                  ? `Decaid Gateway online (${decaid.getHost()}:${decaid.getPort()}) — waiting for DE1 connection`
                  : `Decaid Gateway unreachable (${decaid.getHost()}:${decaid.getPort()}) — machine telemetry offline`}
              </span>
              <div className="flex items-center space-x-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void decaid.connectLiveMachine()}
                  className="px-2.5 py-0.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 font-semibold text-[11px] cursor-pointer"
                >
                  Reconnect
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

          {/* Floating UL Compliance or Safety Notice */}
          {ulNotice && (
            <div className="absolute top-14 left-1/2 -translate-x-1/2 z-30 px-3.5 py-1.5 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs font-medium shadow-xl backdrop-blur-md animate-fade-in flex items-center space-x-2">
              <span>{ulNotice}</span>
              <button
                type="button"
                onClick={() => setUlNotice(null)}
                className="ml-2 text-amber-400 hover:text-white text-sm font-bold"
              >
                ✕
              </button>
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
                onTriggerFlush={() => decaid.startFlush()}
                activeEquipment={activeEquipment}
                onOpenEquipmentSelection={() => setMainPaneView((v) => (v === "equipment" ? "graph" : "equipment"))}
                onOpenSettingsEquipment={() => handleOpenSettingsWithTab("equipment")}
                activeSection={mainPaneView}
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
                    onOpenSummaryModal={() => setShowSummaryModal(true)}
                    activeBeanName={activeBean?.name}
                    activeProfileTitle={activeProfileTitle}
                    activeDose={coffeeConfig.dose}
                    activeTargetYield={coffeeConfig.targetYield}
                  />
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
                    onOpenSummaryModal={() => setShowSummaryModal(true)}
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
                  onSelectBean={(selected) => {
                    setActiveBean(selected);
                    try {
                      localStorage.setItem("pantarhei_active_bean_id", selected.id);
                    } catch {}

                    // Automatically load bean's preferred profile and communicate to Decaid
                    const customProfs = loadCustomProfilesFromStorage();
                    const targetProfId = selected.preferredProfileId;
                    if (targetProfId) {
                      const matchedProf = customProfs.find(
                        (p) =>
                          p.id === targetProfId ||
                          p.title.toLowerCase() === targetProfId.toLowerCase()
                      );
                      if (matchedProf) {
                        setActiveProfileTitle(matchedProf.title);
                        setActiveProfile(matchedProf);
                        decaid.selectProfile(matchedProf, {
                          dose: selected.targetDose || coffeeConfig.dose,
                          targetYield: selected.targetYield || coffeeConfig.targetYield,
                          coffeeName: selected.name,
                          coffeeRoaster: selected.roaster,
                          beanBatchId: selected.batchId,
                          beanId: selected.id,
                          coffeeDetails: extractCoffeeDetails(selected),
                          grinderModel: activeEquipment?.grinder,
                          grinderBurrs: activeEquipment?.burrs,
                          grinderSetting: selected.targetGrind,
                          basketName: activeEquipment?.basket,
                          equipment: activeEquipment,
                          steamConfig,
                        });
                        setCoffeeConfig((prev) => ({
                          ...prev,
                          profileId: matchedProf.id || matchedProf.title,
                          targetYield: Number(matchedProf.target_weight) || prev.targetYield,
                          dose: Number(matchedProf.target_dose) || prev.dose,
                        }));
                      }
                    } else if (activeProfile) {
                      // Update Decaid workflow context with new bean metadata
                      decaid.selectProfile(activeProfile, {
                        dose: selected.targetDose || coffeeConfig.dose,
                        targetYield: selected.targetYield || coffeeConfig.targetYield,
                        coffeeName: selected.name,
                        coffeeRoaster: selected.roaster,
                        beanBatchId: selected.batchId,
                        beanId: selected.id,
                        coffeeDetails: extractCoffeeDetails(selected),
                        grinderModel: activeEquipment?.grinder,
                        grinderBurrs: activeEquipment?.burrs,
                        grinderSetting: selected.targetGrind,
                        basketName: activeEquipment?.basket,
                        equipment: activeEquipment,
                        steamConfig,
                      });
                    }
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
                    });
                    setCoffeeConfig((prev) => ({
                      ...prev,
                      profileId: p.id || p.title,
                      targetYield: targetYield || prev.targetYield,
                      dose: targetDose || prev.dose,
                    }));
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
                  inventory={equipmentInventory}
                  selection={activeEquipment}
                  onSelectionChange={handleEquipmentSelectionChange}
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
                    if (matchingBean) {
                      setActiveBean(matchingBean);
                    }
                    setActiveProfileTitle(selectedShot.profileTitle);
                    if (selectedShot.profileTitle) {
                      setRecentProfileUsage(recordRecentProfileUsage(selectedShot.profileTitle));
                    }
                    setCoffeeConfig((prev) => ({
                      ...prev,
                      dose: selectedShot.actualDose,
                      targetYield: selectedShot.targetYield,
                    }));
                    if (selectedShot.equipment) {
                      setActiveEquipment(selectedShot.equipment);
                      saveActiveEquipment(selectedShot.equipment);
                    }

                    // Communicate profile & shot recipe to Decaid
                    const customProfs = loadCustomProfilesFromStorage();
                    const matchedProf = customProfs.find(
                      (p) => p.title.toLowerCase() === selectedShot.profileTitle.toLowerCase()
                    );
                    if (matchedProf) {
                      setActiveProfile(matchedProf);
                      decaid.selectProfile(matchedProf, {
                        dose: selectedShot.actualDose,
                        targetYield: selectedShot.targetYield,
                        coffeeName: selectedShot.beanName,
                        coffeeRoaster: selectedShot.roaster,
                        beanBatchId: matchingBean?.batchId,
                        beanId: matchingBean?.id,
                        coffeeDetails: extractCoffeeDetails(matchingBean),
                        grinderModel: selectedShot.equipment?.grinder,
                        grinderSetting: selectedShot.grindSetting,
                        steamConfig,
                      });
                    }
                    setMainPaneView("graph");
                  }}
                  onDeleteShot={(shotId) => {
                    const updated = shotsRef.current.filter((s) => s.id !== shotId);
                    shotsRef.current = updated;
                    setShots(updated);
                    saveShotHistoryToStorage(updated);
                    if (lastShotSummary?.id === shotId) {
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
                        setLastShotSummary(nextSummary);
                        setCompletedShotHistory(fallback.telemetry || []);
                      } else {
                        setLastShotSummary(undefined);
                        setCompletedShotHistory([]);
                      }
                    }
                    decaid.deleteShot(shotId).catch(() => {});
                  }}
                  onUpdateShot={handleUpdateShot}
                />
              )}
            </div>
          </main>
        </div>
      )}

      {/* Fixed Bottom-Right Quick Action Buttons (Right-to-Left: Exit, Settings, Sleep) */}
      {!isExtracting &&
        mainPaneView === "graph" &&
        !isSettingsOpen &&
        !showSummaryModal &&
        editingPresetSlot === null &&
        !isDevicePopoverOpen && (
        <div
          className="fixed bottom-4 right-5 z-30 flex items-center gap-3.5"
          aria-label="Quick System Controls"
        >
          <button
            type="button"
            onClick={() => setManualScreensaverCount((c) => c + 1)}
            disabled={isMachineActive}
            aria-label="Sleep (Screensaver)"
            title="Trigger Screensaver (Sleep)"
            className="w-[88px] h-[88px] sm:w-24 sm:h-24 rounded-full bg-slate-900/90 hover:bg-indigo-950/90 border-2 border-indigo-400/75 text-indigo-300 hover:text-indigo-200 flex items-center justify-center shadow-xl backdrop-blur-md active:scale-95 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Moon className="w-10 h-10" />
          </button>

          <button
            type="button"
            onClick={() => setIsSettingsOpen(true)}
            aria-label="Open Settings"
            title="Settings"
            className="w-[88px] h-[88px] sm:w-24 sm:h-24 rounded-full bg-slate-900/90 hover:bg-slate-800 border-2 border-sky-400/75 text-sky-300 hover:text-white flex items-center justify-center shadow-xl backdrop-blur-md active:scale-95 transition-all cursor-pointer"
          >
            <Settings className="w-10 h-10" />
          </button>

          <button
            type="button"
            onClick={() => exitDecaidSkin()}
            aria-label="Exit PantaRhei"
            title="Exit PantaRhei to Decaid"
            className="w-[88px] h-[88px] sm:w-24 sm:h-24 rounded-full bg-slate-900/90 hover:bg-rose-950/90 border-2 border-rose-500/75 text-rose-300 hover:text-rose-200 flex items-center justify-center shadow-xl backdrop-blur-md active:scale-95 transition-all cursor-pointer"
          >
            <LogOut className="w-10 h-10" />
          </button>
        </div>
      )}

      {/* Post-Shot Summary Modal */}
      {showSummaryModal && (() => {
        const modalShot = summaryShot ?? shots[0];
        const modalBean =
          (modalShot && beans.find((b) => b.id === modalShot.beanId || b.name === modalShot.beanName)) ||
          lastShotBean ||
          activeBean;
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
            shotId={modalShot?.id}
            profileTitle={modalShot?.profileTitle || lastShotProfileTitle || activeProfileTitle}
            profileSteps={lastShotProfileSteps || activeProfile?.steps}
            shotTimestamp={modalShot?.timestamp}
            grinderSummary={modalGrinderParts.join(" · ") || undefined}
            initialTds={modalShot?.tds}
            initialRating={modalShot?.rating}
            initialTags={modalShot?.tags}
            onClose={() => {
              setSummaryShot(null);
              setShowSummaryModal(false);
            }}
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
          />
        );
      })()}

      {/* Settings Modal */}
      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        headerConfig={headerConfig}
        onHeaderConfigChange={handleHeaderConfigChange}
        clockPaletteId={clockPaletteId}
        onClockPaletteChange={handleClockPaletteChange}
        fluidEnabled={fluidEnabled}
        onFluidEnabledChange={handleFluidEnabledChange}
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
        initialTab={settingsInitialTab}
        onImportData={handleImportMigratedData}
      />

      {/* Ambient Screensaver Overlay */}
      <ScreensaverOverlay
        config={screensaverConfig}
        isMachineActive={isMachineActive}
        isMachineSleeping={machineActivity.kind === "sleeping"}
        manualTriggerCount={manualScreensaverCount}
        onScreensaverActivate={handleScreensaverActivate}
        onScreensaverWake={handleScreensaverWake}
      />

      {/* Non-blocking Decaid Hardware Status Popover */}
      <DeviceStatusPopover
        isOpen={isDevicePopoverOpen}
        onClose={() => setIsDevicePopoverOpen(false)}
        onOpenConnectionSettings={() => handleOpenSettingsWithTab("pairing")}
      />

      {/* Simplicity Mode Quick-Shot Preset Editor */}
      {editingPresetSlot !== null && (
        <PresetEditorModal
          isOpen={true}
          slotIndex={editingPresetSlot}
          initialPreset={simplicityPresets[editingPresetSlot]}
          beans={beans}
          profiles={allAvailableProfiles}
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

/**
 * PantaRhei Upgrade-Safe Settings Persistence Bundle
 *
 * Mirrors every PantaRhei-unique localStorage setting into a single compact
 * Decaid KV store key (`/api/v1/store/pantarhei/pantarhei_settings_bundle_v1`)
 * so user preferences survive skin updates, Decaid ephemeral WebUI port
 * rotations, Decaid upgrades, and Decaid Backup/Restore.
 *
 * Secrets (such as Gemini API keys or Visualizer passwords/tokens) are NEVER
 * written into this bundle.
 *
 * Zero circular dependencies: emits `SETTINGS_DIRTY_EVENT` instead of importing
 * `decaidStore` / `decaidConnection` directly. `App.tsx` listens and flushes
 * the bundle via `decaidStore.set(...)`.
 */

export const SETTINGS_BUNDLE_STORE_KEY = "pantarhei_settings_bundle_v1";
export const SETTINGS_HYDRATED_EVENT = "pantarhei:settings-hydrated";
export const SETTINGS_DIRTY_EVENT = "pantarhei:settings-dirty";

// Canonical localStorage keys mirrored into the upgrade-safe Decaid KV bundle
const KEYS = {
  screensaver: "pantarhei_screensaver_config",
  barDisplay: "pantarhei_bar_display_prefs_v1",
  equipmentInventory: "pantarhei_equipment_inventory",
  activeEquipment: "pantarhei_active_equipment_selection",
  maintenance: "pantarhei_machine_maintenance_config",
  graphVisibility: "pantarhei_graph_visibility",
  channelSensitivity: "pantarhei_channel_sensitivity",
  stepTriggers: "pantarhei_show_step_triggers_v1",
  waterUnit: "pantarhei_water_display_unit",
  waterRefillPrefs: "pantarhei_water_refill_prefs_v1",
  fluidDockConfig: "pantarhei_fluid_dock_config_v1",
  stopPrediction: "pantarhei_stop_prediction_v1",
  dyeSettings: "pantarhei_dye_plugin_settings",
  visualizerSettings: "pantarhei_visualizer_settings",
  customProfileCategories: "pantarhei_custom_profile_categories",
  hiddenProfileIds: "pantarhei_hidden_profile_ids",
  historyCustomCoffeeTags: "pantarhei_history_custom_coffee_tags",
  historyCustomProfileTags: "pantarhei_history_custom_profile_tags",
  steamTempPresets: "pantarhei_steam_temp_presets",
  waterTempPresets: "pantarhei_water_temp_presets",
  waterVolPresets: "pantarhei_water_vol_presets",
  doseStepScale: "pantarhei_dose_step_scale",
  yieldStepScale: "pantarhei_yield_step_scale",
  dontShowStartupConnect: "pantarhei_dont_show_startup_connect",
  onboardingCompleted: "pantarhei_onboarding_completed",
  highContrast: "pantarhei_high_contrast_telemetry",
  activeBeanId: "pantarhei_active_bean_id",
  activeProfileTitle: "pantarhei_active_profile_title",
  madballEnabled: "pantarhei_madball_enabled_v1",
  madballPrefs: "pantarhei_madball_prefs_v1",
} as const;

export interface VisualizerNonSecretPrefs {
  enabled?: boolean;
  autoUpload?: boolean;
  username?: string;
  minDurationSeconds?: number;
  [key: string]: unknown;
}

export interface PersistedSettingsBundle {
  version: 1;
  updatedAt: string;
  screensaverConfig?: Record<string, unknown>;
  barDisplayPrefs?: Record<string, unknown>;
  equipmentInventory?: Record<string, unknown>;
  activeEquipment?: Record<string, unknown>;
  machineMaintenanceConfig?: Record<string, unknown>;
  graphVisibility?: Record<string, unknown>;
  channelSensitivity?: string;
  stepTriggersVisible?: boolean;
  waterDisplayUnit?: string;
  waterRefillPrefs?: Record<string, unknown>;
  fluidDockConfig?: Record<string, unknown>;
  stopPredictionStore?: Record<string, unknown>;
  dyeSettings?: Record<string, unknown>;
  visualizerPrefs?: VisualizerNonSecretPrefs;
  customProfileCategories?: string[];
  hiddenProfileIds?: string[];
  historyCustomCoffeeTags?: string[];
  historyCustomProfileTags?: string[];
  leftPanePresets?: {
    steamTemp?: number[];
    waterTemp?: number[];
    waterVol?: number[];
  };
  recipeSteps?: {
    dose?: string | number;
    yield?: string | number;
  };
  startupPrefs?: {
    dontShowStartupConnect?: boolean;
    onboardingCompleted?: boolean;
    highContrast?: boolean;
  };
  activeSelections?: {
    activeBeanId?: string;
    activeProfileTitle?: string;
  };
  madballEnabled?: boolean;
  madballPrefs?: Record<string, unknown>;
}

function readRaw(key: string): string | null {
  if (typeof localStorage === "undefined") return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeRaw(key: string, val: string): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(key, val);
  } catch {}
}

function readJson<T>(key: string): T | undefined {
  const raw = readRaw(key);
  if (raw === null) return undefined;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return undefined;
  }
}

function scrubVisualizerSecrets(raw: Record<string, unknown>): VisualizerNonSecretPrefs {
  const out: VisualizerNonSecretPrefs = {};
  for (const [k, v] of Object.entries(raw)) {
    if (/pass|token|secret|apiKey|credential|auth/i.test(k)) continue;
    out[k] = v;
  }
  return out;
}

export function collectLocalSettingsBundle(): PersistedSettingsBundle {
  const bundle: PersistedSettingsBundle = {
    version: 1,
    updatedAt: new Date().toISOString(),
  };

  const ss = readJson<Record<string, unknown>>(KEYS.screensaver);
  if (ss && typeof ss === "object") bundle.screensaverConfig = ss;

  const bd = readJson<Record<string, unknown>>(KEYS.barDisplay);
  if (bd && typeof bd === "object") bundle.barDisplayPrefs = bd;

  const eqInv = readJson<Record<string, unknown>>(KEYS.equipmentInventory);
  if (eqInv && typeof eqInv === "object") bundle.equipmentInventory = eqInv;

  const eqAct = readJson<Record<string, unknown>>(KEYS.activeEquipment);
  if (eqAct && typeof eqAct === "object") bundle.activeEquipment = eqAct;

  const maint = readJson<Record<string, unknown>>(KEYS.maintenance);
  if (maint && typeof maint === "object") bundle.machineMaintenanceConfig = maint;

  const vis = readJson<Record<string, unknown>>(KEYS.graphVisibility);
  if (vis && typeof vis === "object") bundle.graphVisibility = vis;

  const sens = readRaw(KEYS.channelSensitivity);
  if (sens === "sensitive" || sens === "moderate" || sens === "low") {
    bundle.channelSensitivity = sens;
  } else if (sens) {
    const parsed = readJson<string>(KEYS.channelSensitivity);
    if (parsed === "sensitive" || parsed === "moderate" || parsed === "low") {
      bundle.channelSensitivity = parsed;
    }
  }

  const stRaw = readRaw(KEYS.stepTriggers);
  if (stRaw === "true" || stRaw === "false") {
    bundle.stepTriggersVisible = stRaw === "true";
  } else if (stRaw !== null) {
    const parsed = readJson<boolean>(KEYS.stepTriggers);
    if (typeof parsed === "boolean") bundle.stepTriggersVisible = parsed;
  }

  const wu = readRaw(KEYS.waterUnit);
  if (wu && (wu === "mm" || wu === "percent" || wu === "ml")) {
    bundle.waterDisplayUnit = wu;
  }

  const wrp = readJson<Record<string, unknown>>(KEYS.waterRefillPrefs);
  if (wrp && typeof wrp === "object") bundle.waterRefillPrefs = wrp;

  const fdc = readJson<Record<string, unknown>>(KEYS.fluidDockConfig);
  if (fdc && typeof fdc === "object") bundle.fluidDockConfig = fdc;

  const mb = readRaw(KEYS.madballEnabled);
  if (mb === "true" || mb === "false") {
    bundle.madballEnabled = mb === "true";
  }

  const mbp = readJson<Record<string, unknown>>(KEYS.madballPrefs);
  if (mbp && typeof mbp === "object") bundle.madballPrefs = mbp;

  const sp = readJson<Record<string, unknown>>(KEYS.stopPrediction);
  if (sp && typeof sp === "object") bundle.stopPredictionStore = sp;

  const dye = readJson<Record<string, unknown>>(KEYS.dyeSettings);
  if (dye && typeof dye === "object") bundle.dyeSettings = dye;

  const vz = readJson<Record<string, unknown>>(KEYS.visualizerSettings);
  if (vz && typeof vz === "object") bundle.visualizerPrefs = scrubVisualizerSecrets(vz);

  const cats = readJson<string[]>(KEYS.customProfileCategories);
  if (Array.isArray(cats)) bundle.customProfileCategories = cats;

  const hidden = readJson<string[]>(KEYS.hiddenProfileIds);
  if (Array.isArray(hidden)) bundle.hiddenProfileIds = hidden;

  const coffeeTags = readJson<string[]>(KEYS.historyCustomCoffeeTags);
  if (Array.isArray(coffeeTags)) bundle.historyCustomCoffeeTags = coffeeTags;

  const profileTags = readJson<string[]>(KEYS.historyCustomProfileTags);
  if (Array.isArray(profileTags)) bundle.historyCustomProfileTags = profileTags;

  const steamTemp = readJson<number[]>(KEYS.steamTempPresets);
  const waterTemp = readJson<number[]>(KEYS.waterTempPresets);
  const waterVol = readJson<number[]>(KEYS.waterVolPresets);
  if (Array.isArray(steamTemp) || Array.isArray(waterTemp) || Array.isArray(waterVol)) {
    bundle.leftPanePresets = {
      ...(Array.isArray(steamTemp) ? { steamTemp } : {}),
      ...(Array.isArray(waterTemp) ? { waterTemp } : {}),
      ...(Array.isArray(waterVol) ? { waterVol } : {}),
    };
  }

  const doseStep = readRaw(KEYS.doseStepScale);
  const yieldStep = readRaw(KEYS.yieldStepScale);
  if (doseStep !== null || yieldStep !== null) {
    bundle.recipeSteps = {
      ...(doseStep !== null ? { dose: doseStep } : {}),
      ...(yieldStep !== null ? { yield: yieldStep } : {}),
    };
  }

  const dontShow = readRaw(KEYS.dontShowStartupConnect);
  const onboarded = readRaw(KEYS.onboardingCompleted);
  const hc = readRaw(KEYS.highContrast);
  if (dontShow !== null || onboarded !== null || hc !== null) {
    bundle.startupPrefs = {
      ...(dontShow !== null ? { dontShowStartupConnect: dontShow === "true" || dontShow === "1" } : {}),
      ...(onboarded !== null ? { onboardingCompleted: onboarded === "true" || onboarded === "1" } : {}),
      ...(hc !== null ? { highContrast: hc === "true" || hc === "1" } : {}),
    };
  }

  const activeBeanId = readRaw(KEYS.activeBeanId);
  const activeProfileTitle = readRaw(KEYS.activeProfileTitle);
  if (activeBeanId || activeProfileTitle) {
    bundle.activeSelections = {
      ...(activeBeanId ? { activeBeanId } : {}),
      ...(activeProfileTitle ? { activeProfileTitle } : {}),
    };
  }

  return bundle;
}

export function hasNonDefaultLocalSettings(): boolean {
  const b = collectLocalSettingsBundle();
  return Object.keys(b).some((k) => k !== "version" && k !== "updatedAt");
}

export function applySettingsBundleToLocal(
  rawBundle: unknown
): PersistedSettingsBundle | null {
  if (!rawBundle || typeof rawBundle !== "object" || Array.isArray(rawBundle)) {
    return null;
  }
  const bundle = rawBundle as PersistedSettingsBundle;

  if (bundle.screensaverConfig && typeof bundle.screensaverConfig === "object") {
    writeRaw(KEYS.screensaver, JSON.stringify(bundle.screensaverConfig));
  }
  if (bundle.barDisplayPrefs && typeof bundle.barDisplayPrefs === "object") {
    writeRaw(KEYS.barDisplay, JSON.stringify(bundle.barDisplayPrefs));
  }
  if (bundle.equipmentInventory && typeof bundle.equipmentInventory === "object") {
    writeRaw(KEYS.equipmentInventory, JSON.stringify(bundle.equipmentInventory));
  }
  if (bundle.activeEquipment && typeof bundle.activeEquipment === "object") {
    writeRaw(KEYS.activeEquipment, JSON.stringify(bundle.activeEquipment));
  }
  if (bundle.machineMaintenanceConfig && typeof bundle.machineMaintenanceConfig === "object") {
    writeRaw(KEYS.maintenance, JSON.stringify(bundle.machineMaintenanceConfig));
  }
  if (bundle.graphVisibility && typeof bundle.graphVisibility === "object") {
    writeRaw(KEYS.graphVisibility, JSON.stringify(bundle.graphVisibility));
  }
  if (
    bundle.channelSensitivity === "sensitive" ||
    bundle.channelSensitivity === "moderate" ||
    bundle.channelSensitivity === "low"
  ) {
    writeRaw(KEYS.channelSensitivity, bundle.channelSensitivity);
  }
  if (typeof bundle.stepTriggersVisible === "boolean") {
    writeRaw(KEYS.stepTriggers, String(bundle.stepTriggersVisible));
  }
  if (
    bundle.waterDisplayUnit === "mm" ||
    bundle.waterDisplayUnit === "percent" ||
    bundle.waterDisplayUnit === "ml"
  ) {
    writeRaw(KEYS.waterUnit, bundle.waterDisplayUnit);
  }
  if (bundle.waterRefillPrefs && typeof bundle.waterRefillPrefs === "object") {
    writeRaw(KEYS.waterRefillPrefs, JSON.stringify(bundle.waterRefillPrefs));
  }
  if (bundle.fluidDockConfig && typeof bundle.fluidDockConfig === "object") {
    writeRaw(KEYS.fluidDockConfig, JSON.stringify(bundle.fluidDockConfig));
  }
  if (typeof bundle.madballEnabled === "boolean") {
    writeRaw(KEYS.madballEnabled, bundle.madballEnabled ? "true" : "false");
  }
  if (bundle.madballPrefs && typeof bundle.madballPrefs === "object") {
    writeRaw(KEYS.madballPrefs, JSON.stringify(bundle.madballPrefs));
  }
  if (bundle.stopPredictionStore && typeof bundle.stopPredictionStore === "object") {
    writeRaw(KEYS.stopPrediction, JSON.stringify(bundle.stopPredictionStore));
  }
  if (bundle.dyeSettings && typeof bundle.dyeSettings === "object") {
    writeRaw(KEYS.dyeSettings, JSON.stringify(bundle.dyeSettings));
  }
  if (bundle.visualizerPrefs && typeof bundle.visualizerPrefs === "object") {
    // Strictly preserve any existing local secret/password while merging non-secret prefs
    const existing = readJson<Record<string, unknown>>(KEYS.visualizerSettings) || {};
    const merged = {
      ...existing,
      ...scrubVisualizerSecrets(bundle.visualizerPrefs),
    };
    writeRaw(KEYS.visualizerSettings, JSON.stringify(merged));
  }
  if (Array.isArray(bundle.customProfileCategories)) {
    writeRaw(KEYS.customProfileCategories, JSON.stringify(bundle.customProfileCategories));
  }
  if (Array.isArray(bundle.hiddenProfileIds)) {
    writeRaw(KEYS.hiddenProfileIds, JSON.stringify(bundle.hiddenProfileIds));
  }
  if (Array.isArray(bundle.historyCustomCoffeeTags)) {
    writeRaw(KEYS.historyCustomCoffeeTags, JSON.stringify(bundle.historyCustomCoffeeTags));
  }
  if (Array.isArray(bundle.historyCustomProfileTags)) {
    writeRaw(KEYS.historyCustomProfileTags, JSON.stringify(bundle.historyCustomProfileTags));
  }
  if (bundle.leftPanePresets && typeof bundle.leftPanePresets === "object") {
    if (Array.isArray(bundle.leftPanePresets.steamTemp)) {
      writeRaw(KEYS.steamTempPresets, JSON.stringify(bundle.leftPanePresets.steamTemp));
    }
    if (Array.isArray(bundle.leftPanePresets.waterTemp)) {
      writeRaw(KEYS.waterTempPresets, JSON.stringify(bundle.leftPanePresets.waterTemp));
    }
    if (Array.isArray(bundle.leftPanePresets.waterVol)) {
      writeRaw(KEYS.waterVolPresets, JSON.stringify(bundle.leftPanePresets.waterVol));
    }
  }
  if (bundle.recipeSteps && typeof bundle.recipeSteps === "object") {
    if (bundle.recipeSteps.dose !== undefined) {
      writeRaw(KEYS.doseStepScale, String(bundle.recipeSteps.dose));
    }
    if (bundle.recipeSteps.yield !== undefined) {
      writeRaw(KEYS.yieldStepScale, String(bundle.recipeSteps.yield));
    }
  }
  if (bundle.startupPrefs && typeof bundle.startupPrefs === "object") {
    if (typeof bundle.startupPrefs.dontShowStartupConnect === "boolean") {
      writeRaw(KEYS.dontShowStartupConnect, String(bundle.startupPrefs.dontShowStartupConnect));
    }
    if (typeof bundle.startupPrefs.onboardingCompleted === "boolean") {
      writeRaw(KEYS.onboardingCompleted, String(bundle.startupPrefs.onboardingCompleted));
    }
    if (typeof bundle.startupPrefs.highContrast === "boolean") {
      writeRaw(KEYS.highContrast, String(bundle.startupPrefs.highContrast));
    }
  }
  if (bundle.activeSelections && typeof bundle.activeSelections === "object") {
    if (typeof bundle.activeSelections.activeBeanId === "string" && bundle.activeSelections.activeBeanId) {
      writeRaw(KEYS.activeBeanId, bundle.activeSelections.activeBeanId);
    }
    if (
      typeof bundle.activeSelections.activeProfileTitle === "string" &&
      bundle.activeSelections.activeProfileTitle
    ) {
      writeRaw(KEYS.activeProfileTitle, bundle.activeSelections.activeProfileTitle);
    }
  }

  if (typeof window !== "undefined") {
    try {
      window.dispatchEvent(new CustomEvent(SETTINGS_HYDRATED_EVENT, { detail: { updatedAt: bundle.updatedAt } }));
    } catch {}
  }

  return bundle;
}

let pendingSyncTimer: ReturnType<typeof setTimeout> | null = null;

export function scheduleSettingsBundleSync(delayMs = 350): void {
  if (typeof window === "undefined") return;
  if (pendingSyncTimer !== null) {
    clearTimeout(pendingSyncTimer);
  }
  pendingSyncTimer = setTimeout(() => {
    pendingSyncTimer = null;
    try {
      window.dispatchEvent(new CustomEvent(SETTINGS_DIRTY_EVENT));
    } catch {}
  }, delayMs);
}

export interface PersistedCoffeeConfigShape {
  dose: number;
  targetYield: number;
  profileId?: string;
  ratioText?: string;
}

export function isValidPersistedCoffeeConfig(raw: unknown): raw is PersistedCoffeeConfigShape {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  const obj = raw as Record<string, unknown>;
  const dose = Number(obj.dose);
  const targetYield = Number(obj.targetYield);
  return Number.isFinite(dose) && dose > 0 && Number.isFinite(targetYield) && targetYield > 0;
}

export function resolveBootCoffeeConfig(params: {
  persisted?: PersistedCoffeeConfigShape | null;
  incomingDose?: number;
  incomingYield?: number;
  incomingProfileId?: string;
  fallback: {
    dose: number;
    targetYield: number;
    profileId: string;
    ratioText: string;
  };
}): {
  dose: number;
  targetYield: number;
  profileId: string;
  ratioText: string;
  preservedPersisted: boolean;
} {
  if (isValidPersistedCoffeeConfig(params.persisted)) {
    const dose = Number(params.persisted.dose);
    const targetYield = Number(params.persisted.targetYield);
    const ratio = dose > 0 ? (targetYield / dose).toFixed(1) : "2.0";
    return {
      dose,
      targetYield,
      ratioText: params.persisted.ratioText || `1:${ratio}`,
      profileId: params.persisted.profileId || params.incomingProfileId || params.fallback.profileId,
      preservedPersisted: true,
    };
  }

  const rawDose = Number(params.incomingDose);
  const rawYield = Number(params.incomingYield);
  const dose = Number.isFinite(rawDose) && rawDose > 0 ? rawDose : params.fallback.dose;
  const targetYield =
    Number.isFinite(rawYield) && rawYield > 0 ? rawYield : params.fallback.targetYield;
  const ratio = dose > 0 ? (targetYield / dose).toFixed(1) : "2.0";
  return {
    dose,
    targetYield,
    ratioText: `1:${ratio}`,
    profileId: params.incomingProfileId || params.fallback.profileId,
    preservedPersisted: false,
  };
}

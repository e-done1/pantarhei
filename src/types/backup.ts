/**
 * PantaRhei Backup, Migration & Deduplication Data Contracts
 *
 * Provides schemas for settings snapshots, full data archives (profiles, beans, shots),
 * rolling auto-backups, and intelligent deduplication algorithms for seamless machine migration.
 */

import type { CafeHeaderConfig } from "./header.ts";
import type { ScreensaverConfig } from "./screensaver.ts";
import type {
  CoffeeTabConfig,
  SteamTabConfig,
  WaterTabConfig,
  MaintenanceTabConfig,
} from "./cockpitTabs.ts";
import type { ProfileItem } from "./profile.ts";
import { deduplicateBeans, type PantaBean, type BeanBatchSummary } from "./bean.ts";
import type { ShotRecord } from "./shot.ts";
import type { EquipmentInventory, ActiveEquipmentSelection } from "./equipment.ts";
import type { MachineMaintenanceConfig } from "./maintenance.ts";
import type { AppTheme } from "../utils/themePalette.ts";
import { scrubBaristasForBackup, type BaristaAccount, type BaristaStartupPolicy } from "./barista.ts";
import type { CustomerProfile } from "./customer.ts";
import type { PngCardConfig } from "./pngCardConfig.ts";
import type { DrinkCombo, DrinkWorkflow, SteamTimerPreset } from "./drinkWorkflow.ts";
import type { SoundPreferences } from "../services/soundEngine.ts";
import type { PinnedReferenceRegistry, ReferenceAlertConfig } from "../utils/referenceEnvelope.ts";
import type { BarDisplayPrefs } from "../utils/barAudioAndDisplay.ts";
import type { StopPredictionStore } from "../utils/stopPrediction.ts";
import type { PersistedSettingsBundle } from "../services/settingsPersistence.ts";
import type { SimplicityPresetSlots } from "./presets.ts";
import type { GrindMemoryEntry } from "../services/grindersService.ts";

export type BackupType = "full" | "settings";

export interface PantaRheiSettingsPayload {
  theme?: AppTheme;
  pngCardConfig?: PngCardConfig;
  headerConfig: CafeHeaderConfig;
  clockPaletteId: string;
  fluidEnabled: boolean;
  screensaverConfig: ScreensaverConfig;
  cockpitConfigs: {
    coffee: CoffeeTabConfig;
    steam: SteamTabConfig;
    water: WaterTabConfig;
    maintenance: MaintenanceTabConfig;
  };
  scaleConfig: {
    autoTareShot: boolean;
    autoTareCup: boolean;
  };
  deviceConfig: {
    host: string;
    port: number;
    dontShowStartupModal: boolean;
  };
  pluginSettings: Record<string, any>;
  equipmentInventory?: EquipmentInventory;
  activeEquipment?: ActiveEquipmentSelection;
  machineMaintenanceConfig?: MachineMaintenanceConfig;
  baristaStartupPolicy?: BaristaStartupPolicy;
  drinkWorkflows?: DrinkWorkflow[];
  steamTimerPresets?: SteamTimerPreset[];
  drinkCombos?: DrinkCombo[];
  soundPrefs?: SoundPreferences;
  refAlertConfig?: ReferenceAlertConfig;
  pinnedRefRegistry?: PinnedReferenceRegistry;
  barDisplayPrefs?: BarDisplayPrefs;
  stopPredictionStore?: StopPredictionStore;
  simplicityMode?: boolean;
  simplicityPresets?: SimplicityPresetSlots;
  grindMemory?: GrindMemoryEntry[];
  settingsBundle?: PersistedSettingsBundle;
  baristas?: BaristaAccount[];
  customers?: CustomerProfile[];
}

export interface PantaRheiBackupEnvelope {
  format: "pantarhei_backup";
  version: 1;
  id: string; // e.g. "backup-20261116-233000"
  type: BackupType;
  createdAt: string; // ISO 8601
  appVersion: string;
  compactTelemetry?: boolean;
  sourceMachine?: {
    model?: string;
    serialNumber?: string;
    firmwareVersion?: string;
  };
  settings: PantaRheiSettingsPayload;
  data?: {
    profiles: ProfileItem[];
    beans: PantaBean[];
    shots: ShotRecord[];
    baristas?: BaristaAccount[];
    customers?: CustomerProfile[];
  };
}

export interface ImportPreviewResult {
  isValid: boolean;
  error?: string;
  type: BackupType;
  createdAt: string;
  sourceMachine?: string;
  isCompact?: boolean;
  profilesDiff: {
    incomingCount: number;
    newCount: number;
    existingCount: number;
  };
  beansDiff: {
    incomingCount: number;
    newCount: number;
    existingCount: number;
  };
  shotsDiff: {
    incomingCount: number;
    newCount: number;
    duplicateCount: number;
  };
  hasSettings: boolean;
}

export type ImportStrategy = "merge_deduplicate" | "replace_all";

export interface ImportExecutionResult {
  success: boolean;
  message: string;
  importedProfiles: ProfileItem[];
  importedBeans: PantaBean[];
  importedShots: ShotRecord[];
  importedBaristas?: BaristaAccount[];
  importedCustomers?: CustomerProfile[];
  restoredSettings?: PantaRheiSettingsPayload;
}

// -------------------------------------------------------------
// Deduplication Key Normalizers
// -------------------------------------------------------------

export function normalizeProfileKey(p: Partial<ProfileItem>): string {
  const title = (p.title || "").toLowerCase().trim();
  const author = (p.author || "").toLowerCase().trim();
  if (title) {
    return `${title}::${author}`;
  }
  return (p.id || "").toLowerCase().trim();
}

export function normalizeBeanKey(b: Partial<PantaBean>): string {
  const name = (b.name || "").toLowerCase().trim();
  const roaster = (b.roaster || "").toLowerCase().trim();
  const roastDate = (b.roastDate || "").trim().split("T")[0];
  return `${name}::${roaster}::${roastDate}`;
}

export function normalizeShotKey(s: Partial<ShotRecord>): string {
  if (s.id) {
    return s.id.trim();
  }
  const ts = s.timestamp || 0;
  const beanName = (s.beanName || "").toLowerCase().trim();
  const dur = Math.round((s.durationSeconds || 0) * 10) / 10;
  return `${ts}::${beanName}::${dur}`;
}

/**
 * Scrubs secret credentials (e.g. Visualizer userToken, API keys) from settings before export/auto-backup.
 */
export function sanitizeBackupSettings(
  settings: PantaRheiSettingsPayload
): PantaRheiSettingsPayload {
  const clonedPluginSettings: Record<string, any> = {};
  if (settings.pluginSettings && typeof settings.pluginSettings === "object") {
    for (const [k, v] of Object.entries(settings.pluginSettings)) {
      if (v && typeof v === "object" && !Array.isArray(v)) {
        const entry = { ...v };
        if ("userToken" in entry) entry.userToken = "";
        if ("apiKey" in entry) entry.apiKey = "";
        if ("token" in entry) entry.token = "";
        if ("secret" in entry) entry.secret = "";
        if ("password" in entry) entry.password = "";
        clonedPluginSettings[k] = entry;
      } else {
        clonedPluginSettings[k] = v;
      }
    }
  }
  let clonedSettingsBundle = settings.settingsBundle;
  if (settings.settingsBundle && typeof settings.settingsBundle === "object" && !Array.isArray(settings.settingsBundle)) {
    const bundleCopy: Record<string, any> = { ...settings.settingsBundle };
    if (
      bundleCopy.visualizerPrefs &&
      typeof bundleCopy.visualizerPrefs === "object" &&
      !Array.isArray(bundleCopy.visualizerPrefs)
    ) {
      const safeViz: Record<string, any> = {};
      for (const [k, v] of Object.entries(bundleCopy.visualizerPrefs)) {
        if (/pass|token|secret|apiKey|credential|auth/i.test(k)) continue;
        safeViz[k] = v;
      }
      bundleCopy.visualizerPrefs = safeViz;
    }
    clonedSettingsBundle = bundleCopy as PersistedSettingsBundle;
  }
  const scrubbedBaristas = Array.isArray(settings.baristas)
    ? scrubBaristasForBackup(settings.baristas)
    : undefined;
  return {
    ...settings,
    pluginSettings: clonedPluginSettings,
    ...(clonedSettingsBundle !== undefined ? { settingsBundle: clonedSettingsBundle } : {}),
    ...(scrubbedBaristas !== undefined ? { baristas: scrubbedBaristas } : {}),
  };
}

// -------------------------------------------------------------
// Merge & Deduplication Functions
// -------------------------------------------------------------

export function mergeProfiles(
  current: ProfileItem[],
  incoming: ProfileItem[],
  strategy: ImportStrategy
): ProfileItem[] {
  if (strategy === "replace_all") {
    return [...incoming];
  }

  const existingMap = new Map<string, ProfileItem>();
  for (const p of current) {
    existingMap.set(normalizeProfileKey(p), p);
  }

  const merged = [...current];

  for (const item of incoming) {
    const key = normalizeProfileKey(item);
    if (!existingMap.has(key)) {
      // New profile - insert
      merged.push(item);
      existingMap.set(key, item);
    } else {
      // Existing profile: if incoming is custom and updated, or current is default, keep or update cleanly
      const currentIdx = merged.findIndex((p) => normalizeProfileKey(p) === key);
      if (currentIdx !== -1 && item.isCustom) {
        merged[currentIdx] = { ...merged[currentIdx], ...item };
      }
    }
  }

  return merged;
}

const BACKUP_UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function mergeBeans(
  current: PantaBean[],
  incoming: PantaBean[],
  strategy: ImportStrategy
): PantaBean[] {
  if (strategy === "replace_all") {
    return deduplicateBeans(incoming);
  }

  const merged = deduplicateBeans(current);

  const findExistingIndex = (item: PantaBean): number => {
    if (item.id) {
      const byId = merged.findIndex((b) => b.id === item.id);
      if (byId !== -1) return byId;
    }
    if (item.batchId) {
      const byBatch = merged.findIndex((b) => b.batchId && b.batchId === item.batchId);
      if (byBatch !== -1) return byBatch;
    }
    const key = normalizeBeanKey(item);
    const byKey = merged.findIndex((b) => normalizeBeanKey(b) === key);
    if (byKey !== -1) return byKey;

    const itemName = (item.name || "").toLowerCase().trim();
    const itemRoaster = (item.roaster || "").toLowerCase().trim();
    if (!itemName) return -1;

    return merged.findIndex((b) => {
      if ((b.name || "").toLowerCase().trim() !== itemName) return false;
      if ((b.roaster || "").toLowerCase().trim() !== itemRoaster) return false;
      return (
        b.weightTracked !== true ||
        !BACKUP_UUID_REGEX.test(b.id) ||
        item.weightTracked !== true ||
        !BACKUP_UUID_REGEX.test(item.id)
      );
    });
  };

  for (const item of incoming) {
    const idx = findExistingIndex(item);
    if (idx === -1) {
      merged.push(item);
    } else {
      const existing = merged[idx];
      const existingTs = Date.parse(existing.updatedAt || "") || 0;
      const incomingTs = Date.parse(item.updatedAt || "") || 0;
      const isPoisonedUnweightedDefault =
        item.weightTracked === false &&
        existing.weightTracked !== true &&
        existing.totalGrams === 250 &&
        existing.remainingGrams === 250;
      const isExistingUnmodifiedPhantom =
        existing.weightTracked !== true &&
        existing.totalGrams === 250 &&
        existing.remainingGrams === 250;
      const isSyntheticBatchlessDefault =
        !item.batchId &&
        item.totalGrams === 250 &&
        item.remainingGrams === 250 &&
        existing.remainingGrams < existing.totalGrams;
      const keepExistingWeights =
        !isPoisonedUnweightedDefault &&
        !(isExistingUnmodifiedPhantom && item.weightTracked === true) &&
        (existingTs > incomingTs || isSyntheticBatchlessDefault);
      const latestUpdatedAt =
        existingTs > incomingTs
          ? existing.updatedAt
          : item.updatedAt || existing.updatedAt;

      const mergeBatchLists = (
        base: BeanBatchSummary[] | undefined,
        extra: BeanBatchSummary[] | undefined
      ): BeanBatchSummary[] | undefined => {
        if (!base?.length && !extra?.length) return undefined;
        const byId = new Map<string, BeanBatchSummary>();
        for (const b of extra || []) {
          if (b?.id) byId.set(b.id, b);
        }
        for (const b of base || []) {
          if (b?.id) byId.set(b.id, b);
        }
        const combined = Array.from(byId.values());
        const hasRealBatch = combined.some((b) => !b.id.startsWith("local-batch-"));
        return hasRealBatch
          ? combined.filter((b) => !b.id.startsWith("local-batch-"))
          : combined;
      };

      const mergedBatches = keepExistingWeights
        ? mergeBatchLists(existing.batches, item.batches)
        : mergeBatchLists(item.batches, existing.batches);

      const mergedShotCount =
        typeof existing.lifetimeShotCount === "number" || typeof item.lifetimeShotCount === "number"
          ? Math.max(existing.lifetimeShotCount ?? 0, item.lifetimeShotCount ?? 0)
          : undefined;
      const mergedConsumedGrams =
        typeof existing.lifetimeConsumedGrams === "number" || typeof item.lifetimeConsumedGrams === "number"
          ? Math.max(existing.lifetimeConsumedGrams ?? 0, item.lifetimeConsumedGrams ?? 0)
          : undefined;

      const resolvedId =
        item.id && BACKUP_UUID_REGEX.test(item.id) && !BACKUP_UUID_REGEX.test(existing.id)
          ? item.id
          : existing.id;

      const winningFrozen = keepExistingWeights
        ? existing.isFrozen ?? item.isFrozen
        : item.isFrozen ?? existing.isFrozen;
      const winningFrozenDate = winningFrozen
        ? keepExistingWeights
          ? existing.frozenDate || item.frozenDate
          : item.frozenDate || existing.frozenDate
        : undefined;
      const winningThawedDate = !winningFrozen
        ? keepExistingWeights
          ? existing.thawedDate || item.thawedDate
          : item.thawedDate || existing.thawedDate
        : undefined;

      merged[idx] = {
        ...existing,
        id: resolvedId,
        name: keepExistingWeights ? existing.name : item.name || existing.name,
        roaster: keepExistingWeights ? existing.roaster : item.roaster || existing.roaster,
        countryOfOrigin: keepExistingWeights
          ? existing.countryOfOrigin
          : item.countryOfOrigin || existing.countryOfOrigin,
        region: keepExistingWeights ? existing.region : item.region ?? existing.region,
        farm: keepExistingWeights ? existing.farm : item.farm ?? existing.farm,
        process: keepExistingWeights ? existing.process : item.process || existing.process,
        varietal: keepExistingWeights ? existing.varietal : item.varietal || existing.varietal,
        altitude: keepExistingWeights ? existing.altitude : item.altitude ?? existing.altitude,
        cropYear: keepExistingWeights ? existing.cropYear : item.cropYear ?? existing.cropYear,
        roastDate: keepExistingWeights ? existing.roastDate : item.roastDate || existing.roastDate,
        roastProfile: keepExistingWeights
          ? existing.roastProfile
          : item.roastProfile || existing.roastProfile,
        baristaNotes: keepExistingWeights
          ? existing.baristaNotes
          : item.baristaNotes ?? existing.baristaNotes,
        archived: keepExistingWeights ? existing.archived : item.archived ?? existing.archived,
        batchId: keepExistingWeights
          ? existing.batchId ?? item.batchId
          : item.batchId ?? existing.batchId,
        ...(mergedBatches ? { batches: mergedBatches } : {}),
        scaScore: keepExistingWeights
          ? existing.scaScore ?? item.scaScore
          : item.scaScore ?? existing.scaScore,
        weightTracked: isPoisonedUnweightedDefault
          ? false
          : keepExistingWeights
          ? existing.weightTracked ?? item.weightTracked
          : item.weightTracked ?? existing.weightTracked,
        totalGrams: keepExistingWeights
          ? existing.totalGrams
          : item.totalGrams ?? existing.totalGrams,
        remainingGrams: keepExistingWeights
          ? existing.remainingGrams
          : item.remainingGrams ?? existing.remainingGrams,
        singleDosePortions: keepExistingWeights
          ? existing.singleDosePortions !== undefined
            ? existing.singleDosePortions
            : item.singleDosePortions
          : item.singleDosePortions !== undefined
          ? item.singleDosePortions
          : existing.singleDosePortions,
        ...(mergedShotCount !== undefined ? { lifetimeShotCount: mergedShotCount } : {}),
        ...(mergedConsumedGrams !== undefined ? { lifetimeConsumedGrams: mergedConsumedGrams } : {}),
        isFrozen: Boolean(winningFrozen),
        frozenDate: winningFrozenDate,
        thawedDate: winningThawedDate,
        freezerId: winningFrozen
          ? keepExistingWeights
            ? existing.freezerId ?? item.freezerId
            : item.freezerId ?? existing.freezerId
          : undefined,
        freezerName: winningFrozen
          ? keepExistingWeights
            ? existing.freezerName ?? item.freezerName
            : item.freezerName ?? existing.freezerName
          : undefined,
        freezerTempC: winningFrozen
          ? keepExistingWeights
            ? existing.freezerTempC ?? item.freezerTempC
            : item.freezerTempC ?? existing.freezerTempC
          : undefined,
        tastingNotes: Array.from(new Set([...(existing.tastingNotes || []), ...(item.tastingNotes || [])])),
        updatedAt: latestUpdatedAt,
      };
    }
  }

  return deduplicateBeans(merged);
}

export function isCompactBackupEnvelope(envelope: Partial<PantaRheiBackupEnvelope> | null | undefined): boolean {
  if (!envelope) return false;
  if (envelope.compactTelemetry) return true;
  const shots = envelope.data?.shots;
  return Array.isArray(shots) && shots.length > 0 && shots.every((s) => !s?.telemetry || s.telemetry.length === 0);
}

export function mergeShots(
  current: ShotRecord[],
  incoming: ShotRecord[],
  strategy: ImportStrategy,
  options?: { preserveExistingTelemetry?: boolean }
): ShotRecord[] {
  if (strategy === "replace_all") {
    if (!options?.preserveExistingTelemetry) {
      return [...incoming];
    }
    const existingCurveById = new Map<string, ShotRecord["telemetry"]>();
    const existingCurveByKey = new Map<string, ShotRecord["telemetry"]>();
    for (const s of current) {
      if (Array.isArray(s?.telemetry) && s.telemetry.length > 0) {
        if (s.id) existingCurveById.set(s.id, s.telemetry);
        existingCurveByKey.set(normalizeShotKey(s), s.telemetry);
      }
    }
    return incoming.map((item) => {
      if (Array.isArray(item.telemetry) && item.telemetry.length > 0) {
        return item;
      }
      const preserved =
        (item.id ? existingCurveById.get(item.id) : undefined) ??
        existingCurveByKey.get(normalizeShotKey(item));
      return preserved ? { ...item, telemetry: preserved } : item;
    });
  }

  const existingKeys = new Set<string>();
  for (const s of current) {
    existingKeys.add(normalizeShotKey(s));
    if (s.id) existingKeys.add(s.id);
  }

  const merged = [...current];
  const byIdIndex = new Map<string, number>();
  const byKeyIndex = new Map<string, number>();
  merged.forEach((s, idx) => {
    if (s.id) byIdIndex.set(s.id, idx);
    byKeyIndex.set(normalizeShotKey(s), idx);
  });

  for (const item of incoming) {
    const key = normalizeShotKey(item);
    const existingIdx =
      (item.id ? byIdIndex.get(item.id) : undefined) ?? byKeyIndex.get(key);
    if (existingIdx !== undefined) {
      const existing = merged[existingIdx];
      const shouldBackfillTelemetry =
        (!existing.telemetry || existing.telemetry.length === 0) &&
        Array.isArray(item.telemetry) &&
        item.telemetry.length > 0;
      merged[existingIdx] = {
        ...existing,
        ...(shouldBackfillTelemetry ? { telemetry: item.telemetry } : {}),
        rating: item.rating > 0 ? item.rating : existing.rating,
        tds: item.tds !== undefined && item.tds > 0 ? item.tds : existing.tds,
        ey: item.ey !== undefined && item.ey > 0 ? item.ey : existing.ey,
        tags: item.tags && item.tags.length > 0 ? item.tags : existing.tags,
        baristaNotes: item.baristaNotes || existing.baristaNotes,
      };
      continue;
    }
    if (!existingKeys.has(key) && (!item.id || !existingKeys.has(item.id))) {
      merged.push(item);
      existingKeys.add(key);
      byKeyIndex.set(key, merged.length - 1);
      if (item.id) {
        existingKeys.add(item.id);
        byIdIndex.set(item.id, merged.length - 1);
      }
    }
  }

  // Sort newest first
  merged.sort((a, b) => b.timestamp - a.timestamp);
  return merged;
}

// -------------------------------------------------------------
// Preview Backup Import
// -------------------------------------------------------------

export function previewBackupImport(
  envelope: PantaRheiBackupEnvelope,
  current: {
    profiles: ProfileItem[];
    beans: PantaBean[];
    shots: ShotRecord[];
  }
): ImportPreviewResult {
  if (envelope.format !== "pantarhei_backup" || !envelope.version) {
    return {
      isValid: false,
      error: "Invalid file format. File is not a valid PantaRhei backup JSON.",
      type: "settings",
      createdAt: "",
      profilesDiff: { incomingCount: 0, newCount: 0, existingCount: 0 },
      beansDiff: { incomingCount: 0, newCount: 0, existingCount: 0 },
      shotsDiff: { incomingCount: 0, newCount: 0, duplicateCount: 0 },
      hasSettings: false,
    };
  }

  const incomingProfiles = envelope.data?.profiles || [];
  const incomingBeans = envelope.data?.beans || [];
  const incomingShots = envelope.data?.shots || [];

  // Profiles analysis
  const currentProfileKeys = new Set(current.profiles.map(normalizeProfileKey));
  let newProfiles = 0;
  let existingProfiles = 0;
  for (const p of incomingProfiles) {
    if (currentProfileKeys.has(normalizeProfileKey(p))) {
      existingProfiles++;
    } else {
      newProfiles++;
    }
  }

  // Beans analysis
  const currentBeanKeys = new Set(current.beans.map(normalizeBeanKey));
  let newBeans = 0;
  let existingBeans = 0;
  for (const b of incomingBeans) {
    if (currentBeanKeys.has(normalizeBeanKey(b))) {
      existingBeans++;
    } else {
      newBeans++;
    }
  }

  // Shots analysis
  const currentShotKeys = new Set<string>();
  for (const s of current.shots) {
    currentShotKeys.add(normalizeShotKey(s));
    if (s.id) currentShotKeys.add(s.id);
  }

  let newShots = 0;
  let duplicateShots = 0;
  for (const s of incomingShots) {
    if (currentShotKeys.has(normalizeShotKey(s)) || (s.id && currentShotKeys.has(s.id))) {
      duplicateShots++;
    } else {
      newShots++;
    }
  }

  return {
    isValid: true,
    type: envelope.type,
    createdAt: envelope.createdAt,
    isCompact: isCompactBackupEnvelope(envelope),
    sourceMachine: envelope.sourceMachine?.model
      ? `${envelope.sourceMachine.model} (${envelope.sourceMachine.serialNumber || "No S/N"})`
      : undefined,
    profilesDiff: {
      incomingCount: incomingProfiles.length,
      newCount: newProfiles,
      existingCount: existingProfiles,
    },
    beansDiff: {
      incomingCount: incomingBeans.length,
      newCount: newBeans,
      existingCount: existingBeans,
    },
    shotsDiff: {
      incomingCount: incomingShots.length,
      newCount: newShots,
      duplicateCount: duplicateShots,
    },
    hasSettings: Boolean(envelope.settings),
  };
}

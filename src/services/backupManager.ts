/**
 * PantaRhei Backup Manager Service
 *
 * Handles creation, downloading, auto-backups, network peer transfers,
 * and executing imports with intelligent deduplication.
 */

import { APP_VERSION } from "../utils/appVersion.ts";
import type {
  BackupType,
  PantaRheiSettingsPayload,
  PantaRheiBackupEnvelope,
  ImportStrategy,
  ImportExecutionResult,
} from "../types/backup.ts";
import {
  isCompactBackupEnvelope,
  mergeProfiles,
  mergeBeans,
  mergeShots,
  sanitizeBackupSettings,
} from "../types/backup.ts";
import type { EquipmentInventory, ActiveEquipmentSelection } from "../types/equipment.ts";
import type { MachineMaintenanceConfig } from "../types/maintenance.ts";
import type { AppTheme } from "../utils/themePalette.ts";
import type { PngCardConfig } from "../types/pngCardConfig.ts";
import type { DrinkCombo, DrinkWorkflow, SteamTimerPreset } from "../types/drinkWorkflow.ts";
import type { SoundPreferences } from "./soundEngine.ts";
import type { PinnedReferenceRegistry, ReferenceAlertConfig } from "../utils/referenceEnvelope.ts";
import type { BarDisplayPrefs } from "../utils/barAudioAndDisplay.ts";
import type { StopPredictionStore } from "../utils/stopPrediction.ts";
import type { BaristaAccount, BaristaStartupPolicy } from "../types/barista.ts";
import type { CafeHeaderConfig } from "../types/header.ts";
import type { ScreensaverConfig } from "../types/screensaver.ts";
import type {
  CoffeeTabConfig,
  SteamTabConfig,
  WaterTabConfig,
  MaintenanceTabConfig,
} from "../types/cockpitTabs.ts";
import type { ProfileItem } from "../types/profile.ts";
import type { PantaBean } from "../types/bean.ts";
import type { ShotRecord } from "../types/shot.ts";
import { saveShotHistoryToStorage } from "../types/shot.ts";
import { scrubBaristasForBackup } from "../types/barista.ts";
import { anonymizeCustomerForBackup, type CustomerProfile } from "../types/customer.ts";
import { createTimeoutSignal } from "../utils/timeoutSignal.ts";

export const AUTO_BACKUPS_STORAGE_KEY = "pantarhei_auto_backups_list";
const MAX_AUTO_BACKUPS = 5;

export interface AutoBackupEntry {
  id: string;
  createdAt: string;
  type: BackupType;
  itemCounts: {
    profiles: number;
    beans: number;
    shots: number;
  };
  envelope: PantaRheiBackupEnvelope;
}

export function assembleBackupSettingsPayload(params: {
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
  scaleConfig?: {
    autoTareShot: boolean;
    autoTareCup: boolean;
  };
  deviceConfig: {
    host: string;
    port: number;
    dontShowStartupModal: boolean;
  };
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
  visualizerConfig?: Record<string, any>;
  dyeConfig?: Record<string, any>;
}): PantaRheiSettingsPayload {
  return sanitizeBackupSettings({
    theme: params.theme,
    pngCardConfig: params.pngCardConfig,
    headerConfig: params.headerConfig,
    clockPaletteId: params.clockPaletteId,
    fluidEnabled: params.fluidEnabled,
    screensaverConfig: params.screensaverConfig,
    cockpitConfigs: params.cockpitConfigs,
    scaleConfig: params.scaleConfig || { autoTareShot: true, autoTareCup: false },
    deviceConfig: params.deviceConfig,
    equipmentInventory: params.equipmentInventory,
    activeEquipment: params.activeEquipment,
    machineMaintenanceConfig: params.machineMaintenanceConfig,
    ...(params.baristaStartupPolicy ? { baristaStartupPolicy: params.baristaStartupPolicy } : {}),
    ...(params.drinkWorkflows ? { drinkWorkflows: params.drinkWorkflows } : {}),
    ...(params.steamTimerPresets ? { steamTimerPresets: params.steamTimerPresets } : {}),
    ...(params.drinkCombos ? { drinkCombos: params.drinkCombos } : {}),
    ...(params.soundPrefs ? { soundPrefs: params.soundPrefs } : {}),
    ...(params.refAlertConfig ? { refAlertConfig: params.refAlertConfig } : {}),
    ...(params.pinnedRefRegistry ? { pinnedRefRegistry: params.pinnedRefRegistry } : {}),
    ...(params.barDisplayPrefs ? { barDisplayPrefs: params.barDisplayPrefs } : {}),
    ...(params.stopPredictionStore ? { stopPredictionStore: params.stopPredictionStore } : {}),
    pluginSettings: {
      ...(params.visualizerConfig
        ? { visualizer: { ...params.visualizerConfig, userToken: "" } }
        : {}),
      ...(params.dyeConfig ? { dye2: params.dyeConfig } : {}),
    },
  });
}

/**
 * Creates a structured settings-only or full backup envelope
 */
export function buildBackupEnvelope(params: {
  type: BackupType;
  settings: PantaRheiSettingsPayload;
  profiles?: ProfileItem[];
  beans?: PantaBean[];
  shots?: ShotRecord[];
  baristas?: BaristaAccount[];
  customers?: CustomerProfile[];
  anonymizeCustomerPhones?: boolean;
  sourceMachine?: {
    model?: string;
    serialNumber?: string;
    firmwareVersion?: string;
  };
}): PantaRheiBackupEnvelope {
  const now = new Date();
  const timestampSlug = now.toISOString().replace(/[:.]/g, "-");

  const envelope: PantaRheiBackupEnvelope = {
    format: "pantarhei_backup",
    version: 1,
    id: `backup-${timestampSlug}`,
    type: params.type,
    createdAt: now.toISOString(),
    appVersion: APP_VERSION,
    sourceMachine: params.sourceMachine,
    settings: sanitizeBackupSettings(params.settings),
  };

  if (params.type === "full") {
    const safeCustomers = params.customers
      ? params.anonymizeCustomerPhones
        ? params.customers.map(anonymizeCustomerForBackup)
        : params.customers
      : undefined;

    envelope.data = {
      profiles: params.profiles || [],
      beans: params.beans || [],
      shots: params.shots || [],
      ...(params.baristas ? { baristas: scrubBaristasForBackup(params.baristas) } : {}),
      ...(safeCustomers ? { customers: safeCustomers } : {}),
    };
  }

  return envelope;
}

/**
 * Generates and triggers browser download of backup file
 */
export function downloadBackupFile(envelope: PantaRheiBackupEnvelope): void {
  const dateStr = envelope.createdAt.slice(0, 10);
  const filename = `pantarhei_${envelope.type}_backup_${dateStr}_${envelope.id.slice(-6)}.json`;
  const json = JSON.stringify(envelope, null, 2);
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);

  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Pushes backup payload to another DE1 tablet or Decaid device on the local network
 */
export async function pushBackupToNetworkDevice(
  targetHost: string,
  targetPort: number,
  envelope: PantaRheiBackupEnvelope
): Promise<{ success: boolean; message: string }> {
  const endpoint = `http://${targetHost}:${targetPort}/api/v1/store/pantarhei/network_backup_inbox`;

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(envelope),
      signal: createTimeoutSignal(6000),
    });

    if (res.ok) {
      return {
        success: true,
        message: `Successfully transferred backup to ${targetHost}:${targetPort}`,
      };
    } else {
      return {
        success: false,
        message: `Device replied with HTTP status ${res.status}: ${res.statusText}`,
      };
    }
  } catch (err: any) {
    return {
      success: false,
      message: `Failed to reach target device at ${targetHost}:${targetPort}. Verify IP and ensure Decaid is active on target.`,
    };
  }
}

/**
 * Saves rolling auto-backup in local storage
 */
export function saveAutoBackup(envelope: PantaRheiBackupEnvelope): void {
  if (typeof window === "undefined") return;

  try {
    const existing = getAutoBackups();
    // Strip heavy shot telemetry curves so rolling auto-backups fit cleanly inside localStorage quota
    const compactEnvelope: PantaRheiBackupEnvelope = {
      ...envelope,
      compactTelemetry: true,
      settings: sanitizeBackupSettings(envelope.settings),
      ...(envelope.data
        ? {
            data: {
              ...envelope.data,
              shots: Array.isArray(envelope.data.shots)
                ? envelope.data.shots.map((s) => ({ ...s, telemetry: [] }))
                : [],
            },
          }
        : {}),
    };
    const entry: AutoBackupEntry = {
      id: compactEnvelope.id,
      createdAt: compactEnvelope.createdAt,
      type: compactEnvelope.type,
      itemCounts: {
        profiles: compactEnvelope.data?.profiles?.length || 0,
        beans: compactEnvelope.data?.beans?.length || 0,
        shots: compactEnvelope.data?.shots?.length || 0,
      },
      envelope: compactEnvelope,
    };

    const updated = [entry, ...existing.filter((e) => e.id !== entry.id)].slice(0, MAX_AUTO_BACKUPS);
    const tryPersist = (list: AutoBackupEntry[]): boolean => {
      try {
        localStorage.setItem(AUTO_BACKUPS_STORAGE_KEY, JSON.stringify(list));
        return true;
      } catch {
        return false;
      }
    };
    if (!tryPersist(updated)) {
      for (const maxKeep of [3, 1]) {
        if (updated.length >= maxKeep && tryPersist(updated.slice(0, maxKeep))) return;
      }
      console.warn("[PantaRhei] Auto-backup skipped: storage quota exceeded even after pruning.");
    }
  } catch (err) {
    console.warn("[PantaRhei] Auto-backup failed:", err);
  }
}

/**
 * Retrieves rolling auto-backups
 */
export function getAutoBackups(): AutoBackupEntry[] {
  if (typeof window === "undefined") return [];

  try {
    const raw = localStorage.getItem(AUTO_BACKUPS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}

  return [];
}

/**
 * Executes the backup restore/import with specified strategy
 */
export function executeBackupImport(
  envelope: PantaRheiBackupEnvelope,
  current: {
    profiles: ProfileItem[];
    beans: PantaBean[];
    shots: ShotRecord[];
    baristas?: BaristaAccount[];
    customers?: CustomerProfile[];
  },
  strategy: ImportStrategy
): ImportExecutionResult {
  if (envelope.format !== "pantarhei_backup") {
    return {
      success: false,
      message: "Invalid backup format.",
      importedProfiles: current.profiles,
      importedBeans: current.beans,
      importedShots: current.shots,
    };
  }

  if (envelope.type === "settings" || !envelope.data) {
    return {
      success: true,
      message: "Settings restored cleanly without modifying existing profiles, beans, or shots.",
      importedProfiles: [...current.profiles],
      importedBeans: [...current.beans],
      importedShots: [...current.shots],
      ...(current.baristas ? { importedBaristas: [...current.baristas] } : {}),
      ...(current.customers ? { importedCustomers: [...current.customers] } : {}),
      restoredSettings: envelope.settings,
    };
  }

  const hasProfiles = Array.isArray(envelope.data.profiles);
  const hasBeans = Array.isArray(envelope.data.beans);
  const hasShots = Array.isArray(envelope.data.shots);
  const isCompact = isCompactBackupEnvelope(envelope);

  const mergedProfiles = hasProfiles
    ? mergeProfiles(current.profiles, envelope.data.profiles, strategy)
    : [...current.profiles];
  const mergedBeans = hasBeans
    ? mergeBeans(current.beans, envelope.data.beans, strategy)
    : [...current.beans];
  const mergedShots = hasShots
    ? mergeShots(current.shots, envelope.data.shots, strategy, {
        preserveExistingTelemetry: isCompact,
      })
    : [...current.shots];

  const toEpochMs = (ts: unknown): number => {
    if (typeof ts === "number" && Number.isFinite(ts)) return ts;
    if (typeof ts === "string" && ts.trim()) {
      const parsed = Date.parse(ts);
      return Number.isFinite(parsed) ? parsed : 0;
    }
    return 0;
  };

  const mergeBaristas = (
    cur: BaristaAccount[] = [],
    inc: BaristaAccount[] = []
  ): BaristaAccount[] => {
    if (strategy === "replace_all") {
      const curById = new Map(cur.map((b) => [b.id, b]));
      return inc.map((b) => {
        const prev = curById.get(b.id);
        return {
          ...b,
          ...(!b.pinHash && prev?.pinHash ? { pinHash: prev.pinHash } : {}),
        };
      });
    }
    const map = new Map<string, BaristaAccount>();
    for (const item of cur) if (item?.id) map.set(item.id, item);
    for (const item of inc) {
      if (!item?.id) continue;
      const existing = map.get(item.id);
      if (!existing) {
        map.set(item.id, item);
      } else {
        const preferInc = toEpochMs(item.updatedAt) >= toEpochMs(existing.updatedAt);
        const primary = preferInc ? item : existing;
        const secondary = preferInc ? existing : item;
        map.set(item.id, {
          ...primary,
          ...(!primary.pinHash && secondary.pinHash ? { pinHash: secondary.pinHash } : {}),
          ...(!primary.personId && secondary.personId ? { personId: secondary.personId } : {}),
          avatar: primary.avatar || secondary.avatar,
        });
      }
    }
    return Array.from(map.values());
  };

  const mergeCustomers = (
    cur: CustomerProfile[] = [],
    inc: CustomerProfile[] = []
  ): CustomerProfile[] => {
    if (strategy === "replace_all") {
      const curById = new Map(cur.map((c) => [c.id, c]));
      return inc.map((c) => {
        const prev = curById.get(c.id);
        if (!prev) return c;
        return {
          ...c,
          phone: c.phone || prev.phone,
          phoneDigits: c.phoneDigits || prev.phoneDigits,
        };
      });
    }
    const map = new Map<string, CustomerProfile>();
    for (const item of cur) if (item?.id) map.set(item.id, item);
    for (const item of inc) {
      if (!item?.id) continue;
      const existing = map.get(item.id);
      if (!existing) {
        map.set(item.id, item);
      } else {
        const preferInc = toEpochMs(item.updatedAt) >= toEpochMs(existing.updatedAt);
        const primary = preferInc ? item : existing;
        const secondary = preferInc ? existing : item;
        const firstCandidates = [existing.firstDrinkAt, item.firstDrinkAt].filter(
          (v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0
        );
        const lastCandidates = [existing.lastServedAt, item.lastServedAt].filter(
          (v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0
        );
        const orderA = existing.lastOrderSummary;
        const orderB = item.lastOrderSummary;
        const latestOrder =
          orderA && orderB
            ? (orderB.timestamp || 0) >= (orderA.timestamp || 0)
              ? orderB
              : orderA
            : orderB || orderA;

        map.set(item.id, {
          ...primary,
          phone: primary.phone || secondary.phone,
          phoneDigits: primary.phoneDigits || secondary.phoneDigits,
          ...(!primary.personId && secondary.personId ? { personId: secondary.personId } : {}),
          totalDrinksServed: Math.max(
            existing.totalDrinksServed || 0,
            item.totalDrinksServed || 0
          ),
          ...(firstCandidates.length > 0 ? { firstDrinkAt: Math.min(...firstCandidates) } : {}),
          ...(lastCandidates.length > 0 ? { lastServedAt: Math.max(...lastCandidates) } : {}),
          ...(latestOrder ? { lastOrderSummary: latestOrder } : {}),
          favoriteShotIds: Array.from(
            new Set([...(existing.favoriteShotIds || []), ...(item.favoriteShotIds || [])])
          ),
          preferredBeanIds: Array.from(
            new Set([...(existing.preferredBeanIds || []), ...(item.preferredBeanIds || [])])
          ),
          preferredProfileIds: Array.from(
            new Set([...(existing.preferredProfileIds || []), ...(item.preferredProfileIds || [])])
          ),
          preferredTerroirTags: Array.from(
            new Set([...(existing.preferredTerroirTags || []), ...(item.preferredTerroirTags || [])])
          ),
          companionDeviceIds: Array.from(
            new Set([...(existing.companionDeviceIds || []), ...(item.companionDeviceIds || [])])
          ),
        });
      }
    }
    return Array.from(map.values());
  };

  const importedBaristas = Array.isArray(envelope.data.baristas)
    ? mergeBaristas(current.baristas, envelope.data.baristas)
    : current.baristas;
  const importedCustomers = Array.isArray(envelope.data.customers)
    ? mergeCustomers(current.customers, envelope.data.customers)
    : current.customers;

  // Persist updated shot history to storage and fail cleanly on quota errors
  const saveRes = saveShotHistoryToStorage(mergedShots);
  if (!saveRes.ok) {
    return {
      success: false,
      message: `Restore failed: unable to save shot history (${saveRes.error || "storage quota exceeded"}). Existing history was preserved.`,
      importedProfiles: [...current.profiles],
      importedBeans: [...current.beans],
      importedShots: [...current.shots],
    };
  }

  const newProfilesAdded = mergedProfiles.length - current.profiles.length;
  const newBeansAdded = mergedBeans.length - current.beans.length;
  const newShotsAdded = mergedShots.length - current.shots.length;

  const summary = strategy === "replace_all"
    ? `Clean restore completed: Restored ${mergedProfiles.length} profiles, ${mergedBeans.length} coffees, and ${mergedShots.length} shots.`
    : `Deduplication merge completed: Added ${newProfilesAdded > 0 ? newProfilesAdded : 0} new profiles, ${newBeansAdded > 0 ? newBeansAdded : 0} new coffees, and ${newShotsAdded > 0 ? newShotsAdded : 0} new shots without creating duplicates.`;

  return {
    success: true,
    message: summary,
    importedProfiles: mergedProfiles,
    importedBeans: mergedBeans,
    importedShots: mergedShots,
    ...(importedBaristas ? { importedBaristas } : {}),
    ...(importedCustomers ? { importedCustomers } : {}),
    restoredSettings: envelope.settings,
  };
}

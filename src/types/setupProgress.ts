/**
 * PantaRhei Initial Setup Progress & Attention Indicators
 *
 * Tracks whether the user has completed initial configuration for:
 * - Gear & Prep catalog / active equipment selection
 * - Machine Maintenance triggers (group head cleaning & descale intervals)
 *
 * Baristas and Customers derive directly from live account counts (0 = unconfigured).
 */

import {
  ACTIVE_EQUIPMENT_STORAGE_KEY,
  EQUIPMENT_INVENTORY_STORAGE_KEY,
} from "./equipment.ts";
import { MAINTENANCE_STORAGE_KEY } from "./maintenance.ts";

export const SETUP_PROGRESS_STORAGE_KEY = "pantarhei_initial_setup_v1";
export const SETUP_PROGRESS_STORE_KEY = "initial_setup_progress";

export interface InitialSetupProgress {
  gearConfigured: boolean;
  maintenanceConfigured: boolean;
}

export interface SetupAttentionIndicators {
  gear: boolean;
  maintenance: boolean;
  barista: boolean;
  customers: boolean;
  settings: boolean;
  any: boolean;
}

export function saveInitialSetupProgress(progress: InitialSetupProgress): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(SETUP_PROGRESS_STORAGE_KEY, JSON.stringify(progress));
  } catch {}
}

export function loadInitialSetupProgress(): InitialSetupProgress {
  if (typeof localStorage === "undefined") {
    return { gearConfigured: false, maintenanceConfigured: false };
  }
  try {
    const raw = localStorage.getItem(SETUP_PROGRESS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        gearConfigured: Boolean(parsed?.gearConfigured),
        maintenanceConfigured: Boolean(parsed?.maintenanceConfigured),
      };
    }
  } catch {}

  let gearConfigured = false;
  let maintenanceConfigured = false;
  try {
    gearConfigured = Boolean(
      localStorage.getItem(EQUIPMENT_INVENTORY_STORAGE_KEY) ||
        localStorage.getItem(ACTIVE_EQUIPMENT_STORAGE_KEY)
    );
    maintenanceConfigured = Boolean(localStorage.getItem(MAINTENANCE_STORAGE_KEY));
  } catch {}

  const baseline: InitialSetupProgress = {
    gearConfigured,
    maintenanceConfigured,
  };
  saveInitialSetupProgress(baseline);
  return baseline;
}

export function mergeInitialSetupProgress(
  local: InitialSetupProgress,
  remote?: Partial<InitialSetupProgress> | null
): InitialSetupProgress {
  return {
    gearConfigured: Boolean(local.gearConfigured || remote?.gearConfigured),
    maintenanceConfigured: Boolean(
      local.maintenanceConfigured || remote?.maintenanceConfigured
    ),
  };
}

export function computeSetupAttentionIndicators(params: {
  progress: InitialSetupProgress;
  baristasCount: number;
  customersCount: number;
}): SetupAttentionIndicators {
  const gear = !params.progress.gearConfigured;
  const maintenance = !params.progress.maintenanceConfigured;
  const barista = params.baristasCount === 0;
  const customers = params.customersCount === 0;
  const settings = gear || maintenance;
  return {
    gear,
    maintenance,
    barista,
    customers,
    settings,
    any: gear || maintenance || barista || customers,
  };
}

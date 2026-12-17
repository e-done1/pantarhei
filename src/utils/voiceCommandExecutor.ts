/**
 * Voice Command Batch Snapshot, Before->After Diff & Atomic Rollback Helpers
 *
 * Ensures every phone voice command applied to the tablet can be verified or
 * rolled back in 1 tap — restoring both tablet UI state and DE1 hardware workflow.
 */

import type { CockpitTabId, SteamTabConfig, WaterTabConfig } from "../types/cockpitTabs.ts";
import type { ActiveDrinkRun } from "../types/drinkWorkflow.ts";
import type { AppTheme } from "./themePalette.ts";
import type { SimplicityPresetSlots } from "../types/presets.ts";
import type { ActiveEquipmentSelection } from "../types/equipment.ts";
import type { GrindMemoryEntry } from "../services/grindersService.ts";

export interface CockpitRollbackSnapshot {
  activeBeanId?: string;
  activeBeanName?: string;
  activeProfileId?: string;
  activeProfileTitle?: string;
  dose: number;
  targetYield: number;
  grindSetting: string;
  activeBaristaId: string | null;
  activeBaristaName?: string;
  activeCustomerId: string | null;
  activeCustomerName?: string;
  leftPaneMode: "manual" | "drink";
  activeTab: CockpitTabId;
  activeDrinkRun: ActiveDrinkRun | null;
  steamConfig: SteamTabConfig;
  waterConfig: WaterTabConfig;
  mainPaneView: "graph" | "beans" | "profiles" | "equipment" | "history";
  theme?: AppTheme;
  isSimplicityMode?: boolean;
  simplicityPresets?: SimplicityPresetSlots;
  activeEquipment?: ActiveEquipmentSelection;
  grindMemory?: GrindMemoryEntry[];
}

export interface VoiceChangeDiffItem {
  field: string;
  before: string;
  after: string;
}

export interface VoiceBatchTransaction {
  txId: string;
  createdAt: number;
  interpretedText: string;
  snapshot: CockpitRollbackSnapshot;
  diffs: VoiceChangeDiffItem[];
}

export function computeVoiceDiffs(
  before: CockpitRollbackSnapshot,
  after: CockpitRollbackSnapshot
): VoiceChangeDiffItem[] {
  const diffs: VoiceChangeDiffItem[] = [];

  if (before.activeBaristaId !== after.activeBaristaId) {
    diffs.push({
      field: "Barista",
      before: before.activeBaristaName || "None",
      after: after.activeBaristaName || "None",
    });
  }

  if (before.activeCustomerId !== after.activeCustomerId) {
    diffs.push({
      field: "Customer",
      before: before.activeCustomerName || "Walk-in",
      after: after.activeCustomerName || "Walk-in",
    });
  }

  if (before.activeBeanId !== after.activeBeanId) {
    diffs.push({
      field: "Coffee Bean",
      before: before.activeBeanName || "None",
      after: after.activeBeanName || "None",
    });
  }

  if (before.activeProfileTitle !== after.activeProfileTitle) {
    diffs.push({
      field: "Profile",
      before: before.activeProfileTitle || "None",
      after: after.activeProfileTitle || "None",
    });
  }

  if (Math.abs(before.dose - after.dose) >= 0.05) {
    diffs.push({
      field: "Dose",
      before: `${before.dose.toFixed(1)}g`,
      after: `${after.dose.toFixed(1)}g`,
    });
  }

  if (Math.abs(before.targetYield - after.targetYield) >= 0.05) {
    diffs.push({
      field: "Target Yield",
      before: `${before.targetYield.toFixed(1)}g`,
      after: `${after.targetYield.toFixed(1)}g`,
    });
  }

  if ((before.grindSetting || "") !== (after.grindSetting || "")) {
    diffs.push({
      field: "Grind",
      before: before.grindSetting || "—",
      after: after.grindSetting || "—",
    });
  }

  if (
    before.leftPaneMode !== after.leftPaneMode ||
    before.activeDrinkRun?.workflowId !== after.activeDrinkRun?.workflowId
  ) {
    diffs.push({
      field: "Beverage Mode",
      before:
        before.leftPaneMode === "drink" && before.activeDrinkRun
          ? before.activeDrinkRun.workflowName
          : "Manual",
      after:
        after.leftPaneMode === "drink" && after.activeDrinkRun
          ? `${after.activeDrinkRun.workflowName} (${after.activeDrinkRun.stages.length} steps)`
          : "Manual",
    });
  }

  if (
    before.steamConfig.activePresetId !== after.steamConfig.activePresetId ||
    before.steamConfig.temperature !== after.steamConfig.temperature ||
    before.steamConfig.durationSeconds !== after.steamConfig.durationSeconds ||
    before.steamConfig.flowRate !== after.steamConfig.flowRate ||
    (before.steamConfig.stopAtTemperature ?? 0) !== (after.steamConfig.stopAtTemperature ?? 0)
  ) {
    const beforeStop = before.steamConfig.stopAtTemperature
      ? ` @ ${before.steamConfig.stopAtTemperature}°C`
      : "";
    const afterStop = after.steamConfig.stopAtTemperature
      ? ` @ ${after.steamConfig.stopAtTemperature}°C`
      : "";
    diffs.push({
      field: "Steam",
      before: `${before.steamConfig.temperature}°C / ${before.steamConfig.durationSeconds}s / ${before.steamConfig.flowRate.toFixed(1)}ml/s${beforeStop}`,
      after: `${after.steamConfig.temperature}°C / ${after.steamConfig.durationSeconds}s / ${after.steamConfig.flowRate.toFixed(1)}ml/s${afterStop}`,
    });
  }

  if (
    before.waterConfig.volumeMl !== after.waterConfig.volumeMl ||
    before.waterConfig.temperature !== after.waterConfig.temperature ||
    before.waterConfig.flowRate !== after.waterConfig.flowRate
  ) {
    diffs.push({
      field: "Hot Water",
      before: `${before.waterConfig.volumeMl}mL @ ${before.waterConfig.temperature}°C (${before.waterConfig.flowRate.toFixed(1)}ml/s)`,
      after: `${after.waterConfig.volumeMl}mL @ ${after.waterConfig.temperature}°C (${after.waterConfig.flowRate.toFixed(1)}ml/s)`,
    });
  }

  if (before.mainPaneView !== after.mainPaneView) {
    diffs.push({
      field: "Screen",
      before: before.mainPaneView,
      after: after.mainPaneView,
    });
  }

  if (before.theme && after.theme && before.theme !== after.theme) {
    diffs.push({
      field: "Theme",
      before: before.theme,
      after: after.theme,
    });
  }

  if (
    before.isSimplicityMode !== undefined &&
    after.isSimplicityMode !== undefined &&
    before.isSimplicityMode !== after.isSimplicityMode
  ) {
    diffs.push({
      field: "Mode",
      before: before.isSimplicityMode ? "Simplicity" : "Advanced",
      after: after.isSimplicityMode ? "Simplicity" : "Advanced",
    });
  }

  return diffs;
}

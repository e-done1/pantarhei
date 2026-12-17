/**
 * Multi-Step Drink Workflows, Named Combos & Milk-Pitcher Steam Timers
 *
 * Defines guided 1-tap `Next Step` drink recipes (up to 3 stages: espresso, steam,
 * hotWater, flush) for Simplicity Presets, Drinker "Usual" recipes, and Left Pane Drink mode.
 */

export type DrinkWorkflowStageType = "espresso" | "steam" | "hotWater" | "flush";

export interface DrinkWorkflowStage {
  id: string;
  type: DrinkWorkflowStageType;
  label: string;
  /** Optional espresso overrides */
  profileId?: string;
  doseGrams?: number;
  targetYieldGrams?: number;
  /** Optional steam / timer overrides */
  steamPresetId?: string;
  steamDurationSeconds?: number;
  steamTemperature?: number;
  steamFlowRate?: number;
  stopAtTemperature?: number;
  /** Optional hot water / flush overrides */
  waterVolumeMl?: number;
  waterTemperature?: number;
  waterFlowRate?: number;
  flushDurationSeconds?: number;
  /** User prompt shown before/on this stage's Next Step button */
  prompt?: string;
}

export interface DrinkWorkflow {
  id: string;
  name: string;
  drinkStyle: string;
  subtitle?: string;
  stages: DrinkWorkflowStage[]; // 1..3 stages
  isBuiltIn?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface SteamTimerPreset {
  id: string;
  name: string;
  pitcherMl: number;
  durationSeconds: number;
  temperature: number;
  flowRate: number;
  stopAtTemperature: number;
}

export interface DrinkCombo {
  id: string;
  name: string;
  workflowId: string;
  beanId?: string;
  profileId?: string;
  dose?: number;
  targetYield?: number;
  steamPresetId?: string;
}

export interface DecaidSteamRecord {
  id: string;
  timestamp?: number | string;
  duration?: number;
  targetTemperature?: number;
  peakTemperature?: number;
  flow?: number;
  pitcherLabel?: string;
}

export type DrinkRunStageStatus = "pending" | "ready" | "running" | "completed" | "skipped";

export interface ActiveDrinkRun {
  workflowId: string;
  workflowName: string;
  stages: DrinkWorkflowStage[];
  currentStageIndex: number;
  stageStatuses: DrinkRunStageStatus[];
  startedAt: number;
  completedAt?: number;
  aborted?: boolean;
  ghcPrompt?: string;
}

export const DRINK_WORKFLOWS_STORAGE_KEY = "pantarhei_drink_workflows_v1";
export const STEAM_TIMER_PRESETS_STORAGE_KEY = "pantarhei_steam_timer_presets_v1";
export const DRINK_COMBOS_STORAGE_KEY = "pantarhei_drink_combos_v1";

export const DRINK_WORKFLOWS_STORE_KEY = "drink_workflows_v1";
export const STEAM_TIMER_PRESETS_STORE_KEY = "steam_timer_presets_v1";
export const DRINK_COMBOS_STORE_KEY = "drink_combos_v1";

export const DEFAULT_STEAM_TIMER_PRESETS: SteamTimerPreset[] = [
  {
    id: "steam-cortado-120",
    name: "120mL Cortado",
    pitcherMl: 120,
    durationSeconds: 18,
    temperature: 150,
    flowRate: 1.0,
    stopAtTemperature: 58,
  },
  {
    id: "steam-flatwhite-200",
    name: "200mL Flat White",
    pitcherMl: 200,
    durationSeconds: 26,
    temperature: 152,
    flowRate: 1.2,
    stopAtTemperature: 62,
  },
  {
    id: "steam-latte-300",
    name: "300mL Latte",
    pitcherMl: 300,
    durationSeconds: 36,
    temperature: 155,
    flowRate: 1.4,
    stopAtTemperature: 65,
  },
];

export const DEFAULT_DRINK_WORKFLOWS: DrinkWorkflow[] = [
  {
    id: "wf-flat-white",
    name: "Flat White",
    drinkStyle: "flat_white",
    subtitle: "Espresso → 200mL Textured Milk",
    isBuiltIn: true,
    stages: [
      {
        id: "fw-espresso",
        type: "espresso",
        label: "Pull Espresso",
        prompt: "Lock portafilter and start espresso.",
      },
      {
        id: "fw-steam",
        type: "steam",
        label: "Steam 200mL Milk",
        steamPresetId: "steam-flatwhite-200",
        steamDurationSeconds: 26,
        steamTemperature: 152,
        steamFlowRate: 1.2,
        stopAtTemperature: 62,
        prompt: "Swap to 200mL milk pitcher, then tap Next Step.",
      },
    ],
  },
  {
    id: "wf-americano",
    name: "Americano",
    drinkStyle: "americano",
    subtitle: "Espresso → 110mL Hot Water",
    isBuiltIn: true,
    stages: [
      {
        id: "am-espresso",
        type: "espresso",
        label: "Pull Espresso",
        prompt: "Pull base shot into warm cup.",
      },
      {
        id: "am-water",
        type: "hotWater",
        label: "110mL Hot Water",
        waterVolumeMl: 110,
        waterTemperature: 86,
        waterFlowRate: 4.5,
        prompt: "Position cup under water spout, then tap Next Step.",
      },
    ],
  },
  {
    id: "wf-cortado-clean",
    name: "Cortado + Rinse",
    drinkStyle: "cortado",
    subtitle: "Espresso → 120mL Milk → Group Rinse",
    isBuiltIn: true,
    stages: [
      {
        id: "cr-espresso",
        type: "espresso",
        label: "Pull Espresso",
        prompt: "Pull double ristretto / espresso base.",
      },
      {
        id: "cr-steam",
        type: "steam",
        label: "Steam 120mL Milk",
        steamPresetId: "steam-cortado-120",
        steamDurationSeconds: 18,
        steamTemperature: 150,
        steamFlowRate: 1.0,
        stopAtTemperature: 58,
        prompt: "Swap to 120mL cortado pitcher, then tap Next Step.",
      },
      {
        id: "cr-flush",
        type: "flush",
        label: "3s Group Rinse",
        flushDurationSeconds: 3,
        prompt: "Remove portafilter for quick group rinse.",
      },
    ],
  },
];

export function normalizeDrinkWorkflow(wf: DrinkWorkflow): DrinkWorkflow {
  const clampedStages = (Array.isArray(wf.stages) ? wf.stages : []).slice(0, 3);
  return {
    ...wf,
    stages: clampedStages,
  };
}

export function startDrinkRun(workflow: DrinkWorkflow, nowMs = Date.now()): ActiveDrinkRun {
  const safe = normalizeDrinkWorkflow(workflow);
  const statuses: DrinkRunStageStatus[] = safe.stages.map((_, i) =>
    i === 0 ? "ready" : "pending"
  );
  return {
    workflowId: safe.id,
    workflowName: safe.name,
    stages: safe.stages,
    currentStageIndex: 0,
    stageStatuses: statuses,
    startedAt: nowMs,
    ...(safe.stages.length === 0 ? { completedAt: nowMs } : {}),
  };
}

export function markStageRunning(run: ActiveDrinkRun): ActiveDrinkRun {
  if (run.aborted || run.completedAt !== undefined) return run;
  const statuses = [...run.stageStatuses];
  if (run.currentStageIndex >= 0 && run.currentStageIndex < statuses.length) {
    statuses[run.currentStageIndex] = "running";
  }
  return {
    ...run,
    stageStatuses: statuses,
    ghcPrompt: undefined,
  };
}

export function markStageFinished(run: ActiveDrinkRun, nowMs = Date.now()): ActiveDrinkRun {
  if (run.aborted || run.completedAt !== undefined) return run;
  const statuses = [...run.stageStatuses];
  if (run.currentStageIndex >= 0 && run.currentStageIndex < statuses.length) {
    statuses[run.currentStageIndex] = "completed";
  }
  const hasNext = run.currentStageIndex + 1 < run.stages.length;
  return {
    ...run,
    stageStatuses: statuses,
    ghcPrompt: undefined,
    ...(!hasNext ? { completedAt: nowMs } : {}),
  };
}

export function advanceToNextStage(run: ActiveDrinkRun, nowMs = Date.now()): ActiveDrinkRun {
  if (run.aborted || run.completedAt !== undefined) return run;
  const statuses = [...run.stageStatuses];
  const curIdx = run.currentStageIndex;
  if (curIdx >= 0 && curIdx < statuses.length && statuses[curIdx] !== "skipped") {
    statuses[curIdx] = "completed";
  }
  const nextIdx = curIdx + 1;
  if (nextIdx >= run.stages.length) {
    return {
      ...run,
      stageStatuses: statuses,
      completedAt: nowMs,
      ghcPrompt: undefined,
    };
  }
  statuses[nextIdx] = "ready";
  return {
    ...run,
    currentStageIndex: nextIdx,
    stageStatuses: statuses,
    ghcPrompt: undefined,
  };
}

export function skipCurrentStage(run: ActiveDrinkRun, nowMs = Date.now()): ActiveDrinkRun {
  if (run.aborted || run.completedAt !== undefined) return run;
  const statuses = [...run.stageStatuses];
  const curIdx = run.currentStageIndex;
  if (curIdx >= 0 && curIdx < statuses.length) {
    statuses[curIdx] = "skipped";
  }
  const nextIdx = curIdx + 1;
  if (nextIdx >= run.stages.length) {
    return {
      ...run,
      stageStatuses: statuses,
      completedAt: nowMs,
      ghcPrompt: undefined,
    };
  }
  statuses[nextIdx] = "ready";
  return {
    ...run,
    currentStageIndex: nextIdx,
    stageStatuses: statuses,
    ghcPrompt: undefined,
  };
}

export function abortDrinkRun(run: ActiveDrinkRun, nowMs = Date.now()): ActiveDrinkRun {
  return {
    ...run,
    aborted: true,
    completedAt: nowMs,
    ghcPrompt: undefined,
  };
}

export function getStageSummaryLabel(stage: DrinkWorkflowStage): string {
  switch (stage.type) {
    case "espresso":
      return stage.targetYieldGrams ? `${stage.label} (${stage.targetYieldGrams}g)` : stage.label;
    case "steam":
      return stage.steamDurationSeconds
        ? `${stage.label} (${stage.steamDurationSeconds}s · ${stage.steamTemperature ?? 150}°C)`
        : stage.label;
    case "hotWater":
      return stage.waterVolumeMl
        ? `${stage.label} (${stage.waterVolumeMl}mL · ${stage.waterTemperature ?? 86}°C)`
        : stage.label;
    case "flush":
      return stage.flushDurationSeconds
        ? `${stage.label} (${stage.flushDurationSeconds}s)`
        : stage.label;
    default:
      return stage.label;
  }
}

export function loadDrinkWorkflowsFromStorage(): DrinkWorkflow[] {
  if (typeof window === "undefined") return [...DEFAULT_DRINK_WORKFLOWS];
  try {
    const raw = localStorage.getItem(DRINK_WORKFLOWS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map(normalizeDrinkWorkflow);
      }
    }
  } catch {}
  return [...DEFAULT_DRINK_WORKFLOWS];
}

export function saveDrinkWorkflowsToStorage(workflows: DrinkWorkflow[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(
      DRINK_WORKFLOWS_STORAGE_KEY,
      JSON.stringify(workflows.map(normalizeDrinkWorkflow))
    );
  } catch {}
}

export function loadSteamTimerPresetsFromStorage(): SteamTimerPreset[] {
  if (typeof window === "undefined") return [...DEFAULT_STEAM_TIMER_PRESETS];
  try {
    const raw = localStorage.getItem(STEAM_TIMER_PRESETS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {}
  return [...DEFAULT_STEAM_TIMER_PRESETS];
}

export function saveSteamTimerPresetsToStorage(presets: SteamTimerPreset[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STEAM_TIMER_PRESETS_STORAGE_KEY, JSON.stringify(presets));
  } catch {}
}

export function loadDrinkCombosFromStorage(): DrinkCombo[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(DRINK_COMBOS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
}

export function saveDrinkCombosToStorage(combos: DrinkCombo[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(DRINK_COMBOS_STORAGE_KEY, JSON.stringify(combos));
  } catch {}
}

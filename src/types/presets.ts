// src/types/presets.ts

export const SIMPLICITY_MODE_STORAGE_KEY = "pantarhei_simplicity_mode";
export const SIMPLICITY_PRESETS_STORAGE_KEY = "pantarhei_simplicity_presets";

export type PresetSlotIndex = 0 | 1 | 2 | 3;

export interface SimplicityPreset {
  slotIndex: PresetSlotIndex;
  name: string;
  beanId: string;
  beanName: string;
  beanRoaster?: string;
  profileId: string;
  profileTitle: string;
  dose: number;
  output: number;
  /** Optional linked multi-step Drink Workflow & Combo for Simplicity Mode ([D5=A]) */
  workflowId?: string;
  comboId?: string;
}

export type SimplicityPresetSlots = [
  SimplicityPreset | null,
  SimplicityPreset | null,
  SimplicityPreset | null,
  SimplicityPreset | null
];

function isLocalStorageAvailable(): boolean {
  return typeof localStorage !== "undefined";
}

export function createEmptyPresetSlots(): SimplicityPresetSlots {
  return [null, null, null, null];
}

export function loadSimplicityMode(): boolean {
  if (!isLocalStorageAvailable()) return false;
  const value = localStorage.getItem(SIMPLICITY_MODE_STORAGE_KEY);
  return value === "true";
}

export function saveSimplicityMode(enabled: boolean): void {
  if (isLocalStorageAvailable()) {
    try {
      localStorage.setItem(SIMPLICITY_MODE_STORAGE_KEY, enabled ? "true" : "false");
    } catch {}
  }
}

function normalizeDose(dose?: number): number {
  const num = typeof dose === "number" && Number.isFinite(dose) ? dose : Number(dose);
  const clamped = Math.max(5, Math.min(40, Number.isFinite(num) ? num : 18));
  return Math.round(clamped * 10) / 10;
}

function normalizeOutput(output?: number): number {
  const num = typeof output === "number" && Number.isFinite(output) ? output : Number(output);
  const clamped = Math.max(10, Math.min(200, Number.isFinite(num) ? num : 36));
  return Math.round(clamped * 10) / 10;
}

export function normalizePreset(
  raw: unknown,
  slotIndex: PresetSlotIndex
): SimplicityPreset | null {
  if (typeof raw !== "object" || raw === null) return null;

  const preset = raw as Partial<SimplicityPreset>;
  const trimmedName = typeof preset.name === "string" ? preset.name.trim() : "";
  const name = (trimmedName || `Preset ${slotIndex + 1}`).slice(0, 64);

  return {
    slotIndex,
    name,
    beanId: typeof preset.beanId === "string" ? preset.beanId : "",
    beanName: typeof preset.beanName === "string" ? preset.beanName : "",
    beanRoaster: typeof preset.beanRoaster === "string" ? preset.beanRoaster : undefined,
    profileId: typeof preset.profileId === "string" ? preset.profileId : "",
    profileTitle: typeof preset.profileTitle === "string" ? preset.profileTitle : "",
    dose: normalizeDose(preset.dose),
    output: normalizeOutput(preset.output),
    ...(typeof preset.workflowId === "string" && preset.workflowId.trim()
      ? { workflowId: preset.workflowId.trim() }
      : {}),
    ...(typeof preset.comboId === "string" && preset.comboId.trim()
      ? { comboId: preset.comboId.trim() }
      : {}),
  };
}

export function loadSimplicityPresets(): SimplicityPresetSlots {
  if (!isLocalStorageAvailable()) return createEmptyPresetSlots();

  const raw = localStorage.getItem(SIMPLICITY_PRESETS_STORAGE_KEY);
  if (!raw) return createEmptyPresetSlots();

  try {
    const presets: unknown[] = JSON.parse(raw);
    if (!Array.isArray(presets) || presets.length !== 4) return createEmptyPresetSlots();

    return [
      normalizePreset(presets[0], 0),
      normalizePreset(presets[1], 1),
      normalizePreset(presets[2], 2),
      normalizePreset(presets[3], 3),
    ];
  } catch (error) {
    console.error("Failed to parse simplicity presets:", error);
    return createEmptyPresetSlots();
  }
}

export function saveSimplicityPresets(slots: SimplicityPresetSlots): void {
  if (isLocalStorageAvailable()) {
    try {
      localStorage.setItem(SIMPLICITY_PRESETS_STORAGE_KEY, JSON.stringify(slots));
    } catch {}
  }
}

export function updatePresetSlot(
  slots: SimplicityPresetSlots,
  slotIndex: PresetSlotIndex,
  preset: Omit<SimplicityPreset, "slotIndex">
): SimplicityPresetSlots {
  const newPreset = normalizePreset({ ...preset, slotIndex }, slotIndex);
  const next: SimplicityPresetSlots = [slots[0], slots[1], slots[2], slots[3]];
  next[slotIndex] = newPreset;
  return next;
}

export function clearPresetSlot(
  slots: SimplicityPresetSlots,
  slotIndex: PresetSlotIndex
): SimplicityPresetSlots {
  const next: SimplicityPresetSlots = [slots[0], slots[1], slots[2], slots[3]];
  next[slotIndex] = null;
  return next;
}

export function formatPresetRatio(dose: number, output: number): string {
  if (Number.isFinite(dose) && Number.isFinite(output) && dose > 0 && output >= 0) {
    return `1:${(output / dose).toFixed(1)}`;
  }
  return "1:2.0";
}
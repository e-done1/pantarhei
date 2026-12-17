/**
 * PantaRhei Tablet-Only AI & Voice Configuration
 *
 * Stores the Gemini (or optional OpenAI-compatible) API key strictly on the tablet
 * and Decaid KV store (`ai_config_v1`), NEVER in phone URLs or backup files.
 */

export type AiProvider = "gemini" | "openai_compatible";
export type GeminiModelId = "gemini-2.5-flash-lite" | "gemini-2.5-flash";
export type AiVoiceInputMode = "audio_direct" | "stt_text";

export type AiToolPermissionKey =
  | "set_profile"
  | "set_bean"
  | "set_recipe"
  | "switch_barista"
  | "serve_customer"
  | "start_drink_workflow"
  | "set_steam_preset"
  | "set_water_settings"
  | "navigate_view";

export const ALL_SAFE_AI_TOOLS: AiToolPermissionKey[] = [
  "set_profile",
  "set_bean",
  "set_recipe",
  "switch_barista",
  "serve_customer",
  "start_drink_workflow",
  "set_steam_preset",
  "set_water_settings",
  "navigate_view",
];

export const AI_TOOL_LABELS: Record<AiToolPermissionKey, string> = {
  set_profile: "Switch Extraction Profile",
  set_bean: "Select Coffee Bean Bag",
  set_recipe: "Change Dose / Yield / Grind",
  switch_barista: "Switch Barista Account",
  serve_customer: "Select Drinker / Load Usual",
  start_drink_workflow: "Stage Multi-Step Drink Workflow",
  set_steam_preset: "Set Milk Pitcher / Steam Targets",
  set_water_settings: "Set Hot Water Volume / Temp",
  navigate_view: "Open Cockpit Screen / Drawer",
};

export interface AiConfig {
  enabled: boolean;
  provider: AiProvider;
  geminiApiKey: string;
  geminiModel: GeminiModelId;
  visionModel: GeminiModelId;
  customBaseUrl?: string;
  customModel?: string;
  voiceInputMode: AiVoiceInputMode;
  allowedTools: Record<AiToolPermissionKey, boolean>;
  dailyRequestLimit?: number;
  allowedBaristaIds?: string[];
  updatedAt?: number;
}

export interface ScannedBeanDraft {
  name: string;
  roaster: string;
  countryOfOrigin?: string;
  region?: string;
  farm?: string;
  altitude?: string;
  varietal?: string[];
  process?: string;
  roastDate?: string;
  roastProfile?: "Ultra-Light/Nordic" | "Light" | "Medium-Light" | "Medium" | "Dark";
  scaScore?: number;
  totalGrams?: number;
  tastingNotes?: string[];
  baristaNotes?: string;
  confidenceNote?: string;
}

export interface VoiceCommandSubjectGroup {
  subject: string;
  colorClass: string;
  items: {
    tool: AiToolPermissionKey;
    title: string;
    example: string;
  }[];
}

/**
 * Structured subject tree shown inside the Phone Companion UI so users can
 * immediately see what voice commands can configure on the tablet cockpit.
 */
export const VOICE_COMMAND_TREE: VoiceCommandSubjectGroup[] = [
  {
    subject: "Set — Coffee & Recipe",
    colorClass: "text-amber-400",
    items: [
      {
        tool: "set_profile",
        title: "Profile",
        example: "Set profile to Rao Blooming",
      },
      {
        tool: "set_bean",
        title: "Coffee Bean",
        example: "Change coffee to El Diviso",
      },
      {
        tool: "set_recipe",
        title: "Dose / Yield / Grind",
        example: "Set dose 19g, yield 42g, grind 4.2",
      },
    ],
  },
  {
    subject: "Set — Barista, Drinker & Beverage",
    colorClass: "text-emerald-400",
    items: [
      {
        tool: "serve_customer",
        title: "Customer",
        example: "Serve Maya her usual",
      },
      {
        tool: "start_drink_workflow",
        title: "Beverage Workflow",
        example: "Make an Americano for Maya",
      },
      {
        tool: "switch_barista",
        title: "Barista",
        example: "Switch barista to Idan",
      },
    ],
  },
  {
    subject: "Steam & Water",
    colorClass: "text-sky-400",
    items: [
      {
        tool: "set_steam_preset",
        title: "Steam Pitcher / Temp",
        example: "Steam preset 200mL Flat White",
      },
      {
        tool: "set_water_settings",
        title: "Hot Water",
        example: "Set hot water 120mL at 88 degrees",
      },
    ],
  },
  {
    subject: "Navigate Cockpit",
    colorClass: "text-purple-400",
    items: [
      {
        tool: "navigate_view",
        title: "Screens & Drawers",
        example: "Open Shot History",
      },
    ],
  },
];

export const AI_CONFIG_STORAGE_KEY = "pantarhei_ai_config_v1";
export const AI_CONFIG_STORE_KEY = "ai_config_v1";

export const DEFAULT_AI_CONFIG: AiConfig = {
  enabled: false,
  provider: "gemini",
  geminiApiKey: "",
  geminiModel: "gemini-2.5-flash-lite",
  visionModel: "gemini-2.5-flash",
  voiceInputMode: "audio_direct",
  allowedTools: {
    set_profile: true,
    set_bean: true,
    set_recipe: true,
    switch_barista: true,
    serve_customer: true,
    start_drink_workflow: true,
    set_steam_preset: true,
    set_water_settings: true,
    navigate_view: true,
  },
};

export function normalizeAiConfig(raw?: Partial<AiConfig> | null): AiConfig {
  const input = raw || {};
  const mergedTools: Record<AiToolPermissionKey, boolean> = {
    ...DEFAULT_AI_CONFIG.allowedTools,
  };
  if (input.allowedTools && typeof input.allowedTools === "object") {
    for (const k of ALL_SAFE_AI_TOOLS) {
      if (typeof input.allowedTools[k] === "boolean") {
        mergedTools[k] = input.allowedTools[k];
      }
    }
  }
  return {
    enabled: Boolean(input.enabled),
    provider: input.provider === "openai_compatible" ? "openai_compatible" : "gemini",
    geminiApiKey: typeof input.geminiApiKey === "string" ? input.geminiApiKey.trim() : "",
    geminiModel:
      input.geminiModel === "gemini-2.5-flash"
        ? "gemini-2.5-flash"
        : "gemini-2.5-flash-lite",
    visionModel:
      input.visionModel === "gemini-2.5-flash-lite"
        ? "gemini-2.5-flash-lite"
        : "gemini-2.5-flash",
    ...(typeof input.customBaseUrl === "string" && input.customBaseUrl.trim()
      ? { customBaseUrl: input.customBaseUrl.trim() }
      : {}),
    ...(typeof input.customModel === "string" && input.customModel.trim()
      ? { customModel: input.customModel.trim() }
      : {}),
    voiceInputMode: input.voiceInputMode === "stt_text" ? "stt_text" : "audio_direct",
    allowedTools: mergedTools,
    ...(typeof input.dailyRequestLimit === "number" && input.dailyRequestLimit > 0
      ? { dailyRequestLimit: Math.round(input.dailyRequestLimit) }
      : {}),
    ...(Array.isArray(input.allowedBaristaIds)
      ? { allowedBaristaIds: input.allowedBaristaIds.filter((x) => typeof x === "string") }
      : {}),
    ...(typeof input.updatedAt === "number" ? { updatedAt: input.updatedAt } : {}),
  };
}

export function loadAiConfig(): AiConfig {
  if (typeof window === "undefined") return normalizeAiConfig();
  try {
    const raw = localStorage.getItem(AI_CONFIG_STORAGE_KEY);
    if (raw) {
      return normalizeAiConfig(JSON.parse(raw) as Partial<AiConfig>);
    }
  } catch {}
  return normalizeAiConfig();
}

export function saveAiConfig(cfg: AiConfig): AiConfig {
  const normalized = normalizeAiConfig({ ...cfg, updatedAt: Date.now() });
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(AI_CONFIG_STORAGE_KEY, JSON.stringify(normalized));
    } catch {}
  }
  return normalized;
}

/**
 * Ensures Gemini API secrets are NEVER exported inside portable JSON backups.
 */
export function sanitizeAiConfigForBackup(cfg: AiConfig): Omit<AiConfig, "geminiApiKey"> {
  const { geminiApiKey: _redacted, ...rest } = normalizeAiConfig(cfg);
  return rest;
}

export function isAiConfigured(cfg: AiConfig): boolean {
  if (!cfg.enabled) return false;
  if (cfg.provider === "gemini") {
    return cfg.geminiApiKey.trim().length >= 10;
  }
  return Boolean(cfg.customBaseUrl?.trim() && cfg.customModel?.trim());
}

export const AI_DAILY_USAGE_STORAGE_KEY = "pantarhei_ai_daily_usage_v1";

interface AiDailyUsageRecord {
  day: string;
  count: number;
}

function getLocalDayKey(nowMs: number = Date.now()): string {
  const d = new Date(nowMs);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function getAiDailyUsageCount(nowMs: number = Date.now()): number {
  const today = getLocalDayKey(nowMs);
  if (typeof localStorage === "undefined") return 0;
  try {
    const raw = localStorage.getItem(AI_DAILY_USAGE_STORAGE_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as AiDailyUsageRecord;
    return parsed?.day === today && typeof parsed.count === "number" ? parsed.count : 0;
  } catch {
    return 0;
  }
}

/**
 * Checks whether an AI request is within `dailyRequestLimit` and atomically increments usage.
 */
export function checkAndIncrementAiDailyQuota(
  dailyRequestLimit?: number,
  nowMs: number = Date.now()
): { allowed: boolean; remaining?: number; count: number } {
  const today = getLocalDayKey(nowMs);
  const current = getAiDailyUsageCount(nowMs);
  if (
    typeof dailyRequestLimit === "number" &&
    Number.isFinite(dailyRequestLimit) &&
    dailyRequestLimit > 0 &&
    current >= dailyRequestLimit
  ) {
    return { allowed: false, remaining: 0, count: current };
  }
  const next = current + 1;
  if (typeof localStorage !== "undefined") {
    try {
      localStorage.setItem(
        AI_DAILY_USAGE_STORAGE_KEY,
        JSON.stringify({ day: today, count: next })
      );
    } catch {}
  }
  return {
    allowed: true,
    count: next,
    ...(typeof dailyRequestLimit === "number" && dailyRequestLimit > 0
      ? { remaining: Math.max(0, dailyRequestLimit - next) }
      : {}),
  };
}

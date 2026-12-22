/**
 * PantaRhei Coffee Bean & Batch Types
 * Comprehensive data model for single-user inventory, deep terroir indexing,
 * multi-varietal lots, rest calculation, and batch cloning.
 */

import { getFreezerSlowdownFactor, type FreezerEquipmentItem } from "./equipment.ts";

export interface PantaBean {
  // Identity & Core Taxonomy
  id: string;                         // Unique ID (UUID or slug)
  name: string;                       // Lot / Coffee Name (e.g. "Worka Sakaro", "El Paraiso Diego Bermudez")
  roaster: string;                    // Roaster name (e.g. "Sey", "April", "Gardelli", "Tim Wendelboe")

  // Terroir, Origin & Farming (All Indexed & Searchable)
  countryOfOrigin: string;            // Country (e.g. "Ethiopia", "Colombia", "Kenya", "Panama")
  region?: string;                    // Area / Province / Washing Station (e.g. "Gedeb, Yirgacheffe", "Cauca, Piendamo")
  farm?: string;                      // Farm / Estate / Producer / Cooperative (e.g. "Finca El Paraiso", "Worka Cooperative")
  varietal?: string | string[];       // Single variety or multiple varieties (e.g. ["SL28", "SL34"], "Kurume, Dega", "Pink Bourbon")
  process: string;                    // Processing method (e.g. "Washed", "Natural", "Honey", "Anaerobic Washed", "Thermal Shock")
  altitude?: string;                  // Single altitude or range (e.g. "2100m", "1900-2200m")
  cropYear?: string;                  // Harvest / crop year (e.g. "2024", "2023/2024")

  // Sensory & Roasting
  roastDate: string;                  // YYYY-MM-DD
  roastProfile?: "Ultra-Light/Nordic" | "Light" | "Medium-Light" | "Medium" | "Dark";
  scaScore?: number;                  // Specialty Coffee Association cupping/quality score (e.g. 87.5)
  tastingNotes: string[];             // Granular flavor descriptors e.g. ["Bergamot", "Jasmine", "Peach", "Earl Grey"]
  recommendedRestDays: number;        // Suggested degassing rest window (e.g. 14-21 days)

  // Dynamic Batch & Inventory Tracking
  batchId?: string;                   // Linked Decaid BeanBatch UUID (active bag)
  batches?: BeanBatchSummary[];       // All known bags/batches for this bean (active + archived)
  weightTracked?: boolean;            // False when imported from unweighted history without explicit bag weight
  totalGrams: number;                 // Starting/active bag weight (e.g. 250g; 0 if untracked/empty)
  remainingGrams: number;             // Decremented automatically per shot dose
  singleDosePortions?: number;        // Optional count of pre-weighed single-dose canisters/tubes
  lifetimeShotCount?: number;         // Cached historical shot count from Decaid + local shots
  lifetimeConsumedGrams?: number;     // Cached historical coffee consumed in grams across bags
  isFrozen: boolean;                  // Freezer storage flag
  frozenDate?: string;                // Date moved to freezer (preserves rest calculation)
  freezerId?: string;                 // Linked freezer equipment ID (e.g. "freezer-std", "freezer-deep")
  freezerName?: string;               // Friendly freezer name (e.g. "Standard Freezer", "Deep Freezer")
  freezerTempC?: number;              // Cabin temperature in Celsius (e.g. -18, -40, -25)
  thawedDate?: string;                // Date taken out of freezer

  // Dial-in Defaults & Equipment Pairing
  targetDose: number;                 // e.g. 18.0g
  targetYield: number;                // e.g. 45.0g
  targetGrind: string;                // e.g. "4.2" on Philos, "1.8" on P64
  preferredProfileId?: string;        // Linked Decaid / DE1 profile hash or title
  preferredBasket?: "CB" | "NB" | string; // Preferred basket geometry
  baristaNotes?: string;              // Custom notes on puck prep, water recipe, or extraction tips
  bagImageDataUrl?: string;           // Square-cropped bag avatar image captured from tablet/phone camera
  isFavorite?: boolean;               // Pinned favorite bag for quick-switch dock pills
  archived?: boolean;                 // Soft-archived when bag is empty
  createdAt: string;                  // ISO timestamp
  updatedAt: string;                  // ISO timestamp
}

export interface BeanBatchSummary {
  id: string;
  weight?: number;
  weightRemaining?: number;
  singleDosePortions?: number;
  qualityScore?: number;
  roastDate?: string;
  frozen?: boolean;
  frozenDate?: string;
  thawedDate?: string;
  archived?: boolean;
  extras?: Record<string, unknown>;
  createdAt?: string;
  updatedAt?: string;
}

export interface BeanQueryOptions {
  roaster?: string;
  countryOfOrigin?: string;
  varietal?: string;                  // Matches if the lot contains this specific variety
  process?: string;
  isFrozen?: boolean;
  inStock?: boolean;
  archived?: boolean;
}

export interface RestStatusResult {
  daysSinceRoast: number;
  recommendedRestDays: number;
  daysRemainingToPeak: number;
  status: "resting" | "peak" | "aging" | "frozen";
  label: string;
  roastAgeText: string;
  daysInFreezer?: number;
  freezerAgeText?: string;
  freezerTempC?: number;
  freezerSlowdownFactor?: number;
  actualAgingDays?: number;
  actualAgeText?: string;
  storageLabel: string;
  storageMethod: "room_temperature" | "freezer";
}

/**
 * Normalizes varietal input into an array of distinct variety strings.
 * Handles string[] directly, or splits delimited strings (e.g. "SL28, SL34", "Kurume / Dega", "Caturra + Castillo").
 */
export function getVarietalsList(varietalInput?: string | string[]): string[] {
  if (!varietalInput) return [];
  if (Array.isArray(varietalInput)) {
    return varietalInput.map((v) => v.trim()).filter((v) => v.length > 0);
  }
  return varietalInput
    .split(/[,/\\+&]|(?:\band\b)/i)
    .map((v) => v.trim())
    .filter((v) => v.length > 0);
}

/**
 * Formats multiple varieties into a clean, comma-separated display string
 */
export function formatVarietals(varietalInput?: string | string[]): string {
  const list = getVarietalsList(varietalInput);
  return list.join(", ");
}

export function formatLocalDateYMD(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function parseLocalDateMidnight(ymd?: string): number | null {
  if (!ymd || typeof ymd !== "string") return null;
  const datePart = ymd.trim().split("T")[0];
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(datePart);
  if (!m) {
    const parsed = Date.parse(ymd);
    if (!Number.isFinite(parsed)) return null;
    const d = new Date(parsed);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  }
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const dt = new Date(year, month - 1, day);
  if (dt.getFullYear() !== year || dt.getMonth() !== month - 1 || dt.getDate() !== day) {
    return null;
  }
  return dt.getTime();
}

/**
 * Generates a unique RFC 4122 v4 UUID with fallback for non-HTTPS LAN origins
 */
export function generateUUID(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0"));
  return `${hex.slice(0, 4).join("")}-${hex.slice(4, 6).join("")}-${hex.slice(6, 8).join("")}-${hex.slice(8, 10).join("")}-${hex.slice(10, 16).join("")}`;
}

/**
 * Creates a brand new coffee lot entry from scratch with standard defaults
 */
export function createNewBeanEntry(params: {
  id?: string;
  batchId?: string;
  name: string;
  roaster: string;
  countryOfOrigin?: string;
  region?: string;
  farm?: string;
  varietal?: string | string[];
  process?: string;
  altitude?: string;
  cropYear?: string;
  roastDate?: string;
  roastProfile?: "Ultra-Light/Nordic" | "Light" | "Medium-Light" | "Medium" | "Dark";
  scaScore?: number;
  tastingNotes?: string[];
  recommendedRestDays?: number;
  batches?: BeanBatchSummary[];
  weightTracked?: boolean;
  totalGrams: number;
  remainingGrams?: number;
  singleDosePortions?: number;
  lifetimeShotCount?: number;
  lifetimeConsumedGrams?: number;
  isFrozen?: boolean;
  frozenDate?: string;
  thawedDate?: string;
  freezerId?: string;
  freezerName?: string;
  freezerTempC?: number;
  targetDose?: number;
  targetYield?: number;
  targetGrind?: string;
  preferredProfileId?: string;
  preferredBasket?: string;
  baristaNotes?: string;
  bagImageDataUrl?: string;
  archived?: boolean;
  createdAt?: string;
  updatedAt?: string;
}): PantaBean {
  const now = new Date();
  const todayStr = formatLocalDateYMD(now);
  const resolvedTotal =
    typeof params.totalGrams === "number" && Number.isFinite(params.totalGrams) && params.totalGrams >= 0
      ? params.totalGrams
      : 250;
  const resolvedRemaining =
    typeof params.remainingGrams === "number" && Number.isFinite(params.remainingGrams) && params.remainingGrams >= 0
      ? params.remainingGrams
      : resolvedTotal;

  return {
    id: params.id || generateUUID(),
    batchId: params.batchId,
    batches: params.batches,
    weightTracked: params.weightTracked,
    name: (params.name || "").trim() || "Untitled Lot",
    roaster: (params.roaster || "").trim() || "Unknown Roaster",
    countryOfOrigin: params.countryOfOrigin?.trim() || "Single Origin",
    region: params.region?.trim() || undefined,
    farm: params.farm?.trim() || undefined,
    varietal: params.varietal || "Heirloom",
    process: params.process || "Washed",
    altitude: params.altitude?.trim() || undefined,
    cropYear: params.cropYear || now.getFullYear().toString(),
    roastDate: params.roastDate || todayStr,
    roastProfile: params.roastProfile || "Light",
    scaScore: normalizeScaScore(params.scaScore),
    tastingNotes: params.tastingNotes || [],
    recommendedRestDays: params.recommendedRestDays ?? 14,
    totalGrams: resolvedTotal,
    remainingGrams: resolvedRemaining,
    singleDosePortions: normalizeSingleDosePortions(params.singleDosePortions),
    lifetimeShotCount: params.lifetimeShotCount,
    lifetimeConsumedGrams: params.lifetimeConsumedGrams,
    isFrozen: Boolean(params.isFrozen),
    frozenDate: params.isFrozen ? (params.frozenDate || todayStr) : params.frozenDate,
    thawedDate: !params.isFrozen ? params.thawedDate : undefined,
    freezerId: params.isFrozen ? params.freezerId : undefined,
    freezerName: params.isFrozen ? params.freezerName : undefined,
    freezerTempC: params.isFrozen ? params.freezerTempC : undefined,
    targetDose: params.targetDose ?? 18.0,
    targetYield: params.targetYield ?? 36.0,
    targetGrind: params.targetGrind || "4.0",
    preferredProfileId: params.preferredProfileId,
    preferredBasket: params.preferredBasket,
    baristaNotes: params.baristaNotes,
    ...(params.bagImageDataUrl ? { bagImageDataUrl: params.bagImageDataUrl } : {}),
    archived: Boolean(params.archived),
    createdAt: params.createdAt || now.toISOString(),
    updatedAt: params.updatedAt || now.toISOString(),
  };
}

/**
 * "Clone / Edit Old Coffee as New Entry" Action
 * Duplicates an existing coffee's terroir, origin, multi-varietal array, and dial-in parameters
 * while cleanly detaching batch specifics (new UUID, new roastDate, full remaining grams, unfrozen).
 */
export function cloneBeanAsNewEntry(source: PantaBean, overrides?: Partial<PantaBean>): PantaBean {
  const now = new Date();
  const todayStr = formatLocalDateYMD(now);
  const newId = generateUUID();

  // Clone varietal cleanly whether array or string
  const clonedVarietal = Array.isArray(source.varietal)
    ? [...source.varietal]
    : source.varietal;

  const clonedTotal = overrides?.totalGrams ?? (source.totalGrams > 0 ? source.totalGrams : 250);
  const sourcePortions = normalizeSingleDosePortions(source.singleDosePortions);
  return {
    id: newId,
    name: source.name,
    roaster: source.roaster,
    countryOfOrigin: source.countryOfOrigin,
    region: source.region,
    farm: source.farm,
    varietal: clonedVarietal,
    process: source.process,
    altitude: source.altitude,
    cropYear: overrides?.cropYear ?? source.cropYear,
    roastDate: overrides?.roastDate ?? todayStr,
    roastProfile: source.roastProfile,
    scaScore: normalizeScaScore(overrides?.scaScore ?? source.scaScore),
    tastingNotes: Array.isArray(source.tastingNotes) ? [...source.tastingNotes] : [],
    recommendedRestDays: source.recommendedRestDays,
    totalGrams: clonedTotal,
    remainingGrams: overrides?.remainingGrams ?? clonedTotal,
    isFrozen: false,
    frozenDate: undefined,
    freezerId: undefined,
    freezerName: undefined,
    freezerTempC: undefined,
    thawedDate: undefined,
    targetDose: source.targetDose,
    targetYield: source.targetYield,
    targetGrind: source.targetGrind,
    preferredProfileId: source.preferredProfileId,
    preferredBasket: source.preferredBasket,
    baristaNotes: source.baristaNotes,
    ...(source.bagImageDataUrl ? { bagImageDataUrl: source.bagImageDataUrl } : {}),
    archived: false,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    ...overrides,
    singleDosePortions:
      overrides && "singleDosePortions" in overrides
        ? normalizeSingleDosePortions(overrides.singleDosePortions)
        : sourcePortions !== undefined && sourcePortions > 0
        ? sourcePortions
        : undefined,
    batchId: overrides?.batchId,
    batches: overrides?.batches,
    weightTracked: overrides?.weightTracked ?? true,
    lifetimeShotCount: undefined,
    lifetimeConsumedGrams: undefined,
  };
}

function roundGrams(value: number): number {
  return Math.round(value * 10) / 10;
}

export function normalizeScaScore(score: unknown): number | undefined {
  if (score === undefined || score === null || score === "") return undefined;
  const n = typeof score === "number" ? score : Number(score);
  if (!Number.isFinite(n) || n <= 0 || n > 100) return undefined;
  return Math.round(n * 100) / 100;
}

export function normalizeSingleDosePortions(value: unknown): number | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n < 0) return undefined;
  return Math.round(n);
}

export interface SingleDoseConsistencyResult {
  isConsistent: boolean;
  impliedDoseGrams: number | null;
  desiredDoseGrams: number;
  differenceGrams: number | null;
  toleranceGrams: number;
  reason?: string;
}

/**
 * Verifies whether remainingGrams / singleDosePortions matches the desired shot dose within tolerance.
 */
export function checkSingleDoseConsistency(
  remainingGrams: number,
  singleDosePortions: number | undefined,
  desiredDoseGrams: number,
  options?: { toleranceRatio?: number; minToleranceGrams?: number }
): SingleDoseConsistencyResult {
  const safeDesired =
    typeof desiredDoseGrams === "number" && Number.isFinite(desiredDoseGrams) && desiredDoseGrams > 0
      ? desiredDoseGrams
      : 18.0;
  const toleranceRatio = options?.toleranceRatio ?? 0.08;
  const minToleranceGrams = options?.minToleranceGrams ?? 1.0;
  const toleranceGrams =
    Math.round(Math.max(minToleranceGrams, safeDesired * toleranceRatio) * 100) / 100;

  if (singleDosePortions === undefined) {
    return {
      isConsistent: true,
      impliedDoseGrams: null,
      desiredDoseGrams: safeDesired,
      differenceGrams: null,
      toleranceGrams,
    };
  }

  const safeRemaining =
    typeof remainingGrams === "number" && Number.isFinite(remainingGrams) && remainingGrams > 0
      ? remainingGrams
      : 0;

  if (singleDosePortions === 0) {
    if (safeRemaining <= 0.05) {
      return {
        isConsistent: true,
        impliedDoseGrams: 0,
        desiredDoseGrams: safeDesired,
        differenceGrams: 0,
        toleranceGrams,
      };
    }
    return {
      isConsistent: false,
      impliedDoseGrams: null,
      desiredDoseGrams: safeDesired,
      differenceGrams: roundGrams(safeRemaining),
      toleranceGrams,
      reason: `Remaining weight is ${roundGrams(safeRemaining)}g, but 0 single doses are specified.`,
    };
  }

  const impliedDoseGrams = Math.round((safeRemaining / singleDosePortions) * 100) / 100;
  const differenceGrams = Math.round(Math.abs(impliedDoseGrams - safeDesired) * 100) / 100;
  const isConsistent = differenceGrams <= toleranceGrams;

  return {
    isConsistent,
    impliedDoseGrams,
    desiredDoseGrams: safeDesired,
    differenceGrams,
    toleranceGrams,
    ...(isConsistent
      ? {}
      : {
          reason: `${roundGrams(safeRemaining)}g ÷ ${singleDosePortions} doses = ${impliedDoseGrams.toFixed(1)}g/dose, which differs from desired ${safeDesired.toFixed(1)}g dose by ${differenceGrams.toFixed(1)}g.`,
        }),
  };
}

/**
 * Summarizes coffees that currently have > 0g available in stock.
 */
export function computeAvailableCoffeeSummary(beans: PantaBean[]): {
  availableCount: number;
  totalGrams: number;
  formattedWeight: string;
  formattedText: string;
} {
  const inStock = beans.filter((b) => (b.remainingGrams || 0) > 0);
  const availableCount = inStock.length;
  const totalGrams = roundGrams(inStock.reduce((acc, b) => acc + (b.remainingGrams || 0), 0));
  const formattedWeight = totalGrams >= 1000 ? `${(totalGrams / 1000).toFixed(2)} kg` : `${totalGrams}g`;
  const formattedText = `${availableCount} ${availableCount === 1 ? "coffee" : "coffees"}, ${formattedWeight}`;
  return { availableCount, totalGrams, formattedWeight, formattedText };
}

/**
 * Adds a new bag (BeanBatch) to an existing coffee while preserving previous bag consumption history.
 */
export function addBagToBean(
  bean: PantaBean,
  bag: {
    id?: string;
    weight: number;
    remainingGrams?: number;
    singleDosePortions?: number;
    roastDate?: string;
    scaScore?: number;
    isFrozen?: boolean;
    frozenDate?: string;
    freezerId?: string;
    freezerName?: string;
    freezerTempC?: number;
  },
  nowIso = new Date().toISOString()
): PantaBean {
  const todayStr = formatLocalDateYMD(new Date(nowIso));
  const safeWeight = Number.isFinite(bag.weight) && bag.weight > 0 ? roundGrams(bag.weight) : 250;
  const safeRemaining =
    typeof bag.remainingGrams === "number" && Number.isFinite(bag.remainingGrams) && bag.remainingGrams >= 0
      ? Math.min(safeWeight, roundGrams(bag.remainingGrams))
      : safeWeight;

  const existingBatches: BeanBatchSummary[] =
    Array.isArray(bean.batches) && bean.batches.length > 0
      ? bean.batches.map((b) => ({
          ...b,
          archived: Boolean(b.archived || (typeof b.weightRemaining === "number" && b.weightRemaining <= 0)),
        }))
      : bean.weightTracked !== false && bean.totalGrams > 0
      ? [
          {
            id: bean.batchId || `local-batch-${bean.id}`,
            weight: bean.totalGrams,
            weightRemaining: bean.remainingGrams,
            ...(bean.singleDosePortions !== undefined ? { singleDosePortions: bean.singleDosePortions } : {}),
            roastDate: bean.roastDate,
            frozen: bean.isFrozen,
            archived: (bean.remainingGrams || 0) <= 0,
            createdAt: bean.createdAt,
            updatedAt: bean.updatedAt,
          },
        ]
      : [];

  const newBatchScore = normalizeScaScore(bag.scaScore);
  const normalizedBagPortions = normalizeSingleDosePortions(bag.singleDosePortions);
  const newBatch: BeanBatchSummary = {
    id: bag.id || generateUUID(),
    weight: safeWeight,
    weightRemaining: safeRemaining,
    ...(normalizedBagPortions !== undefined ? { singleDosePortions: normalizedBagPortions } : {}),
    ...(newBatchScore !== undefined ? { qualityScore: newBatchScore } : {}),
    roastDate: bag.roastDate || todayStr,
    frozen: Boolean(bag.isFrozen),
    ...(bag.isFrozen ? { frozenDate: bag.frozenDate || todayStr } : {}),
    archived: safeRemaining <= 0,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const nextBatches = [...existingBatches, newBatch];
  const activeBatches = nextBatches.filter((b) => !b.archived);
  const hadRemainingBefore = existingBatches.some(
    (b) => !b.archived && (b.weightRemaining ?? b.weight ?? 0) > 0
  );
  const activeTotal =
    activeBatches.length > 0
      ? roundGrams(activeBatches.reduce((sum, b) => sum + (b.weight ?? 0), 0))
      : safeWeight;
  const activeRemaining = roundGrams(
    activeBatches.reduce((sum, b) => sum + (b.weightRemaining ?? b.weight ?? 0), 0)
  );
  const activeSingleDoseBatches = activeBatches.filter(
    (b) => typeof b.singleDosePortions === "number"
  );
  const activeSingleDoses =
    activeSingleDoseBatches.length > 0
      ? activeSingleDoseBatches.reduce((sum, b) => sum + (b.singleDosePortions ?? 0), 0)
      : undefined;
  const primaryActive =
    activeBatches.find((b) => (b.weightRemaining ?? b.weight ?? 0) > 0) || newBatch;

  return {
    ...bean,
    batchId: primaryActive.id,
    batches: nextBatches,
    ...(newBatchScore !== undefined ? { scaScore: newBatchScore } : {}),
    weightTracked: true,
    totalGrams: activeTotal,
    remainingGrams: activeRemaining,
    singleDosePortions: activeSingleDoses,
    roastDate: !hadRemainingBefore ? bag.roastDate || bean.roastDate : bean.roastDate,
    isFrozen: !hadRemainingBefore ? Boolean(bag.isFrozen) : bean.isFrozen,
    frozenDate: !hadRemainingBefore
      ? bag.isFrozen
        ? bag.frozenDate || todayStr
        : undefined
      : bean.frozenDate,
    freezerId: !hadRemainingBefore ? (bag.isFrozen ? bag.freezerId : undefined) : bean.freezerId,
    freezerName: !hadRemainingBefore ? (bag.isFrozen ? bag.freezerName : undefined) : bean.freezerName,
    freezerTempC: !hadRemainingBefore ? (bag.isFrozen ? bag.freezerTempC : undefined) : bean.freezerTempC,
    archived: false,
    updatedAt: nowIso,
  };
}

/**
 * Deducts a shot's dose from a bean's remainingGrams (clamped >= 0, 0.1g precision).
 * When multi-bag batches exist, deducts sequentially from the active batch and rolls over.
 */
export function deductBeanDose(
  bean: PantaBean,
  doseGrams: number,
  nowIso = new Date().toISOString(),
  options?: { incrementShotStats?: boolean }
): PantaBean {
  const safeDose = Number.isFinite(doseGrams) && doseGrams > 0 ? roundGrams(doseGrams) : 0;
  const statsPatch =
    options?.incrementShotStats && safeDose > 0
      ? {
          lifetimeShotCount: (bean.lifetimeShotCount ?? 0) + 1,
          lifetimeConsumedGrams: roundGrams((bean.lifetimeConsumedGrams ?? 0) + safeDose),
        }
      : {};

  if (Array.isArray(bean.batches) && bean.batches.length > 0) {
    const nextBatches = bean.batches.map((b) => ({
      ...b,
      ...(b.extras ? { extras: { ...b.extras } } : {}),
    }));
    const activeIndices = nextBatches
      .map((b, idx) => ({ b, idx }))
      .filter(({ b }) => !b.archived && (b.weightRemaining ?? b.weight ?? 0) > 0);

    activeIndices.sort((a, b) => {
      if (bean.batchId) {
        if (a.b.id === bean.batchId && b.b.id !== bean.batchId) return -1;
        if (b.b.id === bean.batchId && a.b.id !== bean.batchId) return 1;
      }
      return a.idx - b.idx;
    });

    const deductedBatchIndices: number[] = [];
    let remainingToDeduct = safeDose;
    for (let i = 0; i < activeIndices.length && remainingToDeduct > 0; i++) {
      const idx = activeIndices[i].idx;
      const target = nextBatches[idx];
      const avail = target.weightRemaining ?? target.weight ?? 0;
      const take = Math.min(avail, remainingToDeduct);
      if (take > 0) {
        deductedBatchIndices.push(idx);
      }
      const nextRem = roundGrams(Math.max(0, avail - take));
      target.weightRemaining = nextRem;
      target.updatedAt = nowIso;
      if (nextRem <= 0 && i < activeIndices.length - 1) {
        target.archived = true;
      }
      remainingToDeduct = roundGrams(Math.max(0, remainingToDeduct - take));
    }

    if (safeDose > 0) {
      const candidates =
        deductedBatchIndices.length > 0
          ? deductedBatchIndices.filter((idx) => {
              const b = nextBatches[idx];
              return typeof b.singleDosePortions === "number" && b.singleDosePortions > 0;
            })
          : nextBatches
              .map((b, idx) => ({ b, idx }))
              .filter(
                ({ b }) =>
                  !b.archived &&
                  typeof b.singleDosePortions === "number" &&
                  b.singleDosePortions > 0
              )
              .sort((a, b) => {
                if (bean.batchId) {
                  if (a.b.id === bean.batchId && b.b.id !== bean.batchId) return -1;
                  if (b.b.id === bean.batchId && a.b.id !== bean.batchId) return 1;
                }
                return a.idx - b.idx;
              })
              .map(({ idx }) => idx);

      if (candidates.length > 0) {
        const doseTarget = nextBatches[candidates[0]];
        const nextPortions = Math.max(0, Math.round(doseTarget.singleDosePortions!) - 1);
        doseTarget.singleDosePortions = nextPortions;
        if (doseTarget.extras && typeof doseTarget.extras === "object") {
          doseTarget.extras.singleDosePortions = nextPortions;
        }
        doseTarget.updatedAt = nowIso;
      }
    }

    const activeBatches = nextBatches.filter((b) => !b.archived);
    const totalRemaining = roundGrams(
      activeBatches.reduce((sum, b) => sum + (b.weightRemaining ?? b.weight ?? 0), 0)
    );
    const activeTotal = roundGrams(
      activeBatches.reduce((sum, b) => sum + (b.weight ?? 0), 0)
    );
    const activeSingleDoseBatches = activeBatches.filter(
      (b) => typeof b.singleDosePortions === "number"
    );
    const nextSingleDosePortions =
      activeSingleDoseBatches.length > 0
        ? activeSingleDoseBatches.reduce((sum, b) => sum + (b.singleDosePortions ?? 0), 0)
        : undefined;
    const nextPrimary =
      activeBatches.find((b) => (b.weightRemaining ?? b.weight ?? 0) > 0) || activeBatches[0];
    const rolledOver = Boolean(nextPrimary && nextPrimary.id !== bean.batchId);

    return {
      ...bean,
      batchId: nextPrimary?.id ?? bean.batchId,
      batches: nextBatches,
      totalGrams: activeTotal > 0 ? activeTotal : bean.totalGrams,
      remainingGrams: totalRemaining,
      singleDosePortions: nextSingleDosePortions,
      ...(rolledOver && nextPrimary
        ? {
            roastDate: nextPrimary.roastDate
              ? nextPrimary.roastDate.split("T")[0]
              : bean.roastDate,
            isFrozen:
              nextPrimary.frozen !== undefined ? Boolean(nextPrimary.frozen) : bean.isFrozen,
            frozenDate:
              nextPrimary.frozen === false
                ? undefined
                : nextPrimary.frozenDate
                ? nextPrimary.frozenDate.split("T")[0]
                : bean.frozenDate,
            thawedDate: nextPrimary.frozen ? undefined : nextPrimary.thawedDate,
            scaScore: nextPrimary.qualityScore ?? bean.scaScore,
          }
        : {}),
      updatedAt: nowIso,
      ...statsPatch,
    };
  }

  const currentRemaining =
    typeof bean.remainingGrams === "number" && Number.isFinite(bean.remainingGrams)
      ? bean.remainingGrams
      : bean.totalGrams || 250;
  const nextSingleDosePortions =
    typeof bean.singleDosePortions === "number" && Number.isFinite(bean.singleDosePortions)
      ? safeDose > 0
        ? Math.max(0, Math.round(bean.singleDosePortions) - 1)
        : Math.round(bean.singleDosePortions)
      : undefined;

  return {
    ...bean,
    remainingGrams: Math.max(0, roundGrams(currentRemaining - safeDose)),
    ...(nextSingleDosePortions !== undefined ? { singleDosePortions: nextSingleDosePortions } : {}),
    updatedAt: nowIso,
    ...statsPatch,
  };
}

/**
 * Computes lifetime consumption stats across bags and recorded shots for a bean.
 */
export function computeBeanConsumptionStats(
  bean: PantaBean,
  localShots: Array<{
    beanId?: string;
    beanName?: string;
    roaster?: string;
    actualDose?: number;
    targetDose?: number;
  }> = []
): {
  totalConsumedGrams: number;
  shotCount: number;
  bagsCount: number;
  activeBagsCount: number;
  totalPurchasedGrams: number;
} {
  const normName = (bean.name || "").trim().toLowerCase();
  const normRoaster = (bean.roaster || "").trim().toLowerCase();

  let localShotCount = 0;
  let localShotConsumed = 0;
  for (const s of localShots) {
    const idMatch = Boolean(bean.id && s.beanId && s.beanId === bean.id);
    const sName = (s.beanName || "").trim().toLowerCase();
    const sRoaster = (s.roaster || "").trim().toLowerCase();
    const nameMatch =
      Boolean(normName && sName && sName === normName) &&
      (!normRoaster || !sRoaster || sRoaster === normRoaster);
    if (idMatch || nameMatch) {
      localShotCount += 1;
      const dose = Number(s.actualDose || s.targetDose || 0);
      if (Number.isFinite(dose) && dose > 0) {
        localShotConsumed += dose;
      }
    }
  }

  const shotCount = Math.max(localShotCount, bean.lifetimeShotCount ?? 0);
  const bestShotConsumed = roundGrams(Math.max(localShotConsumed, bean.lifetimeConsumedGrams ?? 0));

  const weightedBatches = (bean.batches || []).filter(
    (b) => typeof b.weight === "number" && Number.isFinite(b.weight) && b.weight > 0
  );

  let bagsCount = 0;
  let activeBagsCount = 0;
  let totalPurchasedGrams = 0;
  let batchConsumedGrams = 0;

  if (weightedBatches.length > 0) {
    bagsCount = weightedBatches.length;
    for (const b of weightedBatches) {
      const w = b.weight || 0;
      const rem = typeof b.weightRemaining === "number" ? b.weightRemaining : w;
      totalPurchasedGrams += w;
      batchConsumedGrams += Math.max(0, w - rem);
      if (!b.archived && rem > 0) {
        activeBagsCount += 1;
      }
    }
    totalPurchasedGrams = roundGrams(totalPurchasedGrams);
    batchConsumedGrams = roundGrams(batchConsumedGrams);
  } else if (bean.weightTracked !== false && bean.totalGrams > 0) {
    bagsCount = 1;
    totalPurchasedGrams = roundGrams(bean.totalGrams);
    batchConsumedGrams = roundGrams(Math.max(0, bean.totalGrams - (bean.remainingGrams ?? bean.totalGrams)));
    activeBagsCount = (bean.remainingGrams ?? 0) > 0 ? 1 : 0;
  }

  return {
    totalConsumedGrams: roundGrams(Math.max(bestShotConsumed, batchConsumedGrams)),
    shotCount,
    bagsCount,
    activeBagsCount,
    totalPurchasedGrams,
  };
}

/**
 * Computes rest days and window status dynamically against a reference date
 */
export function calculateRestDays(
  bean: PantaBean,
  referenceDate = new Date(),
  freezersList?: FreezerEquipmentItem[]
): RestStatusResult {
  const DAY_MS = 1000 * 60 * 60 * 24;
  const restTarget =
    typeof bean.recommendedRestDays === "number" && Number.isFinite(bean.recommendedRestDays)
      ? Math.max(0, bean.recommendedRestDays)
      : 14;
  const refMidnight = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  ).getTime();
  const roastMidnight = parseLocalDateMidnight(bean.roastDate) ?? refMidnight;
  const daysSinceRoast = Math.max(0, Math.round((refMidnight - roastMidnight) / DAY_MS));
  const dayUnit = daysSinceRoast === 1 ? "day" : "days";
  const roastAgeText = `${daysSinceRoast} ${dayUnit} after roast`;

  let cabinTemp = -18;
  let freezerDisplayName = bean.freezerName || "Freezer";
  let hasResolvedFreezer = Boolean(bean.freezerName || typeof bean.freezerTempC === "number");

  if (typeof bean.freezerTempC === "number" && Number.isFinite(bean.freezerTempC)) {
    cabinTemp = bean.freezerTempC;
  }
  if (bean.freezerId && freezersList && freezersList.length > 0) {
    const matched = freezersList.find((f) => f.id === bean.freezerId);
    if (matched) {
      if (typeof bean.freezerTempC !== "number") {
        cabinTemp = matched.temperatureC;
      }
      if (!bean.freezerName) {
        freezerDisplayName = matched.name;
      }
      hasResolvedFreezer = true;
    }
  }
  const slowdownFactor = getFreezerSlowdownFactor(cabinTemp);

  if (!bean.isFrozen) {
    const storageMethod: "room_temperature" | "freezer" = "room_temperature";
    const storageLabel = "Room Temp";

    let actualAgingDays = daysSinceRoast;
    const frozenMidnight = parseLocalDateMidnight(bean.frozenDate);
    const thawedMidnight = parseLocalDateMidnight(bean.thawedDate);
    if (frozenMidnight !== null && thawedMidnight !== null && thawedMidnight > frozenMidnight) {
      const clampedStart = Math.max(roastMidnight, frozenMidnight);
      const clampedEnd = Math.min(refMidnight, thawedMidnight);
      if (clampedEnd > clampedStart) {
        const frozenSpan = Math.round((clampedEnd - clampedStart) / DAY_MS);
        const roomDays = Math.max(0, daysSinceRoast - frozenSpan);
        actualAgingDays = Math.round((roomDays + frozenSpan / slowdownFactor) * 10) / 10;
      }
    }
    const actualAgeText = `${actualAgingDays}d actual`;

    if (actualAgingDays < restTarget) {
      const daysRemaining = Math.max(0, Math.ceil(restTarget - actualAgingDays));
      return {
        daysSinceRoast,
        recommendedRestDays: restTarget,
        daysRemainingToPeak: daysRemaining,
        status: "resting",
        label: `Resting (Day ${actualAgingDays}/${restTarget} — ${daysRemaining}d to peak)`,
        roastAgeText,
        actualAgingDays,
        actualAgeText,
        storageLabel,
        storageMethod,
      };
    }

    const peakWindowEnd = restTarget + 28;
    if (actualAgingDays <= peakWindowEnd) {
      return {
        daysSinceRoast,
        recommendedRestDays: restTarget,
        daysRemainingToPeak: 0,
        status: "peak",
        label: `Peak Window (Day ${actualAgingDays})`,
        roastAgeText,
        actualAgingDays,
        actualAgeText,
        storageLabel,
        storageMethod,
      };
    }

    return {
      daysSinceRoast,
      recommendedRestDays: restTarget,
      daysRemainingToPeak: 0,
      status: "aging",
      label: `Aging (Day ${actualAgingDays})`,
      roastAgeText,
      actualAgingDays,
      actualAgeText,
      storageLabel,
      storageMethod,
    };
  }

  const frozenMidnight = parseLocalDateMidnight(bean.frozenDate) ?? refMidnight;

  const daysRestedBeforeFreezer = Math.max(
    0,
    Math.round((Math.min(refMidnight, frozenMidnight) - roastMidnight) / DAY_MS)
  );

  const daysInFreezer = Math.max(
    0,
    Math.round((refMidnight - Math.max(roastMidnight, frozenMidnight)) / DAY_MS)
  );

  const actualAgingDays =
    Math.round((daysRestedBeforeFreezer + daysInFreezer / slowdownFactor) * 10) / 10;
  const fDayUnit = daysInFreezer === 1 ? "day" : "days";
  const freezerAgeText = `${daysInFreezer} ${fDayUnit} in freezer`;
  const actualAgeText = `${actualAgingDays}d actual`;

  const storageMethod: "room_temperature" | "freezer" = "freezer";
  const storageLabel = hasResolvedFreezer ? `${freezerDisplayName} (${cabinTemp}°C)` : "Freezer";

  return {
    daysSinceRoast,
    recommendedRestDays: restTarget,
    daysRemainingToPeak: 0,
    status: "frozen",
    label: `Frozen (${freezerAgeText} · ~${actualAgeText})`,
    roastAgeText,
    daysInFreezer,
    freezerAgeText,
    freezerTempC: cabinTemp,
    freezerSlowdownFactor: slowdownFactor,
    actualAgingDays,
    actualAgeText,
    storageLabel,
    storageMethod,
  };
}

/**
 * Returns clean storage method and roast age strings for coffee cards
 */
export function getStorageAndRoastAge(
  bean: PantaBean,
  referenceDate = new Date(),
  freezersList?: FreezerEquipmentItem[]
): {
  daysSinceRoast: number;
  roastAgeText: string;
  daysInFreezer?: number;
  freezerAgeText?: string;
  freezerTempC?: number;
  freezerSlowdownFactor?: number;
  actualAgingDays?: number;
  actualAgeText?: string;
  storageMethod: "room_temperature" | "freezer";
  storageLabel: string;
  isFrozen: boolean;
} {
  const rest = calculateRestDays(bean, referenceDate, freezersList);
  return {
    daysSinceRoast: rest.daysSinceRoast,
    roastAgeText: rest.roastAgeText,
    daysInFreezer: rest.daysInFreezer,
    freezerAgeText: rest.freezerAgeText,
    freezerTempC: rest.freezerTempC,
    freezerSlowdownFactor: rest.freezerSlowdownFactor,
    actualAgingDays: rest.actualAgingDays,
    actualAgeText: rest.actualAgeText,
    storageMethod: rest.storageMethod,
    storageLabel: rest.storageLabel,
    isFrozen: !!bean.isFrozen,
  };
}

export const BEANS_STORAGE_KEY = "pantarhei_beans_inventory";

const BEAN_UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function normBeanField(val?: string): string {
  return (val || "").trim().toLowerCase();
}

function normRoastDateOnly(val?: string): string {
  return (val || "").trim().split("T")[0];
}

function beanMergePriority(b: PantaBean): number {
  let score = 0;
  if (b.weightTracked === true) score += 100;
  else if (b.weightTracked === false) score += 20;
  if (BEAN_UUID_REGEX.test(b.id)) score += 40;
  if (b.batchId) score += 30;
  if (b.batches && b.batches.length > 0) score += 20;
  const isPhantom = b.weightTracked !== true && b.totalGrams === 250 && b.remainingGrams === 250;
  if (!isPhantom) score += 15;
  return score;
}

function mergeDuplicatePair(a: PantaBean, b: PantaBean): PantaBean {
  const scoreA = beanMergePriority(a);
  const scoreB = beanMergePriority(b);
  const tsA = Date.parse(a.updatedAt || "") || 0;
  const tsB = Date.parse(b.updatedAt || "") || 0;
  const pickA = scoreA !== scoreB ? scoreA > scoreB : tsA >= tsB;
  const primary = pickA ? a : b;
  const secondary = pickA ? b : a;

  const batchMap = new Map<string, BeanBatchSummary>();
  for (const batch of secondary.batches || []) {
    if (batch?.id) batchMap.set(batch.id, batch);
  }
  for (const batch of primary.batches || []) {
    if (batch?.id) batchMap.set(batch.id, batch);
  }
  const rawMerged = batchMap.size > 0 ? Array.from(batchMap.values()) : undefined;
  const hasRealMerged = Boolean(rawMerged?.some((b) => !b.id.startsWith("local-batch-")));
  const mergedBatches =
    rawMerged && hasRealMerged
      ? rawMerged.filter((b) => !b.id.startsWith("local-batch-"))
      : rawMerged;
  const activeMergedBatches = (mergedBatches || []).filter((b) => !b.archived);
  const recomputedTotal =
    activeMergedBatches.length > 0
      ? roundGrams(activeMergedBatches.reduce((sum, b) => sum + (b.weight ?? 0), 0))
      : primary.totalGrams;
  const recomputedRemaining =
    activeMergedBatches.length > 0
      ? roundGrams(activeMergedBatches.reduce((sum, b) => sum + (b.weightRemaining ?? b.weight ?? 0), 0))
      : primary.remainingGrams;

  const mergedShotCount =
    typeof primary.lifetimeShotCount === "number" || typeof secondary.lifetimeShotCount === "number"
      ? Math.max(primary.lifetimeShotCount ?? 0, secondary.lifetimeShotCount ?? 0)
      : undefined;
  const mergedConsumed =
    typeof primary.lifetimeConsumedGrams === "number" || typeof secondary.lifetimeConsumedGrams === "number"
      ? Math.max(primary.lifetimeConsumedGrams ?? 0, secondary.lifetimeConsumedGrams ?? 0)
      : undefined;

  return {
    ...primary,
    region: primary.region || secondary.region,
    farm: primary.farm || secondary.farm,
    altitude: primary.altitude || secondary.altitude,
    cropYear: primary.cropYear || secondary.cropYear,
    baristaNotes: primary.baristaNotes || secondary.baristaNotes,
    ...(primary.bagImageDataUrl || secondary.bagImageDataUrl
      ? { bagImageDataUrl: primary.bagImageDataUrl || secondary.bagImageDataUrl }
      : {}),
    preferredProfileId: primary.preferredProfileId || secondary.preferredProfileId,
    preferredBasket: primary.preferredBasket || secondary.preferredBasket,
    frozenDate: primary.isFrozen ? (primary.frozenDate || secondary.frozenDate) : primary.frozenDate,
    thawedDate: primary.thawedDate || secondary.thawedDate,
    batchId: primary.batchId ?? secondary.batchId,
    ...(mergedBatches ? { batches: mergedBatches } : {}),
    totalGrams: recomputedTotal > 0 ? recomputedTotal : primary.totalGrams,
    remainingGrams: mergedBatches ? recomputedRemaining : primary.remainingGrams,
    scaScore: primary.scaScore ?? secondary.scaScore,
    singleDosePortions:
      primary.singleDosePortions !== undefined
        ? primary.singleDosePortions
        : secondary.singleDosePortions,
    weightTracked: primary.weightTracked !== undefined ? primary.weightTracked : secondary.weightTracked,
    tastingNotes: Array.from(new Set([...(primary.tastingNotes || []), ...(secondary.tastingNotes || [])])),
    ...(mergedShotCount !== undefined ? { lifetimeShotCount: mergedShotCount } : {}),
    ...(mergedConsumed !== undefined ? { lifetimeConsumedGrams: mergedConsumed } : {}),
    updatedAt: tsA >= tsB ? a.updatedAt : b.updatedAt,
  };
}

/**
 * Collapses duplicate bean records (same id, batchId, name+roaster+roastDate,
 * or untracked/non-UUID legacy clones of the same coffee) while keeping
 * distinct tracked lots with different roast dates separate.
 */
export function deduplicateBeans(beans: PantaBean[]): PantaBean[] {
  const result: PantaBean[] = [];

  for (const item of beans) {
    if (!item || typeof item.id !== "string" || typeof item.name !== "string") continue;

    const itemName = normBeanField(item.name);
    const itemRoaster = normBeanField(item.roaster);
    const itemRoast = normRoastDateOnly(item.roastDate);

    const matchIdx = result.findIndex((existing) => {
      if (existing.id === item.id) return true;
      if (existing.batchId && item.batchId && existing.batchId === item.batchId) return true;

      const exName = normBeanField(existing.name);
      const exRoaster = normBeanField(existing.roaster);
      if (!itemName || exName !== itemName || exRoaster !== itemRoaster) return false;

      if (normRoastDateOnly(existing.roastDate) === itemRoast) return true;

      const eitherUntrackedOrSlug =
        existing.weightTracked !== true ||
        item.weightTracked !== true ||
        !BEAN_UUID_REGEX.test(existing.id) ||
        !BEAN_UUID_REGEX.test(item.id);
      return eitherUntrackedOrSlug;
    });

    if (matchIdx === -1) {
      result.push(item);
    } else {
      result[matchIdx] = mergeDuplicatePair(result[matchIdx], item);
    }
  }

  return result;
}

/**
 * Replaces a bean (and any alias IDs from slug->UUID reconciliation) cleanly without duplicates.
 */
export function upsertBeanInList(
  beans: PantaBean[],
  nextBean: PantaBean,
  ...aliasIds: Array<string | undefined>
): PantaBean[] {
  const matchSet = new Set<string>([nextBean.id]);
  for (const id of aliasIds) {
    if (id) matchSet.add(id);
  }

  const nextList: PantaBean[] = [];
  let inserted = false;
  for (const b of beans) {
    if (matchSet.has(b.id)) {
      if (!inserted) {
        nextList.push(nextBean);
        inserted = true;
      }
    } else {
      nextList.push(b);
    }
  }
  if (!inserted) {
    nextList.unshift(nextBean);
  }
  return nextList;
}

export function loadBeansFromStorage(fallback: PantaBean[] = []): PantaBean[] {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = localStorage.getItem(BEANS_STORAGE_KEY) || localStorage.getItem("pantarhei_beans");
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return deduplicateBeans(
          parsed.filter((b: PantaBean) => b && typeof b.id === "string" && typeof b.name === "string")
        );
      }
    }
  } catch {}
  return fallback;
}

export function saveBeansToStorage(beans: PantaBean[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(BEANS_STORAGE_KEY, JSON.stringify(beans));
  } catch {}
}

/**
 * Extracts unique coffee beans from shot history records so historical beans are never lost.
 */
export function extractBeansFromShots(
  shots: Array<{ beanId?: string; beanName?: string; roaster?: string; countryOfOrigin?: string; profileTitle?: string; timestamp?: string | number; tags?: string[] }>
): PantaBean[] {
  const map = new Map<string, PantaBean>();
  for (const s of shots) {
    const name = (s.beanName || "").trim();
    const roaster = (s.roaster || "Decaid Synced").trim();
    const key = `${name.toLowerCase()}::${roaster.toLowerCase()}`;
    if (!name || map.has(key)) continue;

    const beanId = s.beanId || `bean-${name.toLowerCase().replace(/[^a-z0-9]/g, "-")}`;
    const roastDate = typeof s.timestamp === "string"
      ? s.timestamp.split("T")[0]
      : typeof s.timestamp === "number"
      ? formatLocalDateYMD(new Date(s.timestamp))
      : formatLocalDateYMD();

    const bean = createNewBeanEntry({
      id: beanId,
      name,
      roaster,
      countryOfOrigin:
        s.countryOfOrigin ||
        (s.roaster?.toLowerCase().includes("ethiopia") ? "Ethiopia" : "Single Origin"),
      roastDate,
      weightTracked: false,
      totalGrams: 0,
      remainingGrams: 0,
      preferredProfileId: s.profileTitle,
      tastingNotes: s.tags && s.tags.length > 0 ? s.tags : ["Sweet", "Balanced"],
    });
    map.set(key, bean);
  }
  return Array.from(map.values());
}


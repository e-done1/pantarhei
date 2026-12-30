/**
 * PantaRhei Customer (Drinker) Profile & Taste Memory Contracts
 *
 * Tracks coffee preferences, phone/full-name lookup fields, adaptive drink cadence,
 * Bean Cellar recommendation matching, and privacy-safe backup export.
 */

import { generateUUID, type PantaBean } from "./bean.ts";

export type CustomerDrinkStyle =
  | "espresso"
  | "cortado"
  | "flat_white"
  | "cappuccino"
  | "latte"
  | "americano"
  | "filter"
  | "iced"
  | "custom";

export type CustomerMilkPreference =
  | "none"
  | "whole"
  | "oat"
  | "almond"
  | "soy"
  | "skim";

export const CUSTOMER_DRINK_STYLE_LABELS: Record<CustomerDrinkStyle, string> = {
  espresso: "Espresso",
  cortado: "Cortado",
  flat_white: "Flat White",
  cappuccino: "Cappuccino",
  latte: "Latte",
  americano: "Americano",
  filter: "Filter",
  iced: "Iced Coffee",
  custom: "Custom",
};

export const CUSTOMER_MILK_LABELS: Record<CustomerMilkPreference, string> = {
  none: "No Milk / Black",
  whole: "Whole Milk",
  oat: "Oat Milk",
  almond: "Almond Milk",
  soy: "Soy Milk",
  skim: "Skim Milk",
};

export interface CustomerOrderSummary {
  beanName: string;
  roaster: string;
  profileTitle: string;
  drinkStyle: CustomerDrinkStyle | string;
  rating?: number;
  feedbackNote?: string;
  timestamp: number;
}

export interface CustomerDrinkCadence {
  value: number;
  unit: "day" | "week" | "month";
  label: string;
}

export interface CustomerProfile {
  id: string;
  /** Shared person ID when this drinker also has a linked barista profile (`pr:p:<personId>`) */
  personId?: string;
  fullName: string;
  nickname?: string;
  phone?: string;
  phoneDigits: string;
  notes?: string;
  defaultDrinkStyle: CustomerDrinkStyle;
  milkPreference: CustomerMilkPreference;
  preferredBeanIds: string[];
  preferredTerroirTags: string[];
  preferredProfileIds: string[];
  defaultWorkflowId?: string;
  defaultComboId?: string;
  recipeOverrides?: {
    dose?: number;
    targetYield?: number;
  };
  firstDrinkAt?: number;
  lastServedAt?: number;
  totalDrinksServed: number;
  lastShotId?: string;
  lastOrderSummary?: CustomerOrderSummary;
  favoriteShotIds: string[];
  qrToken: string;
  companionDeviceIds: string[];
  createdAt: string;
  updatedAt: string;
}

export const CUSTOMERS_STORAGE_KEY = "pantarhei_customers_v1";
export const ACTIVE_CUSTOMER_STORAGE_KEY = "pantarhei_active_customer_id";

export const CUSTOMERS_STORE_KEY = "customers_v1";
export const ACTIVE_CUSTOMER_STORE_KEY = "active_customer_id";

export function normalizePhoneDigits(raw?: string | null): string {
  return String(raw || "").replace(/[^0-9]/g, "");
}

export function createCustomerQrToken(id?: string): string {
  const raw = (id || generateUUID()).replace(/[^a-zA-Z0-9-]/g, "").slice(0, 16);
  return `pr:c:${raw}`;
}

export function createCustomerProfile(params: {
  fullName: string;
  nickname?: string;
  phone?: string;
  notes?: string;
  defaultDrinkStyle?: CustomerDrinkStyle;
  milkPreference?: CustomerMilkPreference;
  preferredBeanIds?: string[];
  preferredTerroirTags?: string[];
  preferredProfileIds?: string[];
  defaultWorkflowId?: string;
  defaultComboId?: string;
  recipeOverrides?: { dose?: number; targetYield?: number };
  companionDeviceIds?: string[];
  id?: string;
  personId?: string;
  qrToken?: string;
}): CustomerProfile {
  const id = params.id || generateUUID();
  const nowIso = new Date().toISOString();
  const phone = params.phone?.trim() || undefined;
  const rawQr = params.qrToken?.trim();
  const derivedPersonId =
    params.personId?.trim() ||
    (rawQr && rawQr.startsWith("pr:p:") && rawQr.length > 5 ? rawQr.slice(5) : undefined);
  return {
    id,
    ...(derivedPersonId ? { personId: derivedPersonId } : {}),
    fullName: String(params.fullName || "Guest").trim() || "Guest",
    ...(params.nickname?.trim() ? { nickname: params.nickname.trim() } : {}),
    ...(phone ? { phone } : {}),
    phoneDigits: normalizePhoneDigits(phone),
    ...(params.notes?.trim() ? { notes: params.notes.trim() } : {}),
    defaultDrinkStyle: params.defaultDrinkStyle || "espresso",
    milkPreference: params.milkPreference || "none",
    preferredBeanIds: [...(params.preferredBeanIds || [])],
    preferredTerroirTags: [...(params.preferredTerroirTags || [])],
    preferredProfileIds: [...(params.preferredProfileIds || [])],
    ...(params.defaultWorkflowId ? { defaultWorkflowId: params.defaultWorkflowId } : {}),
    ...(params.defaultComboId ? { defaultComboId: params.defaultComboId } : {}),
    ...(params.recipeOverrides ? { recipeOverrides: { ...params.recipeOverrides } } : {}),
    totalDrinksServed: 0,
    favoriteShotIds: [],
    qrToken: params.qrToken || createCustomerQrToken(id),
    companionDeviceIds: [...(params.companionDeviceIds || [])],
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

/**
 * Adaptive drink cadence calculated across the span since the customer's first cup:
 * - < 7 days -> cups / day
 * - 7..59 days -> cups / week
 * - >= 60 days -> cups / month
 */
export function computeCustomerDrinkCadence(
  customer: Pick<CustomerProfile, "totalDrinksServed" | "firstDrinkAt" | "lastServedAt">,
  nowMs: number = Date.now()
): CustomerDrinkCadence {
  const total = Math.max(0, customer.totalDrinksServed || 0);
  if (total === 0) {
    return { value: 0, unit: "day", label: "No drinks logged yet" };
  }

  const startMs = customer.firstDrinkAt || customer.lastServedAt || nowMs;
  const elapsedDays = Math.max(1, (nowMs - startMs) / (1000 * 60 * 60 * 24));

  if (elapsedDays < 7) {
    const val = Math.round((total / elapsedDays) * 10) / 10;
    return { value: val, unit: "day", label: `${val} cups / day` };
  }
  if (elapsedDays < 60) {
    const weeks = elapsedDays / 7;
    const val = Math.round((total / weeks) * 10) / 10;
    return { value: val, unit: "week", label: `${val} cups / week` };
  }
  const months = elapsedDays / 30;
  const val = Math.round((total / months) * 10) / 10;
  return { value: val, unit: "month", label: `${val} cups / month` };
}

export function recordCustomerDrink(
  customer: CustomerProfile,
  order: {
    shotId?: string;
    beanId?: string;
    beanName: string;
    roaster: string;
    profileTitle: string;
    profileId?: string;
    drinkStyle?: CustomerDrinkStyle | string;
    rating?: number;
    feedbackNote?: string;
    markFavorite?: boolean;
    timestamp?: number;
  }
): CustomerProfile {
  const ts = order.timestamp || Date.now();
  const prevCount = customer.totalDrinksServed || 0;
  const nextCount = prevCount + 1;

  const nextFavoriteShots =
    order.shotId && (order.markFavorite || (typeof order.rating === "number" && order.rating >= 8.5))
      ? Array.from(new Set([order.shotId, ...customer.favoriteShotIds])).slice(0, 20)
      : customer.favoriteShotIds;

  const nextPreferredBeans =
    order.markFavorite && order.beanId
      ? Array.from(new Set([order.beanId, ...customer.preferredBeanIds]))
      : customer.preferredBeanIds;

  const profKey = order.profileId || order.profileTitle;
  const nextPreferredProfiles =
    order.markFavorite && profKey
      ? Array.from(new Set([profKey, ...customer.preferredProfileIds]))
      : customer.preferredProfileIds;

  return {
    ...customer,
    firstDrinkAt: customer.firstDrinkAt ? Math.min(customer.firstDrinkAt, ts) : ts,
    lastServedAt: Math.max(customer.lastServedAt || 0, ts),
    totalDrinksServed: nextCount,
    lastShotId: order.shotId || customer.lastShotId,
    lastOrderSummary: {
      beanName: order.beanName,
      roaster: order.roaster,
      profileTitle: order.profileTitle,
      drinkStyle: order.drinkStyle || customer.defaultDrinkStyle,
      rating: order.rating,
      feedbackNote: order.feedbackNote,
      timestamp: ts,
    },
    preferredBeanIds: nextPreferredBeans,
    preferredProfileIds: nextPreferredProfiles,
    favoriteShotIds: nextFavoriteShots,
    updatedAt: new Date().toISOString(),
  };
}

export type CustomerBeanMatchSource = "favorite" | "terroir" | "history";

/**
 * Finds the best available in-stock bean in the Bean Cellar for a customer:
 * 1. First matching `preferredBeanIds` entry that is unarchived with remainingGrams > 0.
 * 2. Fallback: highest scoring in-stock bean matching `preferredTerroirTags`.
 * 3. Fallback: most recently enjoyed in-stock bean from `lastOrderSummary` or attributed `shots`.
 */
export function matchClosestInStockBean(
  customer: CustomerProfile,
  beans: PantaBean[],
  shots?: Array<{
    beanId?: string;
    beanName?: string;
    roaster?: string;
    extras?: Record<string, unknown>;
  }>
): {
  exactBean?: PantaBean;
  recommendedBean?: PantaBean;
  matchedTags: string[];
  matchSource?: CustomerBeanMatchSource;
} {
  const inStock = beans.filter((b) => !b.archived && (b.remainingGrams ?? 0) > 0);

  for (const favId of customer.preferredBeanIds || []) {
    const exact = inStock.find((b) => b.id === favId);
    if (exact) {
      return { exactBean: exact, recommendedBean: exact, matchedTags: [], matchSource: "favorite" };
    }
  }

  const tags = (customer.preferredTerroirTags || [])
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  if (tags.length > 0 && inStock.length > 0) {
    let bestBean: PantaBean | undefined;
    let bestMatched: string[] = [];

    for (const bean of inStock) {
      const haystack = [
        bean.name,
        bean.roaster,
        bean.countryOfOrigin,
        bean.region,
        bean.process,
        bean.roastProfile,
        ...(Array.isArray(bean.varietal) ? bean.varietal : bean.varietal ? [bean.varietal] : []),
        ...(bean.tastingNotes || []),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      const hits = tags.filter((tag) => haystack.includes(tag));
      if (hits.length > bestMatched.length) {
        bestMatched = hits;
        bestBean = bean;
      }
    }

    if (bestBean) {
      return { recommendedBean: bestBean, matchedTags: bestMatched, matchSource: "terroir" };
    }
  }

  if (inStock.length > 0) {
    const findInStockBean = (beanId?: string, beanName?: string, roaster?: string): PantaBean | undefined => {
      if (beanId) {
        const byId = inStock.find((b) => b.id === beanId);
        if (byId) return byId;
      }
      const normName = String(beanName || "").trim().toLowerCase();
      if (!normName) return undefined;
      const normRoaster = String(roaster || "").trim().toLowerCase();
      if (normRoaster) {
        const byNameAndRoaster = inStock.find(
          (b) =>
            String(b.name || "").trim().toLowerCase() === normName &&
            String(b.roaster || "").trim().toLowerCase() === normRoaster
        );
        if (byNameAndRoaster) return byNameAndRoaster;
      }
      return inStock.find((b) => String(b.name || "").trim().toLowerCase() === normName);
    };

    if (customer.lastOrderSummary?.beanName) {
      const fromLast = findInStockBean(
        undefined,
        customer.lastOrderSummary.beanName,
        customer.lastOrderSummary.roaster
      );
      if (fromLast) {
        return { recommendedBean: fromLast, matchedTags: [], matchSource: "history" };
      }
    }

    if (Array.isArray(shots)) {
      for (const shot of shots) {
        const shotCustomerId = (shot.extras as { customerId?: string } | undefined)?.customerId;
        if (shotCustomerId !== customer.id) continue;
        const fromShot = findInStockBean(shot.beanId, shot.beanName, shot.roaster);
        if (fromShot) {
          return { recommendedBean: fromShot, matchedTags: [], matchSource: "history" };
        }
      }
    }
  }

  return { matchedTags: [] };
}

export function anonymizeCustomerForBackup(customer: CustomerProfile): CustomerProfile {
  const { phone: _phone, ...rest } = customer;
  return {
    ...rest,
    phoneDigits: "",
  };
}

export function loadCustomersFromStorage(): CustomerProfile[] {
  try {
    if (typeof localStorage === "undefined") return [];
    const raw = localStorage.getItem(CUSTOMERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomersToStorage(customers: CustomerProfile[]): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(CUSTOMERS_STORAGE_KEY, JSON.stringify(customers));
  } catch {}
}

export function loadActiveCustomerIdFromStorage(): string | null {
  try {
    if (typeof localStorage === "undefined") return null;
    return localStorage.getItem(ACTIVE_CUSTOMER_STORAGE_KEY) || null;
  } catch {
    return null;
  }
}

export function saveActiveCustomerIdToStorage(id: string | null): void {
  try {
    if (typeof localStorage === "undefined") return;
    if (id) {
      localStorage.setItem(ACTIVE_CUSTOMER_STORAGE_KEY, id);
    } else {
      localStorage.removeItem(ACTIVE_CUSTOMER_STORAGE_KEY);
    }
  } catch {}
}

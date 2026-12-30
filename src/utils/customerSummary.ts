import {
  CUSTOMER_DRINK_STYLE_LABELS,
  CUSTOMER_MILK_LABELS,
  computeCustomerDrinkCadence,
  matchClosestInStockBean,
  type CustomerOrderSummary,
  type CustomerProfile,
} from "../types/customer.ts";
import type { PantaBean } from "../types/bean.ts";
import type { ProfileItem } from "../types/profile.ts";
import type { ShotRecord } from "../types/shot.ts";

export interface CustomerSummaryData {
  fullName: string;
  nickname: string | null;
  initials: string;
  roleLabel: "Barista & Drinker" | "Drinker";
  memberSinceLabel: string;
  lastVisitLabel: string;
  totalDrinksServed: number;
  cadenceLabel: string;
  drinkStyleLabel: string;
  milkLabel: string | null;
  preferredProfileTitle: string | null;
  recipeOverrideLabel: string | null;
  terroirTags: string[];
  stockMatch: ReturnType<typeof matchClosestInStockBean>;
  notes: string | null;
  recentShots: ShotRecord[];
  lastOrderFallback: CustomerOrderSummary | null;
  hasUsualRecipe: boolean;
  privatePhone: string | null;
}

function isSameLocalDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function formatCalendarDate(d: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(d);
}

export function formatMemberDate(
  isoOrMs: string | number | undefined,
  nowMs: number = Date.now()
): string {
  if (isoOrMs === undefined || isoOrMs === null || isoOrMs === "") return "—";
  const d = new Date(isoOrMs);
  if (Number.isNaN(d.getTime())) return "—";
  const now = new Date(nowMs);
  if (isSameLocalDay(d, now)) return "Today";
  return formatCalendarDate(d);
}

export function formatLastVisit(
  lastServedAt: number | undefined,
  totalDrinksServed: number,
  nowMs: number = Date.now()
): string {
  if (!lastServedAt || totalDrinksServed <= 0) return "First visit";
  const d = new Date(lastServedAt);
  if (Number.isNaN(d.getTime())) return "First visit";
  const now = new Date(nowMs);
  if (isSameLocalDay(d, now)) return "Today";

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfVisit = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfVisit) / (1000 * 60 * 60 * 24));
  if (diffDays === 1) return "Yesterday";
  if (diffDays >= 2 && diffDays <= 6) return `${diffDays} days ago`;
  return formatCalendarDate(d);
}

function computeInitials(fullName: string): string {
  const parts = String(fullName || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "G";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatRecipeOverride(overrides?: { dose?: number; targetYield?: number }): string | null {
  const dose =
    typeof overrides?.dose === "number" && Number.isFinite(overrides.dose) && overrides.dose > 0
      ? overrides.dose
      : undefined;
  const targetYield =
    typeof overrides?.targetYield === "number" &&
    Number.isFinite(overrides.targetYield) &&
    overrides.targetYield > 0
      ? overrides.targetYield
      : undefined;
  if (dose !== undefined && targetYield !== undefined) {
    return `${dose.toFixed(1)}g → ${targetYield.toFixed(1)}g`;
  }
  if (dose !== undefined) return `${dose.toFixed(1)}g dose`;
  if (targetYield !== undefined) return `${targetYield.toFixed(1)}g yield`;
  return null;
}

/**
 * Builds drinker summary data for shared displays.
 * Never exposes `phone` or `phoneDigits` unless `options.includePrivateDetails` is explicitly true (Admin Barista).
 */
export function buildCustomerSummaryData(
  customer: CustomerProfile,
  beans: PantaBean[],
  profiles: ProfileItem[],
  shots: ShotRecord[],
  nowMs: number = Date.now(),
  options?: { includePrivateDetails?: boolean }
): CustomerSummaryData {
  const totalDrinksServed = Math.max(0, customer.totalDrinksServed || 0);
  const cadence = computeCustomerDrinkCadence(customer, nowMs);

  const rawPrefProfile = customer.preferredProfileIds?.[0]?.trim();
  const matchedProfile = rawPrefProfile
    ? profiles.find(
        (p) =>
          p.id === rawPrefProfile ||
          p.title.toLowerCase() === rawPrefProfile.toLowerCase()
      )
    : undefined;
  const preferredProfileTitle = matchedProfile?.title || rawPrefProfile || null;
  const recipeOverrideLabel = formatRecipeOverride(customer.recipeOverrides);
  const terroirTags = (customer.preferredTerroirTags || [])
    .map((t) => t.trim())
    .filter(Boolean);

  const recentShots = shots
    .filter((s) => (s.extras as { customerId?: string } | undefined)?.customerId === customer.id)
    .slice(0, 8);

  const stockMatch = matchClosestInStockBean(customer, beans, recentShots);

  const lastOrderFallback =
    recentShots.length === 0 && customer.lastOrderSummary
      ? {
          beanName: customer.lastOrderSummary.beanName,
          roaster: customer.lastOrderSummary.roaster,
          profileTitle: customer.lastOrderSummary.profileTitle,
          drinkStyle: customer.lastOrderSummary.drinkStyle,
          rating: customer.lastOrderSummary.rating,
          feedbackNote: customer.lastOrderSummary.feedbackNote,
          timestamp: customer.lastOrderSummary.timestamp,
        }
      : null;

  const hasUsualRecipe = Boolean(
    stockMatch.exactBean ||
      stockMatch.recommendedBean ||
      preferredProfileTitle ||
      recipeOverrideLabel ||
      customer.defaultWorkflowId
  );

  return {
    fullName: customer.fullName,
    nickname: customer.nickname?.trim() || null,
    initials: computeInitials(customer.fullName),
    roleLabel: customer.personId ? "Barista & Drinker" : "Drinker",
    memberSinceLabel: formatMemberDate(customer.createdAt, nowMs),
    lastVisitLabel: formatLastVisit(customer.lastServedAt, totalDrinksServed, nowMs),
    totalDrinksServed,
    cadenceLabel: cadence.label,
    drinkStyleLabel:
      CUSTOMER_DRINK_STYLE_LABELS[customer.defaultDrinkStyle] || customer.defaultDrinkStyle,
    milkLabel:
      customer.milkPreference !== "none"
        ? CUSTOMER_MILK_LABELS[customer.milkPreference] || customer.milkPreference
        : null,
    preferredProfileTitle,
    recipeOverrideLabel,
    terroirTags,
    stockMatch,
    notes: customer.notes?.trim() || null,
    recentShots,
    lastOrderFallback,
    hasUsualRecipe,
    privatePhone: options?.includePrivateDetails ? customer.phone?.trim() || null : null,
  };
}

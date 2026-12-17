/**
 * PantaRhei Customer Search & Dual Index Engine
 *
 * Indexes customers by:
 * 1. NFD diacritic-normalized full name & nickname tokens
 * 2. Digits-only normalized phone number (prefix + trailing suffix lookup)
 * 3. Drink style, milk preference, and hospitality notes
 */

import {
  CUSTOMER_DRINK_STYLE_LABELS,
  CUSTOMER_MILK_LABELS,
  normalizePhoneDigits,
  type CustomerProfile,
} from "../types/customer.ts";

function normalizeText(value?: string): string {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function classifyQuickAddQuery(rawQuery: string): {
  kind: "phone" | "name";
  value: string;
} {
  const trimmed = rawQuery.trim();
  const digits = normalizePhoneDigits(trimmed);
  const nonPhoneChars = trimmed.replace(/[0-9+\-().\s]/g, "");
  if (digits.length >= 4 && nonPhoneChars.length === 0) {
    return { kind: "phone", value: trimmed };
  }
  return { kind: "name", value: trimmed };
}

interface IndexedCustomer {
  customer: CustomerProfile;
  normalizedName: string;
  nameTokens: string[];
  phoneDigits: string;
  prefTokens: string[];
}

export class CustomerSearchIndex {
  private readonly entries: IndexedCustomer[];

  constructor(customers: CustomerProfile[]) {
    this.entries = customers.map((customer) => {
      const normalizedName = normalizeText(
        `${customer.fullName} ${customer.nickname || ""}`
      );
      const nameTokens = normalizedName.split(/\s+/).filter(Boolean);
      const phoneDigits = customer.phoneDigits || normalizePhoneDigits(customer.phone);
      const prefText = normalizeText(
        [
          customer.defaultDrinkStyle,
          CUSTOMER_DRINK_STYLE_LABELS[customer.defaultDrinkStyle],
          customer.milkPreference,
          CUSTOMER_MILK_LABELS[customer.milkPreference],
          customer.notes,
          ...(customer.preferredTerroirTags || []),
        ]
          .filter(Boolean)
          .join(" ")
      );
      const prefTokens = prefText.split(/\s+/).filter(Boolean);

      return {
        customer,
        normalizedName,
        nameTokens,
        phoneDigits,
        prefTokens,
      };
    });
  }

  public search(rawQuery: string): CustomerProfile[] {
    const trimmed = rawQuery.trim();
    if (!trimmed) {
      return [...this.entries]
        .map((e) => e.customer)
        .sort((a, b) => {
          const servedDiff = (b.lastServedAt || 0) - (a.lastServedAt || 0);
          if (servedDiff !== 0) return servedDiff;
          return a.fullName.localeCompare(b.fullName);
        });
    }

    const queryDigits = normalizePhoneDigits(trimmed);
    const nonPhoneChars = trimmed.replace(/[0-9+\-().\s]/g, "");
    const isPureDigitsQuery = queryDigits.length > 0 && nonPhoneChars.length === 0;

    const queryTokens = normalizeText(trimmed).split(/\s+/).filter(Boolean);

    const scored: Array<{ customer: CustomerProfile; score: number }> = [];

    for (const entry of this.entries) {
      let score = 0;

      if (isPureDigitsQuery && entry.phoneDigits) {
        if (entry.phoneDigits === queryDigits) {
          score = 100;
        } else if (entry.phoneDigits.startsWith(queryDigits)) {
          score = 80;
        } else if (entry.phoneDigits.endsWith(queryDigits)) {
          score = 70;
        } else if (entry.phoneDigits.includes(queryDigits)) {
          score = 50;
        }
      }

      if (score === 0 && queryTokens.length > 0) {
        const allTokensMatch = queryTokens.every((qt) => {
          const qtDigits = normalizePhoneDigits(qt);
          const nameHit = entry.nameTokens.some((nt) => nt.startsWith(qt) || nt.includes(qt));
          const prefHit = entry.prefTokens.some((pt) => pt.startsWith(qt) || pt.includes(qt));
          const phoneHit =
            qtDigits.length >= 2 && entry.phoneDigits.includes(qtDigits);
          return nameHit || prefHit || phoneHit;
        });

        if (allTokensMatch) {
          const fullStart = entry.normalizedName.startsWith(queryTokens[0]);
          score = fullStart ? 90 : 60;
        }
      }

      if (score > 0) {
        scored.push({ customer: entry.customer, score });
      }
    }

    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const servedDiff = (b.customer.lastServedAt || 0) - (a.customer.lastServedAt || 0);
      if (servedDiff !== 0) return servedDiff;
      return a.customer.fullName.localeCompare(b.customer.fullName);
    });

    return scored.map((s) => s.customer);
  }
}

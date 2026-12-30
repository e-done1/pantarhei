import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  buildCustomerSummaryData,
  formatLastVisit,
  formatMemberDate,
} from "../src/utils/customerSummary.ts";
import { createCustomerProfile } from "../src/types/customer.ts";
import type { PantaBean } from "../src/types/bean.ts";
import type { ProfileItem } from "../src/types/profile.ts";
import type { ShotRecord } from "../src/types/shot.ts";

const NOW = new Date(2026, 11, 30, 15, 0, 0).getTime(); // Dec 30, 2026 15:00 local

test("formatMemberDate and formatLastVisit handle relative and calendar dates", () => {
  assert.equal(formatMemberDate(undefined, NOW), "—");
  assert.equal(formatMemberDate("not-a-date", NOW), "—");
  assert.equal(formatMemberDate(new Date(2026, 11, 30, 9, 0, 0).toISOString(), NOW), "Today");
  assert.equal(formatMemberDate(new Date(2026, 10, 15, 12, 0, 0).toISOString(), NOW), "Nov 15, 2026");

  assert.equal(formatLastVisit(undefined, 0, NOW), "First visit");
  assert.equal(formatLastVisit(NOW, 0, NOW), "First visit");
  assert.equal(formatLastVisit(new Date(2026, 11, 30, 8, 30, 0).getTime(), 3, NOW), "Today");
  assert.equal(formatLastVisit(new Date(2026, 11, 29, 18, 0, 0).getTime(), 3, NOW), "Yesterday");
  assert.equal(formatLastVisit(new Date(2026, 11, 26, 12, 0, 0).getTime(), 3, NOW), "4 days ago");
  assert.equal(formatLastVisit(new Date(2026, 10, 1, 12, 0, 0).getTime(), 3, NOW), "Nov 1, 2026");
});

test("buildCustomerSummaryData populates stats, preferences, stock match, and omits phone numbers", () => {
  const secretPhone = "054-987-6543";
  const customer = {
    ...createCustomerProfile({
      fullName: "Idan Gafni",
      nickname: "Ido",
      phone: secretPhone,
      notes: "Loves juicy florals",
      defaultDrinkStyle: "flat_white",
      milkPreference: "oat",
      preferredBeanIds: ["bean-1"],
      preferredTerroirTags: ["Ethiopia", "Washed"],
      preferredProfileIds: ["prof-1"],
      recipeOverrides: { dose: 18.5, targetYield: 38 },
      personId: "shared123",
    }),
    createdAt: new Date(2026, 11, 1, 10, 0, 0).toISOString(),
    firstDrinkAt: new Date(2026, 11, 2, 10, 0, 0).getTime(),
    lastServedAt: new Date(2026, 11, 29, 10, 0, 0).getTime(),
    totalDrinksServed: 8,
  };

  const beans = [
    {
      id: "bean-1",
      name: "Worka Sakaro",
      roaster: "La Cabra",
      remainingGrams: 180,
      totalGrams: 250,
      archived: false,
    },
  ] as unknown as PantaBean[];

  const profiles = [
    {
      id: "prof-1",
      title: "Peony Flow",
      steps: [],
    },
  ] as unknown as ProfileItem[];

  const shots = [
    {
      id: "shot-1",
      beanName: "Worka Sakaro",
      profileTitle: "Peony Flow",
      dateFormatted: "Dec 29",
      actualDose: 18.5,
      actualYield: 38.2,
      rating: 9.0,
      extras: { customerId: customer.id },
    },
    {
      id: "shot-other",
      beanName: "Other Bean",
      profileTitle: "Other",
      dateFormatted: "Dec 29",
      actualDose: 18,
      actualYield: 36,
      rating: 7.0,
      extras: { customerId: "someone-else" },
    },
  ] as unknown as ShotRecord[];

  const summary = buildCustomerSummaryData(customer, beans, profiles, shots, NOW);

  assert.equal(summary.fullName, "Idan Gafni");
  assert.equal(summary.nickname, "Ido");
  assert.equal(summary.initials, "IG");
  assert.equal(summary.roleLabel, "Barista & Drinker");
  assert.equal(summary.memberSinceLabel, "Dec 1, 2026");
  assert.equal(summary.lastVisitLabel, "Yesterday");
  assert.equal(summary.totalDrinksServed, 8);
  assert.equal(summary.drinkStyleLabel, "Flat White");
  assert.equal(summary.milkLabel, "Oat Milk");
  assert.equal(summary.preferredProfileTitle, "Peony Flow");
  assert.equal(summary.recipeOverrideLabel, "18.5g → 38.0g");
  assert.equal(summary.stockMatch.exactBean?.name, "Worka Sakaro");
  assert.equal(summary.notes, "Loves juicy florals");
  assert.equal(summary.recentShots.length, 1);
  assert.equal(summary.recentShots[0].id, "shot-1");
  assert.equal(summary.lastOrderFallback, null);
  assert.equal(summary.hasUsualRecipe, true);

  const serialized = JSON.stringify(summary);
  assert.equal(serialized.includes(secretPhone), false);
  assert.equal(serialized.includes("0549876543"), false);
  assert.equal(summary.privatePhone, null);

  // Admin Barista explicit opt-in exposes privatePhone
  const adminSummary = buildCustomerSummaryData(customer, beans, profiles, shots, NOW, {
    includePrivateDetails: true,
  });
  assert.equal(adminSummary.privatePhone, secretPhone);
});

test("buildCustomerSummaryData falls back to lastOrderSummary when no matching shots exist", () => {
  const customer = {
    ...createCustomerProfile({
      fullName: "Maya",
      defaultDrinkStyle: "espresso",
      milkPreference: "none",
    }),
    totalDrinksServed: 1,
    lastServedAt: NOW,
    lastOrderSummary: {
      beanName: "El Diviso",
      roaster: "Dak",
      profileTitle: "Turbo",
      drinkStyle: "espresso",
      rating: 8.5,
      feedbackNote: "Syrupy",
      timestamp: NOW,
    },
  };

  const summary = buildCustomerSummaryData(customer, [], [], [], NOW);
  assert.equal(summary.roleLabel, "Drinker");
  assert.equal(summary.milkLabel, null);
  assert.equal(summary.initials, "MA");
  assert.equal(summary.hasUsualRecipe, false);
  assert.equal(summary.recentShots.length, 0);
  assert.equal(summary.lastOrderFallback?.beanName, "El Diviso");
  assert.equal(summary.lastOrderFallback?.feedbackNote, "Syrupy");
});

test("static privacy audit ensures phone numbers are never rendered in drinker summary views", () => {
  const root = process.cwd();
  const panelSrc = fs.readFileSync(
    path.join(root, "src/components/CustomerSummaryPanel.tsx"),
    "utf8"
  );
  const modalSrc = fs.readFileSync(
    path.join(root, "src/components/CustomerSummaryModal.tsx"),
    "utf8"
  );
  const drawerSrc = fs.readFileSync(
    path.join(root, "src/components/CustomerDrawerModal.tsx"),
    "utf8"
  );

  assert.equal(/\.phone\b|phoneDigits/.test(panelSrc), false);
  assert.equal(/\.phone\b|phoneDigits/.test(modalSrc), false);
  assert.equal(/c\.phone|selectedCustomer\.phone/.test(drawerSrc), false);
});

test("buildCustomerSummaryData matches in-stock bean from drink history when no explicit favorites are set", () => {
  const customer = {
    ...createCustomerProfile({
      fullName: "Idan Gafni",
      defaultDrinkStyle: "espresso",
      milkPreference: "none",
    }),
    totalDrinksServed: 1,
    lastServedAt: NOW,
    lastOrderSummary: {
      beanName: "El Diviso",
      roaster: "Peony",
      profileTitle: "Peony/FlowHUNB1.8",
      drinkStyle: "espresso",
      timestamp: NOW,
    },
  };

  const inStockBean = {
    id: "bean-el-diviso",
    name: "El Diviso",
    roaster: "Peony",
    remainingGrams: 140,
    totalGrams: 250,
    archived: false,
  } as unknown as PantaBean;

  const summary = buildCustomerSummaryData(customer, [inStockBean], [], [], NOW);
  assert.equal(summary.stockMatch.exactBean, undefined);
  assert.equal(summary.stockMatch.recommendedBean?.name, "El Diviso");
  assert.equal(summary.stockMatch.matchSource, "history");
  assert.equal(summary.hasUsualRecipe, true);

  // Empty/archived bean must NOT match
  const emptyBean = { ...inStockBean, remainingGrams: 0 } as unknown as PantaBean;
  const archivedBean = { ...inStockBean, archived: true } as unknown as PantaBean;
  const noMatchSummary = buildCustomerSummaryData(customer, [emptyBean, archivedBean], [], [], NOW);
  assert.equal(noMatchSummary.stockMatch.recommendedBean, undefined);
  assert.equal(noMatchSummary.stockMatch.matchSource, undefined);
});

test("CustomerSummaryModal exposes full guest switching methods without exposing phone numbers", () => {
  const modalSrc = fs.readFileSync(
    path.join(process.cwd(), "src/components/CustomerSummaryModal.tsx"),
    "utf8"
  );
  assert.equal(modalSrc.includes("onOpenScanQr"), true);
  assert.equal(modalSrc.includes("showCompanionQr"), true);
  assert.equal(modalSrc.includes("onOpenDirectory"), true);
  assert.equal(modalSrc.includes("onOpenAddCustomer"), true);
  assert.equal(modalSrc.includes("onSelectCustomer"), true);
  assert.equal(/\.phone\b|phoneDigits/.test(modalSrc), false);
});

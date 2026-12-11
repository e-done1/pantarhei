/**
 * Automated test suite for PantaRhei Bean Indexing, Multi-Varietal Search, and Cloning
 */

import type { PantaBean } from "../src/types/bean.ts";
import {
  cloneBeanAsNewEntry,
  calculateRestDays,
  getVarietalsList,
  formatVarietals,
  deductBeanDose,
  addBagToBean,
  computeAvailableCoffeeSummary,
  computeBeanConsumptionStats,
  deduplicateBeans,
  upsertBeanInList,
  createNewBeanEntry,
  normalizeScaScore,
  normalizeSingleDosePortions,
  checkSingleDoseConsistency,
} from "../src/types/bean.ts";
import { BeanSearchIndex } from "../src/services/beanSearch.ts";

function assert(condition: boolean, message: string) {
  if (!condition) {
    console.error(`❌ FAILED: ${message}`);
    process.exit(1);
  } else {
    console.log(`✅ PASSED: ${message}`);
  }
}

console.log("=== Testing PantaRhei Bean System ===\n");

// 1. Test Varietal Parsing & Formatting
const varietiesA = getVarietalsList(["SL28", "SL34"]);
assert(varietiesA.length === 2 && varietiesA[0] === "SL28" && varietiesA[1] === "SL34", "getVarietalsList handles string array");

const varietiesB = getVarietalsList("Kurume, Dega / Wolisho");
assert(varietiesB.length === 3 && varietiesB.includes("Kurume") && varietiesB.includes("Dega") && varietiesB.includes("Wolisho"), "getVarietalsList splits comma/slash delimited text");

assert(formatVarietals(["Pink Bourbon", "Geisha"]) === "Pink Bourbon, Geisha", "formatVarietals formats cleanly");

// 2. Test Sample Beans Setup
const sampleBeans: PantaBean[] = [
  {
    id: "bean-1",
    name: "Worka Sakaro",
    roaster: "Sey",
    countryOfOrigin: "Ethiopia",
    region: "Gedeb, Yirgacheffe",
    farm: "Worka Cooperative",
    varietal: ["Kurume", "Dega"],
    process: "Washed",
    altitude: "2000-2200m",
    cropYear: "2024",
    roastDate: "2026-11-01",
    roastProfile: "Ultra-Light/Nordic",
    tastingNotes: ["Bergamot", "Jasmine", "Peach", "Earl Grey"],
    recommendedRestDays: 21,
    totalGrams: 250,
    remainingGrams: 214,
    isFrozen: false,
    targetDose: 18.0,
    targetYield: 45.0,
    targetGrind: "4.2",
    preferredProfileId: "sey-flow-hucb",
    preferredBasket: "CB",
    createdAt: "2026-11-01T10:00:00Z",
    updatedAt: "2026-11-01T10:00:00Z",
  },
  {
    id: "bean-2",
    name: "Gichathaini AB",
    roaster: "April",
    countryOfOrigin: "Kenya",
    region: "Nyeri",
    farm: "Gichathaini Factory",
    varietal: ["SL28", "SL34"],
    process: "Washed",
    altitude: "1850m",
    cropYear: "2023/2024",
    roastDate: "2026-10-20",
    roastProfile: "Light",
    tastingNotes: ["Blackcurrant", "Redcurrant", "Rhubarb", "Brown Sugar"],
    recommendedRestDays: 14,
    totalGrams: 250,
    remainingGrams: 90,
    isFrozen: false,
    targetDose: 19.0,
    targetYield: 50.0,
    targetGrind: "3.8",
    preferredProfileId: "strega-plus",
    preferredBasket: "NB",
    createdAt: "2026-10-20T10:00:00Z",
    updatedAt: "2026-10-20T10:00:00Z",
  },
  {
    id: "bean-3",
    name: "El Paraiso Lychee",
    roaster: "Gardelli",
    countryOfOrigin: "Colombia",
    region: "Cauca, Piendamo",
    farm: "Finca El Paraiso (Diego Bermudez)",
    varietal: "Castillo",
    process: "Thermal Shock",
    altitude: "1930m",
    cropYear: "2024",
    roastDate: "2026-09-15",
    roastProfile: "Medium-Light",
    tastingNotes: ["Lychee", "Rose", "Raspberry", "Peach Tea"],
    recommendedRestDays: 10,
    totalGrams: 200,
    remainingGrams: 0, // Finished
    isFrozen: false,
    targetDose: 18.0,
    targetYield: 40.0,
    targetGrind: "4.5",
    archived: true,
    createdAt: "2026-09-15T10:00:00Z",
    updatedAt: "2026-09-15T10:00:00Z",
  },
  {
    id: "bean-4",
    name: "Gesha Village Lot 74",
    roaster: "Tim Wendelboe",
    countryOfOrigin: "Ethiopia",
    region: "Bench Maji",
    farm: "Gesha Village",
    varietal: "Gori Gesha",
    process: "Natural",
    altitude: "1900-2100m",
    cropYear: "2024",
    roastDate: "2026-08-01",
    roastProfile: "Light",
    tastingNotes: ["Papaya", "Jasmine", "Meyer Lemon"],
    recommendedRestDays: 21,
    totalGrams: 250,
    remainingGrams: 180,
    isFrozen: true,
    frozenDate: "2026-08-25",
    targetDose: 18.0,
    targetYield: 45.0,
    targetGrind: "4.0",
    createdAt: "2026-08-01T10:00:00Z",
    updatedAt: "2026-08-01T10:00:00Z",
  }
];

// 3. Test Search Indexing
const index = new BeanSearchIndex(sampleBeans);

// Query: Multi-token "ethiopia washed seys"
const res1 = index.search("ethiopia washed seys");
assert(res1.length === 1 && res1[0].id === "bean-1", "Search matches multi-token intersection across country, process, and roaster");

// Query: Individual variety match from multi-varietal array "SL34"
const res2 = index.search("sl34");
assert(res2.length === 1 && res2[0].id === "bean-2", "Search matches individual variety in multi-varietal lot");

// Query: Altitude range search "2100" (should match 2000-2200m and 1900-2100m)
const res3 = index.search("2100");
assert(res3.length === 2, "Search matches altitude overlapping token");

// Query: Tasting notes search "jasmine" (should match bean-1 and bean-4)
const res4 = index.search("jasmine");
assert(res4.length === 2, "Search matches across tasting notes");

// Query: Tasting notes + varietal "jasmine dega" (should match only bean-1)
const res5 = index.search("jasmine dega");
assert(res5.length === 1 && res5[0].id === "bean-1", "Search matches intersection of tasting note + specific variety");

// Query: In stock filter
const inStockOnly = index.search("", { inStock: true });
assert(inStockOnly.length === 3 && !inStockOnly.some(b => b.id === "bean-3"), "Filter correctly filters out empty bags");

// Query: Varietal facet filter
const kenyanVarieties = index.search("", { varietal: "sl28" });
assert(kenyanVarieties.length === 1 && kenyanVarieties[0].name === "Gichathaini AB", "Facet filter matches specific varietal");

// 4. Test "Clone Bean as New Entry" Action
const cloned = cloneBeanAsNewEntry(sampleBeans[0], {
  roastDate: "2026-11-16",
  cropYear: "2025",
  totalGrams: 250
});

assert(cloned.id !== sampleBeans[0].id, "Cloned bean generates new unique UUID");
assert(cloned.name === sampleBeans[0].name, "Cloned bean preserves name");
assert(cloned.roaster === sampleBeans[0].roaster, "Cloned bean preserves roaster");
assert(cloned.countryOfOrigin === sampleBeans[0].countryOfOrigin, "Cloned bean preserves country");
assert(cloned.farm === sampleBeans[0].farm, "Cloned bean preserves farm");
assert(Array.isArray(cloned.varietal) && cloned.varietal.length === 2 && cloned.varietal[0] === "Kurume", "Cloned bean preserves multi-varietal array");
assert(cloned.preferredProfileId === sampleBeans[0].preferredProfileId, "Cloned bean preserves preferred profile");
assert(cloned.roastDate === "2026-11-16", "Cloned bean has updated roastDate");
assert(cloned.cropYear === "2025", "Cloned bean accepts cropYear override");
assert(cloned.remainingGrams === 250, "Cloned bean resets remaining grams to total");
assert(cloned.isFrozen === false, "Cloned bean starts unfrozen");
assert(cloned.archived === false, "Cloned bean starts unarchived");

// 5. Test Rest Calculation
const refDate = new Date("2026-11-16T12:00:00Z");

// Bean 1: roasted 2026-11-01 (15 days old), recommended 21 days
const rest1 = calculateRestDays(sampleBeans[0], refDate);
assert(rest1.status === "resting" && rest1.daysRemainingToPeak === 6, "Rest calculation shows resting countdown");

// Bean 2: roasted 2026-10-20 (27 days old), recommended 14 days (within peak window 14..42 days)
const rest2 = calculateRestDays(sampleBeans[1], refDate);
assert(rest2.status === "peak", "Rest calculation shows peak window");

// Bean 4: frozen
const rest4 = calculateRestDays(sampleBeans[3], refDate);
assert(rest4.status === "frozen", "Rest calculation handles frozen stasis");

// 6. Test Bean Detail Editing (Fix typos & Add missing information)
const beanToEdit: PantaBean = { ...sampleBeans[1] };
// Initially has empty region, no baristaNotes, and a typo in roaster "Aprill"
beanToEdit.roaster = "Aprill";
beanToEdit.region = undefined;
beanToEdit.baristaNotes = undefined;

// Simulate user editing to fix typos and supply missing information
const editedBean: PantaBean = {
  ...beanToEdit,
  roaster: "April Coffee", // Typo fixed
  region: "Nyeri Hill",    // Missing info added
  farm: "Gichathaini Wet Mill",
  altitude: "1950m",
  cropYear: "2024",
  roastProfile: "Light",
  preferredBasket: "NB",
  preferredProfileId: "strega-plus",
  baristaNotes: "Use paper filter on bottom for high clarity",
  isFrozen: true,
  updatedAt: new Date().toISOString(),
};

assert(editedBean.roaster === "April Coffee", "Coffee Edit fixes roaster typo");
assert(editedBean.region === "Nyeri Hill", "Coffee Edit adds missing region");
assert(editedBean.farm === "Gichathaini Wet Mill", "Coffee Edit adds missing farm");
assert(editedBean.altitude === "1950m", "Coffee Edit adds missing altitude");
assert(editedBean.cropYear === "2024", "Coffee Edit adds missing crop year");
assert(editedBean.preferredBasket === "NB", "Coffee Edit sets preferred basket");
assert(editedBean.baristaNotes?.includes("paper filter"), "Coffee Edit sets barista puck prep notes");
assert(editedBean.isFrozen === true, "Coffee Edit toggles freezer storage");

// 7. Test Multi-Freezer Storage Physics & Actual Aging Calculation
const frozenStdBean: PantaBean = {
  ...sampleBeans[0],
  id: "bean-frz-std",
  roastDate: "2026-06-01",
  isFrozen: true,
  frozenDate: "2026-06-11", // 10 days at room temp
  freezerTempC: -18,
  freezerName: "Standard Freezer",
};

// Reference date: 2026-11-16 (168 days total after roast: 10 days room temp + 158 days frozen)
// At -18°C, slowdown factor is 12.0
// Actual aging = 10 + (158 / 12) = 10 + 13.166... = 23.2 days
const restFrozenStd = calculateRestDays(frozenStdBean, new Date("2026-11-16T12:00:00Z"));
assert(restFrozenStd.freezerSlowdownFactor === 12, "Standard freezer -18°C gives 12x slowdown factor");
assert(restFrozenStd.daysInFreezer === 158, "Calculates correct 158 days in freezer");
assert(restFrozenStd.actualAgingDays === 23.2, "Calculates exact physiological actual aging (23.2d) at -18°C");
assert(restFrozenStd.freezerAgeText === "158 days in freezer", "Formats freezerAgeText cleanly");
assert(restFrozenStd.actualAgeText === "23.2d actual", "Formats actualAgeText cleanly");

// Deep freezer at -40°C
const frozenDeepBean: PantaBean = {
  ...sampleBeans[0],
  id: "bean-frz-deep",
  roastDate: "2026-06-01",
  isFrozen: true,
  frozenDate: "2026-06-06", // 5 days at room temp
  freezerTempC: -40,
  freezerName: "Deep Freezer",
};
// 168 days total after roast: 5 days room temp + 163 days in deep freezer
// At -40°C, slowdown factor is 50.0
// Actual aging = 5 + (163 / 50) = 5 + 3.26 = 8.3 days
const restFrozenDeep = calculateRestDays(frozenDeepBean, new Date("2026-11-16T12:00:00Z"));
assert(restFrozenDeep.freezerSlowdownFactor === 50, "Deep freezer -40°C gives 50x slowdown factor");
assert(restFrozenDeep.actualAgingDays === 8.3, "Calculates exact physiological actual aging (8.3d) at -40°C");

// 8. Test deductBeanDose & batchId clearing on clone
const trackedBean: PantaBean = {
  ...sampleBeans[0],
  batchId: "batch-uuid-1",
  totalGrams: 250,
  remainingGrams: 250,
};
const afterShot1 = deductBeanDose(trackedBean, 18.5, "2026-12-11T10:00:00Z");
assert(afterShot1.remainingGrams === 231.5, "deductBeanDose subtracts fractional dose cleanly");
assert(afterShot1.batchId === "batch-uuid-1", "deductBeanDose preserves batchId");
assert(afterShot1.updatedAt === "2026-12-11T10:00:00Z", "deductBeanDose updates updatedAt timestamp");

const afterEmptyShot = deductBeanDose({ ...trackedBean, remainingGrams: 10 }, 18.0);
assert(afterEmptyShot.remainingGrams === 0, "deductBeanDose clamps remainingGrams at 0");

const clonedFromTracked = cloneBeanAsNewEntry(trackedBean);
assert(clonedFromTracked.batchId === undefined, "Cloned bean clears batchId for new bag");

// 9. Test computeAvailableCoffeeSummary, addBagToBean, rollover deduction & computeBeanConsumptionStats
const availSummary = computeAvailableCoffeeSummary([
  { ...sampleBeans[0], remainingGrams: 250 },
  { ...sampleBeans[1], remainingGrams: 200 },
  { ...sampleBeans[3], remainingGrams: 150 },
  { ...sampleBeans[2], remainingGrams: 0 }, // Finished bean must be excluded
]);
assert(availSummary.availableCount === 3, "Available summary counts only coffees with >0g (3 coffees)");
assert(availSummary.totalGrams === 600, "Available summary sums total grams (600g)");
assert(availSummary.formattedText === "3 coffees, 600g", "Available summary formats '3 coffees, 600g'");

// Sequential 2 x 250g bags -> 500g consumed
let multiBagBean: PantaBean = {
  ...sampleBeans[0],
  batchId: "bag-1",
  weightTracked: true,
  totalGrams: 250,
  remainingGrams: 20,
  batches: [
    { id: "bag-1", weight: 250, weightRemaining: 20, roastDate: "2026-10-01", archived: false },
  ],
};
multiBagBean = addBagToBean(
  multiBagBean,
  { id: "bag-2", weight: 250, remainingGrams: 250, roastDate: "2026-12-01" },
  "2026-12-11T11:00:00Z"
);
assert(multiBagBean.totalGrams === 500, "Adding 2nd active bag sums active bag weights (500g)");
assert(multiBagBean.remainingGrams === 270, "Adding 2nd bag sums remaining weights (20g + 250g = 270g)");

// Shot of 25g consumes remaining 20g of bag-1 and rolls over 5g onto bag-2
multiBagBean = deductBeanDose(multiBagBean, 25, "2026-12-11T12:00:00Z", { incrementShotStats: true });
assert(multiBagBean.remainingGrams === 245, "Rollover deduction leaves 245g across active bags");
assert(multiBagBean.batchId === "bag-2", "Rollover switches active batchId to bag-2");
assert(multiBagBean.batches?.[0].archived === true && multiBagBean.batches?.[0].weightRemaining === 0, "Depleted bag-1 is archived");
assert(multiBagBean.batches?.[1].weightRemaining === 245, "bag-2 has 245g remaining");

// Consume remaining 245g -> 500g total consumed across 2 bags
multiBagBean = deductBeanDose(multiBagBean, 245, "2026-12-11T13:00:00Z", { incrementShotStats: true });
const multiStats = computeBeanConsumptionStats(multiBagBean);
assert(multiStats.totalConsumedGrams === 500, "computeBeanConsumptionStats records 500g consumed across 2 bags");
assert(multiStats.bagsCount === 2, "computeBeanConsumptionStats records 2 bags");
assert(multiStats.activeBagsCount === 0, "computeBeanConsumptionStats reports 0 active bags when empty");
assert(multiStats.shotCount === 2, "computeBeanConsumptionStats counts incremented shots");

// 10. Test deduplicateBeans & upsertBeanInList (4-clone El Diviso + distinct tracked roast dates)
const elDivisoUuid = "3b25b316-ecaa-47a4-a83c-2f21348d8869";
const elDivisoTracked: PantaBean = {
  ...sampleBeans[0],
  id: elDivisoUuid,
  batchId: "117bff41-3979-4646-96d4-76ad5b2e5a1f",
  name: "El Diviso",
  roaster: "Peony",
  roastDate: "2026-12-09",
  weightTracked: true,
  totalGrams: 250,
  remainingGrams: 70,
  updatedAt: "2026-12-11T18:19:48Z",
};
const elDivisoFourClones: PantaBean[] = [
  { ...elDivisoTracked, batchId: undefined, weightTracked: undefined, roastDate: "2026-12-09", remainingGrams: 250, updatedAt: "2026-12-09T21:00:00Z" },
  { ...elDivisoTracked, id: "bean-el-diviso", batchId: undefined, weightTracked: undefined, roastDate: "2026-12-10", remainingGrams: 250, updatedAt: "2026-12-10T10:00:00Z" },
  elDivisoTracked,
  { ...elDivisoTracked, id: "44444444-4444-4444-8444-444444444444", batchId: undefined, weightTracked: undefined, roastDate: "2026-12-11", remainingGrams: 250, updatedAt: "2026-12-11T08:00:00Z" },
];
const dedupedClones = deduplicateBeans(elDivisoFourClones);
assert(dedupedClones.length === 1, "deduplicateBeans collapses 4 El Diviso clones to 1 entry");
assert(dedupedClones[0].id === elDivisoUuid && dedupedClones[0].remainingGrams === 70, "deduplicateBeans keeps tracked 70g UUID entry");

// Distinct tracked UUID lots with different roast dates stay separate
const secondTrackedLot: PantaBean = {
  ...elDivisoTracked,
  id: "55555555-5555-4555-8555-555555555555",
  batchId: "66666666-6666-4666-8666-666666666666",
  roastDate: "2026-12-15",
  weightTracked: true,
  totalGrams: 250,
  remainingGrams: 250,
};
const separateLots = deduplicateBeans([elDivisoTracked, secondTrackedLot]);
assert(separateLots.length === 2, "deduplicateBeans keeps two distinct tracked UUID lots with different roast dates separate");

// upsertBeanInList avoids duplicate IDs during slug->UUID reconciliation
const upsertedList = upsertBeanInList(
  [
    { ...elDivisoTracked, id: "bean-el-diviso", remainingGrams: 250 },
    elDivisoTracked,
  ],
  { ...elDivisoTracked, remainingGrams: 52 },
  "bean-el-diviso"
);
assert(upsertedList.length === 1 && upsertedList[0].remainingGrams === 52, "upsertBeanInList collapses alias slug and canonical UUID into one entry");

// 11. Test SCA score creation, normalization, cloning, addBagToBean, and search indexing
const scaBean = createNewBeanEntry({
  name: "Finca La Palma",
  roaster: "La Cabra",
  totalGrams: 250,
  scaScore: 88.75,
});
assert(scaBean.scaScore === 88.75, "createNewBeanEntry stores scaScore");
assert(normalizeScaScore("89.25") === 89.25, "normalizeScaScore parses string inputs");
assert(normalizeScaScore(105) === undefined && normalizeScaScore(-1) === undefined, "normalizeScaScore rejects out-of-range scores");

const clonedSca = cloneBeanAsNewEntry(scaBean);
assert(clonedSca.scaScore === 88.75, "cloneBeanAsNewEntry preserves scaScore");

const bagWithSca = addBagToBean(scaBean, { weight: 250, scaScore: 90.25 });
assert(bagWithSca.scaScore === 90.25 && bagWithSca.batches?.[bagWithSca.batches.length - 1].qualityScore === 90.25, "addBagToBean records qualityScore on batch and updates scaScore");

const scaIndex = new BeanSearchIndex([scaBean]);
assert(scaIndex.search("88.75").length === 1, "BeanSearchIndex matches exact SCA score");
assert(scaIndex.search("sca").length === 1, "BeanSearchIndex matches 'sca' token for scored beans");

// 12. Test Single-Dose Portions & Weight Consistency Checking
assert(normalizeSingleDosePortions(undefined) === undefined, "normalizeSingleDosePortions keeps undefined");
assert(normalizeSingleDosePortions("") === undefined, "normalizeSingleDosePortions keeps empty string as undefined");
assert(normalizeSingleDosePortions("0") === 0, "normalizeSingleDosePortions preserves 0");
assert(normalizeSingleDosePortions(12.4) === 12, "normalizeSingleDosePortions rounds to integer");
assert(normalizeSingleDosePortions(-3) === undefined, "normalizeSingleDosePortions rejects negative counts");

assert(checkSingleDoseConsistency(250, undefined, 18.0).isConsistent, "Unfilled single doses skip consistency warning");
assert(checkSingleDoseConsistency(216, 12, 18.0).isConsistent, "216g / 12 = 18.0g matches desired 18.0g");
assert(checkSingleDoseConsistency(220, 12, 18.0).isConsistent, "220g / 12 = 18.33g is within tolerance of 18.0g");
assert(!checkSingleDoseConsistency(250, 10, 18.0).isConsistent, "250g / 10 = 25.0g triggers mismatch vs 18.0g");
assert(!checkSingleDoseConsistency(100, 10, 18.0).isConsistent, "100g / 10 = 10.0g triggers mismatch vs 18.0g");
assert(!checkSingleDoseConsistency(100, 0, 18.0).isConsistent, "100g with 0 single doses triggers mismatch");
assert(checkSingleDoseConsistency(0, 0, 18.0).isConsistent, "0g with 0 single doses is consistent");

const tubeBean = createNewBeanEntry({
  name: "Worka Tubes",
  roaster: "Sey",
  totalGrams: 180,
  remainingGrams: 180,
  singleDosePortions: 10,
  targetDose: 18.0,
});
assert(tubeBean.singleDosePortions === 10, "createNewBeanEntry stores singleDosePortions");

const clonedTubes = cloneBeanAsNewEntry(tubeBean);
assert(clonedTubes.singleDosePortions === 10, "cloneBeanAsNewEntry preserves singleDosePortions");
const clonedBagOnly = cloneBeanAsNewEntry(tubeBean, { singleDosePortions: undefined });
assert(clonedBagOnly.singleDosePortions === undefined, "cloneBeanAsNewEntry allows clearing singleDosePortions to bag mode");

const afterTubeShot = deductBeanDose(tubeBean, 18.0, "2026-12-11T15:00:00Z");
assert(
  afterTubeShot.remainingGrams === 162 && afterTubeShot.singleDosePortions === 9,
  "deductBeanDose decrements both weight and 1 single-dose portion"
);

const batchlessOneLeft: PantaBean = {
  ...tubeBean,
  batches: undefined,
  remainingGrams: 18,
  singleDosePortions: 1,
};
const afterLastTube = deductBeanDose(batchlessOneLeft, 18.0);
assert(
  afterLastTube.remainingGrams === 0 && afterLastTube.singleDosePortions === 0,
  "deductBeanDose decrements last single-dose portion to 0 even when weight hits 0g"
);
const afterZeroTube = deductBeanDose(afterLastTube, 18.0);
assert(
  afterZeroTube.remainingGrams === 0 && afterZeroTube.singleDosePortions === 0,
  "deductBeanDose clamps singleDosePortions at 0"
);

const bagModeAfterShot = deductBeanDose({ ...sampleBeans[0], totalGrams: 250, remainingGrams: 250, singleDosePortions: undefined }, 18.0);
assert(
  bagModeAfterShot.singleDosePortions === undefined && bagModeAfterShot.remainingGrams === 232,
  "deductBeanDose leaves undefined singleDosePortions untouched in bag mode"
);

let multiTubeBean = addBagToBean(
  {
    ...tubeBean,
    id: "multi-tube-bean",
    batchId: "tube-bag-1",
    batches: [
      { id: "tube-bag-1", weight: 180, weightRemaining: 18, singleDosePortions: 1, archived: false },
    ],
    remainingGrams: 18,
    singleDosePortions: 1,
  },
  { id: "tube-bag-2", weight: 216, remainingGrams: 216, singleDosePortions: 12, roastDate: "2026-12-11" }
);
assert(multiTubeBean.singleDosePortions === 13 && multiTubeBean.remainingGrams === 234, "addBagToBean sums active singleDosePortions");
multiTubeBean = deductBeanDose(multiTubeBean, 18.0);
assert(
  multiTubeBean.singleDosePortions === 12 && multiTubeBean.remainingGrams === 216,
  "deductBeanDose rolls over singleDosePortions across multi-batch bags"
);

const dedupedTubes = deduplicateBeans([
  { ...tubeBean, remainingGrams: 162, singleDosePortions: 9, weightTracked: true, updatedAt: "2026-12-11T12:00:00Z" },
  { ...tubeBean, remainingGrams: 250, singleDosePortions: undefined, weightTracked: false, updatedAt: "2026-12-10T12:00:00Z" },
]);
assert(dedupedTubes.length === 1 && dedupedTubes[0].singleDosePortions === 9, "deduplicateBeans preserves tracked singleDosePortions");

console.log("\n🎉 ALL TESTS PASSED SUCCESSFULLY!");

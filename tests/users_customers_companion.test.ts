import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import {
  addBaristaPersonalTool,
  canMutateGlobalEquipment,
  createBaristaAccount,
  effectiveEquipmentForBarista,
  ensureSingleAdminBarista,
  hideBaristaTool,
  reassignAdminBarista,
  scrubBaristasForBackup,
  sortBaristasByFrequency,
  verifyBaristaPin,
} from "../src/types/barista.ts";
import {
  computeCustomerDrinkCadence,
  createCustomerProfile,
  matchClosestInStockBean,
  recordCustomerDrink,
} from "../src/types/customer.ts";
import {
  classifyQuickAddQuery,
  CustomerSearchIndex,
} from "../src/services/customerSearch.ts";
import {
  DEFAULT_EQUIPMENT_INVENTORY,
} from "../src/types/equipment.ts";
import { createNewBeanEntry } from "../src/types/bean.ts";
import {
  BARISTA_CARTOON_PRESETS,
  buildIdentityQrFilename,
  computeCircularCropDrawRect,
  getBaristaAvatarAssetUrl,
  getBaristaCartoonSvgDataUrl,
} from "../src/utils/baristaAvatars.ts";
import { parsePantaRheiQrPayload } from "../src/utils/qrScanner.ts";
import {
  acknowledgeCompanionEvent,
  buildCompanionShareUrl,
  parseCompanionSearchParams,
  readCompanionAck,
  readCompanionInboxEvent,
  submitCompanionEvent,
} from "../src/services/companionBridge.ts";
import { DecaidStoreClient } from "../src/services/decaidStore.ts";
import {
  computeWatermarkRect,
  DEFAULT_PNG_CARD_CONFIG,
  encodePngConfigParam,
  parsePngConfigParam,
} from "../src/types/pngCardConfig.ts";
import {
  buildShotCardShareUrl,
  parseShotCardGraphPrefsFromSearch,
} from "../src/services/shotCardShare.ts";
import { getCanvasThemePalette } from "../src/utils/themePalette.ts";
import { generateShotCardBlob } from "../src/services/shotCardGenerator.ts";
import {
  buildBackupEnvelope,
  executeBackupImport,
} from "../src/services/backupManager.ts";
import type { TelemetryPoint } from "../src/services/telemetrySimulator.ts";

function installMemoryLocalStorage() {
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
  };
  const prev = (globalThis as any).localStorage;
  (globalThis as any).localStorage = mockStorage;
  return {
    store,
    restore: () => {
      (globalThis as any).localStorage = prev;
    },
  };
}

function makeMockCanvasDocument() {
  const ops: {
    fillTexts: string[];
    fillStyles: string[];
    strokeColors: string[];
  } = {
    fillTexts: [],
    fillStyles: [],
    strokeColors: [],
  };

  const makeCtx = () => ({
    fillStyle: "#000000",
    strokeStyle: "#000000",
    lineWidth: 1,
    font: "",
    textAlign: "left",
    globalAlpha: 1,
    fillRect: function () {
      ops.fillStyles.push(String(this.fillStyle));
    },
    strokeRect: function () {
      ops.strokeColors.push(String(this.strokeStyle));
    },
    beginPath: () => {},
    closePath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    arc: () => {},
    clip: () => {},
    fill: function () {
      ops.fillStyles.push(String(this.fillStyle));
    },
    stroke: function () {
      ops.strokeColors.push(String(this.strokeStyle));
    },
    setLineDash: () => {},
    save: () => {},
    restore: () => {},
    drawImage: () => {},
    measureText: (txt: string) => ({ width: String(txt).length * 8 }),
    fillText: function (txt: string) {
      ops.fillTexts.push(String(txt));
    },
    roundRect: function () {},
    createLinearGradient: () => ({ addColorStop: () => {} }),
  });

  const prevDoc = (globalThis as any).document;
  (globalThis as any).document = {
    createElement: (tag: string) => {
      if (tag !== "canvas") return {};
      return {
        width: 0,
        height: 0,
        getContext: () => makeCtx(),
        toDataURL: () => "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==",
        toBlob: (cb: (b: Blob | null) => void) =>
          cb(new Blob(["png"], { type: "image/png" })),
      };
    },
  };

  return {
    ops,
    restore: () => {
      (globalThis as any).document = prevDoc;
    },
  };
}

test("1. Baristas: admin inheritance, reassignment, PIN check, frequency sort & personal tool guard", () => {
  const first = createBaristaAccount({ name: "Idan", existingBaristas: [] });
  assert.equal(first.isAdmin, true);

  const second = createBaristaAccount({
    name: "Noa",
    existingBaristas: [first],
    pin: "2468",
  });
  assert.equal(second.isAdmin, false);
  assert.equal(verifyBaristaPin("2468", second.pinHash), true);
  assert.equal(verifyBaristaPin("0000", second.pinHash), false);

  // Admin reassignment & auto-promotion when deleting admin
  const reassigned = reassignAdminBarista([first, second], second.id);
  assert.equal(reassigned.find((b) => b.id === first.id)?.isAdmin, false);
  assert.equal(reassigned.find((b) => b.id === second.id)?.isAdmin, true);

  const promoted = ensureSingleAdminBarista([
    { ...first, isAdmin: false },
    { ...second, isAdmin: false },
  ]);
  assert.equal(promoted.filter((b) => b.isAdmin).length, 1);

  // Frequency sorting puts highest usageCount in Top-5
  const ranked = sortBaristasByFrequency([
    { ...first, usageCount: 3 },
    { ...second, usageCount: 19 },
  ]);
  assert.equal(ranked[0].id, second.id);

  // Tool inheritance: non-admin cannot mutate global equipment, only personal view
  assert.equal(canMutateGlobalEquipment(first, [first, second]), true);
  assert.equal(canMutateGlobalEquipment(second, [first, second]), false);

  let noaTools = addBaristaPersonalTool(second, "grinders", "Kafatek Monolith");
  const defaultGrinder = DEFAULT_EQUIPMENT_INVENTORY.grinders[0];
  noaTools = hideBaristaTool(noaTools, "grinders", defaultGrinder);

  const noaCatalog = effectiveEquipmentForBarista(DEFAULT_EQUIPMENT_INVENTORY, noaTools);
  assert.equal(noaCatalog.grinders.includes("Kafatek Monolith"), true);
  assert.equal(noaCatalog.grinders.includes(defaultGrinder), false);
  assert.equal(DEFAULT_EQUIPMENT_INVENTORY.grinders.includes(defaultGrinder), true);
});

test("2. Customers: NFD name + phone index, quick-add classifier, adaptive cadence & Cellar matcher", () => {
  const c1 = createCustomerProfile({
    fullName: "Renée Café",
    phone: "+1 (555) 234-9876",
    defaultDrinkStyle: "flat_white",
    milkPreference: "oat",
    preferredTerroirTags: ["Ethiopia", "Floral"],
  });
  const c2 = createCustomerProfile({
    fullName: "David Cohen",
    phone: "052-888-1122",
    defaultDrinkStyle: "espresso",
    milkPreference: "none",
  });

  const idx = new CustomerSearchIndex([c1, c2]);
  assert.equal(idx.search("renee")[0]?.id, c1.id);
  assert.equal(idx.search("9876")[0]?.id, c1.id);
  assert.equal(idx.search("052888")[0]?.id, c2.id);

  assert.equal(classifyQuickAddQuery("052-888-1122").kind, "phone");
  assert.equal(classifyQuickAddQuery("Maya Levi").kind, "name");

  // Adaptive drink cadence: <7d -> day, 7-59d -> week, >=60d -> month
  const now = Date.now();
  assert.equal(
    computeCustomerDrinkCadence({ totalDrinksServed: 6, firstDrinkAt: now - 2 * 86400_000 }, now).unit,
    "day"
  );
  assert.equal(
    computeCustomerDrinkCadence({ totalDrinksServed: 14, firstDrinkAt: now - 14 * 86400_000 }, now).unit,
    "week"
  );
  assert.equal(
    computeCustomerDrinkCadence({ totalDrinksServed: 30, firstDrinkAt: now - 90 * 86400_000 }, now).unit,
    "month"
  );

  const updated = recordCustomerDrink(c1, {
    shotId: "shot-1",
    beanName: "Worka",
    roaster: "April",
    profileTitle: "Blooming",
    rating: 9.2,
    timestamp: now,
  });
  assert.equal(updated.totalDrinksServed, 1);
  assert.deepEqual(updated.favoriteShotIds, ["shot-1"]);

  // Cellar terroir matching ignores archived or 0g beans
  const emptyFav = createNewBeanEntry({
    id: "b-empty",
    name: "Gone Bean",
    roaster: "R1",
    countryOfOrigin: "Ethiopia",
    totalGrams: 0,
  });
  const stocked = createNewBeanEntry({
    id: "b-stock",
    name: "Guji Highland",
    roaster: "R2",
    countryOfOrigin: "Ethiopia",
    tastingNotes: ["Floral", "Bergamot"],
    totalGrams: 250,
  });
  const match = matchClosestInStockBean(c1, [emptyFav, stocked]);
  assert.equal(match.recommendedBean?.id, "b-stock");
  assert.equal(match.matchedTags.includes("ethiopia"), true);
});

test("3. Identity QR payloads, printable <name>_id.png filenames, 20 Coffee Dojo + Zen Masters presets, disk assets & crop math", () => {
  assert.equal(BARISTA_CARTOON_PRESETS.length, 20);
  const dojoPresets = BARISTA_CARTOON_PRESETS.filter((p) => p.pack === "dojo");
  const zenPresets = BARISTA_CARTOON_PRESETS.filter((p) => p.pack === "zen");
  assert.equal(dojoPresets.length, 12);
  assert.equal(zenPresets.length, 8);

  const dojoTools = ["portafilter", "french_press", "moka_pot", "v60", "coffee_bags", "milk_jug"] as const;
  for (const tool of dojoTools) {
    const pair = dojoPresets.filter((p) => p.tool === tool);
    assert.equal(pair.length, 2, `Expected male+female Dojo pair for ${tool}`);
    assert.equal(pair.some((p) => p.gender === "male"), true);
    assert.equal(pair.some((p) => p.gender === "female"), true);
  }

  const zenRituals = ["latte_garden", "grind_meditation", "v60_waterfall", "espresso_stream"] as const;
  for (const ritual of zenRituals) {
    const pair = zenPresets.filter((p) => p.tool === ritual);
    assert.equal(pair.length, 2, `Expected male+female Zen pair for ${ritual}`);
    assert.equal(pair.some((p) => p.gender === "male"), true);
    assert.equal(pair.some((p) => p.gender === "female"), true);
  }

  // Every illustrated WebP avatar asset exists on disk in public/assets/avatars/
  const publicDir = path.resolve(process.cwd(), "public");
  for (const preset of BARISTA_CARTOON_PRESETS) {
    const relPath = preset.imagePath.replace(/^\.\//, "");
    const absPath = path.join(publicDir, relPath);
    assert.equal(fs.existsSync(absPath), true, `Missing avatar WebP: ${absPath}`);
    assert.equal(fs.statSync(absPath).size > 2048, true, `Empty avatar WebP: ${absPath}`);
  }

  assert.equal(getBaristaAvatarAssetUrl(1), "./assets/avatars/dojo_01_portafilter_m.webp");
  assert.equal(getBaristaAvatarAssetUrl(20), "./assets/avatars/zen_20_espresso_stream_f.webp");
  assert.notEqual(getBaristaAvatarAssetUrl(1), getBaristaAvatarAssetUrl(20));

  // Offline SVG fallback still works across all 20 preset IDs
  const svgUrl = getBaristaCartoonSvgDataUrl(3);
  assert.equal(svgUrl.startsWith("data:image/svg+xml"), true);
  assert.notEqual(getBaristaCartoonSvgDataUrl(1), getBaristaCartoonSvgDataUrl(20));
  assert.equal(decodeURIComponent(getBaristaCartoonSvgDataUrl(20)).includes("dojo-bg-20"), true);

  // Shot card QR share URL preserves barista avatar preset ID when enabled and omits it when hidden
  const shareWithAvatar = buildShotCardShareUrl({
    hostIp: "192.168.1.40",
    shotId: "shot-42",
    baristaName: "Idan",
    baristaAvatarPresetId: 15,
    pngConfig: { ...DEFAULT_PNG_CARD_CONFIG, showBaristaAvatar: true },
  });
  assert.equal(shareWithAvatar.includes("ba=15"), true);
  const parsedWithAvatar = parseShotCardGraphPrefsFromSearch(new URL(shareWithAvatar).search);
  assert.equal(parsedWithAvatar.baristaAvatarPresetId, 15);

  const shareWithoutAvatar = buildShotCardShareUrl({
    hostIp: "192.168.1.40",
    shotId: "shot-42",
    baristaName: "Idan",
    baristaAvatarPresetId: 15,
    pngConfig: { ...DEFAULT_PNG_CARD_CONFIG, showBaristaAvatar: false },
  });
  assert.equal(shareWithoutAvatar.includes("ba="), false);

  assert.equal(buildIdentityQrFilename("Idan Gafni!!"), "idan_gafni_id.png");
  assert.equal(buildIdentityQrFilename("Renée L'Éclair"), "renee_l_eclair_id.png");

  const crop = computeCircularCropDrawRect(2000, 1000, {
    zoom: 1.5,
    offsetX: 0.2,
    offsetY: -0.1,
    outputSize: 160,
  });
  assert.equal(crop.size, 160);
  assert.equal(crop.drawH, 240);
  assert.equal(crop.drawW, 480);

  const bQr = parsePantaRheiQrPayload("pr:u:abc-123");
  assert.deepEqual(bQr?.kind, "barista");
  assert.equal(bQr?.idPart, "abc-123");

  const cQr = parsePantaRheiQrPayload("https://example.local/?prToken=pr:c:guest-9");
  assert.deepEqual(cQr?.kind, "customer");
  assert.equal(cQr?.idPart, "guest-9");
  assert.equal(parsePantaRheiQrPayload("not-a-token"), null);
});

test("4. Mobile Companion bridge relay, cookie helpers & zero raw IP/port exposure in MobileCompanionView", async () => {
  const storage = installMemoryLocalStorage();
  try {
    const shareUrl = buildCompanionShareUrl({
      hostIp: "192.168.1.44",
      protocol: "http:",
      webPort: 27828,
      gatewayPort: 8080,
      mode: "customer",
      nonce: "sess999",
    });
    const parsedUrl = new URL(shareUrl);
    assert.equal(parsedUrl.searchParams.get("view"), "companion");
    assert.equal(parsedUrl.searchParams.get("m"), "customer");
    assert.equal(parsedUrl.searchParams.get("t"), "sess999");

    const parsedParams = parseCompanionSearchParams(parsedUrl.search);
    assert.equal(parsedParams.mode, "customer");
    assert.equal(parsedParams.nonce, "sess999");

    const offlineStore = new DecaidStoreClient({
      getBaseUrl: () => "http://127.0.0.1:8080",
      isReachable: () => false,
    });

    await submitCompanionEvent({
      eventId: "ev-1",
      nonce: "sess999",
      deviceId: "dev-1",
      createdAt: Date.now(),
      type: "customer_checkin",
      payload: { customerId: "cust-1" },
    });

    // Offline fallback reads localStorage relay key
    const inboxEv = await readCompanionInboxEvent(offlineStore);
    assert.equal(inboxEv?.eventId, "ev-1");

    await acknowledgeCompanionEvent(
      {
        eventId: "ev-1",
        status: "applied",
        message: "OK",
        processedAt: Date.now(),
      },
      offlineStore
    );
    const ack = await readCompanionAck("ev-1");
    assert.equal(ack?.status, "applied");

    // Static check: MobileCompanionView.tsx must never render gwHost, gwPort, or raw IP labels
    const companionSrc = fs.readFileSync(
      path.resolve("src/components/MobileCompanionView.tsx"),
      "utf8"
    );
    assert.equal(companionSrc.includes("gwHost"), false);
    assert.equal(companionSrc.includes("192.168."), false);
  } finally {
    storage.restore();
  }
});

test("5. PNG Shot Card customization, URL encoding & customer phone redaction", async () => {
  const canvasMock = makeMockCanvasDocument();
  try {
    const cfg = {
      ...DEFAULT_PNG_CARD_CONFIG,
      themeMode: "light" as const,
      graphicStyle: "cafe_banner" as const,
      showBaristaName: true,
      showCustomerName: true,
      customFooterTag: "Morning Dial",
      visibility: {
        ...DEFAULT_PNG_CARD_CONFIG.visibility,
        dRdt: false,
      },
    };
    const encoded = encodePngConfigParam(cfg);
    const decoded = parsePngConfigParam(encoded);
    assert.equal(decoded.graphicStyle, "cafe_banner");
    assert.equal(decoded.visibility.dRdt, false);

    const url = buildShotCardShareUrl({
      hostIp: "192.168.1.10",
      webPort: 3000,
      gatewayPort: 8080,
      theme: "light",
      pngConfig: cfg,
      baristaName: "Idan",
      customerName: "Maya",
    });
    assert.equal(url.includes("052"), false);
    const parsedSearch = parseShotCardGraphPrefsFromSearch(new URL(url).search);
    assert.equal(parsedSearch.baristaName, "Idan");
    assert.equal(parsedSearch.customerName, "Maya");
    assert.equal(parsedSearch.pngConfig?.graphicStyle, "cafe_banner");

    const pt: TelemetryPoint = {
      timestamp: 0,
      timeSeconds: 0,
      pressure: 8.5,
      targetPressure: 9,
      flow: 2.1,
      targetFlow: 2,
      weightFlow: 1.8,
      weight: 36,
      groupTemperature: 93,
      targetGroupTemp: 93,
      steamTemperature: 145,
      puckResistance: 4,
      phase: "extraction",
      channelDetected: false,
    };
    await generateShotCardBlob({
      history: [pt, { ...pt, timestamp: 10000, timeSeconds: 25 }],
      dose: 18,
      finalYield: 36,
      extractionTime: 25,
      peakPressure: 8.8,
      avgFlow: 2.1,
      tds: 9.2,
      eyPercentage: "18.4",
      rating: 9.1,
      tags: ["Sweet"],
      pngConfig: cfg,
      baristaName: "Idan",
      customerName: "Maya",
    });
    const textDump = canvasMock.ops.fillTexts.join(" | ");
    assert.equal(textDump.includes("Idan"), true);
    assert.equal(textDump.includes("Maya"), true);
    assert.equal(textDump.includes("Morning Dial"), true);

    // Strict separation: Cockpit Dark + PNG Light -> Light PNG + ?theme=light
    canvasMock.ops.strokeColors.length = 0;
    const darkCockpitLightPngUrl = buildShotCardShareUrl({
      hostIp: "192.168.1.10",
      webPort: 3000,
      gatewayPort: 8080,
      theme: "dark",
      pngConfig: { ...DEFAULT_PNG_CARD_CONFIG, themeMode: "light" },
    });
    assert.equal(new URL(darkCockpitLightPngUrl).searchParams.get("theme"), "light");
    assert.equal(parseShotCardGraphPrefsFromSearch(new URL(darkCockpitLightPngUrl).search).pngConfig?.themeMode, "light");

    await generateShotCardBlob({
      history: [pt, { ...pt, timestamp: 10000, timeSeconds: 25 }],
      dose: 18,
      finalYield: 36,
      extractionTime: 25,
      peakPressure: 8.8,
      avgFlow: 2.1,
      tds: 9.2,
      eyPercentage: "18.4",
      rating: 9.1,
      tags: ["Sweet"],
      theme: "dark",
      pngConfig: { ...DEFAULT_PNG_CARD_CONFIG, themeMode: "light" },
    });
    assert.equal(canvasMock.ops.strokeColors.includes(getCanvasThemePalette("light").cardBorder), true);

    // Reverse: Cockpit Light + PNG Dark -> Dark PNG + no theme=light
    canvasMock.ops.strokeColors.length = 0;
    const lightCockpitDarkPngUrl = buildShotCardShareUrl({
      hostIp: "192.168.1.10",
      webPort: 3000,
      gatewayPort: 8080,
      theme: "light",
      pngConfig: { ...DEFAULT_PNG_CARD_CONFIG, themeMode: "dark" },
    });
    assert.equal(new URL(lightCockpitDarkPngUrl).searchParams.get("theme"), null);
    await generateShotCardBlob({
      history: [pt, { ...pt, timestamp: 10000, timeSeconds: 25 }],
      dose: 18,
      finalYield: 36,
      extractionTime: 25,
      peakPressure: 8.8,
      avgFlow: 2.1,
      tds: 9.2,
      eyPercentage: "18.4",
      rating: 9.1,
      tags: ["Sweet"],
      theme: "light",
      pngConfig: { ...DEFAULT_PNG_CARD_CONFIG, themeMode: "dark" },
    });
    assert.equal(canvasMock.ops.strokeColors.includes(getCanvasThemePalette("dark").cardBorder), true);

    // Branding visibility, Top Banner custom text & Bottom-Right Watermark geometry
    const smallWm = computeWatermarkRect(60, 24);
    assert.equal(smallWm.drawW, 60);
    assert.equal(smallWm.drawH, 24);
    assert.equal(smallWm.y >= 588, true); // Strictly below graphBottomY=580
    assert.equal(smallWm.x + smallWm.drawW, 1200 - 44);

    const largeWm = computeWatermarkRect(800, 400);
    assert.equal(largeWm.drawW <= 136, true);
    assert.equal(largeWm.drawH <= 56, true);
    assert.equal(largeWm.y >= 588, true);

    // Custom header + hidden PantaRhei brand
    canvasMock.ops.fillTexts.length = 0;
    const noBrandCfg = {
      ...DEFAULT_PNG_CARD_CONFIG,
      showPantaRheiBrand: false,
      customHeaderTitle: "Caffe Idan Dojo",
      watermarkLogoDataUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==",
    };
    const noBrandUrl = buildShotCardShareUrl({
      hostIp: "192.168.1.10",
      webPort: 3000,
      gatewayPort: 8080,
      pngConfig: noBrandCfg,
    });
    assert.equal(noBrandUrl.includes("watermarkLogo"), false);
    assert.equal(noBrandUrl.includes("iVBORw0"), false);
    const parsedNoBrand = parseShotCardGraphPrefsFromSearch(new URL(noBrandUrl).search);
    assert.equal(parsedNoBrand.pngConfig?.showPantaRheiBrand, false);
    assert.equal(parsedNoBrand.pngConfig?.customHeaderTitle, "Caffe Idan Dojo");

    await generateShotCardBlob({
      history: [pt, { ...pt, timestamp: 10000, timeSeconds: 25 }],
      dose: 18,
      finalYield: 36,
      extractionTime: 25,
      peakPressure: 8.8,
      avgFlow: 2.1,
      tds: 9.2,
      eyPercentage: "18.4",
      rating: 9.1,
      tags: ["Sweet"],
      pngConfig: noBrandCfg,
    });
    const noBrandTexts = canvasMock.ops.fillTexts.join(" | ");
    assert.equal(noBrandTexts.includes("PantaRhei"), false);
    assert.equal(noBrandTexts.includes("Caffe Idan Dojo"), true);

    // Brand shown + Custom top banner text shown right next to PantaRhei
    canvasMock.ops.fillTexts.length = 0;
    await generateShotCardBlob({
      history: [pt, { ...pt, timestamp: 10000, timeSeconds: 25 }],
      dose: 18,
      finalYield: 36,
      extractionTime: 25,
      peakPressure: 8.8,
      avgFlow: 2.1,
      tds: 9.2,
      eyPercentage: "18.4",
      rating: 9.1,
      tags: ["Sweet"],
      pngConfig: {
        ...DEFAULT_PNG_CARD_CONFIG,
        showPantaRheiBrand: true,
        customHeaderTitle: "Lab Bench 01",
      },
    });
    const withBrandTexts = canvasMock.ops.fillTexts.join(" | ");
    assert.equal(withBrandTexts.includes("PantaRhei"), true);
    assert.equal(withBrandTexts.includes("Lab Bench 01"), true);
  } finally {
    canvasMock.restore();
  }
});

test("6. Backup & restore privacy: scrubs barista PIN hashes and optionally anonymizes customer phones", () => {
  const b = createBaristaAccount({ name: "Idan", pin: "1234", existingBaristas: [] });
  assert.ok(b.pinHash);
  const scrubbed = scrubBaristasForBackup([b]);
  assert.equal(scrubbed[0].pinHash, undefined);

  const cust = createCustomerProfile({
    fullName: "Guest One",
    phone: "+1 555-777-8899",
  });
  const env = buildBackupEnvelope({
    type: "full",
    settings: {
      theme: "dark",
      headerConfig: {
        enabled: true,
        text: "Test",
        fontFamily: "sans-serif",
        fontSize: 24,
        color: "#fff",
        letterSpacing: 1,
      },
      clockPaletteId: "cyberpunk",
      fluidEnabled: true,
      screensaverConfig: {
        enabled: true,
        idleTimeoutMinutes: 5,
        mode: "clock",
        dimmingLevel: 0.3,
        imageFolder: "",
        imageCount: 0,
        slideDurationSeconds: 10,
        clockScale: 1,
        showTempBadge: true,
        autoWakeOnTouch: true,
      },
      cockpitConfigs: {
        coffee: { dose: 18, targetYield: 36, profileId: "p1", ratioText: "1:2" },
        steam: { temperature: 145, flowRate: 1.2, durationSeconds: 30, autoPurge: false, autoPurgeSeconds: 3 },
        water: { temperature: 85, flowRate: 3, volumeMl: 120, autoStopOnScale: true },
        maintenance: { flushDurationSeconds: 3, flushVolumeMl: 40, preferredCleaningProfileId: "c1", transportArmed: false },
      },
      scaleConfig: { autoTareShot: true, autoTareCup: false },
      deviceConfig: { host: "localhost", port: 8080, dontShowStartupModal: true },
      pluginSettings: {},
      pngCardConfig: DEFAULT_PNG_CARD_CONFIG,
    },
    baristas: [b],
    customers: [cust],
    anonymizeCustomerPhones: true,
  });

  assert.equal(env.data?.baristas?.[0]?.pinHash, undefined);
  assert.equal(env.data?.customers?.[0]?.phone, undefined);
  assert.equal(env.data?.customers?.[0]?.phoneDigits, "");

  const imported = executeBackupImport(
    env,
    { profiles: [], beans: [], shots: [], baristas: [], customers: [] },
    "merge_deduplicate"
  );
  assert.equal(imported.success, true);
  assert.equal(imported.importedBaristas?.length, 1);
  assert.equal(imported.importedCustomers?.length, 1);
  assert.equal(imported.restoredSettings?.pngCardConfig?.graphicStyle, "coffee_emblem");
});

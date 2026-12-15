import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildShotCardFilename,
  buildShotCardShareUrl,
  fetchDecaidShotForCard,
  formatAltitudeRange,
  parseShotCardGraphPrefsFromSearch,
  resolveShotCardGatewayBaseUrl,
} from "../src/services/shotCardShare.ts";
import { generateShotCardBlob } from "../src/services/shotCardGenerator.ts";
import {
  encodeGraphVisibilityParam,
  parseChannelSensitivityParam,
  parseGraphVisibilityParam,
} from "../src/utils/graphAnalytics.ts";
import type { TelemetryPoint } from "../src/services/telemetrySimulator.ts";
import {
  buildDYE2WorkflowContext,
  extractCoffeeDetails,
} from "../src/services/dyeBridge.ts";

test("shotCardShare: buildShotCardShareUrl constructs mobile PNG card URL cleanly", () => {
  assert.equal(
    buildShotCardShareUrl({
      hostIp: "192.168.31.41",
      webPort: "27828",
      gatewayPort: 8080,
      fallbackHostname: "localhost",
    }),
    "http://192.168.31.41:27828/?view=shot-card"
  );

  assert.equal(
    buildShotCardShareUrl({
      hostIp: "localhost",
      webPort: "27828",
      gatewayPort: 8081,
      shotId: "shot-abc-123",
      fallbackHostname: "192.168.1.50",
    }),
    "http://192.168.1.50:27828/?view=shot-card&gw=8081&shotId=shot-abc-123"
  );
});

test("shotCardShare: resolveShotCardGatewayBaseUrl parses gw query param with 8080 default", () => {
  assert.equal(
    resolveShotCardGatewayBaseUrl("?view=shot-card", "192.168.31.41"),
    "http://192.168.31.41:8080"
  );
  assert.equal(
    resolveShotCardGatewayBaseUrl("?view=shot-card&gw=9090", "192.168.31.41"),
    "http://192.168.31.41:9090"
  );
});

test("shotCardShare: buildShotCardFilename produces safe png filename", () => {
  const ts = new Date(2026, 11, 10, 19, 50).getTime();
  assert.equal(
    buildShotCardFilename("El Diviso (Pink Bourbon)!", ts),
    "pantarhei_el_diviso_pink_bourbon_20261210_1950.png"
  );
});

test("shotCardShare: fetchDecaidShotForCard follows /shots/latest with /shots/{id} when measurements empty", async () => {
  const originalFetch = globalThis.fetch;
  const requestedUrls: string[] = [];

  try {
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      requestedUrls.push(url);

      if (url.endsWith("/api/v1/shots/latest")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: "13077c7d-f797-425d-98d4-50531042f297",
            timestamp: "2026-12-10T19:50:41.138384Z",
            measurements: [],
            workflow: {
              name: "Peony/FlowHUNB1.6",
              context: {
                targetDoseWeight: 18.6,
                targetYield: 34.5,
                coffeeName: "El Diviso",
                coffeeRoaster: "Peony",
                grinderModel: "Lagom P100",
                grinderBurrs: "98mm HU",
                grinderSetting: "1.4",
              },
            },
            annotations: {
              actualDoseWeight: 18.6,
              actualYield: 34.3,
              enjoyment: 85,
            },
          }),
        } as any;
      }

      if (url.endsWith("/api/v1/shots/13077c7d-f797-425d-98d4-50531042f297")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: "13077c7d-f797-425d-98d4-50531042f297",
            timestamp: "2026-12-10T19:50:41.138384Z",
            workflow: {
              name: "Peony/FlowHUNB1.6",
              context: {
                targetDoseWeight: 18.6,
                targetYield: 34.5,
                coffeeName: "El Diviso",
                coffeeRoaster: "Peony",
                grinderModel: "Lagom P100",
                grinderBurrs: "98mm HU",
                grinderSetting: "1.4",
              },
            },
            annotations: {
              actualDoseWeight: 18.6,
              actualYield: 34.3,
              enjoyment: 85,
            },
            measurements: [
              {
                machine: {
                  timestamp: "2026-12-10T19:50:41.000Z",
                  pressure: 2.1,
                  flow: 2.0,
                  groupTemperature: 87.2,
                  targetGroupTemperature: 87.0,
                },
                scale: { weight: 0.0, weightFlow: 0.0 },
              },
              {
                machine: {
                  timestamp: "2026-12-10T19:50:55.000Z",
                  pressure: 8.6,
                  flow: 2.2,
                  groupTemperature: 87.5,
                  targetGroupTemperature: 87.0,
                },
                scale: { weight: 16.4, weightFlow: 1.8 },
              },
              {
                machine: {
                  timestamp: "2026-12-10T19:51:09.000Z",
                  pressure: 6.4,
                  flow: 2.4,
                  groupTemperature: 87.4,
                  targetGroupTemperature: 87.0,
                },
                scale: { weight: 34.3, weightFlow: 2.1 },
              },
            ],
          }),
        } as any;
      }

      return { ok: false, status: 404, json: async () => ({}) } as any;
    }) as typeof fetch;

    const card = await fetchDecaidShotForCard("http://192.168.31.41:8080");
    assert.deepEqual(requestedUrls, [
      "http://192.168.31.41:8080/api/v1/shots/latest",
      "http://192.168.31.41:8080/api/v1/shots/13077c7d-f797-425d-98d4-50531042f297",
      "http://192.168.31.41:8080/api/v1/beans?includeArchived=true",
    ]);
    assert.equal(card.bean?.name, "El Diviso");
    assert.equal(card.bean?.roaster, "Peony");
    assert.equal(card.profileTitle, "Peony/FlowHUNB1.6");
    assert.equal(card.dose, 18.6);
    assert.equal(card.finalYield, 34.3);
    assert.equal(card.extractionTime, 28);
    assert.equal(card.peakPressure, 8.6);
    assert.equal(card.rating, 8.5);
    assert.equal(card.history.length, 3);
    assert.ok(card.grinderSummary?.includes("Lagom P100"));
    assert.ok(card.fileName.endsWith(".png"));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("shotCardShare: hydrates real bean varietal/origin from /api/v1/beans without fabricated placeholders", async () => {
  const originalFetch = globalThis.fetch;

  try {
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);

      if (url.endsWith("/api/v1/shots/latest")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: "shot-el-diviso-1",
            timestamp: "2026-12-10T19:50:41.138384Z",
            measurements: [
              {
                machine: { timestamp: "2026-12-10T19:50:41Z", pressure: 4.0, flow: 2.0 },
                scale: { weight: 34.3, weightFlow: 1.5 },
              },
            ],
            workflow: {
              name: "Peony/FlowHUNB1.6",
              context: {
                coffeeName: "El Diviso",
                coffeeRoaster: "Peony",
                targetDoseWeight: 18.6,
                targetYield: 34.5,
                extras: {
                  beanId: "072b0511-9c5a-4419-97dc-941e41f29cdb",
                },
              },
            },
            annotations: { actualDoseWeight: 18.6, actualYield: 34.3 },
          }),
        } as any;
      }

      if (url.endsWith("/api/v1/beans/072b0511-9c5a-4419-97dc-941e41f29cdb")) {
        return { ok: false, status: 404, json: async () => ({}) } as any;
      }

      if (url.includes("/api/v1/beans?includeArchived=true")) {
        return {
          ok: true,
          status: 200,
          json: async () => [
            {
              id: "3b25b316-ecaa-47a4-a83c-2f21348d8869",
              roaster: "Peony",
              name: "El Diviso",
              country: "Colombia",
              region: "Huila",
              producer: "Nestor Lasso",
              altitude: [1750, 1900],
              variety: ["Gesha"],
              processing: "Washed",
              notes: "Jasmine, Bergamot, Peach",
              archived: false,
            },
          ],
        } as any;
      }

      return { ok: false, status: 404, json: async () => ({}) } as any;
    }) as typeof fetch;

    const card = await fetchDecaidShotForCard("http://192.168.31.41:8080");
    assert.equal(card.bean?.countryOfOrigin, "Colombia");
    assert.equal(card.bean?.region, "Huila");
    assert.equal(card.bean?.farm, "Nestor Lasso");
    assert.equal(card.bean?.altitude, "1750–1900m");
    assert.deepEqual(card.bean?.varietal, ["Gesha"]);
    assert.equal(card.bean?.process, "Washed");
    assert.deepEqual(card.tags, ["Jasmine", "Bergamot", "Peach"]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("shotCardShare & dyeBridge: preserves workflow.context.extras.coffeeDetails and omits missing fields cleanly", async () => {
  assert.equal(formatAltitudeRange([1800, 2200]), "1800–2200m");

  const coffeeDetails = extractCoffeeDetails({
    id: "b1",
    name: "El Diviso",
    roaster: "Peony",
    countryOfOrigin: "Colombia",
    region: "Huila",
    farm: "Finca El Diviso",
    altitude: "1800m",
    varietal: ["Gesha"],
    process: "Washed",
    roastDate: "2026-12-01",
    totalGrams: 250,
    remainingGrams: 180,
    isFrozen: false,
    tastingNotes: ["Jasmine", "White Peach"],
    recommendedRestDays: 14,
    targetDose: 18.6,
    targetYield: 34.5,
    targetGrind: "1.4",
    createdAt: "",
    updatedAt: "",
  });
  const wfCtx = buildDYE2WorkflowContext({
    coffeeName: "El Diviso",
    coffeeRoaster: "Peony",
    beanId: "b1",
    coffeeDetails,
  });
  assert.deepEqual((wfCtx.extras as any)?.coffeeDetails?.varietal, ["Gesha"]);

  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/api/v1/shots/latest")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: "shot-minimal",
            timestamp: "2026-12-10T19:55:00Z",
            measurements: [
              { machine: { timestamp: "2026-12-10T19:55:00Z", pressure: 5.0, flow: 2.0 }, scale: { weight: 30, weightFlow: 1.5 } },
            ],
            workflow: {
              name: "Minimal",
              context: {
                coffeeName: "Mystery Lot",
                coffeeRoaster: "Test Roaster",
                extras: { coffeeDetails },
              },
            },
            annotations: { actualDoseWeight: 18, actualYield: 36 },
          }),
        } as any;
      }
      return { ok: false, status: 404, json: async () => ({}) } as any;
    }) as typeof fetch;

    const card = await fetchDecaidShotForCard("http://192.168.31.41:8080");
    assert.deepEqual(card.bean?.varietal, ["Gesha"]);
    assert.equal(card.bean?.farm, "Finca El Diviso");
    assert.equal(card.bean?.altitude, "1800m");
    assert.equal(card.bean?.roastDate, "2026-12-01");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("shotCardShare: encodes and parses selected graph lines & channeling sensitivity in QR URLs", () => {
  const encoded = encodeGraphVisibilityParam({
    pressure: true,
    waterFlow: false,
    weightFlow: false,
    weight: true,
    dRdt: true,
    channelFlags: false,
  });
  assert.equal(encoded, "p,w,dr");

  const shareUrl = buildShotCardShareUrl({
    hostIp: "192.168.31.41",
    webPort: "27828",
    gatewayPort: 8080,
    visibility: {
      pressure: true,
      waterFlow: false,
      weightFlow: false,
      weight: true,
      dRdt: true,
      channelFlags: false,
    },
    channelSensitivity: "sensitive",
  });
  assert.ok(shareUrl.includes("lines=p%2Cw%2Cdr"), `Expected encoded lines in ${shareUrl}`);
  assert.ok(shareUrl.includes("sens=sensitive"), `Expected sensitivity in ${shareUrl}`);

  const parsed = parseShotCardGraphPrefsFromSearch(new URL(shareUrl).search);
  assert.deepEqual(parsed.visibility, {
    pressure: true,
    waterFlow: false,
    weightFlow: false,
    weight: true,
    dRdt: true,
    channelFlags: false,
  });
  assert.equal(parsed.channelSensitivity, "sensitive");

  assert.deepEqual(parseGraphVisibilityParam("none"), {
    pressure: false,
    waterFlow: false,
    weightFlow: false,
    weight: false,
    dRdt: false,
    channelFlags: false,
  });
  assert.equal(parseChannelSensitivityParam("high"), "sensitive");
  assert.equal(parseChannelSensitivityParam("low"), "low");
  assert.equal(parseChannelSensitivityParam(null), "moderate");
});

test("shotCardGenerator: renders dR/dt, channeling flags, and only enabled series onto PNG canvas", async () => {
  const originalDocument = (globalThis as any).document;

  const makeMockCanvas = (strokeColors: string[], drawnTexts: string[]) => {
    const ctx: any = {
      fillStyle: "",
      strokeStyle: "",
      lineWidth: 1,
      font: "",
      textAlign: "left",
      textBaseline: "alphabetic",
      createLinearGradient: () => ({ addColorStop: () => {} }),
      fillRect: () => {},
      strokeRect: () => {},
      clearRect: () => {},
      beginPath: () => {},
      closePath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      arc: () => {},
      arcTo: () => {},
      roundRect: () => {},
      setLineDash: () => {},
      save: () => {},
      restore: () => {},
      fill: () => {},
      stroke: function () {
        strokeColors.push(String(this.strokeStyle));
      },
      fillText: function (text: string) {
        drawnTexts.push(String(text));
      },
      measureText: (text: string) => ({ width: String(text).length * 6 }),
    };
    return {
      width: 0,
      height: 0,
      getContext: () => ctx,
      toDataURL: () => "data:image/png;base64,MOCK",
      toBlob: (cb: (b: Blob) => void) => cb(new Blob(["ok"], { type: "image/png" })),
    };
  };

  const history: TelemetryPoint[] = [];
  for (let i = 0; i <= 25; i++) {
    const t = i * 0.5;
    const isChannel = t >= 7.0 && t <= 8.0;
    const pressure = isChannel ? 6.2 : 8.5;
    const flow = isChannel ? 3.5 : 2.0;
    const resistance = pressure / flow;
    history.push({
      timestamp: 1000 + t * 1000,
      timeSeconds: t,
      pressure,
      targetPressure: 8.5,
      flow,
      targetFlow: 2.0,
      weightFlow: flow * 0.9,
      weight: t * 1.5,
      groupTemperature: 93,
      targetGroupTemp: 93,
      steamTemperature: 150,
      puckResistance: resistance,
      phase: t < 3 ? "preinfusion" : "extraction",
      profileFrame: t < 3 ? 0 : 1,
      stepName: t < 3 ? "Fill" : "Extraction",
      channelDetected: t === 7.5,
    });
  }

  try {
    // Case A: dR/dt and channelFlags enabled, weight & weightFlow disabled
    const strokesA: string[] = [];
    const textsA: string[] = [];
    (globalThis as any).document = {
      createElement: () => makeMockCanvas(strokesA, textsA),
    };

    await generateShotCardBlob({
      history,
      dose: 18,
      finalYield: 36,
      extractionTime: 12.5,
      peakPressure: 8.5,
      avgFlow: 2.1,
      tds: 9.2,
      eyPercentage: "18.4",
      rating: 8.5,
      tags: ["Sweet"],
      visibility: {
        pressure: true,
        waterFlow: true,
        weightFlow: false,
        weight: false,
        dRdt: true,
        channelFlags: true,
      },
      channelSensitivity: "moderate",
    });

    assert.ok(strokesA.includes("#f43f5e"), "Expected dR/dt curve (#f43f5e) when dRdt=true");
    assert.ok(textsA.includes("dR/dt"), "Expected dR/dt in legend when dRdt=true");
    assert.ok(textsA.includes("Channel Flags"), "Expected Channel Flags in legend");
    assert.ok(textsA.includes("!"), "Expected channeling warning triangle '!' when channelFlags=true");
    assert.ok(!strokesA.includes("#a855f7"), "Weight curve (#a855f7) must be omitted when weight=false");
    assert.ok(!strokesA.includes("#78350f"), "Weight flow (#78350f) must be omitted when weightFlow=false");

    // Case B: dR/dt and channelFlags disabled
    const strokesB: string[] = [];
    const textsB: string[] = [];
    (globalThis as any).document = {
      createElement: () => makeMockCanvas(strokesB, textsB),
    };

    await generateShotCardBlob({
      history,
      dose: 18,
      finalYield: 36,
      extractionTime: 12.5,
      peakPressure: 8.5,
      avgFlow: 2.1,
      tds: 9.2,
      eyPercentage: "18.4",
      rating: 8.5,
      tags: ["Sweet"],
      visibility: {
        pressure: true,
        waterFlow: true,
        weightFlow: true,
        weight: true,
        dRdt: false,
        channelFlags: false,
      },
    });

    assert.ok(!strokesB.includes("#f43f5e"), "dR/dt curve (#f43f5e) must not render when dRdt=false");
    assert.ok(!textsB.includes("dR/dt"), "dR/dt must not appear in legend when dRdt=false");
    assert.ok(!textsB.includes("!"), "Channeling warning '!' must not render when channelFlags=false");
    assert.ok(strokesB.includes("#a855f7"), "Weight curve (#a855f7) expected when weight=true");
    assert.ok(strokesB.includes("#78350f"), "Weight flow (#78350f) expected when weightFlow=true");
  } finally {
    (globalThis as any).document = originalDocument;
  }
});

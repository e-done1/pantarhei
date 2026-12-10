import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildShotCardFilename,
  buildShotCardShareUrl,
  fetchDecaidShotForCard,
  resolveShotCardGatewayBaseUrl,
} from "../src/services/shotCardShare.ts";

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

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BUNDLED_PROFILES_SEED_STORAGE_PREFIX,
  getBundledCuratedProfiles,
  hasGatewaySyncPayload,
  seedBundledProfilesToDecaid,
} from "../src/services/profileSeeder.ts";
import { createShotRecord } from "../src/types/shot.ts";

function installMockStorage() {
  const prevStorage = (globalThis as any).localStorage;
  const map = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };
  return {
    map,
    restore: () => {
      (globalThis as any).localStorage = prevStorage;
    },
  };
}

test("1. getBundledCuratedProfiles returns all bundled signature categories with valid steps", () => {
  const profiles = getBundledCuratedProfiles();
  assert.ok(profiles.length >= 40, `Expected >=40 bundled profiles, got ${profiles.length}`);
  const categories = new Set(profiles.map((p) => p.category));
  for (const requiredCat of ["sey", "peony", "push", "tanat", "filter3", "turbo", "hmc", "cleaning"]) {
    assert.ok(categories.has(requiredCat), `Missing category ${requiredCat}`);
  }
  assert.ok(profiles.some((p) => p.title === "Niche Turbo Bloom"));
  assert.ok(profiles.some((p) => p.title === "Peony/Flow"));
  assert.ok(profiles.some((p) => p.title === "Push/MaX-Traction"));
  for (const p of profiles) {
    assert.ok(p.title.length > 0);
    assert.ok(Array.isArray(p.steps) && p.steps.length > 0);
    assert.equal(p.isCustom, false);
  }
});

test("2. seedBundledProfilesToDecaid injects top-level profiles (parentId: null) and is idempotent across reboots", async () => {
  const storage = installMockStorage();
  const prevFetch = globalThis.fetch;
  const calls: Array<{ url: string; method: string; body?: any }> = [];
  const sampleProfiles = getBundledCuratedProfiles().slice(0, 3);

  try {
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method || "GET";
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ url, method, body });

      if (url.includes("/api/v1/profiles?includeHidden=true")) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (url.includes("/api/v1/profiles?visibility=deleted")) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (url.endsWith("/api/v1/profiles") && method === "POST") {
        return new Response(JSON.stringify({ id: `srv-${calls.length}`, profile: body.profile }), { status: 201 });
      }
      return new Response("{}", { status: 200 });
    }) as typeof fetch;

    const first = await seedBundledProfilesToDecaid("http://127.0.0.1:8080", sampleProfiles);
    assert.equal(first.injected, 3);
    assert.equal(first.skippedExisting, 0);
    assert.equal(first.failed, 0);
    assert.deepEqual(first.injectedTitles, sampleProfiles.map((p) => p.title));

    const postCalls = calls.filter((c) => c.method === "POST");
    assert.equal(postCalls.length, 3);
    for (const c of postCalls) {
      assert.equal(c.body.parentId, null, "Must inject as top-level original profile");
      assert.equal(c.body.metadata?.bundled, true);
      assert.equal(c.body.metadata?.source, "pantarhei");
    }

    // Stored in localStorage cache keyed by host:port
    const cachedRaw = storage.map.get(`${BUNDLED_PROFILES_SEED_STORAGE_PREFIX}127.0.0.1:8080`);
    assert.ok(cachedRaw);

    // Repeat boot performs ZERO network calls
    calls.length = 0;
    const second = await seedBundledProfilesToDecaid("http://127.0.0.1:8080", sampleProfiles);
    assert.equal(second.alreadySeeded, true);
    assert.equal(second.injected, 0);
    assert.equal(second.skippedExisting, 3);
    assert.equal(calls.length, 0);
  } finally {
    globalThis.fetch = prevFetch;
    storage.restore();
  }
});

test("3. seedBundledProfilesToDecaid skips existing hidden & deleted profiles and retries failed items later", async () => {
  const storage = installMockStorage();
  const prevFetch = globalThis.fetch;
  const sampleProfiles = getBundledCuratedProfiles().slice(0, 4);
  const postedTitles: string[] = [];
  let failThird = true;

  try {
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method || "GET";
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;

      if (url.includes("/api/v1/profiles?includeHidden=true")) {
        // Profile 0 already exists (hidden) in Decaid
        return new Response(
          JSON.stringify([{ id: "existing-0", visibility: "hidden", profile: { title: sampleProfiles[0].title } }]),
          { status: 200 }
        );
      }
      if (url.includes("/api/v1/profiles?visibility=deleted")) {
        // Profile 1 was explicitly deleted by the user -> do NOT resurrect
        return new Response(
          JSON.stringify([{ id: "deleted-1", visibility: "deleted", profile: { title: sampleProfiles[1].title } }]),
          { status: 200 }
        );
      }
      if (url.endsWith("/api/v1/profiles") && method === "POST") {
        const title = String(body.profile?.title || "");
        postedTitles.push(title);
        if (failThird && title === sampleProfiles[2].title) {
          return new Response("Server Error", { status: 500 });
        }
        return new Response(JSON.stringify({ id: `srv-${title}`, profile: body.profile }), { status: 201 });
      }
      return new Response("{}", { status: 200 });
    }) as typeof fetch;

    const first = await seedBundledProfilesToDecaid("http://10.0.0.2:8080", sampleProfiles);
    assert.equal(first.skippedExisting, 2);
    assert.equal(first.injected, 1);
    assert.equal(first.failed, 1);
    assert.deepEqual(postedTitles, [sampleProfiles[2].title, sampleProfiles[3].title]);

    // On next connect, only the previously failed profile (index 2) is retried
    postedTitles.length = 0;
    failThird = false;
    const retry = await seedBundledProfilesToDecaid("http://10.0.0.2:8080", sampleProfiles);
    assert.equal(retry.injected, 1);
    assert.equal(retry.failed, 0);
    assert.deepEqual(postedTitles, [sampleProfiles[2].title]);
  } finally {
    globalThis.fetch = prevFetch;
    storage.restore();
  }
});

test("4. hasGatewaySyncPayload allows startup sync with 0 shots when profiles, beans, equipment, or workflow exist", () => {
  assert.equal(hasGatewaySyncPayload(null).hasData, false);
  assert.equal(
    hasGatewaySyncPayload({
      shots: [{ ...createShotRecord({ telemetry: [], profileTitle: "Demo", targetDose: 18, targetYield: 36 }), id: "shot-20261116-demo" }],
      profiles: [],
      beans: [],
    }).hasData,
    false
  );

  // 0 shots but Decaid has profiles -> must sync on boot!
  const withProfilesOnly = hasGatewaySyncPayload({
    shots: [],
    profiles: [getBundledCuratedProfiles()[0]],
    beans: [],
  });
  assert.equal(withProfilesOnly.hasData, true);
  assert.equal(withProfilesOnly.realShots.length, 0);

  // 0 shots & 0 profiles, but Decaid has beans -> must sync on boot!
  const withBeansOnly = hasGatewaySyncPayload({
    shots: [],
    profiles: [],
    beans: [{ id: "b1", name: "Worka", roaster: "Sey" } as any],
  });
  assert.equal(withBeansOnly.hasData, true);
});

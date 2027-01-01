import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import {
  createSingleDoseSession,
  setSessionDosingMode,
  processMadballSnapshotForSession,
  markSessionStopCommand,
  recordManualSingleDose,
  undoLastSingleDose,
  removeSingleDoseRecord,
  summarizeSingleDoseSession,
  parseMadballSnapshot,
  createDefaultMadballSnapshot,
  isMadballDeviceRecord,
} from "../src/services/madballDoser.ts";
import { checkSingleDoseConsistency, createNewBeanEntry, deductBeanDose } from "../src/types/bean.ts";

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, "..");
const PLUGIN_DIR = path.join(ROOT, "madball-md1.reaplugin");
const manifest = JSON.parse(fs.readFileSync(path.join(PLUGIN_DIR, "manifest.json"), "utf8"));
const pluginMod = require(path.join(PLUGIN_DIR, "plugin.js"));

function assertValidSnapshotSchema(snapshot: Record<string, unknown>, dataChannels: any[]) {
  const expectedKeys = new Set(dataChannels.map((c) => c.key));
  const actualKeys = new Set(Object.keys(snapshot));
  assert.deepEqual(actualKeys, expectedKeys, "Snapshot must contain all and only declared dataChannels");

  for (const ch of dataChannels) {
    const val = snapshot[ch.key];
    assert.notEqual(val, null, `Channel ${ch.key} must not be null`);
    assert.notEqual(val, undefined, `Channel ${ch.key} must not be undefined`);
    if (ch.type === "number") {
      assert.equal(typeof val, "number", `${ch.key} must be number`);
      assert.ok(Number.isFinite(val as number), `${ch.key} must be finite`);
    } else if (ch.type === "integer") {
      assert.equal(typeof val, "number", `${ch.key} must be integer`);
      assert.ok(Number.isInteger(val as number), `${ch.key} must be whole integer`);
    } else if (ch.type === "string") {
      assert.equal(typeof val, "string", `${ch.key} must be string`);
    } else if (ch.type === "boolean") {
      assert.equal(typeof val, "boolean", `${ch.key} must be boolean`);
    }
  }
}

function createFakeGattSession(opts: {
  services?: string[];
  configRead?: string;
  weightRead?: string;
  rejectWriteWithResponse?: boolean;
}) {
  const services = opts.services ?? [pluginMod.MADBALL_SERVICE_UUID];
  const writes: Array<{ mode: "withResponse" | "withoutResponse"; service: string; char: string; ascii: string }> = [];
  const subs = new Map<string, (b64: string) => Promise<void> | void>();
  const published: any[] = [];
  let disconnectCb: (() => void) | null = null;
  let configAscii = opts.configRead ??
    "CFGS,UID1234,NAMMD1-Pro,HDV1.2,FMV2.4,BRT75,MOD0,TGM1,TG118.0,TG220.5,OFF120,BUZ1,MIS0,CUP1,CLR0,ADJ-0.10,KWN100.0,SLW1.5,FNK1,EDR0,";
  let weightAscii = opts.weightRead ?? "0.0";

  let reportDisconnectedCount = 0;
  let writeError: Error | null = null;
  const gatt = {
    async discoverServices() {
      return services;
    },
    async read(service: string, characteristic: string) {
      assert.equal(service, pluginMod.MADBALL_SERVICE_UUID);
      if (characteristic === pluginMod.MADBALL_CONFIG_CHAR_UUID) {
        return pluginMod.encodeAsciiBase64(configAscii);
      }
      if (characteristic === pluginMod.MADBALL_WEIGHT_CHAR_UUID) {
        if (opts.weightRead === "__FAIL__") throw new Error("screen off");
        return pluginMod.encodeAsciiBase64(weightAscii);
      }
      throw new Error("unknown char");
    },
    async writeWithResponse(service: string, characteristic: string, b64: string) {
      if (writeError) throw writeError;
      if (opts.rejectWriteWithResponse) {
        throw new Error("characteristicDoesNotSupportWriteWithResponse");
      }
      writes.push({
        mode: "withResponse",
        service,
        char: characteristic,
        ascii: pluginMod.decodeAsciiBase64(b64),
      });
    },
    async writeWithoutResponse(service: string, characteristic: string, b64: string) {
      if (writeError) throw writeError;
      writes.push({
        mode: "withoutResponse",
        service,
        char: characteristic,
        ascii: pluginMod.decodeAsciiBase64(b64),
      });
    },
    async subscribe(service: string, characteristic: string, cb: (b64: string) => Promise<void> | void) {
      subs.set(`${service}/${characteristic}`, cb);
      return {
        async unsubscribe() {
          subs.delete(`${service}/${characteristic}`);
        },
      };
    },
    onDisconnect(cb: () => void) {
      disconnectCb = cb;
    },
  };

  return {
    session: {
      gatt,
      async publish(snapshot: Record<string, unknown>) {
        assertValidSnapshotSchema(snapshot, pluginMod.MADBALL_DATA_CHANNELS);
        published.push(snapshot);
      },
      async reportDisconnected() {
        reportDisconnectedCount += 1;
      },
    },
    writes,
    published,
    getReportDisconnectedCount() {
      return reportDisconnectedCount;
    },
    setWriteError(err: Error | null) {
      writeError = err;
    },
    setConfigAscii(val: string) {
      configAscii = val;
    },
    setWeightAscii(val: string) {
      weightAscii = val;
    },
    async notifyWeight(ascii: string) {
      const cb = subs.get(`${pluginMod.MADBALL_SERVICE_UUID}/${pluginMod.MADBALL_WEIGHT_CHAR_UUID}`);
      if (cb) await cb(pluginMod.encodeAsciiBase64(ascii));
    },
    async notifyConfig(ascii: string) {
      const cb = subs.get(`${pluginMod.MADBALL_SERVICE_UUID}/${pluginMod.MADBALL_CONFIG_CHAR_UUID}`);
      if (cb) await cb(pluginMod.encodeAsciiBase64(ascii));
    },
    fireDisconnect() {
      disconnectCb?.();
    },
  };
}

async function runTests() {
  // 1. Manifest validation against Decaid PluginManifest rules
  assert.equal(manifest.id, "madball-md1.reaplugin");
  assert.equal(manifest.apiVersion, 1);
  assert.ok(manifest.permissions.includes("transport.ble"));
  assert.ok(manifest.permissions.includes("api"));
  assert.equal(manifest.drivers.length, 1);
  assert.equal(manifest.drivers[0].type, "sensor");
  assert.deepEqual(manifest.drivers[0].ble.match.serviceUuids, [pluginMod.MADBALL_SERVICE_UUID]);
  const apiIds = new Set(manifest.api.map((a: any) => a.id));
  for (const s of manifest.drivers[0].surfaces) {
    assert.ok(apiIds.has(s.endpoint), `Surface endpoint ${s.endpoint} must be declared in api`);
  }
  assert.ok(fs.existsSync(path.join(PLUGIN_DIR, "plugin.js")));
  assert.ok(fs.existsSync(path.join(PLUGIN_DIR, "README.md")));

  // 2. Base64 & Protocol codecs
  const samples = ["18.0", "CFGS,BRT80,SLW1.5,MOD1", "STA18.5", "TAR", "A", "AB", "ABC"];
  for (const s of samples) {
    assert.equal(pluginMod.decodeAsciiBase64(pluginMod.encodeAsciiBase64(s)), s);
  }
  assert.equal(pluginMod.parseWeightPayload(" 123.4\r\n"), 123.4);
  assert.equal(pluginMod.parseWeightPayload("-0.2"), -0.2);
  assert.equal(pluginMod.parseWeightPayload("bad"), null);

  const cfg = pluginMod.parseConfigSnapshot(
    "CFGS,UIDABCD,NAMMyMD1,HDV1.0,FMV2.3,BRT65,MOD1,TGM1,TG118.0,TG220.0,OFF90,BUZ0,MIS1,CUP1,CLR0,ADJ0.25,KWN100.0,SLW2.5,FNK2,EDR1,"
  );
  assert.equal(cfg.uid, "ABCD");
  assert.equal(cfg.deviceName, "MyMD1");
  assert.equal(cfg.brightness, 65);
  assert.equal(cfg.autoMode, true);
  assert.equal(cfg.targetMode, 1);
  assert.equal(cfg.targetWeight1, 18.0);
  assert.equal(cfg.targetWeight2, 20.0);
  assert.equal(cfg.autoOffSeconds, 90);
  assert.equal(cfg.buzzer, false);
  assert.equal(cfg.taskState, "running");
  assert.equal(cfg.cupPresent, true);
  assert.equal(cfg.clearing, false);
  assert.equal(cfg.manualOffset, 0.25);
  assert.equal(cfg.calibrationWeight, 100.0);
  assert.equal(cfg.slowDownWeight, 2.5);
  assert.equal(cfg.fnKeyFunction, 2);
  assert.equal(cfg.errorDirection, 1);

  assert.deepEqual(pluginMod.parseStatusNotification("MIS2"), { taskState: "paused" });
  assert.deepEqual(pluginMod.parseStatusNotification("CUP0"), { cupPresent: false });
  assert.deepEqual(pluginMod.parseStatusNotification("CLR1"), { clearing: true });
  assert.deepEqual(pluginMod.parseStatusNotification("MOD1\nTGM2"), { autoMode: true, targetMode: 2 });
  assert.throws(() => pluginMod.buildConfigCommand({ targetWeight1: null }));
  assert.throws(() => pluginMod.buildConfigCommand({ brightness: "" }));

  assert.equal(pluginMod.buildControlCommand("start", { weight: 18.5 }), "STA18.5");
  assert.equal(pluginMod.buildControlCommand("start", {}), "STA");
  assert.equal(pluginMod.buildControlCommand("stop"), "STP");
  assert.equal(pluginMod.buildControlCommand("pause"), "PAU");
  assert.equal(pluginMod.buildControlCommand("resume"), "RES");
  assert.equal(pluginMod.buildControlCommand("tare"), "TAR");
  assert.equal(pluginMod.buildControlCommand("clear"), "CLR");
  assert.equal(pluginMod.buildControlCommand("autoCalibrate"), "ADC");

  assert.equal(pluginMod.buildConfigCommand({ brightness: 150 }), "BRT100");
  assert.equal(pluginMod.buildConfigCommand({ slowDownWeight: 9.0 }), "SLW6.0");
  assert.equal(
    pluginMod.buildConfigCommand({ autoMode: true, targetWeight1: 18.2, buzzer: false }),
    "CFGS,TG118.2,BUZ0,MOD1"
  );
  assert.throws(() => pluginMod.buildConfigCommand({ deviceName: "Bad,Name" }));

  // 3. Full fake-GATT driver + HTTP endpoints + multi-device isolation
  let boundFactory: any = null;
  const emitted: any[] = [];
  const host = {
    log: () => {},
    emit: (ev: string, payload: any) => emitted.push({ ev, payload }),
    devices: {
      async bindDriver(id: string, factory: any) {
        assert.equal(id, "madball-md1");
        boundFactory = factory;
      },
    },
  };
  const plugin = pluginMod.createPlugin(host);
  await plugin.onLoad();
  assert.ok(boundFactory);

  const handler1 = boundFactory.create({ id: "AA:BB:CC:00:00:01", name: "MD1-Bar", advertisement: {} });
  assert.equal(typeof handler1.then, "undefined", "create() must be synchronous");
  assert.equal(handler1.vendor, "Madball");
  assert.equal(handler1.dataChannels.length, 21);

  const fake1 = createFakeGattSession({});
  await handler1.connect(fake1.session);
  assert.ok(fake1.published.length >= 1, "Initial snapshot must be published before connect resolves");
  assert.equal(fake1.published[0].firmwareVersion, "2.4");

  // Default AutoCupDefaultOn=true must auto-send MOD1 on connect when CFGS reports MOD0
  assert.equal(fake1.writes[0].ascii, "MOD1");
  assert.equal(fake1.published[0].autoMode, true);

  await fake1.notifyWeight("12.3");
  assert.equal(fake1.published[fake1.published.length - 1].weight, 12.3);
  const emitsAfterFirstWeight = emitted.length;
  await fake1.notifyWeight("12.3");
  await fake1.notifyWeight("12.3");
  assert.equal(emitted.length, emitsAfterFirstWeight, "Identical weight heartbeats must NOT spam emitLive");
  await fake1.notifyWeight("12.4");
  assert.equal(emitted.length, emitsAfterFirstWeight + 1, "Changed weight MUST emitLive");

  await fake1.notifyConfig("MIS2");
  assert.equal(fake1.published[fake1.published.length - 1].taskState, "paused");
  // Official BLE_Protocol_en.md: CFGS reports MIS0 while paused & CUP1 as placeholder
  await fake1.notifyConfig("CUP0");
  assert.equal(fake1.published[fake1.published.length - 1].cupPresent, false);
  await handler1.execute({ commandId: "refreshConfig", params: {} });
  assert.equal(fake1.published[fake1.published.length - 1].taskState, "paused");
  assert.equal(fake1.published[fake1.published.length - 1].cupPresent, false);

  await fake1.notifyConfig("MIS1");
  assert.equal(fake1.published[fake1.published.length - 1].taskState, "running");

  const startRes = await handler1.execute({ commandId: "start", params: { weight: 19.2 } });
  assert.equal(startRes.ok, true);
  assert.equal(startRes.command, "STA19.2");
  assert.equal(fake1.writes[1].ascii, "STA19.2");

  // Second device with writeWithResponse fallback & screen-off weight read error
  const handler2 = boundFactory.create({ id: "AA:BB:CC:00:00:02", name: "MD1-Lab", advertisement: {} });
  const fake2 = createFakeGattSession({ rejectWriteWithResponse: true, weightRead: "__FAIL__" });
  await handler2.connect(fake2.session);
  assert.equal(fake2.writes[0].mode, "withoutResponse");
  assert.equal(fake2.writes[0].ascii, "MOD1");
  await handler2.execute({ commandId: "tare", params: {} });
  assert.equal(fake2.writes[1].mode, "withoutResponse");
  assert.equal(fake2.writes[1].ascii, "TAR");

  // HTTP endpoints
  const statusRes = await plugin.handleHttpRequest({ endpoint: "status", method: "GET", query: {} });
  assert.equal(statusRes.status, 200);
  const statusJson = JSON.parse(statusRes.body);
  assert.equal(statusJson.connected, true);
  assert.equal(statusJson.devices.length, 2);

  const getCmdRes = await plugin.handleHttpRequest({ endpoint: "command", method: "GET", query: {} });
  assert.equal(getCmdRes.status, 405, "GET /command must return 405");

  const postCmdRes = await plugin.handleHttpRequest({
    endpoint: "command",
    method: "POST",
    query: {},
    body: { deviceId: "AA:BB:CC:00:00:01", commandId: "stop" },
  });
  assert.equal(postCmdRes.status, 200);
  assert.equal(JSON.parse(postCmdRes.body).command, "STP");

  const skinRes = await plugin.handleHttpRequest({ endpoint: "skin", method: "GET", query: {} });
  assert.equal(skinRes.status, 200);
  const skinJson = JSON.parse(skinRes.body);
  assert.equal(skinJson.version, 1);
  assert.equal(skinJson.surfaces[0].kind, "header-button");
  assert.equal(skinJson.live.endpoint, "live");

  // KWN and ADC execute independently
  const kwnRes = await handler1.execute({ commandId: "setConfig", params: { calibrationWeight: 100 } });
  assert.equal(kwnRes.ok, true);
  assert.equal(kwnRes.command, "KWN100.0");
  assert.equal(fake1.writes[fake1.writes.length - 1].ascii, "KWN100.0");

  const adcRes = await handler1.execute({ commandId: "autoCalibrate", params: {} });
  assert.equal(adcRes.ok, true);
  assert.equal(adcRes.command, "ADC");
  assert.equal(fake1.writes[fake1.writes.length - 1].ascii, "ADC");

  const uiRes = await plugin.handleHttpRequest({
    endpoint: "ui",
    method: "GET",
    query: { deviceName: "My <MD1>", return: "https://evil.example" },
  });
  assert.equal(uiRes.status, 200);
  assert.ok(uiRes.body.includes("My &lt;MD1&gt;"), "UI must escape HTML");
  assert.ok(!uiRes.body.includes("https://evil.example"), "Unsafe return URL must be stripped");
  assert.ok(uiRes.body.includes('id="calScaleBtn"'), "UI must have separate KWN scale calibration button");
  assert.ok(uiRes.body.includes('id="calFeedBtn"'), "UI must have separate ADC feedrate calibration button");
  assert.ok(uiRes.body.includes("Calibrate Scale (KWN)"));
  assert.ok(uiRes.body.includes("Calibrate Dose / Feedrate (ADC)"));
  assert.ok(!uiRes.body.includes("Start Clear (EDR1)"), "UI must NOT label EDR1 as Start Clear");
  assert.ok(uiRes.body.includes("EDR0") && uiRes.body.includes("EDR1"), "UI must expose EDR0/EDR1 Error Direction");
  assert.ok(uiRes.body.includes('<option value="1">Preset 1 (TG1)</option>'), "cfgTgm must use 1-based TGM values");
  assert.ok(uiRes.body.includes('<option value="2">Preset 2 (TG2)</option>'), "cfgTgm must use 1-based TGM values");
  assert.ok(uiRes.body.includes("2: Scale Calibration (KWN)"), "cfgFnk must have labeled FNK options");
  const saveCfgBlock = uiRes.body.split('el("saveCfgBtn").onclick')[1]?.split("});")[0] || "";
  assert.ok(!saveCfgBlock.includes("servoReverse"), "saveCfgBtn must NOT overwrite servoReverse (SER)");

  const setConfigCmd = pluginMod.MADBALL_COMMANDS.find((c: any) => c.id === "setConfig");
  assert.equal(setConfigCmd.paramsSchema.properties.targetMode.minimum, 1);
  assert.equal(setConfigCmd.paramsSchema.properties.targetMode.maximum, 2);

  // Disconnect isolation + reportDisconnected invoked
  fake1.fireDisconnect();
  assert.equal(fake1.getReportDisconnectedCount(), 1, "onDisconnect must call session.reportDisconnected()");
  const statusAfter = JSON.parse((await plugin.handleHttpRequest({ endpoint: "status", method: "GET", query: {} })).body);
  assert.equal(statusAfter.devices.length, 1);
  assert.equal(statusAfter.devices[0].id, "AA:BB:CC:00:00:02");

  // Transport disconnect error on write must clean up & reportDisconnected
  fake2.setWriteError(new Error("GATT status 133 disconnected"));
  await assert.rejects(() => handler2.execute({ commandId: "tare", params: {} }));
  assert.equal(fake2.getReportDisconnectedCount(), 1, "GATT disconnect error must call session.reportDisconnected()");
  const statusAfterErr = JSON.parse((await plugin.handleHttpRequest({ endpoint: "status", method: "GET", query: {} })).body);
  assert.equal(statusAfterErr.devices.length, 0, "Dead GATT session must be removed from bindings");
  assert.ok(emitted.length > 0);

  // AutoCupDefaultOn=false skips automatic MOD1 on connect
  const pluginNoAuto = pluginMod.createPlugin(host);
  await pluginNoAuto.onLoad({ AutoCupDefaultOn: false });
  const hNoAuto = boundFactory.create({ id: "AA:BB:CC:00:00:08", name: "MD1-Manual", advertisement: {} });
  const fNoAuto = createFakeGattSession({});
  await hNoAuto.connect(fNoAuto.session);
  assert.equal(fNoAuto.writes.length, 0, "AutoCupDefaultOn=false must NOT write MOD1 on connect");
  hNoAuto.disconnect();

  // 4. Reject missing primary service
  const badHandler = boundFactory.create({ id: "AA:BB:CC:00:00:03", name: "NotMD1", advertisement: {} });
  const badFake = createFakeGattSession({ services: ["0000180f-0000-1000-8000-00805f9b34fb"] });
  await assert.rejects(() => badHandler.connect(badFake.session));

  // 5. PantaRhei Single-Dose Session Tracker & bean consistency integration
  assert.equal(isMadballDeviceRecord({ id: "plugin:madball-md1.reaplugin:madball-md1:AA:BB" }), true);
  assert.equal(isMadballDeviceRecord({ id: "FF:22:07:21:50:70", name: "Decent Scale" }), false);

  const baseSnap = createDefaultMadballSnapshot();
  assert.ok(parseMadballSnapshot(baseSnap));

  let s = createSingleDoseSession(18.0);
  // Normal run: idle -> running (0 -> 18.0g) -> stopped
  s = processMadballSnapshotForSession(s, { ...baseSnap, cupPresent: true, taskState: "running", weight: 0.0 }, 1000).session;
  s = processMadballSnapshotForSession(s, { ...baseSnap, cupPresent: true, taskState: "running", weight: 18.1 }, 2000).session;
  const r1 = processMadballSnapshotForSession(s, { ...baseSnap, cupPresent: true, taskState: "stopped", weight: 18.1 }, 3000);
  s = r1.session;
  assert.equal(r1.loggedRecord?.weightGrams, 18.1);
  assert.equal(r1.loggedRecord?.kind, "normal");

  // Duplicate stop while cup still present must NOT double-count
  const dup = processMadballSnapshotForSession(s, { ...baseSnap, cupPresent: true, taskState: "stopped", weight: 18.1 }, 3500);
  assert.equal(dup.loggedRecord, null);

  // Removing cup releases latch
  s = processMadballSnapshotForSession(s, { ...baseSnap, cupPresent: false, taskState: "stopped", weight: 0.0 }, 4000).session;

  // Cancelled run via STP must NOT log
  s = markSessionStopCommand(s);
  s = processMadballSnapshotForSession(s, { ...baseSnap, cupPresent: true, taskState: "running", weight: 5.0 }, 5000).session;
  // Note: running clears stopCommandPending if a new run starts; simulate mid-run stop:
  s = markSessionStopCommand(s);
  const cancelled = processMadballSnapshotForSession(s, { ...baseSnap, cupPresent: true, taskState: "stopped", weight: 5.0 }, 5500);
  assert.equal(cancelled.loggedRecord, null);
  s = cancelled.session;

  // Hopper clear must NOT log
  s = processMadballSnapshotForSession(s, { ...baseSnap, cupPresent: true, clearing: true, taskState: "running", weight: 4.2 }, 6000).session;
  const clrEnd = processMadballSnapshotForSession(s, { ...baseSnap, cupPresent: true, clearing: false, taskState: "stopped", weight: 0.0 }, 7000);
  assert.equal(clrEnd.loggedRecord, null);
  s = clrEnd.session;

  // Remnant run (9.4g on 18.0g target)
  s = processMadballSnapshotForSession(s, { ...baseSnap, cupPresent: true, taskState: "running", weight: 9.4 }, 8000).session;
  const rem = processMadballSnapshotForSession(s, { ...baseSnap, cupPresent: true, taskState: "stopped", weight: 9.4 }, 9000);
  s = rem.session;
  assert.equal(rem.loggedRecord?.kind, "remnant");

  // Manual log, undo, remove
  s = recordManualSingleDose(s, 17.9, 10000);
  assert.equal(s.records.length, 3);
  s = undoLastSingleDose(s);
  assert.equal(s.records.length, 2);
  s = removeSingleDoseRecord(s, rem.loggedRecord!.id);
  s = recordManualSingleDose(s, 17.9, 11000);

  const summary = summarizeSingleDoseSession(s);
  assert.equal(summary.completedCount, 2);
  assert.equal(summary.totalWeighedGrams, 36.0);
  assert.equal(summary.averageDoseGrams, 18.0);
  assert.equal(checkSingleDoseConsistency(summary.totalWeighedGrams, summary.completedCount, 18.0).isConsistent, true);

  // 6. Dosing mode state machine: single, count (auto-stop at N), full_bag (remnant stop)
  let sSingle = createSingleDoseSession(18.0, { dosingMode: "single" });
  assert.equal(sSingle.targetTubeCount, 1);
  sSingle = processMadballSnapshotForSession(sSingle, { ...baseSnap, cupPresent: true, taskState: "running", weight: 18.0 }, 20000).session;
  const singleDone = processMadballSnapshotForSession(sSingle, { ...baseSnap, cupPresent: true, taskState: "stopped", weight: 18.0 }, 21000);
  assert.equal(singleDone.autoAction, "single_complete");
  assert.equal(singleDone.session.isCompleted, true);
  assert.equal(summarizeSingleDoseSession(singleDone.session).remainingTubes, 0);
  assert.equal(summarizeSingleDoseSession(singleDone.session).isTargetReached, true);

  let sCount = createSingleDoseSession(18.0, { dosingMode: "count", targetTubeCount: 3 });
  assert.equal(summarizeSingleDoseSession(sCount).remainingTubes, 3);
  for (let i = 1; i <= 3; i++) {
    const t0 = 30000 + i * 5000;
    sCount = processMadballSnapshotForSession(sCount, { ...baseSnap, cupPresent: false, taskState: "stopped", weight: 0 }, t0).session;
    sCount = processMadballSnapshotForSession(sCount, { ...baseSnap, cupPresent: true, taskState: "running", weight: 18.0 }, t0 + 1000).session;
    const done = processMadballSnapshotForSession(sCount, { ...baseSnap, cupPresent: true, taskState: "stopped", weight: 18.0 }, t0 + 2000);
    sCount = done.session;
    if (i < 3) {
      assert.equal(done.autoAction, null);
      assert.equal(done.session.isCompleted, false);
      assert.equal(summarizeSingleDoseSession(sCount).remainingTubes, 3 - i);
    } else {
      assert.equal(done.autoAction, "batch_count_reached");
      assert.equal(done.session.isCompleted, true);
      assert.equal(summarizeSingleDoseSession(sCount).remainingTubes, 0);
      assert.equal(summarizeSingleDoseSession(sCount).isTargetReached, true);
    }
  }

  // Extra stop after Set # Tubes target is reached must NOT over-log beyond targetTubeCount
  const overCap = processMadballSnapshotForSession(
    processMadballSnapshotForSession(
      processMadballSnapshotForSession(sCount, { ...baseSnap, cupPresent: false, taskState: "stopped", weight: 0 }, 49000).session,
      { ...baseSnap, cupPresent: true, taskState: "running", weight: 18.0 },
      49500
    ).session,
    { ...baseSnap, cupPresent: true, taskState: "stopped", weight: 18.0 },
    50000
  );
  assert.equal(overCap.loggedRecord, null, "Completed count batch must not auto-log extra tubes");
  assert.equal(overCap.session.records.length, 3);

  // Increasing target tube count resets isCompleted cleanly
  const sCountMore = setSessionDosingMode(sCount, "count", 5);
  assert.equal(sCountMore.isCompleted, false);
  assert.equal(summarizeSingleDoseSession(sCountMore).remainingTubes, 2);

  // Full bag: normal tubes keep going, remnant tube triggers bag_remnant_reached
  let sBag = createSingleDoseSession(18.0, { dosingMode: "full_bag" });
  sBag = processMadballSnapshotForSession(sBag, { ...baseSnap, cupPresent: true, taskState: "running", weight: 18.0 }, 60000).session;
  const bagNorm = processMadballSnapshotForSession(sBag, { ...baseSnap, cupPresent: true, taskState: "stopped", weight: 18.0 }, 61000);
  assert.equal(bagNorm.autoAction, null);
  sBag = processMadballSnapshotForSession(bagNorm.session, { ...baseSnap, cupPresent: false, taskState: "stopped", weight: 0 }, 62000).session;
  sBag = processMadballSnapshotForSession(sBag, { ...baseSnap, cupPresent: true, taskState: "running", weight: 8.5 }, 63000).session;
  const bagRem = processMadballSnapshotForSession(sBag, { ...baseSnap, cupPresent: true, taskState: "stopped", weight: 8.5 }, 64000);
  assert.equal(bagRem.autoAction, "bag_remnant_reached");
  assert.equal(bagRem.loggedRecord?.kind, "remnant");

  // Undosed bag single-dose deduction keeps singleDosePortions undefined
  const undosed = createNewBeanEntry({ name: "Test Ethiopia", roaster: "SEY", totalGrams: 250, remainingGrams: 250 });
  assert.equal(undosed.singleDosePortions, undefined);
  const deducted = deductBeanDose(undosed, 18.1);
  assert.equal(deducted.singleDosePortions, undefined);
  assert.equal(deducted.remainingGrams, 231.9);

  // Availability gating: hidden by default until plugin installed, user enabled, or device present
  const { isMadballAvailable } = await import("../src/services/madballDoser.ts");
  assert.equal(isMadballAvailable({ enabledPref: false, pluginInstalled: false, deviceCount: 0 }), false);
  assert.equal(isMadballAvailable({ enabledPref: true, pluginInstalled: false, deviceCount: 0 }), true);
  assert.equal(isMadballAvailable({ enabledPref: false, pluginInstalled: true, deviceCount: 0 }), true);
  assert.equal(isMadballAvailable({ enabledPref: false, pluginInstalled: false, deviceCount: 1 }), true);

  const beanDrawerSrc = fs.readFileSync(path.resolve(process.cwd(), "src/components/BeanDrawer.tsx"), "utf8");
  assert.ok(beanDrawerSrc.includes("showMadballDoser = false"), "BeanDrawer must default showMadballDoser to false");
  assert.equal(
    (beanDrawerSrc.match(/showMadballDoser &&/g) || []).length >= 2,
    true,
    "BeanDrawer must gate both MD1 buttons behind showMadballDoser"
  );

  assert.equal(pluginMod.buildConfigCommand({ errorDirection: 1 }), "EDR1");
  assert.equal(pluginMod.buildConfigCommand({ errorDirection: 0 }), "EDR0");
  assert.equal(pluginMod.buildConfigCommand({ targetMode: 2 }), "TGM2");
  assert.equal(pluginMod.buildConfigCommand({ targetMode: 1 }), "TGM1");

  // EDR0/EDR1 is strictly Error Direction (NOT hopper clear); CLR starts clear, STP stops clear
  const edrRes = await (async () => {
    const plugin2 = pluginMod.createPlugin(host);
    await plugin2.onLoad();
    const h = boundFactory.create({ id: "AA:BB:CC:00:00:09", name: "MD1-EDR", advertisement: {} });
    const f = createFakeGattSession({
      configRead:
        "CFGS,UID1234,NAMMD1-EDR,HDV1.2,FMV2.4,BRT75,MOD0,TGM1,TG118.0,TG220.5,OFF120,BUZ1,MIS0,CUP1,CLR0,ADJ-0.10,KWN100.0,SLW1.5,FNK1,EDR0,",
    });
    await h.connect(f.session);
    f.setConfigAscii(
      "CFGS,UID1234,NAMMD1-EDR,HDV1.2,FMV2.4,BRT75,MOD0,TGM1,TG118.0,TG220.5,OFF120,BUZ1,MIS0,CUP1,CLR0,ADJ-0.10,KWN100.0,SLW1.5,FNK1,EDR1,"
    );
    await h.execute({ commandId: "setConfig", params: { errorDirection: 1 } });
    const afterEdr1 = f.published[f.published.length - 1];
    assert.equal(afterEdr1.errorDirection, 1);
    assert.equal(afterEdr1.clearing, false, "EDR1 must NOT set clearing=true");
    await h.execute({ commandId: "clear", params: {} });
    assert.equal(f.published[f.published.length - 1].clearing, true);
    await h.execute({ commandId: "stop", params: {} });
    assert.equal(f.published[f.published.length - 1].clearing, false, "STP must reset clearing=false");
    h.disconnect();
    return true;
  })();
  assert.equal(edrRes, true);

  const modalSrc = fs.readFileSync(path.resolve(process.cwd(), "src/components/MadballDoserModal.tsx"), "utf8");
  assert.ok(modalSrc.includes("Error Direction (EDR)"), "EDR must be labeled as Error Direction");
  assert.ok(modalSrc.includes("Stop Clear (STP)"), "STP stop clear button missing");
  assert.ok(modalSrc.includes("Stop: +Only (EDR1)"), "EDR1 quick toggle button missing");
  assert.ok(modalSrc.includes("Stop: ±0.1g (EDR0)"), "EDR0 quick toggle button missing");

  const settingsSrc = fs.readFileSync(path.resolve(process.cwd(), "src/components/SettingsModal.tsx"), "utf8");
  assert.ok(settingsSrc.includes("Madball MD1 Single Doser (BLE)"), "Settings Pairing MD1 card missing");

  // MadballPrefs defaults & handleSaveSettings SER guard
  const { DEFAULT_MADBALL_PREFS, reconnectMadballDevice } = await import("../src/services/madballDoser.ts");
  assert.equal(DEFAULT_MADBALL_PREFS.autoCupDefaultOn, true);
  assert.equal(DEFAULT_MADBALL_PREFS.autoConnectOnLaunch, true);
  assert.equal(DEFAULT_MADBALL_PREFS.autoReconnect, true);

  const handleSaveBlock = modalSrc.split("const handleSaveSettings = async")[1]?.split("const handleCalibrateScale")[0] || "";
  assert.ok(!/servoReverse\s*[:=]/.test(handleSaveBlock) && !/\.servoReverse\b/.test(handleSaveBlock), "MadballDoserModal handleSaveSettings must NOT send servoReverse");

  const appSrc = fs.readFileSync(path.resolve(process.cwd(), "src/App.tsx"), "utf8");
  assert.ok(appSrc.includes('act.view === "madball-doser"'), "App.tsx must handle madball-doser header chip action");

  // reconnectMadballDevice resets stale non-sensor-ready connection and succeeds on single scan pass
  const origFetch = globalThis.fetch;
  try {
    const devId = "plugin:madball-md1.reaplugin:madball-md1:80:45:6b:18:a7:56";
    let step = 0;
    const calls: string[] = [];
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method || "GET"} ${url}`);
      if (url.includes("/api/v1/devices/disconnect")) {
        step = 1;
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      if (url.includes("/api/v1/devices/scan")) {
        step = 2;
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      if (url.includes("/api/v1/devices/connect")) {
        step = 3;
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      if (url.includes("/api/v1/devices")) {
        const list =
          step === 0
            ? [{ id: devId, name: "MD-1", state: "connected" }]
            : step === 1
            ? []
            : step === 2
            ? [{ id: devId, name: "MD-1", state: "discovered" }]
            : [{ id: devId, name: "MD-1", state: "connected" }];
        return new Response(JSON.stringify(list), { status: 200 });
      }
      if (url.includes("/api/v1/sensors")) {
        const sensors = step === 3 ? [{ id: devId, info: { name: "MD-1", vendor: "Madball" } }] : [];
        return new Response(JSON.stringify(sensors), { status: 200 });
      }
      return new Response("[]", { status: 200 });
    }) as typeof fetch;

    const reconRes = await reconnectMadballDevice("http://127.0.0.1:8080", {
      preferredDeviceId: devId,
      waitMs: 500,
      pollMs: 50,
    });
    assert.equal(reconRes.ok, true);
    assert.equal(reconRes.device?.id, devId);
    assert.ok(calls.some((c) => c.includes("/api/v1/devices/disconnect")), "Stale connected device must be reset via disconnect");
    assert.ok(calls.some((c) => c.includes("/api/v1/devices/scan")), "Must scan after stale disconnect");
    assert.ok(calls.some((c) => c.includes("/api/v1/devices/connect")), "Must connect after discovering device");

    // PluginSurfaceManager skips /skin fetches for plugins whose api omits "skin"
    const { PluginSurfaceManager } = await import("../src/services/pluginSurfaces.ts");
    const skinCalls: string[] = [];
    globalThis.fetch = (async (url: string) => {
      if (url.endsWith("/api/v1/plugins")) {
        return new Response(
          JSON.stringify([
            { id: "no-skin.reaplugin", api: [{ id: "status", type: "http" }] },
            { id: "has-skin.reaplugin", api: [{ id: "skin", type: "http" }] },
          ]),
          { status: 200 }
        );
      }
      if (url.includes("/skin")) {
        skinCalls.push(url);
        return new Response(JSON.stringify({ version: 1, surfaces: [] }), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    }) as typeof fetch;
    const mgr = new PluginSurfaceManager();
    mgr.start("http://127.0.0.1:8080");
    await new Promise((r) => setTimeout(r, 50));
    mgr.stop();
    assert.deepEqual(skinCalls, ["http://127.0.0.1:8080/api/v1/plugins/has-skin.reaplugin/skin"]);
  } finally {
    globalThis.fetch = origFetch;
  }

  console.log("PASS: madball_md1_plugin_and_dosing.test.ts (manifest, codecs, fake GATT, AutoCupDefaultOn, reportDisconnected, live emit throttle, HTTP/skin, multi-device isolation, reconnect, 3 modes, gating & official BLE_Protocol_en.md EDR/CLR/STP/TGM rules)");
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});

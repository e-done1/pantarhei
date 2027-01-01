/**
 * PantaRhei Decaid Connection Bridge & Gateway Client
 * Interfaces with live Decaid REST (:8080/api/v1/) and WebSocket (:8080/ws/v1/)
 * feeds, manages DE1 hardware connectivity and Bluetooth scale pairing,
 * with seamless fallback to internal telemetry simulation when offline.
 * Strictly adheres to Decaid OpenAPI v1 (rest_v1.yml, websocket_v1.yml).
 */

import {
  simulator,
  type TelemetryListener,
  type TelemetryPoint,
  type MachineSnapshot,
  type MachineSnapshotState,
  type ScaleSnapshot,
} from "./telemetrySimulator.ts";
import {
  deriveMachineActivity,
  parseShotLifecycle,
  type ShotLifecycle,
} from "./machineActivity.ts";
import {
  computePuckResistance,
  LiveChannelingTracker,
  loadChannelSensitivity,
} from "../utils/graphAnalytics.ts";
import {
  WaterLevelStabilizer,
  applyWaterLevelCorrection,
  clampRefillRawMm,
  waterMmToMl,
  DE1_DEFAULT_REFILL_RAW_MM,
  DE1_WATER_LEVEL_MM_CORRECTION,
} from "../utils/waterLevel.ts";
import {
  buildDecaidShotPatch,
  buildDYE2WorkflowContext,
} from "./dyeBridge.ts";
import type { ProfileItem } from "../types/profile.ts";
import {
  isPrimaryEspressoScaleDevice,
  resolveScaleRecoveryPolicy,
  selectConnectedGrinder,
  selectPrimaryEspressoScale,
  type ConnectedRuntimeGrinder,
} from "../utils/deviceRoles.ts";
import {
  serializeToDecaidV2,
  sanitizeProfileForRea,
} from "../types/profile.ts";
import type { ShotRecord } from "../types/shot.ts";
import type { DecaidSteamRecord } from "../types/drinkWorkflow.ts";
import { createTimeoutSignal } from "../utils/timeoutSignal.ts";
import type { SteamTabConfig } from "../types/cockpitTabs.ts";
import {
  inferReleaseChannel,
  type MachineConnectionStatus,
  type ScaleConnectionStatus,
  type DE1MachineInfo,
  type DiscoveredMachine,
  type PairedScaleInfo,
  type DiscoveredScale,
  type SystemVersionInfo,
  type FirmwareFlashProgress,
  type UpdateExecutionResult,
  type ReleaseChannel,
} from "../types/device.ts";

export type DeviceEventListener = () => void;
export type ScalePowerMode = "disabled" | "displayOff" | "disconnect";

export interface DecaidConnectionManagerStatus {
  phase: "idle" | "scanning" | "connectingMachine" | "connectingScale" | "ready";
  foundMachines: Array<{ id: string; name: string; state?: string; type?: string; connectionType?: string }>;
  foundScales: Array<{ id: string; name: string; state?: string; type?: string }>;
  pendingAmbiguity: "machinePicker" | "scalePicker" | null;
  error: { code?: string; message?: string; suggestion?: string } | null;
}

export interface ScaleAutoRetryContext {
  scaleConnected: boolean;
  retryCount: number;
  maxRetries?: number;
  hasScaleId: boolean;
  scalePowerMode: ScalePowerMode;
  machineAsleep: boolean;
  inWakeGrace: boolean;
  hostScanning: boolean;
  waitCount: number;
  maxWaits?: number;
  gatewayVersion?: string;
}

export type ScaleAutoRetryAction = "stop" | "wait" | "retry";

/**
 * Pure scale auto-reconnect policy matching Streamline's safe BLE radio guard:
 * stops when connected/sleeping/disconnect-power-mode/exhausted or when Decaid >= 0.8.8
 * manages preferred-scale recovery natively, waits during WakeGrace/scan, else retries.
 */
export function scaleAutoRetryDecision(ctx: ScaleAutoRetryContext): ScaleAutoRetryAction {
  const maxRetries = ctx.maxRetries ?? 3;
  const maxWaits = ctx.maxWaits ?? 6;
  if (
    ctx.gatewayVersion &&
    resolveScaleRecoveryPolicy(ctx.gatewayVersion).hasNativeScaleRecovery
  ) {
    return "stop";
  }
  if (
    ctx.scaleConnected ||
    ctx.retryCount >= maxRetries ||
    !ctx.hasScaleId ||
    ctx.scalePowerMode === "disconnect" ||
    ctx.machineAsleep ||
    ctx.waitCount >= maxWaits
  ) {
    return "stop";
  }
  if (ctx.inWakeGrace || ctx.hostScanning) {
    return "wait";
  }
  return "retry";
}

function normalizeVersionString(val: unknown): string {
  return String(val ?? "").trim().replace(/^v(?=\d)/i, "");
}

/**
 * Computes instantaneous puck resistance derivative (dR/dt) using the actual
 * inter-frame time delta in seconds rather than a fixed tick interval.
 */
export function computeLiveResistanceRate(
  prevResistance: number,
  currResistance: number,
  prevTimestampMs: number,
  currTimestampMs: number,
  minDtSeconds = 0.01
): number {
  if (
    !Number.isFinite(prevResistance) ||
    !Number.isFinite(currResistance) ||
    !Number.isFinite(prevTimestampMs) ||
    !Number.isFinite(currTimestampMs) ||
    prevResistance <= 0 ||
    currResistance <= 0 ||
    prevTimestampMs <= 0
  ) {
    return 0;
  }
  const dtSeconds = (currTimestampMs - prevTimestampMs) / 1000;
  if (dtSeconds < minDtSeconds) {
    return 0;
  }
  return (currResistance - prevResistance) / dtSeconds;
}

/**
 * Parses Decaid's GET /api/v1/update (AppUpdateState schema).
 * Never reports an update unless `phase === "available"` (or legacy `updateAvailable: true`)
 * AND a distinct non-empty `latestVersion` is offered.
 */
export function parseDecaidAppUpdateState(
  updData: any,
  currentSw: string
): { available: boolean; latestVersion: string } {
  const rawLatest = updData?.latestVersion || updData?.version || "";
  const latestVersion = String(rawLatest).trim();
  const normLatest = normalizeVersionString(latestVersion);
  const normCurr = normalizeVersionString(currentSw);
  const phase = String(updData?.phase || "").trim().toLowerCase();
  const flaggedAvailable = phase === "available" || updData?.updateAvailable === true;
  const available = Boolean(flaggedAvailable && normLatest && normLatest !== normCurr);
  return {
    available,
    latestVersion: available ? latestVersion : String(currentSw || "").trim(),
  };
}

/**
 * Parses Decaid's GET /api/v1/machine/firmware (FirmwareCatalog schema).
 * Requires `updateAvailable === true`, a connected `machine` object, and an applicable/eligible
 * artifact whose version/build differs from `currentFw`.
 */
export function parseDecaidFirmwareCatalog(
  fwCatalog: any,
  currentFw: string
): { available: boolean; latestVersion: string; artifactId?: string; releaseNotes?: string } {
  const fallback = String(currentFw || "").trim();
  if (!fwCatalog || fwCatalog.updateAvailable !== true || fwCatalog.machine == null) {
    return { available: false, latestVersion: fallback };
  }
  const artifacts = Array.isArray(fwCatalog)
    ? fwCatalog
    : Array.isArray(fwCatalog.artifacts)
    ? fwCatalog.artifacts
    : [];
  const recId = typeof fwCatalog.recommendedArtifactId === "string" ? fwCatalog.recommendedArtifactId : "";
  const target =
    (recId ? artifacts.find((a: any) => a?.id === recId) : undefined) ||
    artifacts.find(
      (a: any) =>
        a?.eligibility?.status === "applicable" ||
        a?.eligibility?.status === "eligible" ||
        a?.eligible === true
    );
  const artifactVersion = String(
    target?.versionLabel ?? target?.build ?? target?.version ?? ""
  ).trim();
  const normLatest = normalizeVersionString(artifactVersion);
  const normCurr = normalizeVersionString(currentFw);
  const available = Boolean(target && normLatest && normLatest !== normCurr);
  const artifactId = available && typeof target?.id === "string" ? target.id : undefined;
  const releaseNotes =
    available && typeof target?.releaseNotes === "string" && target.releaseNotes.trim()
      ? target.releaseNotes.trim()
      : undefined;
  const result: { available: boolean; latestVersion: string; artifactId?: string; releaseNotes?: string } = {
    available,
    latestVersion: available ? artifactVersion : fallback,
  };
  if (artifactId) result.artifactId = artifactId;
  if (releaseNotes) result.releaseNotes = releaseNotes;
  return result;
}

/**
 * Parses one NDJSON progress event line emitted by Decaid's
 * POST /api/v1/machine/firmware/apply (`FirmwareProgressEvent` schema).
 */
export function parseFirmwareProgressLine(line: string): FirmwareFlashProgress | null {
  const trimmed = String(line || "").trim();
  if (!trimmed) return null;
  let parsed: any;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;

  const rawStatus = String(parsed.status ?? parsed.type ?? parsed.event ?? "").toLowerCase();
  const rawProgress = Number(parsed.progress);
  const errorText =
    typeof parsed.error === "string" && parsed.error.trim()
      ? parsed.error.trim()
      : undefined;
  const stageSuffix =
    typeof parsed.stage === "string" && parsed.stage.trim()
      ? ` (stage: ${parsed.stage.trim()})`
      : "";
  const causeSuffix =
    typeof parsed.cause === "string" && parsed.cause.trim()
      ? ` — ${parsed.cause.trim()}`
      : "";

  if (rawStatus === "erasing") {
    return {
      status: "erasing",
      progress: 0,
      message: typeof parsed.message === "string" && parsed.message.trim()
        ? parsed.message.trim()
        : "Erasing DE1 flash memory...",
    };
  }
  if (rawStatus === "uploading") {
    const p = Number.isFinite(rawProgress) ? Math.max(0, Math.min(1, rawProgress)) : 0;
    const pct = Math.round(p * 100);
    return {
      status: p >= 0.99 ? "verifying" : "uploading",
      progress: p,
      message: p >= 0.99
        ? `Uploading ${pct}% — waiting for CRC verification...`
        : `Uploading firmware via BLE (${pct}%)...`,
    };
  }
  if (rawStatus === "verifying") {
    const p = Number.isFinite(rawProgress) ? Math.max(0, Math.min(1, rawProgress)) : 1;
    return {
      status: "verifying",
      progress: p,
      message: typeof parsed.message === "string" && parsed.message.trim()
        ? parsed.message.trim()
        : "Verifying firmware CRC checksum...",
    };
  }
  if (rawStatus === "done") {
    return {
      status: "done",
      progress: 1,
      message: typeof parsed.message === "string" && parsed.message.trim()
        ? parsed.message.trim()
        : "Firmware flash and CRC verification completed.",
    };
  }
  if (rawStatus === "cancelled" || rawStatus === "canceled") {
    return {
      status: "cancelled",
      progress: -1,
      message: typeof parsed.message === "string" && parsed.message.trim()
        ? parsed.message.trim()
        : "Firmware update cancelled.",
    };
  }
  if (rawStatus === "error" || rawStatus === "failed" || errorText) {
    const combinedError = `${errorText || parsed.message || "Firmware flash failed."}${stageSuffix}${causeSuffix}`.trim();
    return {
      status: "error",
      progress: -1,
      error: combinedError,
      message: combinedError,
    };
  }
  return null;
}

export class DecaidClient {
  private isLiveMachineConnected = false;
  private isGatewayConnected = false;
  private isFirmwareFlashing = false;
  private connectGeneration = 0;
  private scaleSyncInFlight: Promise<boolean> | null = null;
  private connectionManagerStatus: DecaidConnectionManagerStatus | null = null;
  private wsMachine: WebSocket | null = null;
  private wsScale: WebSocket | null = null;
  private wsShotSettings: WebSocket | null = null;
  private wsWaterLevels: WebSocket | null = null;
  private wsShotState: WebSocket | null = null;
  private wsDevices: WebSocket | null = null;
  private lastWaterLevels: { currentLevel: number; refillLevel: number } | null = null;
  private waterLevelStabilizer = new WaterLevelStabilizer();
  private shotLifecycle: ShotLifecycle | null = null;
  private latestShotId: string | null = null;
  private liveChannelTracker = new LiveChannelingTracker();
  private gatewayLocalIp = "";
  private machineSnapshotStaleTimer: ReturnType<typeof setTimeout> | null = null;
  private wsReconnectTimers: Map<string, ReturnType<typeof setTimeout>> = new Map();
  private telemetryListeners: Set<TelemetryListener> = new Set();
  private deviceListeners: Set<DeviceEventListener> = new Set();
  private lastRawDevicesList: any[] = [];
  private rawDeviceListeners: Set<(devices: any[]) => void> = new Set();
  private host: string;
  private port: number;
  private baseUrl: string;

  // Live WebSocket state & UL compliance tracking
  private liveShotStartTimestamp = 0;
  private ulSafetyRestricted = false;
  private activeProfileSteps: Array<{ name?: string }> = [];
  private lastMachineSnapshot: MachineSnapshot = {
    state: "idle",
    groupTemperature: 93.0,
    targetGroupTemp: 93.0,
    steamTemperature: 150.0,
    targetSteamTemp: 150.0,
    waterLevelMl: 0,
    pressure: 0,
    flow: 0,
    profileFrame: 0,
  };
  private lastScaleSnapshot: ScaleSnapshot = {
    weight: 0,
    weightFlow: 0,
    battery: 92,
    isTared: true,
  };

  // Machine state
  private machineStatus: MachineConnectionStatus = "disconnected";
  private machineInfo: DE1MachineInfo = {
    model: "Decent DE1",
    serialNumber: "",
    firmwareVersion: "",
    bleVersion: "",
    softwareVersion: "",
    state: "disconnected",
    headTemp: 0,
    targetHeadTemp: 93.0,
    steamTemp: 0,
    waterLevelMl: 0,
    isWarmedUp: false,
  };

  // Decaid & DE1 System Version & Update Channel State
  private targetChannel: ReleaseChannel = "stable";
  private systemVersion: SystemVersionInfo = {
    softwareVersion: "2.1.0",
    firmwareVersion: "1.42",
    bleVersion: "2.1",
    latestSoftwareVersion: "2.1.4",
    latestFirmwareVersion: "1.44",
    softwareUpdateAvailable: false,
    firmwareUpdateAvailable: false,
    softwareChannel: "stable",
    firmwareChannel: "stable",
    targetChannel: "stable",
    lastChecked: "Just now",
    statusMessage: "Decaid Gateway connected",
  };

  // Bluetooth scale pairing state (populated exclusively from Decaid live gateway)
  private scaleStatus: ScaleConnectionStatus = "disconnected";
  private pairedScale: PairedScaleInfo | null = null;
  private preferredScaleId: string | null = null;
  private knownScaleName: string | null = null;
  private scalePowerMode: ScalePowerMode = "displayOff";
  private isHostScaleScanning = false;
  private wakeGraceUntil = 0;
  private scaleAutoRetryTimer: ReturnType<typeof setTimeout> | null = null;
  private scaleAutoRetryCount = 0;
  private scaleAutoWaitCount = 0;
  private isReconnectingScaleFlag = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private connectedRuntimeGrinder: ConnectedRuntimeGrinder | null = null;

  private clearPendingUpdateFlags(): void {
    this.systemVersion.softwareUpdateAvailable = false;
    this.systemVersion.firmwareUpdateAvailable = false;
    this.systemVersion.latestFirmwareArtifactId = undefined;
    this.systemVersion.latestFirmwareReleaseNotes = undefined;
  }

  private resetScaleSnapshot(): void {
    this.lastScaleSnapshot = {
      weight: 0,
      weightFlow: 0,
      battery: 0,
      isTared: false,
    };
  }

  private closeSocket(sock: WebSocket | null): void {
    if (!sock) return;
    try {
      sock.onopen = null;
      sock.onmessage = null;
      sock.onclose = null;
      sock.onerror = null;
      sock.close();
    } catch {}
  }

  private resetWaterLevelState(): void {
    this.waterLevelStabilizer.reset();
    this.lastWaterLevels = null;
    this.machineInfo.waterLevelMm = undefined;
    this.machineInfo.waterRefillLevelMm = undefined;
    this.machineInfo.waterLevelMl = 0;
    this.lastMachineSnapshot.waterLevelMm = undefined;
    this.lastMachineSnapshot.waterRefillLevelMm = undefined;
    this.lastMachineSnapshot.waterLevelMl = 0;
  }

  private applyIncomingWaterLevels(
    rawCurrentLevel: number,
    rawRefillLevel?: number,
    timestampMs = Date.now(),
    emitUpdate = false
  ): void {
    const smoothedRaw = this.waterLevelStabilizer.push(rawCurrentLevel, timestampMs);
    if (smoothedRaw === null || !Number.isFinite(smoothedRaw)) return;
    const refillRaw =
      typeof rawRefillLevel === "number" && Number.isFinite(rawRefillLevel)
        ? Math.max(0, rawRefillLevel)
        : (this.lastWaterLevels?.refillLevel ?? DE1_DEFAULT_REFILL_RAW_MM);
    const safeCurrent = Math.max(0, smoothedRaw);
    const correctedMm = applyWaterLevelCorrection(safeCurrent);
    const correctedRefillMm = applyWaterLevelCorrection(refillRaw);
    const correctedMl = waterMmToMl(correctedMm);

    this.lastWaterLevels = { currentLevel: safeCurrent, refillLevel: refillRaw };
    this.machineInfo.waterLevelMm = correctedMm;
    this.machineInfo.waterRefillLevelMm = correctedRefillMm;
    this.machineInfo.waterLevelMl = correctedMl;
    this.lastMachineSnapshot.waterLevelMm = correctedMm;
    this.lastMachineSnapshot.waterRefillLevelMm = correctedRefillMm;
    this.lastMachineSnapshot.waterLevelMl = correctedMl;

    if (emitUpdate) {
      this.notifyDeviceListeners();
      if (this.lastMachineSnapshot.state !== "espresso") {
        const snapshotCopy: MachineSnapshot = { ...this.lastMachineSnapshot };
        const scaleCopy: ScaleSnapshot = { ...this.lastScaleSnapshot };
        const point: TelemetryPoint = {
          timestamp: Date.now(),
          timeSeconds: 0,
          pressure: snapshotCopy.pressure,
          targetPressure: 0,
          flow: snapshotCopy.flow,
          targetFlow: 0,
          weightFlow: this.scaleStatus === "connected" ? scaleCopy.weightFlow : 0,
          weight: this.scaleStatus === "connected" ? scaleCopy.weight : 0,
          groupTemperature: snapshotCopy.groupTemperature,
          targetGroupTemp: snapshotCopy.targetGroupTemp,
          steamTemperature: snapshotCopy.steamTemperature,
          puckResistance: 0,
          phase: "idle",
          profileFrame: snapshotCopy.profileFrame,
          stepName: snapshotCopy.state === "sleeping" ? "Sleeping" : "Idle",
          channelDetected: false,
        };
        this.telemetryListeners.forEach((listener) => {
          try {
            listener(point, snapshotCopy, scaleCopy);
          } catch (err) {
            console.warn("Telemetry listener error:", err);
          }
        });
      }
    }
  }

  private closeAllSockets(): void {
    this.closeSocket(this.wsMachine);
    this.closeSocket(this.wsScale);
    this.closeSocket(this.wsShotSettings);
    this.closeSocket(this.wsWaterLevels);
    this.closeSocket(this.wsShotState);
    this.closeSocket(this.wsDevices);
    this.wsMachine = null;
    this.wsScale = null;
    this.wsShotSettings = null;
    this.wsWaterLevels = null;
    this.wsShotState = null;
    this.wsDevices = null;
    this.resetWaterLevelState();
  }

  private mapDiscoveredMachine(d: any): DiscoveredMachine {
    const id = String(d?.id || "");
    const name = String(d?.name || d?.model || "Decent DE1");
    let connectionType: DiscoveredMachine["connectionType"] = "ble";
    if (d?.connectionType === "usb" || d?.connectionType === "network" || d?.connectionType === "ble") {
      connectionType = d.connectionType;
    } else if (/\/dev\/tty|usb|serial|^com\d+/i.test(id)) {
      connectionType = "usb";
    } else if (/^(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?$|^localhost(?::\d+)?$/i.test(id)) {
      connectionType = "network";
    }
    return {
      id,
      name,
      model: String(d?.model || name || "Decent DE1"),
      address: String(d?.address || id || `${this.host}:${this.port}`),
      ...(typeof d?.rssi === "number" ? { rssi: d.rssi } : {}),
      connectionType,
    };
  }

  constructor() {
    const isBrowser = typeof window !== "undefined";
    // Check reaHostname first (standard Decaid skins ecosystem key), then pantarhei_decaid_host, then window.location.hostname
    const savedHost = isBrowser
      ? localStorage.getItem("reaHostname") || localStorage.getItem("pantarhei_decaid_host")
      : null;
    const savedPort = isBrowser
      ? localStorage.getItem("reaPort") || localStorage.getItem("pantarhei_decaid_port")
      : null;
    const savedChannel = isBrowser ? localStorage.getItem("pantarhei_update_channel") : null;

    if (savedChannel === "beta" || savedChannel === "nightly" || savedChannel === "stable") {
      this.targetChannel = savedChannel;
      this.systemVersion.targetChannel = savedChannel;
    }

    // Default to hostname if available, otherwise 127.0.0.1 for local tablet
    this.host =
      savedHost ||
      (isBrowser && window.location.hostname && window.location.hostname !== ""
        ? window.location.hostname
        : "127.0.0.1");
    const parsedPort = savedPort ? parseInt(savedPort, 10) : 8080;
    this.port = Number.isFinite(parsedPort) && parsedPort > 0 && parsedPort <= 65535 ? parsedPort : 8080;
    this.baseUrl = `http://${this.host}:${this.port}`;

    if (isBrowser) {
      this.attemptLiveConnect();
    }
  }

  // Device Event Subscription
  public addDeviceListener(listener: DeviceEventListener): () => void {
    this.deviceListeners.add(listener);
    return () => {
      this.deviceListeners.delete(listener);
    };
  }

  private notifyDeviceListeners(): void {
    this.deviceListeners.forEach((fn) => {
      try {
        fn();
      } catch (err) {
        console.warn("Device listener error:", err);
      }
    });
  }

  public getLastRawDevicesList(): any[] {
    return this.lastRawDevicesList.slice();
  }

  public subscribeRawDevicesList(listener: (devices: any[]) => void): () => void {
    this.rawDeviceListeners.add(listener);
    if (this.lastRawDevicesList.length > 0) {
      try {
        listener(this.lastRawDevicesList.slice());
      } catch (err) {
        console.warn("Raw device listener error:", err);
      }
    }
    return () => {
      this.rawDeviceListeners.delete(listener);
    };
  }

  private notifyRawDeviceListeners(devices: any[]): void {
    this.lastRawDevicesList = devices.slice();
    const copy = this.lastRawDevicesList.slice();
    this.rawDeviceListeners.forEach((fn) => {
      try {
        fn(copy);
      } catch (err) {
        console.warn("Raw device listener error:", err);
      }
    });
  }

  // Telemetry Stream Subscription
  public subscribe(listener: TelemetryListener): () => void {
    this.telemetryListeners.add(listener);

    const unsubSim = simulator.subscribe((point, machine, scale) => {
      if (this.machineStatus === "simulator") {
        // Sync machine info and scale weight only when explicitly running in simulator mode
        this.machineInfo.state = machine.state as any;
        this.machineInfo.headTemp = machine.groupTemperature;
        this.machineInfo.steamTemp = machine.steamTemperature;
        this.machineInfo.waterLevelMl = machine.waterLevelMl;
        if (this.pairedScale) {
          this.pairedScale.weightGrams = scale.weight;
        }
        listener(point, machine, scale);
      }
    });

    return () => {
      this.telemetryListeners.delete(listener);
      unsubSim();
    };
  }

  // Live Machine Connection
  public async connectLiveMachine(
    targetHost?: string,
    targetPort?: number,
    options?: { silent?: boolean }
  ): Promise<boolean> {
    const gen = ++this.connectGeneration;
    const isSilent = Boolean(options?.silent);
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    const prevHost = this.host;
    const prevPort = this.port;
    if (targetHost) this.host = targetHost;
    if (targetPort) this.port = targetPort;
    if (this.host !== prevHost || this.port !== prevPort) {
      this.clearWsTimers();
      this.closeAllSockets();
    }
    this.baseUrl = `http://${this.host}:${this.port}`;

    if (typeof window !== "undefined") {
      try {
        localStorage.setItem("pantarhei_decaid_host", this.host);
        localStorage.setItem("reaHostname", this.host);
        localStorage.setItem("pantarhei_decaid_port", this.port.toString());
        localStorage.setItem("reaPort", this.port.toString());
      } catch {}
    }

    if (!isSilent) {
      this.machineStatus = "connecting";
      this.notifyDeviceListeners();
    }

    try {
      // 1. Connection probe: GET /api/v1/machine/state
      // This is the official OpenAPI endpoint returning the MachineSnapshot schema.
      const res = await fetch(`${this.baseUrl}/api/v1/machine/state`, {
        method: "GET",
        headers: { "Content-Type": "application/json" },
        signal: createTimeoutSignal(3000),
      });

      if (gen !== this.connectGeneration) {
        return false;
      }

      if (res.ok) {
        const wasGatewayConnected = this.isGatewayConnected;
        const prevStatus = this.machineStatus;
        this.isGatewayConnected = true;
        const data = await res.json();
        if (gen !== this.connectGeneration) {
          return false;
        }
        // Handle data.state as object ({ state: "...", substate: "..." }) or string
        const stateValue = typeof data.state === "object" && data.state !== null ? data.state.state : data.state;
        const substateValue =
          typeof data.state === "object" && data.state !== null
            ? String(data.state.substate || "")
            : String(data.substate || "");
        const rawStateStr = String(stateValue || "idle");
        const rawStateLower = rawStateStr.toLowerCase();
        const isMachineDisconnected = rawStateLower === "disconnected" || data.connected === false;

        if (isMachineDisconnected) {
          const prevLocalIp = this.gatewayLocalIp;
          const prevSwVersion = this.machineInfo.softwareVersion;
          this.isLiveMachineConnected = false;
          this.machineStatus = "disconnected";
          this.machineInfo.state = "disconnected";
          this.resetWaterLevelState();
          this.clearPendingUpdateFlags();
          // Decaid Gateway is reachable even while DE1 BLE handshake is still running; keep WS feeds active
          try {
            const gwRes = await fetch(`${this.baseUrl}/api/v1/info`, {
              signal: createTimeoutSignal(2000),
            });
            if (gen === this.connectGeneration && gwRes.ok) {
              const gwInfo = await gwRes.json();
              if (gwInfo.localIp) this.gatewayLocalIp = String(gwInfo.localIp);
              if (gwInfo.version) {
                const v = String(gwInfo.version);
                this.machineInfo.softwareVersion = v;
                this.systemVersion.softwareVersion = v;
              }
            }
          } catch {}
          if (gen === this.connectGeneration) {
            if (!this.wsMachine || this.wsMachine.readyState > 1) {
              this.setupMachineWebSocket();
            }
            if (!this.wsDevices || this.wsDevices.readyState > 1) {
              this.setupDevicesWebSocket();
            }
            const metaChanged =
              prevStatus !== "disconnected" ||
              !wasGatewayConnected ||
              this.gatewayLocalIp !== prevLocalIp ||
              this.machineInfo.softwareVersion !== prevSwVersion;
            if (!isSilent || metaChanged) {
              this.notifyDeviceListeners();
            }
            this.scheduleAutoReconnect();
          }
          return false;
        }

        const activity = deriveMachineActivity(rawStateStr, substateValue);
        const normalizedState = this.normalizeMachineState(activity, rawStateLower);
        const headTemp =
          typeof data.groupTemperature === "number"
            ? data.groupTemperature
            : typeof data.headTemp === "number"
            ? data.headTemp
            : this.lastMachineSnapshot.groupTemperature;
        const targetHeadTemp =
          typeof data.targetGroupTemperature === "number"
            ? data.targetGroupTemperature
            : typeof data.targetGroupTemp === "number"
            ? data.targetGroupTemp
            : this.lastMachineSnapshot.targetGroupTemp;
        const steamTemp =
          typeof data.steamTemperature === "number"
            ? data.steamTemperature
            : typeof data.steamTemp === "number"
            ? data.steamTemp
            : this.lastMachineSnapshot.steamTemperature;
        const targetSteamTemp =
          typeof data.targetSteamTemperature === "number"
            ? data.targetSteamTemperature
            : typeof data.targetSteamTemp === "number"
            ? data.targetSteamTemp
            : this.lastMachineSnapshot.targetSteamTemp;

        this.machineInfo.state = normalizedState;
        this.machineInfo.substate = substateValue;
        this.machineInfo.headTemp = headTemp;
        this.machineInfo.targetHeadTemp = targetHeadTemp;
        this.machineInfo.steamTemp = steamTemp;
        this.machineInfo.targetSteamTemp = targetSteamTemp;
        this.lastMachineSnapshot = {
          ...this.lastMachineSnapshot,
          state: normalizedState,
          rawState: rawStateStr,
          rawSubstate: substateValue,
          activity,
          groupTemperature: headTemp,
          targetGroupTemp: targetHeadTemp,
          steamTemperature: steamTemp,
          targetSteamTemp: targetSteamTemp,
          pressure: typeof data.pressure === "number" ? data.pressure : this.lastMachineSnapshot.pressure,
          flow: typeof data.flow === "number" ? data.flow : this.lastMachineSnapshot.flow,
          profileFrame: typeof data.profileFrame === "number" ? data.profileFrame : this.lastMachineSnapshot.profileFrame,
        };

        this.isLiveMachineConnected = true;
        this.machineStatus = "connected";

        // 2. Fetch machine hardware info: GET /api/v1/machine/info
        try {
          const infoRes = await fetch(`${this.baseUrl}/api/v1/machine/info`, {
            signal: createTimeoutSignal(2000),
          });
          if (infoRes.ok) {
            const info = await infoRes.json();
            if (info.serialNumber) this.machineInfo.serialNumber = String(info.serialNumber);
            if (info.model) this.machineInfo.model = String(info.model);
            if (info.version) this.machineInfo.firmwareVersion = String(info.version);
            if (typeof info.GHC === "boolean") {
              this.machineInfo.ghcInstalled = info.GHC;
              this.ulSafetyRestricted = info.GHC;
            }
            if (info.extra && typeof info.extra === "object") {
              if (typeof info.extra.refillKit === "boolean") {
                this.machineInfo.hasRefillKit = info.extra.refillKit;
                this.lastMachineSnapshot.hasRefillKit = info.extra.refillKit;
              }
              if (typeof info.extra.voltage === "number") {
                this.machineInfo.voltage = info.extra.voltage;
              }
            }
          }
        } catch {}

        // 2b. Fetch Decaid gateway metadata (/api/v1/info) for LAN IP & software version
        try {
          const gwRes = await fetch(`${this.baseUrl}/api/v1/info`, {
            signal: createTimeoutSignal(2000),
          });
          if (gwRes.ok) {
            const gwInfo = await gwRes.json();
            if (gwInfo.localIp) this.gatewayLocalIp = String(gwInfo.localIp);
            if (gwInfo.version) {
              const v = String(gwInfo.version);
              this.machineInfo.softwareVersion = v;
              this.systemVersion.softwareVersion = v;
            }
          }
        } catch {}

        // 2c. Seed water levels from GET /api/v1/machine/waterLevels (mm)
        this.resetWaterLevelState();
        try {
          const wlRes = await fetch(`${this.baseUrl}/api/v1/machine/waterLevels`, {
            signal: createTimeoutSignal(4000),
          });
          if (wlRes.ok) {
            const wl = await wlRes.json();
            if (typeof wl.currentLevel === "number") {
              this.applyIncomingWaterLevels(wl.currentLevel, wl.refillLevel, Date.now(), false);
            }
          }
        } catch {}

        if (gen !== this.connectGeneration) {
          return false;
        }

        // 3. Connect real-time WebSocket channels
        this.setupMachineWebSocket();
        this.setupScaleWebSocket();
        this.setupShotSettingsWebSocket();
        this.setupWaterLevelsWebSocket();
        this.setupShotStateWebSocket();
        this.setupDevicesWebSocket();
        await this.syncScaleInfo();
        await this.fetchScalePowerMode();
        if (gen !== this.connectGeneration) {
          return false;
        }
        if (this.scaleStatus !== "connected" && this.preferredScaleId) {
          this.scheduleScaleAutoRetry();
        }
        void this.checkSystemVersions().catch(() => {});
        this.notifyDeviceListeners();
        return true;
      }
    } catch {
      // Live connect probe failed
    }

    if (gen !== this.connectGeneration) {
      return false;
    }

    const changed =
      this.isGatewayConnected ||
      this.isLiveMachineConnected ||
      this.machineStatus !== "disconnected";
    if (changed) {
      this.clearWsTimers();
      this.closeAllSockets();
    }
    this.isGatewayConnected = false;
    this.isLiveMachineConnected = false;
    this.machineStatus = "disconnected";
    this.connectionManagerStatus = null;
    this.liveShotStartTimestamp = 0;
    this.liveChannelTracker.reset();
    this.clearPendingUpdateFlags();
    if (!isSilent || changed) {
      this.notifyDeviceListeners();
    }
    this.scheduleAutoReconnect();
    return false;
  }

  private clearWsTimers(): void {
    if (this.machineSnapshotStaleTimer) {
      clearTimeout(this.machineSnapshotStaleTimer);
      this.machineSnapshotStaleTimer = null;
    }
    this.wsReconnectTimers.forEach((timer) => clearTimeout(timer));
    this.wsReconnectTimers.clear();
  }

  private scheduleWsReconnect(channel: string, connectFn: () => void, delayMs = 3000): void {
    if (typeof window === "undefined") return;
    if (!this.isGatewayConnected && !this.isLiveMachineConnected) return;
    const existing = this.wsReconnectTimers.get(channel);
    if (existing) clearTimeout(existing);
    const timer = setTimeout(() => {
      this.wsReconnectTimers.delete(channel);
      if (this.isGatewayConnected || this.isLiveMachineConnected) {
        connectFn();
      }
    }, delayMs);
    this.wsReconnectTimers.set(channel, timer);
  }

  public disconnectLiveMachine(): void {
    this.connectGeneration += 1;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.stopScaleAutoRetry();
    this.clearWsTimers();
    this.closeAllSockets();
    this.isGatewayConnected = false;
    this.isLiveMachineConnected = false;
    this.connectionManagerStatus = null;
    this.machineStatus = "disconnected";
    this.liveShotStartTimestamp = 0;
    this.liveChannelTracker.reset();
    this.clearPendingUpdateFlags();
    this.notifyDeviceListeners();
  }

  public enableSimulatorMode(): void {
    this.connectGeneration += 1;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.stopScaleAutoRetry();
    this.clearWsTimers();
    this.closeAllSockets();
    this.isGatewayConnected = false;
    this.isLiveMachineConnected = false;
    this.connectionManagerStatus = null;
    this.machineStatus = "simulator";
    this.pairedScale = null;
    this.scaleStatus = "disconnected";
    this.resetScaleSnapshot();
    this.liveShotStartTimestamp = 0;
    this.liveChannelTracker.reset();
    this.clearPendingUpdateFlags();
    this.notifyDeviceListeners();
  }

  private attemptLiveConnect(): void {
    this.connectLiveMachine().catch(() => {
      // Offline fallback
    });
  }

  private scheduleAutoReconnect(): void {
    if (typeof window === "undefined") return;
    if (this.machineStatus === "simulator") return;
    if (this.reconnectTimer) return;

    this.reconnectTimer = setTimeout(async () => {
      this.reconnectTimer = null;
      if (!this.isLiveMachineConnected && this.machineStatus !== "simulator") {
        await this.connectLiveMachine(undefined, undefined, { silent: true });
      }
    }, 4000);
  }

  private async syncScaleInfo(): Promise<void> {
    if (this.scaleSyncInFlight) {
      await this.scaleSyncInFlight;
      return;
    }
    const run = async (): Promise<boolean> => {
      let anyReachableResponse = false;
      try {
        // Check connected devices from GET /api/v1/devices
        const devRes = await fetch(`${this.baseUrl}/api/v1/devices`, {
          signal: createTimeoutSignal(2000),
        });
        if (devRes.ok) {
          anyReachableResponse = true;
          const devices = await devRes.json();
          if (Array.isArray(devices)) {
            this.connectedRuntimeGrinder = selectConnectedGrinder(devices);
            const { connectedScale, knownScale } = selectPrimaryEspressoScale(
              devices,
              this.preferredScaleId
            );
            if (connectedScale) {
              this.preferredScaleId = connectedScale.id || this.preferredScaleId;
              if (connectedScale.name) {
                this.knownScaleName = connectedScale.name;
              }
              this.pairedScale = {
                id: connectedScale.id,
                name: connectedScale.name || "Bluetooth Scale",
                model: "decent",
                address: connectedScale.id,
                batteryPercentage: 100,
                weightGrams: this.lastScaleSnapshot.weight,
                isConnected: true,
              };
              this.scaleStatus = "connected";
              this.stopScaleAutoRetry();
              return true;
            }

            if (knownScale) {
              if (knownScale.name) {
                this.knownScaleName = knownScale.name;
              }
              if (!this.preferredScaleId && knownScale.id) {
                this.preferredScaleId = knownScale.id;
              }
            }
          }
        }
      } catch {}

      // Fallback: Check /api/v1/scale/info
      try {
        const res = await fetch(`${this.baseUrl}/api/v1/scale/info`, {
          signal: createTimeoutSignal(2000),
        });
        if (res.ok) {
          anyReachableResponse = true;
          const info = await res.json();
          if (info && info.connected !== false && info.name) {
            if (info.id) {
              this.preferredScaleId = info.id;
            }
            this.knownScaleName = info.name;
            this.pairedScale = {
              id: info.id || "decaid-scale",
              name: info.name,
              model: info.model || "decent",
              address: info.address || "BLE",
              batteryPercentage: typeof info.battery === "number" ? info.battery : 100,
              weightGrams: typeof info.weight === "number" ? info.weight : 0.0,
              isConnected: true,
            };
            this.scaleStatus = "connected";
            this.stopScaleAutoRetry();
            return true;
          }
        }
      } catch {}

      // Do not clobber an active live scale on transient fetch hiccups
      if (anyReachableResponse || this.scaleStatus !== "connected") {
        this.pairedScale = null;
        this.scaleStatus = "disconnected";
        this.resetScaleSnapshot();
      }
      return false;
    };

    const inflight = run().finally(() => {
      if (this.scaleSyncInFlight === inflight) {
        this.scaleSyncInFlight = null;
      }
    });
    this.scaleSyncInFlight = inflight;
    await inflight;
  }

  private armMachineSnapshotWatchdog(): void {
    if (this.machineSnapshotStaleTimer) {
      clearTimeout(this.machineSnapshotStaleTimer);
    }
    this.machineSnapshotStaleTimer = setTimeout(() => {
      this.machineSnapshotStaleTimer = null;
      if (this.isLiveMachineConnected) {
        this.closeSocket(this.wsMachine);
        this.wsMachine = null;
        this.clearWsTimers();
        this.isLiveMachineConnected = false;
        this.machineStatus = "disconnected";
        this.machineInfo.state = "disconnected";
        this.resetWaterLevelState();
        this.clearPendingUpdateFlags();
        this.notifyDeviceListeners();
        this.scheduleAutoReconnect();
      }
    }, 8000);
  }

  private normalizeMachineState(
    activity: ReturnType<typeof deriveMachineActivity>,
    rawStateLower: string
  ): MachineSnapshotState {
    switch (activity.kind) {
      case "sleeping":
        return "sleeping";
      case "booting":
        return "booting";
      case "warmingUp":
        return rawStateLower === "preheating" ? "preheating" : "heating";
      case "needsWater":
        return "needsWater";
      case "busy":
        return "busy";
      case "schedIdle":
        return "schedIdle";
      case "skipStep":
        return "skipStep";
      case "calibration":
        return "calibration";
      case "selfTest":
        return "selfTest";
      case "fwUpgrade":
        return "fwUpgrade";
      case "espresso":
        return "espresso";
      case "steam":
        return "steam";
      case "hotWater":
        return "water";
      case "flush":
        return "rinse";
      case "steamRinse":
        return "steamRinse";
      case "cleaning":
        return "cleaning";
      case "descaling":
        return "descaling";
      case "airPurge":
        return "airPurge";
      case "error":
        return "error";
      case "heaterOff":
      case "idle":
      default:
        return "idle";
    }
  }

  private ensureAuxiliaryChannelsConnected(): void {
    if (!this.wsScale || this.wsScale.readyState > 1) {
      this.setupScaleWebSocket();
    }
    if (!this.wsShotSettings || this.wsShotSettings.readyState > 1) {
      this.setupShotSettingsWebSocket();
    }
    if (!this.wsWaterLevels || this.wsWaterLevels.readyState > 1) {
      this.setupWaterLevelsWebSocket();
    }
    if (!this.wsShotState || this.wsShotState.readyState > 1) {
      this.setupShotStateWebSocket();
    }
    if (!this.wsDevices || this.wsDevices.readyState > 1) {
      this.setupDevicesWebSocket();
    }
    void this.syncScaleInfo();
    void this.fetchScalePowerMode();
    void (async () => {
      try {
        const wlRes = await fetch(`${this.baseUrl}/api/v1/machine/waterLevels`, {
          signal: createTimeoutSignal(4000),
        });
        if (wlRes.ok) {
          const wl = await wlRes.json();
          if (typeof wl.currentLevel === "number") {
            this.applyIncomingWaterLevels(wl.currentLevel, wl.refillLevel, Date.now(), true);
          }
        }
      } catch {}
    })();
    void this.checkSystemVersions().catch(() => {});
  }

  private setupMachineWebSocket(): void {
    if (typeof window === "undefined") return;
    try {
      this.closeSocket(this.wsMachine);
      this.wsMachine = null;
      const wsProtocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const wsUrl = `${wsProtocol}//${this.host}:${this.port}/ws/v1/machine/snapshot`;
      const sock = new WebSocket(wsUrl);
      this.wsMachine = sock;

      sock.onopen = () => {
        if (this.wsMachine !== sock) return;
        this.armMachineSnapshotWatchdog();
      };

      sock.onmessage = (event) => {
        if (this.wsMachine !== sock) return;
        try {
          this.armMachineSnapshotWatchdog();
          const snapshot = JSON.parse(event.data);
          // Handle snapshot.state as object ({ state: "...", substate: "..." }) or string
          const stateValue = typeof snapshot.state === "object" && snapshot.state !== null
            ? snapshot.state.state
            : snapshot.state;
          const substateValue = typeof snapshot.state === "object" && snapshot.state !== null
            ? String(snapshot.state.substate || "")
            : String(snapshot.substate || "");
          const rawStateStr = String(stateValue || "idle");
          const rawStateLower = rawStateStr.toLowerCase();

          if (rawStateLower === "disconnected" || snapshot.connected === false) {
            if (this.machineSnapshotStaleTimer) {
              clearTimeout(this.machineSnapshotStaleTimer);
              this.machineSnapshotStaleTimer = null;
            }
            this.isLiveMachineConnected = false;
            this.machineStatus = "disconnected";
            this.machineInfo.state = "disconnected";
            this.resetWaterLevelState();
            this.clearPendingUpdateFlags();
            this.notifyDeviceListeners();
            this.scheduleAutoReconnect();
            return;
          }

          if (!this.isLiveMachineConnected || this.machineStatus !== "connected") {
            const wasDisconnected = !this.isLiveMachineConnected;
            this.isLiveMachineConnected = true;
            this.machineStatus = "connected";
            if (wasDisconnected) {
              this.ensureAuxiliaryChannelsConnected();
            }
            this.notifyDeviceListeners();
          }

          const activity = deriveMachineActivity(rawStateStr, substateValue);
          const normalizedState = this.normalizeMachineState(activity, rawStateLower);

          const isExtracting = normalizedState === "espresso";
          const isBrewingPhase = activity.kind === "espresso" && activity.phase !== "heating";
          const parsedSnapshotTs =
            typeof snapshot.timestamp === "string" ? Date.parse(snapshot.timestamp) : NaN;
          const frameTimestampMs = Number.isFinite(parsedSnapshotTs) ? parsedSnapshotTs : Date.now();

          // Start shot timing strictly on preinfusion/pouring (exclude preparingForShot boiler preheat)
          // Preserve shot timer continuity across transient `skipStep` commands
          if (isBrewingPhase) {
            if (this.liveShotStartTimestamp === 0) {
              this.liveShotStartTimestamp = frameTimestampMs;
              this.liveChannelTracker.reset();
            }
          } else if (!isExtracting && normalizedState !== "skipStep") {
            this.liveShotStartTimestamp = 0;
            this.liveChannelTracker.reset();
          }

          const pressure = typeof snapshot.pressure === "number" ? snapshot.pressure : 0;
          const targetPressure =
            typeof snapshot.targetPressure === "number"
              ? snapshot.targetPressure
              : typeof snapshot.target_pressure === "number"
              ? snapshot.target_pressure
              : 0;
          const flow = typeof snapshot.flow === "number" ? snapshot.flow : 0;
          const targetFlow =
            typeof snapshot.targetFlow === "number"
              ? snapshot.targetFlow
              : typeof snapshot.target_flow === "number"
              ? snapshot.target_flow
              : 0;
          const headTemp =
            typeof snapshot.groupTemperature === "number"
              ? snapshot.groupTemperature
              : typeof snapshot.headTemp === "number"
              ? snapshot.headTemp
              : 93.0;
          const targetHeadTemp =
            typeof snapshot.targetGroupTemperature === "number"
              ? snapshot.targetGroupTemperature
              : typeof snapshot.targetGroupTemp === "number"
              ? snapshot.targetGroupTemp
              : 93.0;
          const steamTemp =
            typeof snapshot.steamTemperature === "number"
              ? snapshot.steamTemperature
              : typeof snapshot.steamTemp === "number"
              ? snapshot.steamTemp
              : this.machineInfo.steamTemp || 150.0;
          const targetSteamTemp =
            typeof snapshot.targetSteamTemperature === "number"
              ? snapshot.targetSteamTemperature
              : typeof snapshot.targetSteamTemp === "number"
              ? snapshot.targetSteamTemp
              : this.lastMachineSnapshot.targetSteamTemp;
          const correctedMm = this.lastWaterLevels
            ? applyWaterLevelCorrection(this.lastWaterLevels.currentLevel)
            : this.machineInfo.waterLevelMm;
          const correctedRefillMm = this.lastWaterLevels
            ? applyWaterLevelCorrection(this.lastWaterLevels.refillLevel)
            : this.machineInfo.waterRefillLevelMm;
          const waterLevelMl =
            typeof correctedMm === "number"
              ? waterMmToMl(correctedMm)
              : typeof snapshot.waterLevel === "number"
              ? snapshot.waterLevel
              : typeof snapshot.waterLevelMl === "number"
              ? snapshot.waterLevelMl
              : this.lastMachineSnapshot.waterLevelMl;
          const profileFrame =
            typeof snapshot.profileFrame === "number"
              ? snapshot.profileFrame
              : typeof snapshot.frame === "number"
              ? snapshot.frame
              : 0;

          const wasSleeping = this.lastMachineSnapshot.state === "sleeping";
          if (normalizedState === "sleeping") {
            this.stopScaleAutoRetry();
          } else if (wasSleeping) {
            // Wait past Decaid's 3s passive ScaleWatch window before active reconnect scans
            this.wakeGraceUntil = Date.now() + 4000;
            if (this.scaleStatus !== "connected" && this.preferredScaleId) {
              this.scheduleScaleAutoRetry();
            }
          }

          this.machineInfo.state = normalizedState;
          this.machineInfo.substate = substateValue;
          this.machineInfo.headTemp = headTemp;
          this.machineInfo.targetHeadTemp = targetHeadTemp;
          this.machineInfo.steamTemp = steamTemp;
          this.machineInfo.targetSteamTemp = targetSteamTemp;
          this.machineInfo.waterLevelMm = correctedMm;
          this.machineInfo.waterRefillLevelMm = correctedRefillMm;
          this.machineInfo.waterLevelMl = waterLevelMl;
          this.machineInfo.isWarmedUp =
            activity.kind === "idle" &&
            (targetHeadTemp < 50 || Math.abs(headTemp - targetHeadTemp) < 0.8);

          this.lastMachineSnapshot = {
            state: normalizedState,
            rawState: rawStateStr,
            rawSubstate: substateValue,
            activity,
            groupTemperature: headTemp,
            targetGroupTemp: targetHeadTemp,
            steamTemperature: steamTemp,
            targetSteamTemp: targetSteamTemp,
            waterLevelMl,
            waterLevelMm: correctedMm,
            waterRefillLevelMm: correctedRefillMm,
            hasRefillKit: this.machineInfo.hasRefillKit,
            pressure,
            flow,
            profileFrame,
          };

          const elapsed =
            this.liveShotStartTimestamp > 0
              ? Math.max(0, (frameTimestampMs - this.liveShotStartTimestamp) / 1000)
              : 0;

          // Compute live puck resistance (display only); channeling detection uses LiveChannelingTracker below
          const resistance = computePuckResistance(pressure, flow);

          let phase: "idle" | "preinfusion" | "soak" | "extraction" | "done" = "idle";
          let stepName = "";
          if (isExtracting) {
            if (activity.kind === "espresso" && activity.phase === "heating") {
              phase = "idle";
              stepName = "Preheating Shot";
            } else if (activity.kind === "espresso" && activity.phase === "done") {
              phase = "done";
              stepName = "Done";
            } else {
              const frameStepName = this.activeProfileSteps[profileFrame]?.name?.trim();
              if (frameStepName) {
                stepName = frameStepName;
                if (/soak|bloom|pause/i.test(frameStepName)) {
                  phase = "soak";
                } else if (
                  (activity.kind === "espresso" && activity.phase === "preinfusion") ||
                  /pre.?infus|fill/i.test(frameStepName)
                ) {
                  phase = "preinfusion";
                } else {
                  phase = "extraction";
                }
              } else if (activity.kind === "espresso" && activity.phase === "preinfusion") {
                phase = "preinfusion";
                stepName = "Pre-infusion";
              } else if (substateValue.toLowerCase().includes("soak")) {
                phase = "soak";
                stepName = "Soak";
              } else {
                if (elapsed < 6 || (this.lastScaleSnapshot.weightFlow < 0.2 && elapsed < 12)) {
                  phase = "preinfusion";
                  stepName = "Pre-infusion";
                } else {
                  phase = "extraction";
                  stepName = "Extraction";
                }
              }
            }
          } else if (activity.kind === "warmingUp" || activity.kind === "booting") {
            phase = "idle";
            stepName = "Warming Up";
          } else if (activity.kind === "sleeping") {
            phase = "idle";
            stepName = "Sleeping";
          } else if (activity.kind === "heaterOff") {
            phase = "idle";
            stepName = "Heater Off (No AC)";
          }

          const point: TelemetryPoint = {
            timestamp: Date.now(),
            timeSeconds: Math.round(elapsed * 10) / 10,
            pressure,
            targetPressure,
            flow,
            targetFlow,
            weightFlow: this.scaleStatus === "connected" ? this.lastScaleSnapshot.weightFlow : 0,
            weight: this.scaleStatus === "connected" ? this.lastScaleSnapshot.weight : 0,
            groupTemperature: headTemp,
            targetGroupTemp: targetHeadTemp,
            steamTemperature: steamTemp,
            puckResistance: Math.round(resistance * 100) / 100,
            phase,
            profileFrame,
            stepName: stepName || substateValue || (isExtracting ? "Extraction" : "Idle"),
            channelDetected: false,
          };

          if (isBrewingPhase) {
            const liveCheck = this.liveChannelTracker.push(point, loadChannelSensitivity());
            point.channelDetected = liveCheck.channelDetected;
          }

          this.telemetryListeners.forEach((listener) => {
            try {
              listener(point, this.lastMachineSnapshot, this.lastScaleSnapshot);
            } catch (err) {
              console.warn("Telemetry listener error:", err);
            }
          });
        } catch (e) {
          console.warn("Error parsing Decaid WebSocket frame:", e);
        }
      };

      sock.onclose = () => {
        if (this.wsMachine !== sock) return;
        if (this.machineSnapshotStaleTimer) {
          clearTimeout(this.machineSnapshotStaleTimer);
          this.machineSnapshotStaleTimer = null;
        }
        this.wsMachine = null;
        if (this.isLiveMachineConnected) {
          this.isLiveMachineConnected = false;
          this.machineStatus = "disconnected";
          this.resetWaterLevelState();
          this.clearPendingUpdateFlags();
          this.notifyDeviceListeners();
          this.scheduleAutoReconnect();
        }
      };

      sock.onerror = () => {
        if (this.wsMachine !== sock) return;
        try {
          sock.close();
        } catch {}
      };
    } catch {
      this.wsMachine = null;
    }
  }

  private setupScaleWebSocket(): void {
    if (typeof window === "undefined") return;
    try {
      this.closeSocket(this.wsScale);
      this.wsScale = null;
      const wsProtocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const wsUrl = `${wsProtocol}//${this.host}:${this.port}/ws/v1/scale/snapshot`;
      const sock = new WebSocket(wsUrl);
      this.wsScale = sock;

      sock.onmessage = (event) => {
        if (this.wsScale !== sock) return;
        try {
          const snapshot = JSON.parse(event.data);
          // Scale connection status message: {"status":"connected"} or {"status":"disconnected"}
          if (snapshot.status === "disconnected" || snapshot.connected === false || snapshot.state === "disconnected") {
            const wasConnected = this.scaleStatus === "connected";
            this.pairedScale = null;
            this.scaleStatus = "disconnected";
            this.resetScaleSnapshot();
            if (wasConnected) {
              this.scheduleScaleAutoRetry();
            }
            this.notifyDeviceListeners();
            return;
          }

          if (snapshot.status === "connected") {
            this.scaleStatus = "connected";
            this.stopScaleAutoRetry();
            if (!this.pairedScale) {
              void this.syncScaleInfo().then(() => this.notifyDeviceListeners());
            } else {
              this.notifyDeviceListeners();
            }
            return;
          }

          // Scale snapshot message: { weight, weightFlow, battery }
          if (typeof snapshot.weight === "number") {
            this.lastScaleSnapshot.weight = snapshot.weight;
            this.scaleStatus = "connected";
            this.stopScaleAutoRetry();
            if (this.pairedScale) {
              this.pairedScale.weightGrams = snapshot.weight;
              if (typeof snapshot.battery === "number") {
                this.pairedScale.batteryPercentage = snapshot.battery;
              }
            } else {
              void this.syncScaleInfo().then(() => this.notifyDeviceListeners());
            }
          }
          if (typeof snapshot.flow === "number" || typeof snapshot.weightFlow === "number") {
            this.lastScaleSnapshot.weightFlow = snapshot.weightFlow ?? snapshot.flow ?? 0;
          }
          if (typeof snapshot.battery === "number") {
            this.lastScaleSnapshot.battery = snapshot.battery;
            if (this.pairedScale) this.pairedScale.batteryPercentage = snapshot.battery;
          }
          if (typeof snapshot.isTared === "boolean") {
            this.lastScaleSnapshot.isTared = snapshot.isTared;
          }
          this.notifyDeviceListeners();
        } catch {}
      };

      sock.onclose = () => {
        if (this.wsScale !== sock) return;
        this.wsScale = null;
        this.scheduleWsReconnect("scale", () => this.setupScaleWebSocket());
      };
      sock.onerror = () => {
        if (this.wsScale !== sock) return;
        try {
          sock.close();
        } catch {}
      };
    } catch {
      this.wsScale = null;
    }
  }

  private setupShotSettingsWebSocket(): void {
    if (typeof window === "undefined") return;
    try {
      this.closeSocket(this.wsShotSettings);
      this.wsShotSettings = null;
      const wsProtocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const wsUrl = `${wsProtocol}//${this.host}:${this.port}/ws/v1/machine/shotSettings`;
      const sock = new WebSocket(wsUrl);
      this.wsShotSettings = sock;

      sock.onmessage = (event) => {
        if (this.wsShotSettings !== sock) return;
        try {
          const snapshot = JSON.parse(event.data);
          if (snapshot && typeof snapshot === "object") {
            if (typeof snapshot.targetSteamTemp === "number") {
              // Store targetSteamTemp separately — never overwrite measured live steamTemp!
              this.machineInfo.targetSteamTemp = snapshot.targetSteamTemp;
              this.lastMachineSnapshot.targetSteamTemp = snapshot.targetSteamTemp;
            }
            if (typeof snapshot.groupTemp === "number") {
              this.machineInfo.targetHeadTemp = snapshot.groupTemp;
              this.lastMachineSnapshot.targetGroupTemp = snapshot.groupTemp;
            }
            this.notifyDeviceListeners();
          }
        } catch {}
      };

      sock.onclose = () => {
        if (this.wsShotSettings !== sock) return;
        this.wsShotSettings = null;
        this.scheduleWsReconnect("shotSettings", () => this.setupShotSettingsWebSocket());
      };
      sock.onerror = () => {
        if (this.wsShotSettings !== sock) return;
        try {
          sock.close();
        } catch {}
      };
    } catch {
      this.wsShotSettings = null;
    }
  }

  private setupWaterLevelsWebSocket(): void {
    if (typeof window === "undefined") return;
    try {
      this.closeSocket(this.wsWaterLevels);
      this.wsWaterLevels = null;
      const wsProtocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const wsUrl = `${wsProtocol}//${this.host}:${this.port}/ws/v1/machine/waterLevels`;
      const sock = new WebSocket(wsUrl);
      this.wsWaterLevels = sock;

      sock.onmessage = (event) => {
        if (this.wsWaterLevels !== sock) return;
        try {
          const data = JSON.parse(event.data);
          if (data && typeof data.currentLevel === "number") {
            this.applyIncomingWaterLevels(data.currentLevel, data.refillLevel, Date.now(), true);
          }
        } catch {}
      };

      sock.onclose = () => {
        if (this.wsWaterLevels !== sock) return;
        this.wsWaterLevels = null;
        this.scheduleWsReconnect("waterLevels", () => this.setupWaterLevelsWebSocket());
      };
      sock.onerror = () => {
        if (this.wsWaterLevels !== sock) return;
        try {
          sock.close();
        } catch {}
      };
    } catch {
      this.wsWaterLevels = null;
    }
  }

  private setupShotStateWebSocket(): void {
    if (typeof window === "undefined") return;
    try {
      this.closeSocket(this.wsShotState);
      this.wsShotState = null;
      const wsProtocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const wsUrl = `${wsProtocol}//${this.host}:${this.port}/ws/v1/machine/shotState`;
      const sock = new WebSocket(wsUrl);
      this.wsShotState = sock;

      sock.onmessage = (event) => {
        if (this.wsShotState !== sock) return;
        try {
          const data = JSON.parse(event.data);
          const lifecycle = parseShotLifecycle(data);
          if (!lifecycle) return;
          this.shotLifecycle = lifecycle;
          if (lifecycle.shotId) {
            this.latestShotId = lifecycle.shotId;
          }
          if (lifecycle.scaleConnected === false || lifecycle.scaleLost === true) {
            const wasConnected = this.scaleStatus === "connected";
            this.pairedScale = null;
            this.scaleStatus = "disconnected";
            this.resetScaleSnapshot();
            if (wasConnected) {
              this.scheduleScaleAutoRetry();
            }
          }
          this.notifyDeviceListeners();
        } catch {}
      };

      // Optional endpoint on older Decaid versions: do not reconnect on close
      sock.onclose = () => {
        if (this.wsShotState !== sock) return;
        this.wsShotState = null;
      };
      sock.onerror = () => {
        if (this.wsShotState !== sock) return;
        try {
          sock.close();
        } catch {}
      };
    } catch {
      this.wsShotState = null;
    }
  }

  private setupDevicesWebSocket(): void {
    if (typeof window === "undefined") return;
    try {
      this.closeSocket(this.wsDevices);
      this.wsDevices = null;
      const wsProtocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const wsUrl = `${wsProtocol}//${this.host}:${this.port}/ws/v1/devices`;
      const sock = new WebSocket(wsUrl);
      this.wsDevices = sock;

      sock.onmessage = (event) => {
        if (this.wsDevices !== sock) return;
        try {
          const data = JSON.parse(event.data);
          if (data && typeof data.scanning === "boolean") {
            this.isHostScaleScanning = data.scanning;
          }
          if (data && data.connectionStatus && typeof data.connectionStatus === "object") {
            const cs = data.connectionStatus;
            const validPhases = ["idle", "scanning", "connectingMachine", "connectingScale", "ready"];
            const phase = validPhases.includes(cs.phase) ? cs.phase : "idle";
            const pendingAmbiguity =
              cs.pendingAmbiguity === "machinePicker" || cs.pendingAmbiguity === "scalePicker"
                ? cs.pendingAmbiguity
                : null;
            this.connectionManagerStatus = {
              phase,
              foundMachines: Array.isArray(cs.foundMachines) ? cs.foundMachines : [],
              foundScales: Array.isArray(cs.foundScales) ? cs.foundScales : [],
              pendingAmbiguity,
              error: cs.error && typeof cs.error === "object" ? cs.error : null,
            };
          }
          if (data && Array.isArray(data.devices)) {
            this.notifyRawDeviceListeners(data.devices);
            this.connectedRuntimeGrinder = selectConnectedGrinder(data.devices);
            const { connectedScale, knownScale } = selectPrimaryEspressoScale(
              data.devices,
              this.preferredScaleId
            );
            if (connectedScale) {
              this.scaleStatus = "connected";
              this.preferredScaleId = connectedScale.id || this.preferredScaleId;
              if (connectedScale.name) {
                this.knownScaleName = connectedScale.name;
              }
              this.stopScaleAutoRetry();
              this.pairedScale = {
                id: connectedScale.id,
                name: connectedScale.name || "Bluetooth Scale",
                model: "decent",
                address: connectedScale.id,
                batteryPercentage: this.pairedScale?.batteryPercentage ?? 100,
                weightGrams: this.lastScaleSnapshot.weight,
                isConnected: true,
              };
            } else {
              if (knownScale) {
                if (knownScale.name) {
                  this.knownScaleName = knownScale.name;
                }
                if (!this.preferredScaleId && knownScale.id) {
                  this.preferredScaleId = knownScale.id;
                }
              }
              if (this.scaleStatus === "connected") {
                this.pairedScale = null;
                this.scaleStatus = "disconnected";
                this.resetScaleSnapshot();
                this.scheduleScaleAutoRetry();
              }
            }
            this.notifyDeviceListeners();
          } else if (data?.connectionStatus || typeof data?.scanning === "boolean") {
            this.notifyDeviceListeners();
          }
        } catch {}
      };

      sock.onclose = () => {
        if (this.wsDevices !== sock) return;
        this.wsDevices = null;
        this.scheduleWsReconnect("devices", () => this.setupDevicesWebSocket());
      };
      sock.onerror = () => {
        if (this.wsDevices !== sock) return;
        try {
          sock.close();
        } catch {}
      };
    } catch {
      this.wsDevices = null;
    }
  }

  // Device Discovery Scanning (Real devices from Decaid; no mock/stub machines)
  public async scanForMachines(): Promise<DiscoveredMachine[]> {
    try {
      if (this.isLiveMachineConnected || this.isGatewayConnected) {
        const scanRes = await fetch(`${this.baseUrl}/api/v1/devices/scan?connect=false`, {
          signal: createTimeoutSignal(5000),
        }).catch(() => null);
        const devRes = await fetch(`${this.baseUrl}/api/v1/devices`, {
          signal: createTimeoutSignal(3000),
        }).catch(() => null);
        const rawList =
          devRes && devRes.ok
            ? await devRes.json().catch(() => null)
            : scanRes && scanRes.ok
            ? await scanRes.json().catch(() => null)
            : null;
        if (Array.isArray(rawList) && rawList.length > 0) {
          const machines = rawList
            .filter((d: any) => d?.type === "machine")
            .map((d: any) => this.mapDiscoveredMachine(d));
          if (machines.length > 0) return machines;
        }
      }
    } catch {}

    // If connected to a live Decaid gateway and machine info is present, return the active connection
    if (this.isLiveMachineConnected && this.machineInfo.serialNumber) {
      return [
        {
          id: `de1-${this.machineInfo.serialNumber}`,
          name: this.machineInfo.model || "Decent DE1",
          model: this.machineInfo.model || "Decent DE1",
          address: `${this.host}:${this.port}`,
          connectionType: "network",
        },
      ];
    }

    return [];
  }

  public async connectMachineDevice(deviceId: string): Promise<boolean> {
    if (!deviceId || (!this.isLiveMachineConnected && !this.isGatewayConnected)) {
      return false;
    }
    try {
      const res = await fetch(`${this.baseUrl}/api/v1/devices/connect`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceId }),
        signal: createTimeoutSignal(6000),
      });
      if (res.ok) {
        await this.connectLiveMachine();
        return true;
      }
    } catch {}
    return false;
  }

  // Bluetooth Scale Operations (Real devices from Decaid devices inventory)
  public async scanForScales(): Promise<DiscoveredScale[]> {
    const wasConnected = Boolean(this.pairedScale && this.scaleStatus === "connected");
    if (!wasConnected) {
      this.scaleStatus = "scanning";
      this.notifyDeviceListeners();
    }

    try {
      if (this.isLiveMachineConnected || this.isGatewayConnected) {
        // Trigger passive BLE scan without auto-connecting unexpected devices
        await fetch(`${this.baseUrl}/api/v1/devices/scan?connect=false`, {
          signal: createTimeoutSignal(5000),
        }).catch(() => {});

        // Fetch discovered/available devices
        const res = await fetch(`${this.baseUrl}/api/v1/devices`, { signal: createTimeoutSignal(3000) });
        if (res.ok) {
          const list = await res.json();
          this.scaleStatus = this.pairedScale ? "connected" : "disconnected";
          this.notifyDeviceListeners();
          if (Array.isArray(list)) {
            this.connectedRuntimeGrinder = selectConnectedGrinder(list);
            const scales = list
              .filter((d: any) => isPrimaryEspressoScaleDevice(d))
              .map((d: any) => ({
                id: d.id,
                name: d.name || "Bluetooth Scale",
                model: "other" as const,
                address: d.id,
                rssi: d.rssi ?? -60,
              }));
            if (scales.length > 0) return scales;
          }
        }
      }
    } catch {}

    this.scaleStatus = this.pairedScale ? "connected" : "disconnected";
    this.notifyDeviceListeners();
    return [];
  }

  public async pairScale(scale: DiscoveredScale): Promise<boolean> {
    this.scaleStatus = "connecting";
    this.notifyDeviceListeners();

    if (this.isLiveMachineConnected || this.isGatewayConnected) {
      try {
        // PUT /api/v1/devices/connect with JSON body {"deviceId": scale.id, "connectionRole": "primary"}
        const res = await fetch(`${this.baseUrl}/api/v1/devices/connect`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ deviceId: scale.id, connectionRole: "primary" }),
          signal: createTimeoutSignal(5000),
        });
        if (!res.ok) {
          this.scaleStatus = "disconnected";
          this.notifyDeviceListeners();
          return false;
        }
      } catch (e) {
        console.warn("Failed to connect scale via Decaid devices API:", e);
        this.scaleStatus = "disconnected";
        this.notifyDeviceListeners();
        return false;
      }
    }

    this.pairedScale = {
      id: scale.id,
      name: scale.name,
      model: scale.model,
      address: scale.address,
      batteryPercentage: 100,
      weightGrams: 0.0,
      rssi: scale.rssi,
      isConnected: true,
    };
    this.preferredScaleId = scale.id;
    this.knownScaleName = scale.name;
    this.scaleStatus = "connected";
    this.stopScaleAutoRetry();

    if (typeof window !== "undefined") {
      try {
        localStorage.setItem("pantarhei_preferred_scale", JSON.stringify(this.pairedScale));
      } catch {}
    }

    this.notifyDeviceListeners();
    return true;
  }

  public async disconnectScale(): Promise<void> {
    this.stopScaleAutoRetry();
    const scaleId = this.pairedScale?.id;
    try {
      if ((this.isLiveMachineConnected || this.isGatewayConnected) && scaleId) {
        await fetch(`${this.baseUrl}/api/v1/devices/disconnect`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ deviceId: scaleId }),
          signal: createTimeoutSignal(3000),
        });
      }
    } catch {}

    this.pairedScale = null;
    this.scaleStatus = "disconnected";
    this.resetScaleSnapshot();

    if (typeof window !== "undefined") {
      try {
        localStorage.removeItem("pantarhei_preferred_scale");
      } catch {}
    }

    this.notifyDeviceListeners();
  }

  private stopScaleAutoRetry(): void {
    if (this.scaleAutoRetryTimer) {
      clearTimeout(this.scaleAutoRetryTimer);
      this.scaleAutoRetryTimer = null;
    }
    this.scaleAutoRetryCount = 0;
    this.scaleAutoWaitCount = 0;
  }

  private getScaleAutoRetryContext(): ScaleAutoRetryContext {
    return {
      scaleConnected: this.scaleStatus === "connected",
      retryCount: this.scaleAutoRetryCount,
      hasScaleId: Boolean(this.preferredScaleId || this.pairedScale?.id),
      scalePowerMode: this.scalePowerMode,
      machineAsleep:
        this.lastMachineSnapshot.state === "sleeping" || this.machineInfo.state === "sleeping",
      inWakeGrace: Date.now() < this.wakeGraceUntil,
      hostScanning: this.isHostScaleScanning,
      waitCount: this.scaleAutoWaitCount,
      gatewayVersion: this.isLiveMachineConnected
        ? this.machineInfo.softwareVersion || undefined
        : undefined,
    };
  }

  private scheduleScaleAutoRetry(delayMs = 5000): void {
    if (typeof window === "undefined") return;
    if (!this.isLiveMachineConnected) return;
    if (this.scaleAutoRetryTimer) return;
    if (scaleAutoRetryDecision(this.getScaleAutoRetryContext()) === "stop") {
      return;
    }

    this.scaleAutoRetryTimer = setTimeout(() => {
      this.scaleAutoRetryTimer = null;
      void this.runScaleAutoRetryTick();
    }, delayMs);
  }

  private async runScaleAutoRetryTick(): Promise<void> {
    const action = scaleAutoRetryDecision(this.getScaleAutoRetryContext());
    if (action === "stop") {
      this.stopScaleAutoRetry();
      return;
    }
    if (action === "wait") {
      this.scaleAutoWaitCount += 1;
      this.scheduleScaleAutoRetry(5000);
      return;
    }

    this.scaleAutoRetryCount += 1;
    const ok = await this.reconnectPreferredScale({ triggerScan: this.scaleAutoRetryCount > 1 });
    if (!ok) {
      this.scheduleScaleAutoRetry(5000);
    }
  }

  /**
   * Attempts to reconnect the registered/preferred Bluetooth scale via Decaid
   * (`GET /api/v1/devices[/scan]` + `PUT /api/v1/devices/connect`).
   */
  public async reconnectPreferredScale(options?: { triggerScan?: boolean }): Promise<boolean> {
    if (!this.isLiveMachineConnected) return false;
    if (this.scaleStatus === "connected" && this.pairedScale) return true;
    const scaleId = this.preferredScaleId || this.pairedScale?.id;
    if (!scaleId || this.isReconnectingScaleFlag) return false;

    this.isReconnectingScaleFlag = true;
    this.scaleStatus = "connecting";
    this.notifyDeviceListeners();

    const recoveryPolicy = resolveScaleRecoveryPolicy(this.machineInfo.softwareVersion);
    const earlyScanUrl = recoveryPolicy.hasEarlyScaleReconnect
      ? `${this.baseUrl}/api/v1/devices/scan?connect=true&connectPreferredScaleEarly=true`
      : `${this.baseUrl}/api/v1/devices/scan?connect=true`;

    try {
      if (scaleId === "usb-hds:any") {
        // usb-hds:any is a family selector in Decaid settings, never an addressed deviceId
        await fetch(earlyScanUrl, {
          signal: createTimeoutSignal(8000),
        }).catch(() => {});
        await this.syncScaleInfo();
        if ((this.scaleStatus as ScaleConnectionStatus) === "connected") {
          this.stopScaleAutoRetry();
          return true;
        }
        return false;
      }

      let needsScan = options?.triggerScan === true;
      if (!needsScan) {
        try {
          const devRes = await fetch(`${this.baseUrl}/api/v1/devices`, {
            signal: createTimeoutSignal(2500),
          });
          if (devRes.ok) {
            const devices = await devRes.json();
            if (Array.isArray(devices)) {
              const existing = devices.find((d: any) => d.id === scaleId);
              if (existing?.state === "connected") {
                await this.syncScaleInfo();
                return (this.scaleStatus as ScaleConnectionStatus) === "connected";
              }
              if (!existing) {
                needsScan = true;
              }
            } else {
              needsScan = true;
            }
          } else {
            needsScan = true;
          }
        } catch {
          needsScan = true;
        }
      }

      if (needsScan) {
        await fetch(earlyScanUrl, {
          signal: createTimeoutSignal(5000),
        }).catch(() => {});
        await this.syncScaleInfo();
        if ((this.scaleStatus as ScaleConnectionStatus) === "connected") {
          this.stopScaleAutoRetry();
          return true;
        }
      }

      const res = await fetch(`${this.baseUrl}/api/v1/devices/connect`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceId: scaleId }),
        signal: createTimeoutSignal(8000),
      });

      if (!res.ok) {
        if (res.status === 409) {
          await this.syncScaleInfo();
          if ((this.scaleStatus as ScaleConnectionStatus) === "connected") {
            this.stopScaleAutoRetry();
            return true;
          }
        }
        return false;
      }

      await this.syncScaleInfo();
      if ((this.scaleStatus as ScaleConnectionStatus) === "connected") {
        this.stopScaleAutoRetry();
        return true;
      }
      return false;
    } catch {
      return false;
    } finally {
      this.isReconnectingScaleFlag = false;
      if (this.scaleStatus === "connecting") {
        this.scaleStatus = this.pairedScale ? "connected" : "disconnected";
      }
      this.notifyDeviceListeners();
    }
  }

  /**
   * Puts the DE1 machine into `sleeping` when the local screensaver activates
   * (unless already sleeping) so Decaid also turns off the scale display under
   * `scalePowerMode: "displayOff"`.
   */
  public isFirmwareUpdating(): boolean {
    return this.isFirmwareFlashing || this.machineInfo.state === "fwUpgrade";
  }

  public async setScreensaverIdle(): Promise<void> {
    if (this.isFirmwareUpdating()) {
      return;
    }
    const isAlreadySleeping =
      this.lastMachineSnapshot.state === "sleeping" || this.machineInfo.state === "sleeping";
    if (isAlreadySleeping) {
      return;
    }

    this.stopScaleAutoRetry();
    if (this.isLiveMachineConnected) {
      try {
        await fetch(`${this.baseUrl}/api/v1/machine/state/sleeping`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          signal: createTimeoutSignal(3000),
        });
        console.log("[DecaidClient] Screensaver activated: Machine set to sleeping state.");
      } catch (err) {
        console.warn("[DecaidClient] Failed to set machine to sleeping on screensaver activation:", err);
      }
    }
    this.machineInfo.state = "sleeping";
    this.lastMachineSnapshot.state = "sleeping";
    simulator.stop();
    this.notifyDeviceListeners();
  }

  /**
   * Ensures Decaid is in `"tracking"` gateway mode when currently `"full"`,
   * so Decaid's ShotSequencer performs pre-pour auto-tare, Stop-At-Weight,
   * and shot recording (matching Streamline & WorkFlow skins).
   */
  public async ensureGatewayModeTracking(): Promise<boolean> {
    if (!this.isLiveMachineConnected) return false;
    try {
      const res = await fetch(`${this.baseUrl}/api/v1/settings`, {
        signal: createTimeoutSignal(4000),
      });
      if (!res.ok) return false;
      const settings = await res.json();
      if (typeof settings?.preferredScaleId === "string" && settings.preferredScaleId.trim()) {
        this.preferredScaleId = settings.preferredScaleId.trim();
      }
      if (
        settings?.scalePowerMode === "disabled" ||
        settings?.scalePowerMode === "displayOff" ||
        settings?.scalePowerMode === "disconnect"
      ) {
        this.scalePowerMode = settings.scalePowerMode;
      }
      if (settings?.gatewayMode === "full") {
        const postRes = await fetch(`${this.baseUrl}/api/v1/settings`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ gatewayMode: "tracking" }),
          signal: createTimeoutSignal(4000),
        });
        this.notifyDeviceListeners();
        return postRes.ok;
      }
      this.notifyDeviceListeners();
      return true;
    } catch {
      return false;
    }
  }

  public getScalePowerMode(): ScalePowerMode {
    return this.scalePowerMode;
  }

  public async fetchScalePowerMode(): Promise<ScalePowerMode> {
    if (!this.isLiveMachineConnected) return this.scalePowerMode;
    try {
      const res = await fetch(`${this.baseUrl}/api/v1/settings`, {
        signal: createTimeoutSignal(4000),
      });
      if (!res.ok) return this.scalePowerMode;
      const settings = await res.json();
      if (typeof settings?.preferredScaleId === "string" && settings.preferredScaleId.trim()) {
        this.preferredScaleId = settings.preferredScaleId.trim();
      }
      if (
        settings?.scalePowerMode === "disabled" ||
        settings?.scalePowerMode === "displayOff" ||
        settings?.scalePowerMode === "disconnect"
      ) {
        this.scalePowerMode = settings.scalePowerMode;
      }
      this.notifyDeviceListeners();
    } catch {}
    return this.scalePowerMode;
  }

  public getWaterRefillRawMm(): number | null {
    if (this.lastWaterLevels && Number.isFinite(this.lastWaterLevels.refillLevel)) {
      return Math.round(this.lastWaterLevels.refillLevel);
    }
    if (typeof this.machineInfo.waterRefillLevelMm === "number") {
      return Math.max(
        0,
        Math.round(this.machineInfo.waterRefillLevelMm - DE1_WATER_LEVEL_MM_CORRECTION)
      );
    }
    return null;
  }

  public async setWaterRefillLevel(
    rawMm: number
  ): Promise<{ ok: boolean; appliedRawMm: number; error?: string }> {
    const appliedRawMm = clampRefillRawMm(rawMm);
    const correctedRefillMm = applyWaterLevelCorrection(appliedRawMm);
    this.lastWaterLevels = {
      currentLevel: this.lastWaterLevels?.currentLevel ?? 0,
      refillLevel: appliedRawMm,
    };
    this.machineInfo.waterRefillLevelMm = correctedRefillMm;
    this.lastMachineSnapshot.waterRefillLevelMm = correctedRefillMm;
    this.notifyDeviceListeners();

    if (!this.isLiveMachineConnected) {
      return { ok: true, appliedRawMm };
    }
    try {
      const res = await fetch(`${this.baseUrl}/api/v1/machine/waterLevels`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refillLevel: appliedRawMm }),
        signal: createTimeoutSignal(4000),
      });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        return {
          ok: false,
          appliedRawMm,
          error: text ? `HTTP ${res.status}: ${text.slice(0, 120)}` : `HTTP ${res.status}`,
        };
      }
      return { ok: true, appliedRawMm };
    } catch (err: any) {
      return {
        ok: false,
        appliedRawMm,
        error: err?.message || "Failed to update water refill level",
      };
    }
  }

  public async setScalePowerMode(mode: ScalePowerMode): Promise<boolean> {
    this.scalePowerMode = mode;
    this.notifyDeviceListeners();
    if (!this.isLiveMachineConnected) return true;
    try {
      const res = await fetch(`${this.baseUrl}/api/v1/settings`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scalePowerMode: mode }),
        signal: createTimeoutSignal(4000),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  /**
   * Reads the gateway's active workflow (profile, context, steam/water/rinse settings)
   * without mutating machine state.
   */
  public async fetchWorkflow(): Promise<any | null> {
    if (!this.isLiveMachineConnected) return null;
    try {
      const res = await fetch(`${this.baseUrl}/api/v1/workflow`, {
        signal: createTimeoutSignal(4000),
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  }

  /**
   * Sends a partial deep-merge update to PUT /api/v1/workflow.
   */
  public async updateWorkflowPartial(patch: Record<string, any>): Promise<boolean> {
    if (!this.isLiveMachineConnected) {
      return true;
    }
    try {
      const res = await fetch(`${this.baseUrl}/api/v1/workflow`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
        signal: createTimeoutSignal(4000),
      });
      return res.ok;
    } catch (e) {
      console.warn("[DecaidClient] PUT /api/v1/workflow partial failed:", e);
      return false;
    }
  }

  public async updateHotWaterSettings(cfg: {
    temperature: number;
    durationSeconds?: number;
    volumeMl: number;
    flowRate: number;
  }): Promise<boolean> {
    return this.updateWorkflowPartial({
      hotWaterData: {
        targetTemperature: Math.round(cfg.temperature),
        duration: Math.round(cfg.durationSeconds ?? 30),
        volume: Math.round(cfg.volumeMl),
        flow: Number(cfg.flowRate),
      },
    });
  }

  public async updateSteamSettings(cfg: {
    temperature: number;
    durationSeconds: number;
    flowRate: number;
    stopAtTemperature?: number;
  }): Promise<boolean> {
    const safeTemp = Number.isFinite(cfg.temperature) ? Math.round(cfg.temperature) : 0;
    const safeDuration = Number.isFinite(cfg.durationSeconds)
      ? Math.max(10, Math.min(90, Math.round(cfg.durationSeconds)))
      : 45;
    const safeFlow = Number.isFinite(cfg.flowRate)
      ? Math.max(0.4, Math.min(2.5, Number(cfg.flowRate)))
      : 1.2;
    const safeStopAt = Number.isFinite(Number(cfg.stopAtTemperature ?? 0))
      ? Math.max(0, Math.min(80, Number(cfg.stopAtTemperature ?? 0)))
      : 0;
    return this.updateWorkflowPartial({
      steamSettings: {
        targetTemperature: safeTemp,
        duration: safeDuration,
        flow: safeFlow,
        stopAtTemperature: safeStopAt,
      },
    });
  }

  public async updateRinseSettings(cfg: {
    temperature?: number;
    flushDurationSeconds: number;
    flowRate?: number;
  }): Promise<boolean> {
    simulator.setRinseDuration(cfg.flushDurationSeconds);
    return this.updateWorkflowPartial({
      rinseData: {
        targetTemperature: Math.round(cfg.temperature ?? 90),
        duration: Math.round(cfg.flushDurationSeconds),
        flow: Number(cfg.flowRate ?? 6.0),
      },
    });
  }

  public async setDisplayBrightness(brightness: number): Promise<void> {
    if (!this.isLiveMachineConnected) return;
    const clamped = Math.max(0, Math.min(100, Math.round(brightness)));
    try {
      await fetch(`${this.baseUrl}/api/v1/display/brightness`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ brightness: clamped }),
        signal: createTimeoutSignal(3000),
      });
    } catch {}
  }

  public async setWakeLock(enabled: boolean): Promise<void> {
    if (!this.isLiveMachineConnected) return;
    try {
      await fetch(`${this.baseUrl}/api/v1/display/wakelock`, {
        method: enabled ? "POST" : "DELETE",
        signal: createTimeoutSignal(3000),
      });
    } catch {}
  }

  /**
   * Commands the machine to heat up to the required extraction and steam temperatures.
   * Triggered on:
   * 1. Profile selection / load
   * 2. Screensaver wake-up
   * 3. Machine wake from sleep
   */
  public async triggerHeating(options?: {
    targetGroupTemp?: number;
    targetSteamTemp?: number;
    profile?: ProfileItem | null;
    steamConfig?: Partial<SteamTabConfig>;
    syncSteam?: boolean;
  }): Promise<boolean> {
    if (this.isFirmwareUpdating()) {
      return false;
    }
    const targetGroupTemp =
      options?.targetGroupTemp != null && !isNaN(options.targetGroupTemp)
        ? Number(options.targetGroupTemp)
        : options?.profile?.target_temperature != null
        ? Number(options.profile.target_temperature)
        : Number(options?.profile?.steps?.[0]?.temperature || 93.0);

    const isSteamHeaterDisabled =
      options?.steamConfig?.heaterEnabled === false ||
      options?.targetSteamTemp === 0 ||
      (options?.steamConfig?.temperature != null && options.steamConfig.temperature < 135);

    const targetSteamTemp = isSteamHeaterDisabled
      ? 0
      : Math.round(
          options?.targetSteamTemp != null
            ? options.targetSteamTemp
            : options?.steamConfig?.temperature != null
            ? options.steamConfig.temperature
            : 150
        );

    // Update internal tracking and snapshot
    this.machineInfo.targetHeadTemp = targetGroupTemp;
    this.lastMachineSnapshot.targetGroupTemp = targetGroupTemp;
    if (!this.isLiveMachineConnected || options?.syncSteam) {
      this.machineInfo.targetSteamTemp = targetSteamTemp;
      this.lastMachineSnapshot.targetSteamTemp = targetSteamTemp;
    }

    if (this.machineStatus === "simulator" || !this.isLiveMachineConnected) {
      this.machineInfo.state = "idle";
      this.lastMachineSnapshot.state = "idle";
      simulator.setTargetTemperatures(targetGroupTemp, targetSteamTemp);
      this.notifyDeviceListeners();
    }

    if (!this.isLiveMachineConnected) {
      return true;
    }

    let success = true;

    // 1. Only transition sleeping -> idle (never re-push state/idle if already awake/heating)
    const isSleeping =
      this.lastMachineSnapshot.state === "sleeping" || this.machineInfo.state === "sleeping";
    if (isSleeping) {
      this.wakeGraceUntil = Date.now() + 4000;
      try {
        const res = await fetch(`${this.baseUrl}/api/v1/machine/state/idle`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          signal: createTimeoutSignal(3000),
        });
        if (!res.ok) {
          success = false;
        }
      } catch (e) {
        console.warn("[DecaidClient] triggerHeating: State change to idle failed:", e);
        success = false;
      }
    }

    // 2. Only push workflow updates when explicitly requested (profile or syncSteam);
    // waking from screensaver leaves the DE1's active workflow & steamSettings untouched.
    if (options?.profile || options?.syncSteam) {
      try {
        const workflowPatch: Record<string, any> = {};
        if (options?.syncSteam) {
          const rawDuration = Number(options?.steamConfig?.durationSeconds ?? 45);
          const rawFlow = Number(options?.steamConfig?.flowRate ?? 0.8);
          const rawStopAt = Number(options?.steamConfig?.stopAtTemperature ?? 0);
          workflowPatch.steamSettings = {
            targetTemperature: targetSteamTemp,
            duration: Number.isFinite(rawDuration) ? Math.max(10, Math.min(90, Math.round(rawDuration))) : 45,
            flow: Number.isFinite(rawFlow) ? Math.max(0.4, Math.min(2.5, rawFlow)) : 0.8,
            stopAtTemperature: Number.isFinite(rawStopAt) ? Math.max(0, Math.min(80, rawStopAt)) : 0,
          };
        }
        if (options?.profile) {
          const v2Profile = serializeToDecaidV2(options.profile);
          workflowPatch.profile = sanitizeProfileForRea(v2Profile, options.profile);
          workflowPatch.name = options.profile.title;
        }
        const wfRes = await fetch(`${this.baseUrl}/api/v1/workflow`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(workflowPatch),
          signal: createTimeoutSignal(3000),
        });
        if (!wfRes.ok) {
          success = false;
        }
      } catch (e) {
        console.warn("[DecaidClient] triggerHeating: PUT /api/v1/workflow failed:", e);
        success = false;
      }
    }

    this.notifyDeviceListeners();
    return success;
  }

  // Machine Power & State Actions
  // In Decaid MachineState enum: wake is transitioning from sleeping to idle; sleep is sleeping
  public async wakeMachine(options?: {
    targetGroupTemp?: number;
    targetSteamTemp?: number;
    profile?: ProfileItem | null;
    steamConfig?: Partial<SteamTabConfig>;
  }): Promise<void> {
    await this.triggerHeating(options);
  }

  public async sleepMachine(): Promise<void> {
    if (this.isFirmwareUpdating()) {
      return;
    }
    this.stopScaleAutoRetry();
    if (this.isLiveMachineConnected) {
      try {
        await fetch(`${this.baseUrl}/api/v1/machine/state/sleeping`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          signal: createTimeoutSignal(3000),
        });
      } catch {}
    }
    this.machineInfo.state = "sleeping";
    this.lastMachineSnapshot.state = "sleeping";
    simulator.stop();
    this.notifyDeviceListeners();
  }

  public setActiveProfileSteps(steps?: Array<{ name?: string }>): void {
    this.activeProfileSteps = Array.isArray(steps) ? steps : [];
  }

  // Hardware Command Actions
  public async selectProfile(
    profile: ProfileItem,
    context?: {
      dose?: number;
      targetYield?: number;
      coffeeName?: string;
      coffeeRoaster?: string;
      beanBatchId?: string;
      beanId?: string;
      coffeeDetails?: import("./shotCardShare.ts").CoffeeDetailsSnapshot;
      grinderId?: string;
      grinderModel?: string;
      grinderBurrs?: string;
      grinderSetting?: string;
      basketId?: string;
      basketName?: string;
      equipment?: import("../types/equipment.ts").ActiveEquipmentSelection;
      steamConfig?: Partial<SteamTabConfig>;
      includeSteamSettings?: boolean;
      baristaId?: string;
      baristaName?: string;
      customerId?: string;
      customerName?: string;
      drinkStyle?: string;
    }
  ): Promise<boolean> {
    this.activeProfileSteps = Array.isArray(profile.steps) ? profile.steps : [];
    simulator.setProfile(profile);

    const targetGroupTemp = Number(profile.target_temperature || profile.steps?.[0]?.temperature || 93.0);
    const isSteamHeaterDisabled =
      context?.steamConfig?.heaterEnabled === false ||
      (context?.steamConfig?.temperature != null && context.steamConfig.temperature < 135);

    const targetSteamTemp = isSteamHeaterDisabled
      ? 0
      : Math.round(context?.steamConfig?.temperature ?? 150);

    this.machineInfo.targetHeadTemp = targetGroupTemp;
    this.lastMachineSnapshot.targetGroupTemp = targetGroupTemp;
    if (!this.isLiveMachineConnected || context?.includeSteamSettings) {
      this.machineInfo.targetSteamTemp = targetSteamTemp;
      this.lastMachineSnapshot.targetSteamTemp = targetSteamTemp;
    }

    if (this.machineStatus === "simulator" || !this.isLiveMachineConnected) {
      this.machineInfo.state = "idle";
      this.lastMachineSnapshot.state = "idle";
      simulator.setTargetTemperatures(targetGroupTemp, targetSteamTemp);
      this.notifyDeviceListeners();
    }

    // Format profile for Decaid OpenAPI schema
    const v2Profile = serializeToDecaidV2(profile);
    const sanitizedProfile = sanitizeProfileForRea(v2Profile, profile);

    const targetYield =
      context?.targetYield != null
        ? Number(context.targetYield)
        : profile.target_weight != null
        ? Number(profile.target_weight)
        : 36.0;

    const targetDose =
      context?.dose != null
        ? Number(context.dose)
        : profile.target_dose != null
        ? Number(profile.target_dose)
        : undefined;

    const workflowContext = buildDYE2WorkflowContext({
      dose: targetDose,
      targetYield: isNaN(targetYield) ? 36.0 : targetYield,
      coffeeName: context?.coffeeName,
      coffeeRoaster: context?.coffeeRoaster,
      beanBatchId: context?.beanBatchId,
      beanId: context?.beanId,
      coffeeDetails: context?.coffeeDetails,
      grinderId: context?.grinderId,
      grinderModel: context?.grinderModel,
      grinderBurrs: context?.grinderBurrs,
      grinderSetting: context?.grinderSetting,
      basketId: context?.basketId,
      basketName: context?.basketName,
      equipment: context?.equipment,
      baristaId: context?.baristaId,
      baristaName: context?.baristaName,
      customerId: context?.customerId,
      customerName: context?.customerName,
      drinkStyle: context?.drinkStyle,
    });

    const workflowPayload: Record<string, any> = {
      name: profile.title,
      profile: {
        ...sanitizedProfile,
        target_weight: isNaN(targetYield) ? 36.0 : targetYield,
      },
      context: workflowContext,
    };
    if (context?.includeSteamSettings) {
      const rawDuration = Number(context?.steamConfig?.durationSeconds ?? 45);
      const rawFlow = Number(context?.steamConfig?.flowRate ?? 0.8);
      const rawStopAt = Number(context?.steamConfig?.stopAtTemperature ?? 0);
      workflowPayload.steamSettings = {
        targetTemperature: targetSteamTemp,
        duration: Number.isFinite(rawDuration) ? Math.max(10, Math.min(90, Math.round(rawDuration))) : 45,
        flow: Number.isFinite(rawFlow) ? Math.max(0.4, Math.min(2.5, rawFlow)) : 0.8,
        stopAtTemperature: Number.isFinite(rawStopAt) ? Math.max(0, Math.min(80, rawStopAt)) : 0,
      };
    }

    let success = false;

    // 1. Send ONE PUT /api/v1/workflow to Decaid Gateway (do not duplicate via triggerHeating)
    try {
      const res = await fetch(`${this.baseUrl}/api/v1/workflow`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(workflowPayload),
        signal: createTimeoutSignal(4000),
      });
      if (res.ok) {
        success = true;
        console.log(`[DecaidClient] Active workflow updated to profile "${profile.title}"`);
      }
    } catch (e) {
      console.warn("[DecaidClient] PUT /api/v1/workflow failed:", e);
    }

    // 2. Only transition to idle if currently live & sleeping
    if (
      this.isLiveMachineConnected &&
      (this.lastMachineSnapshot.state === "sleeping" || this.machineInfo.state === "sleeping")
    ) {
      try {
        await fetch(`${this.baseUrl}/api/v1/machine/state/idle`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          signal: createTimeoutSignal(3000),
        });
      } catch {}
    }

    this.notifyDeviceListeners();
    return success;
  }

  /**
   * Sets the target yield (stop-at-weight) for the next extraction in Decaid Gateway.
   * Updates context.targetYield in PUT /api/v1/workflow (the single source of truth for stop-at-weight).
   */
  public async setTargetYield(targetYield: number): Promise<boolean> {
    return this.setWorkflowDoseAndYield({ targetYield });
  }

  /**
   * Synchronizes both targetDoseWeight and targetYield (stop-at-weight) to Decaid Gateway's
   * active workflow context (`PUT /api/v1/workflow`) so skin updates and Decaid stay aligned.
   */
  public async setWorkflowDoseAndYield(params: {
    targetDoseWeight?: number;
    targetYield?: number;
  }): Promise<boolean> {
    const dose = Number(params.targetDoseWeight);
    const yieldVal = Number(params.targetYield);
    const validDose = Number.isFinite(dose) && dose > 0;
    const validYield = Number.isFinite(yieldVal) && yieldVal > 0;
    if (!validDose && !validYield) return false;

    const context: Record<string, number> = {};
    if (validDose) context.targetDoseWeight = dose;
    if (validYield) context.targetYield = yieldVal;

    try {
      const res = await fetch(`${this.baseUrl}/api/v1/workflow`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ context }),
        signal: createTimeoutSignal(4000),
      });
      if (res.ok) {
        console.log(
          `[DecaidClient] Synchronized workflow context (${JSON.stringify(context)}) to Decaid Gateway`
        );
        return true;
      }
    } catch (e) {
      console.warn("[DecaidClient] Failed to synchronize dose/targetYield to Decaid:", e);
    }
    return false;
  }

  public isULSafetyRestricted(): boolean {
    return this.ulSafetyRestricted;
  }

  public setULSafetyRestricted(restricted: boolean): void {
    this.ulSafetyRestricted = restricted;
    this.notifyDeviceListeners();
  }

  public async startEspresso(
    targetYield = 36.0,
    profile?: ProfileItem
  ): Promise<{ ok: boolean; ulRestricted?: boolean; error?: string }> {
    if (this.isLiveMachineConnected) {
      // Pre-flight check using canonical MachineActivity
      if (this.lastMachineSnapshot) {
        const snap = this.lastMachineSnapshot;
        const activity =
          snap.activity ?? deriveMachineActivity(snap.rawState ?? snap.state, snap.rawSubstate);

        if (activity.kind === "sleeping") {
          return { ok: false, error: "Machine is sleeping. Tap screen to wake first." };
        }
        if (activity.kind === "heaterOff") {
          return {
            ok: false,
            error: "DE1 heater has no AC power (errorNoAC). Turn on the front power switch.",
          };
        }
        if (activity.kind === "needsWater") {
          return { ok: false, error: "Water tank needs refilling before extraction." };
        }
        if (activity.kind === "error") {
          return { ok: false, error: `Machine fault: ${activity.fault}` };
        }
        if (activity.kind === "fwUpgrade") {
          return { ok: false, error: "Firmware update in progress." };
        }
        const isTargetSet = (snap.targetGroupTemp ?? 0) >= 50;
        const isTempBelowTarget =
          isTargetSet && snap.groupTemperature < snap.targetGroupTemp - 1.0;
        if (
          activity.kind === "warmingUp" ||
          activity.kind === "booting" ||
          (activity.kind === "idle" && isTempBelowTarget)
        ) {
          return {
            ok: false,
            error: `Group head is warming up (${snap.groupTemperature.toFixed(1)}°C / ${snap.targetGroupTemp.toFixed(1)}°C). Extraction is disabled until target temperature is reached.`,
          };
        }
      }

      try {
        // Ensure Decaid's active stop-at-weight is synchronized before extraction starts
        // Decaid's ShotSequencer handles auto-tare natively (do not double-tare here)
        await this.setTargetYield(targetYield);

        const res = await fetch(`${this.baseUrl}/api/v1/machine/state/espresso`, {
          method: "PUT",
          signal: createTimeoutSignal(5000),
        });
        if (res.status === 400) {
          const errBody = await res.json().catch(() => null);
          if (errBody?.type === "block_no_scale") {
            return {
              ok: false,
              error:
                errBody.details ||
                "Stop-at-weight requires a connected scale, but no scale is connected.",
            };
          }
          return {
            ok: false,
            error: errBody?.details || "Machine rejected espresso state transition (400).",
          };
        }
        if (res.status === 503) {
          return {
            ok: false,
            error: "DE1 machine write queue is busy (503). Please retry in a moment.",
          };
        }
        if (res.status === 403 || res.status === 405) {
          // UL Safety Compliance Mode active: Remote trigger disabled
          this.ulSafetyRestricted = true;
          this.notifyDeviceListeners();
          return {
            ok: false,
            ulRestricted: true,
            error: "UL Safety Mode Active: Software triggering is disabled for safety compliance. Please tap the Group Head Controller on your DE1 to start extraction.",
          };
        }
        if (res.ok) {
          this.ulSafetyRestricted = false;
          this.notifyDeviceListeners();
          return { ok: true };
        }
      } catch (e) {
        console.warn("Decaid live command failed, routing to simulator:", e);
      }
    } else {
      simulator.startEspresso(targetYield, profile);
      return { ok: true };
    }
    return { ok: false };
  }

  public async startSteam(): Promise<{ ok: boolean; ulRestricted?: boolean; error?: string }> {
    if (this.isLiveMachineConnected) {
      try {
        const res = await fetch(`${this.baseUrl}/api/v1/machine/state/steam`, {
          method: "PUT",
          signal: createTimeoutSignal(5000),
        });
        if (res.status === 403 || res.status === 405) {
          this.ulSafetyRestricted = true;
          this.notifyDeviceListeners();
          return {
            ok: false,
            ulRestricted: true,
            error: "UL Safety Mode Active: Please flip the physical steam switch on your DE1.",
          };
        }
        if (res.ok) {
          this.ulSafetyRestricted = false;
          this.notifyDeviceListeners();
          return { ok: true };
        }
      } catch (e) {
        console.warn("Decaid live command failed, routing to simulator:", e);
      }
    } else {
      simulator.startSteam();
      return { ok: true };
    }
    return { ok: false };
  }

  public async startWater(): Promise<{ ok: boolean; ulRestricted?: boolean; error?: string }> {
    if (this.isLiveMachineConnected) {
      try {
        // Official OpenAPI enum is hotWater (not water)
        const res = await fetch(`${this.baseUrl}/api/v1/machine/state/hotWater`, {
          method: "PUT",
          signal: createTimeoutSignal(5000),
        });
        if (res.status === 403 || res.status === 405) {
          this.ulSafetyRestricted = true;
          this.notifyDeviceListeners();
          return {
            ok: false,
            ulRestricted: true,
            error: "UL Safety Mode Active: Please engage the hot water tap on your DE1.",
          };
        }
        if (res.ok) {
          this.ulSafetyRestricted = false;
          this.notifyDeviceListeners();
          return { ok: true };
        }
      } catch (e) {
        console.warn("Decaid live command failed, routing to simulator:", e);
      }
    } else {
      simulator.startWater();
      return { ok: true };
    }
    return { ok: false };
  }

  public async startFlush(
    durationSeconds?: number
  ): Promise<{ ok: boolean; ulRestricted?: boolean; error?: string }> {
    if (this.isLiveMachineConnected) {
      try {
        // Official OpenAPI enum is flush (not rinse)
        const res = await fetch(`${this.baseUrl}/api/v1/machine/state/flush`, {
          method: "PUT",
          signal: createTimeoutSignal(5000),
        });
        if (res.status === 403 || res.status === 405) {
          this.ulSafetyRestricted = true;
          this.notifyDeviceListeners();
          return {
            ok: false,
            ulRestricted: true,
            error: "UL Safety Mode Active: Please tap the Group Head Controller to flush.",
          };
        }
        if (res.ok) {
          this.ulSafetyRestricted = false;
          this.notifyDeviceListeners();
          return { ok: true };
        }
        return {
          ok: false,
          error: `Flush failed (HTTP ${res.status}). Check DE1 connection.`,
        };
      } catch (e) {
        console.warn("Decaid live flush command failed:", e);
        return {
          ok: false,
          error: "Flush command failed — unable to reach Decaid.",
        };
      }
    } else {
      simulator.startRinse(durationSeconds);
      return { ok: true };
    }
  }

  public async startDescale(): Promise<{ ok: boolean; error?: string }> {
    if (this.isLiveMachineConnected) {
      try {
        // Official Decaid OpenAPI enum is descaling — DE1 firmware runs autonomously (no GHC trigger required)
        const res = await fetch(`${this.baseUrl}/api/v1/machine/state/descaling`, {
          method: "PUT",
          signal: createTimeoutSignal(5000),
        });
        if (res.ok) {
          this.ulSafetyRestricted = false;
          this.notifyDeviceListeners();
          return { ok: true };
        }
        return {
          ok: false,
          error: `Descale failed (HTTP ${res.status}). Check DE1 connection and water tank.`,
        };
      } catch (e) {
        console.warn("Decaid live descale command failed:", e);
        return {
          ok: false,
          error: "Descale command failed — unable to reach Decaid.",
        };
      }
    } else {
      simulator.startDescale();
      return { ok: true };
    }
  }

  public async startAirPurge(): Promise<{ ok: boolean; error?: string }> {
    if (this.isLiveMachineConnected) {
      try {
        // Official Decaid OpenAPI enum is airPurge — DE1 firmware runs TRAVEL DO autonomously (no GHC trigger required)
        const res = await fetch(`${this.baseUrl}/api/v1/machine/state/airPurge`, {
          method: "PUT",
          signal: createTimeoutSignal(5000),
        });
        if (res.ok) {
          this.ulSafetyRestricted = false;
          this.notifyDeviceListeners();
          return { ok: true };
        }
        return {
          ok: false,
          error: `Transport Mode failed (HTTP ${res.status}). Check DE1 connection.`,
        };
      } catch (e) {
        console.warn("Decaid live airPurge command failed:", e);
        return {
          ok: false,
          error: "Transport Mode failed — unable to reach Decaid.",
        };
      }
    } else {
      simulator.startAirPurge();
      return { ok: true };
    }
  }

  public async fetchDecaidSettings(): Promise<{
    gatewayMode?: "disabled" | "full" | "tracking";
    [k: string]: unknown;
  } | null> {
    if (!this.isLiveMachineConnected && !this.isGatewayReachable()) return null;
    try {
      const res = await fetch(`${this.baseUrl}/api/v1/settings`, {
        signal: createTimeoutSignal(4000),
      });
      if (!res.ok) return null;
      const data = await res.json();
      return data && typeof data === "object" ? data : null;
    } catch {
      return null;
    }
  }

  public async setDecaidGatewayMode(
    mode: "disabled" | "full" | "tracking"
  ): Promise<{ ok: boolean; error?: string }> {
    if (!this.isLiveMachineConnected && !this.isGatewayReachable()) {
      return { ok: false, error: "Decaid Gateway is not reachable." };
    }
    try {
      const res = await fetch(`${this.baseUrl}/api/v1/settings`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gatewayMode: mode }),
        signal: createTimeoutSignal(4000),
      });
      if (!res.ok) {
        return { ok: false, error: `Gateway returned HTTP ${res.status}.` };
      }
      return { ok: true };
    } catch (e: any) {
      return { ok: false, error: e?.message || "Failed to update Decaid gatewayMode." };
    }
  }

  public async stop(): Promise<boolean> {
    if (this.isLiveMachineConnected) {
      try {
        const res = await fetch(`${this.baseUrl}/api/v1/machine/state/idle`, {
          method: "PUT",
          signal: createTimeoutSignal(5000),
        });
        return res.ok;
      } catch (e) {
        console.warn("Decaid live stop command failed:", e);
        return false;
      }
    }
    simulator.stop();
    return true;
  }

  public async tareScale(): Promise<void> {
    if (this.pairedScale) {
      this.pairedScale.weightGrams = 0.0;
    }
    if (this.isLiveMachineConnected) {
      try {
        // Official OpenAPI method is PUT /api/v1/scale/tare
        await fetch(`${this.baseUrl}/api/v1/scale/tare`, {
          method: "PUT",
          signal: createTimeoutSignal(3000),
        });
        this.notifyDeviceListeners();
        return;
      } catch (e) {
        console.warn("Decaid live command failed, routing to simulator:", e);
      }
    }
    simulator.tareScale();
    this.notifyDeviceListeners();
  }

  public async saveProfile(profile: ProfileItem): Promise<{ ok: boolean; locations?: string[]; error?: string }> {
    const v2Json = serializeToDecaidV2(profile);
    const sanitized = sanitizeProfileForRea(v2Json, profile);
    const locations: string[] = [];

    // Decaid REST API (/api/v1/profiles)
    if (this.isLiveMachineConnected) {
      try {
        const res = await fetch(`${this.baseUrl}/api/v1/profiles`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ profile: sanitized }),
          signal: createTimeoutSignal(3000),
        });
        if (res.ok) {
          locations.push("Decaid REST: /api/v1/profiles");
          return { ok: true, locations };
        }
        return { ok: false, error: `Decaid Gateway returned HTTP ${res.status} saving profile.` };
      } catch (e: any) {
        console.warn("Decaid API save profile failed:", e);
        return { ok: false, error: e?.message || "Failed to save profile to Decaid Gateway." };
      }
    }

    const safeSlug = profile.title.toLowerCase().replace(/[^a-z0-9]/g, "_");
    locations.push(`Decaid v2: profiles_v2/${safeSlug}.json`);
    locations.push(`de1app: profiles2/${safeSlug}.tcl`);

    return { ok: true, locations };
  }

  public clearLatestShotId(): void {
    this.latestShotId = null;
  }

  /**
   * Resolves the canonical Decaid shot ID created for the just-completed shot.
   * Waits briefly for Decaid's ShotSequencer to finish stopping/persisting and
   * rejects any older historical shot outside the current extraction window.
   */
  public async resolveCompletedShotId(
    shotStartTimeMs: number,
    maxWaitMs = 6000,
    pollIntervalMs = 1000,
    excludeIds?: ReadonlySet<string>
  ): Promise<string | null> {
    if (!this.isLiveMachineConnected) return null;
    if (this.latestShotId && !excludeIds?.has(this.latestShotId)) return this.latestShotId;

    const deadlineStart = Date.now();
    while (true) {
      if (this.latestShotId && !excludeIds?.has(this.latestShotId)) return this.latestShotId;
      try {
        const res = await fetch(`${this.baseUrl}/api/v1/shots/latest`, {
          signal: createTimeoutSignal(4000),
        });
        if (res.ok) {
          const shot = await res.json();
          const candId = shot?.id ? String(shot.id) : "";
          if (candId && shot?.timestamp && !excludeIds?.has(candId)) {
            const shotTs = Date.parse(String(shot.timestamp));
            if (Number.isFinite(shotTs) && shotTs >= shotStartTimeMs - 2000) {
              this.latestShotId = candId;
              return this.latestShotId;
            }
          }
        }
      } catch {}

      const elapsed = Date.now() - deadlineStart;
      if (elapsed >= maxWaitMs) return null;
      const delay = Math.min(pollIntervalMs, Math.max(0, maxWaitMs - elapsed));
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }

  public async fetchLatestShot(): Promise<any | null> {
    if (!this.isLiveMachineConnected) return null;
    try {
      const res = await fetch(`${this.baseUrl}/api/v1/shots/latest`, {
        signal: createTimeoutSignal(4000),
      });
      if (!res.ok) return null;
      const shot = await res.json();
      if (shot?.id) this.latestShotId = shot.id;
      return shot;
    } catch {
      return null;
    }
  }

  public async fetchShotById(id: string): Promise<any | null> {
    if (!this.isLiveMachineConnected || !id) return null;
    try {
      const res = await fetch(`${this.baseUrl}/api/v1/shots/${encodeURIComponent(id)}`, {
        signal: createTimeoutSignal(4000),
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  }

  public async fetchRecentSteams(limit = 5): Promise<DecaidSteamRecord[]> {
    if (!this.isLiveMachineConnected) return [];
    try {
      const res = await fetch(`${this.baseUrl}/api/v1/steams`, {
        signal: createTimeoutSignal(4000),
      });
      if (!res.ok) return [];
      const data = await res.json();
      if (!Array.isArray(data)) return [];
      const parseTs = (ts: unknown): number => {
        if (typeof ts === "number" && Number.isFinite(ts)) return ts;
        if (typeof ts === "string") {
          const parsed = Date.parse(ts);
          return Number.isFinite(parsed) ? parsed : 0;
        }
        return 0;
      };
      return [...data]
        .sort((a: any, b: any) => parseTs(b?.timestamp) - parseTs(a?.timestamp))
        .slice(0, Math.max(1, limit))
        .map((row: any): DecaidSteamRecord => {
          const ss = row?.workflow?.steamSettings ?? row?.steamSettings ?? {};
          const ann = row?.annotations && typeof row.annotations === "object" ? row.annotations : {};
          return {
            id: String(row?.id ?? ""),
            timestamp: row?.timestamp,
            duration:
              typeof row?.duration === "number"
                ? row.duration
                : typeof ss?.duration === "number"
                ? ss.duration
                : undefined,
            targetTemperature:
              typeof row?.targetTemperature === "number"
                ? row.targetTemperature
                : typeof ss?.targetTemperature === "number"
                ? ss.targetTemperature
                : undefined,
            peakTemperature:
              typeof row?.peakTemperature === "number"
                ? row.peakTemperature
                : typeof ann?.peakTemperature === "number"
                ? ann.peakTemperature
                : undefined,
            flow:
              typeof row?.flow === "number"
                ? row.flow
                : typeof ss?.flow === "number"
                ? ss.flow
                : undefined,
            pitcherLabel:
              typeof row?.pitcherLabel === "string"
                ? row.pitcherLabel
                : typeof ann?.pitcherLabel === "string"
                ? ann.pitcherLabel
                : undefined,
          };
        })
        .filter((r) => r.id.length > 0);
    } catch {
      return [];
    }
  }

  /**
   * Persists shot edits / annotations to Decaid Gateway via PUT /api/v1/shots/{id},
   * which triggers Decaid events.shots for plugins such as DYE2.
   */
  public async saveShot(shot: ShotRecord): Promise<{ ok: boolean; locations?: string[]; error?: string }> {
    const locations: string[] = [
      `Decaid history: history/${shot.id}.shot`,
      `Decaid history: history/${shot.id}.json`,
    ];

    if (this.isLiveMachineConnected && shot.id) {
      try {
        const res = await fetch(`${this.baseUrl}/api/v1/shots/${encodeURIComponent(shot.id)}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(buildDecaidShotPatch(shot)),
          signal: createTimeoutSignal(4000),
        });
        if (res.ok) {
          locations.unshift(`Decaid REST: PUT /api/v1/shots/${shot.id}`);
          return { ok: true, locations };
        }
        return { ok: false, locations, error: `HTTP ${res.status}` };
      } catch (e: any) {
        return { ok: false, locations, error: e?.message || "Failed to save shot to Decaid" };
      }
    }

    return { ok: true, locations };
  }

  public async deleteShot(shotId: string): Promise<{ ok: boolean }> {
    if (this.isLiveMachineConnected && shotId) {
      try {
        const res = await fetch(`${this.baseUrl}/api/v1/shots/${encodeURIComponent(shotId)}`, {
          method: "DELETE",
          signal: createTimeoutSignal(4000),
        });
        return { ok: res.ok };
      } catch {
        return { ok: false };
      }
    }
    return { ok: true };
  }

  // System & Machine Versions & Remote Updates
  public async checkSystemVersions(): Promise<SystemVersionInfo> {
    if (this.isLiveMachineConnected) {
      try {
        // Query /api/v1/info, /api/v1/machine/info, /api/v1/update, and /api/v1/machine/firmware
        const [infoRes, machRes, updateRes, fwRes] = await Promise.allSettled([
          fetch(`${this.baseUrl}/api/v1/info`, { signal: createTimeoutSignal(3000) }),
          fetch(`${this.baseUrl}/api/v1/machine/info`, { signal: createTimeoutSignal(3000) }),
          fetch(`${this.baseUrl}/api/v1/update`, { signal: createTimeoutSignal(3000) }),
          fetch(`${this.baseUrl}/api/v1/machine/firmware`, { signal: createTimeoutSignal(3000) }),
        ]);

        let sw = this.systemVersion.softwareVersion;
        let fw = this.machineInfo.firmwareVersion || this.systemVersion.firmwareVersion;
        let latestSw = sw;
        let latestFw = fw;
        let swUp = false;
        let fwUp = false;
        let fwArtifactId: string | undefined;
        let fwReleaseNotes: string | undefined;
        let checkedRemote = false;

        if (infoRes.status === "fulfilled" && infoRes.value.ok) {
          const infoData = await infoRes.value.json().catch(() => ({}));
          if (infoData.version) {
            sw = String(infoData.version);
            latestSw = sw;
          }
          if (infoData.localIp) {
            this.gatewayLocalIp = String(infoData.localIp);
          }
        }

        if (machRes.status === "fulfilled" && machRes.value.ok) {
          const machData = await machRes.value.json().catch(() => ({}));
          if (machData.version) {
            fw = String(machData.version);
            latestFw = fw;
          }
          if (machData.model) this.machineInfo.model = String(machData.model);
          if (machData.serialNumber) this.machineInfo.serialNumber = String(machData.serialNumber);
          if (typeof machData.GHC === "boolean") this.machineInfo.ghcInstalled = machData.GHC;
          if (machData.extra && typeof machData.extra === "object") {
            if (typeof machData.extra.refillKit === "boolean") {
              this.machineInfo.hasRefillKit = machData.extra.refillKit;
            }
            if (machData.extra.voltage !== undefined) {
              this.machineInfo.voltage = Number(machData.extra.voltage) || this.machineInfo.voltage;
            }
          }
        }

        if (updateRes.status === "fulfilled" && updateRes.value.ok) {
          checkedRemote = true;
          const updData = await updateRes.value.json().catch(() => ({}));
          const parsedSw = parseDecaidAppUpdateState(updData, sw);
          swUp = parsedSw.available;
          latestSw = parsedSw.latestVersion;
        }

        if (fwRes.status === "fulfilled" && fwRes.value.ok) {
          checkedRemote = true;
          const fwCatalog = await fwRes.value.json().catch(() => ({}));
          const parsedFw = parseDecaidFirmwareCatalog(fwCatalog, fw);
          fwUp = parsedFw.available;
          latestFw = parsedFw.latestVersion;
          fwArtifactId = parsedFw.artifactId;
          fwReleaseNotes = parsedFw.releaseNotes;
        }

        this.systemVersion = {
          softwareVersion: sw,
          firmwareVersion: fw,
          bleVersion: this.machineInfo.bleVersion || "2.1",
          latestSoftwareVersion: latestSw,
          latestFirmwareVersion: latestFw,
          latestFirmwareArtifactId: fwArtifactId,
          latestFirmwareReleaseNotes: fwReleaseNotes,
          softwareUpdateAvailable: swUp,
          firmwareUpdateAvailable: fwUp,
          softwareChannel: inferReleaseChannel(sw),
          firmwareChannel: inferReleaseChannel(fw),
          targetChannel: this.targetChannel,
          lastChecked: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          statusMessage: `Decaid v${sw} · DE1 Firmware v${fw} (Connected)`,
        };
        this.machineInfo.softwareVersion = sw;
        this.machineInfo.firmwareVersion = fw;
        if (checkedRemote && typeof window !== "undefined") {
          try {
            localStorage.setItem("pantarhei_last_update_check_time", Date.now().toString());
          } catch {}
        }
        this.notifyDeviceListeners();
        return this.systemVersion;
      } catch (err) {
        console.warn("Decaid live version check failed:", err);
        this.clearPendingUpdateFlags();
        this.notifyDeviceListeners();
        return this.systemVersion;
      }
    }

    // Never fabricate updates when disconnected or mid-handshake; only simulator mode uses mock versions
    if (this.machineStatus !== "simulator") {
      this.clearPendingUpdateFlags();
      this.notifyDeviceListeners();
      return this.systemVersion;
    }

    // Simulator / Local Fallback Version State based on active targetChannel
    let latestSw = "2.1.2";
    let latestFw = "1.44";
    if (this.targetChannel === "beta") {
      latestSw = "2.1.4-beta";
      latestFw = "1.44-beta";
    } else if (this.targetChannel === "nightly") {
      latestSw = "2.2.0-nightly";
      latestFw = "1.45-nightly";
    }

    const sw = this.machineInfo.softwareVersion || "2.1.0";
    const fw = this.machineInfo.firmwareVersion || "1.42";
    const ble = this.machineInfo.bleVersion || "2.1";

    const swUp = latestSw !== sw;
    const fwUp = latestFw !== fw;

    this.systemVersion = {
      softwareVersion: sw,
      firmwareVersion: fw,
      bleVersion: ble,
      latestSoftwareVersion: latestSw,
      latestFirmwareVersion: latestFw,
      softwareUpdateAvailable: swUp,
      firmwareUpdateAvailable: fwUp,
      softwareChannel: inferReleaseChannel(sw),
      firmwareChannel: inferReleaseChannel(fw),
      targetChannel: this.targetChannel,
      lastChecked: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      statusMessage:
        swUp || fwUp
          ? `Updates available (${this.targetChannel.toUpperCase()}): ${fwUp ? `DE1 Firmware v${latestFw} ` : ""}${swUp ? `Decaid v${latestSw}` : ""}`
          : `Firmware and Decaid software are up to date (${this.targetChannel.toUpperCase()}).`,
    };

    if (typeof window !== "undefined") {
      try {
        localStorage.setItem("pantarhei_last_update_check_time", Date.now().toString());
      } catch {}
    }

    this.notifyDeviceListeners();
    return this.systemVersion;
  }

  public async setUpdateChannel(channel: ReleaseChannel): Promise<SystemVersionInfo> {
    this.targetChannel = channel;
    this.systemVersion.targetChannel = channel;
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem("pantarhei_update_channel", channel);
      } catch {}
    }
    return this.checkSystemVersions();
  }

  public getUpdateChannel(): ReleaseChannel {
    return this.targetChannel;
  }

  // Daily Automated Check for Software & Firmware Updates (Throttled to once every 24 hours)
  public async checkDailyUpdates(force = false): Promise<SystemVersionInfo> {
    if (!this.isLiveMachineConnected && this.machineStatus !== "simulator") {
      this.clearPendingUpdateFlags();
      return this.systemVersion;
    }

    const ONE_DAY_MS = 24 * 60 * 60 * 1000;
    if (typeof window !== "undefined" && !force) {
      try {
        const lastStr = localStorage.getItem("pantarhei_last_update_check_time");
        const lastTime = lastStr ? parseInt(lastStr, 10) : 0;
        const now = Date.now();
        if (lastTime > 0 && now - lastTime < ONE_DAY_MS) {
          // Already checked within last 24h, return cached state
          return this.systemVersion;
        }
      } catch {}
    }

    return this.checkSystemVersions();
  }

  public hasUpdateAvailable(): boolean {
    if (!this.isLiveMachineConnected && this.machineStatus !== "simulator") {
      return false;
    }
    return Boolean(
      this.systemVersion.softwareUpdateAvailable || this.systemVersion.firmwareUpdateAvailable
    );
  }

  public async triggerSoftwareUpdate(): Promise<UpdateExecutionResult> {
    if (this.isLiveMachineConnected || this.isGatewayConnected) {
      try {
        const res = await fetch(`${this.baseUrl}/api/v1/update`, {
          signal: createTimeoutSignal(4000),
        });
        const upd = res.ok ? await res.json().catch(() => null) : null;
        const releaseUrl =
          typeof upd?.releaseUrl === "string" && upd.releaseUrl.trim()
            ? upd.releaseUrl.trim()
            : "https://github.com/Decent-Coffee/decaid/releases";

        if (upd?.installable && typeof WebSocket !== "undefined") {
          const wsProtocol =
            typeof window !== "undefined" && window.location.protocol === "https:" ? "wss:" : "ws:";
          const wsResult = await new Promise<UpdateExecutionResult>((resolve) => {
            let settled = false;
            const finish = (out: UpdateExecutionResult, sock?: WebSocket) => {
              if (settled) return;
              settled = true;
              clearTimeout(timer);
              this.closeSocket(sock ?? null);
              resolve(out);
            };
            const sock = new WebSocket(`${wsProtocol}//${this.host}:${this.port}/ws/v1/update`);
            const timer = setTimeout(() => {
              finish(
                {
                  ok: true,
                  target: "software",
                  message: "Decaid Android updater install command sent. Follow the system installer prompt.",
                },
                sock
              );
            }, 3000);
            sock.onopen = () => {
              try {
                sock.send(JSON.stringify({ command: "install" }));
              } catch {}
            };
            sock.onmessage = (ev) => {
              try {
                const msg = JSON.parse(ev.data);
                if (typeof msg?.error === "string") {
                  finish(
                    {
                      ok: false,
                      target: "software",
                      message: `${msg.error}${msg.url ? ` (${msg.url})` : ` (${releaseUrl})`}`,
                    },
                    sock
                  );
                } else if (msg?.phase === "downloading" || msg?.phase === "installing") {
                  finish(
                    {
                      ok: true,
                      target: "software",
                      message: `Decaid software update (${msg.phase}) started.`,
                    },
                    sock
                  );
                }
              } catch {}
            };
            sock.onerror = () => {
              finish(
                {
                  ok: false,
                  target: "software",
                  message: `Could not trigger in-app installer. Download update at: ${releaseUrl}`,
                },
                sock
              );
            };
          });
          return wsResult;
        }

        return {
          ok: false,
          target: "software",
          message: `This platform does not support in-app software install. Download Decaid release from: ${releaseUrl}`,
        };
      } catch {
        return {
          ok: false,
          target: "software",
          message: "Decaid Gateway application updates are managed via Decaid Settings -> Updates.",
        };
      }
    }

    // Simulated Software Update
    const prev = this.systemVersion.softwareVersion;
    const next = this.systemVersion.latestSoftwareVersion || "2.1.4";
    this.systemVersion.softwareVersion = next;
    this.systemVersion.softwareUpdateAvailable = false;
    this.systemVersion.statusMessage = `Decaid software updated to v${next}.`;
    this.machineInfo.softwareVersion = next;
    this.notifyDeviceListeners();

    return {
      ok: true,
      target: "software",
      message: `Decaid software updated successfully to v${next}. Application reloaded.`,
      previousVersion: prev,
      newVersion: next,
    };
  }

  public async triggerFirmwareUpdate(
    onProgress?: (progress: FirmwareFlashProgress) => void
  ): Promise<UpdateExecutionResult> {
    this.isFirmwareFlashing = true;
    this.notifyDeviceListeners();
    void this.setWakeLock(true);
    void this.setDisplayBrightness(100);
    try {
    if (this.isLiveMachineConnected) {
      try {
        // Query firmware catalog first and pick eligible artifact
        const catRes = await fetch(`${this.baseUrl}/api/v1/machine/firmware`, {
          signal: createTimeoutSignal(5000),
        });
        if (catRes.ok) {
          const catalog = await catRes.json();
          const artifacts: any[] = Array.isArray(catalog)
            ? catalog
            : Array.isArray(catalog?.artifacts)
            ? catalog.artifacts
            : [];
          const recId = typeof catalog?.recommendedArtifactId === "string" ? catalog.recommendedArtifactId : "";
          const targetArtifact =
            (recId ? artifacts.find((a) => a?.id === recId) : undefined) ||
            artifacts.find(
              (a) =>
                a?.eligibility?.status === "applicable" ||
                a?.eligibility?.status === "eligible" ||
                a?.eligible === true
            ) ||
            artifacts[0];

          if (targetArtifact?.id) {
            const applyRes = await fetch(`${this.baseUrl}/api/v1/machine/firmware/apply`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ artifactId: targetArtifact.id }),
              // BLE firmware upload (~463 KB) takes 3-7 minutes; allow 15-minute ceiling
              signal: createTimeoutSignal(900000),
            });
            if (!applyRes.ok) {
              return {
                ok: false,
                target: "firmware",
                message: `Firmware apply rejected (HTTP ${applyRes.status}).`,
              };
            }

            // Stream NDJSON progress events line-by-line until terminal `done` or `error`
            let finalEvent: FirmwareFlashProgress | null = null;
            const handleLine = (rawLine: string) => {
              const ev = parseFirmwareProgressLine(rawLine);
              if (!ev) return;
              finalEvent = ev;
              onProgress?.(ev);
            };

            if (applyRes.body && typeof applyRes.body.getReader === "function") {
              const reader = applyRes.body.getReader();
              const decoder = new TextDecoder("utf-8");
              let buffer = "";
              while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                buffer += decoder.decode(value, { stream: true });
                const lines = buffer.split(/\r?\n/);
                buffer = lines.pop() ?? "";
                for (const line of lines) handleLine(line);
              }
              buffer += decoder.decode();
              if (buffer.trim()) handleLine(buffer);
            } else {
              const text = await applyRes.text();
              for (const line of text.split(/\r?\n/)) handleLine(line);
            }

            const terminal = finalEvent as FirmwareFlashProgress | null;
            if (!terminal) {
              return {
                ok: false,
                target: "firmware",
                message: "Firmware update stream ended unexpectedly with no status events.",
              };
            }
            if (terminal.status === "error") {
              return {
                ok: false,
                target: "firmware",
                message: terminal.error || terminal.message || "Firmware flash failed.",
              };
            }
            if (terminal.status === "cancelled") {
              return {
                ok: false,
                target: "firmware",
                message: terminal.message || "Firmware update cancelled.",
              };
            }
            if (terminal.status !== "done") {
              return {
                ok: false,
                target: "firmware",
                message: `Firmware update stream ended before verification completed (last state: ${terminal.status}).`,
              };
            }

            await this.checkSystemVersions();
            return {
              ok: true,
              target: "firmware",
              message:
                terminal.message ||
                `Firmware flash completed for artifact ${targetArtifact.id}.`,
            };
          }
        }
        return {
          ok: false,
          target: "firmware",
          message: "No eligible DE1 firmware artifact found or apply request failed.",
        };
      } catch (err: any) {
        return {
          ok: false,
          target: "firmware",
          message: `Firmware flash failed: ${err.message || "Gateway error"}`,
        };
      }
    }

    // Simulated Firmware OTA Update
    const prev = this.systemVersion.firmwareVersion;
    const next = this.systemVersion.latestFirmwareVersion || "1.44";
    onProgress?.({ status: "erasing", progress: 0, message: "Erasing DE1 flash memory..." });
    onProgress?.({ status: "uploading", progress: 0.5, message: "Uploading firmware via BLE (50%)..." });
    onProgress?.({ status: "done", progress: 1, message: `DE1 firmware flashed to v${next}.` });
    this.systemVersion.firmwareVersion = next;
    this.systemVersion.firmwareUpdateAvailable = false;
    this.systemVersion.latestFirmwareArtifactId = undefined;
    this.systemVersion.latestFirmwareReleaseNotes = undefined;
    this.systemVersion.statusMessage = `DE1 firmware flashed to v${next}.`;
    this.machineInfo.firmwareVersion = next;
    this.notifyDeviceListeners();

    return {
      ok: true,
      target: "firmware",
      message: `DE1 machine firmware successfully flashed to v${next}. GHC calibrated.`,
      previousVersion: prev,
      newVersion: next,
    };
    } finally {
      this.isFirmwareFlashing = false;
      this.notifyDeviceListeners();
    }
  }

  public async cancelFirmwareUpdate(): Promise<{ ok: boolean; message: string }> {
    if (this.isLiveMachineConnected) {
      try {
        const res = await fetch(`${this.baseUrl}/api/v1/machine/firmware`, {
          method: "DELETE",
          signal: createTimeoutSignal(5000),
        });
        if (res.ok || res.status === 202) {
          return { ok: true, message: "Firmware update cancellation requested." };
        }
        return { ok: false, message: `Cancel request rejected (HTTP ${res.status}).` };
      } catch (err: any) {
        return { ok: false, message: `Cancel failed: ${err.message || "Gateway error"}` };
      }
    }
    return { ok: true, message: "Firmware update cancelled." };
  }

  public getSystemVersion(): SystemVersionInfo {
    return this.systemVersion;
  }

  // Getters for device state
  public isConnected(): boolean {
    return this.isLiveMachineConnected || this.machineStatus === "simulator";
  }

  public isLiveConnected(): boolean {
    return this.isLiveMachineConnected;
  }

  public isGatewayReachable(): boolean {
    return this.isGatewayConnected;
  }

  public getConnectionManagerStatus(): DecaidConnectionManagerStatus | null {
    return this.connectionManagerStatus;
  }

  public getMachineStatus(): MachineConnectionStatus {
    return this.machineStatus;
  }

  public getScaleStatus(): ScaleConnectionStatus {
    return this.scaleStatus;
  }

  public getMachineInfo(): DE1MachineInfo {
    return this.machineInfo;
  }

  public getPairedScale(): PairedScaleInfo | null {
    return this.pairedScale;
  }

  public getPreferredScaleId(): string | null {
    return this.preferredScaleId;
  }

  public getKnownScaleName(): string | null {
    return this.knownScaleName;
  }

  public isReconnectingScale(): boolean {
    return this.isReconnectingScaleFlag;
  }

  public getHost(): string {
    return this.host;
  }

  public getPort(): number {
    return this.port;
  }

  public getBaseUrl(): string {
    return this.baseUrl;
  }

  public getGatewayLocalIp(): string {
    return this.gatewayLocalIp;
  }

  public getLatestShotId(): string | null {
    return this.latestShotId;
  }

  public getShotLifecycle(): ShotLifecycle | null {
    return this.shotLifecycle;
  }

  public getWaterLevels(): { currentLevel: number; refillLevel: number } | null {
    return this.lastWaterLevels;
  }

  public getConnectedGrinder(): ConnectedRuntimeGrinder | null {
    return this.connectedRuntimeGrinder;
  }

  public async setConnectedGrinderSetting(setting: string): Promise<boolean> {
    const clean = String(setting || "").trim();
    if (!clean || (!this.isLiveMachineConnected && !this.isGatewayConnected)) {
      return false;
    }
    try {
      const res = await fetch(`${this.baseUrl}/api/v1/grinder/setting`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ setting: clean }),
        signal: createTimeoutSignal(4000),
      });
      return res.ok;
    } catch {
      return false;
    }
  }
}

export const decaid = new DecaidClient();

/**
 * Exits the PantaRhei WebUI skin back to the Decaid launcher/dashboard
 * using Decaid's official SkinView host bridge / `/__decent/exit-dashboard` URL.
 */
export function exitDecaidSkin(win?: any): "decentApp" | "exit-dashboard" | "window-close" {
  const target: any = win ?? (typeof window !== "undefined" ? window : null);
  if (!target) return "window-close";

  if (target.__DECENT_HOST__ && typeof target.decentApp?.exitToDashboard === "function") {
    target.decentApp.exitToDashboard();
    return "decentApp";
  }

  const loc = target.location;
  const isDecaidLocalhost =
    loc?.hostname === "localhost" && loc?.port !== "5173" && loc?.port !== "4173";
  if ((target.__DECENT_HOST__ || isDecaidLocalhost) && loc?.origin && typeof loc?.assign === "function") {
    loc.assign(`${loc.origin}/__decent/exit-dashboard`);
    return "exit-dashboard";
  }

  target.close?.();
  return "window-close";
}

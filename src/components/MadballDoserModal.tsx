import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  X,
  Play,
  Pause,
  Square,
  Scale,
  RefreshCw,
  Trash2,
  Undo2,
  Plus,
  Check,
  Bluetooth,
  Download,
  AlertTriangle,
  Coffee,
  Sparkles,
  Power,
  Volume2,
  Sliders,
  Gauge,
  ArrowRight,
  WifiOff,
  RotateCw,
} from "lucide-react";
import { decaid } from "../services/decaidConnection.ts";
import { ScrollHintArea } from "./ScrollHintArea.tsx";
import {
  checkMadballPluginStatus,
  installMadballPluginFromGitHub,
  listMadballDevices,
  scanAndWaitForMadballDevices,
  connectMadballDevice,
  disconnectMadballDevice,
  reconnectMadballDevice,
  executeMadballCommand,
  subscribeMadballSnapshot,
  createSingleDoseSession,
  setSessionDosingMode,
  processMadballSnapshotForSession,
  markSessionStopCommand,
  setSessionTargetDose,
  recordManualSingleDose,
  undoLastSingleDose,
  removeSingleDoseRecord,
  summarizeSingleDoseSession,
  createDefaultMadballSnapshot,
  isMadballDeviceRecord,
  isMadballTransportDisconnectError,
  loadMadballPrefs,
  saveMadballPrefs,
  rememberMadballDevice,
  MadballSimulator,
  type MadballSnapshot,
  type MadballDeviceSummary,
  type MadballPluginInstallStatus,
  type MadballConfigUpdate,
  type MadballDosingMode,
  type MadballSessionAutoAction,
  type MadballPrefs,
  type SingleDoseSessionState,
} from "../services/madballDoser.ts";

export interface MadballCoffeeContext {
  name: string;
  roaster?: string;
  targetDoseGrams: number;
  existingPortions?: number;
  existingRemainingGrams?: number;
  bagTotalGrams?: number;
  isUndosedBag?: boolean;
  defaultDosingMode?: MadballDosingMode;
  mode: "form" | "bean" | "standalone";
}

export interface MadballApplyResult {
  action: "store_tubes" | "deduct_single";
  singleDosePortions: number;
  totalWeighedGrams: number;
  targetDoseGrams: number;
  addedPortions: number;
  addedGrams: number;
  applyMode: "replace" | "append";
}

interface MadballDoserModalProps {
  isOpen: boolean;
  onClose: () => void;
  coffeeContext?: MadballCoffeeContext | null;
  onApplyToCoffee?: (result: MadballApplyResult) => void;
  onPluginInstalled?: () => void;
  initialTab?: "dosing" | "calibration";
  madballPrefs?: MadballPrefs;
  onMadballPrefsChange?: (next: MadballPrefs) => void;
  onManualDisconnectChange?: (paused: boolean) => void;
}

const DOSE_PRESETS = [15, 18, 19, 20, 22];
const TUBE_COUNT_PRESETS = [5, 10, 12, 14, 20];
const CALIBRATION_WEIGHT_PRESETS = [20, 50, 100, 200];
const RECONNECT_INTERVAL_OPTIONS = [3, 5, 10, 15];

interface ReconnectState {
  active: boolean;
  attempt: number;
  maxAttempts: number;
  nextRetryAt: number | null;
  pausedByUser: boolean;
}

export const MadballDoserModal: React.FC<MadballDoserModalProps> = ({
  isOpen,
  onClose,
  coffeeContext,
  onApplyToCoffee,
  onPluginInstalled,
  initialTab = "dosing",
  madballPrefs: propsPrefs,
  onMadballPrefsChange,
  onManualDisconnectChange,
}) => {
  const baseUrl = useMemo(() => decaid.getBaseUrl(), [isOpen]);

  const [localPrefs, setLocalPrefs] = useState<MadballPrefs>(() => loadMadballPrefs());
  const effectivePrefs = propsPrefs ?? localPrefs;

  const updatePrefs = useCallback(
    (patch: Partial<MadballPrefs>) => {
      const next = saveMadballPrefs(patch);
      setLocalPrefs(next);
      onMadballPrefsChange?.(next);
      return next;
    },
    [onMadballPrefsChange]
  );

  const [activeTab, setActiveTab] = useState<"dosing" | "calibration">(initialTab);
  const [pluginStatus, setPluginStatus] = useState<MadballPluginInstallStatus | null>(null);
  const [devices, setDevices] = useState<MadballDeviceSummary[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [snapshot, setSnapshot] = useState<MadballSnapshot>(() => createDefaultMadballSnapshot());
  const [wsConnected, setWsConnected] = useState(false);

  const [isBusy, setIsBusy] = useState(false);
  const [isInstalling, setIsInstalling] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; isError?: boolean } | null>(null);
  const [reconnectingState, setReconnectingState] = useState<ReconnectState>({
    active: false,
    attempt: 0,
    maxAttempts: effectivePrefs.maxReconnectAttempts,
    nextRetryAt: null,
    pausedByUser: false,
  });

  const [targetDose, setTargetDose] = useState<number>(18.0);
  const [targetDoseStr, setTargetDoseStr] = useState<string>("18.0");
  const targetDoseRef = useRef<number>(targetDose);
  targetDoseRef.current = targetDose;

  const [dosingMode, setDosingMode] = useState<MadballDosingMode>("full_bag");
  const [targetTubeCount, setTargetTubeCount] = useState<number>(10);
  const [completionBanner, setCompletionBanner] = useState<{
    kind: "single_complete" | "batch_count_reached" | "bag_remnant_reached";
    text: string;
  } | null>(null);
  const [pendingAutoAction, setPendingAutoAction] = useState<{
    action: Exclude<MadballSessionAutoAction, null>;
    seq: number;
    weight: number;
    count: number;
    total: number;
  } | null>(null);
  const [applyMode, setApplyMode] = useState<"replace" | "append">("replace");

  const [session, setSession] = useState<SingleDoseSessionState>(() =>
    createSingleDoseSession(18.0, { dosingMode: "full_bag" })
  );
  const sessionRef = useRef<SingleDoseSessionState>(session);
  sessionRef.current = session;
  const snapshotRef = useRef<MadballSnapshot>(snapshot);
  snapshotRef.current = snapshot;
  const autoActionSeqRef = useRef(0);
  const simRef = useRef<MadballSimulator | null>(null);
  const userToggledAutoCupRef = useRef(false);
  const appliedAutoCupDefaultRef = useRef(false);
  const reconnectingInFlightRef = useRef(false);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wsCloseFollowupRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastKnownDeviceSigRef = useRef<string>("");
  const lastSettingsSyncKeyRef = useRef<string>("");

  // Settings draft state (defaults match real MD-1 firmware / BLE_Protocol_en.md)
  const [cfgBrightness, setCfgBrightness] = useState(80);
  const [cfgSlowDown, setCfgSlowDown] = useState("1.5");
  const [cfgTg1, setCfgTg1] = useState("18.0");
  const [cfgTg2, setCfgTg2] = useState("20.0");
  const [cfgTargetMode, setCfgTargetMode] = useState<number>(1);
  const [cfgErrorDir, setCfgErrorDir] = useState<number>(0);
  const [cfgOffset, setCfgOffset] = useState("0.00");
  const [cfgOffSec, setCfgOffSec] = useState("180");
  const [cfgFnKey, setCfgFnKey] = useState(1);
  const [cfgBuzzer, setCfgBuzzer] = useState(true);
  const [cfgDeviceName, setCfgDeviceName] = useState("Madball MD1");
  const [cfgCalibWeight, setCfgCalibWeight] = useState("20.0");

  const syncSettingsDraft = useCallback((snap: MadballSnapshot) => {
    setCfgBrightness(snap.brightness);
    setCfgSlowDown(snap.slowDownWeight.toFixed(1));
    setCfgTg1(snap.targetWeight1.toFixed(1));
    setCfgTg2(snap.targetWeight2.toFixed(1));
    setCfgTargetMode(snap.targetMode === 2 ? 2 : 1);
    setCfgErrorDir(snap.errorDirection === 1 ? 1 : 0);
    setCfgOffset(snap.manualOffset.toFixed(2));
    setCfgOffSec(String(snap.autoOffSeconds));
    setCfgFnKey(snap.fnKeyFunction);
    setCfgBuzzer(snap.buzzer);
    setCfgDeviceName(snap.deviceName);
    setCfgCalibWeight(snap.calibrationWeight.toFixed(1));
  }, []);

  const refreshConnection = useCallback(async () => {
    const status = await checkMadballPluginStatus(baseUrl);
    setPluginStatus(status);
    if (!status.installed) {
      setDevices([]);
      setSelectedDeviceId(null);
      return [];
    }
    const list = await listMadballDevices(baseUrl);
    setDevices(list);
    setSelectedDeviceId((prev) => {
      if (prev && list.some((d) => d.id === prev)) return prev;
      const connected = list.find((d) => d.state === "connected");
      return connected?.id || list[0]?.id || null;
    });
    return list;
  }, [baseUrl]);

  const activeDevice = useMemo(
    () => devices.find((d) => d.id === selectedDeviceId) || null,
    [devices, selectedDeviceId]
  );

  const isLiveConnected = !isDemoMode && activeDevice?.state === "connected";
  const isReady = isDemoMode || isLiveConnected;

  const commitSession = useCallback((updater: (prev: SingleDoseSessionState) => SingleDoseSessionState) => {
    const next = updater(sessionRef.current);
    sessionRef.current = next;
    setSession(next);
  }, []);

  const runCmd = useCallback(
    async (
      commandId:
        | "start"
        | "stop"
        | "pause"
        | "resume"
        | "tare"
        | "clear"
        | "setConfig"
        | "autoCalibrate"
        | "refreshConfig",
      params: Record<string, unknown> = {}
    ) => {
      if (commandId === "stop") {
        commitSession((prev) => markSessionStopCommand(prev));
      }

      if (isDemoMode && simRef.current) {
        const sim = simRef.current;
        if (commandId === "start") sim.start(Number(params.weight ?? targetDoseRef.current));
        else if (commandId === "pause") sim.pause();
        else if (commandId === "resume") sim.resume();
        else if (commandId === "stop") sim.stop();
        else if (commandId === "tare") sim.tare();
        else if (commandId === "clear") sim.clear();
        else if (commandId === "setConfig") {
          sim.updateConfig(params as MadballConfigUpdate);
          syncSettingsDraft(sim.getSnapshot());
        } else if (commandId === "autoCalibrate") {
          setFeedback({ text: "Demo: Auto dose/feedrate calibration complete." });
          return true;
        }
        setFeedback({ text: `Demo: ${commandId}` });
        return true;
      }

      if (!activeDevice) {
        setFeedback({ text: "Connect a Madball MD1 first.", isError: true });
        return false;
      }

      setIsBusy(true);
      try {
        const res = await executeMadballCommand(baseUrl, activeDevice.id, commandId, params);
        if (!res.ok) {
          setFeedback({ text: res.error || `Command ${commandId} failed`, isError: true });
          if (isMadballTransportDisconnectError(res.error)) {
            setWsConnected(false);
            void refreshConnection();
          }
          return false;
        }
        if (res.snapshot) {
          setSnapshot(res.snapshot);
          snapshotRef.current = res.snapshot;
          if (commandId === "refreshConfig" || commandId === "setConfig") {
            syncSettingsDraft(res.snapshot);
          }
        }
        setFeedback({ text: `Sent ${res.command || commandId}` });
        return true;
      } finally {
        setIsBusy(false);
      }
    },
    [activeDevice, baseUrl, commitSession, isDemoMode, refreshConnection, syncSettingsDraft]
  );

  const handleIncomingSnapshot = useCallback(
    (nextSnap: MadballSnapshot) => {
      setSnapshot(nextSnap);
      snapshotRef.current = nextSnap;
      const { session: updated, loggedRecord, autoAction } = processMadballSnapshotForSession(
        sessionRef.current,
        nextSnap
      );
      sessionRef.current = updated;
      setSession(updated);
      if (loggedRecord) {
        setFeedback({
          text: `Logged tube #${loggedRecord.index}: ${loggedRecord.weightGrams.toFixed(1)}g${
            loggedRecord.kind === "remnant" ? " (remnant)" : ""
          }`,
        });
      }
      if (autoAction) {
        const total = Math.round(updated.records.reduce((s, r) => s + r.weightGrams, 0) * 10) / 10;
        autoActionSeqRef.current += 1;
        setPendingAutoAction({
          action: autoAction,
          seq: autoActionSeqRef.current,
          weight: loggedRecord?.weightGrams ?? nextSnap.weight,
          count: updated.records.length,
          total,
        });
      }
      if (
        !isDemoMode &&
        effectivePrefs.autoCupDefaultOn &&
        !nextSnap.autoMode &&
        !userToggledAutoCupRef.current &&
        !appliedAutoCupDefaultRef.current &&
        activeDevice?.state === "connected"
      ) {
        appliedAutoCupDefaultRef.current = true;
        void runCmd("setConfig", {
          autoMode: true,
          targetMode: 1,
          targetWeight1: targetDoseRef.current,
        });
      }
    },
    [activeDevice?.state, effectivePrefs.autoCupDefaultOn, isDemoMode, runCmd]
  );

  // Reset session & tab when modal opens
  useEffect(() => {
    if (!isOpen) return;
    setActiveTab(initialTab);
    setLocalPrefs(loadMadballPrefs());
    const initDose =
      coffeeContext && Number.isFinite(coffeeContext.targetDoseGrams) && coffeeContext.targetDoseGrams > 0
        ? Math.round(coffeeContext.targetDoseGrams * 10) / 10
        : 18.0;
    const initMode: MadballDosingMode = coffeeContext?.defaultDosingMode
      ? coffeeContext.defaultDosingMode
      : coffeeContext?.mode === "form"
      ? "full_bag"
      : coffeeContext?.isUndosedBag
      ? "single"
      : "count";
    const suggestedCount =
      coffeeContext?.bagTotalGrams && coffeeContext.bagTotalGrams > 0
        ? Math.max(1, Math.min(500, Math.floor(coffeeContext.bagTotalGrams / initDose)))
        : 10;

    setTargetDose(initDose);
    setTargetDoseStr(initDose.toFixed(1));
    setDosingMode(initMode);
    setTargetTubeCount(suggestedCount);
    const nextSession = createSingleDoseSession(initDose, {
      dosingMode: initMode,
      targetTubeCount: initMode === "count" ? suggestedCount : undefined,
    });
    sessionRef.current = nextSession;
    setSession(nextSession);
    setCompletionBanner(null);
    setPendingAutoAction(null);
    const existingCount = coffeeContext?.existingPortions ?? 0;
    setApplyMode(existingCount > 0 ? "append" : "replace");
    setFeedback(null);
    userToggledAutoCupRef.current = false;
    appliedAutoCupDefaultRef.current = false;
    lastSettingsSyncKeyRef.current = "";
    setReconnectingState({
      active: false,
      attempt: 0,
      maxAttempts: effectivePrefs.maxReconnectAttempts,
      nextRetryAt: null,
      pausedByUser: false,
    });
  }, [
    isOpen,
    initialTab,
    coffeeContext?.name,
    coffeeContext?.targetDoseGrams,
    coffeeContext?.existingPortions,
    coffeeContext?.isUndosedBag,
    coffeeContext?.defaultDosingMode,
    coffeeContext?.mode,
    coffeeContext?.bagTotalGrams,
  ]); // eslint-disable-line react-hooks/exhaustive-deps

  // Reset per-connection auto-cup guards when active device changes
  useEffect(() => {
    userToggledAutoCupRef.current = false;
    appliedAutoCupDefaultRef.current = false;
    lastSettingsSyncKeyRef.current = "";
  }, [activeDevice?.id, isLiveConnected]);

  // Remember device & clear reconnect state when a real MD1 connects
  useEffect(() => {
    if (!isOpen || !isLiveConnected || !activeDevice) return;
    if (
      effectivePrefs.preferredDeviceId !== activeDevice.id ||
      (activeDevice.name && effectivePrefs.preferredDeviceName !== activeDevice.name)
    ) {
      const updated = rememberMadballDevice(activeDevice.id, activeDevice.name);
      setLocalPrefs(updated);
      onMadballPrefsChange?.(updated);
    }
    setReconnectingState((prev) =>
      prev.active || prev.attempt > 0 || prev.pausedByUser
        ? {
            active: false,
            attempt: 0,
            maxAttempts: effectivePrefs.maxReconnectAttempts,
            nextRetryAt: null,
            pausedByUser: false,
          }
        : prev
    );
    onManualDisconnectChange?.(false);
  }, [isOpen, isLiveConnected, activeDevice?.id, activeDevice?.name]); // eslint-disable-line react-hooks/exhaustive-deps

  // Escape to close
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    void refreshConnection();
  }, [isOpen, refreshConnection]);

  // Real-time disconnect detection via Decaid /ws/v1/devices stream
  useEffect(() => {
    if (!isOpen || isDemoMode) return;
    const unsub = decaid.subscribeRawDevicesList((rawList) => {
      const mdList = rawList.filter((d) =>
        isMadballDeviceRecord({ id: d?.id, name: d?.name, vendor: d?.vendor })
      );
      const sig = mdList
        .map((d) => `${String(d?.id || "")}:${String(d?.state || "")}`)
        .sort()
        .join("|");
      if (sig !== lastKnownDeviceSigRef.current) {
        lastKnownDeviceSigRef.current = sig;
        void refreshConnection();
      }
    });
    return () => {
      unsub();
      lastKnownDeviceSigRef.current = "";
    };
  }, [isOpen, isDemoMode, refreshConnection]);

  // Subscribe to live WS snapshot when a real MD1 is connected
  useEffect(() => {
    if (!isOpen || isDemoMode || !activeDevice || activeDevice.state !== "connected") {
      setWsConnected(false);
      return;
    }
    const unsub = subscribeMadballSnapshot(
      baseUrl,
      activeDevice.id,
      (snap) => {
        setWsConnected(true);
        if (wsCloseFollowupRef.current) {
          clearTimeout(wsCloseFollowupRef.current);
          wsCloseFollowupRef.current = null;
        }
        handleIncomingSnapshot(snap);
        const syncKey = `${activeDevice.id}:${snap.uid || "nouid"}`;
        if (lastSettingsSyncKeyRef.current !== syncKey) {
          lastSettingsSyncKeyRef.current = syncKey;
          syncSettingsDraft(snap);
        }
      },
      (st) => {
        const open = st === "open";
        setWsConnected(open);
        if (st === "closed" || st === "error") {
          void refreshConnection();
          if (wsCloseFollowupRef.current) clearTimeout(wsCloseFollowupRef.current);
          wsCloseFollowupRef.current = setTimeout(() => {
            wsCloseFollowupRef.current = null;
            void refreshConnection();
          }, 1500);
        }
      }
    );
    return () => {
      unsub();
      if (wsCloseFollowupRef.current) {
        clearTimeout(wsCloseFollowupRef.current);
        wsCloseFollowupRef.current = null;
      }
    };
  }, [isOpen, isDemoMode, activeDevice?.id, activeDevice?.state, baseUrl, handleIncomingSnapshot, refreshConnection, syncSettingsDraft]);

  // Lightweight 3s liveness safety net when modal is open & connected without live WS
  useEffect(() => {
    if (!isOpen || isDemoMode || !isLiveConnected || wsConnected) return;
    const timer = setInterval(() => {
      void refreshConnection();
    }, 3000);
    return () => clearInterval(timer);
  }, [isOpen, isDemoMode, isLiveConnected, wsConnected, refreshConnection]);

  // Manage simulator lifecycle
  useEffect(() => {
    if (!isOpen || !isDemoMode) {
      if (simRef.current) {
        simRef.current.dispose();
        simRef.current = null;
      }
      return;
    }
    const sim = new MadballSimulator((snap) => handleIncomingSnapshot(snap));
    simRef.current = sim;
    const initial = sim.getSnapshot();
    setSnapshot(initial);
    syncSettingsDraft(initial);
    return () => {
      sim.dispose();
      simRef.current = null;
    };
  }, [isOpen, isDemoMode, handleIncomingSnapshot, syncSettingsDraft]);

  useEffect(() => {
    if (isOpen && activeTab === "calibration") {
      syncSettingsDraft(snapshotRef.current);
    }
  }, [isOpen, activeTab, syncSettingsDraft]);

  // Execute a single reconnect attempt
  const executeReconnectAttempt = useCallback(
    async (attemptNumber: number) => {
      if (reconnectingInFlightRef.current) return false;
      reconnectingInFlightRef.current = true;
      setReconnectingState((prev) => ({
        ...prev,
        active: true,
        attempt: attemptNumber,
        maxAttempts: effectivePrefs.maxReconnectAttempts,
        nextRetryAt: null,
      }));
      try {
        const res = await reconnectMadballDevice(baseUrl, {
          preferredDeviceId: effectivePrefs.preferredDeviceId,
          forceResetStale: attemptNumber > 1,
        });
        setDevices(res.devices);
        if (res.device?.id) setSelectedDeviceId(res.device.id);
        if (res.ok && res.device) {
          setFeedback({ text: `Reconnected to ${res.device.name || "MD1"}!` });
          setReconnectingState({
            active: false,
            attempt: 0,
            maxAttempts: effectivePrefs.maxReconnectAttempts,
            nextRetryAt: null,
            pausedByUser: false,
          });
          onManualDisconnectChange?.(false);
          return true;
        }
        return false;
      } finally {
        reconnectingInFlightRef.current = false;
      }
    },
    [baseUrl, effectivePrefs.maxReconnectAttempts, effectivePrefs.preferredDeviceId, onManualDisconnectChange]
  );

  // Automatic reconnect loop when disconnected unexpectedly
  const hasKnownOrPreferredDevice = Boolean(effectivePrefs.preferredDeviceId || devices.length > 0);
  useEffect(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (
      !isOpen ||
      isDemoMode ||
      !pluginStatus?.installed ||
      isLiveConnected ||
      !effectivePrefs.autoReconnect ||
      reconnectingState.pausedByUser ||
      !hasKnownOrPreferredDevice
    ) {
      return;
    }
    if (reconnectingState.attempt >= effectivePrefs.maxReconnectAttempts) {
      setReconnectingState((prev) => (prev.active ? { ...prev, active: false, nextRetryAt: null } : prev));
      return;
    }

    const nextAttempt = reconnectingState.attempt + 1;
    const delayMs = reconnectingState.attempt === 0 ? 400 : effectivePrefs.reconnectIntervalSec * 1000;
    setReconnectingState((prev) => ({
      ...prev,
      active: true,
      maxAttempts: effectivePrefs.maxReconnectAttempts,
      nextRetryAt: Date.now() + delayMs,
    }));

    reconnectTimerRef.current = setTimeout(() => {
      reconnectTimerRef.current = null;
      void executeReconnectAttempt(nextAttempt).then((ok) => {
        if (!ok) {
          setReconnectingState((prev) =>
            prev.pausedByUser ? prev : { ...prev, attempt: nextAttempt, nextRetryAt: null }
          );
        }
      });
    }, delayMs);

    return () => {
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
    };
  }, [
    isOpen,
    isDemoMode,
    pluginStatus?.installed,
    isLiveConnected,
    effectivePrefs.autoReconnect,
    effectivePrefs.reconnectIntervalSec,
    effectivePrefs.maxReconnectAttempts,
    hasKnownOrPreferredDevice,
    reconnectingState.pausedByUser,
    reconnectingState.attempt,
    executeReconnectAttempt,
  ]);

  const updateTargetDose = (nextVal: number) => {
    const clamped = Math.max(0.5, Math.min(500, Math.round(nextVal * 10) / 10));
    setTargetDose(clamped);
    setTargetDoseStr(clamped.toFixed(1));
    commitSession((prev) => setSessionTargetDose(prev, clamped));
    if (isReady && snapshotRef.current.autoMode) {
      void runCmd("setConfig", { targetWeight1: clamped });
    }
  };

  const handleInstallPlugin = async () => {
    setIsInstalling(true);
    setFeedback({ text: "Installing madball-md1.reaplugin on Decaid..." });
    try {
      const res = await installMadballPluginFromGitHub(baseUrl, { mode: "branch" });
      if (!res.ok) {
        setFeedback({
          text: `Install failed: ${res.error || "Unknown error"}. You can also install manually from Decaid Plugins.`,
          isError: true,
        });
        return;
      }
      setFeedback({ text: `Installed madball-md1.reaplugin v${res.version || "1.0.1"}!` });
      onPluginInstalled?.();
      await refreshConnection();
    } finally {
      setIsInstalling(false);
    }
  };

  const handleScan = async () => {
    setIsScanning(true);
    setFeedback({ text: "Scanning Bluetooth for Madball MD1..." });
    try {
      const list = await scanAndWaitForMadballDevices(baseUrl, {
        targetDeviceId: effectivePrefs.preferredDeviceId,
      });
      setDevices(list);
      if (list.length > 0) {
        const preferred = effectivePrefs.preferredDeviceId
          ? list.find((d) => d.id === effectivePrefs.preferredDeviceId)
          : undefined;
        setSelectedDeviceId((preferred || list[0]).id);
        setFeedback({ text: `Found ${list.length} Madball MD1 device(s).` });
      } else {
        setFeedback({ text: "No Madball MD1 found. Ensure MD1 is powered on and nearby.", isError: true });
      }
    } finally {
      setIsScanning(false);
    }
  };

  const handleConnect = async (deviceId: string) => {
    setIsBusy(true);
    setFeedback({ text: "Connecting to Madball MD1..." });
    try {
      const res = await connectMadballDevice(baseUrl, deviceId);
      if (!res.ok) {
        setFeedback({ text: res.error || "Connection failed", isError: true });
        return;
      }
      setIsDemoMode(false);
      setSelectedDeviceId(deviceId);
      setReconnectingState({
        active: false,
        attempt: 0,
        maxAttempts: effectivePrefs.maxReconnectAttempts,
        nextRetryAt: null,
        pausedByUser: false,
      });
      onManualDisconnectChange?.(false);
      const list = await refreshConnection();
      const matched = list.find((d) => d.id === deviceId);
      const updated = rememberMadballDevice(deviceId, matched?.name);
      setLocalPrefs(updated);
      onMadballPrefsChange?.(updated);
      setFeedback({ text: "Madball MD1 connected!" });
    } finally {
      setIsBusy(false);
    }
  };

  const handleManualReconnect = () => {
    setReconnectingState({
      active: true,
      attempt: 0,
      maxAttempts: effectivePrefs.maxReconnectAttempts,
      nextRetryAt: null,
      pausedByUser: false,
    });
    onManualDisconnectChange?.(false);
    void executeReconnectAttempt(1).then((ok) => {
      if (!ok) {
        setReconnectingState((prev) =>
          prev.pausedByUser ? prev : { ...prev, attempt: 1, nextRetryAt: null }
        );
      }
    });
  };

  const handleStopReconnecting = () => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    setReconnectingState((prev) => ({
      ...prev,
      active: false,
      nextRetryAt: null,
      pausedByUser: true,
    }));
    onManualDisconnectChange?.(true);
  };

  const handleDisconnect = async () => {
    if (isDemoMode) {
      setIsDemoMode(false);
      setSnapshot(createDefaultMadballSnapshot());
      return;
    }
    if (!activeDevice) return;
    handleStopReconnecting();
    setIsBusy(true);
    try {
      await disconnectMadballDevice(baseUrl, activeDevice.id);
      setWsConnected(false);
      await refreshConnection();
      setFeedback({ text: "Disconnected." });
    } finally {
      setIsBusy(false);
    }
  };

  const handleToggleAutoMode = async () => {
    userToggledAutoCupRef.current = true;
    const enabling = !snapshot.autoMode;
    const payload: Record<string, unknown> = enabling
      ? { autoMode: true, targetMode: 1, targetWeight1: targetDose }
      : { autoMode: false };
    await runCmd("setConfig", payload);
  };

  const handleSelectDosingMode = (nextMode: MadballDosingMode) => {
    setDosingMode(nextMode);
    setCompletionBanner(null);
    const updated = setSessionDosingMode(
      sessionRef.current,
      nextMode,
      nextMode === "count" ? targetTubeCount : undefined
    );
    sessionRef.current = updated;
    setSession(updated);
  };

  const handleUpdateTubeCount = (nextVal: number) => {
    const clamped = Math.max(1, Math.min(500, Math.round(nextVal)));
    setTargetTubeCount(clamped);
    setCompletionBanner(null);
    if (dosingMode === "count") {
      const updated = setSessionDosingMode(sessionRef.current, "count", clamped);
      sessionRef.current = updated;
      setSession(updated);
    }
  };

  const handleStartForMode = async () => {
    setCompletionBanner(null);
    if (dosingMode === "single") {
      // Keep Auto-Cup ON unless user manually turned it OFF
      await runCmd("start", { weight: targetDose });
      return;
    }

    // Batch count or Full bag: enable Auto Mode with preset TG1 = targetDose
    await runCmd("setConfig", { autoMode: true, targetMode: 1, targetWeight1: targetDose });
    if (snapshotRef.current.cupPresent && snapshotRef.current.taskState === "stopped") {
      await runCmd("start", { weight: targetDose });
    } else {
      setFeedback({
        text:
          dosingMode === "count"
            ? `Auto batch armed for ${targetTubeCount} tubes (${targetDose.toFixed(1)}g). Place a vial to start.`
            : `Full bag auto mode armed (${targetDose.toFixed(1)}g). Place a vial to start.`,
      });
    }
  };

  const handleFinishBatchStopAuto = async () => {
    if (snapshotRef.current.taskState !== "stopped") {
      await runCmd("stop");
    }
    if (snapshotRef.current.autoMode) {
      userToggledAutoCupRef.current = true;
      await runCmd("setConfig", { autoMode: false });
    }
    setFeedback({ text: "Auto mode disabled." });
  };

  // Auto-stop guard when single tube, target count, or bag remnant triggers
  useEffect(() => {
    if (!pendingAutoAction || !isReady) return;
    const { action, weight, count, total } = pendingAutoAction;
    setPendingAutoAction(null);

    if (action === "single_complete") {
      if (!effectivePrefs.autoCupDefaultOn && snapshotRef.current.autoMode) {
        void runCmd("setConfig", { autoMode: false });
      }
      setCompletionBanner({
        kind: "single_complete",
        text: `Single dose ready: ${weight.toFixed(1)}g${
          snapshotRef.current.autoMode ? " (Auto-Cup stays ON)" : ""
        }`,
      });
    } else if (action === "batch_count_reached") {
      if (snapshotRef.current.autoMode) {
        void runCmd("setConfig", { autoMode: false });
      }
      setCompletionBanner({
        kind: "batch_count_reached",
        text: `Batch complete — ${count} / ${count} tubes dosed (${total.toFixed(1)}g). Auto Mode stopped.`,
      });
    } else if (action === "bag_remnant_reached") {
      if (snapshotRef.current.autoMode) {
        void runCmd("setConfig", { autoMode: false });
      }
      setCompletionBanner({
        kind: "bag_remnant_reached",
        text: `Bag appears empty (remnant ${weight.toFixed(1)}g logged) — Auto Mode stopped. Apply doses or Clear Hopper (CLR).`,
      });
    }
  }, [pendingAutoAction]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSaveSettings = async () => {
    // CRITICAL: Never send servoReverse (SER) here — CFGS does not report SER and factory default is SER1.
    const payload: Record<string, unknown> = {
      brightness: cfgBrightness,
      targetMode: cfgTargetMode === 2 ? 2 : 1,
      errorDirection: cfgErrorDir === 1 ? 1 : 0,
      fnKeyFunction: cfgFnKey,
      buzzer: cfgBuzzer,
    };
    const slowDown = Number.parseFloat(cfgSlowDown);
    if (Number.isFinite(slowDown)) payload.slowDownWeight = slowDown;
    const tg1 = Number.parseFloat(cfgTg1);
    if (Number.isFinite(tg1) && tg1 > 0) payload.targetWeight1 = tg1;
    const tg2 = Number.parseFloat(cfgTg2);
    if (Number.isFinite(tg2) && tg2 > 0) payload.targetWeight2 = tg2;
    const offset = Number.parseFloat(cfgOffset);
    if (Number.isFinite(offset)) payload.manualOffset = offset;
    const offSec = Number.parseInt(cfgOffSec, 10);
    if (Number.isFinite(offSec)) payload.autoOffSeconds = offSec;
    const trimmedName = cfgDeviceName.trim();
    if (trimmedName) payload.deviceName = trimmedName;
    await runCmd("setConfig", payload);
  };

  const handleCalibrateScale = async () => {
    const kwn = Number.parseFloat(cfgCalibWeight);
    if (!Number.isFinite(kwn) || kwn <= 0) {
      setFeedback({ text: "Enter a positive known calibration weight (g).", isError: true });
      return;
    }
    const ok = await runCmd("setConfig", { calibrationWeight: kwn });
    if (ok) {
      setFeedback({
        text: isDemoMode
          ? `Demo: Scale calibrated with ${kwn.toFixed(1)}g (KWN).`
          : `Scale calibration sent with ${kwn.toFixed(1)}g (KWN).`,
      });
    }
  };

  const handleCalibrateFeedrate = async () => {
    const ok = await runCmd("autoCalibrate");
    if (ok) {
      setFeedback({
        text: isDemoMode
          ? "Demo: Dose / feedrate calibration (ADC) complete."
          : "Dose / feedrate auto-calibration (ADC) started on MD1.",
      });
    }
  };

  const handleSetEdr = async (dir: 0 | 1) => {
    setCfgErrorDir(dir);
    await runCmd("setConfig", { errorDirection: dir });
  };

  const handleSavePrecision = async () => {
    const payload: Record<string, unknown> = {
      errorDirection: cfgErrorDir === 1 ? 1 : 0,
    };
    const slowDown = Number.parseFloat(cfgSlowDown);
    if (Number.isFinite(slowDown)) payload.slowDownWeight = slowDown;
    const offset = Number.parseFloat(cfgOffset);
    if (Number.isFinite(offset)) payload.manualOffset = offset;
    await runCmd("setConfig", payload);
  };

  const summary = useMemo(() => summarizeSingleDoseSession(session), [session]);

  const existingPortions = coffeeContext?.existingPortions ?? 0;
  const existingRemaining = coffeeContext?.existingRemainingGrams ?? 0;
  const bagTotal = coffeeContext?.bagTotalGrams ?? 0;

  const projectedPortions =
    applyMode === "append" ? existingPortions + summary.completedCount : summary.completedCount;
  const projectedGrams =
    applyMode === "append"
      ? Math.round((existingRemaining + summary.totalWeighedGrams) * 10) / 10
      : summary.totalWeighedGrams;
  const bagRemainderEstimate =
    bagTotal > 0 ? Math.max(0, Math.round((bagTotal - summary.totalWeighedGrams) * 10) / 10) : null;
  const estFullBagTubes =
    bagTotal > 0 && targetDose > 0 ? Math.max(1, Math.floor(bagTotal / targetDose)) : null;
  const showSingleBagDeduct =
    Boolean(coffeeContext?.isUndosedBag) &&
    dosingMode === "single" &&
    summary.completedCount === 1;
  const batchProgressPct =
    dosingMode === "count" && targetTubeCount > 0
      ? Math.min(100, Math.max(0, (summary.completedCount / targetTubeCount) * 100))
      : 0;

  const progressPct = Math.min(100, Math.max(0, targetDose > 0 ? (snapshot.weight / targetDose) * 100 : 0));
  const isSlowing =
    snapshot.taskState === "running" &&
    !snapshot.clearing &&
    targetDose - snapshot.weight <= snapshot.slowDownWeight &&
    snapshot.weight > 0;

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[65] bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 select-none"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Madball MD1 Single-Dose Station"
        className="w-full max-w-4xl max-h-[92vh] bg-slate-900 border border-slate-700/90 rounded-2xl shadow-2xl flex flex-col overflow-hidden text-slate-100"
      >
        {/* Header with 2-tab switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 border-b border-slate-800 shrink-0">
          <div className="flex items-center space-x-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-amber-500/20 border border-amber-500/50 flex items-center justify-center shrink-0">
              <Coffee className="w-4 h-4 text-amber-400" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-white flex items-center gap-2 truncate">
                <span>Madball MD1 Single-Dose Station</span>
                {isDemoMode && (
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/50 text-sky-300">
                    DEMO
                  </span>
                )}
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                {coffeeContext?.name ? (
                  <>
                    {coffeeContext.roaster ? `${coffeeContext.roaster} · ` : ""}
                    <span className="text-amber-300 font-semibold">{coffeeContext.name}</span>
                  </>
                ) : (
                  "BLE precision single dosing, calibration & EDR"
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center p-0.5 rounded-xl bg-slate-950 border border-slate-800">
              <button
                type="button"
                onClick={() => setActiveTab("dosing")}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  activeTab === "dosing"
                    ? "bg-amber-500/20 text-amber-300 border border-amber-400/60"
                    : "text-slate-400 hover:text-white border border-transparent"
                }`}
              >
                <Coffee className="w-3.5 h-3.5" />
                <span>Dosing Station</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("calibration")}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  activeTab === "calibration"
                    ? "bg-cyan-500/20 text-cyan-300 border border-cyan-400/60"
                    : "text-slate-400 hover:text-white border border-transparent"
                }`}
              >
                <Sliders className="w-3.5 h-3.5" />
                <span>Calibration &amp; Settings</span>
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close MD1 station"
              className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <ScrollHintArea className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4" theme="dark">
          {/* Connection Banner (visible on both tabs) */}
          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center space-x-2.5 min-w-0">
              {reconnectingState.active && !isReady ? (
                <RotateCw className="w-4 h-4 shrink-0 text-amber-400 animate-spin" />
              ) : isReady ? (
                <Bluetooth className="w-4 h-4 shrink-0 text-emerald-400" />
              ) : (
                <WifiOff className="w-4 h-4 shrink-0 text-slate-400" />
              )}
              <div className="min-w-0">
                {isReady ? (
                  <div className="text-xs font-bold text-emerald-300 flex items-center gap-1.5 truncate">
                    <span>{snapshot.deviceName || "Madball MD1"}</span>
                    <span className="text-[10px] font-mono text-slate-400 font-normal">
                      {isDemoMode
                        ? "Simulator"
                        : wsConnected
                        ? "Live WS"
                        : "Connected"}
                      {snapshot.firmwareVersion ? ` · FW ${snapshot.firmwareVersion}` : ""}
                      {snapshot.hardwareVersion ? ` · HW ${snapshot.hardwareVersion}` : ""}
                    </span>
                  </div>
                ) : reconnectingState.active ? (
                  <div className="text-xs font-bold text-amber-300">
                    Reconnecting to {effectivePrefs.preferredDeviceName || "MD-1"}… (Attempt{" "}
                    {Math.max(1, reconnectingState.attempt)} / {reconnectingState.maxAttempts})
                  </div>
                ) : pluginStatus && !pluginStatus.installed ? (
                  <div className="text-xs text-amber-300 font-semibold">
                    Plugin <code className="font-mono">madball-md1.reaplugin</code> is not installed on Decaid yet.
                  </div>
                ) : (
                  <div className="text-xs text-slate-300">
                    {devices.length > 0
                      ? `${devices.length} Madball MD1 device(s) discovered via Decaid BLE.`
                      : reconnectingState.pausedByUser
                      ? "Disconnected manually. Tap Reconnect or Scan BLE."
                      : "No Madball MD1 connected. Turn on your MD1 and scan BLE."}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center flex-wrap gap-1.5">
              {!isReady && pluginStatus && !pluginStatus.installed && (
                <button
                  type="button"
                  disabled={isInstalling}
                  onClick={() => void handleInstallPlugin()}
                  className="px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isInstalling ? "Installing..." : "Install Plugin on Decaid"}</span>
                </button>
              )}

              {!isReady && reconnectingState.active && (
                <>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={handleManualReconnect}
                    className="px-2.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/60 text-amber-200 text-xs font-bold cursor-pointer"
                  >
                    Retry Now
                  </button>
                  <button
                    type="button"
                    onClick={handleStopReconnecting}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 text-xs font-semibold cursor-pointer"
                  >
                    Stop
                  </button>
                </>
              )}

              {!isReady && !reconnectingState.active && pluginStatus?.installed && hasKnownOrPreferredDevice && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={handleManualReconnect}
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>Reconnect</span>
                </button>
              )}

              {!isReady &&
                !reconnectingState.active &&
                devices
                  .filter((d) => d.state !== "connected")
                  .map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleConnect(d.id)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-emerald-700/60 border border-emerald-500/40 text-emerald-200 text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      Connect {d.name || "MD1"}
                    </button>
                  ))}

              {!isReady && pluginStatus?.installed && (
                <button
                  type="button"
                  disabled={isScanning}
                  onClick={() => void handleScan()}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? "animate-spin" : ""}`} />
                  <span>Scan BLE</span>
                </button>
              )}

              {!isReady ? (
                <button
                  type="button"
                  onClick={() => {
                    setIsDemoMode(true);
                    setFeedback({ text: "Demo MD1 simulator enabled (no hardware required)." });
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-sky-600/20 hover:bg-sky-600/30 border border-sky-500/50 text-sky-300 text-xs font-semibold cursor-pointer"
                >
                  Demo MD1
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleDisconnect()}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Power className="w-3.5 h-3.5" />
                  <span>{isDemoMode ? "Exit Demo" : "Disconnect"}</span>
                </button>
              )}
            </div>
          </div>

          {feedback && (
            <div
              className={`text-xs font-mono px-2.5 py-1.5 rounded-lg border ${
                feedback.isError
                  ? "bg-rose-950/40 border-rose-500/40 text-rose-300"
                  : "bg-emerald-950/30 border-emerald-500/30 text-emerald-300"
              }`}
            >
              {feedback.text}
            </div>
          )}

          {/* TAB 1: DOSING STATION */}
          {activeTab === "dosing" && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* LEFT: Live Weight & Controls */}
              <div className="lg:col-span-7 p-4 rounded-2xl bg-slate-950/60 border border-slate-800 space-y-4">
                {/* 3-Mode Dosing Selector */}
                <div className="space-y-2">
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleSelectDosingMode("single")}
                      className={`p-2 rounded-xl border text-left cursor-pointer transition-all ${
                        dosingMode === "single"
                          ? "bg-amber-500/20 border-amber-400/80 text-amber-200"
                          : "bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-600 hover:text-slate-200"
                      }`}
                    >
                      <div className="text-[11px] font-bold">1 Tube</div>
                      <div className="text-[9.5px] opacity-80 leading-tight">
                        {effectivePrefs.autoCupDefaultOn ? "Single dose (Auto-Cup ON)" : "Single dose, Auto OFF"}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectDosingMode("count")}
                      className={`p-2 rounded-xl border text-left cursor-pointer transition-all ${
                        dosingMode === "count"
                          ? "bg-cyan-500/20 border-cyan-400/80 text-cyan-200"
                          : "bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-600 hover:text-slate-200"
                      }`}
                    >
                      <div className="text-[11px] font-bold">Set # Tubes</div>
                      <div className="text-[9.5px] opacity-80 leading-tight">Auto-dose until N tubes</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectDosingMode("full_bag")}
                      className={`p-2 rounded-xl border text-left cursor-pointer transition-all ${
                        dosingMode === "full_bag"
                          ? "bg-emerald-500/20 border-emerald-400/80 text-emerald-200"
                          : "bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-600 hover:text-slate-200"
                      }`}
                    >
                      <div className="text-[11px] font-bold">Full Bag</div>
                      <div className="text-[9.5px] opacity-80 leading-tight">
                        {estFullBagTubes ? `Auto (~${estFullBagTubes} tubes)` : "Auto until empty"}
                      </div>
                    </button>
                  </div>

                  {dosingMode === "count" && (
                    <div className="p-2.5 rounded-xl bg-slate-900/90 border border-cyan-500/30 space-y-2">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
                          Target Tubes ({summary.completedCount} / {targetTubeCount}
                          {summary.remainingTubes !== null ? ` · ${summary.remainingTubes} left` : ""})
                        </span>
                        <div className="flex items-center gap-1">
                          {TUBE_COUNT_PRESETS.map((n) => (
                            <button
                              key={n}
                              type="button"
                              onClick={() => handleUpdateTubeCount(n)}
                              className={`px-2 py-0.5 rounded-md text-[10.5px] font-mono font-bold border cursor-pointer ${
                                targetTubeCount === n
                                  ? "bg-cyan-500 text-slate-950 border-cyan-300"
                                  : "bg-slate-800 text-slate-300 border-slate-700 hover:border-slate-500"
                              }`}
                            >
                              {n}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleUpdateTubeCount(targetTubeCount - 1)}
                          className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-mono font-bold cursor-pointer"
                        >
                          -
                        </button>
                        <input
                          type="number"
                          min={1}
                          max={500}
                          step={1}
                          value={targetTubeCount}
                          onChange={(e) => {
                            const v = Number.parseInt(e.target.value, 10);
                            if (Number.isFinite(v) && v >= 1) handleUpdateTubeCount(v);
                          }}
                          aria-label="Target tube count"
                          className="w-16 text-center py-1 rounded-lg bg-slate-950 border border-slate-700 font-mono text-xs font-bold text-cyan-300"
                        />
                        <button
                          type="button"
                          onClick={() => handleUpdateTubeCount(targetTubeCount + 1)}
                          className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-mono font-bold cursor-pointer"
                        >
                          +
                        </button>
                        <div className="flex-1 h-2 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full transition-all duration-150 ${
                              summary.isTargetReached ? "bg-emerald-400" : "bg-cyan-400"
                            }`}
                            style={{ width: `${batchProgressPct}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {completionBanner && (
                    <div
                      className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${
                        completionBanner.kind === "bag_remnant_reached"
                          ? "bg-amber-950/40 border-amber-500/60 text-amber-200"
                          : "bg-emerald-950/40 border-emerald-500/60 text-emerald-200"
                      }`}
                    >
                      <span>{completionBanner.text}</span>
                      <button
                        type="button"
                        onClick={() => setCompletionBanner(null)}
                        aria-label="Dismiss completion banner"
                        className="text-slate-400 hover:text-white cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Weight readout & status pills */}
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                      Live MD1 Weight
                    </div>
                    <div className="flex items-baseline gap-1.5 mt-0.5">
                      <span className="text-5xl font-extrabold font-mono tabular-nums text-sky-400 leading-none">
                        {snapshot.weight.toFixed(1)}
                      </span>
                      <span className="text-lg font-mono text-slate-400">g</span>
                      <span className="text-xs font-mono text-slate-500 ml-2">
                        / {targetDose.toFixed(1)}g
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1.5">
                    <div className="flex items-center gap-1.5 flex-wrap justify-end">
                      <span
                        className={`text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded-full border ${
                          snapshot.clearing
                            ? "bg-amber-500/20 border-amber-400/60 text-amber-300"
                            : snapshot.taskState === "running"
                            ? "bg-emerald-500/20 border-emerald-400/60 text-emerald-300"
                            : snapshot.taskState === "paused"
                            ? "bg-amber-500/20 border-amber-400/60 text-amber-300"
                            : "bg-slate-800 border-slate-700 text-slate-300"
                        }`}
                      >
                        {snapshot.clearing ? "CLEARING" : snapshot.taskState}
                      </span>
                      <span
                        className={`text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded-full border ${
                          snapshot.cupPresent
                            ? "bg-emerald-500/20 border-emerald-400/60 text-emerald-300"
                            : "bg-slate-800 border-slate-700 text-slate-400"
                        }`}
                      >
                        {snapshot.cupPresent ? "Cup Placed" : "No Cup"}
                      </span>
                    </div>
                    {isSlowing && (
                      <span className="text-[10px] font-mono text-amber-300">
                        Slow-down trickle ({snapshot.slowDownWeight.toFixed(1)}g)
                      </span>
                    )}
                  </div>
                </div>

                {/* Progress bar */}
                <div className="h-2.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-75 ${
                      isSlowing ? "bg-amber-400" : "bg-sky-400"
                    }`}
                    style={{ width: `${progressPct}%` }}
                  />
                </div>

                {/* Target dose stepper */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                      Target Dose per Tube (g)
                    </span>
                    <div className="flex items-center gap-1">
                      {DOSE_PRESETS.map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => updateTargetDose(p)}
                          className={`px-2 py-0.5 rounded-lg text-[11px] font-mono font-bold border cursor-pointer ${
                            Math.abs(targetDose - p) < 0.05
                              ? "bg-amber-500 text-slate-950 border-amber-400"
                              : "bg-slate-800 text-slate-300 border-slate-700 hover:border-slate-500"
                          }`}
                        >
                          {p}g
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => updateTargetDose(targetDose - 1)}
                      className="px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-mono font-bold cursor-pointer"
                    >
                      -1
                    </button>
                    <button
                      type="button"
                      onClick={() => updateTargetDose(targetDose - 0.1)}
                      className="px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-mono font-bold cursor-pointer"
                    >
                      -0.1
                    </button>
                    <input
                      type="number"
                      step="0.1"
                      min="0.5"
                      max="500"
                      value={targetDoseStr}
                      onChange={(e) => {
                        setTargetDoseStr(e.target.value);
                        const v = Number.parseFloat(e.target.value);
                        if (Number.isFinite(v) && v >= 0.5 && v <= 500) {
                          setTargetDose(Math.round(v * 10) / 10);
                          commitSession((prev) => setSessionTargetDose(prev, v));
                        }
                      }}
                      className="flex-1 text-center py-2 rounded-xl bg-slate-900 border border-slate-700 font-mono text-sm font-bold text-amber-300 focus:outline-none focus:border-amber-400"
                    />
                    <button
                      type="button"
                      onClick={() => updateTargetDose(targetDose + 0.1)}
                      className="px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-mono font-bold cursor-pointer"
                    >
                      +0.1
                    </button>
                    <button
                      type="button"
                      onClick={() => updateTargetDose(targetDose + 1)}
                      className="px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-mono font-bold cursor-pointer"
                    >
                      +1
                    </button>
                  </div>
                </div>

                {/* Action Controls */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {snapshot.taskState === "paused" ? (
                    <button
                      type="button"
                      disabled={!isReady || isBusy}
                      onClick={() => void runCmd("resume")}
                      className="col-span-2 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>Resume Dose</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={
                        !isReady ||
                        isBusy ||
                        snapshot.taskState === "running" ||
                        (dosingMode === "count" && summary.isTargetReached)
                      }
                      onClick={() => void handleStartForMode()}
                      className="col-span-2 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>
                        {dosingMode === "single"
                          ? `Dose 1 Tube (${targetDose.toFixed(1)}g)`
                          : dosingMode === "count"
                          ? summary.isTargetReached
                            ? `Batch Complete (${summary.completedCount}/${targetTubeCount})`
                            : summary.completedCount > 0
                            ? `Continue Auto (${summary.completedCount}/${targetTubeCount})`
                            : `Start Auto Batch (0/${targetTubeCount})`
                          : "Start Full Bag (Auto)"}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={!isReady || isBusy || snapshot.taskState !== "running"}
                    onClick={() => void runCmd("pause")}
                    className="py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <Pause className="w-3.5 h-3.5" />
                    <span>Pause</span>
                  </button>

                  <button
                    type="button"
                    disabled={!isReady || isBusy}
                    onClick={() => void runCmd("stop")}
                    className="py-2.5 rounded-xl bg-rose-950/70 hover:bg-rose-900/70 border border-rose-500/60 text-rose-200 font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    <span>Stop</span>
                  </button>
                </div>

                {(dosingMode === "full_bag" || dosingMode === "count") && snapshot.autoMode && (
                  <button
                    type="button"
                    disabled={!isReady || isBusy}
                    onClick={() => void handleFinishBatchStopAuto()}
                    className="w-full py-2 rounded-xl bg-amber-950/40 hover:bg-amber-900/50 border border-amber-500/50 text-amber-200 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <Square className="w-3.5 h-3.5" />
                    <span>{dosingMode === "full_bag" ? "Finish Bag (Stop Auto)" : "Stop Auto Batch"}</span>
                  </button>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <button
                    type="button"
                    disabled={!isReady || isBusy}
                    onClick={() => void runCmd("tare")}
                    className="py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <Scale className="w-3.5 h-3.5 text-sky-400" />
                    <span>Tare (TAR)</span>
                  </button>

                  <button
                    type="button"
                    disabled={!isReady || isBusy}
                    onClick={() => void runCmd(snapshot.clearing ? "stop" : "clear")}
                    title="Send CLR to start clearing hopper; send STP to stop clearing (BLE_Protocol_en.md)"
                    className={`py-2 rounded-xl border font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 ${
                      snapshot.clearing
                        ? "bg-rose-950/50 hover:bg-rose-900/60 border-rose-500/60 text-rose-200"
                        : "bg-slate-800 hover:bg-slate-700 border-slate-700 text-amber-200"
                    }`}
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${snapshot.clearing ? "animate-spin" : ""}`} />
                    <span>{snapshot.clearing ? "Stop Clear (STP)" : "Clear Hopper"}</span>
                  </button>

                  <button
                    type="button"
                    disabled={!isReady || isBusy}
                    onClick={() => void handleSetEdr(snapshot.errorDirection === 1 ? 0 : 1)}
                    title="EDR0 (±0.1g bidirectional, default) vs EDR1 (+ positive-only, never under-dispense)"
                    className={`py-2 rounded-xl border font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 ${
                      snapshot.errorDirection === 1
                        ? "bg-cyan-950/60 border-cyan-500/60 text-cyan-200"
                        : "bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200"
                    }`}
                  >
                    <span>{snapshot.errorDirection === 1 ? "Stop: +Only (EDR1)" : "Stop: ±0.1g (EDR0)"}</span>
                  </button>

                  <button
                    type="button"
                    disabled={!isReady || isBusy}
                    onClick={() => void handleToggleAutoMode()}
                    className={`py-2 rounded-xl border font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 ${
                      snapshot.autoMode
                        ? "bg-emerald-600/25 border-emerald-400/70 text-emerald-300"
                        : "bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-300"
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Auto-Cup: {snapshot.autoMode ? "ON" : "OFF"}</span>
                  </button>
                </div>

                {/* Prominent shortcut to Calibration & EDR */}
                <button
                  type="button"
                  onClick={() => setActiveTab("calibration")}
                  className="w-full px-3 py-2 rounded-xl bg-cyan-950/30 hover:bg-cyan-950/50 border border-cyan-500/40 text-cyan-200 text-xs font-semibold flex items-center justify-between cursor-pointer transition-colors"
                >
                  <span className="flex items-center gap-1.5">
                    <Gauge className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Calibrate Scale (KWN), Dose (ADC), Error Direction (EDR) &amp; Auto-Reconnect</span>
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                </button>

                {isDemoMode && (
                  <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-sky-950/30 border border-sky-500/30 text-[11px] text-sky-200">
                    <span>Demo cup simulation (triggers auto-dose when Auto-Cup is ON)</span>
                    <button
                      type="button"
                      onClick={() => simRef.current?.toggleCup()}
                      className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold text-[11px] cursor-pointer"
                    >
                      {snapshot.cupPresent ? "Remove Cup" : "Place Next Vial"}
                    </button>
                  </div>
                )}

                <div className="text-[10px] text-slate-400 flex items-center gap-1.5">
                  <AlertTriangle className="w-3 h-3 text-amber-400 shrink-0" />
                  <span>
                    Tare (TAR) and calibration (KWN/ADC) only execute while the MD1 screen is on. Auto-Cup mode (MOD1) is re-applied automatically on connect.
                  </span>
                </div>
              </div>

              {/* RIGHT: Single-Dose Batch Tally */}
              <div className="lg:col-span-5 p-4 rounded-2xl bg-slate-950/60 border border-slate-800 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white uppercase tracking-wider">
                    Single-Dose Batch Tally
                  </span>
                  <span className="text-[11px] font-mono text-cyan-300 font-bold">
                    {summary.completedCount} {summary.completedCount === 1 ? "tube" : "tubes"}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2 rounded-xl bg-slate-900 border border-slate-800">
                    <div className="text-[9.5px] text-slate-400 uppercase">Tubes</div>
                    <div className="text-lg font-mono font-extrabold text-cyan-300">
                      {summary.completedCount}
                    </div>
                  </div>
                  <div className="p-2 rounded-xl bg-slate-900 border border-slate-800">
                    <div className="text-[9.5px] text-slate-400 uppercase">Weighed</div>
                    <div className="text-lg font-mono font-extrabold text-emerald-300">
                      {summary.totalWeighedGrams.toFixed(1)}g
                    </div>
                  </div>
                  <div className="p-2 rounded-xl bg-slate-900 border border-slate-800">
                    <div className="text-[9.5px] text-slate-400 uppercase">Avg/Tube</div>
                    <div className="text-lg font-mono font-extrabold text-amber-300">
                      {summary.completedCount > 0 ? `${summary.averageDoseGrams.toFixed(1)}g` : "—"}
                    </div>
                  </div>
                </div>

                {bagRemainderEstimate !== null && (
                  <div className="text-[11px] font-mono text-slate-400 flex items-center justify-between px-2">
                    <span>Est. left in bag ({bagTotal.toFixed(0)}g):</span>
                    <span className="text-slate-200 font-bold">{bagRemainderEstimate.toFixed(1)}g</span>
                  </div>
                )}

                {/* Scrollable Tube Log */}
                <div className="flex-1 min-h-[140px] max-h-[210px] overflow-y-auto rounded-xl bg-slate-900/80 border border-slate-800 p-2 space-y-1">
                  {session.records.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-center text-[11px] text-slate-500 px-3 py-6">
                      Completed MD1 doses are logged automatically when a run finishes. You can also log the current weight manually below.
                    </div>
                  ) : (
                    session.records.map((rec) => (
                      <div
                        key={rec.id}
                        className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-mono border ${
                          rec.kind === "remnant"
                            ? "bg-amber-950/30 border-amber-500/40 text-amber-200"
                            : "bg-slate-800/70 border-slate-700/70 text-slate-100"
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <span className="text-slate-400">#{rec.index}</span>
                          <span className="font-bold">{rec.weightGrams.toFixed(1)}g</span>
                          {rec.kind === "remnant" && (
                            <span className="text-[9px] uppercase px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-bold">
                              Remnant
                            </span>
                          )}
                        </span>
                        <button
                          type="button"
                          onClick={() => commitSession((prev) => removeSingleDoseRecord(prev, rec.id))}
                          aria-label={`Remove tube ${rec.index}`}
                          className="text-slate-500 hover:text-rose-400 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      commitSession((prev) =>
                        recordManualSingleDose(prev, snapshot.weight >= 0.5 ? snapshot.weight : targetDose)
                      )
                    }
                    className="flex-1 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold text-white flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-cyan-400" />
                    <span>
                      Log {snapshot.weight >= 0.5 ? `${snapshot.weight.toFixed(1)}g` : `${targetDose.toFixed(1)}g`}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={session.records.length === 0}
                    onClick={() => commitSession((prev) => undoLastSingleDose(prev))}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold text-slate-300 flex items-center gap-1 cursor-pointer disabled:opacity-40"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                    <span>Undo</span>
                  </button>
                  <button
                    type="button"
                    disabled={session.records.length === 0}
                    onClick={() => {
                      const reset = createSingleDoseSession(targetDose, {
                        dosingMode,
                        targetTubeCount: dosingMode === "count" ? targetTubeCount : undefined,
                      });
                      sessionRef.current = reset;
                      setSession(reset);
                      setCompletionBanner(null);
                    }}
                    aria-label="Clear tally"
                    className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-rose-950/60 border border-slate-700 text-slate-400 hover:text-rose-300 cursor-pointer disabled:opacity-40"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {onApplyToCoffee && coffeeContext && (
                  <div className="space-y-2 pt-2 border-t border-slate-800">
                    {showSingleBagDeduct ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            onApplyToCoffee({
                              action: "deduct_single",
                              singleDosePortions: existingPortions,
                              totalWeighedGrams: Math.max(
                                0,
                                Math.round((existingRemaining - summary.totalWeighedGrams) * 10) / 10
                              ),
                              targetDoseGrams: targetDose,
                              addedPortions: 1,
                              addedGrams: summary.totalWeighedGrams,
                              applyMode: "append",
                            });
                            onClose();
                          }}
                          className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-emerald-500 hover:from-amber-400 hover:to-emerald-400 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-md"
                        >
                          <Check className="w-4 h-4 stroke-[3]" />
                          <span>Deduct {summary.totalWeighedGrams.toFixed(1)}g Shot from Bag</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onApplyToCoffee({
                              action: "store_tubes",
                              singleDosePortions: existingPortions + 1,
                              totalWeighedGrams: summary.totalWeighedGrams,
                              targetDoseGrams: targetDose,
                              addedPortions: 1,
                              addedGrams: summary.totalWeighedGrams,
                              applyMode: existingPortions > 0 ? "append" : "replace",
                            });
                            onClose();
                          }}
                          className="w-full py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 text-[11px] font-semibold cursor-pointer"
                        >
                          Or Save as +1 Stored Tube
                        </button>
                      </>
                    ) : (
                      <>
                        {existingPortions > 0 && (
                          <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                            <button
                              type="button"
                              onClick={() => setApplyMode("append")}
                              className={`py-1.5 px-2 rounded-lg border font-semibold cursor-pointer ${
                                applyMode === "append"
                                  ? "bg-cyan-500/20 border-cyan-400/70 text-cyan-300"
                                  : "bg-slate-900 border-slate-700 text-slate-400"
                              }`}
                            >
                              Append (+{summary.completedCount} → {projectedPortions})
                            </button>
                            <button
                              type="button"
                              onClick={() => setApplyMode("replace")}
                              className={`py-1.5 px-2 rounded-lg border font-semibold cursor-pointer ${
                                applyMode === "replace"
                                  ? "bg-amber-500/20 border-amber-400/70 text-amber-300"
                                  : "bg-slate-900 border-slate-700 text-slate-400"
                              }`}
                            >
                              Replace total ({summary.completedCount})
                            </button>
                          </div>
                        )}

                        <button
                          type="button"
                          disabled={summary.completedCount === 0}
                          onClick={() => {
                            onApplyToCoffee({
                              action: "store_tubes",
                              singleDosePortions: projectedPortions,
                              totalWeighedGrams: projectedGrams,
                              targetDoseGrams: targetDose,
                              addedPortions: summary.completedCount,
                              addedGrams: summary.totalWeighedGrams,
                              applyMode,
                            });
                            onClose();
                          }}
                          className="w-full py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 shadow-md"
                        >
                          <Check className="w-4 h-4 stroke-[3]" />
                          <span>
                            Apply {projectedPortions} {projectedPortions === 1 ? "Tube" : "Tubes"} (
                            {projectedGrams.toFixed(1)}g) to Coffee
                          </span>
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: CALIBRATION, EDR & SETTINGS */}
          {activeTab === "calibration" && (
            <div className="space-y-4">
              {/* Live Telemetry & Wake Strip */}
              <div className="px-4 py-3 rounded-2xl bg-slate-950/70 border border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-4">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                      Live Scale Weight
                    </div>
                    <div className="text-2xl font-extrabold font-mono tabular-nums text-sky-400 leading-tight">
                      {snapshot.weight.toFixed(1)}
                      <span className="text-sm text-slate-400 ml-1">g</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-200">
                      {snapshot.clearing ? "CLEARING" : snapshot.taskState}
                    </span>
                    <span
                      className={`text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded-full border ${
                        snapshot.cupPresent
                          ? "bg-emerald-500/20 border-emerald-400/60 text-emerald-300"
                          : "bg-slate-800 border-slate-700 text-slate-400"
                      }`}
                    >
                      {snapshot.cupPresent ? "Cup Placed" : "No Cup"}
                    </span>
                    <span
                      className={`text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded-full border ${
                        snapshot.errorDirection === 1
                          ? "bg-cyan-500/20 border-cyan-400/60 text-cyan-200"
                          : "bg-slate-800 border-slate-700 text-slate-300"
                      }`}
                    >
                      {snapshot.errorDirection === 1 ? "EDR1 +Only" : "EDR0 ±0.1g"}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!isReady || isBusy}
                  onClick={() => void runCmd("tare")}
                  className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-sky-500/50 text-sky-200 font-bold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                >
                  <Scale className="w-3.5 h-3.5 text-sky-400" />
                  <span>Tare / Wake (TAR)</span>
                </button>
              </div>

              {/* 3 Prominent Calibration & EDR Cards */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {/* 1. Scale Calibration (KWN) */}
                <div className="p-4 rounded-2xl bg-slate-950/70 border border-sky-500/40 flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-bold text-sky-300 uppercase tracking-wider">
                      Scale Calibration (KWN)
                    </div>
                    <Scale className="w-4 h-4 text-sky-400 shrink-0" />
                  </div>
                  <div className="flex items-center gap-1 flex-wrap">
                    {CALIBRATION_WEIGHT_PRESETS.map((w) => (
                      <button
                        key={w}
                        type="button"
                        onClick={() => setCfgCalibWeight(w.toFixed(1))}
                        className={`px-2 py-0.5 rounded-lg text-[10.5px] font-mono font-bold border cursor-pointer ${
                          Math.abs(Number.parseFloat(cfgCalibWeight) - w) < 0.05
                            ? "bg-sky-500 text-slate-950 border-sky-300"
                            : "bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500"
                        }`}
                      >
                        {w}g
                      </button>
                    ))}
                  </div>
                  <input
                    type="number"
                    step="0.1"
                    min="1"
                    max="1000"
                    value={cfgCalibWeight}
                    onChange={(e) => setCfgCalibWeight(e.target.value)}
                    aria-label="Calibration weight in grams"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 font-mono text-xs text-white"
                  />
                  <div className="grid grid-cols-2 gap-1.5 mt-auto">
                    <button
                      type="button"
                      disabled={!isReady || isBusy}
                      onClick={() => void runCmd("tare")}
                      className="px-2 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold text-[11px] cursor-pointer disabled:opacity-40"
                    >
                      1. Tare / Wake
                    </button>
                    <button
                      type="button"
                      disabled={!isReady || isBusy}
                      onClick={() => void handleCalibrateScale()}
                      className="px-2 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-[11px] cursor-pointer disabled:opacity-40"
                    >
                      2. Calibrate (KWN)
                    </button>
                  </div>
                  <div className="text-[10px] text-slate-400 leading-snug">
                    MD1 screen must be on. BLE <code className="font-mono">KWN</code> calibration does not persist across NVS reboot.
                  </div>
                </div>

                {/* 2. Dose / Feedrate Calibration (ADC) */}
                <div className="p-4 rounded-2xl bg-slate-950/70 border border-amber-500/40 flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-bold text-amber-300 uppercase tracking-wider">
                      Dose Calibration (ADC)
                    </div>
                    <Gauge className="w-4 h-4 text-amber-400 shrink-0" />
                  </div>
                  <ol className="text-[11px] text-slate-300 space-y-1 list-decimal list-inside leading-snug">
                    <li>Ensure the MD1 screen is awake and lit.</li>
                    <li>Load the current coffee beans into the hopper.</li>
                    <li>Place a dosing cup on the scale plate.</li>
                    <li>Start high-speed automatic dispense calibration.</li>
                  </ol>
                  <button
                    type="button"
                    disabled={!isReady || isBusy}
                    onClick={() => void handleCalibrateFeedrate()}
                    className="w-full mt-auto py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs cursor-pointer disabled:opacity-40"
                  >
                    Calibrate Dose / Feedrate (ADC)
                  </button>
                  <div className="text-[10px] text-slate-400 leading-snug">
                    Calibrates motor feedrate for the current bean density and roast.
                  </div>
                </div>

                {/* 3. Error Direction (EDR) & Precision */}
                <div className="p-4 rounded-2xl bg-slate-950/70 border border-cyan-500/40 flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-bold text-cyan-300 uppercase tracking-wider">
                      Error Direction (EDR)
                    </div>
                    <Sliders className="w-4 h-4 text-cyan-400 shrink-0" />
                  </div>
                  <div className="grid grid-cols-1 gap-1.5">
                    <button
                      type="button"
                      disabled={!isReady || isBusy}
                      onClick={() => void handleSetEdr(0)}
                      className={`px-2.5 py-2 rounded-xl border text-left cursor-pointer disabled:opacity-40 transition-colors ${
                        snapshot.errorDirection === 0
                          ? "bg-cyan-500/20 border-cyan-400 text-cyan-100"
                          : "bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500"
                      }`}
                    >
                      <div className="text-[11px] font-bold">±0.1g Bidirectional (EDR0)</div>
                      <div className="text-[9.5px] opacity-80">Stops up to 0.1g under target (default)</div>
                    </button>
                    <button
                      type="button"
                      disabled={!isReady || isBusy}
                      onClick={() => void handleSetEdr(1)}
                      className={`px-2.5 py-2 rounded-xl border text-left cursor-pointer disabled:opacity-40 transition-colors ${
                        snapshot.errorDirection === 1
                          ? "bg-cyan-500/20 border-cyan-400 text-cyan-100"
                          : "bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500"
                      }`}
                    >
                      <div className="text-[11px] font-bold">+0g Positive-Only (EDR1)</div>
                      <div className="text-[9.5px] opacity-80">Keeps pulsing until weight ≥ target</div>
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                    <label className="flex flex-col gap-0.5 text-slate-400 font-semibold">
                      <span>Slow-feed (SLW g)</span>
                      <input
                        type="number"
                        step="0.1"
                        min="0.1"
                        max="6.0"
                        value={cfgSlowDown}
                        onChange={(e) => setCfgSlowDown(e.target.value)}
                        className="px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 font-mono text-xs text-white"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5 text-slate-400 font-semibold">
                      <span>Offset (ADJ g)</span>
                      <input
                        type="number"
                        step="0.01"
                        min="-10"
                        max="10"
                        value={cfgOffset}
                        onChange={(e) => setCfgOffset(e.target.value)}
                        className="px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 font-mono text-xs text-white"
                      />
                    </label>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[9.5px] text-slate-400 leading-tight">
                      + = more beans, − = fewer beans
                    </span>
                    <button
                      type="button"
                      disabled={!isReady || isBusy}
                      onClick={() => void handleSavePrecision()}
                      className="px-2.5 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-[10.5px] font-bold cursor-pointer disabled:opacity-40 shrink-0"
                    >
                      Apply
                    </button>
                  </div>
                </div>
              </div>

              {/* Auto-Connect, Reconnect & Auto-Cup Defaults */}
              <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-3">
                <div className="text-xs font-bold text-emerald-300 uppercase tracking-wider">
                  Auto-Connect, Reconnect &amp; Auto-Cup Defaults
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                  <label className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-900 border border-slate-800 cursor-pointer">
                    <span className="leading-snug">
                      <span className="block font-bold text-slate-100">Auto-Cup ON by Default</span>
                      <span className="block text-[10px] text-slate-400">Auto-tare on cup (MOD1)</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={effectivePrefs.autoCupDefaultOn}
                      onChange={(e) => updatePrefs({ autoCupDefaultOn: e.target.checked })}
                      className="accent-emerald-400 w-4 h-4 shrink-0 cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-900 border border-slate-800 cursor-pointer">
                    <span className="leading-snug">
                      <span className="block font-bold text-slate-100">Auto-Connect on Startup</span>
                      <span className="block text-[10px] text-slate-400">Pair saved MD1 on launch</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={effectivePrefs.autoConnectOnLaunch}
                      onChange={(e) => updatePrefs({ autoConnectOnLaunch: e.target.checked })}
                      className="accent-emerald-400 w-4 h-4 shrink-0 cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-900 border border-slate-800 cursor-pointer">
                    <span className="leading-snug">
                      <span className="block font-bold text-slate-100">Auto-Reconnect on Drop</span>
                      <span className="block text-[10px] text-slate-400">Recover after power loss</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={effectivePrefs.autoReconnect}
                      onChange={(e) => updatePrefs({ autoReconnect: e.target.checked })}
                      className="accent-emerald-400 w-4 h-4 shrink-0 cursor-pointer"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800 text-[11px]">
                  <div className="flex items-center gap-2">
                    <span className="text-slate-400 font-semibold">Retry Interval:</span>
                    <div className="flex items-center gap-1">
                      {RECONNECT_INTERVAL_OPTIONS.map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => updatePrefs({ reconnectIntervalSec: sec })}
                          className={`px-2 py-0.5 rounded-lg font-mono font-bold border cursor-pointer ${
                            effectivePrefs.reconnectIntervalSec === sec
                              ? "bg-emerald-500/20 border-emerald-400/70 text-emerald-200"
                              : "bg-slate-900 border-slate-700 text-slate-400 hover:text-white"
                          }`}
                        >
                          {sec}s
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-slate-400">
                      Remembered:{" "}
                      <code className="font-mono text-slate-200">
                        {effectivePrefs.preferredDeviceName || effectivePrefs.preferredDeviceId || "None"}
                      </code>
                    </span>
                    {effectivePrefs.preferredDeviceId && (
                      <button
                        type="button"
                        onClick={() =>
                          updatePrefs({ preferredDeviceId: null, preferredDeviceName: null })
                        }
                        className="px-2 py-0.5 rounded-lg bg-slate-900 hover:bg-rose-950/60 border border-slate-700 text-slate-300 hover:text-rose-200 text-[10.5px] font-semibold cursor-pointer"
                      >
                        Forget
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Hardware Parameters Card */}
              <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-amber-300 uppercase tracking-wider flex items-center gap-1.5">
                    <Sliders className="w-3.5 h-3.5" />
                    <span>MD1 Hardware Parameters</span>
                  </div>
                  <div className="text-[10px] text-slate-400 flex items-center gap-1">
                    <Volume2 className="w-3 h-3" />
                    <span>Updating parameters triggers the MD1 buzzer</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                  <label className="flex flex-col gap-1 text-[10px] text-slate-400 uppercase font-semibold">
                    <span>Brightness ({cfgBrightness}%)</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={cfgBrightness}
                      onChange={(e) => setCfgBrightness(Number(e.target.value))}
                      className="accent-amber-400"
                    />
                  </label>

                  <label className="flex flex-col gap-1 text-[10px] text-slate-400 uppercase font-semibold">
                    <span>Preset 1 (TG1 g)</span>
                    <input
                      type="number"
                      step="0.1"
                      value={cfgTg1}
                      onChange={(e) => setCfgTg1(e.target.value)}
                      className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 font-mono text-white"
                    />
                  </label>

                  <label className="flex flex-col gap-1 text-[10px] text-slate-400 uppercase font-semibold">
                    <span>Preset 2 (TG2 g)</span>
                    <input
                      type="number"
                      step="0.1"
                      value={cfgTg2}
                      onChange={(e) => setCfgTg2(e.target.value)}
                      className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 font-mono text-white"
                    />
                  </label>

                  <label className="flex flex-col gap-1 text-[10px] text-slate-400 uppercase font-semibold">
                    <span>Target Mode (TGM)</span>
                    <select
                      value={cfgTargetMode}
                      onChange={(e) => setCfgTargetMode(Number(e.target.value))}
                      className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                    >
                      <option value={1}>Preset 1 (TG1)</option>
                      <option value={2}>Preset 2 (TG2)</option>
                    </select>
                  </label>

                  <label className="flex flex-col gap-1 text-[10px] text-slate-400 uppercase font-semibold">
                    <span>Auto Screen-Off (0–600s)</span>
                    <input
                      type="number"
                      min="0"
                      max="600"
                      value={cfgOffSec}
                      onChange={(e) => setCfgOffSec(e.target.value)}
                      className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 font-mono text-white"
                    />
                  </label>

                  <label className="flex flex-col gap-1 text-[10px] text-slate-400 uppercase font-semibold">
                    <span>Buzzer (BUZ)</span>
                    <select
                      value={cfgBuzzer ? "1" : "0"}
                      onChange={(e) => setCfgBuzzer(e.target.value === "1")}
                      className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                    >
                      <option value="1">On</option>
                      <option value="0">Off</option>
                    </select>
                  </label>

                  <label className="flex flex-col gap-1 text-[10px] text-slate-400 uppercase font-semibold">
                    <span>FN Key Action (FNK)</span>
                    <select
                      value={cfgFnKey}
                      onChange={(e) => setCfgFnKey(Number(e.target.value))}
                      className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                    >
                      <option value={0}>0: No Action</option>
                      <option value={1}>1: Clear Hopper</option>
                      <option value={2}>2: Scale Calibration (KWN)</option>
                      <option value={3}>3: Auto Dose Calibration (ADC)</option>
                    </select>
                  </label>

                  <label className="flex flex-col gap-1 text-[10px] text-slate-400 uppercase font-semibold">
                    <span>Device Name (NAM)</span>
                    <input
                      type="text"
                      maxLength={20}
                      value={cfgDeviceName}
                      onChange={(e) => setCfgDeviceName(e.target.value)}
                      className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800">
                  <button
                    type="button"
                    disabled={!isReady || isBusy}
                    onClick={() => void handleSaveSettings()}
                    className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs cursor-pointer disabled:opacity-40"
                  >
                    Save Parameters
                  </button>
                  <button
                    type="button"
                    disabled={!isReady || isBusy}
                    onClick={() => void runCmd("refreshConfig")}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold text-xs cursor-pointer disabled:opacity-40"
                  >
                    Read Config (CFGS)
                  </button>
                </div>

                {/* Isolated Advanced Servo Direction row */}
                <div className="p-3 rounded-xl bg-slate-900/80 border border-rose-500/30 space-y-2">
                  <div className="text-[10.5px] font-bold text-rose-300 uppercase tracking-wider">
                    Advanced: Servo Direction (SER)
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={!isReady || isBusy}
                      onClick={() => void runCmd("setConfig", { servoReverse: false })}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 text-xs font-semibold cursor-pointer disabled:opacity-40"
                    >
                      Normal (SER0)
                    </button>
                    <button
                      type="button"
                      disabled={!isReady || isBusy}
                      onClick={() => void runCmd("setConfig", { servoReverse: true })}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-amber-500/50 text-amber-200 text-xs font-semibold cursor-pointer disabled:opacity-40"
                    >
                      Inverted — Factory Default (SER1)
                    </button>
                  </div>
                  <div className="text-[10px] text-slate-400">
                    SER is not read in CFGS; factory default is SER1. Only send if servo runs backwards.
                  </div>
                </div>
              </div>
            </div>
          )}
        </ScrollHintArea>
      </div>
    </div>
  );
};

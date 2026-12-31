import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  X,
  Play,
  Pause,
  Square,
  Scale,
  RefreshCw,
  Settings,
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
} from "lucide-react";
import { decaid } from "../services/decaidConnection.ts";
import {
  checkMadballPluginStatus,
  installMadballPluginFromGitHub,
  listMadballDevices,
  scanForMadballDevices,
  connectMadballDevice,
  disconnectMadballDevice,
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
  MadballSimulator,
  type MadballSnapshot,
  type MadballDeviceSummary,
  type MadballPluginInstallStatus,
  type MadballConfigUpdate,
  type MadballDosingMode,
  type MadballSessionAutoAction,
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
}

const DOSE_PRESETS = [15, 18, 19, 20, 22];
const TUBE_COUNT_PRESETS = [5, 10, 12, 14, 20];

export const MadballDoserModal: React.FC<MadballDoserModalProps> = ({
  isOpen,
  onClose,
  coffeeContext,
  onApplyToCoffee,
  onPluginInstalled,
}) => {
  const baseUrl = useMemo(() => decaid.getBaseUrl(), [isOpen]);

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

  const [targetDose, setTargetDose] = useState<number>(18.0);
  const [targetDoseStr, setTargetDoseStr] = useState<string>("18.0");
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
  const [showSettings, setShowSettings] = useState(false);

  const [session, setSession] = useState<SingleDoseSessionState>(() =>
    createSingleDoseSession(18.0, { dosingMode: "full_bag" })
  );
  const sessionRef = useRef<SingleDoseSessionState>(session);
  sessionRef.current = session;
  const snapshotRef = useRef<MadballSnapshot>(snapshot);
  snapshotRef.current = snapshot;
  const autoActionSeqRef = useRef(0);
  const simRef = useRef<MadballSimulator | null>(null);

  // Settings draft state
  const [cfgBrightness, setCfgBrightness] = useState(80);
  const [cfgSlowDown, setCfgSlowDown] = useState("1.5");
  const [cfgTg1, setCfgTg1] = useState("18.0");
  const [cfgTg2, setCfgTg2] = useState("20.0");
  const [cfgTargetMode, setCfgTargetMode] = useState<number>(1);
  const [cfgErrorDir, setCfgErrorDir] = useState<number>(0);
  const [cfgOffset, setCfgOffset] = useState("0.0");
  const [cfgOffSec, setCfgOffSec] = useState("120");
  const [cfgFnKey, setCfgFnKey] = useState(0);
  const [cfgBuzzer, setCfgBuzzer] = useState(true);
  const [cfgServoRev, setCfgServoRev] = useState(false);
  const [cfgDeviceName, setCfgDeviceName] = useState("Madball MD1");
  const [cfgCalibWeight, setCfgCalibWeight] = useState("100.0");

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
    setCfgServoRev(snap.servoReverse);
    setCfgDeviceName(snap.deviceName);
    setCfgCalibWeight(snap.calibrationWeight.toFixed(1));
  }, []);

  const handleIncomingSnapshot = useCallback((nextSnap: MadballSnapshot) => {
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
  }, []);

  // Reset session when modal opens
  useEffect(() => {
    if (!isOpen) return;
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
    setShowSettings(false);
  }, [
    isOpen,
    coffeeContext?.name,
    coffeeContext?.targetDoseGrams,
    coffeeContext?.existingPortions,
    coffeeContext?.isUndosedBag,
    coffeeContext?.defaultDosingMode,
    coffeeContext?.mode,
    coffeeContext?.bagTotalGrams,
  ]);

  // Escape to close
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  const refreshConnection = useCallback(async () => {
    const status = await checkMadballPluginStatus(baseUrl);
    setPluginStatus(status);
    if (!status.installed) {
      setDevices([]);
      setSelectedDeviceId(null);
      return;
    }
    const list = await listMadballDevices(baseUrl);
    setDevices(list);
    setSelectedDeviceId((prev) => {
      if (prev && list.some((d) => d.id === prev)) return prev;
      const connected = list.find((d) => d.state === "connected");
      return connected?.id || list[0]?.id || null;
    });
  }, [baseUrl]);

  useEffect(() => {
    if (!isOpen) return;
    void refreshConnection();
  }, [isOpen, refreshConnection]);

  const activeDevice = useMemo(
    () => devices.find((d) => d.id === selectedDeviceId) || null,
    [devices, selectedDeviceId]
  );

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
        handleIncomingSnapshot(snap);
      },
      (st) => {
        setWsConnected(st === "open");
      }
    );
    return () => unsub();
  }, [isOpen, isDemoMode, activeDevice?.id, activeDevice?.state, baseUrl, handleIncomingSnapshot]);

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
    if (showSettings) {
      syncSettingsDraft(snapshot);
    }
  }, [showSettings]); // eslint-disable-line react-hooks/exhaustive-deps

  const commitSession = useCallback((updater: (prev: SingleDoseSessionState) => SingleDoseSessionState) => {
    const next = updater(sessionRef.current);
    sessionRef.current = next;
    setSession(next);
  }, []);

  const updateTargetDose = (nextVal: number) => {
    const clamped = Math.max(0.5, Math.min(500, Math.round(nextVal * 10) / 10));
    setTargetDose(clamped);
    setTargetDoseStr(clamped.toFixed(1));
    commitSession((prev) => setSessionTargetDose(prev, clamped));
    if (isReady && snapshotRef.current.autoMode) {
      void runCmd("setConfig", { targetWeight1: clamped });
    }
  };

  const isLiveConnected = !isDemoMode && activeDevice?.state === "connected";
  const isReady = isDemoMode || isLiveConnected;

  const runCmd = async (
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
      if (commandId === "start") sim.start(Number(params.weight ?? targetDose));
      else if (commandId === "pause") sim.pause();
      else if (commandId === "resume") sim.resume();
      else if (commandId === "stop") sim.stop();
      else if (commandId === "tare") sim.tare();
      else if (commandId === "clear") sim.clear();
      else if (commandId === "setConfig") sim.updateConfig(params as MadballConfigUpdate);
      else if (commandId === "autoCalibrate") {
        setFeedback({ text: "Demo: Auto calibration complete." });
        return;
      }
      setFeedback({ text: `Demo: ${commandId}` });
      return;
    }

    if (!activeDevice) {
      setFeedback({ text: "Connect a Madball MD1 first.", isError: true });
      return;
    }

    setIsBusy(true);
    try {
      const res = await executeMadballCommand(baseUrl, activeDevice.id, commandId, params);
      if (!res.ok) {
        setFeedback({ text: res.error || `Command ${commandId} failed`, isError: true });
        return;
      }
      if (res.snapshot) {
        handleIncomingSnapshot(res.snapshot);
        if (commandId === "refreshConfig" || commandId === "setConfig") {
          syncSettingsDraft(res.snapshot);
        }
      }
      setFeedback({ text: `Sent ${res.command || commandId}` });
    } finally {
      setIsBusy(false);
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
      setFeedback({ text: `Installed madball-md1.reaplugin v${res.version || "1.0.0"}!` });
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
      await scanForMadballDevices(baseUrl);
      await refreshConnection();
      setFeedback({ text: "BLE scan complete." });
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
      await refreshConnection();
      setFeedback({ text: "Madball MD1 connected!" });
    } finally {
      setIsBusy(false);
    }
  };

  const handleDisconnect = async () => {
    if (isDemoMode) {
      setIsDemoMode(false);
      setSnapshot(createDefaultMadballSnapshot());
      return;
    }
    if (!activeDevice) return;
    setIsBusy(true);
    try {
      await disconnectMadballDevice(baseUrl, activeDevice.id);
      await refreshConnection();
      setFeedback({ text: "Disconnected." });
    } finally {
      setIsBusy(false);
    }
  };

  const handleToggleAutoMode = async () => {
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
      if (snapshotRef.current.autoMode) {
        await runCmd("setConfig", { autoMode: false });
      }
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
      if (snapshotRef.current.autoMode) {
        void runCmd("setConfig", { autoMode: false });
      }
      setCompletionBanner({
        kind: "single_complete",
        text: `Single dose ready: ${weight.toFixed(1)}g`,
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
    const payload: Record<string, unknown> = {
      brightness: cfgBrightness,
      targetMode: cfgTargetMode === 2 ? 2 : 1,
      errorDirection: cfgErrorDir === 1 ? 1 : 0,
      fnKeyFunction: cfgFnKey,
      buzzer: cfgBuzzer,
      servoReverse: cfgServoRev,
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
    if (isDemoMode && simRef.current) {
      simRef.current.updateConfig({ calibrationWeight: kwn });
      setFeedback({ text: `Demo: Scale calibrated with ${kwn.toFixed(1)}g (KWN).` });
      return;
    }
    await runCmd("setConfig", { calibrationWeight: kwn });
    setFeedback({ text: `Scale calibrated with ${kwn.toFixed(1)}g (KWN).` });
  };

  const handleCalibrateFeedrate = async () => {
    if (isDemoMode) {
      setFeedback({ text: "Demo: Feedrate auto-calibration (ADC) started." });
      return;
    }
    await runCmd("autoCalibrate");
    setFeedback({ text: "Feedrate auto-calibration (ADC) started." });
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
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-5 py-3 border-b border-slate-800 shrink-0">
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
                  "BLE precision single dosing & tube counter"
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center space-x-1.5 shrink-0">
            {isReady && (
              <button
                type="button"
                onClick={() => setShowSettings((v) => !v)}
                className={`px-2.5 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                  showSettings
                    ? "bg-amber-500/20 border-amber-400/70 text-amber-300"
                    : "bg-slate-800 border-slate-700 text-slate-300 hover:text-white"
                }`}
              >
                <Settings className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">MD1 Settings</span>
              </button>
            )}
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
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Connection Banner */}
          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center space-x-2.5 min-w-0">
              <Bluetooth
                className={`w-4 h-4 shrink-0 ${
                  isReady ? "text-emerald-400" : "text-slate-400"
                }`}
              />
              <div className="min-w-0">
                {isReady ? (
                  <>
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
                  </>
                ) : pluginStatus && !pluginStatus.installed ? (
                  <div className="text-xs text-amber-300 font-semibold">
                    Plugin <code className="font-mono">madball-md1.reaplugin</code> is not installed on Decaid yet.
                  </div>
                ) : (
                  <div className="text-xs text-slate-300">
                    {devices.length > 0
                      ? `${devices.length} Madball MD1 device(s) discovered via Decaid BLE.`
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

              {!isReady &&
                devices
                  .filter((d) => d.state !== "connected")
                  .map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleConnect(d.id)}
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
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

          {/* Main 2-column station */}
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
                    <div className="text-[9.5px] opacity-80 leading-tight">Single dose, Auto OFF</div>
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
                  onClick={() =>
                    void runCmd("setConfig", {
                      errorDirection: snapshot.errorDirection === 1 ? 0 : 1,
                    })
                  }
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
                  Tare (TAR) and calibration (KWN/ADC) only execute while the MD1 screen is on. Auto-Cup mode (MOD) is not saved to NVS across power cycles.
                </span>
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

          {/* Collapsible MD1 Parameters & Calibration */}
          {showSettings && isReady && (
            <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-700 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold text-amber-300 uppercase tracking-wider">
                  <Sliders className="w-3.5 h-3.5" />
                  <span>MD1 Hardware Parameters & Calibration</span>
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
                  <span>Slow-feed before target (0.1–6.0g)</span>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    max="6.0"
                    value={cfgSlowDown}
                    onChange={(e) => setCfgSlowDown(e.target.value)}
                    className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 font-mono text-white"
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
                  <span>Error Direction (EDR)</span>
                  <select
                    value={cfgErrorDir}
                    onChange={(e) => setCfgErrorDir(Number(e.target.value))}
                    className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                  >
                    <option value={0}>± Bidirectional (−0.1g tolerance, default)</option>
                    <option value={1}>+ Positive-only (≥ target)</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1 text-[10px] text-slate-400 uppercase font-semibold">
                  <span>Manual Offset (ADJ g)</span>
                  <input
                    type="number"
                    step="0.01"
                    value={cfgOffset}
                    onChange={(e) => setCfgOffset(e.target.value)}
                    className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 font-mono text-white"
                  />
                </label>

                <label className="flex flex-col gap-1 text-[10px] text-slate-400 uppercase font-semibold">
                  <span>Auto Off (0–600s)</span>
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
                  <span>FN Key (0–3)</span>
                  <input
                    type="number"
                    min="0"
                    max="3"
                    value={cfgFnKey}
                    onChange={(e) => setCfgFnKey(Number(e.target.value))}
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
                  <span>Servo Dir (SER)</span>
                  <select
                    value={cfgServoRev ? "1" : "0"}
                    onChange={(e) => setCfgServoRev(e.target.value === "1")}
                    className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                  >
                    <option value="0">Normal</option>
                    <option value="1">Reverse</option>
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
                  disabled={isBusy}
                  onClick={() => void handleSaveSettings()}
                  className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs cursor-pointer disabled:opacity-50"
                >
                  Save Parameters
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void runCmd("refreshConfig")}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold text-xs cursor-pointer disabled:opacity-50"
                >
                  Read CFGS
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-slate-800/80">
                <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-700/80 space-y-2">
                  <div className="text-[11px] font-bold text-slate-200 uppercase tracking-wider">
                    Scale Calibration (KWN)
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      step="0.1"
                      min="1"
                      max="1000"
                      value={cfgCalibWeight}
                      onChange={(e) => setCfgCalibWeight(e.target.value)}
                      aria-label="Calibration weight in grams"
                      className="w-24 px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 font-mono text-xs text-white"
                    />
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleCalibrateScale()}
                      className="flex-1 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-sky-500/50 text-sky-300 font-semibold text-xs cursor-pointer disabled:opacity-50"
                    >
                      Calibrate Scale (KWN)
                    </button>
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Place known weight on scale (screen must be on)
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-700/80 space-y-2 flex flex-col justify-between">
                  <div className="text-[11px] font-bold text-slate-200 uppercase tracking-wider">
                    Bean Feedrate Calibration (ADC)
                  </div>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleCalibrateFeedrate()}
                    className="w-full px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-amber-500/50 text-amber-300 font-semibold text-xs cursor-pointer disabled:opacity-50"
                  >
                    Calibrate Feedrate (ADC)
                  </button>
                  <div className="text-[10px] text-slate-400">
                    Calibrates motor feedrate for current beans (screen must be on)
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

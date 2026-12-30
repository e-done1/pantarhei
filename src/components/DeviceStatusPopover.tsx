import React, { useEffect, useState } from "react";
import {
  Wifi,
  WifiOff,
  Scale,
  Sun,
  Moon,
  RefreshCw,
  Settings,
  LogOut,
  PlayCircle,
  AlertTriangle,
  X,
  Battery,
  Coffee,
} from "lucide-react";
import {
  decaid,
  exitDecaidSkin,
  type DecaidConnectionManagerStatus,
} from "../services/decaidConnection.ts";
import {
  checkMadballPluginStatus,
  listMadballDevices,
  type MadballDeviceSummary,
} from "../services/madballDoser.ts";
import type {
  DE1MachineInfo,
  MachineConnectionStatus,
  PairedScaleInfo,
  ScaleConnectionStatus,
} from "../types/device.ts";
import type { AppTheme } from "../utils/themePalette.ts";

interface DeviceStatusPopoverProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenConnectionSettings: () => void;
  onOpenMadballDoser?: () => void;
  showMadballDoser?: boolean;
  theme?: AppTheme;
  onToggleTheme?: () => void;
}

export const DeviceStatusPopover: React.FC<DeviceStatusPopoverProps> = ({
  isOpen,
  onClose,
  onOpenConnectionSettings,
  onOpenMadballDoser,
  showMadballDoser = false,
  theme = "dark",
  onToggleTheme,
}) => {
  const [machineStatus, setMachineStatus] = useState<MachineConnectionStatus>(() =>
    decaid.getMachineStatus()
  );
  const [gatewayReachable, setGatewayReachable] = useState<boolean>(() =>
    decaid.isGatewayReachable()
  );
  const [machineInfo, setMachineInfo] = useState<DE1MachineInfo>(() =>
    decaid.getMachineInfo()
  );
  const [scaleStatus, setScaleStatus] = useState<ScaleConnectionStatus>(() =>
    decaid.getScaleStatus()
  );
  const [pairedScale, setPairedScale] = useState<PairedScaleInfo | null>(() =>
    decaid.getPairedScale()
  );
  const [preferredScaleId, setPreferredScaleId] = useState<string | null>(() =>
    decaid.getPreferredScaleId()
  );
  const [knownScaleName, setKnownScaleName] = useState<string | null>(() =>
    decaid.getKnownScaleName()
  );
  const [isReconnectingScale, setIsReconnectingScale] = useState<boolean>(() =>
    decaid.isReconnectingScale()
  );
  const [cmStatus, setCmStatus] = useState<DecaidConnectionManagerStatus | null>(() =>
    decaid.getConnectionManagerStatus()
  );
  const [isConnectingAction, setIsConnectingAction] = useState(false);
  const [md1Devices, setMd1Devices] = useState<MadballDeviceSummary[]>([]);
  const [md1PluginInstalled, setMd1PluginInstalled] = useState<boolean | null>(null);

  useEffect(() => {
    if (!isOpen || !showMadballDoser) return;
    let cancelled = false;
    const baseUrl = decaid.getBaseUrl();
    void (async () => {
      const pStatus = await checkMadballPluginStatus(baseUrl);
      if (cancelled) return;
      setMd1PluginInstalled(pStatus.installed);
      if (pStatus.installed) {
        const list = await listMadballDevices(baseUrl);
        if (!cancelled) setMd1Devices(list);
      } else {
        setMd1Devices([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOpen, showMadballDoser]);

  useEffect(() => {
    const sync = () => {
      setMachineStatus(decaid.getMachineStatus());
      setGatewayReachable(decaid.isGatewayReachable());
      setMachineInfo({ ...decaid.getMachineInfo() });
      setScaleStatus(decaid.getScaleStatus());
      setPairedScale(decaid.getPairedScale() ? { ...decaid.getPairedScale()! } : null);
      setPreferredScaleId(decaid.getPreferredScaleId());
      setKnownScaleName(decaid.getKnownScaleName());
      setIsReconnectingScale(decaid.isReconnectingScale());
      setCmStatus(decaid.getConnectionManagerStatus());
    };
    sync();
    return decaid.addDeviceListener(sync);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isLive = machineStatus === "connected";
  const isSim = machineStatus === "simulator";
  const isConnectedOrSim = isLive || isSim;
  const isSleeping = machineInfo.state === "sleeping" || machineInfo.state === "sleep";

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Decaid Hardware Status"
        className="absolute top-14 right-3 w-[360px] max-w-[calc(100vw-24px)] rounded-2xl bg-slate-900 border border-slate-700/90 shadow-2xl p-4 space-y-3 text-slate-100 select-none animate-in fade-in slide-in-from-top-2 duration-150"
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-2 border-b border-slate-800">
          <div className="flex items-center space-x-2">
            {isLive ? (
              <Wifi className="w-4 h-4 text-emerald-400" />
            ) : isSim ? (
              <PlayCircle className="w-4 h-4 text-sky-400" />
            ) : (
              <WifiOff className="w-4 h-4 text-amber-400" />
            )}
            <div>
              <div className="text-xs font-bold text-white">Decaid Hardware Status</div>
              <div className="text-[10px] font-mono text-slate-400">
                {decaid.getHost()}:{decaid.getPort()} ·{" "}
                {isLive
                  ? "Connected"
                  : isSim
                  ? "Simulator Demo"
                  : gatewayReachable
                  ? "Gateway Online · Waiting for DE1"
                  : machineStatus === "connecting"
                  ? "Connecting..."
                  : "Gateway Unreachable"}
              </div>
            </div>
          </div>
          <div className="flex items-center space-x-1">
            {onToggleTheme && (
              <button
                type="button"
                onClick={onToggleTheme}
                aria-label={theme === "dark" ? "Switch to Light Theme" : "Switch to Dark Theme"}
                title={theme === "dark" ? "Switch to Light Theme" : "Switch to Dark Theme"}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                {theme === "dark" ? (
                  <Sun className="w-4 h-4 text-amber-400" />
                ) : (
                  <Moon className="w-4 h-4 text-indigo-400" />
                )}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close hardware status"
              className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Decaid ConnectionManager Ambiguity / Error Banner */}
        {cmStatus?.error && (
          <div className="p-2.5 rounded-xl bg-rose-950/40 border border-rose-500/50 text-xs space-y-1">
            <div className="flex items-center space-x-1.5 font-bold text-rose-300">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>{cmStatus.error.message || "Device connection error"}</span>
            </div>
            {cmStatus.error.suggestion && (
              <div className="text-[11px] text-rose-200/80">{cmStatus.error.suggestion}</div>
            )}
          </div>
        )}

        {cmStatus?.pendingAmbiguity === "machinePicker" && cmStatus.foundMachines.length > 0 && (
          <div className="p-2.5 rounded-xl bg-amber-950/30 border border-amber-500/50 space-y-1.5">
            <div className="text-[11px] font-bold text-amber-300">
              Multiple DE1 machines found — pick one:
            </div>
            <div className="space-y-1">
              {cmStatus.foundMachines.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  disabled={isConnectingAction}
                  onClick={async () => {
                    setIsConnectingAction(true);
                    try {
                      await decaid.connectMachineDevice(m.id);
                    } finally {
                      setIsConnectingAction(false);
                    }
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-left flex items-center justify-between text-xs cursor-pointer"
                >
                  <span className="font-semibold text-white truncate">{m.name || m.id}</span>
                  <span className="text-[10px] font-mono text-amber-300">Connect</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {cmStatus?.pendingAmbiguity === "scalePicker" && cmStatus.foundScales.length > 0 && (
          <div className="p-2.5 rounded-xl bg-sky-950/30 border border-sky-500/50 space-y-1.5">
            <div className="text-[11px] font-bold text-sky-300">
              Multiple scales found — pick one:
            </div>
            <div className="space-y-1">
              {cmStatus.foundScales.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  disabled={isConnectingAction}
                  onClick={async () => {
                    setIsConnectingAction(true);
                    try {
                      await decaid.pairScale({
                        id: s.id,
                        name: s.name || "Bluetooth Scale",
                        model: "other",
                        address: s.id,
                        rssi: -60,
                      });
                    } finally {
                      setIsConnectingAction(false);
                    }
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-left flex items-center justify-between text-xs cursor-pointer"
                >
                  <span className="font-semibold text-white truncate">{s.name || s.id}</span>
                  <span className="text-[10px] font-mono text-sky-300">Select</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* DE1 Machine Card */}
        <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-1.5">
              <Coffee className="w-3.5 h-3.5 text-amber-400" />
              <span className="text-xs font-bold text-white">
                {isConnectedOrSim ? machineInfo.model || "Decent DE1" : "Espresso Machine"}
              </span>
            </div>
            <span
              className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full ${
                isLive
                  ? "bg-emerald-500/20 text-emerald-300"
                  : isSim
                  ? "bg-sky-500/20 text-sky-300"
                  : "bg-slate-800 text-slate-400"
              }`}
            >
              {isConnectedOrSim ? String(machineInfo.state).toUpperCase() : "OFFLINE"}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 text-[11px] font-mono">
            <div>
              <div className="text-[9.5px] text-slate-400 uppercase">Group</div>
              <div className="text-white font-semibold">
                {isConnectedOrSim ? `${machineInfo.headTemp.toFixed(1)}°C` : "—"}
              </div>
            </div>
            <div>
              <div className="text-[9.5px] text-slate-400 uppercase">Steam</div>
              <div className="text-white font-semibold">
                {isConnectedOrSim ? `${machineInfo.steamTemp.toFixed(0)}°C` : "—"}
              </div>
            </div>
            <div>
              <div className="text-[9.5px] text-slate-400 uppercase">Serial</div>
              <div className="text-amber-300 font-semibold truncate">
                {isLive && machineInfo.serialNumber ? machineInfo.serialNumber : isSim ? "SIM-DE1" : "—"}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between pt-1 border-t border-slate-800/80 gap-2">
            {isConnectedOrSim ? (
              <button
                type="button"
                onClick={() => (isSleeping ? decaid.wakeMachine() : decaid.sleepMachine())}
                className="flex-1 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white flex items-center justify-center space-x-1.5 cursor-pointer"
              >
                {isSleeping ? (
                  <>
                    <Sun className="w-3.5 h-3.5 text-amber-400" />
                    <span>Wake DE1</span>
                  </>
                ) : (
                  <>
                    <Moon className="w-3.5 h-3.5 text-sky-300" />
                    <span>Sleep DE1</span>
                  </>
                )}
              </button>
            ) : (
              <button
                type="button"
                disabled={isConnectingAction}
                onClick={async () => {
                  setIsConnectingAction(true);
                  try {
                    await decaid.connectLiveMachine();
                  } finally {
                    setIsConnectingAction(false);
                  }
                }}
                className="flex-1 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center justify-center space-x-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isConnectingAction ? "animate-spin" : ""}`} />
                <span>Reconnect Gateway</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (isSim) {
                  void decaid.connectLiveMachine();
                } else {
                  decaid.enableSimulatorMode();
                }
              }}
              className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                isSim
                  ? "bg-emerald-600/20 hover:bg-emerald-600/30 border-emerald-500/50 text-emerald-300"
                  : "bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-300 hover:text-white"
              }`}
            >
              {isSim ? "Exit Demo" : "Demo Mode"}
            </button>
          </div>
        </div>

        {/* Scale Card */}
        <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-1.5 min-w-0">
              <Scale className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span className="text-xs font-bold text-white truncate">
                {pairedScale?.name || knownScaleName || "Bluetooth Scale"}
              </span>
            </div>
            {pairedScale && scaleStatus === "connected" ? (
              <span className="text-[10px] font-mono text-emerald-400 flex items-center space-x-1 shrink-0">
                <Battery className="w-3.5 h-3.5" />
                <span>{pairedScale.batteryPercentage}% · {pairedScale.weightGrams.toFixed(1)}g</span>
              </span>
            ) : (
              <span className="text-[10px] font-mono text-slate-400 shrink-0">
                {isReconnectingScale ? "RECONNECTING..." : "DISCONNECTED"}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {pairedScale && scaleStatus === "connected" ? (
              <button
                type="button"
                onClick={() => decaid.tareScale()}
                className="flex-1 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
              >
                Tare (0.0g)
              </button>
            ) : isLive && preferredScaleId ? (
              <button
                type="button"
                disabled={isReconnectingScale}
                onClick={() => void decaid.reconnectPreferredScale({ triggerScan: true })}
                className="flex-1 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold flex items-center justify-center space-x-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isReconnectingScale ? "animate-spin" : ""}`} />
                <span>Reconnect Scale</span>
              </button>
            ) : (
              <div className="text-[11px] text-slate-400">
                {isSim ? "Simulator scale inactive — tare available in live mode." : "Turn on scale to auto-connect via Decaid."}
              </div>
            )}
          </div>
        </div>

        {/* Madball MD1 Single Doser Card */}
        {showMadballDoser && onOpenMadballDoser && (
          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-1.5 min-w-0">
                <Scale className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span className="text-xs font-bold text-white truncate">
                  {md1Devices[0]?.name || "Madball MD1 Single Doser"}
                </span>
              </div>
              <span
                className={`text-[10px] font-mono shrink-0 ${
                  md1Devices.some((d) => d.state === "connected")
                    ? "text-emerald-400 font-bold"
                    : md1Devices.length > 0
                    ? "text-amber-300"
                    : "text-slate-400"
                }`}
              >
                {md1Devices.some((d) => d.state === "connected")
                  ? "CONNECTED"
                  : md1Devices.length > 0
                  ? "DISCOVERED"
                  : md1PluginInstalled === false
                  ? "PLUGIN NOT INSTALLED"
                  : "STANDBY"}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenMadballDoser();
              }}
              className="w-full py-1.5 rounded-lg bg-cyan-600/20 hover:bg-cyan-600/30 border border-cyan-500/50 text-cyan-200 text-xs font-bold cursor-pointer"
            >
              Open MD1 Station
            </button>
          </div>
        )}

        {/* Footer Links */}
        <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenConnectionSettings();
            }}
            className="flex-1 py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white flex items-center justify-center space-x-1.5 cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5 text-amber-400" />
            <span>Connection Settings</span>
          </button>

          <button
            type="button"
            onClick={() => exitDecaidSkin()}
            className="py-2 px-3 rounded-xl bg-rose-950/50 hover:bg-rose-900/50 border border-rose-800/60 text-xs font-semibold text-rose-200 flex items-center justify-center space-x-1.5 cursor-pointer"
            title="Exit skin back to Decaid dashboard"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Exit to Decaid</span>
          </button>
        </div>
      </div>
    </div>
  );
};

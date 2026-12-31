import React, { useEffect, useState } from "react";
import QRCode from "qrcode";
import {
  Smartphone,
  Coffee,
  Pencil,
  Plus,
  CheckCircle2,
  Flame,
  ArrowUpRight,
} from "lucide-react";
import type { MachineSnapshot } from "../services/telemetrySimulator.ts";
import { decaid } from "../services/decaidConnection.ts";
import { buildShotCardShareUrl } from "../services/shotCardShare.ts";
import { loadChannelSensitivity, loadGraphVisibility } from "../utils/graphAnalytics.ts";
import type { AppTheme } from "../utils/themePalette.ts";
import type { PantaBean } from "../types/bean.ts";
import type { PngCardConfig } from "../types/pngCardConfig.ts";
import {
  formatPresetRatio,
  type PresetSlotIndex,
  type SimplicityPreset,
  type SimplicityPresetSlots,
} from "../types/presets.ts";

export interface SimplicityMainPaneProps {
  machine: MachineSnapshot;
  isWarmingUp?: boolean;
  presets: SimplicityPresetSlots;
  activePresetSlot: PresetSlotIndex | null;
  onActivatePreset: (preset: SimplicityPreset) => void;
  onEditPreset: (slotIndex: PresetSlotIndex) => void;
  lastShotSummary?: {
    id?: string;
    extractionTime: number;
    yieldGrams: number;
    peakPressure: number;
    eyPercentage?: number;
    dose?: number;
    avgFlow?: number;
  };
  lastShotBean?: PantaBean;
  lastShotProfileTitle?: string;
  onOpenSummaryModal?: () => void;
  activeBeanName?: string;
  activeProfileTitle?: string;
  activeDose?: number;
  activeTargetYield?: number;
  theme?: AppTheme;
  pngConfig?: PngCardConfig;
  baristaName?: string | null;
  baristaAvatarPresetId?: number | null;
  customerName?: string | null;
}

export const SimplicityMainPane: React.FC<SimplicityMainPaneProps> = ({
  machine,
  isWarmingUp = false,
  presets,
  activePresetSlot,
  onActivatePreset,
  onEditPreset,
  lastShotSummary,
  lastShotBean,
  lastShotProfileTitle,
  onOpenSummaryModal,
  activeBeanName,
  activeProfileTitle,
  activeDose,
  activeTargetYield,
  theme = "dark",
  pngConfig,
  baristaName,
  baristaAvatarPresetId,
  customerName,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [gatewayLocalIp, setGatewayLocalIp] = useState<string>(() => decaid.getGatewayLocalIp());

  useEffect(() => {
    setGatewayLocalIp(decaid.getGatewayLocalIp());
    return decaid.addDeviceListener(() => {
      setGatewayLocalIp(decaid.getGatewayLocalIp());
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    const generateQRCode = async () => {
      try {
        const port =
          window.location.port ||
          (window.location.protocol === "https:" ? "443" : window.location.protocol === "http:" ? "80" : "3000");
        const qrData = buildShotCardShareUrl({
          hostIp: gatewayLocalIp,
          protocol: window.location.protocol,
          fallbackHostname: window.location.hostname,
          webPort: port,
          gatewayPort: decaid.getPort(),
          shotId: lastShotSummary?.id || decaid.getLatestShotId(),
          visibility: loadGraphVisibility(),
          channelSensitivity: loadChannelSensitivity(),
          theme,
          pngConfig,
          baristaName: baristaName || undefined,
          baristaAvatarPresetId: baristaAvatarPresetId ?? undefined,
          customerName: customerName || undefined,
        });
        const url = await QRCode.toDataURL(qrData, {
          margin: 1,
          width: 112,
          color: { dark: "#000000", light: "#ffffff" },
        });
        if (!cancelled) {
          setQrDataUrl(url);
        }
      } catch (error) {
        console.error("Failed to generate QR code:", error);
      }
    };

    generateQRCode();
    return () => {
      cancelled = true;
    };
  }, [lastShotSummary?.extractionTime, lastShotSummary?.yieldGrams, lastShotSummary?.id, gatewayLocalIp, theme, pngConfig, baristaName, baristaAvatarPresetId, customerName]);

  const isTempReady =
    !isWarmingUp &&
    machine.activity?.kind !== "sleeping" &&
    machine.activity?.kind !== "heaterOff" &&
    machine.activity?.kind !== "needsWater" &&
    machine.activity?.kind !== "error";

  return (
    <div className="w-full h-full flex flex-col justify-between rounded-2xl bg-slate-950/95 border border-slate-800/90 shadow-2xl p-3 lg:p-5 pb-14 overflow-hidden select-none">
      {/* Saab-Inspired Calm Top Bar: Scannable QR Code + Minimal Status */}
      <div className="pb-3 border-b border-slate-800/80 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center space-x-3 min-w-0">
          <div className="flex flex-col items-center shrink-0">
            <div
              onClick={lastShotSummary ? onOpenSummaryModal : undefined}
              className={`w-16 h-16 lg:w-20 lg:h-20 bg-white p-1 rounded-2xl shadow-lg border border-white/20 flex items-center justify-center ${
                lastShotSummary && onOpenSummaryModal ? "cursor-pointer hover:scale-105 transition-transform" : ""
              }`}
              title={lastShotSummary ? "Scan QR or tap to inspect shot card" : "Scan QR with phone to open cockpit"}
            >
              {qrDataUrl ? (
                <img src={qrDataUrl} alt="Scan QR" className="w-full h-full block" />
              ) : (
                <span className="text-[9px] text-slate-500 font-mono">QR</span>
              )}
            </div>
            <span className="text-[9px] font-mono text-emerald-400/90 mt-1 flex items-center space-x-1 font-bold">
              <Smartphone className="w-2.5 h-2.5" />
              <span>Scan QR</span>
            </span>
          </div>

          <div className="min-w-0">
            {lastShotSummary ? (
              <>
                <div className="text-xs font-bold uppercase tracking-wider text-emerald-400/90">
                  Previous Shot
                </div>
                <div className="text-sm lg:text-base font-bold text-slate-100 truncate mt-0.5">
                  {lastShotBean?.name || "Espresso"}{" "}
                  {lastShotProfileTitle ? (
                    <span className="text-slate-400 font-normal">· {lastShotProfileTitle}</span>
                  ) : null}
                </div>
                <div className="text-xs font-mono text-slate-400 mt-0.5">
                  {lastShotSummary.extractionTime.toFixed(1)}s ·{" "}
                  <span className="text-amber-300 font-semibold">
                    {lastShotSummary.yieldGrams.toFixed(1)}g
                  </span>{" "}
                  · {lastShotSummary.peakPressure.toFixed(1)}b
                </div>
              </>
            ) : (
              <>
                <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Simplicity Cockpit
                </div>
                <div className="text-sm lg:text-base font-bold text-slate-100 truncate mt-0.5">
                  {activeBeanName || "Select a Preset"}{" "}
                  {activeProfileTitle ? (
                    <span className="text-slate-400 font-normal">· {activeProfileTitle}</span>
                  ) : null}
                </div>
                {activeDose !== undefined && activeTargetYield !== undefined && (
                  <div className="text-xs font-mono text-slate-400 mt-0.5">
                    Recipe: {activeDose.toFixed(1)}g → {activeTargetYield.toFixed(1)}g
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* Calm Right Temp & Inspect Status */}
        <div className="flex items-center space-x-2 shrink-0">
          <div
            className={`px-3 py-1.5 rounded-xl border text-xs font-mono font-bold flex items-center space-x-1.5 ${
              isTempReady
                ? "bg-slate-900 border-emerald-500/40 text-emerald-300"
                : "bg-amber-950/50 border-amber-500/50 text-amber-300"
            }`}
          >
            {isTempReady ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            ) : (
              <Flame className="w-3.5 h-3.5 text-amber-400 animate-pulse shrink-0" />
            )}
            <span>{machine.groupTemperature.toFixed(1)}°C</span>
          </div>

          {lastShotSummary && onOpenSummaryModal && (
            <button
              type="button"
              onClick={onOpenSummaryModal}
              className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white text-xs font-semibold flex items-center space-x-1 cursor-pointer transition-colors"
              title="Open detailed post-shot summary"
            >
              <span>Shot Card</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Center/Bottom 2x2 Big Preset Grid */}
      <div className="flex-1 min-h-0 pt-3 grid grid-cols-2 grid-rows-2 gap-3 lg:gap-5">
        {([0, 1, 2, 3] as PresetSlotIndex[]).map((slotIndex) => {
          const preset = presets[slotIndex];
          const isActive = activePresetSlot === slotIndex;

          return (
            <div key={slotIndex} className="flex flex-col min-h-0">
              {/* Customizable Preset Name ABOVE Button */}
              <div className="flex items-center justify-between px-1 mb-1 shrink-0">
                <span className="text-xs sm:text-sm font-bold tracking-wide text-slate-200 truncate">
                  {preset ? preset.name : `Preset ${slotIndex + 1}`}
                </span>
                {isActive && preset && (
                  <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/50 text-emerald-300 font-bold shrink-0">
                    Active
                  </span>
                )}
              </div>

              {/* Big Preset Action Button */}
              <button
                type="button"
                onClick={() => (preset ? onActivatePreset(preset) : onEditPreset(slotIndex))}
                className={`flex-1 w-full min-h-0 rounded-2xl p-3 lg:p-4 flex flex-col items-center transition-all cursor-pointer active:scale-[0.99] ${
                  preset
                    ? isActive
                      ? "bg-slate-900/95 border-2 border-amber-400/80 shadow-[0_0_20px_rgba(251,191,36,0.12)] justify-between"
                      : "bg-slate-900/80 hover:bg-slate-800/85 border border-slate-700/80 hover:border-slate-500 justify-between"
                    : "bg-slate-900/35 hover:bg-slate-900/60 border-2 border-dashed border-slate-700/80 hover:border-slate-500 justify-center"
                }`}
              >
                {preset ? (
                  <>
                    <div className="flex items-center space-x-1.5 max-w-full">
                      <Coffee className="w-4 h-4 text-amber-400 shrink-0" />
                      <span className="text-sm sm:text-base font-bold text-white truncate">
                        {preset.beanName || "Current Coffee"}
                      </span>
                      {preset.beanRoaster && (
                        <span className="hidden sm:inline text-xs text-slate-400 truncate">
                          ({preset.beanRoaster})
                        </span>
                      )}
                    </div>

                    <span className="px-2.5 py-0.5 rounded-lg bg-slate-950/90 border border-slate-700/80 text-xs font-semibold text-cyan-300 truncate max-w-full">
                      {preset.profileTitle || "Default Profile"}
                    </span>

                    <div className="flex items-baseline space-x-2 font-mono">
                      <span className="text-base sm:text-lg font-extrabold text-amber-300">
                        {preset.dose.toFixed(1)}g → {preset.output.toFixed(1)}g
                      </span>
                      <span className="text-xs text-slate-400 font-semibold">
                        ({formatPresetRatio(preset.dose, preset.output)})
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="flex flex-col items-center space-y-1 text-slate-400">
                    <Plus className="w-6 h-6 text-slate-500" />
                    <span className="text-xs sm:text-sm font-semibold">Configure Preset</span>
                  </div>
                )}
              </button>

              {/* Edit Button BELOW Big Preset Button */}
              <button
                type="button"
                onClick={() => onEditPreset(slotIndex)}
                className="mt-1.5 self-center px-3 py-1 rounded-lg bg-slate-900/80 hover:bg-slate-800 border border-slate-800 hover:border-slate-600 text-slate-400 hover:text-slate-200 text-[11px] font-semibold flex items-center space-x-1.5 cursor-pointer transition-colors shrink-0"
              >
                <Pencil className="w-3 h-3" />
                <span>{preset ? "Edit Preset" : "Set Preset"}</span>
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};

import React, { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import {
  X,
  Plus,
  QrCode,
  Smartphone,
  Settings,
  CheckCircle2,
  Lock,
  UserPlus,
  Coffee,
} from "lucide-react";
import {
  sortBaristasByFrequency,
  verifyBaristaPin,
  type BaristaAccount,
} from "../types/barista.ts";
import type { CustomerProfile } from "../types/customer.ts";
import { BaristaAvatarBadge } from "./BaristaAvatarBadge.tsx";
import { DeviceLinkCodeModal, type DeviceLinkTarget } from "./DeviceLinkCodeModal.tsx";
import { decaid } from "../services/decaidConnection.ts";
import { buildCompanionShareUrl, ensureCompanionSession } from "../services/companionBridge.ts";

interface BaristaSwitcherModalProps {
  isOpen: boolean;
  baristas: BaristaAccount[];
  customers?: CustomerProfile[];
  activeBaristaId: string | null;
  isMachineBusy?: boolean;
  onClose: () => void;
  onSelectBarista: (baristaId: string) => void;
  onOpenAddBarista: () => void;
  onOpenEditBarista: (barista: BaristaAccount) => void;
  onOpenScanQr: () => void;
  onOpenManageInSettings: () => void;
}

export const BaristaSwitcherModal: React.FC<BaristaSwitcherModalProps> = ({
  isOpen,
  baristas,
  customers = [],
  activeBaristaId,
  isMachineBusy = false,
  onClose,
  onSelectBarista,
  onOpenAddBarista,
  onOpenEditBarista,
  onOpenScanQr,
  onOpenManageInSettings,
}) => {
  const [showCompanionQr, setShowCompanionQr] = useState(false);
  const [companionQrUrl, setCompanionQrUrl] = useState("");
  const [pinTarget, setPinTarget] = useState<BaristaAccount | null>(null);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);
  const [linkTarget, setLinkTarget] = useState<DeviceLinkTarget | null>(null);

  const sortedBaristas = useMemo(() => sortBaristasByFrequency(baristas), [baristas]);
  const topFive = sortedBaristas.slice(0, 5);
  const remaining = sortedBaristas.slice(5);

  useEffect(() => {
    if (!isOpen) return;
    setPinTarget(null);
    setPinInput("");
    setPinError(null);
    let cancelled = false;

    const loadQr = async () => {
      try {
        const session = await ensureCompanionSession();
        const url = buildCompanionShareUrl({
          hostIp:
            decaid.getGatewayLocalIp() ||
            (typeof window !== "undefined" ? window.location.hostname : "localhost"),
          protocol: typeof window !== "undefined" ? window.location.protocol : "http:",
          fallbackHostname:
            typeof window !== "undefined" ? window.location.hostname : "localhost",
          webPort: typeof window !== "undefined" ? window.location.port : "27828",
          basePath: typeof window !== "undefined" ? window.location.pathname : "/",
          gatewayPort: decaid.getPort(),
          mode: "barista",
          nonce: session.nonce,
        });
        const dataUrl = await QRCode.toDataURL(url, {
          margin: 2,
          width: 360,
          errorCorrectionLevel: "L",
          color: { dark: "#000000", light: "#ffffff" },
        });
        if (!cancelled) setCompanionQrUrl(dataUrl);
      } catch {}
    };
    void loadQr();
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleCardClick = (barista: BaristaAccount) => {
    if (isMachineBusy) return;
    if (barista.pinHash && barista.id !== activeBaristaId) {
      setPinTarget(barista);
      setPinInput("");
      setPinError(null);
      return;
    }
    onSelectBarista(barista.id);
    onClose();
  };

  const handlePinConfirm = () => {
    if (!pinTarget) return;
    if (!verifyBaristaPin(pinInput, pinTarget.pinHash)) {
      setPinError("Incorrect 4-digit PIN.");
      return;
    }
    onSelectBarista(pinTarget.id);
    setPinTarget(null);
    onClose();
  };

  const renderBaristaRow = (b: BaristaAccount) => {
    const isActive = b.id === activeBaristaId;
    return (
      <div
        key={b.id}
        className={`p-2.5 rounded-2xl border flex items-center justify-between gap-2 transition-all ${
          isActive
            ? "bg-amber-500/15 border-amber-400/80 shadow"
            : "bg-decent-card border-decent-border hover:border-slate-500"
        }`}
      >
        <button
          type="button"
          disabled={isMachineBusy}
          onClick={() => handleCardClick(b)}
          className="flex-1 min-w-0 flex items-center space-x-3 text-left cursor-pointer disabled:opacity-50"
        >
          <BaristaAvatarBadge
            name={b.name}
            initials={b.initials}
            avatar={b.avatar}
            accentColor={b.accentColor}
            isAdmin={b.isAdmin}
            sizePx={42}
          />
          <div className="min-w-0">
            <div className="flex items-center space-x-1.5">
              <span className="text-sm font-bold text-white truncate">{b.name}</span>
              {b.pinHash && <Lock className="w-3 h-3 text-amber-300 shrink-0" />}
              {isActive && (
                <span className="text-[9px] font-mono font-bold uppercase px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                  Active
                </span>
              )}
            </div>
            <div className="text-[11px] text-decent-muted truncate flex items-center space-x-1.5">
              <span>{b.preferences.theme === "light" ? "Light" : "Dark"}</span>
              <span>·</span>
              <span>{b.preferences.isSimplicityMode ? "Simplicity" : "Advanced"}</span>
              {b.defaults.defaultProfileTitle && (
                <>
                  <span>·</span>
                  <span className="text-amber-300 truncate">{b.defaults.defaultProfileTitle}</span>
                </>
              )}
            </div>
          </div>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              const linkedCust = b.personId
                ? customers.find((c) => c.personId === b.personId)
                : undefined;
              setLinkTarget({
                role: linkedCust ? "both" : "barista",
                entityId: b.id,
                baristaId: b.id,
                ...(linkedCust ? { customerId: linkedCust.id } : {}),
                ...(b.personId ? { personId: b.personId } : {}),
                name: b.name,
                qrToken: b.qrToken,
              });
            }}
            title="Generate one-time 6-digit code & QR to link phone APK or browser"
            className="px-2 py-1.5 rounded-xl bg-cyan-950/60 hover:bg-cyan-900/70 border border-cyan-500/40 text-[11px] font-semibold text-cyan-200 inline-flex items-center gap-1 cursor-pointer"
          >
            <Smartphone className="w-3 h-3" />
            <span>Link Phone</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenEditBarista(b);
            }}
            className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-slate-200 cursor-pointer"
          >
            Edit
          </button>
        </div>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 select-none"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md max-h-[88vh] flex flex-col rounded-3xl bg-decent-surface border border-decent-border shadow-2xl p-5 space-y-3">
        {/* Header with Top Action Icons */}
        <div className="flex items-center justify-between border-b border-decent-border/60 pb-3 shrink-0">
          <div>
            <h2 className="text-base font-bold text-white">Baristas</h2>
            <p className="text-[11px] text-decent-muted">
              {baristas.length === 0
                ? "Add a barista or scan via phone companion"
                : "Top 5 frequent baristas shown first"}
            </p>
          </div>
          <div className="flex items-center space-x-1.5">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAddBarista();
              }}
              title="Add Barista"
              aria-label="Add Barista"
              className="p-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setShowCompanionQr((v) => !v)}
              title="Mobile Companion Registration QR"
              className={`p-2 rounded-xl border cursor-pointer ${
                showCompanionQr
                  ? "bg-sky-500/20 border-sky-400 text-sky-300"
                  : "bg-slate-800 border-slate-700 text-slate-300 hover:text-white"
              }`}
            >
              <Smartphone className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenScanQr();
              }}
              title="Scan Barista QR"
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-white cursor-pointer"
            >
              <QrCode className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenManageInSettings();
              }}
              title="Manage Baristas in Settings"
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-white cursor-pointer"
            >
              <Settings className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close baristas"
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {isMachineBusy && (
          <div className="p-2.5 rounded-xl bg-amber-950/40 border border-amber-500/40 text-[11px] text-amber-200">
            Machine operation in progress — barista switching unlocks once idle.
          </div>
        )}

        {/* Mobile Companion Registration QR Panel */}
        {(showCompanionQr || baristas.length === 0) && (
          <div className="p-3 rounded-2xl bg-decent-card border border-sky-500/30 flex flex-col sm:flex-row items-center gap-3.5 shrink-0">
            <div className="w-40 h-40 rounded-2xl bg-white p-2 shrink-0 flex items-center justify-center shadow-md">
              {companionQrUrl ? (
                <img
                  src={companionQrUrl}
                  alt="Barista Companion QR"
                  style={{ imageRendering: "pixelated" }}
                  className="w-full h-full"
                />
              ) : (
                <span className="text-[10px] text-slate-500">QR…</span>
              )}
            </div>
            <div className="space-y-1 text-center sm:text-left">
              <div className="text-xs font-bold text-sky-300 flex items-center justify-center sm:justify-start space-x-1">
                <Smartphone className="w-3.5 h-3.5" />
                <span>Register or Sign In via Phone</span>
              </div>
              <p className="text-[11px] text-decent-muted leading-snug">
                Scan with your phone camera to set up a barista badge &amp; check in cleanly.
              </p>
            </div>
          </div>
        )}

        {/* PIN Challenge */}
        {pinTarget && (
          <div className="p-3 rounded-2xl bg-decent-card border border-amber-400/60 space-y-2 shrink-0">
            <div className="text-xs font-bold text-white flex items-center space-x-1.5">
              <Lock className="w-3.5 h-3.5 text-amber-400" />
              <span>Enter 4-Digit PIN for {pinTarget.name}</span>
            </div>
            {pinError && <div className="text-[11px] text-rose-400">{pinError}</div>}
            <div className="flex gap-2">
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value.replace(/\D/g, "").slice(0, 4))}
                placeholder="••••"
                autoFocus
                className="flex-1 px-3 py-2 rounded-xl bg-decent-dark border border-decent-border text-sm text-white tracking-widest text-center"
              />
              <button
                type="button"
                onClick={handlePinConfirm}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center space-x-1 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Unlock</span>
              </button>
            </div>
          </div>
        )}

        {/* Empty State vs Scrollable List (Top 5 Frequent + Scrollable Rest) */}
        <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-0.5">
          {baristas.length === 0 ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAddBarista();
              }}
              className="w-full py-10 rounded-2xl border-2 border-dashed border-amber-400/50 hover:border-amber-400 bg-decent-card/50 hover:bg-decent-card flex flex-col items-center justify-center space-y-2 cursor-pointer transition-all"
            >
              <div className="w-14 h-14 rounded-full bg-amber-500/20 border border-amber-400/50 flex items-center justify-center">
                <UserPlus className="w-7 h-7 text-amber-400" />
              </div>
              <span className="text-sm font-bold text-white">+ Add First Barista</span>
              <span className="text-[11px] text-decent-muted max-w-xs text-center">
                First registered barista becomes Administrator with global equipment control.
              </span>
            </button>
          ) : (
            <>
              <div className="space-y-2">
                {topFive.map((b) => renderBaristaRow(b))}
              </div>
              {remaining.length > 0 && (
                <div className="pt-2 space-y-2 border-t border-decent-border/50">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-decent-muted flex items-center space-x-1">
                    <Coffee className="w-3 h-3" />
                    <span>All Other Baristas ({remaining.length})</span>
                  </div>
                  {remaining.map((b) => renderBaristaRow(b))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
      <DeviceLinkCodeModal
        isOpen={Boolean(linkTarget)}
        target={linkTarget}
        onClose={() => setLinkTarget(null)}
      />
    </div>
  );
};

import React, { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import {
  CheckCircle2,
  Coffee,
  Plus,
  QrCode,
  Search,
  Smartphone,
  UserMinus,
  X,
} from "lucide-react";
import {
  CUSTOMER_DRINK_STYLE_LABELS,
  type CustomerProfile,
} from "../types/customer.ts";
import type { PantaBean } from "../types/bean.ts";
import type { ProfileItem } from "../types/profile.ts";
import type { ShotRecord } from "../types/shot.ts";
import { decaid } from "../services/decaidConnection.ts";
import {
  buildCompanionShareUrl,
  ensureCompanionSession,
} from "../services/companionBridge.ts";
import { buildCustomerSummaryData } from "../utils/customerSummary.ts";
import { CustomerSummaryPanel } from "./CustomerSummaryPanel.tsx";
import { DeviceLinkCodeModal, type DeviceLinkTarget } from "./DeviceLinkCodeModal.tsx";
import type { BaristaAccount } from "../types/barista.ts";

export type CustomerSummaryContextMode = "registered" | "checked_in" | "profile";

interface CustomerSummaryModalProps {
  isOpen: boolean;
  customer: CustomerProfile | null;
  customers?: CustomerProfile[];
  baristas?: BaristaAccount[];
  contextMode: CustomerSummaryContextMode;
  beans: PantaBean[];
  profiles: ProfileItem[];
  shots: ShotRecord[];
  onClose: () => void;
  onSelectCustomer?: (customer: CustomerProfile) => void;
  onLoadUsual: (customer: CustomerProfile) => void;
  onOpenScanQr: () => void;
  onOpenAddCustomer: () => void;
  onOpenDirectory: () => void;
  onSignOutCustomer: () => void;
  onRedialShot?: (shot: ShotRecord) => void;
  canViewPrivateDetails?: boolean;
}

const CONTEXT_BADGE_LABELS: Record<CustomerSummaryContextMode, string> = {
  registered: "Welcome · Registered",
  checked_in: "Checked In",
  profile: "Active Drinker",
};

export const CustomerSummaryModal: React.FC<CustomerSummaryModalProps> = ({
  isOpen,
  customer,
  customers = [],
  baristas = [],
  contextMode,
  beans,
  profiles,
  shots,
  onClose,
  onSelectCustomer,
  onLoadUsual,
  onOpenScanQr,
  onOpenAddCustomer,
  onOpenDirectory,
  onSignOutCustomer,
  onRedialShot,
  canViewPrivateDetails = false,
}) => {
  const [showCompanionQr, setShowCompanionQr] = useState(false);
  const [companionQrUrl, setCompanionQrUrl] = useState("");
  const [linkTarget, setLinkTarget] = useState<DeviceLinkTarget | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setShowCompanionQr(false);
      return;
    }
    if (!showCompanionQr) return;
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
          mode: "customer",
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
  }, [isOpen, showCompanionQr]);

  const summary = useMemo(
    () =>
      customer ? buildCustomerSummaryData(customer, beans, profiles, shots) : null,
    [customer, beans, profiles, shots]
  );

  const otherCustomers = useMemo(
    () => (customer ? customers.filter((c) => c.id !== customer.id).slice(0, 6) : []),
    [customers, customer]
  );

  if (!isOpen || !customer || !summary) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 select-none"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Drinker summary for ${summary.fullName}`}
        className="w-full max-w-xl max-h-[88vh] flex flex-col rounded-3xl bg-decent-surface border border-emerald-500/40 shadow-2xl overflow-hidden"
      >
        {/* Header with Full Guest Switching Toolbar */}
        <div className="shrink-0 p-4 sm:p-5 border-b border-decent-border/60 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-full bg-emerald-500/20 border border-emerald-400/60 text-emerald-300 font-bold text-sm flex items-center justify-center shrink-0">
              {summary.initials}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h2 className="text-base sm:text-lg font-bold text-white truncate">
                  {summary.fullName}
                  {summary.nickname ? (
                    <span className="text-decent-muted font-normal text-sm ml-1.5">
                      ({summary.nickname})
                    </span>
                  ) : null}
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 mt-1">
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 text-[10px] font-bold uppercase tracking-wide">
                  {CONTEXT_BADGE_LABELS[contextMode]}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-400/40 text-sky-300 text-[10px] font-bold">
                  {summary.roleLabel}
                </span>
              </div>
            </div>
          </div>

          {/* Parity Switch Actions: Add, Phone QR, Scan QR, Search Directory, Close */}
          <div className="flex items-center space-x-1.5 shrink-0">
            <button
              type="button"
              onClick={onOpenAddCustomer}
              title="Add Guest"
              aria-label="Add Guest"
              className="p-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setShowCompanionQr((v) => !v)}
              title="Phone Check-In QR"
              aria-label="Phone Check-In QR"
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
              onClick={onOpenScanQr}
              title="Scan Guest QR"
              aria-label="Scan Guest QR"
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-white cursor-pointer"
            >
              <QrCode className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onOpenDirectory}
              title="Search & Switch Guests"
              aria-label="Search and Switch Guests"
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-white cursor-pointer"
            >
              <Search className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close drinker summary"
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Inline Phone Check-In & Self-Registration QR */}
        {showCompanionQr && (
          <div className="shrink-0 mx-4 sm:mx-5 mt-3 p-3 rounded-2xl bg-decent-card border border-sky-500/40 flex flex-col sm:flex-row items-center gap-3.5">
            <div className="w-40 h-40 rounded-2xl bg-white p-2 shrink-0 flex items-center justify-center shadow-md">
              {companionQrUrl ? (
                <img
                  src={companionQrUrl}
                  alt="Guest Companion QR"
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
                <span>Check In or Register via Phone</span>
              </div>
              <p className="text-[11px] text-decent-muted leading-snug">
                Scan with a guest&apos;s phone to check in or register — switches active drinker automatically.
              </p>
            </div>
          </div>
        )}

        {/* Scrollable Privacy-Safe Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-3">
          <CustomerSummaryPanel
            customer={customer}
            beans={beans}
            profiles={profiles}
            shots={shots}
            canViewPrivateDetails={canViewPrivateDetails}
            onRedialShot={
              onRedialShot
                ? (s) => {
                    onRedialShot(s);
                    onClose();
                  }
                : undefined
            }
          />

          {/* 1-Tap Quick Switch Pills for Other Registered Guests */}
          {otherCustomers.length > 0 && onSelectCustomer && (
            <div className="pt-2 border-t border-decent-border/50 space-y-1.5">
              <div className="text-[10px] font-mono uppercase tracking-wider text-decent-muted">
                Switch Drinker
              </div>
              <div className="flex flex-wrap gap-1.5">
                {otherCustomers.map((other) => (
                  <button
                    key={other.id}
                    type="button"
                    onClick={() => onSelectCustomer(other)}
                    className="px-2.5 py-1.5 rounded-xl bg-decent-dark hover:bg-emerald-950/60 border border-decent-border hover:border-emerald-400/60 text-xs text-slate-100 flex items-center gap-1.5 cursor-pointer"
                  >
                    <span className="font-semibold truncate max-w-[140px]">{other.fullName}</span>
                    <span className="text-[10px] text-decent-muted">
                      {CUSTOMER_DRINK_STYLE_LABELS[other.defaultDrinkStyle] ||
                        other.defaultDrinkStyle}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="shrink-0 p-4 border-t border-decent-border/60 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const linkedBar = customer.personId
                  ? baristas.find((b) => b.personId === customer.personId)
                  : undefined;
                setLinkTarget({
                  role: linkedBar ? "both" : "customer",
                  entityId: customer.id,
                  ...(linkedBar ? { baristaId: linkedBar.id } : {}),
                  customerId: customer.id,
                  ...(customer.personId ? { personId: customer.personId } : {}),
                  name: customer.fullName,
                  qrToken: customer.qrToken,
                });
              }}
              title="Generate one-time 6-digit code & QR to link phone APK or browser"
              className="px-3 py-2 rounded-xl bg-cyan-950/60 hover:bg-cyan-900/70 border border-cyan-500/40 text-cyan-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Link Phone</span>
            </button>
            <button
              type="button"
              onClick={onOpenScanQr}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-emerald-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>Scan QR</span>
            </button>
            <button
              type="button"
              onClick={onOpenDirectory}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Search className="w-3.5 h-3.5 text-sky-400" />
              <span>Search Guests</span>
            </button>
            <button
              type="button"
              onClick={onSignOutCustomer}
              className="px-2.5 py-2 rounded-xl bg-transparent hover:bg-rose-950/60 border border-rose-500/30 text-rose-300 text-xs font-medium flex items-center gap-1 cursor-pointer"
            >
              <UserMinus className="w-3.5 h-3.5" />
              <span>Clear Guest</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {summary.hasUsualRecipe && (
              <button
                type="button"
                onClick={() => {
                  onLoadUsual(customer);
                  onClose();
                }}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Coffee className="w-3.5 h-3.5" />
                <span>Load Usual</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                summary.hasUsualRecipe
                  ? "bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100"
                  : "bg-emerald-600 hover:bg-emerald-500 text-white"
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Done</span>
            </button>
          </div>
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

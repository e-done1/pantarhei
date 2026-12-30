import React, { useMemo } from "react";
import { CheckCircle2, Coffee, UserMinus, Users, X } from "lucide-react";
import type { CustomerProfile } from "../types/customer.ts";
import type { PantaBean } from "../types/bean.ts";
import type { ProfileItem } from "../types/profile.ts";
import type { ShotRecord } from "../types/shot.ts";
import { buildCustomerSummaryData } from "../utils/customerSummary.ts";
import { CustomerSummaryPanel } from "./CustomerSummaryPanel.tsx";

export type CustomerSummaryContextMode = "registered" | "checked_in" | "profile";

interface CustomerSummaryModalProps {
  isOpen: boolean;
  customer: CustomerProfile | null;
  contextMode: CustomerSummaryContextMode;
  beans: PantaBean[];
  profiles: ProfileItem[];
  shots: ShotRecord[];
  onClose: () => void;
  onLoadUsual: (customer: CustomerProfile) => void;
  onOpenDirectory: () => void;
  onSignOutCustomer: () => void;
  onRedialShot?: (shot: ShotRecord) => void;
}

const CONTEXT_BADGE_LABELS: Record<CustomerSummaryContextMode, string> = {
  registered: "Welcome · Registered",
  checked_in: "Checked In",
  profile: "Active Drinker",
};

export const CustomerSummaryModal: React.FC<CustomerSummaryModalProps> = ({
  isOpen,
  customer,
  contextMode,
  beans,
  profiles,
  shots,
  onClose,
  onLoadUsual,
  onOpenDirectory,
  onSignOutCustomer,
  onRedialShot,
}) => {
  const summary = useMemo(
    () =>
      customer ? buildCustomerSummaryData(customer, beans, profiles, shots) : null,
    [customer, beans, profiles, shots]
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
        className="w-full max-w-xl max-h-[86vh] flex flex-col rounded-3xl bg-decent-surface border border-emerald-500/40 shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="shrink-0 p-4 sm:p-5 border-b border-decent-border/60 flex items-center justify-between gap-3">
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

          <button
            type="button"
            onClick={onClose}
            aria-label="Close drinker summary"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Privacy-Safe Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5">
          <CustomerSummaryPanel
            customer={customer}
            beans={beans}
            profiles={profiles}
            shots={shots}
            onRedialShot={
              onRedialShot
                ? (s) => {
                    onRedialShot(s);
                    onClose();
                  }
                : undefined
            }
          />
        </div>

        {/* Footer Actions */}
        <div className="shrink-0 p-4 border-t border-decent-border/60 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenDirectory}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Users className="w-3.5 h-3.5 text-emerald-400" />
              <span>Switch / Guests</span>
            </button>
            <button
              type="button"
              onClick={onSignOutCustomer}
              className="px-3 py-2 rounded-xl bg-rose-950/60 hover:bg-rose-900 border border-rose-500/40 text-rose-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <UserMinus className="w-3.5 h-3.5" />
              <span>Sign Out</span>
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
    </div>
  );
};

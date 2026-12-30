import React, { useMemo } from "react";
import { Calendar, Clock, Coffee, Phone, RotateCcw, Sparkles } from "lucide-react";
import type { CustomerProfile } from "../types/customer.ts";
import type { PantaBean } from "../types/bean.ts";
import type { ProfileItem } from "../types/profile.ts";
import type { ShotRecord } from "../types/shot.ts";
import { buildCustomerSummaryData } from "../utils/customerSummary.ts";

interface CustomerSummaryPanelProps {
  customer: CustomerProfile;
  beans: PantaBean[];
  profiles: ProfileItem[];
  shots: ShotRecord[];
  onRedialShot?: (shot: ShotRecord) => void;
  compact?: boolean;
  canViewPrivateDetails?: boolean;
}

export const CustomerSummaryPanel: React.FC<CustomerSummaryPanelProps> = ({
  customer,
  beans,
  profiles,
  shots,
  onRedialShot,
  compact = false,
  canViewPrivateDetails = false,
}) => {
  const summary = useMemo(
    () =>
      buildCustomerSummaryData(customer, beans, profiles, shots, undefined, {
        includePrivateDetails: Boolean(canViewPrivateDetails),
      }),
    [customer, beans, profiles, shots, canViewPrivateDetails]
  );

  const visibleTags = summary.terroirTags.slice(0, 4);

  return (
    <div className={`${compact ? "space-y-2.5" : "space-y-3"} text-xs`}>
      {/* Metadata Pills: Member Since & Last Visit */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-decent-dark border border-decent-border/70 text-[11px] text-slate-300">
          <Calendar className="w-3 h-3 text-emerald-400 shrink-0" />
          <span className="text-decent-muted">Member since:</span>
          <span className="font-semibold text-white">{summary.memberSinceLabel}</span>
        </span>
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-decent-dark border border-decent-border/70 text-[11px] text-slate-300">
          <Clock className="w-3 h-3 text-amber-400 shrink-0" />
          <span className="text-decent-muted">Last visit:</span>
          <span className="font-semibold text-white">{summary.lastVisitLabel}</span>
        </span>
        {canViewPrivateDetails && summary.privatePhone && (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-950/50 border border-amber-500/40 text-[11px] text-amber-200">
            <Phone className="w-3 h-3 text-amber-400 shrink-0" />
            <span className="font-mono font-semibold">{summary.privatePhone}</span>
            <span className="text-[9px] uppercase font-bold px-1 py-0.2 rounded bg-amber-500/20 text-amber-300">
              Admin
            </span>
          </span>
        )}
      </div>

      {/* 3-Card Summary Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {/* Drinks Served */}
        <div className="p-3 rounded-xl bg-decent-dark border border-decent-border/70 space-y-1">
          <div className="text-[10px] font-mono uppercase text-amber-300 font-bold">
            Drinks Served
          </div>
          <div className="text-sm font-bold text-white">
            {summary.totalDrinksServed}{" "}
            {summary.totalDrinksServed === 1 ? "drink" : "drinks"}
          </div>
          <div className="text-[11px] text-decent-muted">{summary.cadenceLabel}</div>
        </div>

        {/* Drink Preferences */}
        <div className="p-3 rounded-xl bg-decent-dark border border-decent-border/70 space-y-1">
          <div className="text-[10px] font-mono uppercase text-sky-300 font-bold flex items-center space-x-1">
            <Coffee className="w-3 h-3 shrink-0" />
            <span>Drink Preferences</span>
          </div>
          <div className="font-bold text-white truncate">
            {summary.drinkStyleLabel}
            {summary.milkLabel ? ` · ${summary.milkLabel}` : ""}
          </div>
          {summary.preferredProfileTitle && (
            <div className="text-[11px] text-slate-300 truncate">
              {summary.preferredProfileTitle}
            </div>
          )}
          {summary.recipeOverrideLabel && (
            <div className="text-[10px] font-mono text-amber-300">
              {summary.recipeOverrideLabel}
            </div>
          )}
          {visibleTags.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-0.5">
              {visibleTags.map((tag) => (
                <span
                  key={tag}
                  className="px-1.5 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-[10px] text-slate-200"
                >
                  {tag}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Cellar Match */}
        <div className="p-3 rounded-xl bg-decent-dark border border-decent-border/70 space-y-1">
          <div className="text-[10px] font-mono uppercase text-emerald-300 font-bold flex items-center space-x-1">
            <Sparkles className="w-3 h-3 shrink-0" />
            <span>Cellar Match</span>
          </div>
          {summary.stockMatch.exactBean ? (
            <>
              <div className="font-bold text-white truncate">
                {summary.stockMatch.exactBean.name}
              </div>
              <div className="text-[11px] text-emerald-300">
                Favorite in stock: {summary.stockMatch.exactBean.remainingGrams.toFixed(0)}g
              </div>
            </>
          ) : summary.stockMatch.recommendedBean &&
            summary.stockMatch.matchSource === "history" ? (
            <>
              <div className="font-bold text-white truncate">
                {summary.stockMatch.recommendedBean.name}
              </div>
              <div className="text-[11px] text-emerald-300">
                Last enjoyed · in stock:{" "}
                {summary.stockMatch.recommendedBean.remainingGrams.toFixed(0)}g
              </div>
            </>
          ) : summary.stockMatch.recommendedBean ? (
            <>
              <div className="font-bold text-white truncate">
                {summary.stockMatch.recommendedBean.name}
              </div>
              <div className="text-[11px] text-amber-300">
                Terroir match ({summary.stockMatch.matchedTags.join(", ")})
              </div>
            </>
          ) : (
            <div className="text-[11px] text-decent-muted">
              No favorite or recent bean in stock
            </div>
          )}
        </div>
      </div>

      {/* Hospitality Notes */}
      {summary.notes && (
        <div className="p-2.5 rounded-xl bg-decent-dark/70 border border-decent-border/60 text-slate-300 italic">
          &ldquo;{summary.notes}&rdquo;
        </div>
      )}

      {/* Drink History */}
      <div className="space-y-1.5 pt-0.5">
        <div className="text-[10px] font-mono uppercase tracking-wider text-decent-muted">
          Drink History for {summary.fullName}
        </div>
        {summary.recentShots.length > 0 ? (
          <div className="space-y-1.5">
            {summary.recentShots.map((s) => (
              <div
                key={s.id}
                className="p-2 rounded-xl bg-decent-dark border border-decent-border/60 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-white truncate">
                    {s.beanName} · {s.profileTitle}
                  </div>
                  <div className="text-[10px] font-mono text-decent-muted">
                    {s.dateFormatted} · {s.actualDose.toFixed(1)}g → {s.actualYield.toFixed(1)}g
                    {s.rating > 0 ? ` · ★ ${s.rating.toFixed(1)}` : ""}
                  </div>
                </div>
                {onRedialShot && (
                  <button
                    type="button"
                    onClick={() => onRedialShot(s)}
                    className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold flex items-center space-x-1 cursor-pointer shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Re-Dial</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        ) : summary.lastOrderFallback ? (
          <div className="p-2.5 rounded-xl bg-decent-dark border border-decent-border/60 space-y-0.5">
            <div className="text-[10px] font-mono uppercase text-amber-300">
              Last Recorded Drink
            </div>
            <div className="font-semibold text-white truncate">
              {summary.lastOrderFallback.beanName} · {summary.lastOrderFallback.profileTitle}
            </div>
            <div className="text-[11px] text-decent-muted">
              {summary.lastOrderFallback.drinkStyle}
              {typeof summary.lastOrderFallback.rating === "number" &&
              summary.lastOrderFallback.rating > 0
                ? ` · ★ ${summary.lastOrderFallback.rating.toFixed(1)}`
                : ""}
            </div>
            {summary.lastOrderFallback.feedbackNote && (
              <div className="text-[11px] text-slate-300 italic">
                &ldquo;{summary.lastOrderFallback.feedbackNote}&rdquo;
              </div>
            )}
          </div>
        ) : (
          <div className="p-3 rounded-xl bg-decent-dark/50 border border-dashed border-decent-border/70 text-[11px] text-decent-muted text-center">
            No drinks logged yet — your next brew will appear here.
          </div>
        )}
      </div>
    </div>
  );
};

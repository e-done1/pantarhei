import React, { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import {
  X,
  Search,
  Plus,
  QrCode,
  Smartphone,
  Download,
  Coffee,
  Sparkles,
  CheckCircle2,
  UserCheck,
  UserMinus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import {
  CUSTOMER_DRINK_STYLE_LABELS,
  CUSTOMER_MILK_LABELS,
  computeCustomerDrinkCadence,
  matchClosestInStockBean,
  type CustomerDrinkStyle,
  type CustomerMilkPreference,
  type CustomerProfile,
} from "../types/customer.ts";
import type { PantaBean } from "../types/bean.ts";
import type { ProfileItem } from "../types/profile.ts";
import type { ShotRecord } from "../types/shot.ts";
import {
  CustomerSearchIndex,
  classifyQuickAddQuery,
} from "../services/customerSearch.ts";
import {
  buildIdentityQrFilename,
  downloadDataUrlPng,
  generateIdentityQrPng,
} from "../utils/baristaAvatars.ts";
import { decaid } from "../services/decaidConnection.ts";
import { buildCompanionShareUrl, ensureCompanionSession } from "../services/companionBridge.ts";
import type { DrinkWorkflow } from "../types/drinkWorkflow.ts";

export interface CustomerFormPayload {
  id?: string;
  fullName: string;
  nickname?: string;
  phone?: string;
  notes?: string;
  defaultDrinkStyle: CustomerDrinkStyle;
  milkPreference: CustomerMilkPreference;
  preferredBeanIds: string[];
  preferredTerroirTags: string[];
  preferredProfileIds: string[];
  defaultWorkflowId?: string;
  recipeOverrides?: { dose?: number; targetYield?: number };
}

interface CustomerDrawerModalProps {
  isOpen: boolean;
  customers: CustomerProfile[];
  activeCustomerId: string | null;
  beans: PantaBean[];
  profiles: ProfileItem[];
  shots: ShotRecord[];
  workflows?: DrinkWorkflow[];
  onClose: () => void;
  onSaveCustomer: (payload: CustomerFormPayload) => CustomerProfile;
  onDeleteCustomer?: (customerId: string) => void;
  onServeCustomer: (customer: CustomerProfile, loadUsual: boolean) => void;
  onClearActiveCustomer: () => void;
  onOpenScanQr: () => void;
  onRedialShot?: (shot: ShotRecord) => void;
  onLinkCustomerAsBarista?: (customer: CustomerProfile) => void;
}

export const CustomerDrawerModal: React.FC<CustomerDrawerModalProps> = ({
  isOpen,
  customers,
  activeCustomerId,
  beans,
  profiles,
  shots,
  workflows = [],
  onClose,
  onSaveCustomer,
  onDeleteCustomer,
  onServeCustomer,
  onClearActiveCustomer,
  onOpenScanQr,
  onRedialShot,
  onLinkCustomerAsBarista,
}) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [showCompanionQr, setShowCompanionQr] = useState(false);
  const [companionQrUrl, setCompanionQrUrl] = useState("");
  const [customerIdQrUrl, setCustomerIdQrUrl] = useState("");

  // Form state
  const [fullName, setFullName] = useState("");
  const [nickname, setNickname] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [drinkStyle, setDrinkStyle] = useState<CustomerDrinkStyle>("flat_white");
  const [milkPref, setMilkPref] = useState<CustomerMilkPreference>("none");
  const [favBeanId, setFavBeanId] = useState("");
  const [favProfileTitle, setFavProfileTitle] = useState("");
  const [defaultWorkflowId, setDefaultWorkflowId] = useState("");
  const [terroirTagsInput, setTerroirTagsInput] = useState("");
  const [overrideDose, setOverrideDose] = useState("");
  const [overrideYield, setOverrideYield] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const searchIndex = useMemo(() => new CustomerSearchIndex(customers), [customers]);
  const filteredCustomers = useMemo(
    () => searchIndex.search(searchQuery),
    [searchIndex, searchQuery]
  );

  const selectedCustomer = useMemo(
    () =>
      customers.find((c) => c.id === selectedId) ||
      customers.find((c) => c.id === activeCustomerId) ||
      filteredCustomers[0] ||
      null,
    [customers, selectedId, activeCustomerId, filteredCustomers]
  );

  useEffect(() => {
    if (!isOpen) return;
    setSelectedId(activeCustomerId || customers[0]?.id || null);
    setIsEditing(false);
    setFormError(null);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    const buildQrs = async () => {
      try {
        const session = await ensureCompanionSession();
        const compUrl = buildCompanionShareUrl({
          hostIp: decaid.getGatewayLocalIp() || (typeof window !== "undefined" ? window.location.hostname : "localhost"),
          protocol: typeof window !== "undefined" ? window.location.protocol : "http:",
          fallbackHostname:
            typeof window !== "undefined" ? window.location.hostname : "localhost",
          webPort: typeof window !== "undefined" ? window.location.port : "27828",
          basePath: typeof window !== "undefined" ? window.location.pathname : "/",
          gatewayPort: decaid.getPort(),
          mode: "customer",
          nonce: session.nonce,
        });
        const compQr = await QRCode.toDataURL(compUrl, {
          margin: 1,
          width: 140,
          color: { dark: "#000000", light: "#ffffff" },
        });
        if (!cancelled) setCompanionQrUrl(compQr);

        if (selectedCustomer?.qrToken) {
          const idQr = await QRCode.toDataURL(selectedCustomer.qrToken, {
            margin: 1,
            width: 120,
            color: { dark: "#000000", light: "#ffffff" },
          });
          if (!cancelled) setCustomerIdQrUrl(idQr);
        } else if (!cancelled) {
          setCustomerIdQrUrl("");
        }
      } catch {}
    };
    void buildQrs();
    return () => {
      cancelled = true;
    };
  }, [isOpen, selectedCustomer?.id, selectedCustomer?.qrToken]);

  if (!isOpen) return null;

  const openNewForm = (prefill?: { kind: "phone" | "name"; value: string }) => {
    setSelectedId(null);
    setIsEditing(true);
    setFormError(null);
    setFullName(prefill?.kind === "name" ? prefill.value : "");
    setPhone(prefill?.kind === "phone" ? prefill.value : "");
    setNickname("");
    setNotes("");
    setDrinkStyle("flat_white");
    setMilkPref("none");
    setFavBeanId("");
    setFavProfileTitle("");
    setDefaultWorkflowId("");
    setTerroirTagsInput("");
    setOverrideDose("");
    setOverrideYield("");
  };

  const openEditForm = (cust: CustomerProfile) => {
    setSelectedId(cust.id);
    setIsEditing(true);
    setFormError(null);
    setFullName(cust.fullName);
    setNickname(cust.nickname || "");
    setPhone(cust.phone || "");
    setNotes(cust.notes || "");
    setDrinkStyle(cust.defaultDrinkStyle);
    setMilkPref(cust.milkPreference);
    setFavBeanId(cust.preferredBeanIds?.[0] || "");
    const prefProf = cust.preferredProfileIds?.[0] || "";
    const matchedProf = profiles.find((p) => p.id === prefProf || p.title === prefProf);
    setFavProfileTitle(matchedProf?.title || prefProf);
    setDefaultWorkflowId(cust.defaultWorkflowId || "");
    setTerroirTagsInput((cust.preferredTerroirTags || []).join(", "));
    setOverrideDose(cust.recipeOverrides?.dose != null ? String(cust.recipeOverrides.dose) : "");
    setOverrideYield(
      cust.recipeOverrides?.targetYield != null ? String(cust.recipeOverrides.targetYield) : ""
    );
  };

  const handleSaveForm = () => {
    if (!fullName.trim()) {
      setFormError("Please enter customer full name.");
      return;
    }
    const doseNum = parseFloat(overrideDose);
    const yieldNum = parseFloat(overrideYield);
    const recipeOverrides =
      Number.isFinite(doseNum) || Number.isFinite(yieldNum)
        ? {
            ...(Number.isFinite(doseNum) && doseNum > 0 ? { dose: doseNum } : {}),
            ...(Number.isFinite(yieldNum) && yieldNum > 0 ? { targetYield: yieldNum } : {}),
          }
        : undefined;

    const tags = terroirTagsInput
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const saved = onSaveCustomer({
      id: selectedId || undefined,
      fullName: fullName.trim(),
      nickname: nickname.trim() || undefined,
      phone: phone.trim() || undefined,
      notes: notes.trim() || undefined,
      defaultDrinkStyle: drinkStyle,
      milkPreference: milkPref,
      preferredBeanIds: favBeanId ? [favBeanId] : [],
      preferredTerroirTags: tags,
      preferredProfileIds: favProfileTitle.trim() ? [favProfileTitle.trim()] : [],
      ...(defaultWorkflowId ? { defaultWorkflowId } : {}),
      recipeOverrides,
    });
    setSelectedId(saved.id);
    setIsEditing(false);
    setSearchQuery("");
  };

  const handleDownloadCustomerIdPng = async (cust: CustomerProfile) => {
    const png = await generateIdentityQrPng({
      role: "customer",
      name: cust.fullName,
      qrToken: cust.qrToken,
      subtitle: `${CUSTOMER_DRINK_STYLE_LABELS[cust.defaultDrinkStyle]}${
        cust.milkPreference !== "none" ? ` · ${CUSTOMER_MILK_LABELS[cust.milkPreference]}` : ""
      }`,
      accentColor: "#059669",
    });
    downloadDataUrlPng(png.dataUrl, buildIdentityQrFilename(cust.fullName));
  };

  const cadence = selectedCustomer ? computeCustomerDrinkCadence(selectedCustomer) : null;
  const stockMatch = selectedCustomer
    ? matchClosestInStockBean(selectedCustomer, beans)
    : { matchedTags: [] };
  const customerShots = selectedCustomer
    ? shots
        .filter((s) => (s.extras as any)?.customerId === selectedCustomer.id)
        .slice(0, 6)
    : [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 select-none"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl h-[86vh] flex flex-col rounded-3xl bg-decent-surface border border-decent-border shadow-2xl p-5 space-y-3 overflow-hidden">
        {/* Top Header */}
        <div className="flex items-center justify-between border-b border-decent-border/60 pb-3 shrink-0">
          <div>
            <h2 className="text-base font-bold text-white">Customers &amp; Drink Preferences</h2>
            <p className="text-[11px] text-decent-muted">
              Search by phone number or full name, load their usual recipe, or scan check-in QR
            </p>
          </div>
          <div className="flex items-center space-x-2">
            {activeCustomerId && (
              <button
                type="button"
                onClick={() => {
                  onClearActiveCustomer();
                }}
                className="px-3 py-1.5 rounded-xl bg-rose-950/60 hover:bg-rose-900 border border-rose-500/40 text-rose-200 text-xs font-bold flex items-center space-x-1 cursor-pointer"
              >
                <UserMinus className="w-3.5 h-3.5" />
                <span>Clear Active Guest</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowCompanionQr((v) => !v)}
              className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center space-x-1 cursor-pointer ${
                showCompanionQr
                  ? "bg-sky-500/20 border-sky-400 text-sky-300"
                  : "bg-slate-800 border-slate-700 text-slate-200"
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Guest Check-In QR</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenScanQr();
              }}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-emerald-300 flex items-center space-x-1 cursor-pointer"
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>Scan QR</span>
            </button>
            <button
              type="button"
              onClick={() => openNewForm()}
              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center space-x-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Customer</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close customers"
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {showCompanionQr && (
          <div className="p-3 rounded-2xl bg-decent-card border border-sky-500/40 flex items-center gap-4 shrink-0">
            <div className="w-24 h-24 rounded-xl bg-white p-1 shrink-0 flex items-center justify-center">
              {companionQrUrl ? (
                <img src={companionQrUrl} alt="Guest Companion QR" className="w-full h-full" />
              ) : (
                <span className="text-[10px] text-slate-500">QR…</span>
              )}
            </div>
            <div className="space-y-1">
              <div className="text-xs font-bold text-sky-300">
                Phone Check-In &amp; Self-Registration QR
              </div>
              <p className="text-[11px] text-decent-muted">
                Guests scan this QR with their phone camera to enter their name, phone, &amp; drink preference or check in with 1 tap on return visits.
              </p>
            </div>
          </div>
        )}

        {/* Main 2-Pane Split */}
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 gap-4 overflow-hidden">
          {/* Left 5 cols: Search + Directory */}
          <div className="md:col-span-5 flex flex-col min-h-0 space-y-2.5">
            <div className="relative shrink-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by phone or full name..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-decent-dark border border-decent-border text-xs text-white focus:outline-none focus:border-emerald-400"
              />
            </div>

            {searchQuery.trim() && filteredCustomers.length === 0 && (
              <button
                type="button"
                onClick={() => openNewForm(classifyQuickAddQuery(searchQuery))}
                className="p-3 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/50 text-xs font-bold text-emerald-300 flex items-center justify-center space-x-1.5 cursor-pointer shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Add &ldquo;{searchQuery.trim()}&rdquo; as New Customer</span>
              </button>
            )}

            <div className="flex-1 min-h-0 overflow-y-auto space-y-1.5 pr-1">
              {filteredCustomers.length === 0 && !searchQuery.trim() ? (
                <div className="py-12 text-center text-xs text-decent-muted">
                  No customers yet. Click <strong>Add Customer</strong> or share the check-in QR.
                </div>
              ) : (
                filteredCustomers.map((c) => {
                  const isSel = selectedCustomer?.id === c.id && !isEditing;
                  const isActiveGuest = c.id === activeCustomerId;
                  const cad = computeCustomerDrinkCadence(c);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setSelectedId(c.id);
                        setIsEditing(false);
                      }}
                      className={`w-full p-2.5 rounded-2xl border text-left transition-all cursor-pointer ${
                        isSel
                          ? "bg-emerald-500/15 border-emerald-400/80 shadow"
                          : "bg-decent-card border-decent-border hover:border-slate-500"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white truncate">
                          {c.fullName}
                        </span>
                        {isActiveGuest && (
                          <span className="text-[9px] font-mono font-bold uppercase px-1.5 py-0.5 rounded-full bg-emerald-500/25 text-emerald-300 border border-emerald-500/50 shrink-0">
                            Serving
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-decent-muted flex items-center justify-between mt-0.5">
                        <span className="truncate">
                          {CUSTOMER_DRINK_STYLE_LABELS[c.defaultDrinkStyle]}
                          {c.phone ? ` · ${c.phone}` : ""}
                        </span>
                        {c.totalDrinksServed > 0 && (
                          <span className="font-mono text-amber-300 shrink-0 ml-1">
                            {c.totalDrinksServed} · {cad.label}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right 7 cols: Customer Detail OR Create/Edit Form */}
          <div className="md:col-span-7 flex flex-col min-h-0 overflow-y-auto rounded-2xl bg-decent-card border border-decent-border/80 p-4 space-y-3">
            {isEditing ? (
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between border-b border-decent-border/60 pb-2">
                  <h3 className="font-bold text-white text-sm">
                    {selectedId ? "Edit Customer" : "New Customer"}
                  </h3>
                </div>
                {formError && (
                  <div className="p-2 rounded-xl bg-rose-950/40 border border-rose-500/40 text-rose-200">
                    {formError}
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] text-decent-muted block mb-1">Full Name *</label>
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g. Maya Cohen"
                      className="w-full px-3 py-2 rounded-xl bg-decent-dark border border-decent-border text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-decent-muted block mb-1">Phone Number</label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="054-123-4567"
                      className="w-full px-3 py-2 rounded-xl bg-decent-dark border border-decent-border text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-decent-muted block mb-1">Drink Style</label>
                    <select
                      value={drinkStyle}
                      onChange={(e) => setDrinkStyle(e.target.value as CustomerDrinkStyle)}
                      className="w-full px-3 py-2 rounded-xl bg-decent-dark border border-decent-border text-white"
                    >
                      {Object.entries(CUSTOMER_DRINK_STYLE_LABELS).map(([k, lbl]) => (
                        <option key={k} value={k}>
                          {lbl}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] text-decent-muted block mb-1">Milk Preference</label>
                    <select
                      value={milkPref}
                      onChange={(e) => setMilkPref(e.target.value as CustomerMilkPreference)}
                      className="w-full px-3 py-2 rounded-xl bg-decent-dark border border-decent-border text-white"
                    >
                      {Object.entries(CUSTOMER_MILK_LABELS).map(([k, lbl]) => (
                        <option key={k} value={k}>
                          {lbl}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] text-decent-muted block mb-1">Favorite Coffee Bean</label>
                    <select
                      value={favBeanId}
                      onChange={(e) => setFavBeanId(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-decent-dark border border-decent-border text-white"
                    >
                      <option value="">Any / Use Terroir Match</option>
                      {beans.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name} ({b.roaster}) {b.remainingGrams <= 0 || b.archived ? "[Empty]" : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] text-decent-muted block mb-1">Favorite Profile</label>
                    <select
                      value={favProfileTitle}
                      onChange={(e) => setFavProfileTitle(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-decent-dark border border-decent-border text-white"
                    >
                      <option value="">No preferred profile</option>
                      {profiles.slice(0, 60).map((p) => (
                        <option key={p.id} value={p.title}>
                          {p.title}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] text-decent-muted block mb-1">Dose Override (g)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={overrideDose}
                      onChange={(e) => setOverrideDose(e.target.value)}
                      placeholder="Default"
                      className="w-full px-3 py-2 rounded-xl bg-decent-dark border border-decent-border text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-decent-muted block mb-1">Yield Override (g)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={overrideYield}
                      onChange={(e) => setOverrideYield(e.target.value)}
                      placeholder="Default"
                      className="w-full px-3 py-2 rounded-xl bg-decent-dark border border-decent-border text-white"
                    />
                  </div>
                </div>

                {workflows.length > 0 && (
                  <div>
                    <label className="text-[11px] text-decent-muted block mb-1">
                      Usual Multi-Step Drink Workflow (Optional)
                    </label>
                    <select
                      value={defaultWorkflowId}
                      onChange={(e) => setDefaultWorkflowId(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-decent-dark border border-decent-border text-white"
                    >
                      <option value="">Espresso Only</option>
                      {workflows.map((wf) => (
                        <option key={wf.id} value={wf.id}>
                          {wf.name} ({wf.stages.length} steps)
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="text-[11px] text-decent-muted block mb-1">
                    Terroir Tags for In-Stock Recommendations (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={terroirTagsInput}
                    onChange={(e) => setTerroirTagsInput(e.target.value)}
                    placeholder="e.g. Washed, Ethiopia, Floral"
                    className="w-full px-3 py-2 rounded-xl bg-decent-dark border border-decent-border text-white"
                  />
                </div>

                <div>
                  <label className="text-[11px] text-decent-muted block mb-1">Hospitality Notes</label>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Loves bright clarity, prefers extra-hot oat milk..."
                    className="w-full px-3 py-2 rounded-xl bg-decent-dark border border-decent-border text-white"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsEditing(false)}
                    className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveForm}
                    className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
                  >
                    Save Customer
                  </button>
                </div>
              </div>
            ) : selectedCustomer ? (
              <div className="space-y-3 text-xs">
                <div className="flex items-start justify-between gap-2 border-b border-decent-border/60 pb-3">
                  <div>
                    <div className="flex items-center space-x-2">
                      <h3 className="text-lg font-bold text-white">{selectedCustomer.fullName}</h3>
                      {selectedCustomer.id === activeCustomerId && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 text-[10px] font-bold uppercase">
                          Currently Serving
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-decent-muted mt-0.5 space-x-2">
                      {selectedCustomer.phone && <span>{selectedCustomer.phone}</span>}
                      <span>· {CUSTOMER_DRINK_STYLE_LABELS[selectedCustomer.defaultDrinkStyle]}</span>
                      {selectedCustomer.milkPreference !== "none" && (
                        <span>· {CUSTOMER_MILK_LABELS[selectedCustomer.milkPreference]}</span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center space-x-1.5 shrink-0">
                    {selectedCustomer.personId ? (
                      <span className="px-2 py-1 rounded-xl bg-sky-500/20 border border-sky-400/40 text-sky-300 text-[10px] font-bold">
                        Shared QR
                      </span>
                    ) : onLinkCustomerAsBarista ? (
                      <button
                        type="button"
                        onClick={() => onLinkCustomerAsBarista(selectedCustomer)}
                        className="px-2.5 py-1.5 rounded-xl bg-sky-900/50 hover:bg-sky-800/70 border border-sky-500/40 text-sky-300 font-semibold cursor-pointer"
                      >
                        Link as Barista
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => openEditForm(selectedCustomer)}
                      className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold cursor-pointer"
                    >
                      Edit
                    </button>
                    {onDeleteCustomer && (
                      <button
                        type="button"
                        onClick={() => onDeleteCustomer(selectedCustomer.id)}
                        title="Delete customer"
                        className="p-1.5 rounded-xl bg-rose-950/60 hover:bg-rose-900 text-rose-300 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Drink Cadence & Stock Summary */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="p-3 rounded-xl bg-decent-dark border border-decent-border/70">
                    <div className="text-[10px] font-mono uppercase text-amber-300 font-bold">
                      Drink History &amp; Cadence
                    </div>
                    <div className="text-sm font-bold text-white mt-1">
                      {selectedCustomer.totalDrinksServed} drinks served
                    </div>
                    <div className="text-[11px] text-decent-muted">
                      {cadence?.label || "No drinks logged yet"}
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-decent-dark border border-decent-border/70">
                    <div className="text-[10px] font-mono uppercase text-emerald-300 font-bold flex items-center space-x-1">
                      <Sparkles className="w-3 h-3" />
                      <span>Cellar Match</span>
                    </div>
                    {stockMatch.exactBean ? (
                      <div className="mt-1">
                        <div className="font-bold text-white truncate">
                          {stockMatch.exactBean.name}
                        </div>
                        <div className="text-[11px] text-emerald-300">
                          Favorite in stock: {stockMatch.exactBean.remainingGrams.toFixed(0)}g
                        </div>
                      </div>
                    ) : stockMatch.recommendedBean ? (
                      <div className="mt-1">
                        <div className="font-bold text-white truncate">
                          {stockMatch.recommendedBean.name}
                        </div>
                        <div className="text-[11px] text-amber-300">
                          Terroir match ({stockMatch.matchedTags.join(", ")})
                        </div>
                      </div>
                    ) : (
                      <div className="text-[11px] text-decent-muted mt-1">
                        No favorite bean / terroir match in stock
                      </div>
                    )}
                  </div>
                </div>

                {selectedCustomer.notes && (
                  <div className="p-2.5 rounded-xl bg-decent-dark/70 border border-decent-border/60 text-slate-300 italic">
                    &ldquo;{selectedCustomer.notes}&rdquo;
                  </div>
                )}

                {/* Primary Serve Actions */}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onServeCustomer(selectedCustomer, true);
                      onClose();
                    }}
                    className="flex-1 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center justify-center space-x-1.5 cursor-pointer"
                  >
                    <Coffee className="w-4 h-4" />
                    <span>Serve &amp; Load Their Usual</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onServeCustomer(selectedCustomer, false);
                      onClose();
                    }}
                    className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 font-semibold flex items-center space-x-1.5 cursor-pointer"
                  >
                    <UserCheck className="w-4 h-4 text-emerald-400" />
                    <span>Serve Only</span>
                  </button>
                </div>

                {/* Downloadable Customer QR Badge */}
                <div className="p-3 rounded-xl bg-decent-dark border border-decent-border/70 flex items-center justify-between gap-3">
                  <div className="flex items-center space-x-3">
                    {customerIdQrUrl && (
                      <div className="w-16 h-16 rounded-lg bg-white p-1 shrink-0">
                        <img src={customerIdQrUrl} alt="Customer QR" className="w-full h-full" />
                      </div>
                    )}
                    <div>
                      <div className="font-bold text-white">Customer ID QR Badge</div>
                      <div className="text-[10px] font-mono text-decent-muted">
                        {selectedCustomer.qrToken}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDownloadCustomerIdPng(selectedCustomer)}
                    className="px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center space-x-1 cursor-pointer shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{buildIdentityQrFilename(selectedCustomer.fullName)}</span>
                  </button>
                </div>

                {/* Customer Past Drinks */}
                {customerShots.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <div className="text-[10px] font-mono uppercase tracking-wider text-decent-muted">
                      Recent Drinks for {selectedCustomer.fullName}
                    </div>
                    {customerShots.map((s) => (
                      <div
                        key={s.id}
                        className="p-2 rounded-xl bg-decent-dark border border-decent-border/60 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-white truncate">
                            {s.beanName} · {s.profileTitle}
                          </div>
                          <div className="text-[10px] font-mono text-decent-muted">
                            {s.dateFormatted} · {s.actualDose.toFixed(1)}g →{" "}
                            {s.actualYield.toFixed(1)}g
                            {s.rating > 0 ? ` · ★ ${s.rating.toFixed(1)}` : ""}
                          </div>
                        </div>
                        {onRedialShot && (
                          <button
                            type="button"
                            onClick={() => {
                              onRedialShot(s);
                              onClose();
                            }}
                            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold flex items-center space-x-1 cursor-pointer shrink-0"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Re-Dial</span>
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-center space-y-2 text-decent-muted">
                <CheckCircle2 className="w-8 h-8 text-emerald-400/70" />
                <p className="text-xs">Select a customer or add a new drinker to start.</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

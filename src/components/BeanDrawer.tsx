import React, { useState, useMemo, useRef, useEffect, useCallback } from "react";
import { ScrollHintArea } from "./ScrollHintArea.tsx";
import type { PantaBean } from "../types/bean.ts";
import type { ShotRecord } from "../types/shot.ts";
import {
  formatVarietals,
  calculateRestDays,
  createNewBeanEntry,
  deductBeanDose,
  computeAvailableCoffeeSummary,
  computeBeanConsumptionStats,
  formatLocalDateYMD,
  parseLocalDateMidnight,
  normalizeScaScore,
  normalizeSingleDosePortions,
  checkSingleDoseConsistency,
  getVarietalsList,
} from "../types/bean.ts";
import {
  loadEquipmentInventory,
  getFreezerSlowdownFactor,
  type FreezerEquipmentItem,
} from "../types/equipment.ts";
import { BeanSearchIndex } from "../services/beanSearch.ts";
import { useTabletSearchMode } from "../hooks/useTabletSearchMode.ts";
import { buildAvailableLetters, matchesInitialLetter } from "../utils/tabletSearch.ts";
import {
  Search,
  Copy,
  Check,
  X,
  Sparkles,
  Plus,
  Scale,
  Pencil,
  ArrowLeft,
  Coffee,
  Snowflake,
  Sun,
  Mountain,
  Calendar,
  FileText,
  Zap,
  Thermometer,
  AlertTriangle,
  Camera,
} from "lucide-react";
import { renderSquareBagAvatar } from "../services/companionBridge.ts";
import {
  MadballDoserModal,
  type MadballCoffeeContext,
  type MadballApplyResult,
} from "./MadballDoserModal.tsx";

export interface NewBagFormPayload {
  weight: number;
  remainingGrams: number;
  singleDosePortions?: number;
  roastDate: string;
  recommendedRestDays?: number;
  scaScore?: number;
  isFrozen: boolean;
  frozenDate?: string;
  freezerId?: string;
  freezerName?: string;
  freezerTempC?: number;
}

interface BeanDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  beans: PantaBean[];
  shots?: ShotRecord[];
  activeBeanId?: string;
  onSelectBean: (bean: PantaBean) => void;
  onSaveBean: (newBean: PantaBean) => void;
  onAddNewBag?: (bean: PantaBean, bag: NewBagFormPayload) => void;
  embedded?: boolean;
  showMadballDoser?: boolean;
}

const COMMON_PACKAGE_SIZES = [
  { label: "200g", grams: 200 },
  { label: "250g", grams: 250 },
  { label: "300g", grams: 300 },
  { label: "500g", grams: 500 },
  { label: "1kg", grams: 1000 },
  { label: "2kg", grams: 2000 },
];

const POPULAR_ORIGINS = ["Ethiopia", "Colombia", "Panama", "Kenya", "Brazil", "Guatemala", "Costa Rica", "Yemen"];
const COMMON_PROCESSES = ["Washed", "Natural", "Honey", "Anaerobic", "Thermal Shock", "Wet Hulled"];
const ROAST_PROFILES = [
  "Ultra-Light/Nordic",
  "Light",
  "Medium-Light",
  "Medium",
  "Dark",
] as const;

export const BeanDrawer: React.FC<BeanDrawerProps> = ({
  isOpen,
  onClose,
  beans,
  shots = [],
  activeBeanId,
  onSelectBean,
  onSaveBean,
  onAddNewBag,
  embedded = false,
  showMadballDoser = false,
}) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedRoaster, setSelectedRoaster] = useState<string | undefined>(undefined);
  const [selectedLetter, setSelectedLetter] = useState<string | null>(null);
  const [inStockOnly, setInStockOnly] = useState(false);
  const {
    inputRef: searchInputRef,
    isSearchFocused,
    isKeyboardCompactMode,
    handleFocus: handleSearchFocus,
    handleBlur: handleSearchBlur,
    dismissKeyboard,
    handleSearchKeyDown,
    handleListTouchMove,
  } = useTabletSearchMode({ onClearQuery: () => setSearchQuery("") });

  // Add / Edit / Clone / Add New Bag Form State
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingBeanId, setEditingBeanId] = useState<string | null>(null);
  const [isCloningBean, setIsCloningBean] = useState(false);
  const [newBagTargetBeanId, setNewBagTargetBeanId] = useState<string | null>(null);
  const [newBagFallbackBean, setNewBagFallbackBean] = useState<PantaBean | null>(null);
  const newBagTargetBean = useMemo(
    () =>
      newBagTargetBeanId
        ? beans.find((b) => b.id === newBagTargetBeanId) || newBagFallbackBean
        : null,
    [beans, newBagTargetBeanId, newBagFallbackBean]
  );

  const weightSectionRef = useRef<HTMLDivElement | null>(null);
  const singleDoseInputRef = useRef<HTMLInputElement | null>(null);
  const remainingGramsInputRef = useRef<HTMLInputElement | null>(null);

  const [singleDoseWarning, setSingleDoseWarning] = useState<{
    remainingGrams: number;
    singleDosePortions: number;
    desiredDoseGrams: number;
    impliedDoseGrams: number | null;
    reason?: string;
  } | null>(null);
  const [md1ModalState, setMd1ModalState] = useState<{
    context: MadballCoffeeContext;
    beanId?: string;
  } | null>(null);

  // Form Fields (numeric inputs stored as strings so clearing/decimals never snap back mid-typing)
  const [formName, setFormName] = useState("");
  const [formRoaster, setFormRoaster] = useState("");
  const [formCountry, setFormCountry] = useState("Ethiopia");
  const [formRegion, setFormRegion] = useState("");
  const [formFarm, setFormFarm] = useState("");
  const [formVarietal, setFormVarietal] = useState("Kurume, Dega");
  const [formProcess, setFormProcess] = useState("Washed");
  const [formAltitude, setFormAltitude] = useState("");
  const [formCropYear, setFormCropYear] = useState("");
  const [formRoastDate, setFormRoastDate] = useState(() => formatLocalDateYMD());
  const [formRoastProfile, setFormRoastProfile] = useState<"Ultra-Light/Nordic" | "Light" | "Medium-Light" | "Medium" | "Dark">("Light");
  const [formScaScore, setFormScaScore] = useState<string>("");
  const [formTotalGrams, setFormTotalGrams] = useState<string>("250");
  const [formRemainingGrams, setFormRemainingGrams] = useState<string>("250");
  const [formSingleDosePortions, setFormSingleDosePortions] = useState<string>("");
  const [formTargetDose, setFormTargetDose] = useState<string>("18.0");
  const [formTargetYield, setFormTargetYield] = useState<string>("36.0");
  const [formTargetGrind, setFormTargetGrind] = useState("4.2");
  const [formPreferredBasket, setFormPreferredBasket] = useState("CB");
  const [formPreferredProfileId, setFormPreferredProfileId] = useState("");
  const [formBaristaNotes, setFormBaristaNotes] = useState("");
  const [formBagImageDataUrl, setFormBagImageDataUrl] = useState("");
  const [formTags, setFormTags] = useState<string[]>(["Floral", "Bergamot", "Stone Fruit"]);
  const [newTagInput, setNewTagInput] = useState("");
  const [isAddingTag, setIsAddingTag] = useState(false);
  const [formRestDays, setFormRestDays] = useState<string>("14");
  const [formIsFrozen, setFormIsFrozen] = useState(false);
  const [formFrozenDate, setFormFrozenDate] = useState(() => formatLocalDateYMD());
  const [formFreezerId, setFormFreezerId] = useState<string>("freezer-std");
  const [formFreezerName, setFormFreezerName] = useState<string>("Standard Freezer");
  const [formFreezerTemp, setFormFreezerTemp] = useState<string>("-18");

  const parsedNumericTemp = Number.parseFloat(formFreezerTemp);
  const safeFreezerTempNum = Number.isFinite(parsedNumericTemp) ? parsedNumericTemp : -18;
  const parsedNumericTotalGrams = Number.parseFloat(formTotalGrams);
  const parsedNumericRemainingGrams = Number.parseFloat(formRemainingGrams);
  const parsedNumericTargetDose = Number.parseFloat(formTargetDose);
  const parsedNumericTargetYield = Number.parseFloat(formTargetYield);
  const parsedNumericRestDays = Number.parseInt(formRestDays, 10);

  const equipmentInv = useMemo(() => loadEquipmentInventory(), [isOpen]);
  const freezersList: FreezerEquipmentItem[] = equipmentInv.freezers;

  const closeFormReset = useCallback(() => {
    setEditingBeanId(null);
    setNewBagTargetBeanId(null);
    setNewBagFallbackBean(null);
    setIsCloningBean(false);
    setSingleDoseWarning(null);
    setNewTagInput("");
    setIsAddingTag(false);
    setIsFormOpen(false);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      closeFormReset();
    }
  }, [isOpen, closeFormReset]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape") return;
      if (singleDoseWarning) {
        setSingleDoseWarning(null);
      } else if (isFormOpen) {
        closeFormReset();
      } else {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, singleDoseWarning, isFormOpen, onClose, closeFormReset]);

  const POPULAR_TASTING_TAGS = [
    "Floral",
    "Bergamot",
    "Jasmine",
    "Stone Fruit",
    "Peach",
    "Citrus",
    "Chocolate",
    "Caramel",
    "Berry",
    "Sweet",
    "Tropical",
    "Honey",
  ];

  const handleAddCoffeeTag = (tag: string) => {
    const trimmed = tag.trim();
    if (!trimmed) return;
    if (!formTags.some((t) => t.toLowerCase() === trimmed.toLowerCase())) {
      setFormTags([...formTags, trimmed]);
    }
    setNewTagInput("");
    setIsAddingTag(false);
  };

  const handleRemoveCoffeeTag = (tagToRemove: string) => {
    setFormTags(formTags.filter((t) => t !== tagToRemove));
  };

  // Available Coffee Summary across in-stock (>0g) beans
  const availableSummary = useMemo(() => computeAvailableCoffeeSummary(beans), [beans]);

  // Inverted search index
  const searchIndex = useMemo(() => new BeanSearchIndex(beans), [beans]);

  // Filtered beans (prioritize active & in-stock lots above 0g historical lots)
  const baseMatchedBeans = useMemo(() => {
    const matched = searchIndex.search(searchQuery, {
      roaster: selectedRoaster,
      inStock: inStockOnly ? true : undefined,
    });
    return [...matched].sort((a, b) => {
      if (a.id === activeBeanId && b.id !== activeBeanId) return -1;
      if (b.id === activeBeanId && a.id !== activeBeanId) return 1;
      const aStock = (a.remainingGrams || 0) > 0 ? 1 : 0;
      const bStock = (b.remainingGrams || 0) > 0 ? 1 : 0;
      return bStock - aStock;
    });
  }, [searchIndex, searchQuery, selectedRoaster, inStockOnly, activeBeanId]);

  const availableLetters = useMemo(
    () => buildAvailableLetters(baseMatchedBeans.flatMap((b) => [b.name, b.roaster])),
    [baseMatchedBeans]
  );

  const filteredBeans = useMemo(() => {
    if (!selectedLetter) return baseMatchedBeans;
    return baseMatchedBeans.filter(
      (b) =>
        matchesInitialLetter(b.name, selectedLetter) ||
        matchesInitialLetter(b.roaster, selectedLetter)
    );
  }, [baseMatchedBeans, selectedLetter]);

  const uniqueRoasters = useMemo(() => searchIndex.getUniqueRoasters(), [searchIndex]);

  if (!isOpen) return null;

  // Open Form to Add Brand New Coffee
  const handleOpenAddForm = () => {
    const todayStr = formatLocalDateYMD();
    setNewBagTargetBeanId(null);
    setNewBagFallbackBean(null);
    setEditingBeanId(null);
    setIsCloningBean(false);
    setSingleDoseWarning(null);
    setNewTagInput("");
    setIsAddingTag(false);
    setFormName("");
    setFormRoaster(uniqueRoasters[0] || "");
    setFormCountry("Ethiopia");
    setFormRegion("");
    setFormFarm("");
    setFormVarietal("Heirloom");
    setFormProcess("Washed");
    setFormAltitude("");
    setFormCropYear(new Date().getFullYear().toString());
    setFormRoastDate(todayStr);
    setFormRoastProfile("Light");
    setFormScaScore("");
    setFormTotalGrams("250");
    setFormRemainingGrams("250");
    setFormSingleDosePortions("");
    setFormTargetDose("18.0");
    setFormTargetYield("36.0");
    setFormTargetGrind("4.0");
    setFormPreferredBasket("CB");
    setFormPreferredProfileId("");
    setFormBaristaNotes("");
    setFormBagImageDataUrl("");
    setFormTags([]);
    setFormRestDays("14");
    setFormIsFrozen(false);
    setFormFrozenDate(todayStr);
    setFormFreezerId(freezersList[0]?.id || "freezer-std");
    setFormFreezerName(freezersList[0]?.name || "Standard Freezer");
    setFormFreezerTemp(String(freezersList[0]?.temperatureC ?? -18));
    setIsFormOpen(true);
  };

  // Open Form to Edit Existing Coffee (Allows fixing typos or adding missing details)
  const handleOpenEditForm = (e: React.MouseEvent, bean: PantaBean) => {
    e.stopPropagation();
    const todayStr = formatLocalDateYMD();
    const isUnweightedZero = bean.weightTracked === false && (bean.totalGrams ?? 0) <= 0;
    const initTotal = isUnweightedZero ? 0 : (bean.totalGrams || 250);
    const initRemaining = isUnweightedZero ? (bean.remainingGrams ?? 0) : (bean.remainingGrams ?? bean.totalGrams ?? 250);
    setNewBagTargetBeanId(null);
    setNewBagFallbackBean(null);
    setEditingBeanId(bean.id);
    setIsCloningBean(false);
    setSingleDoseWarning(null);
    setNewTagInput("");
    setIsAddingTag(false);
    setFormName(bean.name);
    setFormRoaster(bean.roaster);
    setFormCountry(bean.countryOfOrigin);
    setFormRegion(bean.region || "");
    setFormFarm(bean.farm || "");
    setFormVarietal(formatVarietals(bean.varietal));
    setFormProcess(bean.process);
    setFormAltitude(bean.altitude || "");
    setFormCropYear(bean.cropYear || "");
    setFormRoastDate(bean.roastDate);
    setFormRoastProfile(bean.roastProfile || "Light");
    setFormScaScore(typeof bean.scaScore === "number" && bean.scaScore > 0 ? String(bean.scaScore) : "");
    setFormTotalGrams(String(initTotal));
    setFormRemainingGrams(String(initRemaining));
    setFormSingleDosePortions(
      typeof bean.singleDosePortions === "number" ? String(bean.singleDosePortions) : ""
    );
    setFormTargetDose(String(bean.targetDose || 18.0));
    setFormTargetYield(String(bean.targetYield || 36.0));
    setFormTargetGrind(bean.targetGrind || "4.0");
    setFormPreferredBasket(bean.preferredBasket || "CB");
    setFormPreferredProfileId(bean.preferredProfileId || "");
    setFormBaristaNotes(bean.baristaNotes || "");
    setFormBagImageDataUrl(bean.bagImageDataUrl || "");
    const tags = bean.tastingNotes && Array.isArray(bean.tastingNotes) ? [...bean.tastingNotes] : [];
    setFormTags(tags);
    setFormRestDays(String(bean.recommendedRestDays ?? 14));
    setFormIsFrozen(Boolean(bean.isFrozen));
    setFormFrozenDate(bean.frozenDate || bean.roastDate || todayStr);
    setFormFreezerId(bean.freezerId || freezersList[0]?.id || "freezer-std");
    setFormFreezerName(bean.freezerName || freezersList[0]?.name || "Standard Freezer");
    setFormFreezerTemp(String(typeof bean.freezerTempC === "number" ? bean.freezerTempC : (freezersList[0]?.temperatureC ?? -18)));
    setIsFormOpen(true);
  };

  // Open Form to Add a New Bag (Batch) for an existing coffee
  const handleOpenNewBagForm = (e: React.MouseEvent, bean: PantaBean) => {
    e.stopPropagation();
    const todayStr = formatLocalDateYMD();
    setNewBagTargetBeanId(bean.id);
    setNewBagFallbackBean(bean);
    setEditingBeanId(null);
    setIsCloningBean(false);
    setSingleDoseWarning(null);
    setNewTagInput("");
    setIsAddingTag(false);
    setFormName(bean.name);
    setFormRoaster(bean.roaster);
    setFormTotalGrams("250");
    setFormRemainingGrams("250");
    setFormSingleDosePortions("");
    setFormRoastDate(todayStr);
    setFormScaScore(typeof bean.scaScore === "number" && bean.scaScore > 0 ? String(bean.scaScore) : "");
    setFormRestDays(String(bean.recommendedRestDays ?? 14));
    setFormIsFrozen(false);
    setFormFrozenDate(todayStr);
    setFormFreezerId(freezersList[0]?.id || "freezer-std");
    setFormFreezerName(freezersList[0]?.name || "Standard Freezer");
    setFormFreezerTemp(String(freezersList[0]?.temperatureC ?? -18));
    setIsFormOpen(true);
  };

  // Open Form in Clone Mode so user can review/edit weight & single-dose portions before saving
  const handleClone = (e: React.MouseEvent, source: PantaBean) => {
    e.stopPropagation();
    const todayStr = formatLocalDateYMD();
    const clonedTotal = source.totalGrams > 0 ? source.totalGrams : 250;
    setNewBagTargetBeanId(null);
    setNewBagFallbackBean(null);
    setEditingBeanId(null);
    setIsCloningBean(true);
    setSingleDoseWarning(null);
    setNewTagInput("");
    setIsAddingTag(false);
    setFormName(source.name);
    setFormRoaster(source.roaster);
    setFormCountry(source.countryOfOrigin || "Ethiopia");
    setFormRegion(source.region || "");
    setFormFarm(source.farm || "");
    setFormVarietal(formatVarietals(source.varietal));
    setFormProcess(source.process || "Washed");
    setFormAltitude(source.altitude || "");
    setFormCropYear(source.cropYear || "");
    setFormRoastDate(todayStr);
    setFormRoastProfile(source.roastProfile || "Light");
    setFormScaScore(typeof source.scaScore === "number" && source.scaScore > 0 ? String(source.scaScore) : "");
    setFormTotalGrams(String(clonedTotal));
    setFormRemainingGrams(String(clonedTotal));
    setFormSingleDosePortions(
      typeof source.singleDosePortions === "number" ? String(source.singleDosePortions) : ""
    );
    setFormTargetDose(String(source.targetDose || 18.0));
    setFormTargetYield(String(source.targetYield || 36.0));
    setFormTargetGrind(source.targetGrind || "4.0");
    setFormPreferredBasket(source.preferredBasket || "CB");
    setFormPreferredProfileId(source.preferredProfileId || "");
    setFormBaristaNotes(source.baristaNotes || "");
    setFormBagImageDataUrl(source.bagImageDataUrl || "");
    const tags = source.tastingNotes && Array.isArray(source.tastingNotes) ? [...source.tastingNotes] : [];
    setFormTags(tags);
    setFormRestDays(String(source.recommendedRestDays ?? 14));
    setFormIsFrozen(false);
    setFormFrozenDate(todayStr);
    setFormFreezerId(freezersList[0]?.id || "freezer-std");
    setFormFreezerName(freezersList[0]?.name || "Standard Freezer");
    setFormFreezerTemp(String(freezersList[0]?.temperatureC ?? -18));
    setIsFormOpen(true);
  };

  // Quick Dose Decrement (-18g dose & -1 single-dose portion if tracked)
  const handleQuickDeduct = (e: React.MouseEvent, bean: PantaBean) => {
    e.stopPropagation();
    const dose = bean.targetDose || 18.0;
    const updated = deductBeanDose(bean, dose);
    onSaveBean(updated);
  };

  // Commit Save Form after passing or ignoring single-dose consistency checks
  const commitSaveForm = (flushedTagsOverride?: string[]) => {
    const parsedScaScore = normalizeScaScore(formScaScore);
    const parsedSingleDoses = normalizeSingleDosePortions(formSingleDosePortions);
    const safeRestDays =
      Number.isFinite(parsedNumericRestDays) && parsedNumericRestDays >= 0
        ? parsedNumericRestDays
        : 14;
    const safeTargetDose =
      Number.isFinite(parsedNumericTargetDose) && parsedNumericTargetDose > 0
        ? parsedNumericTargetDose
        : 18.0;
    const safeTargetYield =
      Number.isFinite(parsedNumericTargetYield) && parsedNumericTargetYield > 0
        ? parsedNumericTargetYield
        : 36.0;
    const todayStr = formatLocalDateYMD();

    if (newBagTargetBean) {
      const rawRemaining = Math.max(
        0,
        Number.isFinite(parsedNumericRemainingGrams) ? parsedNumericRemainingGrams : 250
      );
      const bagWeight = Math.max(
        Number.isFinite(parsedNumericTotalGrams) && parsedNumericTotalGrams > 0
          ? parsedNumericTotalGrams
          : 250,
        rawRemaining
      );
      if (onAddNewBag) {
        onAddNewBag(newBagTargetBean, {
          weight: bagWeight,
          remainingGrams: rawRemaining,
          singleDosePortions: parsedSingleDoses,
          roastDate: formRoastDate,
          recommendedRestDays: safeRestDays,
          scaScore: parsedScaScore,
          isFrozen: formIsFrozen,
          frozenDate: formIsFrozen ? (formFrozenDate || todayStr) : undefined,
          freezerId: formIsFrozen ? formFreezerId : undefined,
          freezerName: formIsFrozen ? formFreezerName : undefined,
          freezerTempC: formIsFrozen ? safeFreezerTempNum : undefined,
        });
      }
      closeFormReset();
      return;
    }

    const varietalsArray = getVarietalsList(formVarietal);
    const notesArray = flushedTagsOverride ?? formTags;

    if (editingBeanId) {
      const existing = beans.find((b) => b.id === editingBeanId);
      if (existing) {
        const keepUnweightedZero =
          existing.weightTracked === false &&
          (existing.totalGrams ?? 0) <= 0 &&
          (!Number.isFinite(parsedNumericTotalGrams) || parsedNumericTotalGrams <= 0) &&
          (!Number.isFinite(parsedNumericRemainingGrams) || parsedNumericRemainingGrams <= 0);
        const rawRemaining = Math.max(
          0,
          Number.isFinite(parsedNumericRemainingGrams) ? parsedNumericRemainingGrams : 0
        );
        const nextTotal = keepUnweightedZero
          ? 0
          : Math.max(
              Number.isFinite(parsedNumericTotalGrams) && parsedNumericTotalGrams > 0
                ? parsedNumericTotalGrams
                : 250,
              rawRemaining
            );
        const nextRemaining = keepUnweightedZero ? 0 : rawRemaining;
        const nowIso = new Date().toISOString();
        const unfreezingNow = Boolean(existing.isFrozen && !formIsFrozen);
        const resolvedFrozenDate = formIsFrozen ? (formFrozenDate || todayStr) : existing.frozenDate;
        const resolvedThawedDate = formIsFrozen
          ? undefined
          : unfreezingNow
          ? todayStr
          : existing.thawedDate;

        let resolvedTotalGrams = nextTotal;
        let resolvedRemainingGrams = nextRemaining;
        let resolvedBatchId = existing.batchId;
        let nextBatches = existing.batches
          ? existing.batches.map((b) => ({
              ...b,
              ...(b.extras ? { extras: { ...b.extras } } : {}),
            }))
          : undefined;
        if (nextBatches && nextBatches.length > 0) {
          const activeBatch =
            nextBatches.find((b) => b.id === existing.batchId) ||
            nextBatches.find((b) => !b.archived) ||
            nextBatches[0];
          const unarchivedBatches = nextBatches.filter((b) => !b.archived);

          if (unarchivedBatches.length <= 1 && activeBatch) {
            activeBatch.weight = nextTotal;
            activeBatch.weightRemaining = nextRemaining;
            if (nextRemaining > 0) {
              activeBatch.archived = false;
            } else if (!keepUnweightedZero) {
              activeBatch.archived = true;
            }
            activeBatch.singleDosePortions = parsedSingleDoses;
            if (activeBatch.extras || parsedSingleDoses !== undefined) {
              const nextExtras = { ...(activeBatch.extras || {}) };
              if (parsedSingleDoses !== undefined) nextExtras.singleDosePortions = parsedSingleDoses;
              else delete nextExtras.singleDosePortions;
              activeBatch.extras = Object.keys(nextExtras).length > 0 ? nextExtras : undefined;
            }
          } else if (activeBatch) {
            if (Number.isFinite(parsedNumericTotalGrams) && parsedNumericTotalGrams > 0) {
              const prevActiveTotal = Math.round(
                unarchivedBatches.reduce((s, b) => s + (b.weight ?? b.weightRemaining ?? 0), 0) * 10
              ) / 10;
              const totalDelta = Math.round((nextTotal - prevActiveTotal) * 10) / 10;
              if (Math.abs(totalDelta) >= 0.1) {
                activeBatch.weight = Math.max(
                  activeBatch.weightRemaining ?? 0,
                  Math.round(((activeBatch.weight ?? 250) + totalDelta) * 10) / 10
                );
              }
            }
            // Distribute weight delta across active bags FIFO rather than dumping onto Bag 1
            let weightDelta = Math.round((nextRemaining - (existing.remainingGrams ?? 0)) * 10) / 10;
            if (weightDelta < 0) {
              let toDeduct = Math.abs(weightDelta);
              for (const b of unarchivedBatches) {
                if (toDeduct <= 0) break;
                const avail = b.weightRemaining ?? b.weight ?? 0;
                const sub = Math.min(avail, toDeduct);
                b.weightRemaining = Math.max(0, Math.round((avail - sub) * 10) / 10);
                if (b.weightRemaining <= 0) b.archived = true;
                b.updatedAt = nowIso;
                toDeduct = Math.round((toDeduct - sub) * 10) / 10;
              }
            } else if (weightDelta > 0) {
              const prevRem = activeBatch.weightRemaining ?? activeBatch.weight ?? 0;
              const updatedRem = Math.round((prevRem + weightDelta) * 10) / 10;
              activeBatch.weightRemaining = updatedRem;
              if (typeof activeBatch.weight === "number" && updatedRem > activeBatch.weight) {
                activeBatch.weight = updatedRem;
              }
              activeBatch.archived = false;
            }

            // Distribute single-dose portion delta across active bags rather than duplicating total onto Bag 1
            if (parsedSingleDoses === undefined) {
              for (const b of unarchivedBatches) {
                b.singleDosePortions = undefined;
                if (b.extras && "singleDosePortions" in b.extras) {
                  const nextExtras = { ...b.extras };
                  delete nextExtras.singleDosePortions;
                  b.extras = Object.keys(nextExtras).length > 0 ? nextExtras : undefined;
                }
              }
            } else {
              const prevTotalDoses = unarchivedBatches.reduce(
                (s, b) => s + (typeof b.singleDosePortions === "number" ? b.singleDosePortions : 0),
                0
              );
              let doseDelta = parsedSingleDoses - prevTotalDoses;
              if (doseDelta < 0) {
                let toTake = Math.abs(doseDelta);
                for (const b of unarchivedBatches) {
                  if (toTake <= 0) break;
                  const have = typeof b.singleDosePortions === "number" ? b.singleDosePortions : 0;
                  if (have <= 0) continue;
                  const sub = Math.min(have, toTake);
                  b.singleDosePortions = have - sub;
                  b.extras = { ...(b.extras || {}), singleDosePortions: b.singleDosePortions };
                  toTake -= sub;
                }
              } else if (doseDelta > 0) {
                const prevActive = typeof activeBatch.singleDosePortions === "number" ? activeBatch.singleDosePortions : 0;
                activeBatch.singleDosePortions = prevActive + doseDelta;
                activeBatch.extras = { ...(activeBatch.extras || {}), singleDosePortions: activeBatch.singleDosePortions };
              }
            }

            const remainingActive = nextBatches.filter((b) => !b.archived);
            resolvedTotalGrams = Math.round(
              remainingActive.reduce((s, b) => s + (b.weight ?? b.weightRemaining ?? 0), 0) * 10
            ) / 10;
            resolvedRemainingGrams = Math.round(
              remainingActive.reduce((s, b) => s + (b.weightRemaining ?? b.weight ?? 0), 0) * 10
            ) / 10;
          }

          if (activeBatch) {
            activeBatch.roastDate = formRoastDate;
            activeBatch.qualityScore = parsedScaScore;
            activeBatch.frozen = formIsFrozen;
            activeBatch.frozenDate = formIsFrozen
              ? resolvedFrozenDate
              : (activeBatch.frozenDate || existing.frozenDate);
            activeBatch.thawedDate = resolvedThawedDate;
            activeBatch.updatedAt = nowIso;
          }

          if (!formBagImageDataUrl) {
            for (const b of nextBatches) {
              if (b.extras && "bagImageDataUrl" in b.extras) {
                const nextExtras = { ...b.extras };
                delete nextExtras.bagImageDataUrl;
                b.extras = Object.keys(nextExtras).length > 0 ? nextExtras : undefined;
              }
            }
          }

          const currentBatchObj = nextBatches.find((b) => b.id === resolvedBatchId);
          if (!currentBatchObj || currentBatchObj.archived) {
            const firstUnarchived = nextBatches.find((b) => !b.archived);
            if (firstUnarchived) resolvedBatchId = firstUnarchived.id;
          }
        }

        const updated: PantaBean = {
          ...existing,
          batchId: resolvedBatchId,
          name: formName.trim() || "Untitled Lot",
          roaster: formRoaster.trim() || "Unknown Roaster",
          countryOfOrigin: formCountry.trim() || "Single Origin",
          region: formRegion.trim() || undefined,
          farm: formFarm.trim() || undefined,
          varietal: varietalsArray.length > 0 ? varietalsArray : formVarietal,
          process: formProcess.trim() || "Washed",
          altitude: formAltitude.trim() || undefined,
          cropYear: formCropYear.trim() || undefined,
          roastDate: formRoastDate,
          roastProfile: formRoastProfile,
          scaScore: parsedScaScore,
          batches: nextBatches,
          weightTracked: keepUnweightedZero ? false : true,
          archived: resolvedRemainingGrams > 0 ? false : existing.archived,
          totalGrams: resolvedTotalGrams,
          remainingGrams: resolvedRemainingGrams,
          singleDosePortions: parsedSingleDoses,
          targetDose: safeTargetDose,
          targetYield: safeTargetYield,
          targetGrind: formTargetGrind.trim() || "4.0",
          preferredBasket: formPreferredBasket.trim() || undefined,
          preferredProfileId: formPreferredProfileId.trim() || undefined,
          baristaNotes: formBaristaNotes.trim() || undefined,
          bagImageDataUrl: formBagImageDataUrl || undefined,
          tastingNotes: notesArray,
          recommendedRestDays: safeRestDays,
          isFrozen: formIsFrozen,
          frozenDate: resolvedFrozenDate,
          thawedDate: resolvedThawedDate,
          freezerId: formIsFrozen ? formFreezerId : undefined,
          freezerName: formIsFrozen ? formFreezerName : undefined,
          freezerTempC: formIsFrozen ? safeFreezerTempNum : undefined,
          updatedAt: nowIso,
        };
        onSaveBean(updated);
        if (updated.id === activeBeanId) {
          onSelectBean(updated);
        }
      }
    } else {
      const rawRemaining = Math.max(
        0,
        Number.isFinite(parsedNumericRemainingGrams)
          ? parsedNumericRemainingGrams
          : Number.isFinite(parsedNumericTotalGrams) && parsedNumericTotalGrams > 0
          ? parsedNumericTotalGrams
          : 250
      );
      const nextTotal = Math.max(
        Number.isFinite(parsedNumericTotalGrams) && parsedNumericTotalGrams > 0
          ? parsedNumericTotalGrams
          : 250,
        rawRemaining
      );
      const nextRemaining = rawRemaining;
      const newEntry = createNewBeanEntry({
        name: formName,
        roaster: formRoaster,
        countryOfOrigin: formCountry,
        region: formRegion,
        farm: formFarm,
        varietal: varietalsArray.length > 0 ? varietalsArray : formVarietal,
        process: formProcess,
        altitude: formAltitude,
        cropYear: formCropYear,
        roastDate: formRoastDate,
        roastProfile: formRoastProfile,
        scaScore: parsedScaScore,
        weightTracked: true,
        totalGrams: nextTotal,
        remainingGrams: nextRemaining,
        singleDosePortions: parsedSingleDoses,
        targetDose: safeTargetDose,
        targetYield: safeTargetYield,
        targetGrind: formTargetGrind,
        preferredBasket: formPreferredBasket,
        preferredProfileId: formPreferredProfileId,
        baristaNotes: formBaristaNotes,
        ...(formBagImageDataUrl ? { bagImageDataUrl: formBagImageDataUrl } : {}),
        tastingNotes: notesArray,
        recommendedRestDays: safeRestDays,
        isFrozen: formIsFrozen,
        frozenDate: formIsFrozen ? (formFrozenDate || todayStr) : undefined,
        freezerId: formIsFrozen ? formFreezerId : undefined,
        freezerName: formIsFrozen ? formFreezerName : undefined,
        freezerTempC: formIsFrozen ? safeFreezerTempNum : undefined,
      });

      onSaveBean(newEntry);
      onSelectBean(newEntry);
    }

    closeFormReset();
  };

  // Validate single-dose portion consistency before saving
  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    let flushedTags = formTags;
    const pendingTag = newTagInput.trim();
    if (isAddingTag && pendingTag) {
      if (!flushedTags.some((t) => t.toLowerCase() === pendingTag.toLowerCase())) {
        flushedTags = [...flushedTags, pendingTag];
        setFormTags(flushedTags);
      }
      setNewTagInput("");
      setIsAddingTag(false);
    }

    const parsedSingleDoses = normalizeSingleDosePortions(formSingleDosePortions);
    if (parsedSingleDoses !== undefined) {
      const effectiveRemaining = Math.max(
        0,
        Number.isFinite(parsedNumericRemainingGrams)
          ? parsedNumericRemainingGrams
          : newBagTargetBean
          ? Number.isFinite(parsedNumericTotalGrams) && parsedNumericTotalGrams > 0
            ? parsedNumericTotalGrams
            : 250
          : 0
      );
      const desiredDose = newBagTargetBean
        ? newBagTargetBean.targetDose || 18.0
        : Number.isFinite(parsedNumericTargetDose) && parsedNumericTargetDose > 0
        ? parsedNumericTargetDose
        : 18.0;
      const check = checkSingleDoseConsistency(effectiveRemaining, parsedSingleDoses, desiredDose);
      if (!check.isConsistent) {
        setSingleDoseWarning({
          remainingGrams: effectiveRemaining,
          singleDosePortions: parsedSingleDoses,
          desiredDoseGrams: check.desiredDoseGrams,
          impliedDoseGrams: check.impliedDoseGrams,
          reason: check.reason,
        });
        return;
      }
    }
    commitSaveForm(flushedTags);
  };

  const drawerContent = (
    <div
      className={
        embedded
          ? "w-full h-full flex flex-col min-h-0 bg-slate-900/95 border border-slate-700/80 rounded-2xl p-4 lg:p-5 shadow-2xl overflow-hidden select-none"
          : "w-[520px] h-full bg-decent-surface border-r border-decent-border shadow-2xl flex flex-col p-5 min-h-0 select-none"
      }
    >
        {/* Header with Total Available Weight (auto-collapses during touch keyboard search) */}
        {(isFormOpen || !isKeyboardCompactMode) && (
        <div className="flex items-center justify-between pb-3 border-b border-decent-border/60 shrink-0">
          <div>
            <h2 className="text-base font-bold text-white flex items-center space-x-2">
              <Sparkles className="w-4 h-4 text-amber-400" />
              <span>Coffee Inventory & Dial-in Memory</span>
            </h2>
            <div className="text-xs text-decent-muted flex items-center flex-wrap gap-x-2 mt-0.5">
              <span>{beans.length} in history</span>
              <span>·</span>
              <span className="text-amber-300 font-semibold flex items-center space-x-1">
                <Scale className="w-3 h-3 text-amber-400" />
                <span>Available: {availableSummary.formattedText}</span>
              </span>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            {!isFormOpen && (
              <button
                type="button"
                onClick={handleOpenAddForm}
                className="flex items-center space-x-1 px-3 py-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-bold text-xs shadow-md transition-all active:scale-95 cursor-pointer"
                title="Add a brand new coffee lot from scratch"
              >
                <Plus className="w-3.5 h-3.5 stroke-[3]" />
                <span>Add Coffee</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white border border-slate-600 text-xs font-semibold flex items-center space-x-1 cursor-pointer transition-colors shadow-sm"
              title="Return to cockpit graph"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">Back to Graph</span>
            </button>
          </div>
        </div>
        )}

        {/* VIEW 1: ADD OR EDIT COFFEE FORM */}
        {isFormOpen ? (
          <form onSubmit={handleSaveForm} className="flex-1 flex flex-col overflow-y-auto mt-3 pr-1 space-y-3.5">
            <div className="flex items-center justify-between pb-1 border-b border-decent-border/40">
              <button
                type="button"
                onClick={closeFormReset}
                className="flex items-center space-x-1 text-xs text-decent-muted hover:text-white transition-all cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Inventory</span>
              </button>
              <span className="text-xs font-bold text-amber-400 uppercase tracking-wider">
                {newBagTargetBean
                  ? "Add New Bag"
                  : editingBeanId
                  ? "Edit Coffee Lot"
                  : isCloningBean
                  ? "Clone Coffee Lot"
                  : "Add Brand New Lot"}
              </span>
            </div>

            {newBagTargetBean && (
              <div className="p-3 rounded-xl bg-amber-950/20 border border-amber-500/40 text-xs">
                <div className="font-semibold text-amber-400">{newBagTargetBean.roaster}</div>
                <div className="font-bold text-white text-sm truncate">{newBagTargetBean.name}</div>
                <div className="text-[11px] text-decent-muted mt-0.5 font-mono">
                  Current stock: {Math.round((newBagTargetBean.remainingGrams || 0) * 10) / 10}g
                </div>
              </div>
            )}

            {!newBagTargetBean && (
            <>
            {/* Bag Photo Avatar (Manual camera/file photo crop — zero AI extraction) */}
            <div className="flex items-center space-x-3 p-2.5 rounded-xl bg-decent-dark/60 border border-decent-border/60">
              <label className="w-12 h-12 rounded-xl bg-slate-900 border border-dashed border-amber-400/60 flex flex-col items-center justify-center overflow-hidden cursor-pointer shrink-0">
                {formBagImageDataUrl ? (
                  <img src={formBagImageDataUrl} alt="Coffee bag" className="w-full h-full object-cover" />
                ) : (
                  <>
                    <Camera className="w-4 h-4 text-amber-400" />
                    <span className="text-[8px] text-amber-300 mt-0.5">Bag</span>
                  </>
                )}
                <input
                  type="file"
                  accept="image/*"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    try {
                      const cropped = await renderSquareBagAvatar(file, 224, 0.78);
                      setFormBagImageDataUrl(cropped);
                    } catch {}
                  }}
                  className="hidden"
                />
              </label>
              <div className="flex-1 min-w-0">
                <div className="text-[11px] font-semibold text-white">Coffee Bag Photo</div>
                <div className="text-[10px] text-decent-muted">
                  Optional square thumbnail shown on your Bean Cellar &amp; Left Pane card.
                </div>
              </div>
              {formBagImageDataUrl && (
                <button
                  type="button"
                  onClick={() => setFormBagImageDataUrl("")}
                  className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[10px] text-slate-300 cursor-pointer shrink-0"
                >
                  Clear
                </button>
              )}
            </div>

            {/* Coffee Name & Roaster */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-decent-muted uppercase tracking-wider mb-1">
                  Coffee / Lot Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Worka Sakaro, Pink Bourbon"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl bg-decent-dark border border-decent-border text-xs text-white placeholder-decent-muted/60 focus:outline-none focus:border-amber-500/80"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-decent-muted uppercase tracking-wider mb-1">
                  Roaster *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Sey, April, Onyx"
                  value={formRoaster}
                  onChange={(e) => setFormRoaster(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl bg-decent-dark border border-decent-border text-xs text-white placeholder-decent-muted/60 focus:outline-none focus:border-amber-500/80"
                />
              </div>
            </div>

            {/* Country of Origin & Quick Origin Chips */}
            <div>
              <label className="block text-[11px] font-semibold text-decent-muted uppercase tracking-wider mb-1">
                Country of Origin *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Ethiopia, Colombia"
                value={formCountry}
                onChange={(e) => setFormCountry(e.target.value)}
                className="w-full px-3 py-1.5 rounded-xl bg-decent-dark border border-decent-border text-xs text-white placeholder-decent-muted/60 focus:outline-none focus:border-amber-500/80"
              />
              <div className="flex flex-wrap gap-1 mt-1.5">
                {POPULAR_ORIGINS.map((orig) => (
                  <button
                    key={orig}
                    type="button"
                    onClick={() => setFormCountry(orig)}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-medium border transition-all ${
                      formCountry === orig
                        ? "bg-amber-500/30 text-amber-300 border-amber-500/80"
                        : "bg-decent-dark text-decent-muted border-decent-border hover:border-slate-500"
                    }`}
                  >
                    {orig}
                  </button>
                ))}
              </div>
            </div>

            {/* Region & Farm / Producer (Separate inputs for clean typo fixing & missing info) */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-decent-muted uppercase tracking-wider mb-1">
                  Region / Washing Station
                </label>
                <input
                  type="text"
                  placeholder="e.g. Gedeb, Yirgacheffe, Cauca"
                  value={formRegion}
                  onChange={(e) => setFormRegion(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl bg-decent-dark border border-decent-border text-xs text-white placeholder-decent-muted/60 focus:outline-none focus:border-amber-500/80"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-decent-muted uppercase tracking-wider mb-1">
                  Farm / Estate / Producer
                </label>
                <input
                  type="text"
                  placeholder="e.g. Finca El Paraiso, Worka Co-op"
                  value={formFarm}
                  onChange={(e) => setFormFarm(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl bg-decent-dark border border-decent-border text-xs text-white placeholder-decent-muted/60 focus:outline-none focus:border-amber-500/80"
                />
              </div>
            </div>

            {/* Altitude, Harvest Crop Year & SCA Score */}
            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-decent-muted uppercase tracking-wider mb-1 flex items-center space-x-1">
                  <Mountain className="w-3 h-3 text-cyan-400" />
                  <span>Altitude</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. 2100m"
                  value={formAltitude}
                  onChange={(e) => setFormAltitude(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl bg-decent-dark border border-decent-border text-xs text-white placeholder-decent-muted/60 focus:outline-none focus:border-amber-500/80 font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-decent-muted uppercase tracking-wider mb-1 flex items-center space-x-1">
                  <Calendar className="w-3 h-3 text-amber-400" />
                  <span>Crop Year</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. 2024"
                  value={formCropYear}
                  onChange={(e) => setFormCropYear(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl bg-decent-dark border border-decent-border text-xs text-white placeholder-decent-muted/60 focus:outline-none focus:border-amber-500/80 font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-decent-muted uppercase tracking-wider mb-1 flex items-center space-x-1">
                  <Sparkles className="w-3 h-3 text-emerald-400" />
                  <span>SCA Score</span>
                </label>
                <input
                  type="number"
                  min="50"
                  max="100"
                  step="0.25"
                  placeholder="e.g. 87.5"
                  value={formScaScore}
                  onChange={(e) => setFormScaScore(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl bg-decent-dark border border-decent-border text-xs text-emerald-300 font-bold placeholder-decent-muted/60 focus:outline-none focus:border-emerald-400 font-mono"
                />
              </div>
            </div>

            {/* Varietals */}
            <div>
              <label className="block text-[11px] font-semibold text-decent-muted uppercase tracking-wider mb-1">
                Varietals (comma or slash separated)
              </label>
              <input
                type="text"
                placeholder="e.g. Geisha, Pink Bourbon, SL28, SL34"
                value={formVarietal}
                onChange={(e) => setFormVarietal(e.target.value)}
                className="w-full px-3 py-1.5 rounded-xl bg-decent-dark border border-decent-border text-xs text-white placeholder-decent-muted/60 focus:outline-none focus:border-amber-500/80"
              />
            </div>

            {/* Process & Quick Chips */}
            <div>
              <label className="block text-[11px] font-semibold text-decent-muted uppercase tracking-wider mb-1">
                Processing Method
              </label>
              <div className="flex flex-wrap gap-1.5 mb-1.5">
                {COMMON_PROCESSES.map((proc) => (
                  <button
                    key={proc}
                    type="button"
                    onClick={() => setFormProcess(proc)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-all ${
                      formProcess === proc
                        ? "bg-emerald-500/30 text-emerald-300 border-emerald-500/80"
                        : "bg-decent-dark text-decent-muted border-decent-border hover:border-slate-500"
                    }`}
                  >
                    {proc}
                  </button>
                ))}
              </div>
              <input
                type="text"
                placeholder="Or type custom process (e.g. Anaerobic Natural, Koji)"
                value={formProcess}
                onChange={(e) => setFormProcess(e.target.value)}
                className="w-full px-3 py-1.5 rounded-xl bg-decent-dark border border-decent-border text-xs text-white placeholder-decent-muted/60 focus:outline-none focus:border-amber-500/80"
              />
            </div>

            {/* Roast Profile Selector */}
            <div>
              <label className="block text-[11px] font-semibold text-decent-muted uppercase tracking-wider mb-1">
                Roast Profile / Degree
              </label>
              <div className="flex flex-wrap gap-1.5">
                {ROAST_PROFILES.map((profile) => (
                  <button
                    key={profile}
                    type="button"
                    onClick={() => setFormRoastProfile(profile)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-all ${
                      formRoastProfile === profile
                        ? "bg-amber-500/30 text-amber-300 border-amber-500/80"
                        : "bg-decent-dark text-decent-muted border-decent-border hover:border-slate-500"
                    }`}
                  >
                    {profile}
                  </button>
                ))}
              </div>
            </div>
            </>
            )}

            {/* TOTAL AVAILABLE WEIGHT & SINGLE DOSE PORTIONS (Bag vs Canister/Tube Storage) */}
            <div ref={weightSectionRef} className="p-3 rounded-2xl bg-decent-dark/70 border border-decent-border/60 space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-bold text-white flex items-center space-x-1.5">
                  <Scale className="w-3.5 h-3.5 text-amber-400" />
                  <span>Package, Weight & Single Doses</span>
                </span>
                <div className="flex items-center gap-2">
                  {showMadballDoser && (
                    <button
                      type="button"
                      onClick={() => {
                        const targetDoseVal = newBagTargetBean
                          ? newBagTargetBean.targetDose || 18.0
                          : Number.isFinite(parsedNumericTargetDose) && parsedNumericTargetDose > 0
                          ? parsedNumericTargetDose
                          : 18.0;
                        const existingPortionsVal = normalizeSingleDosePortions(formSingleDosePortions) ?? 0;
                        const existingRemainingVal = Number.isFinite(parsedNumericRemainingGrams)
                          ? Math.max(0, parsedNumericRemainingGrams)
                          : 0;
                        const bagTotalVal = Number.isFinite(parsedNumericTotalGrams)
                          ? Math.max(0, parsedNumericTotalGrams)
                          : 0;
                        setMd1ModalState({
                          context: {
                            name: newBagTargetBean ? newBagTargetBean.name : formName.trim() || "New Coffee Lot",
                            roaster: newBagTargetBean ? newBagTargetBean.roaster : formRoaster.trim() || undefined,
                            targetDoseGrams: targetDoseVal,
                            existingPortions: existingPortionsVal,
                            existingRemainingGrams: existingRemainingVal,
                            bagTotalGrams: bagTotalVal,
                            isUndosedBag: existingPortionsVal === 0,
                            defaultDosingMode: "full_bag",
                            mode: "form",
                          },
                        });
                      }}
                      className="px-2.5 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/60 text-cyan-200 font-bold text-[10.5px] flex items-center space-x-1 cursor-pointer transition-all active:scale-95"
                      title="Single-dose this coffee using the Madball MD1 BLE doser"
                    >
                      <Scale className="w-3 h-3 text-cyan-300" />
                      <span>Single-Dose with MD1</span>
                    </button>
                  )}
                  <span className="text-[11px] font-mono text-amber-400 font-bold">
                    {(() => {
                      const dispTotal = Number.isFinite(parsedNumericTotalGrams) && parsedNumericTotalGrams >= 0
                        ? parsedNumericTotalGrams
                        : 0;
                      return dispTotal >= 1000
                        ? `${(dispTotal / 1000).toFixed(2)} kg`
                        : `${dispTotal}g`;
                    })()}{" "}
                    package
                    {normalizeSingleDosePortions(formSingleDosePortions) !== undefined
                      ? ` · ${normalizeSingleDosePortions(formSingleDosePortions)} ${
                          normalizeSingleDosePortions(formSingleDosePortions) === 1 ? "tube" : "tubes"
                        }`
                      : ""}
                  </span>
                </div>
              </div>

              {/* Fast Preset Package Size Chips */}
              <div className="flex flex-wrap gap-1.5">
                {COMMON_PACKAGE_SIZES.map((size) => (
                  <button
                    key={size.label}
                    type="button"
                    onClick={() => {
                      const prevTotalStr = formTotalGrams;
                      setFormTotalGrams(String(size.grams));
                      if (formRemainingGrams === prevTotalStr) {
                        setFormRemainingGrams(String(size.grams));
                      }
                    }}
                    className={`px-2.5 py-1 rounded-xl text-xs font-mono font-bold border transition-all ${
                      parsedNumericTotalGrams === size.grams
                        ? "bg-amber-500 text-slate-950 border-amber-400 shadow-md scale-105"
                        : "bg-decent-surface text-decent-muted border-decent-border hover:border-slate-400"
                    }`}
                  >
                    {size.label}
                  </button>
                ))}
              </div>

              {/* Precise Grams & Single-Dose Portions Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                <div>
                  <label className="block text-[10px] text-decent-muted uppercase tracking-wider mb-0.5">
                    Total Bag Size (g)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="10000"
                    step="0.1"
                    value={formTotalGrams}
                    onChange={(e) => {
                      const nextStr = e.target.value;
                      const prevTotalStr = formTotalGrams;
                      setFormTotalGrams(nextStr);
                      if (formRemainingGrams === prevTotalStr) {
                        setFormRemainingGrams(nextStr);
                      }
                    }}
                    className="w-full px-3 py-1.5 rounded-xl bg-decent-surface border border-decent-border font-mono text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div>
                  <label className="block text-[10px] text-decent-muted uppercase tracking-wider mb-0.5">
                    Currently Available (g)
                  </label>
                  <input
                    ref={remainingGramsInputRef}
                    type="number"
                    min="0"
                    max="10000"
                    step="0.1"
                    value={formRemainingGrams}
                    onChange={(e) => {
                      const nextStr = e.target.value;
                      setFormRemainingGrams(nextStr);
                      const val = Number.parseFloat(nextStr);
                      if (Number.isFinite(val) && val > (Number.isFinite(parsedNumericTotalGrams) ? parsedNumericTotalGrams : 0)) {
                        setFormTotalGrams(nextStr);
                      }
                    }}
                    className="w-full px-3 py-1.5 rounded-xl bg-decent-surface border border-decent-border font-mono text-xs text-emerald-400 font-bold focus:outline-none focus:border-emerald-400"
                  />
                </div>

                <div>
                  <label className="block text-[10px] text-decent-muted uppercase tracking-wider mb-0.5">
                    Single Doses (tubes)
                  </label>
                  <div className="relative flex items-center">
                    <input
                      ref={singleDoseInputRef}
                      type="number"
                      min="0"
                      max="500"
                      step="1"
                      placeholder="Bag (optional)"
                      value={formSingleDosePortions}
                      onChange={(e) => setFormSingleDosePortions(e.target.value)}
                      className="w-full px-3 py-1.5 pr-7 rounded-xl bg-decent-surface border border-decent-border font-mono text-xs text-cyan-300 font-bold placeholder-decent-muted/50 focus:outline-none focus:border-cyan-400"
                    />
                    {formSingleDosePortions !== "" && (
                      <button
                        type="button"
                        onClick={() => setFormSingleDosePortions("")}
                        title="Clear single doses (use bag storage)"
                        className="absolute right-2 text-decent-muted hover:text-white text-xs font-bold cursor-pointer"
                      >
                        ×
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Live Single-Dose Consistency Indicator */}
              {(() => {
                const parsedDoses = normalizeSingleDosePortions(formSingleDosePortions);
                if (parsedDoses === undefined) return null;
                const desiredDose = newBagTargetBean
                  ? newBagTargetBean.targetDose || 18.0
                  : Number.isFinite(parsedNumericTargetDose) && parsedNumericTargetDose > 0
                  ? parsedNumericTargetDose
                  : 18.0;
                const remNum = Number.isFinite(parsedNumericRemainingGrams) ? Math.max(0, parsedNumericRemainingGrams) : 0;
                const check = checkSingleDoseConsistency(
                  remNum,
                  parsedDoses,
                  desiredDose
                );
                return (
                  <div
                    className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-mono flex items-center justify-between gap-2 ${
                      check.isConsistent
                        ? "bg-cyan-950/30 border-cyan-500/40 text-cyan-300"
                        : "bg-amber-950/40 border-amber-500/60 text-amber-300"
                    }`}
                  >
                    <span className="flex items-center space-x-1.5 min-w-0">
                      {!check.isConsistent && (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      )}
                      <span className="truncate">
                        {parsedDoses > 0 && check.impliedDoseGrams !== null
                          ? `${Math.round(remNum * 10) / 10}g ÷ ${parsedDoses} ${
                              parsedDoses === 1 ? "dose" : "doses"
                            } = ${check.impliedDoseGrams.toFixed(1)}g/dose (target: ${check.desiredDoseGrams.toFixed(
                              1
                            )}g)`
                          : check.reason || `0 doses (${Math.round(remNum * 10) / 10}g)`}
                      </span>
                    </span>
                    <span className="text-[10px] uppercase tracking-wider font-bold shrink-0">
                      {check.isConsistent ? "Match" : "Check #"}
                    </span>
                  </div>
                );
              })()}
            </div>

            {/* Roast Date, Rest Days (& SCA Score in Add New Bag mode) */}
            <div className={`grid gap-3 ${newBagTargetBean ? "grid-cols-3" : "grid-cols-2"}`}>
              <div>
                <label className="block text-[11px] font-semibold text-decent-muted uppercase tracking-wider mb-1">
                  Roast Date
                </label>
                <input
                  type="date"
                  value={formRoastDate}
                  onChange={(e) => setFormRoastDate(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl bg-decent-dark border border-decent-border text-xs text-white focus:outline-none focus:border-amber-500/80 font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-decent-muted uppercase tracking-wider mb-1">
                  Rec. Rest Window (Days)
                </label>
                <input
                  type="number"
                  min="0"
                  max="90"
                  value={formRestDays}
                  onChange={(e) => setFormRestDays(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl bg-decent-dark border border-decent-border text-xs text-white font-mono focus:outline-none focus:border-amber-500/80"
                />
              </div>

              {newBagTargetBean && (
                <div>
                  <label className="block text-[11px] font-semibold text-decent-muted uppercase tracking-wider mb-1 flex items-center space-x-1">
                    <Sparkles className="w-3 h-3 text-emerald-400" />
                    <span>SCA Score</span>
                  </label>
                  <input
                    type="number"
                    min="50"
                    max="100"
                    step="0.25"
                    placeholder="e.g. 87.5"
                    value={formScaScore}
                    onChange={(e) => setFormScaScore(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-xl bg-decent-dark border border-decent-border text-xs text-emerald-300 font-bold placeholder-decent-muted/60 focus:outline-none focus:border-emerald-400 font-mono"
                  />
                </div>
              )}
            </div>

            {/* Dial-in Target Dose, Yield & Grind */}
            {!newBagTargetBean && (
            <>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[10px] text-decent-muted uppercase tracking-wider mb-0.5">
                  Target Dose (g)
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={formTargetDose}
                  onChange={(e) => setFormTargetDose(e.target.value)}
                  className="w-full px-2 py-1.5 rounded-xl bg-decent-dark border border-decent-border font-mono text-xs text-white focus:outline-none focus:border-amber-500/80"
                />
              </div>

              <div>
                <label className="block text-[10px] text-decent-muted uppercase tracking-wider mb-0.5">
                  Target Yield (g)
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={formTargetYield}
                  onChange={(e) => setFormTargetYield(e.target.value)}
                  className="w-full px-2 py-1.5 rounded-xl bg-decent-dark border border-decent-border font-mono text-xs text-white focus:outline-none focus:border-amber-500/80"
                />
              </div>

              <div>
                <label className="block text-[10px] text-decent-muted uppercase tracking-wider mb-0.5">
                  Grind Setting
                </label>
                <input
                  type="text"
                  placeholder="e.g. 4.2"
                  value={formTargetGrind}
                  onChange={(e) => setFormTargetGrind(e.target.value)}
                  className="w-full px-2 py-1.5 rounded-xl bg-decent-dark border border-decent-border font-mono text-xs text-white focus:outline-none focus:border-amber-500/80"
                />
              </div>
            </div>

            {/* Associated Tags / Tasting Notes (Wrapped lines with Add & Remove) */}
            <div>
              <label className="block text-[11px] font-semibold text-decent-muted uppercase tracking-wider mb-1.5 flex items-center justify-between">
                <span>Associated Coffee Tags / Tasting Notes</span>
                <span className="text-[10px] text-amber-400 font-mono">
                  {formTags.length} {formTags.length === 1 ? "tag" : "tags"}
                </span>
              </label>

              {/* Active Tags with Remove button */}
              <div className="flex flex-wrap gap-1.5 p-2 rounded-xl bg-decent-dark/80 border border-decent-border/60 min-h-[42px] items-center">
                {formTags.length === 0 && !isAddingTag && (
                  <span className="text-[11px] text-decent-muted italic">
                    No tags associated yet. Add custom tags below or pick from suggestions.
                  </span>
                )}
                {formTags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/40"
                  >
                    <span>{tag}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveCoffeeTag(tag)}
                      className="ml-1.5 w-3.5 h-3.5 rounded-full hover:bg-rose-600 hover:text-white flex items-center justify-center text-[11px] font-bold text-amber-400 transition-colors cursor-pointer"
                      title={`Remove tag "${tag}"`}
                    >
                      ×
                    </button>
                  </span>
                ))}

                {/* Inline Add Tag Input */}
                {isAddingTag ? (
                  <div className="inline-flex items-center space-x-1 bg-decent-card px-2 py-0.5 rounded-lg border border-amber-500/50">
                    <input
                      type="text"
                      autoFocus
                      placeholder="Tag descriptor..."
                      value={newTagInput}
                      onChange={(e) => setNewTagInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddCoffeeTag(newTagInput);
                        } else if (e.key === "Escape") {
                          setIsAddingTag(false);
                        }
                      }}
                      className="w-24 bg-transparent text-xs text-white focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleAddCoffeeTag(newTagInput)}
                      className="text-amber-400 hover:text-amber-300 text-xs font-bold cursor-pointer"
                    >
                      <Check className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsAddingTag(false)}
                      className="text-decent-muted hover:text-white text-xs cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsAddingTag(true)}
                    className="px-2 py-1 text-xs font-semibold rounded-lg border border-dashed border-amber-500/50 text-amber-300/80 hover:text-amber-300 hover:border-amber-400 flex items-center space-x-1 cursor-pointer transition-all"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add Tag</span>
                  </button>
                )}
              </div>

              {/* Quick Popular Descriptor Suggestions */}
              <div className="flex flex-wrap gap-1 mt-2">
                <span className="text-[10px] text-decent-muted mr-1 self-center uppercase">Suggestions:</span>
                {POPULAR_TASTING_TAGS.map((tag) => {
                  const isAlreadyAdded = formTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      disabled={isAlreadyAdded}
                      onClick={() => handleAddCoffeeTag(tag)}
                      className={`px-2 py-0.5 rounded-md text-[10.5px] border transition-all cursor-pointer ${
                        isAlreadyAdded
                          ? "opacity-35 bg-decent-dark text-decent-muted border-decent-border/40 cursor-not-allowed"
                          : "bg-decent-dark text-slate-300 border-decent-border hover:border-amber-500/50 hover:text-amber-300 active:scale-95"
                      }`}
                    >
                      + {tag}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Equipment Pairing: Preferred Basket & Extraction Profile */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-decent-muted uppercase tracking-wider mb-1">
                  Preferred Basket
                </label>
                <input
                  type="text"
                  placeholder="e.g. CB, NB, IMS 18g, Wafo"
                  value={formPreferredBasket}
                  onChange={(e) => setFormPreferredBasket(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl bg-decent-dark border border-decent-border text-xs text-white placeholder-decent-muted/60 focus:outline-none focus:border-amber-500/80 font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-decent-muted uppercase tracking-wider mb-1">
                  Preferred Profile ID / Name
                </label>
                <input
                  type="text"
                  placeholder="e.g. sey-flow, strega-plus"
                  value={formPreferredProfileId}
                  onChange={(e) => setFormPreferredProfileId(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl bg-decent-dark border border-decent-border text-xs text-white placeholder-decent-muted/60 focus:outline-none focus:border-amber-500/80 font-mono"
                />
              </div>
            </div>
            </>
            )}

            {/* Storage Method Selection (Room Temperature vs Freezer Stasis) */}
            <div>
              <label className="block text-[11px] font-semibold text-decent-muted uppercase tracking-wider mb-1">
                Storage Method
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setFormIsFrozen(false)}
                  className={`p-2.5 rounded-xl border flex items-center justify-between transition-all cursor-pointer ${
                    !formIsFrozen
                      ? "bg-amber-500/20 text-amber-300 border-amber-500/90 shadow-sm"
                      : "bg-decent-dark text-decent-muted border-decent-border hover:border-slate-500"
                  }`}
                >
                  <div className="flex items-center space-x-2">
                    <Sun className={`w-4 h-4 ${!formIsFrozen ? "text-amber-400" : "text-decent-muted"}`} />
                    <div className="text-left">
                      <div className="text-xs font-semibold text-white">Room Temperature</div>
                      <div className="text-[10px] text-decent-muted font-normal">Ambient bar storage</div>
                    </div>
                  </div>
                  {!formIsFrozen && <Check className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setFormIsFrozen(true);
                    if (!formFrozenDate) {
                      setFormFrozenDate(formatLocalDateYMD());
                    }
                  }}
                  className={`p-2.5 rounded-xl border flex items-center justify-between transition-all cursor-pointer ${
                    formIsFrozen
                      ? "bg-cyan-500/20 text-cyan-300 border-cyan-400/90 shadow-sm"
                      : "bg-decent-dark text-decent-muted border-decent-border hover:border-slate-500"
                  }`}
                >
                  <div className="flex items-center space-x-2">
                    <Snowflake className={`w-4 h-4 ${formIsFrozen ? "text-cyan-400 animate-pulse" : "text-decent-muted"}`} />
                    <div className="text-left">
                      <div className="text-xs font-semibold text-white">Freezer Storage</div>
                      <div className="text-[10px] text-cyan-300/80 font-normal">Deep freeze stasis</div>
                    </div>
                  </div>
                  {formIsFrozen && <Check className="w-3.5 h-3.5 text-cyan-400 shrink-0" />}
                </button>
              </div>

              {/* Multi-Freezer & Cabin Temperature Configuration (Visible when Freezer Storage is selected) */}
              {formIsFrozen && (
                <div className="mt-2.5 p-3.5 rounded-xl bg-cyan-950/25 border border-cyan-500/40 space-y-3 animate-in fade-in duration-200">
                  {/* Multi-Freezer Selection */}
                  <div>
                    <label className="text-[11px] font-semibold text-cyan-300 uppercase tracking-wider flex items-center justify-between mb-1.5">
                      <span className="flex items-center space-x-1.5">
                        <Snowflake className="w-3.5 h-3.5 text-cyan-400" />
                        <span>Select Cold Storage Unit</span>
                      </span>
                      <span className="text-[10px] text-cyan-400 font-mono">
                        {freezersList.length} {freezersList.length === 1 ? "unit" : "units"} available
                      </span>
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {freezersList.map((f) => {
                        const isChosen = formFreezerId === f.id;
                        return (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => {
                              setFormFreezerId(f.id);
                              setFormFreezerName(f.name);
                              setFormFreezerTemp(String(f.temperatureC));
                            }}
                            className={`p-2 rounded-lg border text-left transition-all cursor-pointer ${
                              isChosen
                                ? "bg-cyan-500/30 text-white border-cyan-400 shadow-sm"
                                : "bg-decent-dark text-decent-muted border-decent-border hover:border-slate-500 hover:text-white"
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold">{f.name}</span>
                              <span className="text-[10px] font-mono text-cyan-400">{f.temperatureC}°C</span>
                            </div>
                            <div className="text-[10px] text-cyan-300/70 mt-0.5">
                              {getFreezerSlowdownFactor(f.temperatureC)}× slowdown
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Cabin Temperature & Slowdown Factor Readout */}
                  <div className="p-2.5 rounded-lg bg-decent-dark border border-cyan-500/30 flex items-center justify-between">
                    <div className="flex items-center space-x-2">
                      <Thermometer className="w-4 h-4 text-cyan-400 shrink-0" />
                      <div>
                        <div className="text-xs font-medium text-white flex items-center space-x-1.5">
                          <span>Cabin Temperature:</span>
                          <span className="font-mono text-cyan-300 font-bold">{safeFreezerTempNum}°C</span>
                        </div>
                        <div className="text-[10px] text-cyan-200/80">
                          {(() => {
                            const factor = getFreezerSlowdownFactor(safeFreezerTempNum);
                            return `Slows aging by ${factor}× (${factor} days frozen = 1 day room temp)`;
                          })()}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center space-x-1.5">
                      <input
                        type="number"
                        step="1"
                        max="0"
                        min="-100"
                        value={formFreezerTemp}
                        onChange={(e) => setFormFreezerTemp(e.target.value)}
                        className="w-16 px-2 py-1 rounded bg-black/60 border border-cyan-500/50 text-xs font-mono text-cyan-300 text-center focus:outline-none focus:border-cyan-400"
                      />
                      <span className="text-xs text-decent-muted">°C</span>
                    </div>
                  </div>

                  {/* Date Put in Freezer */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-semibold text-cyan-300 uppercase tracking-wider flex items-center space-x-1.5">
                        <Calendar className="w-3.5 h-3.5 text-cyan-400" />
                        <span>Date Put in Freezer</span>
                      </label>
                      {formFrozenDate && (
                        <span className="text-[10.5px] font-mono text-cyan-400 font-semibold">
                          {(() => {
                            const todayMid = parseLocalDateMidnight(formatLocalDateYMD()) ?? Date.now();
                            const fDate = parseLocalDateMidnight(formFrozenDate);
                            const diff = fDate !== null
                              ? Math.max(0, Math.round((todayMid - fDate) / (1000 * 60 * 60 * 24)))
                              : 0;
                            return `${diff} ${diff === 1 ? "day" : "days"} in freezer`;
                          })()}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center space-x-2">
                      <div className="relative flex-1">
                        <input
                          type="date"
                          value={formFrozenDate}
                          max={formatLocalDateYMD()}
                          onChange={(e) => setFormFrozenDate(e.target.value)}
                          className="w-full px-3 py-1.5 rounded-lg bg-decent-dark border border-cyan-500/50 text-xs font-mono text-white focus:outline-none focus:border-cyan-400 transition-colors"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => setFormFrozenDate(formatLocalDateYMD())}
                        className="px-2.5 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-xs font-semibold text-cyan-300 transition-all active:scale-95 cursor-pointer shrink-0"
                      >
                        Today
                      </button>
                    </div>
                  </div>

                  {/* Live Physiological Actual Aging Preview */}
                  {(() => {
                    const todayMid = parseLocalDateMidnight(formatLocalDateYMD()) ?? Date.now();
                    const roastParsed = parseLocalDateMidnight(formRoastDate);
                    const roastTime = roastParsed ?? todayMid;
                    const frozenParsed = parseLocalDateMidnight(formFrozenDate);
                    const frozenTime = frozenParsed ?? todayMid;
                    const dayMs = 1000 * 60 * 60 * 24;
                    const totalDaysSinceRoast = Math.max(0, Math.round((todayMid - roastTime) / dayMs));
                    const daysRoomRest = Math.max(0, Math.round((Math.min(todayMid, frozenTime) - roastTime) / dayMs));
                    const daysFrozen = Math.max(0, Math.round((todayMid - Math.max(roastTime, frozenTime)) / dayMs));
                    const factor = getFreezerSlowdownFactor(safeFreezerTempNum);
                    const actualAge = Math.round((daysRoomRest + daysFrozen / factor) * 10) / 10;

                    return (
                      <div className="p-2.5 rounded-lg bg-emerald-950/30 border border-emerald-500/40 text-emerald-300">
                        <div className="flex items-center space-x-1.5 text-xs font-bold">
                          <Zap className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Calculated Actual Aging: ~{actualAge} days</span>
                          <span className="text-emerald-400/70 font-normal font-mono">(vs {totalDaysSinceRoast} calendar days)</span>
                        </div>
                        <div className="text-[10.5px] text-emerald-300/80 mt-1 font-mono">
                          Room rest: {daysRoomRest}d · Frozen: {daysFrozen}d at {safeFreezerTempNum}°C ({factor}× slowdown)
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>

            {/* Barista Puck Prep Notes */}
            {!newBagTargetBean && (
            <div>
              <label className="block text-[11px] font-semibold text-decent-muted uppercase tracking-wider mb-1 flex items-center space-x-1">
                <FileText className="w-3 h-3 text-amber-400" />
                <span>Barista Puck Prep & Dial-in Notes</span>
              </label>
              <textarea
                rows={2}
                placeholder="e.g. Bottom paper filter, 100°C water, gentle tamp, 15s preinfusion..."
                value={formBaristaNotes}
                onChange={(e) => setFormBaristaNotes(e.target.value)}
                className="w-full px-3 py-1.5 rounded-xl bg-decent-dark border border-decent-border text-xs text-white placeholder-decent-muted/60 focus:outline-none focus:border-amber-500/80 resize-none leading-relaxed"
              />
            </div>
            )}

            {/* Submit & Cancel Actions */}
            <div className="pt-2 flex items-center justify-end space-x-2 border-t border-decent-border/50">
              <button
                type="button"
                onClick={closeFormReset}
                className="px-4 py-2 rounded-xl bg-decent-dark border border-decent-border text-xs font-semibold text-decent-muted hover:text-white transition-all cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-bold text-xs shadow-lg transition-all active:scale-95 cursor-pointer"
              >
                {newBagTargetBean
                  ? "Add Bag to Inventory"
                  : editingBeanId
                  ? "Save Changes"
                  : isCloningBean
                  ? "Clone & Save to Inventory"
                  : "Add to Inventory & Activate"}
              </button>
            </div>
          </form>
        ) : (
          /* VIEW 2: COFFEE INVENTORY LIST */
          <>
            {/* Multi-Token Search Bar with Tablet Keyboard Controls */}
            <div className={`${isKeyboardCompactMode ? "mb-2" : "my-2.5"} relative shrink-0`}>
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-decent-muted" />
              <input
                ref={searchInputRef}
                type="text"
                enterKeyHint="search"
                autoComplete="off"
                spellCheck={false}
                onFocus={handleSearchFocus}
                onBlur={handleSearchBlur}
                onKeyDown={handleSearchKeyDown}
                placeholder="Search farm, varietal, roaster, origin, altitude..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-32 py-1.5 rounded-xl bg-decent-dark border border-decent-border text-xs text-white placeholder-decent-muted focus:outline-none focus:border-amber-500/70"
              />
              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center space-x-1.5">
                {isKeyboardCompactMode && (
                  <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] font-mono text-amber-300">
                    {filteredBeans.length}
                  </span>
                )}
                {searchQuery && (
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setSearchQuery("")}
                    aria-label="Clear bean search"
                    className="p-0.5 rounded-md text-decent-muted hover:text-white hover:bg-slate-800 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
                {isSearchFocused && (
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={dismissKeyboard}
                    className="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/50 text-[10.5px] font-bold text-amber-300 hover:bg-amber-500/30 cursor-pointer"
                  >
                    Done
                  </button>
                )}
              </div>
            </div>

            {/* Facet Chips */}
            {!isKeyboardCompactMode && (
            <div className="flex items-center space-x-1.5 overflow-x-auto pb-1.5 mb-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setInStockOnly(!inStockOnly)}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-full border whitespace-nowrap transition-all ${
                  inStockOnly
                    ? "bg-emerald-500/30 text-emerald-300 border-emerald-400"
                    : "bg-decent-dark text-decent-muted border-decent-border"
                }`}
              >
                In Stock Only ({availableSummary.availableCount})
              </button>
              {uniqueRoasters.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setSelectedRoaster(selectedRoaster === r ? undefined : r)}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-full border whitespace-nowrap transition-all ${
                    selectedRoaster === r
                      ? "bg-amber-500/30 text-amber-300 border-amber-400"
                      : "bg-decent-dark text-decent-muted border-decent-border"
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
            )}

            {/* Zero-Keyboard A–Z Quick-Jump Strip */}
            {!isKeyboardCompactMode && availableLetters.length > 1 && (
              <div className="flex items-center gap-1 overflow-x-auto pb-1.5 mb-1.5 shrink-0 no-scrollbar">
                <button
                  type="button"
                  onClick={() => setSelectedLetter(null)}
                  className={`px-2 py-0.5 rounded-md border text-[10px] font-bold shrink-0 cursor-pointer transition-colors ${
                    selectedLetter === null
                      ? "bg-amber-500/25 border-amber-400 text-amber-300"
                      : "bg-decent-dark border-decent-border text-decent-muted hover:text-white"
                  }`}
                >
                  A–Z
                </button>
                {availableLetters.map((letter) => (
                  <button
                    key={letter}
                    type="button"
                    onClick={() => setSelectedLetter((prev) => (prev === letter ? null : letter))}
                    className={`min-w-[24px] px-1.5 py-0.5 rounded-md border text-[10px] font-mono font-bold shrink-0 cursor-pointer transition-colors ${
                      selectedLetter === letter
                        ? "bg-amber-500/30 border-amber-400 text-amber-300"
                        : "bg-decent-dark border-decent-border text-decent-muted hover:text-white"
                    }`}
                  >
                    {letter}
                  </button>
                ))}
              </div>
            )}

            {/* Beans List with Available Weight Indicators */}
            <ScrollHintArea
              className={`flex-1 overflow-y-auto space-y-2.5 pr-1 min-h-0 ${embedded ? "grid grid-cols-1 md:grid-cols-2 gap-2.5 space-y-0" : ""}`}
              contentProps={{ onTouchMove: handleListTouchMove }}
            >
              {filteredBeans.length === 0 ? (
                <div className="md:col-span-2 col-span-full h-48 flex flex-col items-center justify-center text-center p-4 rounded-2xl bg-decent-dark/40 border border-decent-border/40">
                  <Coffee className="w-8 h-8 text-decent-muted mb-2 opacity-50" />
                  <span className="text-xs font-semibold text-white">No matching coffees found</span>
                  <p className="text-[11px] text-decent-muted mt-1 max-w-xs">
                    Try adjusting your search query, or click "+ Add Coffee" above to create a new lot.
                  </p>
                </div>
              ) : (
                filteredBeans.map((b) => {
                  const isSelected = b.id === activeBeanId;
                  const rest = calculateRestDays(b, new Date(), freezersList);
                  const totalGrams = b.totalGrams || 0;
                  const remainingGrams = Math.round((b.remainingGrams ?? 0) * 10) / 10;
                  const denomGrams = totalGrams > 0 ? totalGrams : remainingGrams;
                  const pctRemaining = denomGrams > 0 ? Math.round((remainingGrams / denomGrams) * 100) : 0;
                  const totalLabel = denomGrams >= 1000 ? `${(denomGrams / 1000).toFixed(1)}kg` : `${denomGrams}g`;
                  const stats = computeBeanConsumptionStats(b, shots);
                  const consumedLabel =
                    stats.totalConsumedGrams >= 1000
                      ? `${(stats.totalConsumedGrams / 1000).toFixed(2)}kg`
                      : `${stats.totalConsumedGrams}g`;

                  return (
                    <div
                      key={b.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => {
                        onSelectBean(b);
                        onClose();
                      }}
                      onKeyDown={(ev) => {
                        if (ev.target === ev.currentTarget && (ev.key === "Enter" || ev.key === " ")) {
                          ev.preventDefault();
                          onSelectBean(b);
                          onClose();
                        }
                      }}
                      className={`${isKeyboardCompactMode ? "p-2.5" : "p-3.5"} rounded-2xl border transition-all cursor-pointer ${
                        isSelected
                          ? "bg-amber-950/20 border-amber-500/80 shadow-md"
                          : "bg-decent-card border-decent-border/60 hover:border-slate-500"
                      }`}
                    >
                      {/* Top Row: Roaster, Storage & Days After Roast & Active Badge */}
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="font-semibold text-amber-400 truncate">{b.roaster}</span>
                        <div className="flex items-center space-x-2 shrink-0">
                          {isKeyboardCompactMode ? (
                            <span
                              className={`text-[10.5px] font-mono font-bold px-2 py-0.5 rounded-full bg-decent-dark border border-decent-border ${
                                remainingGrams > 0 ? "text-emerald-400" : "text-slate-400"
                              }`}
                            >
                              {remainingGrams > 0 ? `${remainingGrams}g` : "0g"}
                            </span>
                          ) : (
                          <div className="flex items-center flex-wrap gap-1 text-[10px] px-2 py-0.5 rounded-full bg-decent-dark border border-decent-border">
                            <span className="font-mono text-slate-300 font-medium">{rest.roastAgeText}</span>
                            <span className="text-decent-muted">·</span>
                            <span className={`flex items-center font-semibold ${b.isFrozen ? "text-cyan-400" : "text-amber-300"}`}>
                              {b.isFrozen && <Snowflake className="w-2.5 h-2.5 mr-0.5 text-cyan-400" />}
                              <span>{rest.storageLabel}</span>
                            </span>
                            {b.isFrozen && rest.freezerAgeText && (
                              <>
                                <span className="text-decent-muted">·</span>
                                <span className="text-cyan-300 font-mono font-medium">{rest.freezerAgeText}</span>
                              </>
                            )}
                            {b.isFrozen && rest.actualAgeText && (
                              <>
                                <span className="text-decent-muted">·</span>
                                <span className="text-emerald-400 font-mono font-bold" title="Effective physiological aging based on storage temperature slowdown">
                                  ~{rest.actualAgeText}
                                </span>
                              </>
                            )}
                          </div>
                          )}
                          {isSelected && (
                            <span className="flex items-center text-emerald-400 text-xs font-bold">
                              <Check className="w-3.5 h-3.5 mr-0.5" /> Active
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Bean Name */}
                      <div className="flex items-center space-x-2">
                        {!isKeyboardCompactMode && b.bagImageDataUrl && (
                          <img
                            src={b.bagImageDataUrl}
                            alt={b.name}
                            className="w-8 h-8 rounded-lg object-cover border border-amber-500/40 shrink-0"
                          />
                        )}
                        <div className="text-sm font-bold text-white truncate">{b.name}</div>
                        {b.isFrozen && (
                          <Snowflake className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                        )}
                        {!isKeyboardCompactMode && b.roastProfile && (
                          <span className="text-[9px] px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 font-mono shrink-0">
                            {b.roastProfile}
                          </span>
                        )}
                        {!isKeyboardCompactMode && typeof b.scaScore === "number" && b.scaScore > 0 && (
                          <span className="text-[9.5px] px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 font-mono font-bold shrink-0">
                            SCA {b.scaScore}
                          </span>
                        )}
                      </div>

                      {!isKeyboardCompactMode && (
                        <>
                          {/* Origin & Terroir */}
                          <div className="text-xs text-decent-muted mt-0.5">
                            {b.countryOfOrigin}
                            {b.region ? ` · ${b.region}` : ""}
                            {b.farm ? ` · ${b.farm}` : ""}
                            {b.altitude ? ` · ${b.altitude}` : ""}
                            {b.cropYear ? ` · ${b.cropYear}` : ""}
                          </div>

                          <div className="text-[11px] text-decent-muted mt-0.5">
                            Varietals: <span className="text-slate-300 font-medium">{formatVarietals(b.varietal)}</span> · {b.process}
                          </div>

                          {/* Associated Coffee Tags / Tasting Notes */}
                          {b.tastingNotes && b.tastingNotes.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-1.5">
                              {b.tastingNotes.map((note) => (
                                <span
                                  key={note}
                                  className="text-[9.5px] px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/25"
                                >
                                  {note}
                                </span>
                              ))}
                            </div>
                          )}

                          {/* TOTAL AVAILABLE WEIGHT & PERCENTAGE PROGRESS BAR */}
                          <div className="mt-2 pt-2 border-t border-decent-border/40">
                            <div className="flex items-center justify-between text-xs font-mono">
                              <span className="text-decent-muted flex items-center space-x-1">
                                <Scale className="w-3 h-3 text-amber-400" />
                                <span>Available Weight:</span>
                                {stats.activeBagsCount > 1 && (
                                  <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">
                                    {stats.activeBagsCount} bags
                                  </span>
                                )}
                              </span>
                              {remainingGrams > 0 ? (
                                <span className="font-bold text-white flex items-center gap-1.5 flex-wrap justify-end">
                                  <span>
                                    <span className={remainingGrams < 50 ? "text-red-400" : "text-emerald-400"}>
                                      {remainingGrams}g
                                    </span>{" "}
                                    / {totalLabel}{" "}
                                    <span className="text-[10px] text-decent-muted font-normal">
                                      ({pctRemaining}%)
                                    </span>
                                  </span>
                                  {typeof b.singleDosePortions === "number" && (
                                    <span
                                      className={`text-[10px] px-1.5 py-0.2 rounded border font-bold ${
                                        b.singleDosePortions > 0
                                          ? "bg-cyan-500/15 text-cyan-300 border-cyan-500/35"
                                          : "bg-slate-800/80 text-slate-400 border-slate-700"
                                      }`}
                                    >
                                      {b.singleDosePortions}{" "}
                                      {b.singleDosePortions === 1 ? "dose" : "doses"}
                                    </span>
                                  )}
                                </span>
                              ) : (
                                <span className="font-semibold text-slate-400 flex items-center gap-1.5">
                                  <span>0g · Finished</span>
                                  {typeof b.singleDosePortions === "number" && (
                                    <span
                                      className={`text-[10px] px-1.5 py-0.2 rounded border font-bold ${
                                        b.singleDosePortions > 0
                                          ? "bg-cyan-500/15 text-cyan-300 border-cyan-500/35"
                                          : "bg-slate-800/80 text-slate-400 border-slate-700"
                                      }`}
                                    >
                                      {b.singleDosePortions}{" "}
                                      {b.singleDosePortions === 1 ? "dose" : "doses"}
                                    </span>
                                  )}
                                </span>
                              )}
                            </div>

                            {/* Progress bar */}
                            <div className="w-full bg-decent-dark rounded-full h-1.5 mt-1 overflow-hidden border border-white/5">
                              <div
                                className={`h-full rounded-full transition-all ${
                                  pctRemaining > 45 ? "bg-emerald-500" : pctRemaining > 15 ? "bg-amber-500" : "bg-red-500"
                                }`}
                                style={{ width: `${Math.min(100, Math.max(0, pctRemaining))}%` }}
                              />
                            </div>

                            {/* Active Bag Breakdown by Roast Date when multiple bags are open */}
                            {(() => {
                              const activeBags = (b.batches || []).filter(
                                (batch) => !batch.archived && (batch.weightRemaining ?? batch.weight ?? 0) > 0
                              );
                              if (activeBags.length <= 1) return null;
                              return (
                                <div className="mt-1.5 flex flex-wrap gap-1">
                                  {activeBags.map((bag, bagIdx) => {
                                    const rem = Math.round((bag.weightRemaining ?? bag.weight ?? 0) * 10) / 10;
                                    const label = bag.roastDate ? bag.roastDate.split("T")[0] : `Bag ${bagIdx + 1}`;
                                    return (
                                      <span
                                        key={bag.id}
                                        className="text-[9.5px] font-mono px-1.5 py-0.5 rounded bg-decent-dark/80 border border-decent-border/60 text-slate-300"
                                      >
                                        {label}: <span className="text-emerald-400 font-semibold">{rem}g</span>
                                      </span>
                                    );
                                  })}
                                </div>
                              );
                            })()}

                            {/* Lifetime Consumption History */}
                            {(stats.totalConsumedGrams > 0 || stats.shotCount > 0 || stats.bagsCount > 0) && (
                              <div className="mt-1.5 text-[10.5px] font-mono text-slate-400 flex items-center flex-wrap gap-x-1.5">
                                <span className="text-slate-300 font-semibold">Consumed: {consumedLabel}</span>
                                {stats.bagsCount > 0 && (
                                  <>
                                    <span>·</span>
                                    <span>{stats.bagsCount} {stats.bagsCount === 1 ? "bag" : "bags"}</span>
                                  </>
                                )}
                                {stats.shotCount > 0 && (
                                  <>
                                    <span>·</span>
                                    <span>{stats.shotCount} {stats.shotCount === 1 ? "shot" : "shots"}</span>
                                  </>
                                )}
                              </div>
                            )}
                          </div>

                          {/* Action Bar: Quick -18g dose, + Bag, Edit, Clone */}
                          <div className="mt-2.5 pt-2 border-t border-decent-border/40 flex items-center justify-between">
                            {remainingGrams > 0 || (typeof b.singleDosePortions === "number" && b.singleDosePortions > 0) ? (
                              <button
                                type="button"
                                onClick={(e) => handleQuickDeduct(e, b)}
                                className="text-[10.5px] font-mono text-decent-muted hover:text-white px-2 py-0.5 rounded-md bg-decent-dark hover:bg-slate-800 border border-decent-border transition-all active:scale-95"
                                title="Deduct single shot dose from bag"
                              >
                                {typeof b.singleDosePortions === "number" && b.singleDosePortions > 0
                                  ? `-1 dose (-${Number((b.targetDose || 18.0).toFixed(1))}g)`
                                  : `-${Number((b.targetDose || 18.0).toFixed(1))}g shot`}
                              </button>
                            ) : (
                              <span className="text-[10px] font-mono text-slate-500">Out of stock</span>
                            )}

                            <div className="flex items-center space-x-1.5">
                              {/* Favorite Pin Toggle (for Quick-Switch Bag Shortcut Pills) */}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSaveBean({
                                    ...b,
                                    isFavorite: !b.isFavorite,
                                    updatedAt: new Date().toISOString(),
                                  });
                                }}
                                className={`text-[11px] font-semibold flex items-center px-2 py-1 rounded-lg border transition-all active:scale-95 cursor-pointer ${
                                  b.isFavorite
                                    ? "bg-amber-500/25 border-amber-400/70 text-amber-300"
                                    : "bg-decent-dark border-decent-border text-decent-muted hover:text-amber-300"
                                }`}
                                title={
                                  b.isFavorite
                                    ? "Remove from favorite bag shortcuts"
                                    : "Pin as favorite bag shortcut on the Coffee pane"
                                }
                              >
                                <span className="leading-none">{b.isFavorite ? "★" : "☆"}</span>
                              </button>

                              {/* Single-Dose with Madball MD1 */}
                              {showMadballDoser && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setMd1ModalState({
                                      beanId: b.id,
                                      context: {
                                        name: b.name,
                                        roaster: b.roaster,
                                        targetDoseGrams: b.targetDose || 18.0,
                                        existingPortions: b.singleDosePortions ?? 0,
                                        existingRemainingGrams: b.remainingGrams ?? 0,
                                        bagTotalGrams: b.totalGrams ?? 0,
                                        isUndosedBag: !(typeof b.singleDosePortions === "number" && b.singleDosePortions > 0),
                                        mode: "bean",
                                      },
                                    });
                                  }}
                                  className="text-[11px] font-semibold text-cyan-300 hover:text-cyan-200 flex items-center space-x-1 px-2 py-1 rounded-lg bg-cyan-950/35 border border-cyan-700/40 hover:bg-cyan-900/40 transition-all active:scale-95 cursor-pointer"
                                  title="Single-dose this coffee with the Madball MD1"
                                >
                                  <Scale className="w-3 h-3" />
                                  <span>MD1</span>
                                </button>
                              )}

                              {/* Add New Bag */}
                              {onAddNewBag && (
                                <button
                                  type="button"
                                  onClick={(e) => handleOpenNewBagForm(e, b)}
                                  className="text-[11px] font-semibold text-amber-300 hover:text-amber-200 flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-amber-950/30 border border-amber-700/40 hover:bg-amber-900/40 transition-all active:scale-95"
                                  title="Add another bag of this coffee while keeping consumption history"
                                >
                                  <Plus className="w-3 h-3" />
                                  <span>Bag</span>
                                </button>
                              )}

                              {/* Edit Bean */}
                              <button
                                type="button"
                                onClick={(e) => handleOpenEditForm(e, b)}
                                className="text-[11px] font-semibold text-slate-300 hover:text-white flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-decent-dark hover:bg-slate-800 border border-decent-border transition-all active:scale-95"
                                title="Edit this coffee's parameters or weight"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>Edit</span>
                              </button>

                              {/* Clone as New Batch */}
                              <button
                                type="button"
                                onClick={(e) => handleClone(e, b)}
                                className="text-[11px] font-semibold text-sky-400 hover:text-sky-300 flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-sky-950/40 border border-sky-800/40 hover:bg-sky-900/40 transition-all active:scale-95"
                                title="Clone as new coffee lot"
                              >
                                <Copy className="w-3 h-3" />
                                <span>Clone</span>
                              </button>
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })
              )}
            </ScrollHintArea>
          </>
        )}

        {/* Single-Dose Weight Consistency Warning Modal */}
        {singleDoseWarning && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
            <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-amber-500/70 shadow-2xl p-5 space-y-4">
              <div className="flex items-start space-x-3">
                <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-500/50 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5 text-amber-400" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-white">
                    Single-Dose Weight Mismatch
                  </h3>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {singleDoseWarning.impliedDoseGrams !== null
                      ? `${Math.round(singleDoseWarning.remainingGrams * 10) / 10}g ÷ ${
                          singleDoseWarning.singleDosePortions
                        } ${
                          singleDoseWarning.singleDosePortions === 1 ? "dose" : "doses"
                        } = ${singleDoseWarning.impliedDoseGrams.toFixed(
                          1
                        )}g/dose, which differs from the desired ${singleDoseWarning.desiredDoseGrams.toFixed(
                          1
                        )}g dose.`
                      : singleDoseWarning.reason}
                  </p>
                  <p className="text-[11px] text-decent-muted font-mono">
                    Suggested: {(singleDoseWarning.singleDosePortions * singleDoseWarning.desiredDoseGrams).toFixed(1)}g for{" "}
                    {singleDoseWarning.singleDosePortions}{" "}
                    {singleDoseWarning.singleDosePortions === 1 ? "dose" : "doses"}, or{" "}
                    {Math.max(0, Math.round(singleDoseWarning.remainingGrams / singleDoseWarning.desiredDoseGrams))}{" "}
                    doses for {Math.round(singleDoseWarning.remainingGrams * 10) / 10}g.
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end space-x-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setSingleDoseWarning(null);
                    setTimeout(() => {
                      weightSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
                      singleDoseInputRef.current?.focus();
                    }, 30);
                  }}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow-md transition-all cursor-pointer"
                >
                  Change #
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSingleDoseWarning(null);
                    commitSaveForm();
                  }}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-semibold text-slate-200 hover:text-white transition-all cursor-pointer"
                >
                  Ignore
                </button>
              </div>
            </div>
          </div>
        )}
        {/* Madball MD1 Single-Dose Station Modal */}
        <MadballDoserModal
          isOpen={Boolean(md1ModalState)}
          onClose={() => setMd1ModalState(null)}
          coffeeContext={md1ModalState?.context ?? null}
          onApplyToCoffee={(result: MadballApplyResult) => {
            if (!md1ModalState) return;
            if (md1ModalState.context.mode === "form") {
              setFormSingleDosePortions(String(result.singleDosePortions));
              setFormRemainingGrams(result.totalWeighedGrams.toFixed(1));
              const currTotal = Number.isFinite(parsedNumericTotalGrams) ? parsedNumericTotalGrams : 0;
              if (result.totalWeighedGrams > currTotal) {
                setFormTotalGrams(result.totalWeighedGrams.toFixed(1));
              }
              if (!newBagTargetBean) {
                setFormTargetDose(result.targetDoseGrams.toFixed(1));
              }
              setSingleDoseWarning(null);
            } else if (md1ModalState.beanId) {
              const target = beans.find((b) => b.id === md1ModalState.beanId);
              if (target) {
                if (result.action === "deduct_single") {
                  onSaveBean(deductBeanDose(target, result.addedGrams));
                } else {
                  const nextTotal =
                    result.applyMode === "replace"
                      ? Math.max(target.totalGrams || 0, result.totalWeighedGrams)
                      : Math.max(target.totalGrams || 0, result.totalWeighedGrams);
                  // Keep batches[] in sync with MD1 totals so subsequent deductBeanDose calls never revert inventory
                  let nextBatches = target.batches ? target.batches.map((b) => ({ ...b })) : undefined;
                  if (nextBatches && nextBatches.length > 0) {
                    const activeIdx = nextBatches.findIndex((b) => !b.archived && (b.weightRemaining ?? 0) > 0);
                    const targetIdx = activeIdx >= 0 ? activeIdx : 0;
                    const otherSum = nextBatches.reduce(
                      (sum, b, idx) => (idx === targetIdx || b.archived ? sum : sum + (b.weightRemaining ?? 0)),
                      0
                    );
                    const otherPortions = nextBatches.reduce(
                      (sum, b, idx) => (idx === targetIdx || b.archived ? sum : sum + (b.singleDosePortions ?? 0)),
                      0
                    );
                    const activeRem = Math.max(0, Math.round((result.totalWeighedGrams - otherSum) * 10) / 10);
                    const activePortions = Math.max(0, result.singleDosePortions - otherPortions);
                    nextBatches[targetIdx] = {
                      ...nextBatches[targetIdx],
                      weightRemaining: activeRem,
                      weight: Math.max(nextBatches[targetIdx].weight || 0, activeRem),
                      singleDosePortions: activePortions,
                      archived: activeRem <= 0,
                    };
                  }
                  onSaveBean({
                    ...target,
                    weightTracked: true,
                    singleDosePortions: result.singleDosePortions,
                    remainingGrams: result.totalWeighedGrams,
                    totalGrams: nextTotal,
                    targetDose: result.targetDoseGrams,
                    batches: nextBatches,
                    updatedAt: new Date().toISOString(),
                  });
                }
              }
            }
          }}
        />
    </div>
  );

  if (embedded) {
    return drawerContent;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Coffee Inventory & Dial-in Memory"
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 flex justify-start bg-black/75 backdrop-blur-sm select-none animate-in fade-in duration-150"
    >
      {drawerContent}
    </div>
  );
};

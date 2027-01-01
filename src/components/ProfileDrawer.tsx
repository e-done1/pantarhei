import React, { useState, useMemo, useEffect } from "react";
import { ScrollHintArea } from "./ScrollHintArea.tsx";
import curatedProfilesData from "../assets/profiles/curated_profiles.json";
import type { ProfileItem, ProfileStep, RecentProfileEntry } from "../types/profile.ts";
import type { ShotRecord } from "../types/shot.ts";
import {
  COMMON_PROFILE_CATEGORIES,
  createNewProfile,
  cloneProfile,
  createDefaultProfileSteps,
  loadCustomProfilesFromStorage,
  saveCustomProfilesToStorage,
  compareProfileTitlesAZ,
  deduplicateProfileLibrary,
  loadRecentProfileUsage,
  mergeRecentProfileUsage,
  recordRecentProfileUsage,
  resolveRecentProfiles,
  serializeToDecaidV2,
  serializeToDecaidTcl,
  generateProfileFilename,
} from "../types/profile.ts";
import { decaid } from "../services/decaidConnection.ts";
import { ProfileCurveEditor } from "./ProfileCurveEditor.tsx";
import {
  findBundledOriginalProfile,
  importProfileFromVisualizer,
} from "../utils/visualizerImport.ts";
import { useTabletSearchMode } from "../hooks/useTabletSearchMode.ts";
import { scheduleSettingsBundleSync } from "../services/settingsPersistence.ts";
import {
  buildAvailableLetters,
  isNoteExpandable,
  matchesInitialLetter,
  shouldAutoFocusSearch,
} from "../utils/tabletSearch.ts";
import {
  Search,
  Flame,
  Clock,
  Check,
  X,
  Plus,
  Pencil,
  Copy,
  ArrowLeft,
  Sliders,
  Thermometer,
  Trash2,
  Sparkles,
  Download,
  Eye,
  EyeOff,
} from "lucide-react";

export type { ProfileItem, ProfileStep };

interface ProfileDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  activeProfileTitle: string;
  onSelectProfile: (profile: ProfileItem) => void;
  onSaveProfile?: (profile: ProfileItem) => void;
  shots?: ShotRecord[];
  recentProfileUsage?: RecentProfileEntry[];
  onRecentProfileUsageChange?: (entries: RecentProfileEntry[]) => void;
  hiddenProfileIds?: string[];
  onHiddenProfileIdsChange?: (ids: string[]) => void;
  profileUsageCounts?: Record<string, number>;
  activeBaristaName?: string | null;
  embedded?: boolean;
}

function downloadBlob(filename: string, content: string, mime: string) {
  if (typeof window === "undefined") return;
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const ProfileDrawer: React.FC<ProfileDrawerProps> = ({
  isOpen,
  onClose,
  activeProfileTitle,
  onSelectProfile,
  onSaveProfile,
  shots = [],
  recentProfileUsage,
  onRecentProfileUsageChange,
  hiddenProfileIds: hiddenProfileIdsProp,
  onHiddenProfileIdsChange,
  profileUsageCounts = {},
  activeBaristaName,
  embedded = false,
}) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [selectedLetter, setSelectedLetter] = useState<string | null>(null);
  const [expandedNoteIds, setExpandedNoteIds] = useState<Set<string>>(() => new Set());
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [sortMode, setSortMode] = useState<"az" | "most_used">("az");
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

  const toggleNoteExpanded = (profileId: string) => {
    setExpandedNoteIds((prev) => {
      const next = new Set(prev);
      if (next.has(profileId)) next.delete(profileId);
      else next.add(profileId);
      return next;
    });
  };
  const [localRecentUsage, setLocalRecentUsage] = useState<RecentProfileEntry[]>(() =>
    loadRecentProfileUsage()
  );

  // Profile Visibility Control (Eye icon / Hidden Profile IDs) persisted per-barista or localStorage
  const [localHiddenProfileIds, setLocalHiddenProfileIds] = useState<Set<string>>(() => {
    try {
      const saved = localStorage.getItem("pantarhei_hidden_profile_ids");
      if (saved) return new Set(JSON.parse(saved));
    } catch {}
    return new Set();
  });
  const hiddenProfileIds = useMemo(
    () => (hiddenProfileIdsProp !== undefined ? new Set(hiddenProfileIdsProp) : localHiddenProfileIds),
    [hiddenProfileIdsProp, localHiddenProfileIds]
  );
  const [showHidden, setShowHidden] = useState(false);

  const toggleProfileVisibility = (profileId: string) => {
    const next = new Set(hiddenProfileIds);
    if (next.has(profileId)) {
      next.delete(profileId);
    } else {
      next.add(profileId);
    }
    if (onHiddenProfileIdsChange) {
      onHiddenProfileIdsChange(Array.from(next));
      return;
    }
    setLocalHiddenProfileIds(next);
    try {
      localStorage.setItem("pantarhei_hidden_profile_ids", JSON.stringify(Array.from(next)));
      scheduleSettingsBundleSync();
    } catch {}
  };

  // Custom Category Tags persisted in localStorage
  const [customCategories, setCustomCategories] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem("pantarhei_custom_profile_categories");
      if (saved) return JSON.parse(saved);
    } catch {}
    return [];
  });
  const [isAddingTag, setIsAddingTag] = useState(false);
  const [newTagInput, setNewTagInput] = useState("");

  const handleAddTag = (tag: string) => {
    const trimmed = tag.trim().toLowerCase();
    if (!trimmed) return;
    if (!customCategories.includes(trimmed)) {
      const updated = [...customCategories, trimmed];
      setCustomCategories(updated);
      try {
        localStorage.setItem("pantarhei_custom_profile_categories", JSON.stringify(updated));
      scheduleSettingsBundleSync();
      } catch {}
    }
    setNewTagInput("");
    setIsAddingTag(false);
  };

  const handleRemoveTag = (tag: string) => {
    const trimmed = tag.toLowerCase();
    const updated = customCategories.filter((c) => c !== trimmed);
    setCustomCategories(updated);
    try {
      localStorage.setItem("pantarhei_custom_profile_categories", JSON.stringify(updated));
      scheduleSettingsBundleSync();
    } catch {}
    if (selectedCategory === trimmed) {
      setSelectedCategory(null);
    }
  };

  // Custom Profiles persisted in localStorage
  const [customProfiles, setCustomProfiles] = useState<ProfileItem[]>(() => {
    return loadCustomProfilesFromStorage();
  });

  // Re-sync from localStorage when drawer opens
  useEffect(() => {
    if (isOpen) {
      setCustomProfiles(loadCustomProfilesFromStorage());
      setLocalRecentUsage(loadRecentProfileUsage());
    }
  }, [isOpen]);

  // Form State for Add / Edit
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingProfileId, setEditingProfileId] = useState<string | null>(null);

  // Form Fields
  const [formTitle, setFormTitle] = useState("");
  const [formAuthor, setFormAuthor] = useState("");
  const [formCategory, setFormCategory] = useState("espresso");
  const [formBeverageType, setFormBeverageType] = useState("espresso");
  const [formTargetTemp, setFormTargetTemp] = useState<number>(93.0);
  const [formTargetDose, setFormTargetDose] = useState<number>(18.0);
  const [formTargetWeight, setFormTargetWeight] = useState<number>(36.0);
  const [formNotes, setFormNotes] = useState("");
  const [formSteps, setFormSteps] = useState<ProfileStep[]>([]);
  const [showCurveEditor, setShowCurveEditor] = useState(false);
  const [showVizImport, setShowVizImport] = useState(false);
  const [vizInput, setVizInput] = useState("");
  const [vizBusy, setVizBusy] = useState(false);
  const [vizError, setVizError] = useState<string | null>(null);

  const handleImportVisualizerSubmit = async () => {
    setVizError(null);
    setVizBusy(true);
    try {
      const res = await importProfileFromVisualizer(vizInput);
      if (!res.ok || !res.profile) {
        setVizError(res.error || "Could not import profile.");
        return;
      }
      const nextList = [res.profile, ...customProfiles];
      setCustomProfiles(nextList);
      saveCustomProfilesToStorage(nextList);
      void decaid.saveProfile(res.profile).catch(() => {});
      onSaveProfile?.(res.profile);
      setSaveMessage(`Imported "${res.profile.title}" from Visualizer`);
      setTimeout(() => setSaveMessage(null), 4000);
      setVizInput("");
      setShowVizImport(false);
    } finally {
      setVizBusy(false);
    }
  };

  // Flatten curated profiles from curatedProfilesData
  const curatedProfiles: ProfileItem[] = useMemo(() => {
    const list: ProfileItem[] = [];
    const record = curatedProfilesData as Record<string, any[]>;
    for (const [catKey, profileArray] of Object.entries(record)) {
      if (Array.isArray(profileArray)) {
        profileArray.forEach((p, idx) => {
          list.push({
            id: `curated-${catKey}-${idx}-${p.title}`,
            title: p.title || "Untitled Profile",
            author: p.author || "Decent",
            category: catKey,
            beverage_type: p.beverage_type,
            notes: p.notes,
            target_temperature: p.steps?.[0]?.temperature ? parseFloat(p.steps[0].temperature) : 93.0,
            target_weight: p.target_weight ? parseFloat(p.target_weight) : 36.0,
            steps: p.steps,
            isCustom: false,
          });
        });
      }
    }
    return list;
  }, []);

  // Combined deduplicated profiles: Custom/synced profiles take priority over curated entries
  const allProfiles: ProfileItem[] = useMemo(() => {
    return deduplicateProfileLibrary(customProfiles, curatedProfiles);
  }, [customProfiles, curatedProfiles]);

  const mergedRecentUsage = useMemo(
    () => mergeRecentProfileUsage(localRecentUsage, recentProfileUsage || []),
    [localRecentUsage, recentProfileUsage]
  );

  // Up to 6 genuinely most-recently-used profiles (2-3 rows in 2-col layout), never backfilled with dummies
  const recentProfiles: ProfileItem[] = useMemo(() => {
    return resolveRecentProfiles({
      allProfiles,
      shots,
      recentUsage: mergedRecentUsage,
      activeProfileTitle,
      maxCount: 6,
      includeHidden: showHidden,
      hiddenProfileIds,
    });
  }, [allProfiles, shots, mergedRecentUsage, activeProfileTitle, showHidden, hiddenProfileIds]);

  // Reactive Search Filtering & Natural Alphabetical A-to-Z sorting
  const filteredProfiles = useMemo(() => {
    let result = allProfiles;

    // Filter out hidden profiles unless "Show All / Show Hidden" toggle is active
    if (!showHidden) {
      result = result.filter((p) => !hiddenProfileIds.has(p.id));
    }

    if (selectedCategory) {
      result = result.filter((p) => p.category.toLowerCase() === selectedCategory.toLowerCase());
    }

    if (selectedLetter) {
      result = result.filter((p) => matchesInitialLetter(p.title, selectedLetter));
    }

    if (!searchQuery.trim()) {
      if (sortMode === "most_used") {
        return [...result].sort((a, b) => {
          const countDiff = (profileUsageCounts[b.id] || 0) - (profileUsageCounts[a.id] || 0);
          if (countDiff !== 0) return countDiff;
          return compareProfileTitlesAZ(a, b);
        });
      }
      return [...result].sort(compareProfileTitlesAZ);
    }

    const q = searchQuery.toLowerCase().trim();
    // Scoring: title startsWith > title includes > notes includes, with usage/A-to-Z tie-break
    return [...result]
      .filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          p.author.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          (p.notes && p.notes.toLowerCase().includes(q))
      )
      .sort((a, b) => {
        const aStart = a.title.toLowerCase().startsWith(q) ? 1 : 0;
        const bStart = b.title.toLowerCase().startsWith(q) ? 1 : 0;
        if (bStart !== aStart) return bStart - aStart;
        if (sortMode === "most_used") {
          const countDiff = (profileUsageCounts[b.id] || 0) - (profileUsageCounts[a.id] || 0);
          if (countDiff !== 0) return countDiff;
        }
        return compareProfileTitlesAZ(a, b);
      });
  }, [allProfiles, searchQuery, selectedCategory, selectedLetter, showHidden, hiddenProfileIds, sortMode, profileUsageCounts]);

  const availableLetters = useMemo(() => {
    let base = allProfiles;
    if (!showHidden) {
      base = base.filter((p) => !hiddenProfileIds.has(p.id));
    }
    if (selectedCategory) {
      base = base.filter((p) => p.category.toLowerCase() === selectedCategory.toLowerCase());
    }
    return buildAvailableLetters(base.map((p) => p.title));
  }, [allProfiles, showHidden, hiddenProfileIds, selectedCategory]);

  // Sorted combined categories (standard + profile categories + custom tags)
  const categories = useMemo(() => {
    const set = new Set<string>();
    COMMON_PROFILE_CATEGORIES.forEach((c) => set.add(c.toLowerCase()));
    allProfiles.forEach((p) => {
      if (p.category) set.add(p.category.toLowerCase());
    });
    customCategories.forEach((c) => set.add(c.toLowerCase()));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [allProfiles, customCategories]);

  // Handle Open Add Form
  const handleOpenAddForm = () => {
    const fresh = createNewProfile();
    setEditingProfileId(null);
    setFormTitle("");
    setFormAuthor("Barista");
    setFormCategory("espresso");
    setFormBeverageType("espresso");
    setFormTargetTemp(93.0);
    setFormTargetDose(18.0);
    setFormTargetWeight(36.0);
    setFormNotes("");
    setFormSteps(fresh.steps || createDefaultProfileSteps(93.0));
    setIsFormOpen(true);
  };

  // Handle Open Edit Form
  const handleOpenEditForm = (e: React.MouseEvent, profile: ProfileItem) => {
    e.stopPropagation();
    setEditingProfileId(profile.id);
    setFormTitle(profile.title);
    setFormAuthor(profile.author || "Barista");
    setFormCategory(profile.category || "espresso");
    setFormBeverageType(profile.beverage_type || "espresso");
    setFormTargetTemp(
      profile.target_temperature ? Number(profile.target_temperature) : 93.0
    );
    setFormTargetDose(
      profile.target_dose ? Number(profile.target_dose) : 18.0
    );
    setFormTargetWeight(
      profile.target_weight ? Number(profile.target_weight) : 36.0
    );
    setFormNotes(profile.notes || "");
    setFormSteps(
      profile.steps && profile.steps.length > 0
        ? JSON.parse(JSON.stringify(profile.steps))
        : createDefaultProfileSteps(
            profile.target_temperature ? Number(profile.target_temperature) : 93.0
          )
    );
    setIsFormOpen(true);
  };

  // Handle Clone
  const handleClone = (e: React.MouseEvent, profile: ProfileItem) => {
    e.stopPropagation();
    const cloned = cloneProfile(profile);
    const updated = [cloned, ...customProfiles];
    setCustomProfiles(updated);
    saveCustomProfilesToStorage(updated);

    // Write cloned profile directly to Decaid system folders (profiles_v2 & profiles2)
    decaid.saveProfile(cloned).then((res) => {
      if (res.locations && res.locations.length > 0) {
        setSaveMessage(`Cloned & saved to Decaid system folders (profiles_v2/ & profiles2/)`);
        setTimeout(() => setSaveMessage(null), 4000);
      }
    });

    if (onSaveProfile) {
      onSaveProfile(cloned);
    }
    const nextRecent = recordRecentProfileUsage(cloned.title);
    setLocalRecentUsage(nextRecent);
    onRecentProfileUsageChange?.(nextRecent);
    onSelectProfile(cloned);
  };

  // Add Step to Form
  const handleAddStep = (name: string = "Extraction Step", pump: "pressure" | "flow" = "pressure", val: string = "9.00", sec: string = "15.00") => {
    const newStep: ProfileStep = {
      name,
      temperature: formTargetTemp.toFixed(1),
      sensor: "coffee",
      pump,
      transition: "smooth",
      pressure: pump === "pressure" ? val : "2.00",
      flow: pump === "flow" ? val : "2.2",
      seconds: sec,
      volume: "100.00",
      weight: "0",
    };
    setFormSteps([...formSteps, newStep]);
  };

  // Remove Step from Form
  const handleRemoveStep = (index: number) => {
    if (formSteps.length <= 1) return; // Keep at least one step
    setFormSteps(formSteps.filter((_, idx) => idx !== index));
  };

  // Update a field in a step
  const handleUpdateStep = (index: number, field: keyof ProfileStep, value: any) => {
    const updated = [...formSteps];
    updated[index] = { ...updated[index], [field]: value };
    setFormSteps(updated);
  };

  // Handle Save Form (Add or Edit)
  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();

    const finalTitle = formTitle.trim() || "Untitled Custom Profile";
    const now = new Date().toISOString();

    let savedItem: ProfileItem;

    if (editingProfileId) {
      // Check if editing an existing custom profile
      const existingCustomIdx = customProfiles.findIndex((p) => p.id === editingProfileId);
      if (existingCustomIdx >= 0) {
        savedItem = {
          ...customProfiles[existingCustomIdx],
          title: finalTitle,
          author: formAuthor.trim() || "Barista",
          category: formCategory.toLowerCase(),
          beverage_type: formBeverageType,
          target_temperature: formTargetTemp,
          target_dose: formTargetDose,
          target_weight: formTargetWeight,
          notes: formNotes.trim(),
          steps: formSteps,
          updatedAt: now,
        };
        const updated = [...customProfiles];
        updated[existingCustomIdx] = savedItem;
        setCustomProfiles(updated);
        saveCustomProfilesToStorage(updated);
      } else {
        // Editing a curated profile converts it into a custom modified profile
        const id = `custom-profile-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
        savedItem = {
          id,
          title: finalTitle,
          author: formAuthor.trim() || "Barista",
          category: formCategory.toLowerCase(),
          beverage_type: formBeverageType,
          target_temperature: formTargetTemp,
          target_dose: formTargetDose,
          target_weight: formTargetWeight,
          notes: formNotes.trim(),
          steps: formSteps,
          isCustom: true,
          createdAt: now,
          updatedAt: now,
        };
        const updated = [savedItem, ...customProfiles];
        setCustomProfiles(updated);
        saveCustomProfilesToStorage(updated);
      }
    } else {
      // Create Brand New Profile
      const id = `custom-profile-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      savedItem = {
        id,
        title: finalTitle,
        author: formAuthor.trim() || "Barista",
        category: formCategory.toLowerCase(),
        beverage_type: formBeverageType,
        target_temperature: formTargetTemp,
        target_dose: formTargetDose,
        target_weight: formTargetWeight,
        notes: formNotes.trim(),
        steps: formSteps,
        isCustom: true,
        createdAt: now,
        updatedAt: now,
      };
      const updated = [savedItem, ...customProfiles];
      setCustomProfiles(updated);
      saveCustomProfilesToStorage(updated);
    }

    // Save to Decaid system-defined profile folders (profiles_v2/ & profiles2/) and REST API
    decaid
      .saveProfile(savedItem)
      .then((res) => {
        if (res.locations && res.locations.length > 0) {
          setSaveMessage("Saved to Decaid folders: profiles_v2/ & profiles2/");
          setTimeout(() => setSaveMessage(null), 4500);
        }
      })
      .catch((err) => {
        console.warn("[PantaRhei] Error saving profile to Decaid folders:", err);
      });

    if (onSaveProfile) {
      onSaveProfile(savedItem);
    }
    const nextRecent = recordRecentProfileUsage(savedItem.title);
    setLocalRecentUsage(nextRecent);
    onRecentProfileUsageChange?.(nextRecent);
    onSelectProfile(savedItem);
    setIsFormOpen(false);
  };

  const handleSelectCard = (p: ProfileItem) => {
    const nextRecent = recordRecentProfileUsage(p.title);
    setLocalRecentUsage(nextRecent);
    onRecentProfileUsageChange?.(nextRecent);
    onSelectProfile(p);
    onClose();
  };

  const renderProfileCard = (p: ProfileItem, keyPrefix: string) => {
    const isSelected = p.title === activeProfileTitle;
    const isHidden = hiddenProfileIds.has(p.id);
    const isExpanded = expandedNoteIds.has(p.id);
    const expandable = Boolean(p.notes && isNoteExpandable(p.notes));

    return (
      <div
        key={`${keyPrefix}-${p.id}`}
        onClick={() => handleSelectCard(p)}
        className={`${isKeyboardCompactMode ? "p-2" : "p-3"} rounded-xl border transition-all cursor-pointer group ${
          isHidden
            ? "bg-decent-dark/40 border-dashed border-slate-600 opacity-55"
            : isSelected
            ? "bg-amber-950/30 border-amber-500/80 shadow-md"
            : "bg-decent-card border-decent-border/60 hover:border-slate-500"
        }`}
      >
        <div className="flex items-start justify-between">
          <div className="flex-1 min-w-0 pr-2">
            <div className="flex items-center space-x-2">
              <span className="text-xs font-bold text-white truncate">{p.title}</span>
              {p.isCustom && (
                <span className="text-[9px] px-1.5 py-0.2 rounded bg-amber-500/25 text-amber-300 border border-amber-500/40 font-mono">
                  CUSTOM
                </span>
              )}
            </div>
            <div className="flex items-center space-x-2 mt-0.5 text-[10px] text-decent-muted">
              <span>By {p.author || "Decent"}</span>
              {p.target_temperature && <span>· {p.target_temperature}°C</span>}
              {p.target_weight && <span>· {p.target_weight}g target</span>}
              {!isKeyboardCompactMode && p.steps && <span>· {p.steps.length} steps</span>}
            </div>
          </div>

          {/* Right Action Icons (compact when touch soft keyboard is open) */}
          <div className="flex items-center space-x-1.5 shrink-0">
            <span className="text-[10px] text-decent-muted uppercase px-2 py-0.5 rounded-full bg-decent-dark border border-decent-border">
              {p.category}
            </span>

            {!isKeyboardCompactMode && (
              <>
                {/* Visibility Control (Eye / EyeOff) */}
                <button
                  type="button"
                  title={isHidden ? "Unhide profile" : "Hide profile from list"}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleProfileVisibility(p.id);
                  }}
                  className={`p-1 rounded-lg border transition-colors cursor-pointer ${
                    isHidden
                      ? "text-rose-400 border-rose-500/50 bg-rose-950/40"
                      : "text-decent-muted hover:text-amber-300 border-transparent hover:border-slate-500"
                  }`}
                >
                  {isHidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>

                {/* Edit Button */}
                <button
                  type="button"
                  title="Edit Profile"
                  onClick={(e) => handleOpenEditForm(e, p)}
                  className="p-1 rounded-lg text-decent-muted hover:text-amber-300 hover:bg-slate-800 border border-transparent hover:border-amber-500/40 transition-colors cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>

                {/* Clone Button */}
                <button
                  type="button"
                  title="Clone as Custom Profile"
                  onClick={(e) => handleClone(e, p)}
                  className="p-1 rounded-lg text-decent-muted hover:text-cyan-300 hover:bg-slate-800 border border-transparent hover:border-cyan-500/40 transition-colors cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>

                {/* Export / Download v2 JSON Button */}
                <button
                  type="button"
                  title="Download Decaid v2 JSON (.json)"
                  onClick={(e) => handleDownloadFile(e, p, "v2")}
                  className="p-1 rounded-lg text-decent-muted hover:text-emerald-300 hover:bg-slate-800 border border-transparent hover:border-emerald-500/40 transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
              </>
            )}

            {isSelected && <Check className="w-4 h-4 text-emerald-400 ml-1" />}
          </div>
        </div>

        {!isKeyboardCompactMode && p.notes && (
          <div className="mt-1.5">
            <p
              className={`text-[11px] text-slate-400 leading-relaxed whitespace-pre-line ${
                isExpanded ? "" : "line-clamp-2"
              }`}
            >
              {p.notes}
            </p>
            {expandable && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleNoteExpanded(p.id);
                }}
                className="mt-1 text-[10.5px] font-semibold text-amber-400 hover:text-amber-300 cursor-pointer"
              >
                {isExpanded ? "Show less" : "Read more"}
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  const handleDownloadFile = (e: React.MouseEvent, p: ProfileItem, format: "v2" | "tcl") => {
    e.stopPropagation();
    if (format === "v2") {
      const v2 = serializeToDecaidV2(p);
      const filename = generateProfileFilename(p.title, "json");
      downloadBlob(filename, JSON.stringify(v2, null, 2), "application/json");
    } else {
      const tcl = serializeToDecaidTcl(p);
      const filename = generateProfileFilename(p.title, "tcl");
      downloadBlob(filename, tcl, "text/plain");
    }
  };

  useEffect(() => {
    if (isOpen && !isFormOpen && shouldAutoFocusSearch()) {
      searchInputRef.current?.focus();
    }
  }, [isOpen, isFormOpen]);

  if (!isOpen) return null;

  const drawerContent = (
    <div
      className={
        embedded
          ? "w-full h-full flex flex-col min-h-0 bg-slate-900/95 border border-slate-700/80 rounded-2xl p-4 lg:p-5 shadow-2xl overflow-hidden select-none"
          : "w-[520px] h-full bg-decent-surface border-r border-decent-border shadow-2xl flex flex-col p-5 min-h-0 select-none"
      }
    >
        {/* VIEW 1: Profiles List View */}
        {!isFormOpen && (
          <>
            {/* Header (auto-collapses on touch/short viewports while soft keyboard is open) */}
            {!isKeyboardCompactMode && (
            <div className="flex items-center justify-between pb-3 border-b border-decent-border/60 shrink-0">
              <div>
                <h2 className="text-lg font-bold text-white flex items-center space-x-2">
                  <Flame className="w-4 h-4 text-amber-500" />
                  <span>Decaid Extraction Profiles</span>
                </h2>
                <div className="flex items-center space-x-2 mt-0.5">
                  <span className="text-xs text-decent-muted">
                    {allProfiles.length} profiles · {customProfiles.length} custom
                  </span>
                  {activeBaristaName && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-[10px] font-semibold text-amber-300">
                      Barista: {activeBaristaName}
                    </span>
                  )}
                </div>
              </div>
              <div className="flex items-center space-x-2">
                {/* Show All / Hide Hidden Visibility Toggle */}
                <button
                  type="button"
                  onClick={() => setShowHidden(!showHidden)}
                  className={`px-2.5 py-1.5 rounded-xl border text-xs font-semibold flex items-center space-x-1.5 transition-all cursor-pointer ${
                    showHidden
                      ? "bg-amber-500/30 text-amber-300 border-amber-400 font-bold"
                      : "bg-decent-dark text-decent-muted border-decent-border hover:text-white hover:border-slate-500"
                  }`}
                  title={showHidden ? "Hide invisible profiles" : "Show all hidden profiles"}
                >
                  {showHidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  <span>{showHidden ? "Hide Hidden" : "Show All"}</span>
                  {hiddenProfileIds.size > 0 && (
                    <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-slate-800 text-decent-muted font-mono">
                      {hiddenProfileIds.size}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleOpenAddForm}
                  className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/50 hover:border-amber-400 text-xs font-bold flex items-center space-x-1.5 transition-all shadow-sm cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Profile</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="p-1.5 rounded-lg text-decent-muted hover:text-white hover:bg-decent-dark transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            )}

            {/* Save Confirmation Notification Banner */}
            {!isKeyboardCompactMode && saveMessage && (
              <div className="my-2 p-2.5 rounded-xl bg-emerald-950/60 border border-emerald-500/80 text-emerald-300 text-xs flex items-center space-x-2 animate-in fade-in duration-150">
                <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="font-semibold">{saveMessage}</span>
              </div>
            )}

            {/* Reactive Search Input with Tablet Keyboard Controls */}
            <div className={`${isKeyboardCompactMode ? "mb-2" : "my-3"} relative shrink-0`}>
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
                placeholder="Search profile name, author, or keyword (e.g. Strega, Sey, Bloom)..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-32 py-2 rounded-xl bg-decent-dark border border-decent-border text-xs text-white placeholder-decent-muted focus:outline-none focus:border-amber-500/70"
              />
              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center space-x-1.5">
                {isKeyboardCompactMode && (
                  <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] font-mono text-amber-300">
                    {filteredProfiles.length}
                  </span>
                )}
                {searchQuery && (
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setSearchQuery("")}
                    aria-label="Clear profile search"
                    className="p-1 rounded-md text-decent-muted hover:text-white hover:bg-slate-800 cursor-pointer"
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

            {/* Category Tags: Wrapped lines with No Scrolling, Add & Remove Tags */}
            {!isKeyboardCompactMode && (
            <div className="flex items-center gap-1.5 mb-2 overflow-x-auto pb-1 shrink-0 no-scrollbar">
              <button
                type="button"
                onClick={() => setSelectedCategory(null)}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-full border whitespace-nowrap transition-all cursor-pointer ${
                  selectedCategory === null
                    ? "bg-amber-500/30 text-amber-300 border-amber-400"
                    : "bg-decent-dark text-decent-muted border-decent-border hover:border-slate-500"
                }`}
              >
                All Categories
              </button>
              {categories.map((cat) => {
                const isCustom = customCategories.includes(cat);
                const isSelected = selectedCategory === cat;
                return (
                  <div key={cat} className="inline-flex items-center">
                    <button
                      type="button"
                      onClick={() => setSelectedCategory(isSelected ? null : cat)}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded-full border whitespace-nowrap uppercase transition-all cursor-pointer ${
                        isSelected
                          ? "bg-amber-500/30 text-amber-300 border-amber-400 font-bold"
                          : "bg-decent-dark text-decent-muted border-decent-border hover:border-slate-500"
                      }`}
                    >
                      {cat}
                    </button>
                    {isCustom && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRemoveTag(cat);
                        }}
                        className="ml-1 w-4 h-4 rounded-full bg-rose-600/30 hover:bg-rose-600 text-rose-300 hover:text-white flex items-center justify-center text-[10px] font-bold cursor-pointer transition-colors"
                        title={`Remove tag "${cat}"`}
                      >
                        ×
                      </button>
                    )}
                  </div>
                );
              })}

              {/* Add Tag Button / Inline Input */}
              {isAddingTag ? (
                <div className="inline-flex items-center space-x-1 bg-decent-dark px-2 py-0.5 rounded-full border border-amber-500/50">
                  <input
                    type="text"
                    autoFocus
                    placeholder="New tag..."
                    value={newTagInput}
                    onChange={(e) => setNewTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddTag(newTagInput);
                      } else if (e.key === "Escape") {
                        setIsAddingTag(false);
                      }
                    }}
                    className="w-20 bg-transparent text-[11px] text-white focus:outline-none uppercase"
                  />
                  <button
                    type="button"
                    onClick={() => handleAddTag(newTagInput)}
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
                  className="px-2 py-1 text-[11px] font-semibold rounded-full border border-dashed border-amber-500/50 text-amber-300/80 hover:text-amber-300 hover:border-amber-400 flex items-center space-x-1 cursor-pointer transition-all"
                  title="Add a custom category tag"
                >
                  <Plus className="w-3 h-3" />
                  <span>Tag</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setVizError(null);
                  setShowVizImport((v) => !v);
                }}
                className="ml-auto px-2.5 py-1 text-[11px] font-semibold rounded-full border border-sky-500/50 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20 flex items-center space-x-1 cursor-pointer transition-all"
                title="Import a DE1 profile from a Visualizer.coffee shot URL, ID code, or raw JSON"
              >
                <Download className="w-3 h-3" />
                <span>Import Visualizer</span>
              </button>
            </div>
            )}

            {showVizImport && (
              <div className="mb-2 p-2.5 rounded-xl bg-slate-900/95 border border-sky-500/40 space-y-2 shrink-0">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-sky-300">
                    Import from Visualizer.coffee (URL / Code) or Raw JSON
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowVizImport(false)}
                    className="text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={vizInput}
                    onChange={(e) => setVizInput(e.target.value)}
                    placeholder="https://visualizer.coffee/shots/... or shot ID or { ... }"
                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-sky-400"
                  />
                  <button
                    type="button"
                    disabled={vizBusy || !vizInput.trim()}
                    onClick={() => void handleImportVisualizerSubmit()}
                    className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-bold cursor-pointer shrink-0"
                  >
                    {vizBusy ? "Importing..." : "Import"}
                  </button>
                </div>
                {vizError && <div className="text-[11px] text-rose-300">{vizError}</div>}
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

            {/* Profiles Scroll Area: Holds Recent Profiles Shelf (full editable cards) & A-Z Profile Library */}
            <ScrollHintArea
              className="flex-1 overflow-y-auto space-y-3 pr-1 min-h-0"
              contentProps={{ onTouchMove: handleListTouchMove }}
            >
              {!isKeyboardCompactMode &&
                !searchQuery.trim() &&
                selectedCategory === null &&
                selectedLetter === null &&
                recentProfiles.length > 0 && (
                <div className="p-3 rounded-2xl bg-slate-950/90 border border-slate-800 shadow-inner">
                  <div className="text-[11px] font-bold text-amber-400 uppercase tracking-wider flex items-center justify-between mb-2">
                    <span className="flex items-center space-x-1.5">
                      <Clock className="w-3.5 h-3.5 text-amber-400" />
                      <span>Recent Profiles</span>
                    </span>
                    <span className="text-[10px] font-mono text-slate-400 font-normal">
                      {recentProfiles.length} recently used
                    </span>
                  </div>
                  <div className={embedded ? "grid grid-cols-1 md:grid-cols-2 gap-2" : "space-y-2"}>
                    {recentProfiles.map((p) => renderProfileCard(p, "recent"))}
                  </div>
                </div>
              )}

              {/* All / Filtered Profiles (A-Z / Most Used) */}
              <div>
                <div className="text-[11px] font-bold text-slate-300 uppercase tracking-wider flex items-center justify-between mb-2 px-1">
                  <span>
                    {searchQuery.trim() || selectedCategory !== null || selectedLetter !== null
                      ? `Matching Profiles${selectedLetter ? ` · ${selectedLetter}` : ""}`
                      : sortMode === "most_used"
                      ? "All Profiles (Most Used)"
                      : "All Profiles (A–Z)"}
                  </span>
                  <div className="flex items-center space-x-2">
                    <button
                      type="button"
                      onClick={() => setSortMode((m) => (m === "az" ? "most_used" : "az"))}
                      className={`px-2 py-0.5 rounded-full border text-[10px] font-bold cursor-pointer transition-colors ${
                        sortMode === "most_used"
                          ? "bg-amber-500/20 border-amber-400/60 text-amber-300"
                          : "bg-slate-900 border-slate-700 text-slate-400 hover:text-white"
                      }`}
                      title="Switch between alphabetical A–Z and per-barista Most Used ordering"
                    >
                      {sortMode === "most_used" ? "Sort: Most Used" : "Sort: A–Z"}
                    </button>
                    <span className="text-[10px] font-mono text-slate-400 font-normal">
                      {filteredProfiles.length}
                    </span>
                  </div>
                </div>
                <div className={embedded ? "grid grid-cols-1 md:grid-cols-2 gap-2" : "space-y-2"}>
                  {filteredProfiles.map((p) => renderProfileCard(p, "all"))}
                </div>
              </div>
            </ScrollHintArea>
          </>
        )}

        {/* VIEW 2: Add / Edit Profile Form View */}
        {isFormOpen && (
          <div className="flex flex-col h-full">
            {/* Form Header */}
            <div className="flex items-center justify-between pb-3 border-b border-decent-border/60">
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="flex items-center space-x-1 text-xs text-decent-muted hover:text-white transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back to Profiles</span>
              </button>
              <h2 className="text-sm font-bold text-white flex items-center space-x-1.5">
                <Sliders className="w-4 h-4 text-amber-500" />
                <span>{editingProfileId ? "Edit Extraction Profile" : "Add New Profile"}</span>
              </h2>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-decent-muted hover:text-white hover:bg-decent-dark"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable Form Body */}
            <form onSubmit={handleSaveForm} className="flex-1 overflow-y-auto space-y-4 py-3 pr-1 text-xs">
              {/* Profile Title & Author */}
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <label className="block text-[11px] font-semibold text-decent-muted uppercase mb-1">
                    Profile Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    placeholder="e.g. Blooming Allongé, Sey Flat 6-bar..."
                    className="w-full px-3 py-2 rounded-xl bg-decent-dark border border-decent-border text-white text-xs focus:outline-none focus:border-amber-500/70"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-decent-muted uppercase mb-1">
                    Author / Origin
                  </label>
                  <input
                    type="text"
                    value={formAuthor}
                    onChange={(e) => setFormAuthor(e.target.value)}
                    placeholder="e.g. Home Barista, Scott Rao..."
                    className="w-full px-3 py-2 rounded-xl bg-decent-dark border border-decent-border text-white text-xs focus:outline-none focus:border-amber-500/70"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-decent-muted uppercase mb-1">
                    Primary Category / Tag
                  </label>
                  <input
                    type="text"
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    placeholder="espresso, flow, lever, etc."
                    className="w-full px-3 py-2 rounded-xl bg-decent-dark border border-decent-border text-white text-xs focus:outline-none focus:border-amber-500/70"
                  />
                </div>
              </div>

              {/* Profile Associated Tags / Categories (Wrapped with Add & Remove) */}
              <div>
                <label className="block text-[11px] font-semibold text-decent-muted uppercase mb-1.5 flex items-center justify-between">
                  <span>Associated Profile Tags</span>
                  <span className="text-[10px] text-amber-400 font-mono">Tap tag to assign</span>
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {categories.map((cat) => {
                    const isSelected = formCategory.toLowerCase() === cat.toLowerCase();
                    const isCustom = customCategories.includes(cat);
                    return (
                      <div key={cat} className="inline-flex items-center">
                        <button
                          type="button"
                          onClick={() => setFormCategory(cat)}
                          className={`px-2.5 py-1 rounded-lg text-[10.5px] font-mono uppercase border transition-all cursor-pointer ${
                            isSelected
                              ? "bg-amber-500/30 text-amber-300 border-amber-400 font-bold shadow-sm"
                              : "bg-decent-dark text-decent-muted border-decent-border hover:border-slate-500"
                          }`}
                        >
                          {cat}
                        </button>
                        {isCustom && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveTag(cat);
                            }}
                            className="ml-1 w-4 h-4 rounded-full bg-rose-600/30 hover:bg-rose-600 text-rose-300 hover:text-white flex items-center justify-center text-[10px] font-bold cursor-pointer transition-colors"
                            title={`Remove custom tag "${cat}"`}
                          >
                            ×
                          </button>
                        )}
                      </div>
                    );
                  })}

                  {/* Add Tag directly in profile edit mode */}
                  {isAddingTag ? (
                    <div className="inline-flex items-center space-x-1 bg-decent-dark px-2 py-0.5 rounded-lg border border-amber-500/50">
                      <input
                        type="text"
                        autoFocus
                        placeholder="Tag name..."
                        value={newTagInput}
                        onChange={(e) => setNewTagInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            if (newTagInput.trim()) {
                              handleAddTag(newTagInput);
                              setFormCategory(newTagInput.trim().toLowerCase());
                            }
                          } else if (e.key === "Escape") {
                            setIsAddingTag(false);
                          }
                        }}
                        className="w-20 bg-transparent text-[11px] text-white focus:outline-none uppercase"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (newTagInput.trim()) {
                            handleAddTag(newTagInput);
                            setFormCategory(newTagInput.trim().toLowerCase());
                          }
                        }}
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
                      className="px-2 py-1 text-[10.5px] font-semibold rounded-lg border border-dashed border-amber-500/50 text-amber-300/80 hover:text-amber-300 hover:border-amber-400 flex items-center space-x-1 cursor-pointer transition-all"
                      title="Add a custom category tag"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add Tag</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Targets: Temperature, Dose, Yield */}
              <div className="p-3 rounded-xl bg-decent-dark/60 border border-decent-border/60 space-y-3">
                <div className="text-[11px] font-semibold text-white uppercase tracking-wider flex items-center space-x-1.5">
                  <Thermometer className="w-3.5 h-3.5 text-amber-400" />
                  <span>Brew Targets & Ratio</span>
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[10px] text-decent-muted mb-1">Target Temp (°C)</label>
                    <input
                      type="number"
                      step="0.5"
                      min="75"
                      max="98"
                      value={formTargetTemp}
                      onChange={(e) => setFormTargetTemp(parseFloat(e.target.value) || 93.0)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-decent-card border border-decent-border text-white text-xs font-mono focus:outline-none focus:border-amber-500/70"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-decent-muted mb-1">Dose (g)</label>
                    <input
                      type="number"
                      step="0.5"
                      min="10"
                      max="30"
                      value={formTargetDose}
                      onChange={(e) => setFormTargetDose(parseFloat(e.target.value) || 18.0)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-decent-card border border-decent-border text-white text-xs font-mono focus:outline-none focus:border-amber-500/70"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-decent-muted mb-1">Yield / Weight (g)</label>
                    <input
                      type="number"
                      step="0.5"
                      min="15"
                      max="150"
                      value={formTargetWeight}
                      onChange={(e) => setFormTargetWeight(parseFloat(e.target.value) || 36.0)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-decent-card border border-decent-border text-white text-xs font-mono focus:outline-none focus:border-amber-500/70"
                    />
                  </div>
                </div>
                <div className="text-[10px] text-amber-400/90 font-mono">
                  Ratio: 1 : {formTargetDose > 0 ? (formTargetWeight / formTargetDose).toFixed(1) : "2.0"}
                </div>
              </div>

              {/* Notes & Description */}
              <div>
                <label className="block text-[11px] font-semibold text-decent-muted uppercase mb-1">
                  Profile Notes & Extraction Guidelines
                </label>
                <textarea
                  rows={2}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Recommended roast profile, basket size, tasting expectations..."
                  className="w-full px-3 py-2 rounded-xl bg-decent-dark border border-decent-border text-white text-xs focus:outline-none focus:border-amber-500/70 resize-none leading-relaxed"
                />
              </div>

              {/* Extraction Steps Section */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="text-[11px] font-semibold text-white uppercase tracking-wider flex items-center space-x-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                    <span>Extraction Steps ({formSteps.length})</span>
                  </div>
                  <div className="flex items-center space-x-1.5">
                    {findBundledOriginalProfile(formTitle) && (
                      <button
                        type="button"
                        onClick={() => {
                          const orig = findBundledOriginalProfile(formTitle);
                          if (!orig) return;
                          if (Array.isArray(orig.steps)) setFormSteps(orig.steps.map((s) => ({ ...s })));
                          if (orig.notes !== undefined) setFormNotes(orig.notes);
                          if (orig.target_temperature !== undefined) {
                            setFormTargetTemp(Number(orig.target_temperature) || 93);
                          }
                          if (orig.target_weight !== undefined) {
                            setFormTargetWeight(Number(orig.target_weight) || 36);
                          }
                          setSaveMessage("Restored original bundled profile steps (click Save to apply)");
                          setTimeout(() => setSaveMessage(null), 4000);
                        }}
                        className="px-2 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-[10px] text-sky-300 font-semibold transition-all cursor-pointer"
                        title="Restore bundled original steps and notes for this profile"
                      >
                        Restore Original
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowCurveEditor((v) => !v)}
                      className={`px-2 py-1 rounded-lg border text-[10px] font-semibold transition-all cursor-pointer ${
                        showCurveEditor
                          ? "bg-amber-500/25 border-amber-400 text-amber-200"
                          : "bg-decent-dark hover:bg-slate-800 border-decent-border text-amber-300"
                      }`}
                    >
                      {showCurveEditor ? "Hide Curve Editor" : "Drag Curve Editor"}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAddStep("Extra Step", "pressure", "8.00", "12.00")}
                      className="px-2 py-1 rounded-lg bg-decent-dark hover:bg-slate-800 border border-decent-border text-[10px] text-amber-300 font-semibold flex items-center space-x-1 transition-all"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add Step</span>
                    </button>
                  </div>
                </div>

                {showCurveEditor && formSteps.length > 0 && (
                  <ProfileCurveEditor
                    originalSteps={formSteps}
                    onApplyDraft={(nextSteps) => {
                      setFormSteps(nextSteps);
                      setShowCurveEditor(false);
                      setSaveMessage("Draft curve applied to editor — click Save Profile to commit.");
                      setTimeout(() => setSaveMessage(null), 3500);
                    }}
                    onCancel={() => setShowCurveEditor(false)}
                  />
                )}

                {/* Steps List */}
                <div className="space-y-2">
                  {formSteps.map((step, idx) => (
                    <div
                      key={idx}
                      className="p-2.5 rounded-xl bg-decent-dark/80 border border-decent-border/60 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-2 flex-1 mr-2">
                          <span className="text-[10px] font-mono text-amber-400 w-4">#{idx + 1}</span>
                          <input
                            type="text"
                            value={step.name}
                            onChange={(e) => handleUpdateStep(idx, "name", e.target.value)}
                            placeholder="Step name..."
                            className="flex-1 px-2 py-1 rounded bg-decent-card border border-decent-border text-white text-xs focus:outline-none focus:border-amber-500/70"
                          />
                        </div>

                        {/* Pump Mode Toggle (Pressure vs Flow) */}
                        <div className="flex items-center rounded-lg bg-decent-card p-0.5 border border-decent-border mr-2">
                          <button
                            type="button"
                            onClick={() => handleUpdateStep(idx, "pump", "flow")}
                            className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase transition-colors ${
                              step.pump === "flow"
                                ? "bg-cyan-500/30 text-cyan-300 font-bold"
                                : "text-decent-muted"
                            }`}
                          >
                            Flow
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUpdateStep(idx, "pump", "pressure")}
                            className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase transition-colors ${
                              step.pump === "pressure"
                                ? "bg-emerald-500/30 text-emerald-300 font-bold"
                                : "text-decent-muted"
                            }`}
                          >
                            Press
                          </button>
                        </div>

                        {/* Delete Step Button */}
                        <button
                          type="button"
                          onClick={() => handleRemoveStep(idx)}
                          disabled={formSteps.length <= 1}
                          className="p-1 rounded text-decent-muted hover:text-rose-400 disabled:opacity-30 disabled:pointer-events-none transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {/* Step Parameters Grid */}
                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[9px] text-decent-muted">
                            {step.pump === "pressure" ? "Target (bar)" : "Target (ml/s)"}
                          </label>
                          <input
                            type="text"
                            value={step.pump === "pressure" ? step.pressure : step.flow}
                            onChange={(e) =>
                              handleUpdateStep(
                                idx,
                                step.pump === "pressure" ? "pressure" : "flow",
                                e.target.value
                              )
                            }
                            className="w-full px-2 py-1 rounded bg-decent-card border border-decent-border text-white text-xs font-mono focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[9px] text-decent-muted">Seconds (s)</label>
                          <input
                            type="text"
                            value={step.seconds}
                            onChange={(e) => handleUpdateStep(idx, "seconds", e.target.value)}
                            className="w-full px-2 py-1 rounded bg-decent-card border border-decent-border text-white text-xs font-mono focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[9px] text-decent-muted">Temp (°C)</label>
                          <input
                            type="text"
                            value={step.temperature}
                            onChange={(e) => handleUpdateStep(idx, "temperature", e.target.value)}
                            className="w-full px-2 py-1 rounded bg-decent-card border border-decent-border text-white text-xs font-mono focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Form Footer Action Buttons */}
              <div className="flex items-center justify-between pt-3 border-t border-decent-border/60">
                <div className="flex items-center space-x-1.5">
                  <button
                    type="button"
                    title="Download Decaid v2 JSON (.json)"
                    onClick={() => {
                      const item: ProfileItem = {
                        id: editingProfileId || "custom-profile",
                        title: formTitle || "Untitled Profile",
                        author: formAuthor,
                        category: formCategory,
                        beverage_type: formBeverageType,
                        target_temperature: formTargetTemp,
                        target_dose: formTargetDose,
                        target_weight: formTargetWeight,
                        notes: formNotes,
                        steps: formSteps,
                      };
                      const v2 = serializeToDecaidV2(item);
                      const filename = generateProfileFilename(item.title, "json");
                      downloadBlob(filename, JSON.stringify(v2, null, 2), "application/json");
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-decent-dark border border-decent-border text-decent-muted hover:text-emerald-300 text-[11px] font-semibold flex items-center space-x-1 transition-colors"
                  >
                    <Download className="w-3 h-3" />
                    <span>v2 .json</span>
                  </button>
                  <button
                    type="button"
                    title="Download Legacy DE1 TCL (.tcl)"
                    onClick={() => {
                      const item: ProfileItem = {
                        id: editingProfileId || "custom-profile",
                        title: formTitle || "Untitled Profile",
                        author: formAuthor,
                        category: formCategory,
                        beverage_type: formBeverageType,
                        target_temperature: formTargetTemp,
                        target_dose: formTargetDose,
                        target_weight: formTargetWeight,
                        notes: formNotes,
                        steps: formSteps,
                      };
                      const tcl = serializeToDecaidTcl(item);
                      const filename = generateProfileFilename(item.title, "tcl");
                      downloadBlob(filename, tcl, "text/plain");
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-decent-dark border border-decent-border text-decent-muted hover:text-cyan-300 text-[11px] font-semibold flex items-center space-x-1 transition-colors"
                  >
                    <Download className="w-3 h-3" />
                    <span>v1 .tcl</span>
                  </button>
                </div>

                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={() => setIsFormOpen(false)}
                    className="px-3.5 py-2 rounded-xl bg-decent-dark border border-decent-border text-decent-muted hover:text-white text-xs font-semibold transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center space-x-1.5 transition-all shadow-md active:scale-95"
                  >
                    <Check className="w-4 h-4" />
                    <span>Save (v1 & v2)</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        )}
    </div>
  );

  if (embedded) {
    return drawerContent;
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-start bg-black/75 backdrop-blur-sm select-none animate-in fade-in duration-150">
      {drawerContent}
    </div>
  );
};

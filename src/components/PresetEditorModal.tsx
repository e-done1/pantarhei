import React, { useState, useEffect } from "react";
import {
  X,
  Coffee,
  Sliders,
  Scale,
  Check,
  Trash2,
  Sparkles,
  Plus,
  Minus,
} from "lucide-react";
import type { PantaBean } from "../types/bean.ts";
import type { ProfileItem } from "../types/profile.ts";
import type { DrinkWorkflow } from "../types/drinkWorkflow.ts";
import {
  formatPresetRatio,
  type PresetSlotIndex,
  type SimplicityPreset,
} from "../types/presets.ts";
import {
  DOSE_STEP_STORAGE_KEY,
  YIELD_STEP_STORAGE_KEY,
  formatStepScaleLabel,
  loadRecipeStepScale,
  saveRecipeStepScale,
  toggleRecipeStepScale,
  type RecipeStepScale,
} from "../utils/recipeStep.ts";

export interface PresetEditorModalProps {
  isOpen: boolean;
  slotIndex: PresetSlotIndex;
  initialPreset: SimplicityPreset | null;
  beans: PantaBean[];
  profiles: ProfileItem[];
  workflows?: DrinkWorkflow[];
  currentBean?: PantaBean;
  currentProfileTitle: string;
  currentDose: number;
  currentOutput: number;
  onClose: () => void;
  onSave: (preset: Omit<SimplicityPreset, "slotIndex">) => void;
  onClear?: () => void;
}

export const PresetEditorModal: React.FC<PresetEditorModalProps> = ({
  isOpen,
  slotIndex,
  initialPreset,
  beans,
  profiles,
  workflows = [],
  currentBean,
  currentProfileTitle,
  currentDose,
  currentOutput,
  onClose,
  onSave,
  onClear,
}) => {
  const [name, setName] = useState("");
  const [beanId, setBeanId] = useState("");
  const [profileId, setProfileId] = useState("");
  const [workflowId, setWorkflowId] = useState("");
  const [dose, setDose] = useState(18);
  const [output, setOutput] = useState(36);
  const [doseText, setDoseText] = useState("18.0");
  const [outputText, setOutputText] = useState("36.0");
  const [doseStep, setDoseStep] = useState<RecipeStepScale>(() =>
    loadRecipeStepScale(DOSE_STEP_STORAGE_KEY)
  );
  const [outputStep, setOutputStep] = useState<RecipeStepScale>(() =>
    loadRecipeStepScale(YIELD_STEP_STORAGE_KEY)
  );

  useEffect(() => {
    if (!isOpen) return;
    setName(initialPreset?.name ?? `Preset ${slotIndex + 1}`);

    const matchedBean =
      (initialPreset?.beanId && beans.find((b) => b.id === initialPreset.beanId)) ||
      (initialPreset?.beanName &&
        beans.find((b) => b.name.toLowerCase() === initialPreset.beanName.toLowerCase())) ||
      currentBean ||
      beans[0];
    setBeanId(matchedBean?.id ?? "");

    const matchedProfile =
      (initialPreset?.profileId &&
        profiles.find(
          (p) =>
            p.id === initialPreset.profileId ||
            p.title.toLowerCase() === initialPreset.profileTitle.toLowerCase()
        )) ||
      profiles.find((p) => p.title.toLowerCase() === currentProfileTitle.toLowerCase()) ||
      profiles[0];
    setProfileId(matchedProfile?.id ?? matchedProfile?.title ?? "");

    const nextDose = initialPreset?.dose ?? currentDose ?? 18;
    const nextOutput = initialPreset?.output ?? currentOutput ?? 36;
    setDose(nextDose);
    setOutput(nextOutput);
    setDoseText(nextDose.toFixed(1));
    setOutputText(nextOutput.toFixed(1));
    setWorkflowId(initialPreset?.workflowId ?? "");
  }, [isOpen, slotIndex]);

  if (!isOpen) return null;

  const clampDoseValue = (val: number): number => {
    const num = Number.isFinite(val) ? val : 18;
    return Math.round(Math.max(5, Math.min(40, num)) * 10) / 10;
  };

  const clampOutputValue = (val: number): number => {
    const num = Number.isFinite(val) ? val : 36;
    return Math.round(Math.max(10, Math.min(200, num)) * 10) / 10;
  };

  const clampDose = (val: number) => {
    const rounded = clampDoseValue(val);
    setDose(rounded);
    setDoseText(rounded.toFixed(1));
  };

  const clampOutput = (val: number) => {
    const rounded = clampOutputValue(val);
    setOutput(rounded);
    setOutputText(rounded.toFixed(1));
  };

  const handleDoseInputChange = (raw: string) => {
    setDoseText(raw);
    const parsed = parseFloat(raw);
    if (Number.isFinite(parsed) && parsed >= 5 && parsed <= 40) {
      setDose(Math.round(parsed * 10) / 10);
    }
  };

  const handleOutputInputChange = (raw: string) => {
    setOutputText(raw);
    const parsed = parseFloat(raw);
    if (Number.isFinite(parsed) && parsed >= 10 && parsed <= 200) {
      setOutput(Math.round(parsed * 10) / 10);
    }
  };

  const applyCurrentSetup = () => {
    if (currentBean) {
      setBeanId(currentBean.id);
    }
    const matchedProfile =
      profiles.find((p) => p.title.toLowerCase() === currentProfileTitle.toLowerCase()) ||
      profiles[0];
    if (matchedProfile) {
      setProfileId(matchedProfile.id || matchedProfile.title);
    }
    clampDose(currentDose);
    clampOutput(currentOutput);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const finalDose = clampDoseValue(parseFloat(doseText));
    const finalOutput = clampOutputValue(parseFloat(outputText));
    const selectedBean = beans.find((b) => b.id === beanId);
    const selectedProfile =
      profiles.find((p) => p.id === profileId || p.title === profileId) || profiles[0];

    onSave({
      name: name.trim() || `Preset ${slotIndex + 1}`,
      beanId: selectedBean?.id ?? initialPreset?.beanId ?? "",
      beanName: selectedBean?.name ?? initialPreset?.beanName ?? "Any Coffee",
      beanRoaster: selectedBean?.roaster ?? initialPreset?.beanRoaster,
      profileId: selectedProfile?.id ?? profileId,
      profileTitle: selectedProfile?.title ?? initialPreset?.profileTitle ?? currentProfileTitle,
      dose: finalDose,
      output: finalOutput,
      ...(workflowId ? { workflowId } : {}),
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-4">
      <div className="bg-slate-950 border border-slate-700/90 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden text-slate-100">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-slate-900/90 border-b border-slate-800">
          <div className="flex items-center space-x-2">
            <Sparkles className="w-4 h-4 text-amber-400" />
            <h2 className="text-base font-bold tracking-wide text-white">
              {initialPreset ? `Edit Preset Slot ${slotIndex + 1}` : `Configure Preset Slot ${slotIndex + 1}`}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
            aria-label="Close preset editor"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-4">
          {/* Quick fill button */}
          <div className="flex justify-end">
            <button
              type="button"
              onClick={applyCurrentSetup}
              className="text-xs font-semibold text-amber-300 hover:text-amber-200 px-2.5 py-1 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 transition-colors cursor-pointer"
            >
              Use Current Cockpit Setup
            </button>
          </div>

          {/* Preset Name */}
          <div>
            <label htmlFor="preset-name-input" className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1.5">
              Preset Button Title
            </label>
            <input
              id="preset-name-input"
              type="text"
              maxLength={32}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={`Preset ${slotIndex + 1}`}
              className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 focus:border-amber-400 focus:outline-none text-sm font-semibold text-white"
            />
          </div>

          {/* Coffee Bean */}
          <div>
            <label htmlFor="preset-bean-select" className="flex items-center space-x-1.5 text-xs font-bold uppercase tracking-wider text-slate-400 mb-1.5">
              <Coffee className="w-3.5 h-3.5 text-amber-400" />
              <span>Coffee</span>
            </label>
            <select
              id="preset-bean-select"
              value={beanId}
              onChange={(e) => setBeanId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 focus:border-amber-400 focus:outline-none text-sm text-white"
            >
              {beans.length > 0 ? (
                beans.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.roaster ? `${b.name} (${b.roaster})` : b.name}
                  </option>
                ))
              ) : (
                <option value="">No beans in library (keeps current)</option>
              )}
            </select>
          </div>

          {/* Profile */}
          <div>
            <label htmlFor="preset-profile-select" className="flex items-center space-x-1.5 text-xs font-bold uppercase tracking-wider text-slate-400 mb-1.5">
              <Sliders className="w-3.5 h-3.5 text-sky-400" />
              <span>Profile</span>
            </label>
            <select
              id="preset-profile-select"
              value={profileId}
              onChange={(e) => setProfileId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 focus:border-sky-400 focus:outline-none text-sm text-white"
            >
              {profiles.map((p) => (
                <option key={p.id || p.title} value={p.id || p.title}>
                  {p.title}
                </option>
              ))}
            </select>
          </div>

          {/* Dose & Output Steppers */}
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 rounded-xl bg-slate-900/90 border border-slate-800">
              <div className="flex items-center justify-between mb-2">
                <label htmlFor="preset-dose-input" className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Dose (g)
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setDoseStep((prev) => {
                      const next = toggleRecipeStepScale(prev);
                      saveRecipeStepScale(DOSE_STEP_STORAGE_KEY, next);
                      return next;
                    })
                  }
                  title={`Step size: ${formatStepScaleLabel(doseStep)} g (tap to switch between ±0.1 and ±1)`}
                  aria-label={`Preset dose step size ${formatStepScaleLabel(doseStep)} g`}
                  className={`px-1.5 py-0.5 rounded-md border text-[10px] font-mono font-bold transition-colors cursor-pointer ${
                    doseStep === 1
                      ? "bg-amber-500/20 border-amber-400/70 text-amber-300"
                      : "bg-slate-800 border-slate-700 text-slate-300 hover:text-white"
                  }`}
                >
                  {formatStepScaleLabel(doseStep)}
                </button>
              </div>
              <div className="flex items-center justify-between space-x-1.5">
                <button
                  type="button"
                  onClick={() => clampDose(dose - doseStep)}
                  aria-label={`Decrease preset dose by ${doseStep} g`}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <input
                  id="preset-dose-input"
                  type="number"
                  step="0.1"
                  min="5"
                  max="40"
                  value={doseText}
                  onChange={(e) => handleDoseInputChange(e.target.value)}
                  onBlur={() => clampDose(parseFloat(doseText))}
                  className="w-16 text-center font-mono text-sm font-bold bg-slate-950 border border-slate-700 rounded-lg py-1 text-white"
                />
                <button
                  type="button"
                  onClick={() => clampDose(dose + doseStep)}
                  aria-label={`Increase preset dose by ${doseStep} g`}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-900/90 border border-slate-800">
              <div className="flex items-center justify-between mb-2">
                <label htmlFor="preset-output-input" className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Output (g)
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setOutputStep((prev) => {
                      const next = toggleRecipeStepScale(prev);
                      saveRecipeStepScale(YIELD_STEP_STORAGE_KEY, next);
                      return next;
                    })
                  }
                  title={`Step size: ${formatStepScaleLabel(outputStep)} g/ml (tap to switch between ±0.1 and ±1)`}
                  aria-label={`Preset output step size ${formatStepScaleLabel(outputStep)} g/ml`}
                  className={`px-1.5 py-0.5 rounded-md border text-[10px] font-mono font-bold transition-colors cursor-pointer ${
                    outputStep === 1
                      ? "bg-amber-500/20 border-amber-400/70 text-amber-300"
                      : "bg-slate-800 border-slate-700 text-slate-300 hover:text-white"
                  }`}
                >
                  {formatStepScaleLabel(outputStep)}
                </button>
              </div>
              <div className="flex items-center justify-between space-x-1.5">
                <button
                  type="button"
                  onClick={() => clampOutput(output - outputStep)}
                  aria-label={`Decrease preset output by ${outputStep} g`}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <input
                  id="preset-output-input"
                  type="number"
                  step="0.1"
                  min="10"
                  max="200"
                  value={outputText}
                  onChange={(e) => handleOutputInputChange(e.target.value)}
                  onBlur={() => clampOutput(parseFloat(outputText))}
                  className="w-16 text-center font-mono text-sm font-bold bg-slate-950 border border-slate-700 rounded-lg py-1 text-amber-300"
                />
                <button
                  type="button"
                  onClick={() => clampOutput(output + outputStep)}
                  aria-label={`Increase preset output by ${outputStep} g`}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {workflows.length > 0 && (
            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                Linked Multi-Step Drink Workflow (Optional)
              </label>
              <select
                value={workflowId}
                onChange={(e) => setWorkflowId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
              >
                <option value="">Espresso Only (Standard Preset)</option>
                {workflows.map((wf) => (
                  <option key={wf.id} value={wf.id}>
                    {wf.name} ({wf.stages.length} steps)
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex items-center justify-center">
            <span className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full bg-slate-900 border border-slate-700 text-xs font-mono text-slate-300">
              <Scale className="w-3.5 h-3.5 text-emerald-400" />
              <span>Ratio {formatPresetRatio(dose, output)}</span>
            </span>
          </div>

          {/* Footer Buttons */}
          <div className="flex items-center justify-between pt-2 border-t border-slate-800">
            {initialPreset && onClear ? (
              <button
                type="button"
                onClick={() => {
                  onClear();
                  onClose();
                }}
                className="px-3 py-2 rounded-xl bg-rose-950/60 hover:bg-rose-900/80 border border-rose-500/40 text-rose-300 text-xs font-bold flex items-center space-x-1.5 cursor-pointer transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear Preset</span>
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center space-x-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black flex items-center space-x-1.5 shadow-md cursor-pointer transition-colors"
              >
                <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                <span>Save Preset</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

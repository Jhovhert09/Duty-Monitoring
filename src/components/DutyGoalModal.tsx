import React, { useState } from 'react';
import { Target, X, Check, Clock, Award, ShieldAlert, Sparkles, RefreshCw } from 'lucide-react';
import { adminAuthService } from '../services/adminAuthService';
import { settingsService } from '../services/settingsService';
import { updatesService } from '../services/updatesService';
import { DutyGoalSettings } from '../types';
import { AcademicYearSemesterInput } from './AcademicYearSemesterInput';

interface DutyGoalModalProps {
  onClose: () => void;
  onGoalUpdated?: (newGoal: number) => void;
  readOnly?: boolean;
}

const PRESET_HOURS = [30, 40, 45, 50, 60, 75, 90, 100, 120];

export const DutyGoalModal: React.FC<DutyGoalModalProps> = ({
  onClose,
  onGoalUpdated,
  readOnly,
}) => {
  const isReadOnly = Boolean(readOnly) || adminAuthService.isViewOnly();
  const currentSettings = settingsService.getSettings();

  const [defaultGoal, setDefaultGoal] = useState<number>(currentSettings.defaultGoalHours || 50);
  const [scholarGoal, setScholarGoal] = useState<number>(currentSettings.scholarGoalHours || 50);
  const [volunteerGoal, setVolunteerGoal] = useState<number>(currentSettings.volunteerGoalHours || 30);
  const [internGoal, setInternGoal] = useState<number>(currentSettings.internGoalHours || 50);
  const [bothGoal, setBothGoal] = useState<number>(currentSettings.bothGoalHours || 60);
  const [semesterTitle, setSemesterTitle] = useState<string>(
    currentSettings.semesterTitle || 'AY 2026-2027 1st Semester'
  );
  const [useCategoryOverrides, setUseCategoryOverrides] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  const handleSelectPreset = (hours: number) => {
    setDefaultGoal(hours);
    setScholarGoal(hours);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) return;
    setIsSaving(true);

    try {
      const trimmedSem = semesterTitle.trim();
      const updated: Partial<DutyGoalSettings> = {
        defaultGoalHours: Math.max(1, defaultGoal),
        scholarGoalHours: Math.max(1, scholarGoal),
        volunteerGoalHours: Math.max(1, volunteerGoal),
        internGoalHours: Math.max(1, internGoal),
        bothGoalHours: Math.max(1, bothGoal),
        semesterTitle: trimmedSem || undefined,
      };

      await settingsService.updateSettings(updated, 'Admin');
      if (trimmedSem) {
        await settingsService.registerSemesterOption(trimmedSem, 'Admin');
      }
      updatesService.recordLiveSystemChange({
        title: `Duty Goal & Clearance Targets Updated (${Math.max(1, defaultGoal)}h)`,
        category: 'policy',
        summary: `Updated target hours — Standard: ${Math.max(1, defaultGoal)}h, Scholar: ${Math.max(1, scholarGoal)}h, Volunteer: ${Math.max(1, volunteerGoal)}h, Intern: ${Math.max(1, internGoal)}h, Both: ${Math.max(1, bothGoal)}h${trimmedSem ? ` for ${trimmedSem}` : ''}.`,
        affectedAreas: ['Duty Goal Config (/src/components/DutyGoalModal.tsx)'],
        author: 'Admin',
      }).catch((err) => console.warn('Deferred live goal update:', err));
      if (onGoalUpdated) {
        onGoalUpdated(Math.max(1, defaultGoal));
      }

      setSuccessNotice('Duty Goal successfully saved and synchronized across all devices!');
      setTimeout(() => {
        onClose();
      }, 1200);
    } catch (err) {
      console.error('Failed to update duty goal settings:', err);
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm font-sans animate-in fade-in duration-200">
      <div className="w-full max-w-lg max-h-[92dvh] bg-neutral-900 neon-border-amber rounded-2xl shadow-2xl overflow-hidden flex flex-col">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-neutral-800 bg-neutral-950/70 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 shrink-0">
              <Target className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-neutral-100 font-mono tracking-wide uppercase truncate">
                Adjust Duty Goal &amp; Clearance Targets
              </h3>
              <p className="text-xs text-neutral-400 font-mono truncate">
                Admin configuration for required duty hours &amp; clearance
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Form */}
        <form onSubmit={handleSave} className="p-5 sm:p-6 space-y-5 flex-1 min-h-0 overflow-y-auto">
          {isReadOnly && (
            <div className="p-3 rounded-xl bg-purple-950/40 border border-purple-500/40 text-purple-200 text-xs font-mono">
              <strong>View Only Mode:</strong> Inspecting duty goal benchmarks in read-only mode. No changes can be saved.
            </div>
          )}

          {successNotice ? (
            <div className="p-4 rounded-xl bg-emerald-950/80 border border-emerald-600/60 text-emerald-200 flex items-center gap-3 text-xs font-mono">
              <Check className="w-5 h-5 text-emerald-400 shrink-0" />
              <span>{successNotice}</span>
            </div>
          ) : null}

          <fieldset disabled={isReadOnly} className="space-y-5 disabled:opacity-90">
          {/* 1. PRIMARY SYSTEM DUTY GOAL */}
          <div className="p-4 rounded-xl bg-neutral-950/80 border border-neutral-800 space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-mono font-bold text-neutral-100 uppercase tracking-wide flex items-center gap-2">
                <Clock className="w-4 h-4 text-emerald-400" />
                Standard Duty Goal Target
              </label>
              <span className="text-[11px] font-mono text-emerald-400 bg-emerald-950 px-2 py-0.5 rounded border border-emerald-800/60">
                Primary Benchmark
              </span>
            </div>

            <div className="flex items-center gap-3">
              <div className="relative flex-1">
                <input
                  type="number"
                  min="1"
                  max="500"
                  required
                  value={defaultGoal}
                  onChange={(e) => {
                    const val = Math.max(1, parseInt(e.target.value) || 1);
                    setDefaultGoal(val);
                    setScholarGoal(val);
                  }}
                  className="w-full bg-neutral-900 border border-neutral-700 focus:border-emerald-500 rounded-xl px-4 py-2.5 text-xl font-bold font-mono text-emerald-400 focus:outline-none"
                />
                <span className="absolute right-4 top-3 text-xs font-mono text-neutral-400">
                  HOURS
                </span>
              </div>

              {/* Increments */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    const val = Math.max(5, defaultGoal - 5);
                    setDefaultGoal(val);
                    setScholarGoal(val);
                  }}
                  className="px-2.5 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 font-mono text-xs cursor-pointer font-bold"
                  title="Minus 5 hours"
                >
                  -5h
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const val = defaultGoal + 5;
                    setDefaultGoal(val);
                    setScholarGoal(val);
                  }}
                  className="px-2.5 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 font-mono text-xs cursor-pointer font-bold"
                  title="Plus 5 hours"
                >
                  +5h
                </button>
              </div>
            </div>

            {/* Quick Presets */}
            <div>
              <span className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider block mb-1.5">
                Quick Goal Presets:
              </span>
              <div className="flex flex-wrap gap-1.5">
                {PRESET_HOURS.map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => handleSelectPreset(h)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-mono transition-all cursor-pointer ${
                      defaultGoal === h
                        ? 'bg-emerald-600 text-white font-bold ring-2 ring-emerald-400/30'
                        : 'bg-neutral-900 hover:bg-neutral-800 text-neutral-400 hover:text-neutral-200 border border-neutral-800'
                    }`}
                  >
                    {h} hrs
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 2. ROLE-BASED DUTY GOAL OVERRIDES */}
          <div className="p-4 rounded-xl bg-neutral-950/60 border border-neutral-800/80 space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-mono font-bold text-neutral-200 flex items-center gap-1.5">
                <Award className="w-3.5 h-3.5 text-blue-400" />
                <span>Classification Targets</span>
              </label>
              <button
                type="button"
                onClick={() => setUseCategoryOverrides(!useCategoryOverrides)}
                className="text-[11px] font-mono text-blue-400 hover:text-blue-300 cursor-pointer underline"
              >
                {useCategoryOverrides ? 'Collapse' : 'Customize per role'}
              </button>
            </div>

            {useCategoryOverrides && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
                {/* Scholar */}
                <div className="p-2.5 rounded-lg bg-neutral-900 border border-neutral-800 space-y-1">
                  <div className="flex items-center gap-1 text-[10px] font-mono font-semibold text-emerald-400">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    Scholar
                  </div>
                  <div className="relative">
                    <input
                      type="number"
                      min="1"
                      max="500"
                      value={scholarGoal}
                      onChange={(e) => setScholarGoal(Math.max(1, parseInt(e.target.value) || 1))}
                      className="w-full bg-neutral-950 border border-neutral-800 rounded px-2 py-1 text-xs font-mono text-neutral-100"
                    />
                    <span className="absolute right-2 top-1 text-[10px] text-neutral-500 font-mono">h</span>
                  </div>
                </div>

                {/* Volunteer */}
                <div className="p-2.5 rounded-lg bg-neutral-900 border border-neutral-800 space-y-1">
                  <div className="flex items-center gap-1 text-[10px] font-mono font-semibold text-sky-400">
                    <span className="w-1.5 h-1.5 rounded-full bg-sky-400" />
                    Volunteer
                  </div>
                  <div className="relative">
                    <input
                      type="number"
                      min="1"
                      max="500"
                      value={volunteerGoal}
                      onChange={(e) => setVolunteerGoal(Math.max(1, parseInt(e.target.value) || 1))}
                      className="w-full bg-neutral-950 border border-neutral-800 rounded px-2 py-1 text-xs font-mono text-neutral-100"
                    />
                    <span className="absolute right-2 top-1 text-[10px] text-neutral-500 font-mono">h</span>
                  </div>
                </div>

                {/* Intern */}
                <div className="p-2.5 rounded-lg bg-neutral-900 border border-neutral-800 space-y-1">
                  <div className="flex items-center gap-1 text-[10px] font-mono font-semibold text-amber-400">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                    Intern
                  </div>
                  <div className="relative">
                    <input
                      type="number"
                      min="1"
                      max="500"
                      value={internGoal}
                      onChange={(e) => setInternGoal(Math.max(1, parseInt(e.target.value) || 1))}
                      className="w-full bg-neutral-950 border border-neutral-800 rounded px-2 py-1 text-xs font-mono text-neutral-100"
                    />
                    <span className="absolute right-2 top-1 text-[10px] text-neutral-500 font-mono">h</span>
                  </div>
                </div>

                {/* Both */}
                <div className="p-2.5 rounded-lg bg-neutral-900 border border-neutral-800 space-y-1">
                  <div className="flex items-center gap-1 text-[10px] font-mono font-semibold text-purple-400">
                    <span className="w-1.5 h-1.5 rounded-full bg-purple-400" />
                    Both
                  </div>
                  <div className="relative">
                    <input
                      type="number"
                      min="1"
                      max="500"
                      value={bothGoal}
                      onChange={(e) => setBothGoal(Math.max(1, parseInt(e.target.value) || 1))}
                      className="w-full bg-neutral-950 border border-neutral-800 rounded px-2 py-1 text-xs font-mono text-neutral-100"
                    />
                    <span className="absolute right-2 top-1 text-[10px] text-neutral-500 font-mono">h</span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 3. ACADEMIC YEAR & SEMESTER OR TERM LABEL */}
          <div className="p-4 rounded-xl bg-neutral-950/60 border border-neutral-800/80 space-y-2">
            <label className="block text-xs font-mono font-bold text-neutral-200">
              Academic Year &amp; Semester Reference
            </label>
            <AcademicYearSemesterInput
              value={semesterTitle}
              onChange={setSemesterTitle}
              availableSemesters={settingsService.getSemesters()}
              accent="emerald"
              showNextButton={!isReadOnly}
              showQuickPresets={false}
              disabled={isReadOnly}
            />
          </div>
          </fieldset>

          {/* Real-time broadcast notice */}
          <div className="p-3 rounded-xl bg-blue-950/30 border border-blue-900/50 flex items-start gap-2.5">
            <Sparkles className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
            <p className="text-[11px] font-mono text-blue-300/90 leading-relaxed">
              When saved, this updated duty goal will immediately update all clearance progress bars, CSV reports, and statistics across every browser and device connected to the system.
            </p>
          </div>

          {/* Actions */}
          <div className="pt-3 border-t border-neutral-800 flex flex-wrap items-center justify-between gap-2">
            {!isReadOnly ? (
              <button
                type="button"
                onClick={() => {
                  setDefaultGoal(50);
                  setScholarGoal(50);
                  setVolunteerGoal(30);
                  setInternGoal(50);
                  setBothGoal(60);
                }}
                className="text-xs font-mono text-neutral-400 hover:text-neutral-200 cursor-pointer flex items-center gap-1"
              >
                <RefreshCw className="w-3 h-3" />
                Reset Defaults
              </button>
            ) : (
              <span className="text-[11px] font-mono text-purple-300">Read-Only View</span>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 text-xs font-mono transition-colors cursor-pointer"
              >
                {isReadOnly ? 'Close' : 'Cancel'}
              </button>
              {!isReadOnly && (
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-mono font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shadow-md"
                >
                  <Check className="w-3.5 h-3.5" />
                  {isSaving ? 'Syncing...' : 'Save & Broadcast Goal'}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

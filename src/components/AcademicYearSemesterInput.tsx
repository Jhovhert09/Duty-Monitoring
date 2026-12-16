import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  composeSemesterString,
  DEFAULT_TERM_OPTIONS,
  parseSemesterParts,
  shiftAcademicYearRange,
  suggestNextSemester,
} from '../services/settingsService';

interface AcademicYearSemesterInputProps {
  value: string;
  onChange: (newSemester: string) => void;
  availableSemesters?: string[];
  accent?: 'cyan' | 'emerald' | 'amber';
  required?: boolean;
  showNextButton?: boolean;
  showQuickPresets?: boolean;
  disabled?: boolean;
  helperText?: string;
}

export const AcademicYearSemesterInput: React.FC<AcademicYearSemesterInputProps> = ({
  value,
  onChange,
  availableSemesters = [],
  accent = 'cyan',
  required = false,
  showNextButton = true,
  showQuickPresets = true,
  disabled = false,
  helperText,
}) => {
  const initialParts = parseSemesterParts(value);
  const [ayInput, setAyInput] = useState<string>(initialParts.academicYear);
  const [termInput, setTermInput] = useState<string>(initialParts.term);
  const lastEmittedRef = useRef<string>(value);

  useEffect(() => {
    if (value !== lastEmittedRef.current) {
      const parsed = parseSemesterParts(value);
      setAyInput(parsed.academicYear);
      setTermInput(parsed.term);
      lastEmittedRef.current = value;
    }
  }, [value]);

  const emitCombined = (nextAy: string, nextTerm: string) => {
    const combined = composeSemesterString(nextAy, nextTerm);
    lastEmittedRef.current = combined;
    onChange(combined);
  };

  const handleAyChange = (nextAy: string) => {
    setAyInput(nextAy);
    emitCombined(nextAy, termInput);
  };

  const handleShiftAy = (delta: number) => {
    const shifted = shiftAcademicYearRange(ayInput, delta);
    setAyInput(shifted);
    emitCombined(shifted, termInput);
  };

  const handleTermChange = (nextTerm: string) => {
    setTermInput(nextTerm);
    emitCombined(ayInput, nextTerm);
  };

  const handleFullLabelChange = (rawFull: string) => {
    lastEmittedRef.current = rawFull;
    const parsed = parseSemesterParts(rawFull);
    if (/(?:AY\s*)?\d{4}/i.test(rawFull)) {
      setAyInput(parsed.academicYear);
      setTermInput(parsed.term);
    }
    onChange(rawFull);
  };

  const handleNextSemester = () => {
    const next = suggestNextSemester(value);
    const parsed = parseSemesterParts(next);
    setAyInput(parsed.academicYear);
    setTermInput(parsed.term);
    lastEmittedRef.current = next;
    onChange(next);
  };

  const borderFocus =
    accent === 'emerald'
      ? 'focus:border-emerald-500'
      : accent === 'amber'
      ? 'focus:border-amber-500'
      : 'focus:border-cyan-400';

  const activeChipClass =
    accent === 'emerald'
      ? 'bg-emerald-600 text-white font-bold'
      : accent === 'amber'
      ? 'bg-amber-600 text-neutral-950 font-bold'
      : 'bg-cyan-600 text-white font-bold';

  return (
    <fieldset disabled={disabled} className="space-y-2.5 disabled:opacity-80">
      {/* Row 1: Manual Academic Year + Term / Semester Builders */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {/* Manual Academic Year */}
        <div className="space-y-1">
          <label className="block text-[11px] font-mono text-neutral-300 font-semibold flex items-center justify-between">
            <span className="flex items-center gap-1">
              <Calendar className="w-3 h-3 text-cyan-400" />
              Academic Year (Manual)
            </span>
            <span className="text-[10px] text-neutral-500">e.g. 2026-2027</span>
          </label>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => handleShiftAy(-1)}
              className="px-2 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-neutral-300 hover:text-white transition-colors cursor-pointer shrink-0"
              title="Previous Academic Year (-1 yr)"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <input
              type="text"
              value={ayInput}
              onChange={(e) => handleAyChange(e.target.value)}
              placeholder="2026-2027"
              className={`w-full min-w-0 bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-1.5 text-xs font-mono font-bold text-cyan-300 focus:outline-none ${borderFocus}`}
            />
            <button
              type="button"
              onClick={() => handleShiftAy(1)}
              className="px-2 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-neutral-300 hover:text-white transition-colors cursor-pointer shrink-0"
              title="Next Academic Year (+1 yr)"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Term / Semester */}
        <div className="space-y-1">
          <label className="block text-[11px] font-mono text-neutral-300 font-semibold flex items-center justify-between">
            <span>Semester / Term</span>
            <span className="text-[10px] text-neutral-500">Select or type</span>
          </label>
          <input
            type="text"
            list="ay-term-options-list"
            value={termInput}
            onChange={(e) => handleTermChange(e.target.value)}
            placeholder="e.g. 1st Semester"
            className={`w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-1.5 text-xs font-mono text-neutral-100 focus:outline-none ${borderFocus}`}
          />
          <datalist id="ay-term-options-list">
            {DEFAULT_TERM_OPTIONS.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
        </div>
      </div>

      {/* Quick Term Chips */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[10px] font-mono text-neutral-500 mr-0.5">Term:</span>
        {DEFAULT_TERM_OPTIONS.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => handleTermChange(t)}
            className={`px-2 py-0.5 rounded-lg text-[10px] font-mono transition-colors cursor-pointer ${
              termInput.trim().toLowerCase() === t.toLowerCase()
                ? activeChipClass
                : 'bg-neutral-900 hover:bg-neutral-800 text-neutral-300 border border-neutral-800'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {/* Row 2: Full Shift Semester Output / Manual Override */}
      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-mono uppercase tracking-wider text-neutral-400">
            Final Shift Semester Label
          </span>
          {showNextButton && (
            <button
              type="button"
              onClick={handleNextSemester}
              className="text-[10px] font-mono text-cyan-300 hover:text-white bg-cyan-950/60 hover:bg-cyan-700/60 border border-cyan-700/60 px-2 py-0.5 rounded-md flex items-center gap-1 transition-colors cursor-pointer"
              title="Advance to the next term / academic year"
            >
              <span>Next Term</span>
              <ArrowRight className="w-2.5 h-2.5" />
            </button>
          )}
        </div>

        <input
          type="text"
          required={required}
          value={value}
          onChange={(e) => handleFullLabelChange(e.target.value)}
          placeholder="e.g. AY 2026-2027 1st Semester"
          className={`w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2 text-xs font-mono text-neutral-100 focus:outline-none ${borderFocus}`}
        />
      </div>

      {/* Optional saved semester presets */}
      {showQuickPresets && availableSemesters.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-0.5">
          {availableSemesters.slice(0, 6).map((sem) => (
            <button
              key={sem}
              type="button"
              onClick={() => {
                const parsed = parseSemesterParts(sem);
                setAyInput(parsed.academicYear);
                setTermInput(parsed.term);
                lastEmittedRef.current = sem;
                onChange(sem);
              }}
              className={`px-2 py-1 rounded-lg text-[10px] font-mono transition-colors cursor-pointer ${
                value === sem
                  ? activeChipClass
                  : 'bg-neutral-900 hover:bg-neutral-800 text-neutral-400 hover:text-neutral-200 border border-neutral-800'
              }`}
            >
              {sem}
            </button>
          ))}
        </div>
      )}

      {helperText && (
        <p className="text-[11px] text-neutral-400 font-mono leading-relaxed">{helperText}</p>
      )}
    </fieldset>
  );
};

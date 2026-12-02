import React, { useEffect, useMemo, useState } from 'react';
import { X, Clock, Plus, CheckCircle2, AlertCircle, Sun, Sunset, Briefcase, Calendar } from 'lucide-react';
import { attendanceService, calculateDutyDuration, getTodayDateString, parseTimeToDate } from '../services/attendanceService';
import { adminLogService } from '../services/adminLogService';
import { settingsService } from '../services/settingsService';
import { DutyAction, Scholar } from '../types';

interface ManualLogModalProps {
  scholars: Scholar[];
  onClose: () => void;
  onAdded: () => void;
}

type EntryMode = 'SHIFT' | 'TIME_IN' | 'TIME_OUT';

export const ManualLogModal: React.FC<ManualLogModalProps> = ({ scholars, onClose, onAdded }) => {
  const [scholarId, setScholarId] = useState(scholars[0]?.id || '');
  const [entryMode, setEntryMode] = useState<EntryMode>('SHIFT');
  const [date, setDate] = useState(getTodayDateString());

  // Times
  const [timeIn, setTimeIn] = useState('08:00');
  const [timeOut, setTimeOut] = useState('17:00');
  const [singleTime, setSingleTime] = useState(() => {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  });

  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const availableSemesters = settingsService.getSemesters();
  const defaultGlobalSemester = settingsService.getSettings().semesterTitle || 'AY 2026-2027 1st Semester';

  // Selected scholar lookup
  const selectedScholar = useMemo(() => {
    return scholars.find((s) => s.id === scholarId) || scholars[0];
  }, [scholars, scholarId]);

  const [semester, setSemester] = useState<string>(
    selectedScholar?.dutySemester || defaultGlobalSemester
  );

  useEffect(() => {
    setSemester(selectedScholar?.dutySemester || defaultGlobalSemester);
  }, [selectedScholar?.id, selectedScholar?.dutySemester, defaultGlobalSemester]);

  // If entryMode is TIME_OUT, try to find existing TIME IN for this scholar on the selected date
  const existingTimeInToday = useMemo(() => {
    if (!scholarId || !date) return null;
    const scholarLogs = attendanceService.getLogs()
      .filter((l) => l.scholarId === scholarId && l.date === date && l.action === 'TIME IN')
      .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
    return scholarLogs.length > 0 ? scholarLogs[scholarLogs.length - 1] : null;
  }, [scholarId, date]);

  useEffect(() => {
    if (entryMode === 'TIME_OUT') {
      if (existingTimeInToday) {
        const d = parseTimeToDate(date, existingTimeInToday.timeIn || existingTimeInToday.timeDisplay);
        if (d && !isNaN(d.getTime())) {
          setTimeIn(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);
          return;
        }
      }
      setTimeIn('08:00');
    }
  }, [entryMode, existingTimeInToday, date]);

  // Automatic live duration calculation
  const calculatedDuration = useMemo(() => {
    try {
      if (entryMode === 'SHIFT') {
        if (!timeIn || !timeOut || !date) return null;
        const start = parseTimeToDate(date, timeIn);
        const end = parseTimeToDate(date, timeOut);
        if (!start || !end || isNaN(start.getTime()) || isNaN(end.getTime()) || end.getTime() <= start.getTime()) {
          return null;
        }
        return calculateDutyDuration(timeIn, timeOut, timeIn, timeOut);
      } else if (entryMode === 'TIME_OUT') {
        const fallbackIn = '08:00';
        const effectiveInTime = timeIn || (existingTimeInToday?.timeDisplay ? existingTimeInToday.timeDisplay : fallbackIn);
        if (!effectiveInTime || !singleTime || !date) return null;

        const start = parseTimeToDate(date, effectiveInTime);
        const end = parseTimeToDate(date, singleTime);
        if (!start || !end || isNaN(start.getTime()) || isNaN(end.getTime()) || end.getTime() <= start.getTime()) {
          return null;
        }
        return calculateDutyDuration(effectiveInTime, singleTime, effectiveInTime, singleTime);
      } else {
        // TIME_IN mode - if timeOut is filled, compute duration
        if (timeOut && date && singleTime) {
          const start = parseTimeToDate(date, singleTime);
          const end = parseTimeToDate(date, timeOut);
          if (start && end && end.getTime() > start.getTime()) {
            return calculateDutyDuration(singleTime, timeOut, singleTime, timeOut);
          }
        }
      }
      return null;
    } catch {
      return null;
    }
  }, [entryMode, date, timeIn, timeOut, singleTime, existingTimeInToday]);

  // Presets handler
  const handleApplyPreset = (inVal: string, outVal: string, label: string) => {
    setTimeIn(inVal);
    setTimeOut(outVal);
    if (!notes) {
      setNotes(label);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!scholarId) {
      setError('Please select an active scholar or volunteer.');
      return;
    }

    setIsSubmitting(true);

    try {
      if (entryMode === 'SHIFT') {
        const start = parseTimeToDate(date, timeIn);
        const end = parseTimeToDate(date, timeOut);
        if (!start || !end || end.getTime() <= start.getTime()) {
          throw new Error('Please ensure Clock Out time is later than Clock In time.');
        }
        if (!calculatedDuration || calculatedDuration.minutes <= 0) {
          throw new Error('Official duty starts at 08:00 AM. Clock Out time must be after 08:00 AM to credit duty duration.');
        }

        await attendanceService.addManualShift({
          scholarId,
          date,
          timeIn,
          timeOut,
          semester: semester.trim() || undefined,
          notes: notes.trim() || 'Manual shift entry (auto-calculated duration)',
        });
      } else if (entryMode === 'TIME_OUT') {
        const fallbackIn = '08:00';
        const effectiveInTime = timeIn || (existingTimeInToday ? existingTimeInToday.timeDisplay : fallbackIn);
        const start = parseTimeToDate(date, effectiveInTime);
        const end = parseTimeToDate(date, singleTime);
        if (!start || !end || end.getTime() <= start.getTime()) {
          throw new Error('Please ensure Clock Out time is later than Clock In time.');
        }
        if (!calculatedDuration || calculatedDuration.minutes <= 0) {
          throw new Error('Official duty starts at 08:00 AM. Clock Out time must be after 08:00 AM to credit duty duration.');
        }

        // Always create a complete shift record so duration is never blank
        await attendanceService.addManualShift({
          scholarId,
          date,
          timeIn: effectiveInTime,
          timeOut: singleTime,
          semester: semester.trim() || undefined,
          notes: notes.trim() || 'Manual Clock Out entry (auto-calculated duration)',
        });
      } else {
        // TIME_IN mode: If timeOut is provided, save complete shift with duration
        if (timeOut && timeOut > singleTime) {
          await attendanceService.addManualShift({
            scholarId,
            date,
            timeIn: singleTime,
            timeOut,
            semester: semester.trim() || undefined,
            notes: notes.trim() || 'Manual shift entry (auto-calculated duration)',
          });
        } else {
          // Single TIME IN clock-in
          await attendanceService.addManualLog({
            scholarId,
            action: 'TIME IN',
            date,
            time: singleTime,
            semester: semester.trim() || undefined,
            notes: notes.trim() || 'Manual Clock In entry',
          });
        }
      }

      const targetScholar = scholars.find((s) => s.id === scholarId);
      adminLogService.recordLog(
        'ATTENDANCE_LOG_MANUAL_ENTRY',
        'Manual Attendance Log Recorded',
        `Admin logged ${entryMode} on ${date} (${semester.trim() || defaultGlobalSemester}) for ${targetScholar?.name || 'Scholar'} (${targetScholar?.studentId || scholarId}).`,
        'SUCCESS'
      );

      onAdded();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to record manual attendance.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm">
      <div className="w-full max-w-lg max-h-[92dvh] bg-neutral-900 neon-border-emerald rounded-2xl shadow-2xl overflow-hidden flex flex-col font-sans">
        {/* Header */}
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-neutral-800 bg-neutral-950/70 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <Clock className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-neutral-100 font-mono tracking-wide uppercase">
                Manual Attendance Entry
              </h3>
              <p className="text-[11px] text-neutral-400 font-mono">
                Official duty starts 8:00 AM • Auto-calculates duration &amp; excludes 12PM–1PM lunch
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-red-950/60 border border-red-800 text-xs text-red-300 font-mono flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Scholar Selector */}
          <div>
            <label className="block text-xs font-mono font-medium text-neutral-300 mb-1.5">
              Select Student (Scholar / Volunteer / Intern) *
            </label>
            <select
              required
              value={scholarId}
              onChange={(e) => setScholarId(e.target.value)}
              className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2.5 text-xs text-neutral-200 focus:outline-none focus:border-emerald-500 font-sans"
            >
              {scholars.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.studentId}) • [{(s.affiliationType || 'Scholar') === 'Both' ? 'Scholar & Volunteer' : (s.affiliationType || 'Scholar')}] - {s.program || 'Duty Scholar'}
                </option>
              ))}
            </select>
          </div>

          {/* Mode Selector */}
          <div>
            <label className="block text-xs font-mono font-medium text-neutral-300 mb-1.5">
              Entry Type *
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setEntryMode('SHIFT')}
                className={`py-2 px-2.5 rounded-xl border text-xs font-mono font-semibold transition-all cursor-pointer flex flex-col items-center gap-0.5 ${
                  entryMode === 'SHIFT'
                    ? 'bg-emerald-600/25 border-emerald-500 text-emerald-300 ring-1 ring-emerald-500/40 shadow-sm'
                    : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-neutral-200'
                }`}
              >
                <span>Full Shift</span>
                <span className="text-[10px] text-emerald-400 font-normal">Auto Duration</span>
              </button>
              <button
                type="button"
                onClick={() => setEntryMode('TIME_OUT')}
                className={`py-2 px-2.5 rounded-xl border text-xs font-mono font-semibold transition-all cursor-pointer flex flex-col items-center gap-0.5 ${
                  entryMode === 'TIME_OUT'
                    ? 'bg-teal-600/25 border-teal-500 text-teal-300 ring-1 ring-teal-500/40 shadow-sm'
                    : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-neutral-200'
                }`}
              >
                <span>Time Out Only</span>
                <span className="text-[10px] text-teal-400 font-normal">Auto Pairing</span>
              </button>
              <button
                type="button"
                onClick={() => setEntryMode('TIME_IN')}
                className={`py-2 px-2.5 rounded-xl border text-xs font-mono font-semibold transition-all cursor-pointer flex flex-col items-center gap-0.5 ${
                  entryMode === 'TIME_IN'
                    ? 'bg-blue-600/25 border-blue-500 text-blue-300 ring-1 ring-blue-500/40 shadow-sm'
                    : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-neutral-200'
                }`}
              >
                <span>Time In Only</span>
                <span className="text-[10px] text-blue-400 font-normal">Shift Clock-In</span>
              </button>
            </div>
          </div>

          {/* Duty Date & Shift Semester */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-mono font-medium text-neutral-300 mb-1.5 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-neutral-400" />
                <span>Duty Date *</span>
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2 text-xs text-neutral-200 focus:outline-none focus:border-emerald-500 font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-mono font-medium text-cyan-300 mb-1.5 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-cyan-400" />
                <span>Shift Semester</span>
              </label>
              <input
                type="text"
                list="manual-log-semesters-list"
                value={semester}
                onChange={(e) => setSemester(e.target.value)}
                placeholder="e.g. AY 2026-2027 1st Semester"
                className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2 text-xs text-neutral-200 focus:outline-none focus:border-cyan-500 font-mono"
              />
              <datalist id="manual-log-semesters-list">
                {availableSemesters.map((sem) => (
                  <option key={sem} value={sem} />
                ))}
              </datalist>
            </div>
          </div>

          {/* Quick Presets (For Full Shift mode) */}
          {entryMode === 'SHIFT' && (
            <div>
              <span className="block text-[11px] font-mono text-neutral-400 mb-1.5">
                Quick Shift Presets (Click to apply):
              </span>
              <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                <button
                  type="button"
                  onClick={() => handleApplyPreset('08:00', '12:00', 'Morning Duty Shift')}
                  className="px-2.5 py-1.5 rounded-lg bg-neutral-950 border border-neutral-800 hover:border-emerald-500/50 text-neutral-300 hover:text-emerald-300 text-left transition-colors cursor-pointer flex items-center justify-between"
                >
                  <span className="flex items-center gap-1.5">
                    <Sun className="w-3 h-3 text-amber-400" />
                    Morning (08:00–12:00)
                  </span>
                  <span className="font-bold text-emerald-400">4h</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyPreset('13:00', '17:00', 'Afternoon Duty Shift')}
                  className="px-2.5 py-1.5 rounded-lg bg-neutral-950 border border-neutral-800 hover:border-teal-500/50 text-neutral-300 hover:text-teal-300 text-left transition-colors cursor-pointer flex items-center justify-between"
                >
                  <span className="flex items-center gap-1.5">
                    <Sunset className="w-3 h-3 text-orange-400" />
                    Afternoon (13:00–17:00)
                  </span>
                  <span className="font-bold text-teal-400">4h</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyPreset('08:00', '17:00', 'Full Day Office Shift')}
                  className="px-2.5 py-1.5 rounded-lg bg-neutral-950 border border-neutral-800 hover:border-emerald-500/50 text-neutral-300 hover:text-emerald-300 text-left transition-colors cursor-pointer flex items-center justify-between"
                >
                  <span className="flex items-center gap-1.5">
                    <Briefcase className="w-3 h-3 text-emerald-400" />
                    Full Day (08:00–17:00)
                  </span>
                  <span className="font-bold text-emerald-400">8h</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyPreset('17:00', '20:00', 'Evening Special Duty')}
                  className="px-2.5 py-1.5 rounded-lg bg-neutral-950 border border-neutral-800 hover:border-blue-500/50 text-neutral-300 hover:text-blue-300 text-left transition-colors cursor-pointer flex items-center justify-between"
                >
                  <span className="flex items-center gap-1.5">
                    <Clock className="w-3 h-3 text-blue-400" />
                    Evening (17:00–20:00)
                  </span>
                  <span className="font-bold text-blue-400">3h</span>
                </button>
              </div>
            </div>
          )}

          {/* Time Inputs */}
          {entryMode === 'SHIFT' ? (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-mono font-medium text-emerald-400 mb-1.5">
                  Time In (Clock In) *
                </label>
                <input
                  type="time"
                  required
                  value={timeIn}
                  onChange={(e) => setTimeIn(e.target.value)}
                  className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2 text-xs text-neutral-200 focus:outline-none focus:border-emerald-500 font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-mono font-medium text-teal-400 mb-1.5">
                  Time Out (Clock Out) *
                </label>
                <input
                  type="time"
                  required
                  value={timeOut}
                  onChange={(e) => setTimeOut(e.target.value)}
                  className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2 text-xs text-neutral-200 focus:outline-none focus:border-emerald-500 font-mono"
                />
              </div>
            </div>
          ) : entryMode === 'TIME_OUT' ? (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-mono font-medium text-emerald-400 mb-1.5">
                    Clocked In At
                  </label>
                  <input
                    type="time"
                    value={timeIn}
                    onChange={(e) => setTimeIn(e.target.value)}
                    placeholder={existingTimeInToday?.timeDisplay || '08:00'}
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2 text-xs text-neutral-200 focus:outline-none focus:border-emerald-500 font-mono"
                  />
                  {existingTimeInToday && (
                    <span className="text-[10px] text-emerald-400 font-mono mt-1 block">
                      Found in DB: In at {existingTimeInToday.timeDisplay}
                    </span>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-mono font-medium text-teal-400 mb-1.5">
                    Clock Out Time *
                  </label>
                  <input
                    type="time"
                    required
                    value={singleTime}
                    onChange={(e) => setSingleTime(e.target.value)}
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2 text-xs text-neutral-200 focus:outline-none focus:border-emerald-500 font-mono"
                  />
                </div>
              </div>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-mono font-medium text-emerald-400 mb-1.5">
                Clock In Time (HH:MM) *
              </label>
              <input
                type="time"
                required
                value={singleTime}
                onChange={(e) => setSingleTime(e.target.value)}
                className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2 text-xs text-neutral-200 focus:outline-none focus:border-emerald-500 font-mono"
              />
            </div>
          )}

          {/* AUTOMATIC DURATION CALCULATION PREVIEW CARD */}
          {(entryMode === 'SHIFT' || entryMode === 'TIME_OUT') && (
            <div className="p-3.5 rounded-xl bg-gradient-to-r from-emerald-950/40 via-neutral-900 to-neutral-900 border border-emerald-500/40">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="text-xs font-bold font-mono uppercase tracking-wider text-emerald-300">
                    Automatically Calculated Duration
                  </span>
                </div>
                {calculatedDuration && (
                  <span className="text-base font-bold font-mono text-emerald-400 bg-emerald-950 px-2.5 py-0.5 rounded-lg border border-emerald-500/40">
                    {calculatedDuration.display}
                  </span>
                )}
              </div>

              {calculatedDuration ? (
                <div className="mt-2 space-y-1 text-xs font-mono text-neutral-300">
                  {calculatedDuration.anchoredToOfficialStart && (
                    <div className="flex items-center justify-between text-[11px] text-cyan-300 bg-cyan-950/30 px-2 py-0.5 rounded border border-cyan-800/40">
                      <span>✓ Official 8:00 AM Duty Start:</span>
                      <span className="font-bold">Counted from 08:00 AM</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between text-[11px] text-neutral-400">
                    <span>Gross Counted Time:</span>
                    <span className="text-neutral-200">{Math.floor(calculatedDuration.grossMinutes / 60)}h {calculatedDuration.grossMinutes % 60}m</span>
                  </div>
                  {calculatedDuration.lunchDeductedMinutes > 0 ? (
                    <div className="flex items-center justify-between text-[11px] text-amber-300/90 bg-amber-950/30 px-2 py-0.5 rounded border border-amber-800/40">
                      <span>✓ 12:00 PM – 1:00 PM Lunch Break:</span>
                      <span className="font-bold">-{calculatedDuration.lunchDeductedMinutes}m deducted</span>
                    </div>
                  ) : (
                    <div className="text-[10px] text-neutral-500">
                      No overlap with 12:00 PM – 1:00 PM lunch break window
                    </div>
                  )}
                  <div className="flex items-center justify-between font-bold pt-1 border-t border-neutral-800 text-emerald-400">
                    <span>Net Duty Duration Credited:</span>
                    <span>{calculatedDuration.display}</span>
                  </div>
                </div>
              ) : (
                <p className="text-[11px] text-neutral-500 font-mono mt-1">
                  Specify Clock In and Clock Out times above to automatically calculate duration.
                </p>
              )}
            </div>
          )}

          {/* Reason / Admin Notes */}
          <div>
            <label className="block text-xs font-mono font-medium text-neutral-300 mb-1.5">
              Reason / Admin Remarks
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Phone battery drained; verified by front desk supervisor"
              className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2 text-xs text-neutral-200 focus:outline-none focus:border-emerald-500 font-sans"
            />
          </div>

          </div>

          {/* Footer actions */}
          <div className="px-5 sm:px-6 py-4 border-t border-neutral-800 bg-neutral-950/70 flex items-center justify-end gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 text-xs font-mono transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-mono font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow-lg shadow-emerald-950/50 disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isSubmitting ? 'Recording...' : 'Save Manual Record (Auto-Add Duration)'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

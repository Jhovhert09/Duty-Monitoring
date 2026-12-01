import React, { useMemo, useState } from 'react';
import { X, Clock, CheckCircle2, AlertCircle, Sun, Sunset, Briefcase, Calendar, Save } from 'lucide-react';
import { attendanceService, calculateDutyDuration, parseTimeToDate } from '../services/attendanceService';
import { rosterService } from '../services/rosterService';
import { settingsService } from '../services/settingsService';
import { AttendanceLog } from '../types';

interface EditLogModalProps {
  log: AttendanceLog;
  onClose: () => void;
  onUpdated: () => void;
}

export const EditLogModal: React.FC<EditLogModalProps> = ({ log, onClose, onUpdated }) => {
  const timeDetails = attendanceService.getLogTimeDetails(log);

  const [date, setDate] = useState(log.date);
  
  // Convert 12-hour or arbitrary time string to 24-hour HH:mm
  const to24Hour = (timeStr?: string, defaultVal = '08:00') => {
    if (!timeStr || timeStr === '—') return defaultVal;
    if (/^\d{2}:\d{2}$/.test(timeStr)) return timeStr;
    const parsed = parseTimeToDate(log.date || '2026-01-01', timeStr);
    if (parsed && !isNaN(parsed.getTime())) {
      const h = String(parsed.getHours()).padStart(2, '0');
      const m = String(parsed.getMinutes()).padStart(2, '0');
      return `${h}:${m}`;
    }
    return defaultVal;
  };

  const [timeIn, setTimeIn] = useState(() => to24Hour(timeDetails.timeIn || log.timeIn, '08:00'));
  const [timeOut, setTimeOut] = useState(() => {
    const rawOut = timeDetails.timeOut || log.timeOut || (log.action === 'TIME OUT' ? log.timeDisplay : undefined);
    return to24Hour(rawOut, '17:00');
  });
  const availableSemesters = settingsService.getSemesters();
  const [semester, setSemester] = useState(
    () =>
      log.semester ||
      rosterService.getScholarById(log.scholarId)?.dutySemester ||
      settingsService.getSettings().semesterTitle ||
      'AY 2026-2027 1st Semester'
  );
  const [notes, setNotes] = useState(log.notes || '');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Automatic live duration calculation
  const calculatedDuration = useMemo(() => {
    try {
      if (!timeIn || !timeOut || !date) return null;
      const inDate = parseTimeToDate(date, timeIn);
      const outDate = parseTimeToDate(date, timeOut);
      if (!inDate || !outDate || isNaN(inDate.getTime()) || isNaN(outDate.getTime()) || outDate.getTime() <= inDate.getTime()) {
        return null;
      }
      return calculateDutyDuration(timeIn, timeOut, timeIn, timeOut);
    } catch {
      return null;
    }
  }, [date, timeIn, timeOut]);

  // Quick preset handler
  const handleApplyPreset = (inVal: string, outVal: string, label: string) => {
    setTimeIn(inVal);
    setTimeOut(outVal);
    if (!notes || notes === 'Manual desk override') {
      setNotes(label);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const inDate = parseTimeToDate(date, timeIn);
    const outDate = parseTimeToDate(date, timeOut);
    if (!inDate || !outDate || outDate.getTime() <= inDate.getTime()) {
      setError('Clock Out time must be later than Clock In time to calculate duration.');
      return;
    }
    if (!calculatedDuration || calculatedDuration.minutes <= 0) {
      setError('Official duty starts at 08:00 AM. Clock Out time must be after 08:00 AM to credit duty duration.');
      return;
    }

    setIsSubmitting(true);

    try {
      await attendanceService.updateLog(log.id, {
        date,
        timeIn,
        timeOut,
        semester: semester.trim() || undefined,
        durationMinutes: calculatedDuration.minutes,
        durationDisplay: calculatedDuration.display,
        lunchDeductedMinutes: calculatedDuration.lunchDeductedMinutes,
        notes: notes.trim() || 'Manual shift update (auto duration)',
      });

      onUpdated();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update attendance record.');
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
                Edit Record &amp; Set Duration
              </h3>
              <p className="text-[11px] text-neutral-400 font-mono">
                {log.scholarName} ({log.studentId}) •{' '}
                {log.method === 'QR_SCAN' ? 'QR Station Scan' : 'Manual Entry'}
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
        <form onSubmit={handleSave} className="flex flex-col flex-1 min-h-0 overflow-hidden">
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-red-950/60 border border-red-800 text-xs text-red-300 font-mono flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Quick Presets */}
          <div>
            <span className="block text-[11px] font-mono text-neutral-400 mb-1.5">
              Quick Shift Duration Presets (Click to apply):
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
                onClick={() => handleApplyPreset('09:30', '15:30', 'Front Desk Shift')}
                className="px-2.5 py-1.5 rounded-lg bg-neutral-950 border border-neutral-800 hover:border-blue-500/50 text-neutral-300 hover:text-blue-300 text-left transition-colors cursor-pointer flex items-center justify-between"
              >
                <span className="flex items-center gap-1.5">
                  <Clock className="w-3 h-3 text-blue-400" />
                  09:30 – 15:30
                </span>
                <span className="font-bold text-blue-400">5h</span>
              </button>
            </div>
          </div>

          {/* Date & Shift Semester */}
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
                list="edit-log-semesters-list"
                value={semester}
                onChange={(e) => setSemester(e.target.value)}
                placeholder="e.g. AY 2026-2027 1st Semester"
                className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2 text-xs text-neutral-200 focus:outline-none focus:border-cyan-500 font-mono"
              />
              <datalist id="edit-log-semesters-list">
                {availableSemesters.map((sem) => (
                  <option key={sem} value={sem} />
                ))}
              </datalist>
            </div>
          </div>

          {/* Times */}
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

          {/* AUTOMATIC DURATION CALCULATION PREVIEW */}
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
                Set Time In and Time Out above to automatically calculate duration.
              </p>
            )}
          </div>

          {/* Notes */}
          <div>
            <label className="block text-xs font-mono font-medium text-neutral-300 mb-1.5">
              Reason / Admin Notes
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Corrected manual shift hours"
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
              disabled={isSubmitting || !calculatedDuration || calculatedDuration.minutes <= 0}
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-mono font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow-lg shadow-emerald-950/50 disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isSubmitting ? 'Saving...' : 'Save & Update Duration'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

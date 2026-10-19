import React, { useState } from 'react';
import { X, Clock, Plus } from 'lucide-react';
import { attendanceService, getTodayDateString } from '../services/attendanceService';
import { DutyAction, Scholar } from '../types';

interface ManualLogModalProps {
  scholars: Scholar[];
  onClose: () => void;
  onAdded: () => void;
}

export const ManualLogModal: React.FC<ManualLogModalProps> = ({ scholars, onClose, onAdded }) => {
  const [scholarId, setScholarId] = useState(scholars[0]?.id || '');
  const [action, setAction] = useState<DutyAction>('TIME IN');
  const [date, setDate] = useState(getTodayDateString());
  const [time, setTime] = useState(() => {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  });
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!scholarId) {
      setError('Please select a scholar.');
      return;
    }

    try {
      await attendanceService.addManualLog({
        scholarId,
        action,
        date,
        time,
        notes: notes.trim() || 'Manual desk override',
      });
      onAdded();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to record manual log.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="w-full max-w-md bg-neutral-900 border border-neutral-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col font-sans">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-800 bg-neutral-950/60">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm font-bold text-neutral-100 font-mono tracking-wide uppercase">
              Manual Duty Attendance Entry
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-red-950/50 border border-red-800 text-xs text-red-300 font-mono">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-mono font-medium text-neutral-300 mb-1.5">
              Select Scholar or Volunteer *
            </label>
            <select
              required
              value={scholarId}
              onChange={(e) => setScholarId(e.target.value)}
              className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2 text-xs text-neutral-200 focus:outline-none focus:border-emerald-500 font-sans"
            >
              {scholars.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.studentId}) • [{(s.affiliationType || 'Scholar') === 'Both' ? 'Scholar & Volunteer' : (s.affiliationType || 'Scholar')}] - {s.program || 'Duty Scholar'}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-mono font-medium text-neutral-300 mb-1.5">
              Action Recorded *
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setAction('TIME IN')}
                className={`py-2 px-3 rounded-xl border text-xs font-mono font-semibold transition-all cursor-pointer ${
                  action === 'TIME IN'
                    ? 'bg-emerald-600/30 border-emerald-500 text-emerald-300'
                    : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-neutral-200'
                }`}
              >
                TIME IN
              </button>
              <button
                type="button"
                onClick={() => setAction('TIME OUT')}
                className={`py-2 px-3 rounded-xl border text-xs font-mono font-semibold transition-all cursor-pointer ${
                  action === 'TIME OUT'
                    ? 'bg-teal-600/30 border-teal-500 text-teal-300'
                    : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-neutral-200'
                }`}
              >
                TIME OUT
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-mono font-medium text-neutral-300 mb-1.5">
                Duty Date *
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2 text-xs text-neutral-200 focus:outline-none focus:border-emerald-500 font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-mono font-medium text-neutral-300 mb-1.5">
                Time (HH:MM) *
              </label>
              <input
                type="time"
                required
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2 text-xs text-neutral-200 focus:outline-none focus:border-emerald-500 font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-mono font-medium text-neutral-300 mb-1.5">
              Reason / Admin Notes
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Scholar smartphone uncharged; verified at desk"
              className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2 text-xs text-neutral-200 focus:outline-none focus:border-emerald-500 font-sans"
            />
          </div>

          {/* Footer actions */}
          <div className="pt-4 border-t border-neutral-800 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 text-xs font-mono transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-mono font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Save Manual Attendance
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

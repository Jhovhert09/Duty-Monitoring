import React, { useState } from 'react';
import { X, UserPlus, Save } from 'lucide-react';
import { rosterService } from '../services/rosterService';
import { Scholar, ShiftType } from '../types';

interface ScholarFormModalProps {
  scholarToEdit?: Scholar | null;
  onClose: () => void;
  onSaved: () => void;
}

const DEFAULT_SHIFTS: ShiftType[] = [
  'Morning Shift (08:00 - 12:00)',
  'Afternoon Shift (13:00 - 17:00)',
  'Evening Shift (17:00 - 20:00)',
  'Flexible / Special Duty',
];

const DEFAULT_UNITS = [
  'Media Production',
  'Press & Editorial',
  'Social Media & Digital Assets',
  'Public Information & Front Desk',
  'Broadcast & Livestream Tech',
  'Photojournalism & Coverage',
  'Graphic Design & Branding',
];

export const ScholarFormModal: React.FC<ScholarFormModalProps> = ({ scholarToEdit, onClose, onSaved }) => {
  const [name, setName] = useState(scholarToEdit?.name || '');
  const [studentId, setStudentId] = useState(scholarToEdit?.studentId || '');
  const [email, setEmail] = useState(scholarToEdit?.email || '');
  const [phone, setPhone] = useState(scholarToEdit?.phone || '');
  const [assignedShift, setAssignedShift] = useState<ShiftType>(
    scholarToEdit?.assignedShift || DEFAULT_SHIFTS[0]
  );
  const [unit, setUnit] = useState(scholarToEdit?.unit || DEFAULT_UNITS[0]);
  const [customShift, setCustomShift] = useState('');
  const [isCustomShift, setIsCustomShift] = useState(false);
  const [active, setActive] = useState(scholarToEdit ? scholarToEdit.active : true);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError('Scholar name is required.');
      return;
    }
    if (!studentId.trim()) {
      setError('Student ID is required.');
      return;
    }

    const shiftToSave = isCustomShift && customShift.trim() ? customShift.trim() : assignedShift;

    try {
      if (scholarToEdit) {
        await rosterService.updateScholar(scholarToEdit.id, {
          name: name.trim(),
          studentId: studentId.trim(),
          email: email.trim(),
          phone: phone.trim(),
          assignedShift: shiftToSave,
          unit,
          active,
        });
      } else {
        await rosterService.addScholar({
          name: name.trim(),
          studentId: studentId.trim(),
          email: email.trim(),
          phone: phone.trim(),
          assignedShift: shiftToSave,
          unit,
          active,
        });
      }
      onSaved();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save scholar to centralized database.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="w-full max-w-lg bg-neutral-900 border border-neutral-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col font-sans">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-800 bg-neutral-950/60">
          <div className="flex items-center gap-2.5">
            <UserPlus className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm font-bold text-neutral-100 font-mono tracking-wide uppercase">
              {scholarToEdit ? 'Edit Scholar Details' : 'Register New Duty Scholar'}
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

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-mono font-medium text-neutral-300 mb-1.5">
                Full Name *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Maria Clara Santos"
                className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2 text-xs text-neutral-100 focus:outline-none focus:border-emerald-500 font-sans"
              />
            </div>

            <div>
              <label className="block text-xs font-mono font-medium text-neutral-300 mb-1.5">
                Student ID Number *
              </label>
              <input
                type="text"
                required
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                placeholder="e.g. 2024-10050"
                className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2 text-xs text-neutral-100 focus:outline-none focus:border-emerald-500 font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-mono font-medium text-neutral-300 mb-1.5">
                Email Address
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="scholar@osc.edu"
                className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2 text-xs text-neutral-100 focus:outline-none focus:border-emerald-500 font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-mono font-medium text-neutral-300 mb-1.5">
                Contact Phone
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+63 9XX XXX XXXX"
                className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2 text-xs text-neutral-100 focus:outline-none focus:border-emerald-500 font-mono"
              />
            </div>
          </div>

          {/* Unit / Specialization */}
          <div>
            <label className="block text-xs font-mono font-medium text-neutral-300 mb-1.5">
              Assigned OSC Unit
            </label>
            <select
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2 text-xs text-neutral-200 focus:outline-none focus:border-emerald-500 font-sans"
            >
              {DEFAULT_UNITS.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>

          {/* Shift Schedule */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-mono font-medium text-neutral-300">
                Assigned Shift Schedule
              </label>
              <button
                type="button"
                onClick={() => setIsCustomShift(!isCustomShift)}
                className="text-[11px] text-emerald-400 hover:underline font-mono cursor-pointer"
              >
                {isCustomShift ? 'Choose standard shift' : 'Custom schedule'}
              </button>
            </div>

            {isCustomShift ? (
              <input
                type="text"
                value={customShift}
                onChange={(e) => setCustomShift(e.target.value)}
                placeholder="e.g. Special Events (15:00 - 19:00)"
                className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2 text-xs text-neutral-100 focus:outline-none focus:border-emerald-500 font-mono"
              />
            ) : (
              <select
                value={assignedShift}
                onChange={(e) => setAssignedShift(e.target.value as ShiftType)}
                className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2 text-xs text-neutral-200 focus:outline-none focus:border-emerald-500 font-sans"
              >
                {DEFAULT_SHIFTS.map((shift) => (
                  <option key={shift} value={shift}>
                    {shift}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Active status */}
          <div className="pt-2 flex items-center justify-between p-3 rounded-xl bg-neutral-950/60 border border-neutral-800">
            <div>
              <div className="text-xs font-medium text-neutral-200 font-mono">
                Active Duty Status
              </div>
              <div className="text-[11px] text-neutral-400">
                Inactive scholars will be blocked from logging attendance at the kiosk
              </div>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-neutral-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-neutral-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600" />
            </label>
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
              <Save className="w-3.5 h-3.5" />
              {scholarToEdit ? 'Save Changes' : 'Register Scholar & Generate QR'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

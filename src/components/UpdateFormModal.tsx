import React, { useState } from 'react';
import { X, Sparkles, Check, Plus, Trash2, Tag, Calendar, Layers, AlertCircle } from 'lucide-react';
import { SystemUpdateItem } from '../types';
import { formatCurrentSystemDate, updatesService } from '../services/updatesService';

interface UpdateFormModalProps {
  itemToEdit?: SystemUpdateItem | null;
  onClose: () => void;
  onSaved: () => void;
}

export const UpdateFormModal: React.FC<UpdateFormModalProps> = ({
  itemToEdit,
  onClose,
  onSaved,
}) => {
  const latestVersion = updatesService.getLatestVersion();
  const [title, setTitle] = useState(itemToEdit?.title || '');
  const [version, setVersion] = useState(itemToEdit?.version || latestVersion);
  const [category, setCategory] = useState<SystemUpdateItem['category']>(
    itemToEdit?.category || 'feature'
  );
  const [date, setDate] = useState(() => {
    if (itemToEdit?.date) return itemToEdit.date;
    return formatCurrentSystemDate();
  });
  const [summary, setSummary] = useState(itemToEdit?.summary || '');
  const [detailsText, setDetailsText] = useState(
    itemToEdit?.details?.join('\n') || ''
  );
  const [affectedAreasText, setAffectedAreasText] = useState(
    itemToEdit?.affectedAreas?.join('\n') || ''
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Please provide a title for this system update.');
      return;
    }
    if (!summary.trim()) {
      setError('Please provide a summary describing what was changed or added.');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    const details = detailsText
      .split('\n')
      .map((d) => d.trim())
      .filter((d) => d.length > 0);

    const affectedAreas = affectedAreasText
      .split('\n')
      .map((a) => a.trim())
      .filter((a) => a.length > 0);

    try {
      if (itemToEdit) {
        await updatesService.updateItem(itemToEdit.id, {
          title: title.trim(),
          version: version.trim() || latestVersion,
          category,
          date: date.trim() || formatCurrentSystemDate(),
          summary: summary.trim(),
          details: details.length > 0 ? details : [summary.trim()],
          affectedAreas:
            affectedAreas.length > 0 ? affectedAreas : ['System Core'],
        });
      } else {
        await updatesService.addUpdate({
          title: title.trim(),
          version: version.trim() || latestVersion,
          category,
          date: date.trim() || formatCurrentSystemDate(),
          summary: summary.trim(),
          details: details.length > 0 ? details : [summary.trim()],
          affectedAreas:
            affectedAreas.length > 0 ? affectedAreas : ['System Core'],
        });
      }
      onSaved();
      onClose();
    } catch (err) {
      console.error(err);
      setError('Failed to save system update. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150">
      <div className="bg-neutral-900 neon-border-fuchsia rounded-3xl w-full max-w-xl max-h-[92dvh] overflow-hidden shadow-2xl flex flex-col">
        {/* Header */}
        <div className="p-5 sm:p-6 border-b border-neutral-800 flex items-center justify-between bg-neutral-950/60 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-white font-mono uppercase tracking-wide truncate">
                {itemToEdit ? 'Edit System Update' : 'Publish Dynamic System Update'}
              </h2>
              <p className="text-xs text-neutral-400 font-mono truncate">
                Changes will be synced instantly across all stations &amp; admin portals
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-400 hover:text-white transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4 text-xs font-mono flex-1 min-h-0 overflow-y-auto">
          {error && (
            <div className="p-3 rounded-xl bg-red-950/60 border border-red-500/40 text-red-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-neutral-300 font-semibold uppercase text-[11px] flex items-center gap-1.5">
              <span>Update Title</span>
              <span className="text-red-400">*</span>
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. 1-Click Export All Shift Breakdowns, Unified Attendance..."
              className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2 text-neutral-100 placeholder:text-neutral-600 focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label className="text-neutral-300 font-semibold uppercase text-[11px]">
                Version
              </label>
              <input
                type="text"
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                placeholder={`e.g. ${latestVersion}`}
                className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2 text-neutral-100 placeholder:text-neutral-600 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-neutral-300 font-semibold uppercase text-[11px]">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as any)}
                className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2 text-neutral-200 focus:outline-none focus:border-emerald-500"
              >
                <option value="feature">Feature</option>
                <option value="bugfix">Bug Fix</option>
                <option value="policy">Policy / Clearance</option>
                <option value="export">Data &amp; Export</option>
                <option value="general">General Update</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-neutral-300 font-semibold uppercase text-[11px]">
                  Date Display
                </label>
                <button
                  type="button"
                  onClick={() => setDate(formatCurrentSystemDate())}
                  className="text-[10px] text-emerald-400 hover:text-emerald-300 underline cursor-pointer"
                >
                  Today
                </button>
              </div>
              <input
                type="text"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                placeholder={`e.g. ${formatCurrentSystemDate()}`}
                className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2 text-neutral-100 placeholder:text-neutral-600 focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-neutral-300 font-semibold uppercase text-[11px] flex items-center gap-1.5">
              <span>Summary</span>
              <span className="text-red-400">*</span>
            </label>
            <textarea
              required
              rows={2}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="1-2 sentences summarizing the change..."
              className="w-full bg-neutral-950 border border-neutral-800 rounded-xl p-3 text-neutral-100 placeholder:text-neutral-600 focus:outline-none focus:border-emerald-500 font-sans text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-neutral-300 font-semibold uppercase text-[11px]">
              Detailed Highlights / Bullet Points (One per line)
            </label>
            <textarea
              rows={3}
              value={detailsText}
              onChange={(e) => setDetailsText(e.target.value)}
              placeholder="e.g. Added real-time listener for multi-device sync&#10;Updated clearance signature with bold lead name"
              className="w-full bg-neutral-950 border border-neutral-800 rounded-xl p-3 text-neutral-100 placeholder:text-neutral-600 focus:outline-none focus:border-emerald-500 font-sans text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-neutral-300 font-semibold uppercase text-[11px]">
              Affected Areas / File Paths (One per line)
            </label>
            <textarea
              rows={2}
              value={affectedAreasText}
              onChange={(e) => setAffectedAreasText(e.target.value)}
              placeholder="e.g. Admin Portal (/src/components/AdminPortal.tsx)&#10;PDF Report Service (/src/services/pdfReportService.ts)"
              className="w-full bg-neutral-950 border border-neutral-800 rounded-xl p-3 text-neutral-100 placeholder:text-neutral-600 focus:outline-none focus:border-emerald-500 font-mono text-[11px]"
            />
          </div>

          {/* Action buttons */}
          <div className="pt-4 border-t border-neutral-800 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center gap-2 transition-colors cursor-pointer shadow-lg disabled:opacity-50"
            >
              <Check className="w-4 h-4" />
              <span>{itemToEdit ? 'Save Changes' : 'Publish Update'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

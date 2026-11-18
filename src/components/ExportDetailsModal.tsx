import React, { useEffect, useState } from 'react';
import {
  X,
  UserCheck,
  Building2,
  Clock,
  Download,
  RefreshCw,
  AlertCircle,
  FileCheck2,
} from 'lucide-react';
import { ExportMetadata } from '../types';
import { settingsService } from '../services/settingsService';
import { RunningNeonCard } from './RunningNeonCard';

interface ExportDetailsModalProps {
  isOpen: boolean;
  fileLabel: string;
  isExporting?: boolean;
  onConfirm: (metadata: ExportMetadata) => void | Promise<void>;
  onClose: () => void;
}

function getLocalDateValue(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getLocalTimeValue(date = new Date()): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function formatExportTimestamp(dateStr: string, timeStr: string): string {
  if (!dateStr || !timeStr) return '';
  try {
    const dt = new Date(`${dateStr}T${timeStr}`);
    if (isNaN(dt.getTime())) return `${dateStr} ${timeStr}`;
    const formattedDate = dt.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
    const formattedTime = dt.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
    return `${formattedDate} • ${formattedTime}`;
  } catch {
    return `${dateStr} ${timeStr}`;
  }
}

export const ExportDetailsModal: React.FC<ExportDetailsModalProps> = ({
  isOpen,
  fileLabel,
  isExporting = false,
  onConfirm,
  onClose,
}) => {
  const orgConfig = settingsService.getOrgConfig();
  const availableUnits = settingsService.getUnits();

  const [exportedBy, setExportedBy] = useState<string>('');
  const [office, setOffice] = useState<string>(orgConfig.officeName || 'Office of Strategic Communications');
  const [exportDate, setExportDate] = useState<string>(() => getLocalDateValue());
  const [exportTime, setExportTime] = useState<string>(() => getLocalTimeValue());
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Sync fresh current date/time each time modal opens
  useEffect(() => {
    if (!isOpen) return;
    const now = new Date();
    setExportDate(getLocalDateValue(now));
    setExportTime(getLocalTimeValue(now));
    setErrorMsg(null);
    const savedName = sessionStorage.getItem('osc_last_exporter_name') || '';
    const savedOffice =
      sessionStorage.getItem('osc_last_exporter_office') ||
      orgConfig.officeName ||
      'Office of Strategic Communications';
    setExportedBy(savedName);
    setOffice(savedOffice);
  }, [isOpen, orgConfig.officeName]);

  // Close cleanly on Escape
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isExporting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isExporting, onClose]);

  if (!isOpen) return null;

  const formattedTimestamp = formatExportTimestamp(exportDate, exportTime);

  const handleSetCurrentTime = () => {
    const now = new Date();
    setExportDate(getLocalDateValue(now));
    setExportTime(getLocalTimeValue(now));
    setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = exportedBy.trim();
    const cleanOffice = office.trim();

    if (!cleanName) {
      setErrorMsg('Please enter the name of the person exporting the file.');
      return;
    }
    if (!cleanOffice) {
      setErrorMsg('Please enter the office name before exporting.');
      return;
    }
    if (!exportDate || !exportTime) {
      setErrorMsg('Please specify the date and time exported.');
      return;
    }

    sessionStorage.setItem('osc_last_exporter_name', cleanName);
    sessionStorage.setItem('osc_last_exporter_office', cleanOffice);
    setErrorMsg(null);

    await onConfirm({
      exportedBy: cleanName,
      office: cleanOffice,
      exportedAt: formattedTimestamp || `${exportDate} ${exportTime}`,
    });
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-sm font-sans animate-in fade-in duration-150"
      onClick={() => {
        if (!isExporting) onClose();
      }}
    >
      <div
        className="w-full max-w-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <RunningNeonCard
          variant="emerald"
          roundedClassName="rounded-3xl"
          innerRoundedClassName="rounded-[22px]"
          borderThickness="2px"
          className="w-full max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden"
        >
          {/* Header */}
          <div className="px-5 sm:px-6 py-4 border-b border-neutral-800 bg-neutral-950/90 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
                <FileCheck2 className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-neutral-100 font-mono uppercase tracking-wide">
                  Export Verification Details
                </h3>
                <p className="text-[11px] text-emerald-300/90 font-mono truncate">
                  {fileLabel}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={isExporting}
              className="p-1.5 rounded-xl text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors cursor-pointer disabled:opacity-40 shrink-0"
              aria-label="Close export details dialog"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Scrollable Form Body */}
          <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
            <div className="flex-1 overflow-y-auto min-h-0 p-5 sm:p-6 space-y-4">
              <p className="text-xs text-neutral-400 leading-relaxed">
                Before generating your file, please enter who is exporting the record, the issuing office, and the export timestamp to be stamped on the document.
              </p>

              {errorMsg && (
                <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/40 text-rose-300 text-xs font-mono flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* 1. Exporter Name */}
              <div>
                <label className="flex items-center gap-1.5 text-xs font-mono font-semibold text-neutral-300 mb-1.5">
                  <UserCheck className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Exported By (Full Name) *</span>
                </label>
                <input
                  type="text"
                  autoFocus
                  required
                  value={exportedBy}
                  onChange={(e) => {
                    setExportedBy(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder="Enter your full name (e.g. Maria Clara / Admin Staff)"
                  className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-3.5 py-2.5 text-sm text-neutral-100 placeholder-neutral-500 focus:outline-none focus:border-emerald-400 transition-colors"
                />
              </div>

              {/* 2. Office */}
              <div>
                <label className="flex items-center gap-1.5 text-xs font-mono font-semibold text-neutral-300 mb-1.5">
                  <Building2 className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Office / Department *</span>
                </label>
                <input
                  type="text"
                  required
                  list="export-office-suggestions"
                  value={office}
                  onChange={(e) => {
                    setOffice(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder="Enter office name (e.g. Office of Strategic Communications)"
                  className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-3.5 py-2.5 text-sm text-neutral-100 placeholder-neutral-500 focus:outline-none focus:border-cyan-400 transition-colors"
                />
                <datalist id="export-office-suggestions">
                  {orgConfig.officeName && <option value={orgConfig.officeName} />}
                  {orgConfig.institutionName && <option value={orgConfig.institutionName} />}
                  {availableUnits.map((unit) => (
                    <option key={unit} value={unit} />
                  ))}
                </datalist>
              </div>

              {/* 3. Date & Time Exported */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="flex items-center gap-1.5 text-xs font-mono font-semibold text-neutral-300">
                    <Clock className="w-3.5 h-3.5 text-amber-400" />
                    <span>Time Exported *</span>
                  </label>
                  <button
                    type="button"
                    onClick={handleSetCurrentTime}
                    className="px-2.5 py-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-amber-300 border border-amber-500/30 text-[11px] font-mono flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Set Current Time</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="date"
                    required
                    value={exportDate}
                    onChange={(e) => setExportDate(e.target.value)}
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-3 py-2 text-xs font-mono text-neutral-100 focus:outline-none focus:border-amber-400 [color-scheme:dark]"
                  />
                  <input
                    type="time"
                    required
                    value={exportTime}
                    onChange={(e) => setExportTime(e.target.value)}
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-3 py-2 text-xs font-mono text-neutral-100 focus:outline-none focus:border-amber-400 [color-scheme:dark]"
                  />
                </div>
              </div>

              {/* Live Stamp Preview */}
              <div className="p-3 rounded-xl bg-neutral-950/80 border border-neutral-800/90 space-y-1">
                <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-500 font-bold">
                  Export Attribution Stamp Preview
                </div>
                <div className="text-[11px] font-mono text-neutral-300 leading-relaxed break-words">
                  Exported By:{' '}
                  <span className="text-emerald-300 font-semibold">
                    {exportedBy.trim() || '—'}
                  </span>{' '}
                  |{' '}
                  <span className="text-cyan-300 font-semibold">
                    {office.trim() || '—'}
                  </span>{' '}
                  | Time Exported:{' '}
                  <span className="text-amber-300 font-semibold">
                    {formattedTimestamp || '—'}
                  </span>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="px-5 sm:px-6 py-4 border-t border-neutral-800 bg-neutral-950/85 flex items-center justify-end gap-2.5 shrink-0 font-mono text-xs">
              <button
                type="button"
                onClick={onClose}
                disabled={isExporting}
                className="px-4 py-2.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isExporting}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-2 transition-all cursor-pointer shadow-lg shadow-emerald-950/60 disabled:opacity-60"
              >
                <Download className="w-4 h-4" />
                <span>{isExporting ? 'Exporting...' : 'Confirm & Export File'}</span>
              </button>
            </div>
          </form>
        </RunningNeonCard>
      </div>
    </div>
  );
};

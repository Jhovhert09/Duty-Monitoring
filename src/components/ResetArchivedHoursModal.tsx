import React, { useState } from 'react';
import {
  Archive,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  X,
  History,
  ShieldAlert,
  Loader2,
  Users,
  User,
  Clock,
  Sparkles,
  ArrowRight,
  RotateCcw,
} from 'lucide-react';
import { Scholar } from '../types';
import { attendanceService } from '../services/attendanceService';
import { adminLogService } from '../services/adminLogService';

interface ResetArchivedHoursModalProps {
  scholars: Scholar[];
  initialScholarId?: string | null;
  onClose: () => void;
  onSuccess?: () => void;
  onViewArchivedRepository?: (scholarId?: string) => void;
}

export const ResetArchivedHoursModal: React.FC<ResetArchivedHoursModalProps> = ({
  scholars,
  initialScholarId = null,
  onClose,
  onSuccess,
  onViewArchivedRepository,
}) => {
  const [targetScope, setTargetScope] = useState<'all' | 'specific'>(
    initialScholarId ? 'specific' : 'all'
  );
  const [selectedScholarId, setSelectedScholarId] = useState<string>(
    initialScholarId || (scholars[0]?.id ?? '')
  );
  const [actionType, setActionType] = useState<'archive' | 'reset'>('archive');
  const [archiveReason, setArchiveReason] = useState<string>(
    'Term / Semester Rollover - Fresh Duty Hours Cycle'
  );
  const [confirmationPhrase, setConfirmationPhrase] = useState<string>('');
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Active duty stats calculation
  const targetScholar = scholars.find((s) => s.id === selectedScholarId);
  const allLogs = attendanceService.getLogs();
  
  const eligibleActiveLogs = allLogs.filter((l) => {
    if (l.isArchived) return false;
    if (targetScope === 'specific' && l.scholarId !== selectedScholarId) return false;
    return true;
  });

  const activeMinutes = eligibleActiveLogs.reduce((acc, curr) => acc + (curr.durationMinutes || 0), 0);
  const activeHours = Math.floor(activeMinutes / 60);
  const activeMins = activeMinutes % 60;
  const activeHoursDisplay = activeHours > 0 ? `${activeHours}h ${activeMins}m` : `${activeMins}m`;

  // Archived stats
  const archivedStats = attendanceService.getArchivedDutyStats(
    targetScope === 'specific' ? selectedScholarId : undefined
  );

  const requiredConfirmPhrase = actionType === 'reset' ? 'PERMANENTLY RESET' : 'ARCHIVE HOURS';
  const isConfirmValid = confirmationPhrase.trim().toUpperCase() === requiredConfirmPhrase;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isConfirmValid) return;

    setIsProcessing(true);
    setNotice(null);

    const scholarIdOption = targetScope === 'specific' ? selectedScholarId : undefined;
    const scholarNameLabel = targetScope === 'specific' && targetScholar ? targetScholar.name : 'All Registered Scholars';

    try {
      if (actionType === 'archive') {
        const result = await attendanceService.archiveDutyHours({
          scholarId: scholarIdOption,
          reason: archiveReason.trim() || 'Term Rollover',
        });

        await adminLogService.recordLog(
          'DUTY_HOURS_ARCHIVED',
          `Archived Duty Hours: ${scholarNameLabel}`,
          `Archived ${result.archivedCount} active duty shift logs (${activeHoursDisplay}). Scholars start fresh from 0h while historical transcripts remain preserved in the archive. Batch: ${result.batchId}`,
          'SUCCESS',
          undefined,
          {
            scope: targetScope,
            scholarId: scholarIdOption,
            archivedCount: result.archivedCount,
            batchId: result.batchId,
            reason: archiveReason,
          }
        );

        setNotice({
          type: 'success',
          message: `Successfully archived ${result.archivedCount} duty records (${activeHoursDisplay})! Scholars now restart on a fresh 0h duty cycle.`,
        });
      } else {
        // Reset / Delete
        const result = await attendanceService.resetDutyHours({
          scholarId: scholarIdOption,
        });

        await adminLogService.recordLog(
          'DUTY_HOURS_RESET',
          `Reset Duty Hours: ${scholarNameLabel}`,
          `Permanently cleared and reset ${result.deletedCount} duty attendance logs (${activeHoursDisplay}) for ${scholarNameLabel}.`,
          'WARNING',
          undefined,
          {
            scope: targetScope,
            scholarId: scholarIdOption,
            deletedCount: result.deletedCount,
          }
        );

        setNotice({
          type: 'success',
          message: `Successfully reset and cleared ${result.deletedCount} records for ${scholarNameLabel}. Duty hours restarted at 0h.`,
        });
      }

      if (onSuccess) onSuccess();
      setTimeout(() => {
        onClose();
      }, 1500);
    } catch (err: unknown) {
      console.error(err);
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to process duty hours operation.',
      });
      setIsProcessing(false);
    }
  };

  const handleRestore = async () => {
    setIsProcessing(true);
    const scholarIdOption = targetScope === 'specific' ? selectedScholarId : undefined;
    const scholarNameLabel = targetScope === 'specific' && targetScholar ? targetScholar.name : 'All Registered Scholars';

    try {
      const res = await attendanceService.restoreArchivedDutyHours({
        scholarId: scholarIdOption,
      });

      await adminLogService.recordLog(
        'DUTY_HOURS_RESTORED',
        `Restored Archived Duty Hours: ${scholarNameLabel}`,
        `Restored ${res.restoredCount} previously archived duty attendance logs back into active calculations for ${scholarNameLabel}.`,
        'SUCCESS',
        undefined,
        {
          scope: targetScope,
          scholarId: scholarIdOption,
          restoredCount: res.restoredCount,
        }
      );

      setNotice({
        type: 'success',
        message: `Restored ${res.restoredCount} archived shift records back into active duty hours!`,
      });

      if (onSuccess) onSuccess();
      setTimeout(() => {
        onClose();
      }, 1500);
    } catch (err: unknown) {
      console.error(err);
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to restore archived records.',
      });
      setIsProcessing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md overflow-y-auto animate-in fade-in duration-150">
      <div className="w-full max-w-xl bg-neutral-900 neon-border-amber rounded-3xl shadow-2xl overflow-hidden flex flex-col font-sans my-6">
        {/* Header */}
        <div className="px-6 py-4 border-b border-neutral-800 bg-neutral-950/80 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <Archive className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-neutral-100 font-mono tracking-wide uppercase flex items-center gap-2">
                <span>Archive or Reset Duty Hours</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-950 text-amber-300 border border-amber-500/40">
                  New Semester / Cycle
                </span>
              </h3>
              <p className="text-[11px] text-neutral-400 font-mono">
                Start scholars on new duty hours while preserving or wiping previous records
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-400 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Notice alert */}
        {notice && (
          <div
            className={`p-4 mx-6 mt-4 rounded-2xl text-xs font-mono flex items-start gap-2.5 ${
              notice.type === 'success'
                ? 'bg-emerald-950/70 border border-emerald-500/50 text-emerald-300'
                : 'bg-red-950/70 border border-red-500/50 text-red-300'
            }`}
          >
            {notice.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            )}
            <span>{notice.message}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* Action Choice: Archive (Safe & Recommended) vs Permanent Reset */}
          <div className="space-y-2">
            <label className="block text-xs font-mono font-semibold text-neutral-300">
              1. Select Action Type:
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Option A: Archive Hours */}
              <div
                onClick={() => setActionType('archive')}
                className={`p-4 rounded-2xl border cursor-pointer transition-all flex flex-col justify-between ${
                  actionType === 'archive'
                    ? 'bg-amber-950/30 border-amber-500 shadow-md ring-1 ring-amber-500/50'
                    : 'bg-neutral-950/50 border-neutral-800 hover:border-neutral-700'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-bold font-mono text-amber-300 flex items-center gap-1.5">
                      <Archive className="w-4 h-4 text-amber-400" />
                      Archive Existing Hours
                    </span>
                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-500/40">
                      RECOMMENDED
                    </span>
                  </div>
                  <p className="text-[11px] text-neutral-400 font-sans leading-relaxed">
                    Safely rolls over duty hours back to <strong>0h</strong>. Keeps full historical shift transcripts in the archive so transcripts and past semester reports remain accessible.
                  </p>
                </div>
                <div className="mt-3 pt-2 border-t border-neutral-800 text-[10px] font-mono text-amber-400/90 flex items-center gap-1">
                  <Sparkles className="w-3 h-3" />
                  <span>Allows instant 1-click restore if needed</span>
                </div>
              </div>

              {/* Option B: Permanent Reset */}
              <div
                onClick={() => setActionType('reset')}
                className={`p-4 rounded-2xl border cursor-pointer transition-all flex flex-col justify-between ${
                  actionType === 'reset'
                    ? 'bg-red-950/30 border-red-500 shadow-md ring-1 ring-red-500/50'
                    : 'bg-neutral-950/50 border-neutral-800 hover:border-neutral-700'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-bold font-mono text-red-300 flex items-center gap-1.5">
                      <RefreshCw className="w-4 h-4 text-red-400" />
                      Permanently Wipe &amp; Reset
                    </span>
                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-red-950 text-red-300 border border-red-500/40">
                      DESTRUCTIVE
                    </span>
                  </div>
                  <p className="text-[11px] text-neutral-400 font-sans leading-relaxed">
                    Permanently deletes all selected attendance shift records from Cloud Firestore and local storage. Useful only when completely clearing test data or purged semesters.
                  </p>
                </div>
                <div className="mt-3 pt-2 border-t border-neutral-800 text-[10px] font-mono text-red-400/90 flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3" />
                  <span>Irreversible deletion</span>
                </div>
              </div>
            </div>
          </div>

          {/* Scope Selector: All Scholars vs Single Scholar */}
          <div className="space-y-2">
            <label className="block text-xs font-mono font-semibold text-neutral-300">
              2. Select Application Scope:
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setTargetScope('all')}
                className={`p-3 rounded-xl border text-xs font-mono font-medium flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                  targetScope === 'all'
                    ? 'bg-neutral-800 text-white border-emerald-500 shadow-sm'
                    : 'bg-neutral-950 text-neutral-400 border-neutral-800 hover:text-white'
                }`}
              >
                <Users className="w-4 h-4 text-emerald-400" />
                <span>All Scholars ({scholars.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setTargetScope('specific')}
                className={`p-3 rounded-xl border text-xs font-mono font-medium flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                  targetScope === 'specific'
                    ? 'bg-neutral-800 text-white border-emerald-500 shadow-sm'
                    : 'bg-neutral-950 text-neutral-400 border-neutral-800 hover:text-white'
                }`}
              >
                <User className="w-4 h-4 text-blue-400" />
                <span>Individual Scholar</span>
              </button>
            </div>

            {/* Individual Scholar Selector */}
            {targetScope === 'specific' && (
              <div className="pt-2 animate-in fade-in duration-150">
                <select
                  value={selectedScholarId}
                  onChange={(e) => setSelectedScholarId(e.target.value)}
                  className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2 text-xs font-mono text-neutral-200 focus:outline-none focus:border-emerald-500 cursor-pointer"
                >
                  {scholars.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.studentId}) • {s.program}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Target Impact Snapshot Card */}
          <div className="p-4 rounded-2xl bg-neutral-950/80 border border-neutral-800 space-y-3 font-mono text-xs">
            <div className="flex items-center justify-between text-neutral-400 pb-2 border-b border-neutral-800/80">
              <span className="flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-amber-400" />
                Current Active Duty to be {actionType === 'archive' ? 'Archived' : 'Reset'}:
              </span>
              <span className="text-sm font-bold text-amber-300">
                {activeHoursDisplay} ({eligibleActiveLogs.length} shifts)
              </span>
            </div>

            <div className="flex items-center justify-between text-[11px] text-neutral-400">
              <span>Target Scope:</span>
              <span className="text-neutral-200 font-semibold">
                {targetScope === 'all'
                  ? `All ${scholars.length} Duty Scholars & Volunteers`
                  : `${targetScholar?.name} (${targetScholar?.studentId})`}
              </span>
            </div>

            <div className="flex items-center justify-between text-[11px] text-neutral-400">
              <span>New Starting Balance:</span>
              <span className="text-emerald-400 font-bold flex items-center gap-1">
                <span>0h 00m</span>
                <span className="text-[10px] text-neutral-500">(Fresh Starting Baseline)</span>
              </span>
            </div>

            {archivedStats.archivedLogsCount > 0 && actionType === 'archive' && (
              <div className="pt-2 border-t border-neutral-800/80 flex items-center justify-between text-[11px]">
                <span className="text-neutral-400">
                  Previously Archived in Repository:
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-purple-300 font-bold">
                    {archivedStats.archivedHoursDisplay} ({archivedStats.archivedLogsCount} records)
                  </span>
                  {onViewArchivedRepository && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onViewArchivedRepository(targetScope === 'specific' ? selectedScholarId : undefined);
                      }}
                      className="text-[10px] text-amber-400 hover:text-amber-300 underline font-semibold flex items-center gap-1 cursor-pointer"
                      title="View all archived records with start and last duty dates"
                    >
                      <Archive className="w-3 h-3" />
                      View Repository
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleRestore}
                    disabled={isProcessing}
                    className="text-[10px] text-emerald-400 hover:text-emerald-300 underline font-semibold flex items-center gap-1 cursor-pointer"
                    title="Restore previously archived duty hours back to active calculations"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Restore
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Reason / Reference for Archiving */}
          {actionType === 'archive' && (
            <div className="space-y-1.5">
              <label className="block text-xs font-mono font-medium text-neutral-300">
                Archive Reference / Semester Title:
              </label>
              <input
                type="text"
                value={archiveReason}
                onChange={(e) => setArchiveReason(e.target.value)}
                placeholder="e.g. AY 2026-2027 1st Semester Clearance Rollover"
                className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2 text-xs font-mono text-neutral-200 focus:outline-none focus:border-amber-500"
              />
            </div>
          )}

          {/* Security Confirmation Step */}
          <div className="p-4 rounded-2xl bg-neutral-950 border border-neutral-800 space-y-2">
            <label className="block text-xs font-mono font-bold text-neutral-200">
              Security Confirmation:
            </label>
            <p className="text-[11px] text-neutral-400 font-sans">
              To confirm this action, please type{' '}
              <strong className="text-amber-300 font-mono select-all">
                {requiredConfirmPhrase}
              </strong>{' '}
              in the input below:
            </p>
            <input
              type="text"
              value={confirmationPhrase}
              onChange={(e) => setConfirmationPhrase(e.target.value)}
              placeholder={`Type "${requiredConfirmPhrase}" to proceed`}
              className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-3.5 py-2 text-xs font-mono text-white focus:outline-none focus:border-amber-400"
            />
          </div>

          {/* Footer Actions */}
          <div className="pt-2 border-t border-neutral-800 flex items-center justify-between">
            <button
              type="button"
              onClick={onClose}
              disabled={isProcessing}
              className="px-4 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 text-xs font-mono transition-colors cursor-pointer"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={!isConfirmValid || isProcessing || eligibleActiveLogs.length === 0}
              className={`px-5 py-2 rounded-xl text-xs font-mono font-bold flex items-center gap-2 transition-all cursor-pointer shadow-md disabled:opacity-50 disabled:cursor-not-allowed ${
                actionType === 'reset'
                  ? 'bg-red-600 hover:bg-red-500 text-white'
                  : 'bg-amber-600 hover:bg-amber-500 text-neutral-950'
              }`}
            >
              {isProcessing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Processing...</span>
                </>
              ) : (
                <>
                  {actionType === 'reset' ? (
                    <RefreshCw className="w-4 h-4" />
                  ) : (
                    <Archive className="w-4 h-4" />
                  )}
                  <span>
                    {actionType === 'reset' ? 'Confirm Reset & Restart 0h' : 'Archive & Restart on New Duty Hours'}
                  </span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

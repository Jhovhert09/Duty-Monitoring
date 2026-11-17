import React, { useEffect, useState } from 'react';
import {
  Archive,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  X,
  Loader2,
  Users,
  User,
  Clock,
  Sparkles,
  ArrowRight,
  RotateCcw,
  Calendar,
} from 'lucide-react';
import { Scholar } from '../types';
import { attendanceService } from '../services/attendanceService';
import { adminLogService } from '../services/adminLogService';
import { rosterService } from '../services/rosterService';
import { settingsService, suggestNextSemester } from '../services/settingsService';

export type ResetArchiveModalAction = 'archive' | 'reset' | 'semester';

interface ResetArchivedHoursModalProps {
  scholars: Scholar[];
  initialScholarId?: string | null;
  initialAction?: ResetArchiveModalAction;
  onClose: () => void;
  onSuccess?: () => void;
  onViewArchivedRepository?: (scholarId?: string) => void;
}

export const ResetArchivedHoursModal: React.FC<ResetArchivedHoursModalProps> = ({
  scholars,
  initialScholarId = null,
  initialAction = 'archive',
  onClose,
  onSuccess,
  onViewArchivedRepository,
}) => {
  const globalSettings = settingsService.getSettings();
  const defaultGlobalSemester = globalSettings.semesterTitle || 'AY 2026-2027 1st Semester';
  const availableSemesters = settingsService.getSemesters();

  const [targetScope, setTargetScope] = useState<'all' | 'specific'>(
    initialScholarId ? 'specific' : 'all'
  );
  const [selectedScholarId, setSelectedScholarId] = useState<string>(
    initialScholarId || (scholars[0]?.id ?? '')
  );
  const [actionType, setActionType] = useState<ResetArchiveModalAction>(initialAction);

  const targetScholar = scholars.find((s) => s.id === selectedScholarId);
  const currentAssignedSemester =
    targetScope === 'specific'
      ? targetScholar?.dutySemester || defaultGlobalSemester
      : defaultGlobalSemester;

  const [completedSemester, setCompletedSemester] = useState<string>(currentAssignedSemester);
  const [assignNewSemester, setAssignNewSemester] = useState<boolean>(true);
  const [newSemester, setNewSemester] = useState<string>(() =>
    suggestNextSemester(currentAssignedSemester)
  );
  const [archiveReason, setArchiveReason] = useState<string>(
    'Term / Semester Rollover - Fresh Duty Hours Cycle'
  );
  const [confirmationPhrase, setConfirmationPhrase] = useState<string>('');
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Sync suggested completed/new semesters when scope or scholar changes
  useEffect(() => {
    setCompletedSemester(currentAssignedSemester);
    setNewSemester(suggestNextSemester(currentAssignedSemester));
  }, [currentAssignedSemester]);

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

  const targetGoalHours =
    targetScope === 'specific' && targetScholar
      ? targetScholar.targetDutyHours || settingsService.getGoalForAffiliation(targetScholar.affiliationType)
      : globalSettings.defaultGoalHours || 50;
  const isGoalAccomplished =
    targetScope === 'specific' && targetScholar ? activeMinutes >= targetGoalHours * 60 : false;

  const archivedStats = attendanceService.getArchivedDutyStats(
    targetScope === 'specific' ? selectedScholarId : undefined
  );

  const requiredConfirmPhrase = actionType === 'reset' ? 'PERMANENTLY RESET' : 'ARCHIVE HOURS';
  const isConfirmValid =
    actionType === 'semester'
      ? newSemester.trim().length > 0
      : confirmationPhrase.trim().toUpperCase() === requiredConfirmPhrase;

  const canSubmit =
    actionType === 'semester'
      ? !isProcessing && newSemester.trim().length > 0
      : !isProcessing && isConfirmValid && eligibleActiveLogs.length > 0;

  const applyNewSemesterUpdate = async (
    scholarIdOption: string | undefined,
    scholarNameLabel: string,
    nextSem: string
  ) => {
    const trimmed = nextSem.trim();
    if (!trimmed) return;

    if (scholarIdOption) {
      await rosterService.updateScholarSemester(scholarIdOption, trimmed);
    } else {
      await rosterService.updateAllScholarsSemester(trimmed);
      const currentList = settingsService.getSemesters();
      const updatedList = currentList.includes(trimmed) ? currentList : [trimmed, ...currentList];
      await settingsService.updateSettings(
        {
          semesterTitle: trimmed,
          availableSemesters: updatedList,
        },
        'Admin'
      );
    }

    await adminLogService.recordLog(
      'SCHOLAR_SEMESTER_UPDATED',
      `Shift Semester Updated: ${scholarNameLabel}`,
      `Assigned new shift semester "${trimmed}" for ${scholarNameLabel} (previous: "${currentAssignedSemester}").`,
      'SUCCESS',
      undefined,
      {
        scope: targetScope,
        scholarId: scholarIdOption,
        previousSemester: currentAssignedSemester,
        newSemester: trimmed,
      }
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    setIsProcessing(true);
    setNotice(null);

    const scholarIdOption = targetScope === 'specific' ? selectedScholarId : undefined;
    const scholarNameLabel =
      targetScope === 'specific' && targetScholar ? targetScholar.name : 'All Registered Scholars';

    try {
      if (actionType === 'semester') {
        const nextSem = newSemester.trim();
        await applyNewSemesterUpdate(scholarIdOption, scholarNameLabel, nextSem);

        setNotice({
          type: 'success',
          message: `Successfully set new shift semester "${nextSem}" for ${scholarNameLabel}! All upcoming shifts will be logged under ${nextSem}.`,
        });
      } else if (actionType === 'archive') {
        const result = await attendanceService.archiveDutyHours({
          scholarId: scholarIdOption,
          reason: archiveReason.trim() || 'Term Rollover',
          completedSemester: completedSemester.trim() || currentAssignedSemester,
        });

        await adminLogService.recordLog(
          'DUTY_HOURS_ARCHIVED',
          `Archived Duty Hours: ${scholarNameLabel}`,
          `Archived ${result.archivedCount} active duty shift logs (${activeHoursDisplay}, Semester: ${completedSemester.trim() || currentAssignedSemester}). Scholars start fresh from 0h while historical transcripts remain preserved in the archive. Batch: ${result.batchId}`,
          'SUCCESS',
          undefined,
          {
            scope: targetScope,
            scholarId: scholarIdOption,
            archivedCount: result.archivedCount,
            batchId: result.batchId,
            reason: archiveReason,
            completedSemester: completedSemester.trim() || currentAssignedSemester,
          }
        );

        let extraMsg = '';
        if (assignNewSemester && newSemester.trim()) {
          await applyNewSemesterUpdate(scholarIdOption, scholarNameLabel, newSemester.trim());
          extraMsg = ` New shift semester set to "${newSemester.trim()}".`;
        }

        setNotice({
          type: 'success',
          message: `Successfully archived ${result.archivedCount} duty records (${activeHoursDisplay})! Scholars now restart on a fresh 0h duty cycle.${extraMsg}`,
        });
      } else {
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

        let extraMsg = '';
        if (assignNewSemester && newSemester.trim()) {
          await applyNewSemesterUpdate(scholarIdOption, scholarNameLabel, newSemester.trim());
          extraMsg = ` New shift semester set to "${newSemester.trim()}".`;
        }

        setNotice({
          type: 'success',
          message: `Successfully reset and cleared ${result.deletedCount} records for ${scholarNameLabel}. Duty hours restarted at 0h.${extraMsg}`,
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
        message: err instanceof Error ? err.message : 'Failed to process operation.',
      });
      setIsProcessing(false);
    }
  };

  const handleRestore = async () => {
    setIsProcessing(true);
    const scholarIdOption = targetScope === 'specific' ? selectedScholarId : undefined;
    const scholarNameLabel =
      targetScope === 'specific' && targetScholar ? targetScholar.name : 'All Registered Scholars';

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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-150">
      <div className="w-full max-w-2xl max-h-[92dvh] bg-neutral-900 neon-border-amber rounded-3xl shadow-2xl overflow-hidden flex flex-col font-sans">
        {/* Pinned Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-neutral-800 bg-neutral-950/80 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
              {actionType === 'semester' ? <Calendar className="w-5 h-5 text-cyan-400" /> : <Archive className="w-5 h-5" />}
            </div>
            <div>
              <h3 className="text-sm font-bold text-neutral-100 font-mono tracking-wide uppercase flex items-center gap-2 flex-wrap">
                <span>Archive, Reset &amp; Semester Rollover</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-950 text-amber-300 border border-amber-500/40">
                  Shift Semester Control
                </span>
              </h3>
              <p className="text-[11px] text-neutral-400 font-mono">
                Archive accomplished duty hours or assign a new semester for the student&apos;s next shift cycle
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-400 hover:text-white transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form with Scrollable Body & Pinned Footer */}
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
            {/* Notice alert */}
            {notice && (
              <div
                className={`p-4 rounded-2xl text-xs font-mono flex items-start gap-2.5 ${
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

            {/* 1. Action Choice */}
            <div className="space-y-2">
              <label className="block text-xs font-mono font-semibold text-neutral-300">
                1. Select Action Type:
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {/* Option A: Archive Hours */}
                <div
                  onClick={() => setActionType('archive')}
                  className={`p-3.5 rounded-2xl border cursor-pointer transition-all flex flex-col justify-between ${
                    actionType === 'archive'
                      ? 'bg-amber-950/30 border-amber-500 shadow-md ring-1 ring-amber-500/50'
                      : 'bg-neutral-950/50 border-neutral-800 hover:border-neutral-700'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-1 mb-1.5">
                      <span className="text-xs font-bold font-mono text-amber-300 flex items-center gap-1.5">
                        <Archive className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span>Archive &amp; Rollover</span>
                      </span>
                    </div>
                    <p className="text-[11px] text-neutral-400 font-sans leading-relaxed">
                      Archives active hours to <strong>0h</strong>, preserves transcripts, and sets a new semester.
                    </p>
                  </div>
                  <div className="mt-2.5 pt-2 border-t border-neutral-800 text-[10px] font-mono text-emerald-400 flex items-center gap-1">
                    <Sparkles className="w-3 h-3 shrink-0" />
                    <span>Recommended after completion</span>
                  </div>
                </div>

                {/* Option B: Set Another New Semester */}
                <div
                  onClick={() => setActionType('semester')}
                  className={`p-3.5 rounded-2xl border cursor-pointer transition-all flex flex-col justify-between ${
                    actionType === 'semester'
                      ? 'bg-cyan-950/30 border-cyan-500 shadow-md ring-1 ring-cyan-500/50'
                      : 'bg-neutral-950/50 border-neutral-800 hover:border-neutral-700'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-1 mb-1.5">
                      <span className="text-xs font-bold font-mono text-cyan-300 flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                        <span>Set New Semester</span>
                      </span>
                    </div>
                    <p className="text-[11px] text-neutral-400 font-sans leading-relaxed">
                      Assigns another semester right away—ideal after a shift was archived or accomplished.
                    </p>
                  </div>
                  <div className="mt-2.5 pt-2 border-t border-neutral-800 text-[10px] font-mono text-cyan-400 flex items-center gap-1">
                    <ArrowRight className="w-3 h-3 shrink-0" />
                    <span>Works even at 0h active</span>
                  </div>
                </div>

                {/* Option C: Permanent Reset */}
                <div
                  onClick={() => setActionType('reset')}
                  className={`p-3.5 rounded-2xl border cursor-pointer transition-all flex flex-col justify-between ${
                    actionType === 'reset'
                      ? 'bg-red-950/30 border-red-500 shadow-md ring-1 ring-red-500/50'
                      : 'bg-neutral-950/50 border-neutral-800 hover:border-neutral-700'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-1 mb-1.5">
                      <span className="text-xs font-bold font-mono text-red-300 flex items-center gap-1.5">
                        <RefreshCw className="w-3.5 h-3.5 text-red-400 shrink-0" />
                        <span>Wipe &amp; Reset</span>
                      </span>
                    </div>
                    <p className="text-[11px] text-neutral-400 font-sans leading-relaxed">
                      Permanently deletes selected shift logs from Cloud Firestore and local storage.
                    </p>
                  </div>
                  <div className="mt-2.5 pt-2 border-t border-neutral-800 text-[10px] font-mono text-red-400/90 flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3 shrink-0" />
                    <span>Irreversible deletion</span>
                  </div>
                </div>
              </div>
            </div>

            {/* 2. Scope Selector */}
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

              {targetScope === 'specific' && (
                <div className="pt-2 animate-in fade-in duration-150">
                  <select
                    value={selectedScholarId}
                    onChange={(e) => setSelectedScholarId(e.target.value)}
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2 text-xs font-mono text-neutral-200 focus:outline-none focus:border-emerald-500 cursor-pointer"
                  >
                    {scholars.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.studentId}) • {s.dutySemester || defaultGlobalSemester}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* Target Impact Snapshot Card */}
            <div className="p-4 rounded-2xl bg-neutral-950/80 border border-neutral-800 space-y-2.5 font-mono text-xs">
              <div className="flex items-center justify-between text-neutral-400 pb-2 border-b border-neutral-800/80">
                <span className="flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-amber-400" />
                  Current Active Duty Hours:
                </span>
                <div className="flex items-center gap-2">
                  {isGoalAccomplished && (
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-950 text-emerald-300 border border-emerald-500/40 font-bold">
                      ✓ Goal Accomplished ({targetGoalHours}h)
                    </span>
                  )}
                  <span className="text-sm font-bold text-amber-300">
                    {activeHoursDisplay} ({eligibleActiveLogs.length} shifts)
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] text-neutral-400">
                <span>Current Shift Semester:</span>
                <span className="text-cyan-300 font-bold">{currentAssignedSemester}</span>
              </div>

              <div className="flex items-center justify-between text-[11px] text-neutral-400">
                <span>Target Scope:</span>
                <span className="text-neutral-200 font-semibold">
                  {targetScope === 'all'
                    ? `All ${scholars.length} Duty Scholars & Volunteers`
                    : `${targetScholar?.name} (${targetScholar?.studentId})`}
                </span>
              </div>

              {actionType !== 'semester' && (
                <div className="flex items-center justify-between text-[11px] text-neutral-400">
                  <span>New Starting Balance:</span>
                  <span className="text-emerald-400 font-bold flex items-center gap-1">
                    <span>0h 00m</span>
                    <span className="text-[10px] text-neutral-500">(Fresh Starting Baseline)</span>
                  </span>
                </div>
              )}

              {archivedStats.archivedLogsCount > 0 && (
                <div className="pt-2 border-t border-neutral-800/80 flex items-center justify-between text-[11px] flex-wrap gap-2">
                  <span className="text-neutral-400">Previously Archived in Repository:</span>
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

              {actionType !== 'semester' && eligibleActiveLogs.length === 0 && (
                <div className="pt-2 border-t border-neutral-800/80 flex items-center justify-between gap-2 text-[11px] text-cyan-300">
                  <span>Active hours are already 0m (archived/empty). Want to set their new semester?</span>
                  <button
                    type="button"
                    onClick={() => setActionType('semester')}
                    className="px-2.5 py-1 rounded-lg bg-cyan-600/30 hover:bg-cyan-600 text-cyan-200 hover:text-white border border-cyan-500/40 font-bold cursor-pointer shrink-0"
                  >
                    Switch to Set New Semester
                  </button>
                </div>
              )}
            </div>

            {/* Archive-specific fields */}
            {actionType === 'archive' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-mono font-medium text-neutral-300">
                    Completed Shift Semester:
                  </label>
                  <input
                    type="text"
                    list="modal-semesters-list"
                    value={completedSemester}
                    onChange={(e) => setCompletedSemester(e.target.value)}
                    placeholder="e.g. AY 2026-2027 1st Semester"
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2 text-xs font-mono text-neutral-200 focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-mono font-medium text-neutral-300">
                    Archive Reference / Reason:
                  </label>
                  <input
                    type="text"
                    value={archiveReason}
                    onChange={(e) => setArchiveReason(e.target.value)}
                    placeholder="e.g. Semester Clearance Rollover"
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2 text-xs font-mono text-neutral-200 focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>
            )}

            {/* New Semester Assignment Section */}
            <div className="p-4 rounded-2xl bg-cyan-950/20 border border-cyan-500/40 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-mono font-bold text-cyan-300 flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-cyan-400" />
                  <span>
                    {actionType === 'semester'
                      ? 'Assign New Shift Semester *'
                      : 'Set Another New Semester After Operation'}
                  </span>
                </label>

                {actionType !== 'semester' && (
                  <label className="inline-flex items-center gap-2 cursor-pointer text-[11px] font-mono text-cyan-200">
                    <input
                      type="checkbox"
                      checked={assignNewSemester}
                      onChange={(e) => setAssignNewSemester(e.target.checked)}
                      className="rounded border-cyan-600 bg-neutral-900 text-cyan-500 focus:ring-cyan-500"
                    />
                    <span>Roll over semester</span>
                  </label>
                )}
              </div>

              {(actionType === 'semester' || assignNewSemester) && (
                <div className="space-y-2.5 animate-in fade-in duration-150">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      required={actionType === 'semester' || assignNewSemester}
                      list="modal-semesters-list"
                      value={newSemester}
                      onChange={(e) => setNewSemester(e.target.value)}
                      placeholder="e.g. AY 2026-2027 2nd Semester"
                      className="flex-1 bg-neutral-950 border border-cyan-800/70 rounded-xl px-3.5 py-2 text-xs font-mono text-neutral-100 focus:outline-none focus:border-cyan-400"
                    />
                    <button
                      type="button"
                      onClick={() => setNewSemester(suggestNextSemester(newSemester))}
                      className="px-3 py-2 rounded-xl bg-cyan-900/40 hover:bg-cyan-700/60 text-cyan-200 border border-cyan-700/60 text-[11px] font-mono font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                      title="Advance to next term"
                    >
                      <span>Next</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {availableSemesters.map((sem) => (
                      <button
                        key={sem}
                        type="button"
                        onClick={() => setNewSemester(sem)}
                        className={`px-2 py-1 rounded-lg text-[10px] font-mono transition-colors cursor-pointer ${
                          newSemester === sem
                            ? 'bg-cyan-600 text-white font-bold'
                            : 'bg-neutral-900 hover:bg-neutral-800 text-neutral-300 border border-neutral-800'
                        }`}
                      >
                        {sem}
                      </button>
                    ))}
                  </div>

                  <p className="text-[11px] text-neutral-400 font-mono">
                    {targetScope === 'all'
                      ? 'Updates the default system semester and every scholar’s active shift semester for upcoming scans & manual logs.'
                      : `Updates ${targetScholar?.name || 'this student'}'s active shift semester for all future attendance logs.`}
                  </p>
                </div>
              )}

              <datalist id="modal-semesters-list">
                {availableSemesters.map((sem) => (
                  <option key={sem} value={sem} />
                ))}
              </datalist>
            </div>

            {/* Security Confirmation Step (Only for Archive / Wipe & Reset) */}
            {actionType !== 'semester' && (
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
            )}
          </div>

          {/* Pinned Footer Actions */}
          <div className="px-5 sm:px-6 py-4 border-t border-neutral-800 bg-neutral-950/80 flex items-center justify-between shrink-0">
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
              disabled={!canSubmit}
              className={`px-5 py-2 rounded-xl text-xs font-mono font-bold flex items-center gap-2 transition-all cursor-pointer shadow-md disabled:opacity-50 disabled:cursor-not-allowed ${
                actionType === 'reset'
                  ? 'bg-red-600 hover:bg-red-500 text-white'
                  : actionType === 'semester'
                  ? 'bg-cyan-600 hover:bg-cyan-500 text-white'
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
                  ) : actionType === 'semester' ? (
                    <Calendar className="w-4 h-4" />
                  ) : (
                    <Archive className="w-4 h-4" />
                  )}
                  <span>
                    {actionType === 'reset'
                      ? 'Confirm Reset & Restart 0h'
                      : actionType === 'semester'
                      ? 'Assign New Shift Semester'
                      : assignNewSemester && newSemester.trim()
                      ? 'Archive Hours & Set New Semester'
                      : 'Archive & Restart on New Duty Hours'}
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

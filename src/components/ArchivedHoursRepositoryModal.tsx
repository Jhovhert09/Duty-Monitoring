import React, { useState } from 'react';
import {
  Archive,
  Calendar,
  Clock,
  Search,
  Filter,
  X,
  User,
  ShieldCheck,
  ChevronRight,
  RotateCcw,
  FileText,
  Sparkles,
  Layers,
  ArrowRight,
  Download,
  CheckCircle2,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import { ExportMetadata, Scholar, ScholarArchivedDutySummary, ScholarDutySession } from '../types';
import {
  attendanceService,
  formatDateDisplay,
  OFFICIAL_DUTY_START_MINUTES,
  parseTimeToMinutes,
} from '../services/attendanceService';
import { adminLogService } from '../services/adminLogService';
import { pdfReportService } from '../services/pdfReportService';
import { collectAllSemesterOptions, compareSemesters } from '../services/settingsService';
import { maskStudentId } from '../utils/privacyHelper';
import { ExportDetailsModal } from './ExportDetailsModal';
import { exportStatsService } from '../services/exportStatsService';
import { adminAuthService } from '../services/adminAuthService';

interface ArchivedHoursRepositoryModalProps {
  scholars: Scholar[];
  onClose: () => void;
  onRestoreSuccess?: () => void;
  onOpenArchiveModal?: (scholarId?: string) => void;
  onSetNewSemester?: (scholarId?: string) => void;
  readOnly?: boolean;
}

export const ArchivedHoursRepositoryModal: React.FC<ArchivedHoursRepositoryModalProps> = ({
  scholars,
  onClose,
  onRestoreSuccess,
  onOpenArchiveModal,
  onSetNewSemester,
  readOnly = false,
}) => {
  const isReadOnly = Boolean(readOnly) || adminAuthService.isViewOnly();
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedScholarId, setSelectedScholarId] = useState<string | null>(null);
  const [affiliationFilter, setAffiliationFilter] = useState<'all' | 'Scholar' | 'Volunteer' | 'Intern' | 'Both'>('all');
  const [semesterFilter, setSemesterFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'hours' | 'recent' | 'semester-desc' | 'semester-asc' | 'name'>('hours');
  const [pendingExportSummary, setPendingExportSummary] = useState<ScholarArchivedDutySummary | null>(null);
  const [isExportingArchivedPdf, setIsExportingArchivedPdf] = useState<boolean>(false);
  const [selectedBatchId, setSelectedBatchId] = useState<string>('all');
  const [isRestoring, setIsRestoring] = useState<boolean>(false);
  const [restoringScholarId, setRestoringScholarId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Compute all archived duty summaries per person
  const allArchivedSummaries = attendanceService.getArchivedDutySummariesPerPerson(scholars);

  const archivedSemesterOptions = collectAllSemesterOptions([
    ...allArchivedSummaries.flatMap((s) => s.batches.map((b) => b.semester)),
    ...allArchivedSummaries.flatMap((s) => s.allSessions.map((sess) => sess.semester)),
    ...scholars.map((sc) => sc.dutySemester),
  ]);

  // Filter and sort summaries
  const filteredSummaries = allArchivedSummaries
    .filter((s) => {
      if (affiliationFilter !== 'all' && s.affiliationType !== affiliationFilter) {
        return false;
      }
      if (semesterFilter !== 'all') {
        const hasBatchSem = s.batches.some((b) => b.semester === semesterFilter);
        const hasSessionSem = s.allSessions.some((sess) => sess.semester === semesterFilter);
        const scholarSem = scholars.find((sc) => sc.id === s.scholarId)?.dutySemester;
        if (!hasBatchSem && !hasSessionSem && scholarSem !== semesterFilter) {
          return false;
        }
      }
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      return (
        s.name.toLowerCase().includes(q) ||
        s.studentId.toLowerCase().includes(q) ||
        s.program.toLowerCase().includes(q) ||
        s.batches.some((b) => (b.semester || '').toLowerCase().includes(q))
      );
    })
    .sort((a, b) => {
      if (sortBy === 'hours') return b.totalArchivedMinutes - a.totalArchivedMinutes;
      if (sortBy === 'recent') return (b.lastDate || '').localeCompare(a.lastDate || '');
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'semester-desc' || sortBy === 'semester-asc') {
        const dir = sortBy === 'semester-asc' ? 'asc' : 'desc';
        const semA = a.batches[0]?.semester || scholars.find((sc) => sc.id === a.scholarId)?.dutySemester;
        const semB = b.batches[0]?.semester || scholars.find((sc) => sc.id === b.scholarId)?.dutySemester;
        const cmp = compareSemesters(semA, semB, dir);
        if (cmp !== 0) return cmp;
        return b.totalArchivedMinutes - a.totalArchivedMinutes;
      }
      return 0;
    });

  // Selected scholar inspection
  const selectedSummary = selectedScholarId
    ? allArchivedSummaries.find((s) => s.scholarId === selectedScholarId) || null
    : null;

  // Filtered sessions for the selected scholar
  const displayedSessions: ScholarDutySession[] = selectedSummary
    ? selectedBatchId === 'all'
      ? selectedSummary.allSessions
      : selectedSummary.batches.find((b) => b.batchId === selectedBatchId)?.sessions || []
    : [];

  // Aggregate stats across all archived records
  const totalArchivedScholars = allArchivedSummaries.length;
  const totalArchivedMinutes = allArchivedSummaries.reduce((acc, curr) => acc + curr.totalArchivedMinutes, 0);
  const totH = Math.floor(totalArchivedMinutes / 60);
  const totM = totalArchivedMinutes % 60;
  const totalArchivedHoursDisplay = totH > 0 ? `${totH}h ${totM}m` : `${totM}m`;
  const totalArchivedShifts = allArchivedSummaries.reduce((acc, curr) => acc + curr.totalArchivedShiftsCount, 0);

  const handleRestoreScholar = async (scholarId: string, scholarName: string, batchId?: string) => {
    if (isReadOnly) return;
    setIsRestoring(true);
    setRestoringScholarId(scholarId);
    setNotice(null);

    try {
      const res = await attendanceService.restoreArchivedDutyHours({
        scholarId,
        batchId: batchId && batchId !== 'all' ? batchId : undefined,
      });

      await adminLogService.recordLog(
        'DUTY_HOURS_RESTORED',
        `Restored Archived Hours: ${scholarName}`,
        `Restored ${res.restoredCount} duty shift logs back into active calculations for ${scholarName}.`,
        'SUCCESS',
        undefined,
        {
          scholarId,
          batchId,
          restoredCount: res.restoredCount,
        }
      );

      setNotice({
        type: 'success',
        message: `Successfully restored ${res.restoredCount} archived shift records for ${scholarName}! Active hours updated.`,
      });

      if (onRestoreSuccess) onRestoreSuccess();
      setTimeout(() => setNotice(null), 4000);
    } catch (err: unknown) {
      console.error(err);
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to restore archived records.',
      });
    } finally {
      setIsRestoring(false);
      setRestoringScholarId(null);
    }
  };

  const handleExportArchivedPDF = (summary: ScholarArchivedDutySummary) => {
    if (isReadOnly) return;
    setPendingExportSummary(summary);
  };

  const handleConfirmArchivedPDFExport = async (exportMeta: ExportMetadata) => {
    if (!pendingExportSummary || isReadOnly) return;
    setIsExportingArchivedPdf(true);
    try {
      await pdfReportService.generateScholarIndividualReportPDF(
        {
          scholarId: pendingExportSummary.scholarId,
          studentId: pendingExportSummary.studentId,
          name: pendingExportSummary.name,
          program: pendingExportSummary.program,
          affiliationType: pendingExportSummary.affiliationType,
          photoUrl: pendingExportSummary.photoUrl,
          totalMinutes: pendingExportSummary.totalArchivedMinutes,
          totalHoursDisplay: pendingExportSummary.totalArchivedHoursDisplay,
          decimalHours: Number((pendingExportSummary.totalArchivedMinutes / 60).toFixed(1)),
          completedShiftsCount: pendingExportSummary.totalArchivedShiftsCount,
          isCurrentlyOnDuty: false,
          confidential: pendingExportSummary.confidential,
          sessions: pendingExportSummary.allSessions,
        },
        'all',
        50,
        exportMeta
      );
      await exportStatsService.recordExport({
        exportType: 'ARCHIVED_SCHOLAR_DTR_PDF',
        exportTitle: 'Archived Scholar DTR (PDF)',
        shiftsCount: pendingExportSummary.totalArchivedShiftsCount,
        recordsCount: pendingExportSummary.allSessions.length,
        scholarsCount: 1,
        scopeDescription: `${pendingExportSummary.name} • Archived Repository`,
        exportedBy: exportMeta.exportedBy,
        office: exportMeta.office,
        exportedAtDisplay: exportMeta.exportedAt,
      });
      adminLogService.recordLog(
        'REPORT_EXPORTED',
        'Exported Archived Scholar DTR (PDF)',
        `Archived DTR for "${pendingExportSummary.name}" exported by ${exportMeta.exportedBy} (${exportMeta.office}) at ${exportMeta.exportedAt}.`,
        'SUCCESS'
      );
      setPendingExportSummary(null);
    } catch (err) {
      console.error('Failed to export archived scholar DTR PDF:', err);
    } finally {
      setIsExportingArchivedPdf(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/85 backdrop-blur-md animate-in fade-in duration-150">
      <div className="w-full max-w-5xl bg-neutral-900 neon-border-amber rounded-3xl shadow-2xl overflow-hidden flex flex-col font-sans max-h-[92dvh]">
        {/* Modal Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-neutral-800 bg-neutral-950/80 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
              <Archive className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-bold text-neutral-100 font-mono tracking-wide uppercase">
                  Archived Duty Hours Repository
                </h3>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-950 text-amber-300 border border-amber-500/40 font-bold">
                  Per-Person Registry
                </span>
                {isReadOnly && (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-purple-950/80 text-purple-300 border border-purple-500/40 font-bold uppercase">
                    Read-Only
                  </span>
                )}
              </div>
              <p className="text-[11px] text-neutral-400 font-mono">
                Historical record of previous semesters &amp; rolled-over duty hours with start and last duty dates
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!isReadOnly && onOpenArchiveModal && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenArchiveModal();
                }}
                className="px-3 py-1.5 rounded-xl bg-amber-600/20 hover:bg-amber-600 text-amber-300 hover:text-white border border-amber-500/40 text-xs font-mono font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Archive className="w-3.5 h-3.5" />
                <span>Archive Next Cycle</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-400 hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Global KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 bg-neutral-950/60 border-b border-neutral-800 font-mono text-xs">
          <div className="p-3 rounded-2xl bg-neutral-900 border border-neutral-800/80">
            <span className="text-[11px] text-neutral-400 block">Total Archived Scholars:</span>
            <span className="text-lg font-bold text-amber-300">
              {totalArchivedScholars} Persons
            </span>
          </div>

          <div className="p-3 rounded-2xl bg-neutral-900 border border-neutral-800/80">
            <span className="text-[11px] text-neutral-400 block">Total Archived Duty:</span>
            <span className="text-lg font-bold text-emerald-400">
              {totalArchivedHoursDisplay}
            </span>
          </div>

          <div className="p-3 rounded-2xl bg-neutral-900 border border-neutral-800/80">
            <span className="text-[11px] text-neutral-400 block">Total Archived Shifts:</span>
            <span className="text-lg font-bold text-neutral-200">
              {totalArchivedShifts} Shifts
            </span>
          </div>

          <div className="p-3 rounded-2xl bg-neutral-900 border border-neutral-800/80">
            <span className="text-[11px] text-neutral-400 block">Repository Status:</span>
            <span className="text-xs font-bold text-teal-400 flex items-center gap-1 mt-1">
              <Sparkles className="w-3 h-3" />
              <span>Full Historical Audit Intact</span>
            </span>
          </div>
        </div>

        {/* Notice alert */}
        {notice && (
          <div
            className={`p-3.5 mx-6 mt-3 rounded-2xl text-xs font-mono flex items-center justify-between gap-2.5 ${
              notice.type === 'success'
                ? 'bg-emerald-950/70 border border-emerald-500/50 text-emerald-300'
                : 'bg-red-950/70 border border-red-500/50 text-red-300'
            }`}
          >
            <div className="flex items-center gap-2">
              {notice.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
              )}
              <span>{notice.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-neutral-400 hover:text-white text-xs px-1 cursor-pointer"
            >
              ✕
            </button>
          </div>
        )}

        {/* Search & Filter Toolbar */}
        <div className="p-4 border-b border-neutral-800/80 bg-neutral-950/30 flex flex-wrap items-center justify-between gap-3">
          <div className="relative min-w-[240px] flex-1 max-w-md">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search archived scholar by name, ID, or program..."
              className="w-full bg-neutral-950 border border-neutral-800 rounded-xl pl-9 pr-3 py-1.5 text-xs text-neutral-200 font-mono focus:outline-none focus:border-amber-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
            <span className="text-neutral-500">Role:</span>
            <select
              value={affiliationFilter}
              onChange={(e) => setAffiliationFilter(e.target.value as any)}
              className="bg-neutral-950 border border-neutral-800 text-neutral-300 rounded-xl px-2.5 py-1.5 text-xs font-mono focus:outline-none"
            >
              <option value="all">All Roles ({allArchivedSummaries.length})</option>
              <option value="Scholar">Scholars Only</option>
              <option value="Volunteer">Volunteers Only</option>
              <option value="Intern">Interns Only</option>
              <option value="Both">Both (Scholar &amp; Volunteer)</option>
            </select>

            <span className="text-neutral-500 ml-1">Semester:</span>
            <select
              value={semesterFilter}
              onChange={(e) => setSemesterFilter(e.target.value)}
              className="bg-neutral-950 border border-neutral-800 text-neutral-300 rounded-xl px-2.5 py-1.5 text-xs font-mono focus:outline-none max-w-[200px]"
            >
              <option value="all">All Semesters</option>
              {archivedSemesterOptions.map((sem) => (
                <option key={sem} value={sem}>
                  {sem}
                </option>
              ))}
            </select>

            <span className="text-neutral-500 ml-1">Sort:</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="bg-neutral-950 border border-neutral-800 text-neutral-300 rounded-xl px-2.5 py-1.5 text-xs font-mono focus:outline-none"
            >
              <option value="hours">Most Hours</option>
              <option value="recent">Most Recent</option>
              <option value="semester-desc">Semester (Newest)</option>
              <option value="semester-asc">Semester (Oldest)</option>
              <option value="name">Name (A → Z)</option>
            </select>
          </div>
        </div>

        {/* Modal Main Body: Per-Person Table & Detail Inspector */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {filteredSummaries.length === 0 ? (
            <div className="py-16 text-center text-neutral-500 font-mono text-xs space-y-2">
              <Archive className="w-8 h-8 text-neutral-600 mx-auto opacity-60" />
              <p>No archived duty hours found.</p>
              <p className="text-[11px] text-neutral-600">
                When you archive duty hours for semester rollovers, itemized transcripts with start and last duty dates will appear here.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-neutral-800 bg-neutral-950/40">
              <table className="w-full text-left border-collapse text-xs font-mono">
                <thead>
                  <tr className="border-b border-neutral-800 bg-neutral-950/80 text-neutral-400">
                    <th className="py-3 px-4 font-semibold uppercase tracking-wider">Scholar / Volunteer</th>
                    <th className="py-3 px-4 font-semibold uppercase tracking-wider">Student ID</th>
                    <th className="py-3 px-4 font-semibold uppercase tracking-wider">Role &amp; Program</th>
                    <th className="py-3 px-4 font-semibold uppercase tracking-wider text-amber-400">Start Date Duty</th>
                    <th className="py-3 px-4 font-semibold uppercase tracking-wider text-amber-400">Last Date Duty</th>
                    <th className="py-3 px-4 font-semibold uppercase tracking-wider text-right text-emerald-400">Total Archived</th>
                    <th className="py-3 px-4 font-semibold uppercase tracking-wider text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-800/60">
                  {filteredSummaries.map((summary, idx) => {
                    const isSelected = selectedScholarId === summary.scholarId;
                    const scholarObj = scholars.find((sc) => sc.id === summary.scholarId);
                    const currentScholarSem = scholarObj?.dutySemester;
                    const latestArchivedSem = summary.batches[0]?.semester;
                    return (
                      <tr
                        key={summary.scholarId}
                        onClick={() => setSelectedScholarId(isSelected ? null : summary.scholarId)}
                        className={`transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-amber-950/30 text-neutral-100 ring-1 ring-amber-500/40'
                            : idx % 2 === 0
                            ? 'bg-neutral-900/40 hover:bg-neutral-800/40'
                            : 'bg-neutral-900/10 hover:bg-neutral-800/40'
                        }`}
                      >
                        {/* Profile & Name */}
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-full overflow-hidden bg-neutral-800 border border-neutral-700 flex items-center justify-center shrink-0">
                              {summary.photoUrl ? (
                                <img
                                  src={summary.photoUrl}
                                  alt={summary.name}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <span className="text-xs font-bold text-amber-400">
                                  {summary.name.charAt(0)}
                                </span>
                              )}
                            </div>
                            <div>
                              <div className="font-bold text-neutral-100 flex items-center gap-1.5 font-sans text-sm">
                                <span>{summary.name}</span>
                                {summary.confidential && (
                                  <span className="px-1.5 py-0.2 rounded-full text-[9px] font-mono font-bold bg-purple-500/20 text-purple-300 border border-purple-500/40">
                                    CONFIDENTIAL
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                                <span className="text-[10px] text-neutral-500 font-mono">
                                  ID: {summary.scholarId}
                                </span>
                                {(latestArchivedSem || currentScholarSem) && (
                                  <span className="px-1.5 py-0.2 rounded text-[9px] font-mono bg-cyan-950/60 text-cyan-300 border border-cyan-700/50">
                                    {latestArchivedSem ? `Archived: ${latestArchivedSem}` : `Active: ${currentScholarSem}`}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Student ID */}
                        <td className="py-3 px-4 tabular-nums text-neutral-300 font-mono">
                          {summary.confidential
                            ? maskStudentId(summary.studentId, true)
                            : summary.studentId}
                        </td>

                        {/* Role & Program */}
                        <td className="py-3 px-4">
                          <div className="flex flex-col gap-0.5">
                            <span
                              className={`px-2 py-0.5 rounded-full font-mono text-[10px] font-semibold border w-fit ${
                                summary.affiliationType === 'Volunteer'
                                  ? 'bg-sky-500/20 text-sky-300 border-sky-500/30'
                                  : summary.affiliationType === 'Intern'
                                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                                  : summary.affiliationType === 'Both'
                                  ? 'bg-purple-500/20 text-purple-300 border-purple-500/30'
                                  : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                              }`}
                            >
                              {summary.affiliationType === 'Both'
                                ? 'Scholar & Volunteer'
                                : summary.affiliationType || 'Scholar'}
                            </span>
                            <span className="text-[10px] text-neutral-400 truncate max-w-[140px]">
                              {summary.program}
                            </span>
                          </div>
                        </td>

                        {/* Start Date Duty */}
                        <td className="py-3 px-4 tabular-nums text-neutral-200">
                          <span className="px-2 py-1 rounded-lg bg-neutral-950 border border-neutral-800 text-amber-300 font-semibold inline-flex items-center gap-1.5">
                            <Calendar className="w-3 h-3 text-amber-400" />
                            {summary.startDate}
                          </span>
                        </td>

                        {/* Last Date Duty */}
                        <td className="py-3 px-4 tabular-nums text-neutral-200">
                          <span className="px-2 py-1 rounded-lg bg-neutral-950 border border-neutral-800 text-amber-300 font-semibold inline-flex items-center gap-1.5">
                            <Calendar className="w-3 h-3 text-amber-400" />
                            {summary.lastDate}
                          </span>
                        </td>

                        {/* Total Archived Hours & Shifts */}
                        <td className="py-3 px-4 text-right">
                          <div className="font-bold text-emerald-400 text-sm">
                            {summary.totalArchivedHoursDisplay}
                          </div>
                          <div className="text-[10px] text-neutral-500">
                            {summary.totalArchivedShiftsCount} shifts archived
                          </div>
                        </td>

                        {/* Actions */}
                        <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center justify-end gap-1.5">
                            {/* Download PDF Transcript */}
                            {!isReadOnly && (
                              <button
                                type="button"
                                onClick={() => handleExportArchivedPDF(summary)}
                                title="Download official clearance transcript of archived hours (PDF)"
                                className="p-1.5 rounded-lg bg-neutral-800 hover:bg-emerald-950 text-neutral-300 hover:text-emerald-300 border border-neutral-700 hover:border-emerald-500/40 transition-colors cursor-pointer"
                              >
                                <FileText className="w-3.5 h-3.5" />
                              </button>
                            )}

                            {/* Assign New Shift Semester */}
                            {!isReadOnly && onSetNewSemester && (
                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  onSetNewSemester(summary.scholarId);
                                }}
                                title="Assign a new shift semester for this student after archiving"
                                className="px-2.5 py-1.5 rounded-lg bg-cyan-600/20 hover:bg-cyan-600 text-cyan-300 hover:text-white border border-cyan-500/40 text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                              >
                                <Calendar className="w-3 h-3" />
                                <span>New Sem</span>
                              </button>
                            )}

                            {/* Restore back to active duty */}
                            {!isReadOnly && (
                              <button
                                type="button"
                                onClick={() => handleRestoreScholar(summary.scholarId, summary.name)}
                                disabled={isRestoring && restoringScholarId === summary.scholarId}
                                title="Restore these archived hours back to active duty calculations"
                                className="px-2.5 py-1.5 rounded-lg bg-amber-600/20 hover:bg-amber-600 text-amber-300 hover:text-white border border-amber-500/40 text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                              >
                                {isRestoring && restoringScholarId === summary.scholarId ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <RotateCcw className="w-3 h-3" />
                                )}
                                <span>Restore</span>
                              </button>
                            )}

                            {/* View Itemized Breakdown */}
                            <button
                              type="button"
                              onClick={() => setSelectedScholarId(isSelected ? null : summary.scholarId)}
                              className={`px-2 py-1.5 rounded-lg text-xs font-mono font-medium flex items-center gap-1 transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-amber-500 text-neutral-950 font-bold'
                                  : 'bg-neutral-800 hover:bg-neutral-700 text-neutral-300'
                              }`}
                            >
                              <span>{isSelected ? 'Close' : 'View'}</span>
                              <ChevronRight className={`w-3.5 h-3.5 transition-transform ${isSelected ? 'rotate-90' : ''}`} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Detailed Per-Person Shift Sessions Inspector */}
          {selectedSummary && (
            <div className="p-4 rounded-2xl bg-neutral-950/80 border border-amber-500/40 shadow-xl space-y-4 animate-in fade-in duration-150">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-neutral-800">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0 font-bold text-sm">
                    {selectedSummary.name.charAt(0)}
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-white font-sans flex items-center gap-2">
                      <span>{selectedSummary.name}</span>
                      <span className="text-xs font-mono text-neutral-400">
                        ({selectedSummary.confidential ? maskStudentId(selectedSummary.studentId, true) : selectedSummary.studentId})
                      </span>
                    </h4>
                    <p className="text-[11px] text-neutral-400 font-mono">
                      Duty Range: <strong className="text-amber-300">{selectedSummary.startDate}</strong> to{' '}
                      <strong className="text-amber-300">{selectedSummary.lastDate}</strong> • Total Archived:{' '}
                      <strong className="text-emerald-400">{selectedSummary.totalArchivedHoursDisplay}</strong> ({selectedSummary.totalArchivedShiftsCount} shifts)
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {/* Batch Selector if multiple rollover batches exist */}
                  {selectedSummary.batches.length > 1 && (
                    <select
                      value={selectedBatchId}
                      onChange={(e) => setSelectedBatchId(e.target.value)}
                      className="bg-neutral-900 border border-neutral-700 text-neutral-200 text-xs font-mono rounded-xl px-2.5 py-1.5 focus:outline-none focus:border-amber-500"
                    >
                      <option value="all">All Batches Combined ({selectedSummary.allSessions.length} shifts)</option>
                      {selectedSummary.batches.map((b, i) => (
                        <option key={b.batchId} value={b.batchId}>
                          Batch {i + 1}{b.semester ? ` (${b.semester})` : ''}: {b.archivedReason} ({b.startDate} to {b.lastDate})
                        </option>
                      ))}
                    </select>
                  )}

                  {!isReadOnly && onSetNewSemester && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onSetNewSemester(selectedSummary.scholarId);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-cyan-600/20 hover:bg-cyan-600 text-cyan-300 hover:text-white border border-cyan-500/40 text-xs font-mono font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      <span>Set New Semester</span>
                    </button>
                  )}

                  {!isReadOnly && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleExportArchivedPDF(selectedSummary)}
                        className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-mono font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow-sm"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Export Transcript (PDF)</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleRestoreScholar(selectedSummary.scholarId, selectedSummary.name, selectedBatchId)}
                        disabled={isRestoring}
                        className="px-3 py-1.5 rounded-xl bg-amber-600/20 hover:bg-amber-600 text-amber-300 hover:text-white border border-amber-500/40 text-xs font-mono font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Restore Hours</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Itemized Shift Sessions List */}
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                <span className="text-[11px] font-mono text-neutral-400 font-semibold uppercase tracking-wider block mb-1">
                  Itemized Archived Duty Shifts ({displayedSessions.length}):
                </span>

                {displayedSessions.length === 0 ? (
                  <div className="py-6 text-center text-xs font-mono text-neutral-500">
                    No individual shift logs in this batch.
                  </div>
                ) : (
                  displayedSessions.map((session, idx) => (
                    <div
                      key={session.logId || idx}
                      className="p-3 rounded-xl bg-neutral-900/90 border border-neutral-800 flex items-center justify-between text-xs font-mono"
                    >
                      <div className="space-y-0.5">
                        <div className="font-semibold text-neutral-200 flex items-center gap-2 flex-wrap">
                          <Calendar className="w-3.5 h-3.5 text-amber-400" />
                          <span>{session.date}</span>
                          {session.semester && (
                            <span className="px-1.5 py-0.2 rounded text-[9px] font-mono bg-cyan-950/60 text-cyan-300 border border-cyan-700/50">
                              {session.semester}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-neutral-400 flex items-center gap-2 flex-wrap">
                          <span>In: <strong className="text-emerald-400">{session.timeIn}</strong></span>
                          <span>•</span>
                          <span>Out: <strong className="text-teal-300">{session.timeOut}</strong></span>
                          {(() => {
                            const inMin = parseTimeToMinutes(session.timeIn);
                            if (inMin !== null && inMin < OFFICIAL_DUTY_START_MINUTES) {
                              return (
                                <span className="text-cyan-300 bg-cyan-950/50 px-1.5 py-0.2 rounded text-[10px] border border-cyan-700/40">
                                  ✓ Counted from 8:00 AM
                                </span>
                              );
                            }
                            return null;
                          })()}
                          {session.lunchDeductedMinutes && session.lunchDeductedMinutes > 0 ? (
                            <span className="text-amber-300 bg-amber-950/40 px-1.5 py-0.2 rounded text-[10px] border border-amber-800/40">
                              ✓ {session.lunchDeductedMinutes}m lunch break excluded
                            </span>
                          ) : null}
                        </div>
                        {session.notes && (
                          <div className="text-[10px] text-neutral-500 italic">
                            {session.notes}
                          </div>
                        )}
                      </div>

                      <div className="text-right">
                        <span className="px-2.5 py-1 rounded-lg bg-emerald-950/40 border border-emerald-800/60 text-emerald-300 font-bold text-xs">
                          {session.durationDisplay}
                        </span>
                        <div className="text-[10px] text-neutral-500 mt-0.5">
                          {session.method === 'QR_SCAN' ? 'QR Station Scan' : 'Manual Shift'}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-4 border-t border-neutral-800 bg-neutral-950/80 flex items-center justify-between">
          <span className="text-xs font-mono text-neutral-400">
            Showing <strong className="text-neutral-200">{filteredSummaries.length}</strong> archived records per person
          </span>

          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-mono transition-colors cursor-pointer"
          >
            Close Repository
          </button>
        </div>
      </div>

      {!isReadOnly && (
        <ExportDetailsModal
          isOpen={pendingExportSummary !== null}
          fileLabel={
            pendingExportSummary
              ? `Archived Student DTR (PDF) — ${pendingExportSummary.name} (${pendingExportSummary.studentId})`
              : ''
          }
          isExporting={isExportingArchivedPdf}
          onConfirm={handleConfirmArchivedPDFExport}
          onClose={() => setPendingExportSummary(null)}
        />
      )}
    </div>
  );
};

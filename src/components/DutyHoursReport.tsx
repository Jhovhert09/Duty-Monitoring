import React, { useEffect, useState } from 'react';
import {
  Clock,
  Download,
  Printer,
  Search,
  CheckCircle2,
  Calendar,
  X,
  ChevronRight,
  TrendingUp,
  Award,
  Layers,
  ArrowUpDown,
  Filter,
  Target,
  Edit3,
  Sparkles,
  FileText,
  FileSpreadsheet,
  FolderArchive,
  Loader2,
  Eye,
  EyeOff,
  ShieldCheck,
  BarChart3,
  Zap,
  Archive,
  RefreshCw,
  ClipboardList,
} from 'lucide-react';
import { RunningNeonCard } from './RunningNeonCard';
import {
  attendanceService,
  formatDateDisplay,
  OFFICIAL_DUTY_START_MINUTES,
  parseTimeToMinutes,
} from '../services/attendanceService';
import { pdfReportService } from '../services/pdfReportService';
import { collectAllSemesterOptions, compareSemesters, settingsService } from '../services/settingsService';
import { adminLogService } from '../services/adminLogService';
import { adminAuthService } from '../services/adminAuthService';
import { maskStudentId } from '../utils/privacyHelper';
import { AttendanceLog, ExportMetadata, Scholar, ScholarDutySummary } from '../types';
import { DutyGoalModal } from './DutyGoalModal';
import { VisualAnalyticsReport } from './VisualAnalyticsReport';
import { ResetArchivedHoursModal } from './ResetArchivedHoursModal';
import { ArchivedHoursRepositoryModal } from './ArchivedHoursRepositoryModal';
import { DTRTestTemplateModal } from './DTRTestTemplateModal';
import { ExportDetailsModal } from './ExportDetailsModal';
import { exportStatsService } from '../services/exportStatsService';
import { ExportedShiftsModal } from './ExportedShiftsModal';

interface DutyHoursReportProps {
  scholars: Scholar[];
  logs?: AttendanceLog[];
  privacyShield?: boolean;
  restrictedExportOnly?: boolean;
}

export const DutyHoursReport: React.FC<DutyHoursReportProps> = ({
  scholars,
  logs = [],
  privacyShield = false,
  restrictedExportOnly = false,
}) => {
  const isMaster = adminAuthService.isMasterAdmin();
  const isViewOnly = adminAuthService.isViewOnly();
  const isScopedDelegated = Boolean(restrictedExportOnly) || (!isMaster && !isViewOnly);
  const canViewFullAnalytics = !isScopedDelegated;
  const canExport = !isViewOnly;
  const canManagePolicies = isMaster && !isViewOnly;
  const [viewMode, setViewMode] = useState<'table' | 'graphs'>('table');
  const [period, setPeriod] = useState<'all' | 'this-month' | 'this-week' | 'today' | 'custom'>('this-month');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [affiliationFilter, setAffiliationFilter] = useState<'all' | 'Scholar' | 'Volunteer' | 'Intern' | 'Both'>('all');
  const [semesterFilter, setSemesterFilter] = useState<string>('all');
  const [targetGoalHours, setTargetGoalHours] = useState<number>(() => {
    return settingsService.getSettings().defaultGoalHours || 50;
  });
  const [showGoalModal, setShowGoalModal] = useState<boolean>(false);
  const [showArchiveResetModal, setShowArchiveResetModal] = useState<boolean>(false);
  const [showArchivedRepositoryModal, setShowArchivedRepositoryModal] = useState<boolean>(false);
  const [showDTRTemplateModal, setShowDTRTemplateModal] = useState<boolean>(false);
  const [showExportedShiftsModal, setShowExportedShiftsModal] = useState<boolean>(false);
  const [totalExportedShifts, setTotalExportedShifts] = useState<number>(0);
  const [targetScholarForReset, setTargetScholarForReset] = useState<string | null>(null);
  const [includeArchivedHours, setIncludeArchivedHours] = useState<boolean>(false);
  const [selectedScholarSummary, setSelectedScholarSummary] = useState<ScholarDutySummary | null>(null);
  const [sortBy, setSortBy] = useState<'hours' | 'shifts' | 'name' | 'semester-desc' | 'semester-asc'>('hours');
  const [includeHidden, setIncludeHidden] = useState<boolean>(false);
  const hiddenCount = scholars.filter((s) => !!s.hidden).length;

  const displayScholars = React.useMemo(() => {
    return includeHidden ? scholars : scholars.filter((s) => !s.hidden);
  }, [scholars, includeHidden]);

  const semesterOptions = React.useMemo(() => {
    const allLogs = attendanceService.getLogs();
    return collectAllSemesterOptions([
      ...scholars.map((s) => s.dutySemester),
      ...allLogs.map((l) => l.semester),
      ...logs.map((l) => l.semester),
    ]);
  }, [scholars, logs]);

  // Real-time synchronization of Duty Goal settings across devices
  useEffect(() => {
    const unsub = settingsService.subscribe((settings) => {
      if (settings.defaultGoalHours) {
        setTargetGoalHours(settings.defaultGoalHours);
      }
    });
    return () => unsub();
  }, []);

  // Subscribe to all-time exported shifts count (Master Admin & View Only)
  useEffect(() => {
    if (!canViewFullAnalytics) {
      setTotalExportedShifts(0);
      return;
    }
    const unsub = exportStatsService.subscribe((records) => {
      setTotalExportedShifts(exportStatsService.computeSummary(records).totalExportedDtrs);
    });
    return () => unsub();
  }, [canViewFullAnalytics]);

  // Enforce scoped export-only mode for delegated access credentials and read-only guard for View Only
  useEffect(() => {
    if (isScopedDelegated) {
      setViewMode('table');
      setShowGoalModal(false);
      setShowArchiveResetModal(false);
      setShowArchivedRepositoryModal(false);
      setShowDTRTemplateModal(false);
      setShowExportedShiftsModal(false);
      setIncludeArchivedHours(false);
      setIncludeHidden(false);
    } else if (isViewOnly) {
      setShowArchiveResetModal(false);
      setShowDTRTemplateModal(false);
    }
  }, [isScopedDelegated, isViewOnly]);

  // Compute duty hours summaries from attendanceService
  const allSummaries = attendanceService.getDutyHoursSummary(
    displayScholars,
    period,
    customStart,
    customEnd,
    includeArchivedHours,
    semesterFilter
  );

  const activeScholarSummary = selectedScholarSummary
    ? allSummaries.find((s) => s.scholarId === selectedScholarSummary.scholarId) || selectedScholarSummary
    : null;

  // Filter and Sort
  const filteredSummaries = allSummaries
    .filter((s) => {
      if (affiliationFilter !== 'all') {
        const aff = s.affiliationType || 'Scholar';
        if (aff !== affiliationFilter) return false;
      }
      if (semesterFilter !== 'all') {
        const matchesAssignedSem = s.dutySemester === semesterFilter;
        const hasSessionInSem = s.sessions.some((sess) => sess.semester === semesterFilter);
        if (!matchesAssignedSem && !hasSessionInSem) return false;
      }
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      return (
        s.name.toLowerCase().includes(q) ||
        s.studentId.toLowerCase().includes(q) ||
        (s.program || '').toLowerCase().includes(q) ||
        (s.dutySemester || '').toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      if (sortBy === 'hours') return b.totalMinutes - a.totalMinutes;
      if (sortBy === 'shifts') return b.completedShiftsCount - a.completedShiftsCount;
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'semester-desc' || sortBy === 'semester-asc') {
        const dir = sortBy === 'semester-asc' ? 'asc' : 'desc';
        const cmp = compareSemesters(a.dutySemester, b.dutySemester, dir);
        if (cmp !== 0) return cmp;
        return b.totalMinutes - a.totalMinutes;
      }
      return 0;
    });

  // Aggregate Metrics (synced with filtered table rows)
  const totalRenderedMinutes = filteredSummaries.reduce((acc, curr) => acc + curr.totalMinutes, 0);
  const totalRenderedHours = Math.floor(totalRenderedMinutes / 60);
  const remainingMins = totalRenderedMinutes % 60;
  const totalCompletedShifts = filteredSummaries.reduce((acc, curr) => acc + curr.completedShiftsCount, 0);
  const averageMinutesPerScholar =
    filteredSummaries.length > 0 ? Math.round(totalRenderedMinutes / filteredSummaries.length) : 0;
  const avgHours = Math.floor(averageMinutesPerScholar / 60);
  const avgMins = averageMinutesPerScholar % 60;
  const scholarsMetTarget = filteredSummaries.filter(
    (s) => s.totalMinutes >= (s.targetDutyHours || targetGoalHours) * 60
  ).length;

  const [isExportingAllBreakdowns, setIsExportingAllBreakdowns] = useState<boolean>(false);
  const [breakdownProgress, setBreakdownProgress] = useState<{ current: number; total: number; name: string } | null>(null);
  const [breakdownNotice, setBreakdownNotice] = useState<string | null>(null);
  const [isRunningSingleExport, setIsRunningSingleExport] = useState<boolean>(false);
  const [pendingExport, setPendingExport] = useState<{
    type: 'summary-pdf' | 'all-dtr-zip' | 'summary-csv' | 'scholar-dtr-pdf';
    summary?: ScholarDutySummary;
    label: string;
  } | null>(null);

  const getReportScopeLabel = () => {
    const periodLabel =
      period === 'this-month'
        ? 'This Month'
        : period === 'this-week'
        ? 'Past 7 Days'
        : period === 'today'
        ? 'Today'
        : period === 'custom'
        ? `Custom (${customStart || 'start'} to ${customEnd || 'end'})`
        : 'All Time';
    const parts = [periodLabel];
    if (semesterFilter !== 'all') parts.push(semesterFilter);
    if (affiliationFilter !== 'all') parts.push(affiliationFilter);
    if (includeArchivedHours) parts.push('Incl. Archived');
    return parts.join(' • ');
  };

  const handleConfirmPendingExport = async (exportMeta: ExportMetadata) => {
    if (!pendingExport || !canExport) return;
    const action = pendingExport;
    const scopeDescription = getReportScopeLabel();

    if (action.type === 'summary-pdf') {
      setIsRunningSingleExport(true);
      try {
        pdfReportService.generateDutyHoursSummaryPDF(
          filteredSummaries,
          period,
          targetGoalHours,
          exportMeta
        );
        const shiftsCount = filteredSummaries.reduce((sum, s) => sum + s.completedShiftsCount, 0);
        await exportStatsService.recordExport({
          exportType: 'DUTY_HOURS_SUMMARY_PDF',
          exportTitle: 'Official Duty Hours Summary (PDF)',
          shiftsCount,
          recordsCount: filteredSummaries.length,
          scholarsCount: filteredSummaries.length,
          scopeDescription,
          exportedBy: exportMeta.exportedBy,
          office: exportMeta.office,
          exportedAtDisplay: exportMeta.exportedAt,
        });
        adminLogService.recordLog(
          'REPORT_EXPORTED',
          'Exported Official Duty Hours Summary (PDF)',
          `Exported by ${exportMeta.exportedBy} (${exportMeta.office}) at ${exportMeta.exportedAt}.`,
          'SUCCESS'
        );
        setPendingExport(null);
      } finally {
        setIsRunningSingleExport(false);
      }
      return;
    }

    if (action.type === 'summary-csv') {
      setIsRunningSingleExport(true);
      try {
        attendanceService.downloadDutyHoursSummaryCSV(
          filteredSummaries,
          period,
          targetGoalHours,
          exportMeta
        );
        const shiftsCount = filteredSummaries.reduce((sum, s) => sum + s.completedShiftsCount, 0);
        await exportStatsService.recordExport({
          exportType: 'DUTY_HOURS_SUMMARY_CSV',
          exportTitle: 'Duty Hours Report (CSV)',
          shiftsCount,
          recordsCount: filteredSummaries.length,
          scholarsCount: filteredSummaries.length,
          scopeDescription,
          exportedBy: exportMeta.exportedBy,
          office: exportMeta.office,
          exportedAtDisplay: exportMeta.exportedAt,
        });
        adminLogService.recordLog(
          'REPORT_EXPORTED',
          'Exported Duty Hours Report (CSV)',
          `Exported by ${exportMeta.exportedBy} (${exportMeta.office}) at ${exportMeta.exportedAt}.`,
          'SUCCESS'
        );
        setPendingExport(null);
      } finally {
        setIsRunningSingleExport(false);
      }
      return;
    }

    if (action.type === 'scholar-dtr-pdf' && action.summary) {
      setIsRunningSingleExport(true);
      try {
        await pdfReportService.generateScholarIndividualReportPDF(
          action.summary,
          period,
          targetGoalHours,
          exportMeta
        );
        await exportStatsService.recordExport({
          exportType: 'SCHOLAR_DTR_PDF',
          exportTitle: 'Individual Scholar DTR (PDF)',
          shiftsCount: action.summary.completedShiftsCount,
          recordsCount: action.summary.sessions.length,
          scholarsCount: 1,
          scopeDescription: `${action.summary.name} • ${scopeDescription}`,
          exportedBy: exportMeta.exportedBy,
          office: exportMeta.office,
          exportedAtDisplay: exportMeta.exportedAt,
        });
        adminLogService.recordLog(
          'REPORT_EXPORTED',
          'Exported Individual Scholar DTR (PDF)',
          `DTR for "${action.summary.name}" exported by ${exportMeta.exportedBy} (${exportMeta.office}) at ${exportMeta.exportedAt}.`,
          'SUCCESS'
        );
        setPendingExport(null);
      } catch (err) {
        console.error('Failed to export student DTR PDF:', err);
      } finally {
        setIsRunningSingleExport(false);
      }
      return;
    }

    if (action.type === 'all-dtr-zip') {
      if (filteredSummaries.length === 0) return;
      setPendingExport(null);
      try {
        setIsExportingAllBreakdowns(true);
        setBreakdownNotice(null);
        await pdfReportService.exportAllShiftBreakdownReportsZIP(
          filteredSummaries,
          period,
          targetGoalHours,
          (current, total, name) => {
            setBreakdownProgress({ current, total, name });
          },
          exportMeta
        );
        const shiftsCount = filteredSummaries.reduce((sum, s) => sum + s.completedShiftsCount, 0);
        await exportStatsService.recordExport({
          exportType: 'ALL_SCHOLAR_DTR_ZIP',
          exportTitle: 'All Scholar DTRs Bundle (ZIP)',
          shiftsCount,
          recordsCount: filteredSummaries.length,
          scholarsCount: filteredSummaries.length,
          scopeDescription,
          exportedBy: exportMeta.exportedBy,
          office: exportMeta.office,
          exportedAtDisplay: exportMeta.exportedAt,
        });
        adminLogService.recordLog(
          'REPORT_EXPORTED',
          'Exported All Scholar DTRs (ZIP)',
          `Bundled ${filteredSummaries.length} DTRs by ${exportMeta.exportedBy} (${exportMeta.office}) at ${exportMeta.exportedAt}.`,
          'SUCCESS'
        );
        setBreakdownNotice(
          `Successfully generated and bundled all ${filteredSummaries.length} individual DTR PDFs (ZIP) — Exported by ${exportMeta.exportedBy} (${exportMeta.office}).`
        );
        setTimeout(() => setBreakdownNotice(null), 6000);
      } catch (err) {
        console.error('Failed to export all DTRs:', err);
      } finally {
        setIsExportingAllBreakdowns(false);
        setBreakdownProgress(null);
      }
    }
  };

  const handleExportPDF = () => {
    if (!canExport) return;
    setPendingExport({
      type: 'summary-pdf',
      label: `Official Duty Hours Summary Report (PDF • ${filteredSummaries.length} profiles)`,
    });
  };

  const handleExportAllShiftBreakdowns = () => {
    if (!canExport || filteredSummaries.length === 0) return;
    setPendingExport({
      type: 'all-dtr-zip',
      label: `All Scholar DTRs Bundle (ZIP • ${filteredSummaries.length} PDF files)`,
    });
  };

  const handleExportCSV = () => {
    if (!canExport) return;
    setPendingExport({
      type: 'summary-csv',
      label: `Duty Hours Report Spreadsheet (CSV • ${filteredSummaries.length} profiles)`,
    });
  };

  const handlePrint = () => {
    if (!canExport) return;
    window.print();
  };

  return (
    <div className="space-y-[var(--zoom-section-gap)] font-sans">
      {/* ======================================================== */}
      {/* TOP CONTROLS & FILTER BAR                                */}
      {/* ======================================================== */}
      <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-2xl bg-neutral-900 border border-neutral-800">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-neutral-100 font-mono uppercase tracking-wide flex items-center gap-2">
            <Clock className="w-4 h-4 text-emerald-400" />
            {isScopedDelegated
              ? 'Export Total Duty Hours Report'
              : 'Duty Hours Summary & Clearance Report'}
          </h2>
          <p className="text-xs text-neutral-400 font-mono">
            {isScopedDelegated
              ? 'Total accrued duty hours per scholar with official PDF, ZIP, and CSV exports'
              : isViewOnly
              ? 'View-only inspection of accrued duty hours, shift histories, and clearance metrics (exports disabled)'
              : 'Accrued duty hours and completed shift statistics per scholar profile'}
          </p>
        </div>

        <div className="flex items-center gap-2 print:hidden flex-wrap">
          {canViewFullAnalytics && (
            <>
              {/* View Mode Toggle: Table View vs Graph Analytics */}
              <div className="flex items-center p-1 rounded-xl bg-neutral-950 border border-neutral-800 text-xs font-mono shrink-0">
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                    viewMode === 'table'
                      ? 'bg-neutral-800 text-white font-semibold shadow-sm'
                      : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Table</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('graphs')}
                  className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                    viewMode === 'graphs'
                      ? 'bg-emerald-600 text-white font-semibold shadow-sm'
                      : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  <BarChart3 className="w-3.5 h-3.5" />
                  <span>Graph Analytics</span>
                </button>
              </div>

              {/* Admin can adjust / set Duty Goal button */}
              {canManagePolicies && (
                <button
                  type="button"
                  onClick={() => setShowGoalModal(true)}
                  className="px-3.5 py-2 rounded-xl bg-blue-600/20 hover:bg-blue-600 text-blue-300 hover:text-white border border-blue-500/30 text-xs font-mono font-semibold flex items-center gap-1.5 transition-all cursor-pointer shadow-sm whitespace-nowrap shrink-0"
                >
                  <Target className="w-3.5 h-3.5 text-blue-400" />
                  Adjust Duty Goal ({targetGoalHours}h)
                </button>
              )}

              {/* Admin: Archive or Reset Duty Hours to Restart New Hours Cycle */}
              {canManagePolicies && (
                <button
                  type="button"
                  onClick={() => {
                    setTargetScholarForReset(null);
                    setShowArchiveResetModal(true);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-amber-600/20 hover:bg-amber-600 text-amber-300 hover:text-white border border-amber-500/40 text-xs font-mono font-semibold flex items-center gap-1.5 transition-all cursor-pointer shadow-sm whitespace-nowrap shrink-0"
                  title="Archive or reset existing duty hours to start a fresh duty hours cycle for all scholars or an individual student"
                >
                  <Archive className="w-3.5 h-3.5 text-amber-400" />
                  <span>Archive / Reset Duty Hours</span>
                </button>
              )}

              {/* View All Archived Hours Per Person (Start Date, Last Date, Shift History) */}
              <button
                type="button"
                onClick={() => setShowArchivedRepositoryModal(true)}
                className="px-3.5 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-amber-300 hover:text-amber-200 border border-amber-500/40 text-xs font-mono font-semibold flex items-center gap-1.5 transition-all cursor-pointer shadow-sm whitespace-nowrap shrink-0"
                title="View all archived hours per person with first start date and last date of duty"
              >
                <Clock className="w-3.5 h-3.5 text-amber-400" />
                <span>View Archived Hours</span>
              </button>

              {/* View All-Time Total Exported DTRs From Start */}
              <button
                type="button"
                onClick={() => setShowExportedShiftsModal(true)}
                className="px-3.5 py-2 rounded-xl bg-purple-600/20 hover:bg-purple-600 text-purple-200 hover:text-white border border-purple-500/40 text-xs font-mono font-semibold flex items-center gap-1.5 transition-all cursor-pointer shadow-sm whitespace-nowrap shrink-0"
                title="View cumulative total of exported DTRs from the start and full DTR export ledger"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-purple-400" />
                <span>Total Exported DTR:</span>
                <span className="px-1.5 py-0.5 rounded-md bg-purple-950/80 border border-purple-400/40 text-purple-200 font-bold tabular-nums">
                  {totalExportedShifts.toLocaleString()}
                </span>
              </button>
            </>
          )}

          {/* Primary Action: Export Organized PDF Report */}
          {canExport && (
            <button
              type="button"
              onClick={handleExportPDF}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-mono font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-lg shadow-emerald-950/50 whitespace-nowrap shrink-0"
              title="Download clean, structured PDF report with KPI summary, clearance stats & signature blocks"
            >
              <FileText className="w-3.5 h-3.5" />
              Export Official Report (PDF)
            </button>
          )}

          {canManagePolicies && (
            <button
              type="button"
              onClick={() => setShowDTRTemplateModal(true)}
              className="px-3.5 py-2 rounded-xl bg-cyan-600/20 hover:bg-cyan-600 text-cyan-300 hover:text-white border border-cyan-500/40 text-xs font-mono font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-sm whitespace-nowrap shrink-0"
              title="Configure and export a Daily Time Record (DTR) test template in PDF or CSV format"
            >
              <ClipboardList className="w-3.5 h-3.5 text-cyan-400" />
              <span>Export DTR Test Template</span>
            </button>
          )}

          {/* 1-Click Export All Shift Breakdowns as Individual per-name PDFs in ZIP */}
          {canExport && (
            <button
              type="button"
              onClick={handleExportAllShiftBreakdowns}
              disabled={filteredSummaries.length === 0 || isExportingAllBreakdowns}
              className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-mono font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-lg shadow-teal-950/50 disabled:opacity-50 whitespace-nowrap shrink-0"
              title="Export all individual shift breakdown reports in one click (ZIP file containing per-name PDF files)"
            >
              {isExportingAllBreakdowns ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>
                    Packaging {breakdownProgress?.current || 0}/{breakdownProgress?.total || filteredSummaries.length}...
                  </span>
                </>
              ) : (
                <>
                  <FolderArchive className="w-3.5 h-3.5" />
                  <span>Export All Shift Breakdowns (ZIP)</span>
                </>
              )}
            </button>
          )}

          {/* Secondary: CSV export & Print */}
          {canExport && (
            <>
              <button
                type="button"
                onClick={handleExportCSV}
                className="px-3 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white border border-neutral-700 text-xs font-mono flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0"
                title="Download spreadsheet CSV"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-neutral-400" />
                CSV
              </button>

              <button
                type="button"
                onClick={handlePrint}
                className="px-3 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white border border-neutral-700 text-xs font-mono flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                title="Print sheet directly via browser dialog"
              >
                <Printer className="w-3.5 h-3.5 text-neutral-400" />
                Print
              </button>
            </>
          )}
        </div>
      </div>

      {canViewFullAnalytics && viewMode === 'graphs' ? (
        <VisualAnalyticsReport
          scholars={displayScholars}
          logs={logs}
          privacyShield={privacyShield}
          readOnly={isViewOnly}
        />
      ) : (
        <>
          {/* Aggregate Metrics Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-[var(--zoom-section-gap)]">
            <RunningNeonCard
              variant="emerald"
              innerClassName="p-4 flex flex-col justify-between"
            >
              <span className="text-xs font-mono text-neutral-400 uppercase tracking-wider flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-emerald-400" />
                Total Rendered Hours
              </span>
              <span className="text-2xl font-bold font-mono text-emerald-400 mt-1">
                {totalRenderedHours}h {remainingMins}m
              </span>
              <span className="text-[11px] text-neutral-500 font-mono mt-1">
                Across {filteredSummaries.length} {filteredSummaries.length === 1 ? 'scholar' : 'scholars'} • Excl. 12PM–1PM lunch
              </span>
            </RunningNeonCard>

            <RunningNeonCard
              variant="cyan"
              innerClassName="p-4 flex flex-col justify-between"
            >
              <span className="text-xs font-mono text-neutral-400 uppercase tracking-wider flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-cyan-400" />
                Completed Duty Shifts
              </span>
              <span className="text-2xl font-bold font-mono text-cyan-300 mt-1">
                {totalCompletedShifts}
              </span>
              <span className="text-[11px] text-neutral-500 font-mono mt-1">
                Total verified clock-outs
              </span>
            </RunningNeonCard>

            <RunningNeonCard
              variant="amber"
              innerClassName="p-4 flex flex-col justify-between"
            >
              <span className="text-xs font-mono text-neutral-400 uppercase tracking-wider flex items-center gap-1.5">
                <TrendingUp className="w-3.5 h-3.5 text-amber-400" />
                Average per Scholar
              </span>
              <span className="text-2xl font-bold font-mono text-amber-300 mt-1">
                {avgHours}h {avgMins}m
              </span>
              <span className="text-[11px] text-neutral-500 font-mono mt-1">
                Mean duty rendering
              </span>
            </RunningNeonCard>

            <RunningNeonCard
              variant="purple"
              innerClassName="p-4 flex flex-col justify-between"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono text-neutral-400 uppercase tracking-wider flex items-center gap-1.5">
                  <Award className="w-3.5 h-3.5 text-purple-400" />
                  Met Duty Goal ({targetGoalHours}h)
                </span>
                {canManagePolicies && (
                  <button
                    type="button"
                    onClick={() => setShowGoalModal(true)}
                    className="px-2 py-0.5 rounded-lg bg-purple-500/20 hover:bg-purple-500/40 text-purple-300 text-[10px] font-mono font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                    title="Click to adjust duty goal"
                  >
                    <Target className="w-3 h-3 text-purple-400" />
                    Adjust
                  </button>
                )}
              </div>
              <span className="text-2xl font-bold font-mono text-purple-300 mt-2">
                {scholarsMetTarget} / {filteredSummaries.length}
              </span>
              <span className="text-[11px] text-neutral-500 font-mono mt-1 flex items-center justify-between">
                <span>Scholars qualified for clearance</span>
                <span className="text-purple-400 font-semibold font-mono">
                  {filteredSummaries.length > 0 ? Math.round((scholarsMetTarget / filteredSummaries.length) * 100) : 0}%
                </span>
              </span>
            </RunningNeonCard>
          </div>

      {/* Filter and Period Selection Strip (Hidden during print) */}
      <div className="p-4 rounded-2xl bg-neutral-900 border border-neutral-800 flex flex-wrap items-center justify-between gap-4 print:hidden">
        {/* Period Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setPeriod('this-month')}
            className={`px-3 py-1.5 rounded-xl text-xs font-mono font-medium transition-colors cursor-pointer ${
              period === 'this-month'
                ? 'bg-emerald-600 text-white'
                : 'bg-neutral-950 text-neutral-400 hover:text-white border border-neutral-800'
            }`}
          >
            This Month
          </button>
          <button
            type="button"
            onClick={() => setPeriod('this-week')}
            className={`px-3 py-1.5 rounded-xl text-xs font-mono font-medium transition-colors cursor-pointer ${
              period === 'this-week'
                ? 'bg-emerald-600 text-white'
                : 'bg-neutral-950 text-neutral-400 hover:text-white border border-neutral-800'
            }`}
          >
            Past 7 Days
          </button>
          <button
            type="button"
            onClick={() => setPeriod('today')}
            className={`px-3 py-1.5 rounded-xl text-xs font-mono font-medium transition-colors cursor-pointer ${
              period === 'today'
                ? 'bg-emerald-600 text-white'
                : 'bg-neutral-950 text-neutral-400 hover:text-white border border-neutral-800'
            }`}
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => setPeriod('all')}
            className={`px-3 py-1.5 rounded-xl text-xs font-mono font-medium transition-colors cursor-pointer ${
              period === 'all'
                ? 'bg-emerald-600 text-white'
                : 'bg-neutral-950 text-neutral-400 hover:text-white border border-neutral-800'
            }`}
          >
            All Time
          </button>
          <button
            type="button"
            onClick={() => setPeriod('custom')}
            className={`px-3 py-1.5 rounded-xl text-xs font-mono font-medium transition-colors cursor-pointer ${
              period === 'custom'
                ? 'bg-emerald-600 text-white'
                : 'bg-neutral-950 text-neutral-400 hover:text-white border border-neutral-800'
            }`}
          >
            Custom Range
          </button>

          {period === 'custom' && (
            <div className="flex items-center gap-2 pl-2">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="bg-neutral-950 border border-neutral-800 rounded-lg px-2.5 py-1 text-xs text-neutral-200 font-mono"
              />
              <span className="text-xs text-neutral-500">to</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="bg-neutral-950 border border-neutral-800 rounded-lg px-2.5 py-1 text-xs text-neutral-200 font-mono"
              />
            </div>
          )}
        </div>

        {/* Search & Sort */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter scholar or program..."
              className="w-full bg-neutral-950 border border-neutral-800 rounded-xl pl-9 pr-3 py-1.5 text-xs text-neutral-200 font-sans focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="flex items-center gap-1.5 text-xs font-mono text-neutral-400 bg-neutral-950 px-3 py-1.5 rounded-xl border border-neutral-800">
            <Target className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>Goal:</span>
            <span className="font-bold font-mono text-emerald-400">{targetGoalHours}h</span>
            {canManagePolicies && (
              <button
                type="button"
                onClick={() => setShowGoalModal(true)}
                className="ml-1 text-[11px] text-blue-400 hover:text-blue-300 font-mono font-semibold underline cursor-pointer"
              >
                Adjust
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 text-xs font-mono">
            <span className="text-neutral-500">Role:</span>
            <select
              value={affiliationFilter}
              onChange={(e) => setAffiliationFilter(e.target.value as 'all' | 'Scholar' | 'Volunteer' | 'Intern' | 'Both')}
              className="bg-neutral-950 border border-neutral-800 text-neutral-300 rounded-lg px-2 py-1 text-xs font-mono focus:outline-none"
            >
              <option value="all">All Roles</option>
              <option value="Scholar">Scholars Only</option>
              <option value="Volunteer">Volunteers Only</option>
              <option value="Intern">Interns Only</option>
              <option value="Both">Both (Scholar &amp; Volunteer)</option>
            </select>
          </div>

          <div className="flex items-center gap-1 text-xs font-mono">
            <span className="text-neutral-500">Semester:</span>
            <select
              value={semesterFilter}
              onChange={(e) => setSemesterFilter(e.target.value)}
              className="bg-neutral-950 border border-neutral-800 text-neutral-300 rounded-lg px-2 py-1 text-xs font-mono focus:outline-none max-w-[200px]"
            >
              <option value="all">All Semesters</option>
              {semesterOptions.map((sem) => (
                <option key={sem} value={sem}>
                  {sem}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1 text-xs font-mono">
            <span className="text-neutral-500">Sort:</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'hours' | 'shifts' | 'name' | 'semester-desc' | 'semester-asc')}
              className="bg-neutral-950 border border-neutral-800 text-neutral-300 rounded-lg px-2 py-1 text-xs font-mono focus:outline-none"
            >
              <option value="hours">Highest Hours</option>
              <option value="shifts">Most Shifts</option>
              <option value="name">Scholar Name</option>
              <option value="semester-desc">Semester (Newest First)</option>
              <option value="semester-asc">Semester (Oldest First)</option>
            </select>
          </div>

          {canViewFullAnalytics && (
            <>
              {/* Toggle between Active-only duty hours and Archived duty hours */}
              <button
                type="button"
                onClick={() => setIncludeArchivedHours((prev) => !prev)}
                className={`px-2.5 py-1.5 rounded-xl text-xs font-mono transition-colors cursor-pointer flex items-center gap-1.5 ${
                  includeArchivedHours
                    ? 'bg-amber-600 text-neutral-950 font-bold shadow-sm'
                    : 'bg-neutral-950 text-neutral-400 hover:text-amber-300 border border-neutral-800'
                }`}
                title={includeArchivedHours ? 'Currently showing all active + archived duty hours' : 'Showing only current active duty cycle (click to include past archived duty hours)'}
              >
                <Archive className="w-3.5 h-3.5 text-amber-400" />
                <span>{includeArchivedHours ? 'Include Archived: ON' : 'Archived: OFF'}</span>
              </button>

              {hiddenCount > 0 && (
                <button
                  type="button"
                  onClick={() => setIncludeHidden((prev) => !prev)}
                  className={`px-2.5 py-1.5 rounded-xl text-xs font-mono transition-colors cursor-pointer flex items-center gap-1.5 ${
                    includeHidden
                      ? 'bg-purple-600 text-white font-semibold'
                      : 'bg-neutral-950 text-neutral-400 hover:text-purple-300 border border-neutral-800'
                  }`}
                  title={includeHidden ? 'Click to exclude hidden accounts' : 'Click to include hidden accounts in report'}
                >
                  {includeHidden ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5 text-purple-400" />}
                  <span>{includeHidden ? `Showing Hidden (${hiddenCount})` : `Include Hidden (${hiddenCount})`}</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* ======================================================== */}
      {/* PRINT-ONLY OFFICIAL REPORT HEADER                        */}
      {/* ======================================================== */}
      <div className="hidden print:block text-neutral-900 border-b-2 border-neutral-800 pb-4 mb-6">
        <div className="text-xs font-extrabold tracking-widest text-emerald-900 uppercase font-mono">
          OFFICE OF STRATEGIC COMMUNICATIONS (OSC)
        </div>
        <h1 className="text-xl font-bold tracking-tight text-neutral-900">
          DUTY SCHOLAR HOURS SUMMARY & ACCOMPLISHMENT REPORT
        </h1>
        <div className="text-xs font-mono text-neutral-600 mt-1">
          Reporting Period: <span className="font-semibold uppercase">{period.replace('-', ' ')}</span> • Date Generated: {formatDateDisplay(new Date())}
        </div>
      </div>

      {/* Duty & Lunch Break Policy Notice Banner */}
      <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-neutral-900/80 border border-neutral-800 text-xs font-mono text-neutral-400 print:hidden">
        <Clock className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        <span>
          <strong className="text-neutral-200">Duty Schedule Policy:</strong> Official start of duty is <strong className="text-cyan-300">8:00 AM</strong> (early clock-ins count from 8:00 AM until Time Out), and <strong className="text-neutral-200">12:00 PM – 1:00 PM</strong> is excluded as lunch break.
        </span>
      </div>

      {/* Shift Breakdown Batch Export Progress Banner */}
      {breakdownProgress && (
        <div className="p-4 rounded-2xl bg-teal-950/60 border border-teal-500/50 text-teal-200 text-xs font-mono space-y-2 animate-in fade-in shadow-xl print:hidden">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 font-bold text-teal-300">
              <Loader2 className="w-4 h-4 animate-spin text-teal-400" />
              Generating Shift Breakdown Transcript {breakdownProgress.current} of {breakdownProgress.total}
            </span>
            <span className="font-bold">{Math.round((breakdownProgress.current / breakdownProgress.total) * 100)}%</span>
          </div>
          <div className="w-full bg-neutral-900 rounded-full h-2 overflow-hidden border border-teal-800/60">
            <div
              className="bg-teal-400 h-2 rounded-full transition-all duration-150"
              style={{ width: `${(breakdownProgress.current / breakdownProgress.total) * 100}%` }}
            />
          </div>
          <div className="text-[11px] text-teal-300/80 truncate">
            Compiling per-name PDF: <strong className="text-white">OSC_Duty_Transcript_{breakdownProgress.name.replace(/\s+/g, '_')}.pdf</strong>
          </div>
        </div>
      )}

      {/* Success Notification Banner */}
      {breakdownNotice && (
        <div className="p-3.5 rounded-2xl bg-emerald-950/60 border border-emerald-500/60 text-emerald-300 text-xs font-mono flex items-center justify-between animate-in fade-in shadow-lg print:hidden">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{breakdownNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setBreakdownNotice(null)}
            className="text-emerald-400 hover:text-white text-xs px-2 py-0.5 rounded cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* ======================================================== */}
      {/* TOTAL DUTY HOURS PER PROFILE TABLE                       */}
      {/* ======================================================== */}
      <div className="rounded-2xl border border-neutral-800 bg-neutral-900 overflow-hidden shadow-xl print:border-neutral-400 print:bg-white print:text-neutral-900">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-neutral-800 bg-neutral-950/80 font-mono text-neutral-400 uppercase tracking-wider print:bg-neutral-100 print:text-neutral-800 print:border-neutral-300">
                <th className="py-3.5 px-4">Scholar Profile</th>
                <th className="py-3.5 px-4">ID Number</th>
                <th className="py-3.5 px-4">Role &amp; Program</th>
                <th className="py-3.5 px-4 text-center">Completed Shifts</th>
                <th className="py-3.5 px-4">
                  <div>Total Duty Hours</div>
                  <div className="text-[10px] text-emerald-400/80 font-normal normal-case">Excl. 12–1 PM lunch</div>
                </th>
                <th className="py-3.5 px-4">Clearance &amp; Goal Progress</th>
                <th className="py-3.5 px-4">Duty Status</th>
                <th className="py-3.5 px-4 text-right print:hidden">
                  <div className="flex items-center justify-end gap-2">
                    <span>Shift Breakdown</span>
                    {canExport && (
                      <button
                        type="button"
                        onClick={handleExportAllShiftBreakdowns}
                        disabled={filteredSummaries.length === 0 || isExportingAllBreakdowns}
                        className="px-2 py-1 rounded-lg bg-teal-600/30 hover:bg-teal-600 text-teal-300 hover:text-white border border-teal-500/40 text-[10px] font-mono font-bold flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                        title="Export all individual shift breakdown reports in one click (ZIP file containing per-name PDF files)"
                      >
                        {isExportingAllBreakdowns ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <FolderArchive className="w-3 h-3" />
                        )}
                        <span>Export All</span>
                      </button>
                    )}
                  </div>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-800/60 font-sans print:divide-neutral-200">
              {filteredSummaries.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-neutral-500 font-mono text-xs">
                    No duty scholar hours recorded for the selected period.
                  </td>
                </tr>
              ) : (
                filteredSummaries.map((summary) => {
                  const scholarGoal = summary.targetDutyHours || targetGoalHours;
                  const percentOfGoal = Math.min(
                    100,
                    Math.round((summary.totalMinutes / (scholarGoal * 60)) * 100)
                  );
                  const metGoal = summary.totalMinutes >= scholarGoal * 60;

                  return (
                    <tr
                      key={summary.scholarId}
                      className="hover:bg-neutral-800/40 transition-colors print:hover:bg-transparent"
                    >
                      {/* Profile Photo & Name */}
                      <td className="py-3 px-4 font-semibold text-neutral-100 whitespace-nowrap print:text-neutral-900">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-full overflow-hidden bg-neutral-800 border border-neutral-700 shrink-0 flex items-center justify-center print:border-neutral-400">
                            {summary.photoUrl ? (
                              <img
                                src={summary.photoUrl}
                                alt={summary.name}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <span className="text-xs font-bold font-mono text-emerald-400 print:text-neutral-700">
                                {summary.name.charAt(0)}
                              </span>
                            )}
                          </div>
                          <div>
                            <div className="font-bold text-neutral-100 print:text-neutral-900 flex items-center gap-2">
                              <span>{summary.name}</span>
                              {summary.confidential && (
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-purple-500/20 text-purple-300 border border-purple-500/40 flex items-center gap-1 shadow-sm">
                                  <ShieldCheck className="w-2.5 h-2.5 text-purple-400" />
                                  CONFIDENTIAL
                                </span>
                              )}
                              {scholars.find((s) => s.id === summary.scholarId)?.hidden && (
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-neutral-800 text-neutral-300 border border-neutral-700">
                                  HIDDEN
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] font-mono text-neutral-500 print:text-neutral-600">
                              {summary.scholarId}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* ID Number */}
                      <td className="py-3 px-4 font-mono text-neutral-400 whitespace-nowrap print:text-neutral-700">
                        {summary.confidential ? (
                          <span className="text-purple-300 font-bold">{maskStudentId(summary.studentId, true)}</span>
                        ) : (
                          summary.studentId
                        )}
                      </td>

                      {/* Role & Program */}
                      <td className="py-3 px-4 text-neutral-300 text-[11px] whitespace-nowrap print:text-neutral-800">
                        <div className="flex flex-col gap-1 items-start">
                          <span
                            className={`px-2 py-0.5 rounded-full font-mono text-[10px] font-semibold border ${
                              (summary.affiliationType || 'Scholar') === 'Volunteer'
                                ? 'bg-sky-500/20 text-sky-300 border-sky-500/30 print:border-sky-800 print:text-sky-800'
                                : (summary.affiliationType || 'Scholar') === 'Intern'
                                ? 'bg-amber-500/20 text-amber-300 border-amber-500/30 print:border-amber-800 print:text-amber-800'
                                : (summary.affiliationType || 'Scholar') === 'Both'
                                ? 'bg-purple-500/20 text-purple-300 border-purple-500/30 print:border-purple-800 print:text-purple-800'
                                : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30 print:border-emerald-800 print:text-emerald-800'
                            }`}
                          >
                            {(summary.affiliationType || 'Scholar') === 'Both'
                              ? 'Scholar & Volunteer'
                              : (summary.affiliationType || 'Scholar')}
                          </span>
                          <span className="text-neutral-400 font-mono text-[10px] truncate max-w-[140px] print:text-neutral-700">
                            {summary.program || 'OSC Duty'}
                          </span>
                          {summary.dutySemester && (
                            <span className="px-1.5 py-0.5 rounded bg-cyan-950/60 border border-cyan-500/30 text-cyan-300 font-mono text-[9px] truncate max-w-[175px] print:hidden">
                              {summary.dutySemester}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Completed Shifts */}
                      <td className="py-3 px-4 text-center font-mono text-neutral-200 whitespace-nowrap print:text-neutral-800">
                        <span className="px-2.5 py-1 rounded-md bg-neutral-950 border border-neutral-800 font-bold print:bg-transparent print:border-none">
                          {summary.completedShiftsCount}
                        </span>
                      </td>

                      {/* TOTAL DUTY HOURS PER PROFILE (PRIMARY FEATURE) */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex flex-col">
                          <span className="text-sm font-extrabold font-mono text-emerald-400 print:text-emerald-800">
                            {summary.totalHoursDisplay}
                          </span>
                          <span className="text-[10px] font-mono text-neutral-500 print:text-neutral-600">
                            {summary.decimalHours} decimal hrs
                          </span>
                        </div>
                      </td>

                      {/* Goal Progress Bar */}
                      <td className="py-3 px-4 whitespace-nowrap min-w-[150px]">
                        <div className="w-full">
                          <div className="flex items-center justify-between text-[10px] font-mono mb-1">
                            <span className={metGoal ? 'text-emerald-400 font-bold' : 'text-neutral-400'}>
                              {percentOfGoal}% {metGoal ? '✓ Cleared' : ''}
                            </span>
                            {!canManagePolicies ? (
                              <span className="text-neutral-400">Goal: {scholarGoal}h</span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setShowGoalModal(true)}
                                className="text-neutral-400 hover:text-blue-400 cursor-pointer transition-colors"
                                title="Click to adjust duty goal"
                              >
                                Goal: {scholarGoal}h
                              </button>
                            )}
                          </div>
                          <div className="w-full h-1.5 bg-neutral-800 rounded-full overflow-hidden print:bg-neutral-200">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${
                                metGoal ? 'bg-emerald-400' : 'bg-teal-500'
                              }`}
                              style={{ width: `${percentOfGoal}%` }}
                            />
                          </div>
                        </div>
                      </td>

                      {/* Status */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        {summary.isCurrentlyOnDuty ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-mono font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 animate-pulse print:bg-emerald-100 print:text-emerald-900">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                            On Duty (since {summary.activeSince})
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-mono text-neutral-400 bg-neutral-800/80 border border-neutral-700/60 print:bg-neutral-100 print:text-neutral-600">
                            Off Duty
                          </span>
                        )}
                      </td>

                      {/* Shift Breakdown Action & Transcript PDF Download */}
                      <td className="py-3 px-4 text-right whitespace-nowrap print:hidden">
                        <div className="flex items-center justify-end gap-1.5">
                          {canExport && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setPendingExport({
                                  type: 'scholar-dtr-pdf',
                                  summary,
                                  label: `Student DTR (PDF) — ${summary.name} (${summary.studentId})`,
                                });
                              }}
                              title="Download Official Scholar Daily Time Record (DTR PDF)"
                              className="p-1.5 rounded-lg bg-neutral-800 hover:bg-emerald-950/60 text-neutral-400 hover:text-emerald-300 border border-neutral-700/80 hover:border-emerald-500/40 transition-colors cursor-pointer flex items-center gap-1 text-[11px] font-mono"
                            >
                              <FileText className="w-3.5 h-3.5 text-emerald-400" />
                              <span className="hidden lg:inline text-[10px]">PDF</span>
                            </button>
                          )}

                          {/* Per-scholar Archive/Reset button (Master Admin Only) */}
                          {canManagePolicies && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setTargetScholarForReset(summary.scholarId);
                                setShowArchiveResetModal(true);
                              }}
                              title={`Archive or reset duty hours for ${summary.name}`}
                              className="p-1.5 rounded-lg bg-neutral-800 hover:bg-amber-950/60 text-neutral-400 hover:text-amber-300 border border-neutral-700/80 hover:border-amber-500/40 transition-colors cursor-pointer"
                            >
                              <Archive className="w-3.5 h-3.5 text-amber-400" />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setSelectedScholarSummary(summary)}
                            className="px-2.5 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-mono font-medium flex items-center gap-1 transition-colors cursor-pointer"
                          >
                            <span>{summary.sessions.length} Shifts</span>
                            <ChevronRight className="w-3.5 h-3.5 text-neutral-400" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ======================================================== */}
      {/* PRINT-ONLY SIGNATURE / CLEARANCE SECTION                 */}
      {/* ======================================================== */}
      <div className="hidden print:grid grid-cols-2 gap-12 pt-16 text-neutral-900 font-sans">
        <div>
          <div className="border-b border-neutral-800 pb-1 mb-1 font-bold">
            Certified Correct:
          </div>
          <div className="text-xs font-mono text-neutral-600">
            OSC Duty Supervisor / Student Affairs Coordinator
          </div>
        </div>
        <div>
          <div className="border-b border-neutral-800 pb-1 mb-1 font-bold">
            Office Lead Clearance Approval:
          </div>
          <div className="text-xs font-mono text-neutral-600">
            Office of Strategic Communications
          </div>
        </div>
      </div>
        </>
      )}

      {/* ======================================================== */}
      {/* SCHOLAR INDIVIDUAL SHIFT BREAKDOWN MODAL                 */}
      {/* ======================================================== */}
      {activeScholarSummary && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm print:hidden">
          <div className="w-full max-w-2xl bg-neutral-900 neon-border-emerald rounded-2xl shadow-2xl overflow-hidden flex flex-col font-sans max-h-[92dvh]">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-800 bg-neutral-950/70">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-full overflow-hidden bg-neutral-800 border border-neutral-700 flex items-center justify-center shrink-0">
                  {activeScholarSummary.photoUrl ? (
                    <img
                      src={activeScholarSummary.photoUrl}
                      alt={activeScholarSummary.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-sm font-bold font-mono text-emerald-400">
                      {activeScholarSummary.name.charAt(0)}
                    </span>
                  )}
                </div>
                <div>
                  <h3 className="text-base font-bold text-neutral-100">
                    {activeScholarSummary.name}
                  </h3>
                  <div className="text-xs font-mono text-neutral-400">
                    ID: {activeScholarSummary.confidential && privacyShield ? maskStudentId(activeScholarSummary.studentId, true) : activeScholarSummary.studentId} • {activeScholarSummary.program}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedScholarSummary(null)}
                className="p-1 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Summary KPI Strip */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 p-4 bg-neutral-950/50 border-b border-neutral-800 font-mono text-xs">
              <div className="p-3 rounded-xl bg-neutral-900 border border-neutral-800">
                <span className="text-neutral-400 block text-[11px]">Total Duty Rendered:</span>
                <span className="text-lg font-bold text-emerald-400">
                  {activeScholarSummary.totalHoursDisplay}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-neutral-900 border border-neutral-800">
                <span className="text-neutral-400 block text-[11px]">Completed Shifts:</span>
                <span className="text-lg font-bold text-neutral-100">
                  {activeScholarSummary.completedShiftsCount}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-neutral-900 border border-neutral-800">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-neutral-400">Clearance Goal:</span>
                  {canManagePolicies && (
                    <button
                      type="button"
                      onClick={() => setShowGoalModal(true)}
                      className="text-[10px] text-blue-400 hover:text-blue-300 underline font-semibold cursor-pointer"
                    >
                      Adjust
                    </button>
                  )}
                </div>
                <div className="flex items-baseline gap-1 mt-0.5">
                  <span className="text-lg font-bold text-blue-400">
                    {activeScholarSummary.targetDutyHours || targetGoalHours}h
                  </span>
                  <span className="text-[10px] text-neutral-500">
                    ({Math.min(100, Math.round((activeScholarSummary.totalMinutes / ((activeScholarSummary.targetDutyHours || targetGoalHours) * 60)) * 100))}% met)
                  </span>
                </div>
              </div>
              <div className="p-3 rounded-xl bg-neutral-900 border border-neutral-800">
                <span className="text-neutral-400 block text-[11px]">Current Duty State:</span>
                <span className="text-sm font-bold text-teal-400">
                  {activeScholarSummary.isCurrentlyOnDuty
                    ? `On Duty (since ${activeScholarSummary.activeSince})`
                    : 'Off Duty'}
                </span>
              </div>
            </div>

            {/* Modal Body: Shift Sessions List */}
            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              <h4 className="text-xs font-mono font-semibold tracking-wider text-neutral-400 uppercase mb-2">
                Logged Duty Sessions History
              </h4>

              {activeScholarSummary.sessions.length === 0 ? (
                <div className="py-12 text-center text-neutral-500 font-mono text-xs">
                  No completed shifts logged for this scholar in the selected period.
                </div>
              ) : (
                <div className="space-y-2">
                  {activeScholarSummary.sessions.map((session, idx) => (
                    <div
                      key={session.logId || idx}
                      className="p-3 rounded-xl bg-neutral-950/70 border border-neutral-800 flex items-center justify-between text-xs"
                    >
                      <div className="space-y-0.5">
                        <div className="font-mono font-semibold text-neutral-200">
                          {session.date}
                        </div>
                        <div className="text-[11px] font-mono text-neutral-400 flex items-center gap-1.5 flex-wrap">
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
                        <span className="px-2.5 py-1 rounded-lg bg-emerald-950/40 border border-emerald-800/60 text-emerald-300 font-mono font-bold text-xs">
                          {session.durationDisplay}
                        </span>
                        <div className="text-[10px] font-mono text-neutral-500 mt-0.5">
                          {session.method === 'QR_SCAN' ? 'QR Station' : 'Manual'}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-neutral-800 bg-neutral-950/70 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                {canExport && (
                  <button
                    type="button"
                    onClick={() => {
                      setPendingExport({
                        type: 'scholar-dtr-pdf',
                        summary: activeScholarSummary,
                        label: `Student DTR (PDF) — ${activeScholarSummary.name} (${activeScholarSummary.studentId})`,
                      });
                    }}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-mono font-bold flex items-center gap-2 transition-all cursor-pointer shadow-md"
                  >
                    <FileText className="w-4 h-4" />
                    Download Scholar DTR (PDF)
                  </button>
                )}

                {canManagePolicies && (
                  <button
                    type="button"
                    onClick={() => {
                      setTargetScholarForReset(activeScholarSummary.scholarId);
                      setShowArchiveResetModal(true);
                    }}
                    className="px-3 py-2 rounded-xl bg-amber-600/20 hover:bg-amber-600 text-amber-300 hover:text-white border border-amber-500/40 text-xs font-mono font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                    title="Archive or reset this scholar's duty hours to start a fresh cycle"
                  >
                    <Archive className="w-3.5 h-3.5 text-amber-400" />
                    <span>Archive/Reset Hours</span>
                  </button>
                )}

                {isViewOnly && (
                  <span className="px-3 py-1.5 rounded-xl bg-purple-950/60 border border-purple-500/30 text-[11px] font-mono text-purple-300">
                    View Only • Exports &amp; Edits Disabled
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => setSelectedScholarSummary(null)}
                className="px-4 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-mono transition-colors cursor-pointer"
              >
                Close Breakdown
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* ADJUST DUTY GOAL MODAL (Master Admin / Read-Only)        */}
      {/* ======================================================== */}
      {(canManagePolicies || isViewOnly) && showGoalModal && (
        <DutyGoalModal
          readOnly={isViewOnly}
          onClose={() => setShowGoalModal(false)}
          onGoalUpdated={(newGoal) => setTargetGoalHours(newGoal)}
        />
      )}

      {/* ======================================================== */}
      {/* ARCHIVE / RESET DUTY HOURS MODAL (Master Admin Only)    */}
      {/* ======================================================== */}
      {canManagePolicies && showArchiveResetModal && (
        <ResetArchivedHoursModal
          scholars={scholars}
          initialScholarId={targetScholarForReset}
          onClose={() => {
            setShowArchiveResetModal(false);
            setTargetScholarForReset(null);
          }}
          onSuccess={() => {
            setSelectedScholarSummary(null);
          }}
          onViewArchivedRepository={(scholarId) => {
            setShowArchiveResetModal(false);
            setShowArchivedRepositoryModal(true);
          }}
        />
      )}

      {/* ======================================================== */}
      {/* ARCHIVED HOURS REPOSITORY MODAL                          */}
      {/* ======================================================== */}
      {canViewFullAnalytics && showArchivedRepositoryModal && (
        <ArchivedHoursRepositoryModal
          scholars={scholars}
          readOnly={isViewOnly}
          onClose={() => setShowArchivedRepositoryModal(false)}
          onRestoreSuccess={() => {
            setSelectedScholarSummary(null);
          }}
          onOpenArchiveModal={
            canManagePolicies
              ? (scholarId) => {
                  setTargetScholarForReset(scholarId || null);
                  setShowArchiveResetModal(true);
                }
              : undefined
          }
        />
      )}

      {/* ======================================================== */}
      {/* EXPORT DTR TEST TEMPLATE MODAL (Master Admin Only)      */}
      {/* ======================================================== */}
      {canManagePolicies && showDTRTemplateModal && (
        <DTRTestTemplateModal
          scholars={scholars}
          onClose={() => setShowDTRTemplateModal(false)}
        />
      )}

      {/* ======================================================== */}
      {/* PRE-EXPORT VERIFICATION MODAL                            */}
      {/* ======================================================== */}
      {canExport && (
        <ExportDetailsModal
          isOpen={pendingExport !== null}
          fileLabel={pendingExport?.label || ''}
          isExporting={isRunningSingleExport}
          onConfirm={handleConfirmPendingExport}
          onClose={() => setPendingExport(null)}
        />
      )}

      {/* ======================================================== */}
      {/* EXPORTED SHIFTS LEDGER MODAL                             */}
      {/* ======================================================== */}
      {canViewFullAnalytics && showExportedShiftsModal && (
        <ExportedShiftsModal onClose={() => setShowExportedShiftsModal(false)} />
      )}
    </div>
  );
};

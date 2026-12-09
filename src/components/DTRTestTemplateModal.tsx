import React, { useMemo, useState } from 'react';
import {
  X,
  FileText,
  FileSpreadsheet,
  Calendar,
  User,
  Check,
  Sparkles,
  FileCheck2,
  ClipboardList,
  ShieldCheck,
} from 'lucide-react';
import { AffiliationType, ExportMetadata, Scholar } from '../types';
import {
  buildDTRTemplateData,
  DTRTemplateMode,
  DTRTemplateOptions,
  pdfReportService,
} from '../services/pdfReportService';
import { settingsService } from '../services/settingsService';
import { adminLogService } from '../services/adminLogService';
import { RunningNeonCard } from './RunningNeonCard';
import { ExportDetailsModal } from './ExportDetailsModal';
import { exportStatsService } from '../services/exportStatsService';

interface DTRTestTemplateModalProps {
  scholars: Scholar[];
  onClose: () => void;
  onExportSuccess?: (message: string) => void;
}

function getDefaultYearMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export const DTRTestTemplateModal: React.FC<DTRTestTemplateModalProps> = ({
  scholars,
  onClose,
  onExportSuccess,
}) => {
  const defaultGoal = settingsService.getSettings().defaultGoalHours || 50;

  const [mode, setMode] = useState<DTRTemplateMode>('sample');
  const [yearMonth, setYearMonth] = useState<string>(getDefaultYearMonth);
  const [profileSource, setProfileSource] = useState<'placeholder' | 'scholar'>('placeholder');
  const [selectedScholarId, setSelectedScholarId] = useState<string>(scholars[0]?.id || '');

  const [placeholderName, setPlaceholderName] = useState<string>('Juan Dela Cruz (Test Scholar)');
  const [placeholderStudentId, setPlaceholderStudentId] = useState<string>('2026-00001');
  const [placeholderProgram, setPlaceholderProgram] = useState<string>('BS Development Communication');
  const [placeholderAffiliation, setPlaceholderAffiliation] = useState<AffiliationType>('Scholar');
  const [placeholderGoalHours, setPlaceholderGoalHours] = useState<number>(defaultGoal);

  const [includeTestWatermark, setIncludeTestWatermark] = useState<boolean>(true);
  const [includeLunchColumn, setIncludeLunchColumn] = useState<boolean>(true);
  const [onlyRecordedDays, setOnlyRecordedDays] = useState<boolean>(false);
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [pendingExportFormat, setPendingExportFormat] = useState<'pdf' | 'csv' | null>(null);

  const selectedScholar = useMemo(() => {
    if (mode === 'scholar_logs' || profileSource === 'scholar') {
      return scholars.find((s) => s.id === selectedScholarId) || scholars[0] || null;
    }
    return null;
  }, [mode, profileSource, scholars, selectedScholarId]);

  const effectiveOnlyRecordedDays = mode === 'blank' ? false : onlyRecordedDays;

  const templateOptions: DTRTemplateOptions = useMemo(
    () => ({
      mode,
      yearMonth,
      scholar: selectedScholar,
      placeholderName,
      placeholderStudentId,
      placeholderProgram,
      placeholderAffiliation,
      placeholderGoalHours,
      includeTestWatermark,
      includeLunchColumn,
      onlyRecordedDays: effectiveOnlyRecordedDays,
    }),
    [
      mode,
      yearMonth,
      selectedScholar,
      placeholderName,
      placeholderStudentId,
      placeholderProgram,
      placeholderAffiliation,
      placeholderGoalHours,
      includeTestWatermark,
      includeLunchColumn,
      effectiveOnlyRecordedDays,
    ]
  );

  const previewData = useMemo(() => buildDTRTemplateData(templateOptions), [templateOptions]);

  const handleConfirmExport = async (exportMeta: ExportMetadata) => {
    const format = pendingExportFormat;
    if (!format) return;
    setIsExportingPdf(true);
    try {
      const realShiftsCount = mode === 'scholar_logs' ? previewData.totalRenderedDays : 0;
      const realScholarsCount = mode === 'scholar_logs' ? 1 : 0;
      if (format === 'pdf') {
        await pdfReportService.generateDTRTestTemplatePDF(templateOptions, exportMeta);
        const msg = `Exported Daily Time Record (DTR) Test Template PDF (${previewData.monthLabel}, ${mode.replace('_', ' ')})`;
        await exportStatsService.recordExport({
          exportType: 'DTR_TEMPLATE_PDF',
          exportTitle: 'DTR Template (PDF)',
          shiftsCount: realShiftsCount,
          recordsCount: previewData.rows.length,
          scholarsCount: realScholarsCount,
          scopeDescription: `${previewData.monthLabel} • ${mode.replace('_', ' ')} • ${previewData.scholarName}`,
          exportedBy: exportMeta.exportedBy,
          office: exportMeta.office,
          exportedAtDisplay: exportMeta.exportedAt,
        });
        adminLogService.recordLog(
          'REPORT_EXPORTED',
          'Exported DTR Test Template (PDF)',
          `${msg} for "${previewData.scholarName}" by ${exportMeta.exportedBy} (${exportMeta.office}) at ${exportMeta.exportedAt}.`,
          'SUCCESS'
        );
        setExportNotice(msg);
        if (onExportSuccess) onExportSuccess(msg);
      } else {
        pdfReportService.exportDTRTestTemplateCSV(templateOptions, exportMeta);
        const msg = `Exported Daily Time Record (DTR) Test Template CSV (${previewData.monthLabel}, ${mode.replace('_', ' ')})`;
        await exportStatsService.recordExport({
          exportType: 'DTR_TEMPLATE_CSV',
          exportTitle: 'DTR Template (CSV)',
          shiftsCount: realShiftsCount,
          recordsCount: previewData.rows.length,
          scholarsCount: realScholarsCount,
          scopeDescription: `${previewData.monthLabel} • ${mode.replace('_', ' ')} • ${previewData.scholarName}`,
          exportedBy: exportMeta.exportedBy,
          office: exportMeta.office,
          exportedAtDisplay: exportMeta.exportedAt,
        });
        adminLogService.recordLog(
          'REPORT_EXPORTED',
          'Exported DTR Test Template (CSV)',
          `${msg} for "${previewData.scholarName}" by ${exportMeta.exportedBy} (${exportMeta.office}) at ${exportMeta.exportedAt}.`,
          'SUCCESS'
        );
        setExportNotice(msg);
        if (onExportSuccess) onExportSuccess(msg);
      }
      setPendingExportFormat(null);
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleExportPDF = () => {
    if (isExportingPdf) return;
    setPendingExportFormat('pdf');
  };

  const handleExportCSV = () => {
    if (isExportingPdf) return;
    setPendingExportFormat('csv');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-sm font-sans animate-in fade-in duration-200">
      <RunningNeonCard
        variant="cyan"
        roundedClassName="rounded-3xl"
        innerRoundedClassName="rounded-[22px]"
        borderThickness="2px"
        className="w-full max-w-3xl max-h-[92dvh] shadow-2xl"
        innerClassName="flex flex-col bg-neutral-900/95 max-h-[92dvh] overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-neutral-800 bg-neutral-950/70 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 rounded-xl bg-cyan-500/15 border border-cyan-500/30 text-cyan-400 shrink-0">
              <ClipboardList className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm sm:text-base font-bold text-neutral-100 font-mono tracking-wide uppercase">
                  Export Daily Time Record (DTR) Test Template
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 shrink-0">
                  TEST TEMPLATE
                </span>
              </div>
              <p className="text-xs text-neutral-400 font-mono truncate">
                Generate printable A4 PDF or editable CSV Daily Time Record templates (Days 1–{previewData.daysInMonth})
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 space-y-5">
          {exportNotice && (
            <div className="p-3.5 rounded-xl bg-emerald-950/70 border border-emerald-500/50 text-emerald-200 text-xs font-mono flex items-center gap-2.5 animate-in fade-in duration-200">
              <Check className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{exportNotice}</span>
            </div>
          )}

          {/* 1. Template Mode Selector */}
          <div className="space-y-2">
            <label className="text-xs font-mono font-bold text-neutral-300 uppercase tracking-wider flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
              1. Select DTR Template Type
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setMode('sample');
                  setOnlyRecordedDays(false);
                }}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                  mode === 'sample'
                    ? 'bg-cyan-950/60 border-cyan-400 text-cyan-100 shadow-md'
                    : 'bg-neutral-950/70 border-neutral-800 text-neutral-400 hover:text-neutral-200 hover:border-neutral-700'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold font-mono">Sample Test Data</span>
                  {mode === 'sample' && <Check className="w-3.5 h-3.5 text-cyan-400" />}
                </div>
                <p className="text-[11px] text-neutral-400 mt-1 font-sans">
                  Pre-filled with realistic AM/PM shifts, lunch deductions &amp; totals to test layout.
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMode('blank');
                  setOnlyRecordedDays(false);
                }}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                  mode === 'blank'
                    ? 'bg-emerald-950/60 border-emerald-400 text-emerald-100 shadow-md'
                    : 'bg-neutral-950/70 border-neutral-800 text-neutral-400 hover:text-neutral-200 hover:border-neutral-700'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold font-mono">Blank Printable Form</span>
                  {mode === 'blank' && <Check className="w-3.5 h-3.5 text-emerald-400" />}
                </div>
                <p className="text-[11px] text-neutral-400 mt-1 font-sans">
                  Clean empty 1–31 day timecard grid ready for manual filling or print verification.
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMode('scholar_logs');
                  setProfileSource('scholar');
                  setOnlyRecordedDays(true);
                }}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                  mode === 'scholar_logs'
                    ? 'bg-purple-950/60 border-purple-400 text-purple-100 shadow-md'
                    : 'bg-neutral-950/70 border-neutral-800 text-neutral-400 hover:text-neutral-200 hover:border-neutral-700'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold font-mono">Scholar Log Preview</span>
                  {mode === 'scholar_logs' && <Check className="w-3.5 h-3.5 text-purple-400" />}
                </div>
                <p className="text-[11px] text-neutral-400 mt-1 font-sans">
                  Test DTR layout populated with an existing scholar&apos;s recorded duty logs.
                </p>
              </button>
            </div>
          </div>

          {/* 2. Month & Profile Configuration */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-2xl bg-neutral-950/70 border border-neutral-800">
            <div>
              <label className="block text-xs font-mono text-neutral-300 font-semibold mb-1.5 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-emerald-400" />
                Target Month &amp; Year
              </label>
              <input
                type="month"
                value={yearMonth}
                onChange={(e) => setYearMonth(e.target.value)}
                className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-3 py-2 text-xs text-neutral-100 font-mono focus:outline-none focus:border-cyan-400"
              />
            </div>

            <div>
              <label className="block text-xs font-mono text-neutral-300 font-semibold mb-1.5 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-cyan-400" />
                Header Profile Source
              </label>
              <div className="flex gap-2">
                {mode !== 'scholar_logs' && (
                  <button
                    type="button"
                    onClick={() => setProfileSource('placeholder')}
                    className={`flex-1 py-2 px-2.5 rounded-xl text-xs font-mono border cursor-pointer transition-colors ${
                      profileSource === 'placeholder'
                        ? 'bg-cyan-600/20 border-cyan-500 text-cyan-200 font-bold'
                        : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:text-white'
                    }`}
                  >
                    Test Placeholder
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setProfileSource('scholar')}
                  disabled={scholars.length === 0}
                  className={`flex-1 py-2 px-2.5 rounded-xl text-xs font-mono border cursor-pointer transition-colors disabled:opacity-40 ${
                    profileSource === 'scholar' || mode === 'scholar_logs'
                      ? 'bg-emerald-600/20 border-emerald-500 text-emerald-200 font-bold'
                      : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:text-white'
                  }`}
                >
                  Roster Scholar
                </button>
              </div>
            </div>

            {profileSource === 'scholar' || mode === 'scholar_logs' ? (
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-mono text-neutral-400 mb-1">
                  Select Scholar / Volunteer / Intern Profile
                </label>
                <select
                  value={selectedScholarId}
                  onChange={(e) => setSelectedScholarId(e.target.value)}
                  className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-3 py-2 text-xs text-neutral-100 font-mono focus:outline-none focus:border-emerald-400 cursor-pointer"
                >
                  {scholars.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.studentId}) — {s.affiliationType || 'Scholar'}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <>
                <div>
                  <label className="block text-[11px] font-mono text-neutral-400 mb-1">
                    Placeholder Scholar Name
                  </label>
                  <input
                    type="text"
                    value={placeholderName}
                    onChange={(e) => setPlaceholderName(e.target.value)}
                    className="w-full bg-neutral-900 border border-neutral-800 rounded-xl px-3 py-1.5 text-xs text-neutral-100 font-sans focus:outline-none focus:border-cyan-400"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-mono text-neutral-400 mb-1">
                      Placeholder ID No.
                    </label>
                    <input
                      type="text"
                      value={placeholderStudentId}
                      onChange={(e) => setPlaceholderStudentId(e.target.value)}
                      className="w-full bg-neutral-900 border border-neutral-800 rounded-xl px-3 py-1.5 text-xs text-neutral-100 font-mono focus:outline-none focus:border-cyan-400"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-mono text-neutral-400 mb-1">
                      Goal (Hours)
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={placeholderGoalHours}
                      onChange={(e) => setPlaceholderGoalHours(Number(e.target.value) || 50)}
                      className="w-full bg-neutral-900 border border-neutral-800 rounded-xl px-3 py-1.5 text-xs text-neutral-100 font-mono focus:outline-none focus:border-cyan-400"
                    />
                  </div>
                </div>
                <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-mono text-neutral-400 mb-1">
                      Placeholder Academic Program
                    </label>
                    <input
                      type="text"
                      value={placeholderProgram}
                      onChange={(e) => setPlaceholderProgram(e.target.value)}
                      className="w-full bg-neutral-900 border border-neutral-800 rounded-xl px-3 py-1.5 text-xs text-neutral-100 font-sans focus:outline-none focus:border-cyan-400"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-mono text-neutral-400 mb-1">
                      Student Role / Classification
                    </label>
                    <select
                      value={placeholderAffiliation}
                      onChange={(e) => setPlaceholderAffiliation(e.target.value as AffiliationType)}
                      className="w-full bg-neutral-900 border border-neutral-800 rounded-xl px-3 py-1.5 text-xs text-neutral-100 font-mono focus:outline-none focus:border-cyan-400 cursor-pointer"
                    >
                      <option value="Scholar">Scholar</option>
                      <option value="Volunteer">Volunteer</option>
                      <option value="Intern">Intern</option>
                      <option value="Both">Both (Scholar &amp; Volunteer)</option>
                    </select>
                  </div>
                </div>
              </>
            )}

            {/* Toggle Options */}
            <div className="sm:col-span-2 pt-2 border-t border-neutral-800/80 flex flex-wrap gap-4 text-xs font-mono">
              <label className="flex items-center gap-2 cursor-pointer text-neutral-300">
                <input
                  type="checkbox"
                  checked={includeTestWatermark}
                  onChange={(e) => setIncludeTestWatermark(e.target.checked)}
                  className="rounded border-neutral-700 bg-neutral-900 text-amber-500 focus:ring-amber-500"
                />
                <span>Include &ldquo;TEST TEMPLATE&rdquo; Watermark &amp; Badge</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer text-neutral-300">
                <input
                  type="checkbox"
                  checked={includeLunchColumn}
                  onChange={(e) => setIncludeLunchColumn(e.target.checked)}
                  className="rounded border-neutral-700 bg-neutral-900 text-emerald-500 focus:ring-emerald-500"
                />
                <span>Show Lunch Deduction Column (12PM–1PM)</span>
              </label>

              {mode !== 'blank' && (
                <label className="flex items-center gap-2 cursor-pointer text-neutral-300">
                  <input
                    type="checkbox"
                    checked={onlyRecordedDays}
                    onChange={(e) => setOnlyRecordedDays(e.target.checked)}
                    className="rounded border-neutral-700 bg-neutral-900 text-cyan-500 focus:ring-cyan-500"
                  />
                  <span>Only Recorded Duty Days (Compact)</span>
                </label>
              )}
            </div>
          </div>

          {/* 3. Live Template Structure Preview */}
          <div className="rounded-2xl bg-neutral-950/80 border border-neutral-800 overflow-hidden">
            <div className="px-4 py-2.5 bg-neutral-900/90 border-b border-neutral-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-mono text-neutral-200 font-semibold">
                <FileCheck2 className="w-4 h-4 text-emerald-400" />
                <span>
                  Live DTR Preview ({previewData.monthLabel} •{' '}
                  {previewData.compactRecordedOnly
                    ? `${previewData.rows.length} Recorded Day${previewData.rows.length === 1 ? '' : 's'}`
                    : `${previewData.daysInMonth} Days`}
                  )
                </span>
              </div>
              <div className="flex items-center gap-3 text-[11px] font-mono">
                <span className="text-neutral-400">
                  Active Days: <strong className="text-neutral-100">{mode === 'blank' ? 'Blank' : previewData.totalRenderedDays}</strong>
                </span>
                <span className="text-emerald-400 font-bold">
                  Net Total: {previewData.totalNetHoursDisplay}
                </span>
              </div>
            </div>

            <div className="overflow-x-auto max-h-52 overflow-y-auto">
              <table className="w-full text-left border-collapse text-[11px] font-mono">
                <thead className="sticky top-0 bg-neutral-900 text-neutral-400 border-b border-neutral-800">
                  <tr>
                    <th className="py-2 px-2.5">{previewData.compactRecordedOnly ? 'Date' : 'Day'}</th>
                    <th className="py-2 px-2">Weekday</th>
                    <th className="py-2 px-2">AM In</th>
                    <th className="py-2 px-2">AM Out</th>
                    <th className="py-2 px-2">PM In</th>
                    <th className="py-2 px-2">PM Out</th>
                    {includeLunchColumn && <th className="py-2 px-2">Lunch</th>}
                    <th className="py-2 px-2">Net</th>
                    <th className="py-2 px-2.5">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-800/60">
                  {previewData.rows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={includeLunchColumn ? 9 : 8}
                        className="py-4 px-3 text-center text-neutral-500 italic"
                      >
                        No recorded duty logs found for {previewData.monthLabel}. Switch month or uncheck Compact mode to view blank days.
                      </td>
                    </tr>
                  ) : (
                    previewData.rows.slice(0, 10).map((row) => (
                      <tr
                        key={row.dateStr}
                        className={row.isWeekend ? 'bg-neutral-900/50 text-neutral-500' : 'text-neutral-200'}
                      >
                        <td className="py-1.5 px-2.5 font-bold">
                          {previewData.compactRecordedOnly ? row.dateLabel || row.dateStr : String(row.day).padStart(2, '0')}
                        </td>
                        <td className="py-1.5 px-2">{row.weekday}</td>
                        <td className="py-1.5 px-2 text-emerald-300">{row.amIn || '—'}</td>
                        <td className="py-1.5 px-2 text-sky-300">{row.amOut || '—'}</td>
                        <td className="py-1.5 px-2 text-emerald-300">{row.pmIn || '—'}</td>
                        <td className="py-1.5 px-2 text-sky-300">{row.pmOut || '—'}</td>
                        {includeLunchColumn && (
                          <td className="py-1.5 px-2 text-amber-400">
                            {row.lunchDeductedMins > 0 ? `${row.lunchDeductedMins}m` : '—'}
                          </td>
                        )}
                        <td className="py-1.5 px-2 font-bold text-emerald-400">
                          {row.netDisplay || '—'}
                        </td>
                        <td className="py-1.5 px-2.5 text-neutral-400 truncate max-w-[140px]">
                          {row.remarks || '—'}
                        </td>
                      </tr>
                    ))
                  )}
                  {previewData.rows.length > 10 && (
                    <tr>
                      <td
                        colSpan={includeLunchColumn ? 9 : 8}
                        className="py-2 px-3 text-center text-neutral-500 italic bg-neutral-950/60"
                      >
                        ... plus {previewData.rows.length - 10} more day{previewData.rows.length - 10 === 1 ? '' : 's'} and official certification &amp; signatory blocks in exported file
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Signatory Notice */}
          <div className="p-3 rounded-xl bg-neutral-950/60 border border-neutral-800/80 text-[11px] font-mono text-neutral-400 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              Includes institutional OSC header, 8:00 AM duty start &amp; 12PM–1PM lunch break policy verification, and configured signatory blocks (Student and Office Lead).
            </span>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-neutral-800 bg-neutral-950/80 flex flex-wrap items-center justify-between gap-3 shrink-0 font-mono text-xs">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 transition-colors cursor-pointer"
          >
            Close
          </button>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleExportCSV}
              className="px-4 py-2.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-cyan-300 hover:text-white border border-cyan-500/40 font-semibold flex items-center gap-2 transition-all cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 text-cyan-400" />
              <span>Export DTR Template (CSV)</span>
            </button>

            <button
              type="button"
              onClick={handleExportPDF}
              disabled={isExportingPdf}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-2 transition-all cursor-pointer shadow-lg shadow-emerald-950/60 disabled:opacity-60"
            >
              <FileText className="w-4 h-4" />
              <span>{isExportingPdf ? 'Exporting PDF...' : 'Export DTR Test Template (PDF)'}</span>
            </button>
          </div>
        </div>
      </RunningNeonCard>

      <ExportDetailsModal
        isOpen={pendingExportFormat !== null}
        fileLabel={
          pendingExportFormat === 'csv'
            ? `DTR Test Template CSV — ${previewData.monthLabel}`
            : `DTR Test Template PDF — ${previewData.monthLabel}`
        }
        isExporting={isExportingPdf}
        onConfirm={handleConfirmExport}
        onClose={() => setPendingExportFormat(null)}
      />
    </div>
  );
};

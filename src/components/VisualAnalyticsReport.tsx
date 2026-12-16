import React, { useState, useMemo, useEffect } from 'react';
import {
  BarChart3,
  TrendingUp,
  Clock,
  Award,
  Users,
  Target,
  Layers,
  ArrowUpRight,
  Filter,
  CheckCircle2,
  PieChart as PieChartIcon,
  Printer,
  ChevronDown,
  ShieldCheck,
  RefreshCw,
  Zap,
  Archive,
  FileText,
  FileSpreadsheet,
  X,
} from 'lucide-react';
import { RunningNeonCard } from './RunningNeonCard';
import { ExportDetailsModal } from './ExportDetailsModal';
import { Scholar, AttendanceLog, ScholarDutySummary, ExportMetadata } from '../types';
import {
  attendanceService,
  formatLocalDateString,
  parseTimeToDate,
  parseTimeToMinutes,
} from '../services/attendanceService';
import { adminAuthService } from '../services/adminAuthService';
import { adminLogService } from '../services/adminLogService';
import { exportStatsService } from '../services/exportStatsService';
import { pdfReportService, VisualAnalyticsPDFPayload } from '../services/pdfReportService';
import { settingsService } from '../services/settingsService';
import { maskStudentId } from '../utils/privacyHelper';

interface VisualAnalyticsReportProps {
  scholars: Scholar[];
  logs: AttendanceLog[];
  privacyShield?: boolean;
  readOnly?: boolean;
}

type PeriodFilter = '7days' | '14days' | '30days' | 'this-month' | 'semester' | 'all';
type AffiliationFilter = 'all' | 'Scholar' | 'Volunteer' | 'Intern' | 'Both';

function extractHourFromRecord(
  dateStr: string | undefined,
  timeStr: string | undefined,
  fallbackTimestamp?: string
): number | null {
  if (timeStr && timeStr !== '—' && timeStr !== '-') {
    if (dateStr) {
      const parsed = parseTimeToDate(dateStr, timeStr);
      if (parsed && !Number.isNaN(parsed.getTime())) {
        return parsed.getHours();
      }
    }
    const mins = parseTimeToMinutes(timeStr);
    if (mins !== null) {
      return Math.floor(mins / 60) % 24;
    }
  }
  if (fallbackTimestamp) {
    const mins = parseTimeToMinutes(fallbackTimestamp);
    if (mins !== null) {
      return Math.floor(mins / 60) % 24;
    }
    const d = new Date(fallbackTimestamp);
    if (!Number.isNaN(d.getTime())) {
      return d.getHours();
    }
  }
  return null;
}

export const VisualAnalyticsReport: React.FC<VisualAnalyticsReportProps> = ({
  scholars,
  logs,
  privacyShield = false,
  readOnly = false,
}) => {
  const isMaster = adminAuthService.isMasterAdmin();
  const isViewOnly = Boolean(readOnly) || adminAuthService.isViewOnly();
  const canExportAnalytics = isMaster && !isViewOnly;
  const [period, setPeriod] = useState<PeriodFilter>('30days');
  const [affiliationFilter, setAffiliationFilter] = useState<AffiliationFilter>('all');
  const [includeArchivedHours, setIncludeArchivedHours] = useState<boolean>(true);
  const [hoveredProgramIndex, setHoveredProgramIndex] = useState<number | null>(null);
  const [hoveredHourIndex, setHoveredHourIndex] = useState<number | null>(null);
  const [pendingExport, setPendingExport] = useState<{
    type: 'analytics-pdf' | 'analytics-csv';
    label: string;
  } | null>(null);
  const [isExportingAnalytics, setIsExportingAnalytics] = useState<boolean>(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [allSystemLogs, setAllSystemLogs] = useState<AttendanceLog[]>(() =>
    attendanceService.getLogs()
  );

  // Subscribe to full unfiltered attendance logs (active + archived across all dates)
  useEffect(() => {
    const unsub = attendanceService.subscribe((updatedLogs) => {
      setAllSystemLogs(updatedLogs);
    });
    return () => unsub();
  }, []);

  const effectiveLogs = allSystemLogs.length > 0 ? allSystemLogs : logs;

  // System settings
  const systemSettings = settingsService.getSettings();
  const defaultGoalHours = systemSettings.defaultGoalHours || 50;

  // Compute date range based on selected period
  const { startDate, endDate } = useMemo(() => {
    const end = new Date();
    const start = new Date();

    if (period === '7days') {
      start.setDate(end.getDate() - 6);
    } else if (period === '14days') {
      start.setDate(end.getDate() - 13);
    } else if (period === '30days') {
      start.setDate(end.getDate() - 29);
    } else if (period === 'this-month') {
      start.setDate(1);
    } else if (period === 'semester') {
      // Semester: last 120 days
      start.setDate(end.getDate() - 119);
    } else {
      // All Time: start from earliest available log date
      const visibleLogs = includeArchivedHours
        ? effectiveLogs
        : effectiveLogs.filter((l) => !l.isArchived);
      let minDateStr = '';
      for (const l of visibleLogs) {
        if (l.date && (!minDateStr || l.date < minDateStr)) {
          minDateStr = l.date;
        }
      }
      if (minDateStr) {
        const parsed = new Date(`${minDateStr}T00:00:00`);
        if (!Number.isNaN(parsed.getTime()) && parsed <= end) {
          start.setTime(parsed.getTime());
        } else {
          start.setDate(end.getDate() - 29);
        }
      } else {
        start.setDate(end.getDate() - 29);
      }
    }

    start.setHours(0, 0, 0, 0);
    end.setHours(23, 59, 59, 999);

    return { startDate: start, endDate: end };
  }, [period, effectiveLogs, includeArchivedHours]);

  const startStr = useMemo(() => formatLocalDateString(startDate), [startDate]);
  const endStr = useMemo(() => formatLocalDateString(endDate), [endDate]);

  // Include active scholars plus any archived scholars who have duty logs in the period when archived hours are included
  const activeScholars = useMemo(() => {
    const idsWithLogsInWindow = new Set<string>();
    if (includeArchivedHours) {
      effectiveLogs.forEach((log) => {
        if (period === 'all') {
          idsWithLogsInWindow.add(log.scholarId);
        } else if (period === 'this-month') {
          if (log.date.startsWith(endStr.substring(0, 7))) {
            idsWithLogsInWindow.add(log.scholarId);
          }
        } else if (log.date >= startStr && log.date <= endStr) {
          idsWithLogsInWindow.add(log.scholarId);
        }
      });
    }
    return scholars.filter(
      (s) => !s.hidden && (!s.archived || (includeArchivedHours && idsWithLogsInWindow.has(s.id)))
    );
  }, [scholars, effectiveLogs, includeArchivedHours, period, startStr, endStr]);

  const filteredScholars = useMemo(() => {
    if (affiliationFilter === 'all') return activeScholars;
    return activeScholars.filter((s) => (s.affiliationType || 'Scholar') === affiliationFilter);
  }, [activeScholars, affiliationFilter]);

  // 1. Compute Scholar Duty Summaries for the selected period (including archived hours when enabled)
  const scholarSummaries: ScholarDutySummary[] = useMemo(() => {
    const periodArg =
      period === 'all' ? 'all' : period === 'this-month' ? 'this-month' : 'custom';

    return attendanceService.getDutyHoursSummary(
      filteredScholars,
      periodArg,
      startStr,
      endStr,
      includeArchivedHours
    );
  }, [filteredScholars, effectiveLogs, period, startStr, endStr, includeArchivedHours]);

  // 2. High-Level KPI Aggregations
  const totalNetMinutes = useMemo(() => {
    return scholarSummaries.reduce((acc, s) => acc + s.totalMinutes, 0);
  }, [scholarSummaries]);

  const archivedOnlyMinutes = useMemo(() => {
    if (!includeArchivedHours) return 0;
    const periodArg =
      period === 'all' ? 'all' : period === 'this-month' ? 'this-month' : 'custom';
    const activeOnlySummaries = attendanceService.getDutyHoursSummary(
      filteredScholars,
      periodArg,
      startStr,
      endStr,
      false
    );
    const activeOnlyMinutes = activeOnlySummaries.reduce((acc, s) => acc + s.totalMinutes, 0);
    return Math.max(0, totalNetMinutes - activeOnlyMinutes);
  }, [includeArchivedHours, filteredScholars, effectiveLogs, period, startStr, endStr, totalNetMinutes]);

  const totalNetHours = Math.floor(totalNetMinutes / 60);
  const totalNetRemainingMins = totalNetMinutes % 60;
  const totalNetDecimalHours = Number((totalNetMinutes / 60).toFixed(1));

  const totalCompletedShifts = useMemo(() => {
    return scholarSummaries.reduce((acc, s) => acc + s.completedShiftsCount, 0);
  }, [scholarSummaries]);

  const totalLunchMinutesDeducted = useMemo(() => {
    return scholarSummaries.reduce((acc, s) => acc + (s.totalLunchDeductedMinutes || 0), 0);
  }, [scholarSummaries]);

  const clearedScholarsCount = useMemo(() => {
    return scholarSummaries.filter(
      (s) => s.totalMinutes >= (s.targetDutyHours || defaultGoalHours) * 60
    ).length;
  }, [scholarSummaries, defaultGoalHours]);

  const completionRate = useMemo(() => {
    if (scholarSummaries.length === 0) return 0;
    return Math.round((clearedScholarsCount / scholarSummaries.length) * 100);
  }, [clearedScholarsCount, scholarSummaries.length]);

  const avgMinutesPerScholar = useMemo(() => {
    if (scholarSummaries.length === 0) return 0;
    return Math.round(totalNetMinutes / scholarSummaries.length);
  }, [totalNetMinutes, scholarSummaries.length]);

  // 3. Goal Accomplishment Tier Distribution (Donut & Milestones)
  const goalTiers = useMemo(() => {
    const tiers = {
      cleared: { label: 'Cleared (100%+)', min: 100, max: Infinity, count: 0, color: '#10b981', fill: 'bg-emerald-500' },
      near: { label: 'Near Goal (75%–99%)', min: 75, max: 99.99, count: 0, color: '#06b6d4', fill: 'bg-cyan-500' },
      steady: { label: 'On Track (50%–74%)', min: 50, max: 74.99, count: 0, color: '#3b82f6', fill: 'bg-blue-500' },
      developing: { label: 'Developing (25%–49%)', min: 25, max: 49.99, count: 0, color: '#f59e0b', fill: 'bg-amber-500' },
      starter: { label: 'Getting Started (<25%)', min: 0, max: 24.99, count: 0, color: '#64748b', fill: 'bg-slate-500' },
    };

    scholarSummaries.forEach((s) => {
      const targetHours = s.targetDutyHours || defaultGoalHours;
      const pct = (s.totalMinutes / (targetHours * 60)) * 100;

      if (pct >= 100) tiers.cleared.count++;
      else if (pct >= 75) tiers.near.count++;
      else if (pct >= 50) tiers.steady.count++;
      else if (pct >= 25) tiers.developing.count++;
      else tiers.starter.count++;
    });

    const total = scholarSummaries.length || 1;
    return Object.entries(tiers).map(([key, t]) => ({
      key,
      ...t,
      percentage: Math.round((t.count / total) * 100),
    }));
  }, [scholarSummaries, defaultGoalHours]);

  // 5. Duty Hours by Academic Course / Program
  const programData = useMemo(() => {
    const map = new Map<
      string,
      { program: string; totalMinutes: number; scholarCount: number }
    >();

    scholarSummaries.forEach((s) => {
      const prog = (s.program || 'General Duty').trim();
      const existing = map.get(prog) || { program: prog, totalMinutes: 0, scholarCount: 0 };
      existing.totalMinutes += s.totalMinutes;
      existing.scholarCount += 1;
      map.set(prog, existing);
    });

    const list = Array.from(map.values())
      .map((p) => {
        const hours = Number((p.totalMinutes / 60).toFixed(1));
        const avgHours = p.scholarCount > 0 ? Number((hours / p.scholarCount).toFixed(1)) : 0;
        return {
          ...p,
          hours,
          avgHours,
        };
      })
      .sort((a, b) => b.totalMinutes - a.totalMinutes);

    const maxProgHours = Math.max(...list.map((p) => p.hours), 1);
    return list.map((p) => ({
      ...p,
      relativeWidthPct: Math.round((p.hours / maxProgHours) * 100),
      shareOfTotalPct: totalNetMinutes > 0 ? Math.round((p.totalMinutes / totalNetMinutes) * 100) : 0,
    }));
  }, [scholarSummaries, totalNetMinutes]);

  // All-time cohort (all non-hidden scholars matching affiliation filter, including archived scholars with logs)
  const allTimeLeaderboardCohort = useMemo(() => {
    const scholarsWithAnyLogs = new Set(effectiveLogs.map((l) => l.scholarId));
    return scholars.filter((s) => {
      if (s.hidden) return false;
      if (s.archived && !scholarsWithAnyLogs.has(s.id)) return false;
      if (affiliationFilter !== 'all' && (s.affiliationType || 'Scholar') !== affiliationFilter) {
        return false;
      }
      return true;
    });
  }, [scholars, effectiveLogs, affiliationFilter]);

  // All-time summaries across all active + archived duty records in the system
  const allTimeRawSummaries = useMemo(() => {
    return attendanceService.getDutyHoursSummary(
      allTimeLeaderboardCohort,
      'all',
      undefined,
      undefined,
      true
    );
  }, [allTimeLeaderboardCohort, effectiveLogs]);

  // 5. All-Time Peak Time-Out Hours Distribution (from completed Time-In / Time-Out records)
  const hourlyTimeOutReport = useMemo(() => {
    const timeOutCounts = new Array<number>(24).fill(0);
    const timeInCounts = new Array<number>(24).fill(0);
    const seenSessionLogIds = new Set<string>();

    // Primary source: every completed duty session (same authoritative source as Leaderboard & Duty Reports)
    allTimeRawSummaries.forEach((summary) => {
      summary.sessions.forEach((sess) => {
        if (sess.logId) seenSessionLogIds.add(sess.logId);

        const inHour = extractHourFromRecord(sess.date, sess.timeIn);
        if (inHour !== null && inHour >= 0 && inHour < 24) {
          timeInCounts[inHour] += 1;
        }

        if (sess.timeOut && sess.timeOut !== '—' && sess.timeOut !== '-') {
          const outHour = extractHourFromRecord(sess.date, sess.timeOut);
          if (outHour !== null && outHour >= 0 && outHour < 24) {
            timeOutCounts[outHour] += 1;
          }
        }
      });
    });

    // Secondary pass over raw system logs for open TIME IN entries or any standalone TIME OUT logs
    const cohortIds = new Set(allTimeLeaderboardCohort.map((s) => s.id));
    effectiveLogs.forEach((log) => {
      if (!cohortIds.has(log.scholarId)) return;

      const hasExplicitPair =
        log.action === 'TIME IN' &&
        Boolean(
          log.timeIn &&
            log.timeOut &&
            log.timeIn !== '—' &&
            log.timeOut !== '—' &&
            log.timeIn !== log.timeOut
        );

      if (seenSessionLogIds.has(log.id)) return;

      if (log.action === 'TIME IN' && !hasExplicitPair) {
        const inHour = extractHourFromRecord(
          log.date,
          log.timeIn || log.timeDisplay,
          log.timestamp
        );
        if (inHour !== null && inHour >= 0 && inHour < 24) {
          timeInCounts[inHour] += 1;
        }
      } else if (log.action === 'TIME OUT' || hasExplicitPair) {
        const inStr = log.timeIn || '';
        const outStr = log.timeOut || log.timeDisplay || '';
        const inHour = inStr ? extractHourFromRecord(log.date, inStr, log.timestamp) : null;
        if (inHour !== null && inHour >= 0 && inHour < 24) {
          timeInCounts[inHour] += 1;
        }
        const outHour = extractHourFromRecord(log.date, outStr, log.timestamp);
        if (outHour !== null && outHour >= 0 && outHour < 24) {
          timeOutCounts[outHour] += 1;
        }
      }
    });

    // Cover standard 7 AM - 8 PM window, expanding automatically if any Time-Out occurred earlier/later
    let minHour = 7;
    let maxHour = 20;
    for (let h = 0; h < 24; h++) {
      if (timeOutCounts[h] > 0) {
        if (h < minHour) minHour = h;
        if (h > maxHour) maxHour = h;
      }
    }

    const hours = Array.from({ length: maxHour - minHour + 1 }, (_, i) => i + minHour);
    const totalTimeOuts = timeOutCounts.reduce((sum, c) => sum + c, 0);
    const totalTimeIns = timeInCounts.reduce((sum, c) => sum + c, 0);

    const buckets = hours.map((hour) => {
      const timeOutCount = timeOutCounts[hour] || 0;
      const timeInCount = timeInCounts[hour] || 0;
      return {
        hour,
        label:
          hour === 0
            ? '12 AM'
            : hour === 12
            ? '12 PM'
            : hour > 12
            ? `${hour - 12} PM`
            : `${hour} AM`,
        timeOutCount,
        timeInCount,
        isLunchBreak: hour === 12,
      };
    });

    const maxTimeOuts = Math.max(...buckets.map((b) => b.timeOutCount), 0);
    const enriched = buckets.map((b) => ({
      ...b,
      isPeak: maxTimeOuts > 0 && b.timeOutCount === maxTimeOuts,
      sharePct: totalTimeOuts > 0 ? Math.round((b.timeOutCount / totalTimeOuts) * 100) : 0,
      relativeHeightPct:
        maxTimeOuts > 0 ? Math.min(100, Math.round((b.timeOutCount / maxTimeOuts) * 100)) : 0,
    }));

    const peakHours = enriched.filter((b) => b.isPeak);
    const rangeStartLabel = enriched[0]?.label || '7 AM';
    const rangeEndLabel = enriched[enriched.length - 1]?.label || '8 PM';

    return {
      buckets: enriched,
      totalTimeOuts,
      totalTimeIns,
      maxTimeOuts,
      peakHours,
      rangeLabel: `${rangeStartLabel} – ${rangeEndLabel}`,
    };
  }, [allTimeRawSummaries, allTimeLeaderboardCohort, effectiveLogs]);

  // 6. Top 5 Contributors Leaderboard (Highest cumulative duty hours from the start, active + archived)
  const allTimeSummaries = useMemo(() => {
    return allTimeRawSummaries
      .filter((s) => s.totalMinutes > 0)
      .sort((a, b) => b.totalMinutes - a.totalMinutes);
  }, [allTimeRawSummaries]);

  const topScholars = useMemo(() => {
    return allTimeSummaries.slice(0, 5);
  }, [allTimeSummaries]);

  // Print Report Handler
  const handlePrint = () => {
    if (isViewOnly) return;
    window.print();
  };

  const getScopeLabels = () => {
    const periodMap: Record<PeriodFilter, string> = {
      '7days': 'Past 7 Days',
      '14days': 'Past 14 Days',
      '30days': 'Past 30 Days',
      'this-month': 'This Month',
      semester: 'Semester (120 Days)',
      all: 'All Time',
    };
    const affiliationMap: Record<AffiliationFilter, string> = {
      all: 'All Roles',
      Scholar: 'Scholars',
      Volunteer: 'Volunteers',
      Intern: 'Interns',
      Both: 'Scholar & Volunteer',
    };
    return {
      periodLabel: periodMap[period],
      affiliationLabel: affiliationMap[affiliationFilter],
    };
  };

  const buildAnalyticsExportPayload = (): VisualAnalyticsPDFPayload => {
    const { periodLabel, affiliationLabel } = getScopeLabels();
    const archivedHoursDisplay =
      includeArchivedHours && archivedOnlyMinutes > 0
        ? `${Math.floor(archivedOnlyMinutes / 60)}h ${archivedOnlyMinutes % 60}m`
        : undefined;

    const peakHoursLabel =
      hourlyTimeOutReport.peakHours.length > 0
        ? `${hourlyTimeOutReport.peakHours.map((p) => p.label).join(' & ')} (${hourlyTimeOutReport.maxTimeOuts})`
        : 'No Time-Out records yet';

    return {
      periodLabel,
      affiliationLabel,
      includeArchivedHours,
      defaultGoalHours,
      privacyShield,
      kpis: {
        totalNetHoursDisplay: `${totalNetHours}h ${totalNetRemainingMins}m`,
        totalNetDecimalHours,
        archivedHoursDisplay,
        totalCompletedShifts,
        clearedScholarsCount,
        totalCohortCount: scholarSummaries.length,
        completionRatePct: completionRate,
        avgHoursPerScholar: Number((avgMinutesPerScholar / 60).toFixed(1)),
        lunchExcludedHours: Number((totalLunchMinutesDeducted / 60).toFixed(1)),
      },
      goalTiers: goalTiers.map((t) => ({
        key: t.key,
        label: t.label,
        count: t.count,
        percentage: t.percentage,
        colorHex: t.color,
      })),
      programData: programData.map((p) => ({
        program: p.program,
        scholarCount: p.scholarCount,
        hours: p.hours,
        avgHours: p.avgHours,
        shareOfTotalPct: p.shareOfTotalPct,
        relativeWidthPct: p.relativeWidthPct,
      })),
      hourlyTimeOutReport: {
        rangeLabel: hourlyTimeOutReport.rangeLabel,
        totalTimeOuts: hourlyTimeOutReport.totalTimeOuts,
        totalTimeIns: hourlyTimeOutReport.totalTimeIns,
        maxTimeOuts: hourlyTimeOutReport.maxTimeOuts,
        peakHoursLabel,
        buckets: hourlyTimeOutReport.buckets.map((b) => ({
          hour: b.hour,
          label: b.label,
          timeOutCount: b.timeOutCount,
          timeInCount: b.timeInCount,
          isPeak: b.isPeak,
          sharePct: b.sharePct,
          relativeHeightPct: b.relativeHeightPct,
        })),
      },
      topScholars,
      allTimeEvaluationBaseCount: allTimeSummaries.length,
      scholarSummaries,
    };
  };

  const handleConfirmAnalyticsExport = async (exportMeta: ExportMetadata) => {
    if (!pendingExport || !canExportAnalytics) return;
    setIsExportingAnalytics(true);
    try {
      const payload = buildAnalyticsExportPayload();
      const scopeDescription = `${payload.periodLabel} • ${payload.affiliationLabel} • ${
        payload.includeArchivedHours ? 'Incl. Archived' : 'Active Only'
      }`;

      if (pendingExport.type === 'analytics-pdf') {
        pdfReportService.generateVisualAnalyticsPDF(payload, exportMeta);
        await exportStatsService.recordExport({
          exportType: 'VISUAL_ANALYTICS_PDF',
          exportTitle: 'Overall Visual Analytics Report (PDF)',
          shiftsCount: payload.kpis.totalCompletedShifts,
          recordsCount: payload.scholarSummaries.length,
          scholarsCount: payload.scholarSummaries.length,
          scopeDescription,
          exportedBy: exportMeta.exportedBy,
          office: exportMeta.office,
          exportedAtDisplay: exportMeta.exportedAt,
        });
        adminLogService.recordLog(
          'REPORT_EXPORTED',
          'Exported Overall Visual Analytics Report (PDF)',
          `Superadmin export (${scopeDescription}) by ${exportMeta.exportedBy} (${exportMeta.office}) at ${exportMeta.exportedAt}.`,
          'SUCCESS'
        );
        setExportNotice(`Exported Overall Visual Analytics PDF (${scopeDescription}).`);
      } else {
        pdfReportService.exportVisualAnalyticsCSV(payload, exportMeta);
        await exportStatsService.recordExport({
          exportType: 'VISUAL_ANALYTICS_CSV',
          exportTitle: 'Overall Visual Analytics Report (CSV)',
          shiftsCount: payload.kpis.totalCompletedShifts,
          recordsCount: payload.scholarSummaries.length,
          scholarsCount: payload.scholarSummaries.length,
          scopeDescription,
          exportedBy: exportMeta.exportedBy,
          office: exportMeta.office,
          exportedAtDisplay: exportMeta.exportedAt,
        });
        adminLogService.recordLog(
          'REPORT_EXPORTED',
          'Exported Overall Visual Analytics Report (CSV)',
          `Superadmin CSV export (${scopeDescription}) by ${exportMeta.exportedBy} (${exportMeta.office}) at ${exportMeta.exportedAt}.`,
          'SUCCESS'
        );
        setExportNotice(`Exported Overall Visual Analytics CSV (${scopeDescription}).`);
      }

      setPendingExport(null);
      setTimeout(() => setExportNotice(null), 5000);
    } finally {
      setIsExportingAnalytics(false);
    }
  };

  return (
    <div className="space-y-[var(--zoom-section-gap)]">
      {/* Visual Analytics Controls & Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-4 rounded-2xl bg-neutral-900 border border-neutral-800">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="p-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 shrink-0">
              <BarChart3 className="w-4 h-4" />
            </span>
            <h2 className="text-sm font-bold text-white font-mono uppercase tracking-wide">
              Duty Hours Visual Analytics &amp; Graph Reports
            </h2>
          </div>
          <p className="text-xs text-neutral-400 mt-1 font-mono">
            High-density graphical breakdown • Clearance cohorts, program workloads, peak time-out hours &amp; top contributors
          </p>
        </div>

        {/* Period & Affiliation Segmented Controls */}
        <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
          {/* Period selector */}
          <div className="flex items-center flex-wrap p-1 rounded-xl bg-neutral-950 border border-neutral-800">
            {(
              [
                { id: '7days', label: '7D' },
                { id: '14days', label: '14D' },
                { id: '30days', label: '30D' },
                { id: 'this-month', label: 'Month' },
                { id: 'semester', label: 'Semester' },
                { id: 'all', label: 'All Time' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPeriod(tab.id)}
                className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                  period === tab.id
                    ? 'bg-emerald-600 text-white font-semibold shadow-sm'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Affiliation filter */}
          <div className="flex items-center p-1 rounded-xl bg-neutral-950 border border-neutral-800">
            {(
              [
                { id: 'all', label: 'All Roles' },
                { id: 'Scholar', label: 'Scholars' },
                { id: 'Volunteer', label: 'Volunteers' },
                { id: 'Intern', label: 'Interns' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setAffiliationFilter(tab.id)}
                className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                  affiliationFilter === tab.id
                    ? 'bg-neutral-800 text-white font-semibold'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Include Archived Hours Toggle (Default ON) */}
          <button
            type="button"
            onClick={() => setIncludeArchivedHours((prev) => !prev)}
            className={`px-2.5 py-1.5 rounded-xl text-xs font-mono transition-colors cursor-pointer flex items-center gap-1.5 ${
              includeArchivedHours
                ? 'bg-amber-600 text-neutral-950 font-bold shadow-sm'
                : 'bg-neutral-950 text-neutral-400 hover:text-amber-300 border border-neutral-800'
            }`}
            title={
              includeArchivedHours
                ? 'Including both active and archived duty hours in Visual Analytics'
                : 'Showing only active duty cycle hours (click to include archived hours)'
            }
          >
            <Archive
              className={`w-3.5 h-3.5 ${includeArchivedHours ? 'text-neutral-950' : 'text-amber-400'}`}
            />
            <span>{includeArchivedHours ? 'Archived: ON' : 'Archived: OFF'}</span>
          </button>

          {/* Superadmin Only: Export Overall Visual Analytics Reports */}
          {canExportAnalytics && (
            <>
              <button
                type="button"
                onClick={() =>
                  setPendingExport({
                    type: 'analytics-pdf',
                    label: `Overall Visual Analytics Report (PDF • ${getScopeLabels().periodLabel})`,
                  })
                }
                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold transition-colors cursor-pointer flex items-center gap-1.5 shadow-sm shadow-emerald-950/50 print:hidden"
                title="Superadmin Only: Export Overall Visual Analytics Report as PDF with charts, leaderboard & cohort table"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Export Analytics (PDF)</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setPendingExport({
                    type: 'analytics-csv',
                    label: `Overall Visual Analytics Report (CSV • ${getScopeLabels().periodLabel})`,
                  })
                }
                className="px-2.5 py-1.5 rounded-xl bg-purple-600/20 hover:bg-purple-600 text-purple-200 hover:text-white border border-purple-500/40 font-semibold transition-colors cursor-pointer flex items-center gap-1.5 print:hidden"
                title="Superadmin Only: Export Overall Visual Analytics data as CSV spreadsheet"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Analytics CSV</span>
              </button>
            </>
          )}

          {/* Print Button */}
          {!isViewOnly && (
            <button
              type="button"
              onClick={handlePrint}
              className="px-3 py-1.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 hover:text-white transition-colors cursor-pointer flex items-center gap-1.5 print:hidden"
              title="Print or Save Visual Analytics as PDF"
            >
              <Printer className="w-3.5 h-3.5 text-emerald-400" />
              <span>Print View</span>
            </button>
          )}
        </div>
      </div>

      {exportNotice && (
        <div className="p-3 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-200 text-xs font-mono flex items-center justify-between gap-2 print:hidden">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{exportNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setExportNotice(null)}
            className="p-1 rounded-lg hover:bg-white/10 text-emerald-300 cursor-pointer"
            aria-label="Dismiss export notice"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* KPI Stat Cards Strip with Running Neon Light Beam */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-[var(--zoom-section-gap)]">
        {/* Total Net Hours */}
        <RunningNeonCard
          variant="emerald"
          borderThickness="1px"
          innerClassName="p-3.5 flex flex-col justify-between"
        >
          <div className="flex items-center justify-between text-neutral-400 text-xs">
            <span className="font-mono">Total Duty Hours</span>
            <Clock className="w-3.5 h-3.5 text-emerald-400" />
          </div>
          <div className="mt-2">
            <div className="text-xl font-bold font-mono text-emerald-400 tabular-nums">
              {totalNetDecimalHours}h
            </div>
            <div className="text-[11px] font-mono text-neutral-400 mt-0.5">
              {totalNetHours}h {totalNetRemainingMins}m rendered
              {includeArchivedHours && archivedOnlyMinutes > 0 && (
                <span className="block text-amber-300/90 mt-0.5">
                  incl. {Math.floor(archivedOnlyMinutes / 60)}h {archivedOnlyMinutes % 60}m archived
                </span>
              )}
            </div>
          </div>
        </RunningNeonCard>

        {/* Completed Shifts */}
        <RunningNeonCard
          variant="cyan"
          borderThickness="1px"
          innerClassName="p-3.5 flex flex-col justify-between"
        >
          <div className="flex items-center justify-between text-neutral-400 text-xs">
            <span className="font-mono">Completed Shifts</span>
            <Layers className="w-3.5 h-3.5 text-cyan-400" />
          </div>
          <div className="mt-2">
            <div className="text-xl font-bold font-mono text-cyan-300 tabular-nums">
              {totalCompletedShifts}
            </div>
            <div className="text-[11px] font-mono text-neutral-400 mt-0.5">
              Verified Time In / Out
            </div>
          </div>
        </RunningNeonCard>

        {/* Clearance Accomplishment */}
        <RunningNeonCard
          variant="amber"
          borderThickness="1px"
          innerClassName="p-3.5 flex flex-col justify-between"
        >
          <div className="flex items-center justify-between text-neutral-400 text-xs">
            <span className="font-mono">Clearance Met</span>
            <Award className="w-3.5 h-3.5 text-amber-400" />
          </div>
          <div className="mt-2">
            <div className="text-xl font-bold font-mono text-amber-300 tabular-nums">
              {clearedScholarsCount}{' '}
              <span className="text-xs font-normal text-neutral-400">/ {scholarSummaries.length}</span>
            </div>
            <div className="text-[11px] font-mono text-emerald-400 mt-0.5">
              {completionRate}% Accomplished
            </div>
          </div>
        </RunningNeonCard>

        {/* Average per Scholar */}
        <RunningNeonCard
          variant="purple"
          borderThickness="1px"
          innerClassName="p-3.5 flex flex-col justify-between"
        >
          <div className="flex items-center justify-between text-neutral-400 text-xs">
            <span className="font-mono">Avg / Scholar</span>
            <Users className="w-3.5 h-3.5 text-purple-400" />
          </div>
          <div className="mt-2">
            <div className="text-xl font-bold font-mono text-purple-300 tabular-nums">
              {Number((avgMinutesPerScholar / 60).toFixed(1))}h
            </div>
            <div className="text-[11px] font-mono text-neutral-400 mt-0.5">
              Target: {defaultGoalHours}h
            </div>
          </div>
        </RunningNeonCard>

        {/* Lunch Auto-Deductions */}
        <RunningNeonCard
          variant="fuchsia"
          borderThickness="1px"
          innerClassName="p-3.5 flex flex-col justify-between"
        >
          <div className="flex items-center justify-between text-neutral-400 text-xs">
            <span className="font-mono">Lunch Excluded</span>
            <TrendingUp className="w-3.5 h-3.5 text-fuchsia-400" />
          </div>
          <div className="mt-2">
            <div className="text-xl font-bold font-mono text-fuchsia-300 tabular-nums">
              {Number((totalLunchMinutesDeducted / 60).toFixed(1))}h
            </div>
            <div className="text-[11px] font-mono text-neutral-400 mt-0.5">
              12–1 PM Policy Active
            </div>
          </div>
        </RunningNeonCard>

        {/* Active Cohort Size */}
        <RunningNeonCard
          variant="indigo"
          borderThickness="1px"
          innerClassName="p-3.5 flex flex-col justify-between"
        >
          <div className="flex items-center justify-between text-neutral-400 text-xs">
            <span className="font-mono">Active Cohort</span>
            <Target className="w-3.5 h-3.5 text-indigo-400" />
          </div>
          <div className="mt-2">
            <div className="text-xl font-bold font-mono text-indigo-300 tabular-nums">
              {filteredScholars.length}
            </div>
            <div className="text-[11px] font-mono text-neutral-400 mt-0.5">
              Assigned to OSC
            </div>
          </div>
        </RunningNeonCard>
      </div>

      {/* 2-Column Split: Clearance Distribution & Program Workload */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* GRAPH 2: Clearance & Target Goal Completion Distribution */}
        <div className="p-5 rounded-3xl bg-neutral-900 border border-neutral-800 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono font-bold uppercase text-white tracking-wider flex items-center gap-1.5">
                <PieChartIcon className="w-4 h-4 text-emerald-400" />
                Clearance &amp; Target Goal Cohort Distribution
              </span>
              <span className="text-xs font-mono text-neutral-400">
                Target: {defaultGoalHours}h
              </span>
            </div>
            <p className="text-xs text-neutral-400 font-mono mt-0.5">
              Breakdown of active scholars by semester duty completion percentage
            </p>

            {/* Visual Donut & Tier Progress Bars */}
            <div className="mt-5 grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
              {/* Donut Chart */}
              <div className="sm:col-span-5 flex flex-col items-center justify-center">
                <div className="relative w-36 h-36">
                  <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
                    {/* Background Circle */}
                    <circle
                      cx="50"
                      cy="50"
                      r="38"
                      fill="transparent"
                      stroke="#262626"
                      strokeWidth="12"
                    />

                    {/* Donut Segments */}
                    {(() => {
                      let accumulatedPct = 0;
                      const circumference = 2 * Math.PI * 38; // ~238.76

                      return goalTiers.map((tier) => {
                        if (tier.percentage <= 0) return null;
                        const strokeDasharray = `${(tier.percentage / 100) * circumference} ${circumference}`;
                        const strokeDashoffset = -((accumulatedPct / 100) * circumference);
                        accumulatedPct += tier.percentage;

                        return (
                          <circle
                            key={tier.key}
                            cx="50"
                            cy="50"
                            r="38"
                            fill="transparent"
                            stroke={tier.color}
                            strokeWidth="12"
                            strokeDasharray={strokeDasharray}
                            strokeDashoffset={strokeDashoffset}
                            className="transition-all duration-300"
                          />
                        );
                      });
                    })()}
                  </svg>

                  {/* Centered Statistic */}
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-2xl font-bold font-mono text-white tabular-nums">
                      {completionRate}%
                    </span>
                    <span className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider">
                      Cleared
                    </span>
                  </div>
                </div>
              </div>

              {/* Tier Breakdown Bars */}
              <div className="sm:col-span-7 space-y-2.5 font-mono text-xs">
                {goalTiers.map((tier) => (
                  <div key={tier.key} className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: tier.color }}
                        />
                        <span className="text-neutral-300">{tier.label}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-neutral-400">
                          {tier.count} {tier.count === 1 ? 'scholar' : 'scholars'}
                        </span>
                        <span className="font-bold text-white tabular-nums w-8 text-right">
                          {tier.percentage}%
                        </span>
                      </div>
                    </div>
                    {/* Progress track */}
                    <div className="w-full h-1.5 bg-neutral-950 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${tier.percentage}%`,
                          backgroundColor: tier.color,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-neutral-800 flex items-center justify-between text-xs font-mono text-neutral-400">
            <span>Total Evaluated: {scholarSummaries.length} Scholars</span>
            <span className="text-emerald-400 font-semibold flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {clearedScholarsCount} Ready for Clearance Sign-off
            </span>
          </div>
        </div>

        {/* GRAPH 3: Hours Rendered by Academic Course / Program */}
        <div className="p-5 rounded-3xl bg-neutral-900 border border-neutral-800 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono font-bold uppercase text-white tracking-wider flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-emerald-400" />
                Workload Distribution by Academic Program
              </span>
              <span className="text-xs font-mono text-neutral-400">
                {programData.length} Programs Active
              </span>
            </div>
            <p className="text-xs text-neutral-400 font-mono mt-0.5">
              Comparative duty hours and scholar engagement across enrolled degree programs
            </p>

            <div className="mt-4 space-y-3 font-mono">
              {programData.length === 0 ? (
                <div className="py-12 text-center text-neutral-500 text-xs">
                  No program data recorded for the selected filter period.
                </div>
              ) : (
                programData.slice(0, 6).map((prog, idx) => {
                  const isHovered = hoveredProgramIndex === idx;
                  return (
                    <div
                      key={prog.program}
                      onMouseEnter={() => setHoveredProgramIndex(idx)}
                      onMouseLeave={() => setHoveredProgramIndex(null)}
                      className={`p-2.5 rounded-xl transition-all cursor-pointer ${
                        isHovered ? 'bg-neutral-800/80' : 'bg-neutral-950/40'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <span className="font-semibold text-neutral-200 truncate max-w-[200px]">
                          {prog.program}
                        </span>
                        <div className="flex items-center gap-3 text-xs">
                          <span className="text-neutral-400">
                            {prog.scholarCount} {prog.scholarCount === 1 ? 'student' : 'students'}
                          </span>
                          <span className="font-bold text-emerald-400 tabular-nums">
                            {prog.hours}h
                          </span>
                          <span className="text-neutral-500 text-[10px]">
                            ({prog.shareOfTotalPct}%)
                          </span>
                        </div>
                      </div>

                      {/* Bar graph */}
                      <div className="w-full h-2 bg-neutral-900 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 rounded-full transition-all duration-300"
                          style={{ width: `${prog.relativeWidthPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-neutral-800 flex items-center justify-between text-xs font-mono text-neutral-400">
            <span>Overall Office Net: {totalNetDecimalHours}h</span>
            <span className="text-neutral-300">
              Avg per Program: {programData.length > 0 ? Number((totalNetDecimalHours / programData.length).toFixed(1)) : 0}h
            </span>
          </div>
        </div>
      </div>

      {/* 2-Column Split: Peak Time-Out Hours (All-Time) & Top Scholars Leaderboard */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Peak Time-Out Hours (All-Time Report) */}
        <div className="p-5 rounded-3xl bg-neutral-900 border border-neutral-800 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-mono font-bold uppercase text-white tracking-wider flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-emerald-400" />
                Peak Time-Out Hours
              </span>
              <span className="text-[11px] font-mono text-emerald-300 bg-emerald-950/50 border border-emerald-500/40 px-2 py-0.5 rounded-md font-semibold">
                All-Time Report
              </span>
            </div>
            <p className="text-xs text-neutral-400 font-mono mt-0.5">
              Which hour has the most Time-Outs from the start ({hourlyTimeOutReport.rangeLabel} • Time-In &amp; Time-Out records)
            </p>

            {/* Histogram bars */}
            <div className="mt-6 flex items-end justify-between gap-1.5 pt-2 border-b border-neutral-800 pb-2">
              {hourlyTimeOutReport.buckets.map((t, idx) => {
                const isHovered = hoveredHourIndex === idx;
                return (
                  <div
                    key={t.hour}
                    onMouseEnter={() => setHoveredHourIndex(idx)}
                    onMouseLeave={() => setHoveredHourIndex(null)}
                    className="flex-1 flex flex-col items-center group cursor-pointer"
                  >
                    {/* Reserved count label slot */}
                    <div className="h-4 flex items-center justify-center mb-1">
                      {t.timeOutCount > 0 && (t.isPeak || isHovered) && (
                        <span
                          className={`text-[10px] font-mono font-bold leading-none ${
                            t.isPeak ? 'text-cyan-300' : 'text-emerald-300'
                          }`}
                        >
                          {t.timeOutCount}
                        </span>
                      )}
                    </div>

                    {/* Fixed-height bar track so percentage heights always render reliably */}
                    <div className="h-28 w-full flex items-end justify-center">
                      <div
                        className={`w-full max-w-[22px] rounded-t-md transition-all duration-200 ${
                          t.isPeak
                            ? 'bg-gradient-to-t from-emerald-500 to-cyan-400 shadow-[0_0_12px_rgba(16,185,129,0.45)]'
                            : isHovered
                            ? 'bg-emerald-400'
                            : t.timeOutCount > 0
                            ? 'bg-emerald-600/70 hover:bg-emerald-500'
                            : 'bg-neutral-800/80'
                        }`}
                        style={{
                          height: `${Math.max(t.relativeHeightPct, t.timeOutCount > 0 ? 8 : 3)}%`,
                        }}
                      />
                    </div>

                    {/* Hour label */}
                    <span
                      className={`mt-2 text-[9px] font-mono whitespace-nowrap ${
                        t.isPeak
                          ? 'text-cyan-300 font-bold'
                          : isHovered
                          ? 'text-white'
                          : t.isLunchBreak
                          ? 'text-amber-400/80'
                          : 'text-neutral-500'
                      }`}
                    >
                      {t.label}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Hover details */}
            {hoveredHourIndex !== null && hourlyTimeOutReport.buckets[hoveredHourIndex] && (
              <div className="mt-3 p-2.5 rounded-xl bg-neutral-950 border border-neutral-800 flex items-center justify-between flex-wrap gap-2 text-xs font-mono">
                <span className="font-semibold text-white">
                  {hourlyTimeOutReport.buckets[hoveredHourIndex].label}
                  {hourlyTimeOutReport.buckets[hoveredHourIndex].isPeak ? ' (Peak)' : ''}:
                </span>
                <div className="flex items-center gap-3">
                  <span className="text-cyan-300 font-bold">
                    {hourlyTimeOutReport.buckets[hoveredHourIndex].timeOutCount} Time Out
                    {hourlyTimeOutReport.buckets[hoveredHourIndex].timeOutCount === 1 ? '' : 's'}
                  </span>
                  <span className="text-emerald-400">
                    {hourlyTimeOutReport.buckets[hoveredHourIndex].timeInCount} Time In
                    {hourlyTimeOutReport.buckets[hoveredHourIndex].timeInCount === 1 ? '' : 's'}
                  </span>
                  <span className="text-neutral-400">
                    ({hourlyTimeOutReport.buckets[hoveredHourIndex].sharePct}% of Time-Outs)
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="mt-4 pt-3 border-t border-neutral-800 flex items-center justify-between gap-2 flex-wrap text-xs font-mono text-neutral-400">
            <span>
              Most Time-Outs:{' '}
              {hourlyTimeOutReport.peakHours.length > 0 ? (
                <strong className="text-cyan-300">
                  {hourlyTimeOutReport.peakHours.map((p) => p.label).join(' & ')} (
                  {hourlyTimeOutReport.maxTimeOuts})
                </strong>
              ) : (
                <strong className="text-neutral-300">No Time-Out records yet</strong>
              )}
            </span>
            <span className="text-neutral-300">
              Time-Outs: <strong>{hourlyTimeOutReport.totalTimeOuts.toLocaleString()}</strong>
              <span className="text-neutral-500 mx-1.5">•</span>
              Time-Ins: <strong>{hourlyTimeOutReport.totalTimeIns.toLocaleString()}</strong>
            </span>
          </div>
        </div>

        {/* GRAPH 5: Top Duty Scholars Leaderboard */}
        <div className="p-5 rounded-3xl bg-neutral-900 border border-neutral-800 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono font-bold uppercase text-white tracking-wider flex items-center gap-1.5">
                <Award className="w-4 h-4 text-amber-400" />
                Top Duty Scholars Leaderboard
              </span>
              <span className="text-xs font-mono text-neutral-400">
                Top 5 All-Time
              </span>
            </div>
            <p className="text-xs text-neutral-400 font-mono mt-0.5">
              Leading scholars ranked by highest cumulative duty hours rendered from the start (active + archived)
            </p>

            <div className="mt-4 space-y-2.5 font-mono">
              {topScholars.length === 0 ? (
                <div className="py-12 text-center text-neutral-500 text-xs">
                  No attendance records logged yet from the start.
                </div>
              ) : (
                topScholars.map((s, idx) => {
                  const isConf = !!s.confidential;

                  return (
                    <div
                      key={s.scholarId}
                      className="p-2.5 rounded-xl bg-neutral-950/60 border border-neutral-850 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {/* Rank Badge */}
                        <div
                          className={`w-7 h-7 rounded-xl flex items-center justify-center font-bold text-xs shrink-0 ${
                            idx === 0
                              ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40'
                              : idx === 1
                              ? 'bg-slate-400/20 text-slate-300 border border-slate-400/40'
                              : idx === 2
                              ? 'bg-amber-800/20 text-amber-600 border border-amber-800/40'
                              : 'bg-neutral-800 text-neutral-400'
                          }`}
                        >
                          #{idx + 1}
                        </div>

                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            {isConf && (
                              <span title="Confidential Account">
                                <ShieldCheck className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                              </span>
                            )}
                            <span className="font-bold text-white text-xs truncate">
                              {s.name}
                            </span>
                          </div>
                          <div className="text-[11px] text-neutral-400 truncate">
                            {isConf && privacyShield
                              ? maskStudentId(s.studentId, true)
                              : s.studentId}{' '}
                            • {s.program || 'OSC Duty'}
                          </div>
                        </div>
                      </div>

                      {/* Cumulative Duty Hours & Shifts (No Percentage Rank) */}
                      <div className="text-right shrink-0">
                        <div className="text-xs font-bold text-emerald-400 tabular-nums">
                          {s.totalHoursDisplay}
                        </div>
                        <div className="text-[10px] text-neutral-400 mt-0.5">
                          {s.completedShiftsCount}{' '}
                          {s.completedShiftsCount === 1 ? 'shift' : 'shifts'} • From start
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-neutral-800 flex items-center justify-between text-xs font-mono text-neutral-400">
            <span>Evaluation Base: {allTimeSummaries.length} Scholars</span>
            <span className="text-amber-400 font-semibold">
              All-Time Honor Roll
            </span>
          </div>
        </div>
      </div>

      {/* Superadmin Only: Pre-Export Verification Modal */}
      {canExportAnalytics && (
        <ExportDetailsModal
          isOpen={pendingExport !== null}
          fileLabel={pendingExport?.label || ''}
          isExporting={isExportingAnalytics}
          onConfirm={handleConfirmAnalyticsExport}
          onClose={() => setPendingExport(null)}
        />
      )}
    </div>
  );
};

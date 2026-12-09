import React, { useState, useMemo } from 'react';
import {
  BarChart3,
  TrendingUp,
  Clock,
  Award,
  Users,
  Target,
  Calendar,
  Layers,
  ArrowUpRight,
  Filter,
  CheckCircle2,
  PieChart as PieChartIcon,
  Activity,
  Printer,
  ChevronDown,
  ShieldCheck,
  RefreshCw,
  Zap,
} from 'lucide-react';
import { RunningNeonCard } from './RunningNeonCard';
import { Scholar, AttendanceLog, ScholarDutySummary } from '../types';
import { attendanceService, formatLocalDateString } from '../services/attendanceService';
import { settingsService } from '../services/settingsService';
import { maskStudentId } from '../utils/privacyHelper';

interface VisualAnalyticsReportProps {
  scholars: Scholar[];
  logs: AttendanceLog[];
  privacyShield?: boolean;
}

type PeriodFilter = '7days' | '14days' | '30days' | 'this-month' | 'semester';
type AffiliationFilter = 'all' | 'Scholar' | 'Volunteer' | 'Intern' | 'Both';

export const VisualAnalyticsReport: React.FC<VisualAnalyticsReportProps> = ({
  scholars,
  logs,
  privacyShield = false,
}) => {
  const [period, setPeriod] = useState<PeriodFilter>('30days');
  const [affiliationFilter, setAffiliationFilter] = useState<AffiliationFilter>('all');
  const [hoveredDailyIndex, setHoveredDailyIndex] = useState<number | null>(null);
  const [hoveredProgramIndex, setHoveredProgramIndex] = useState<number | null>(null);
  const [hoveredHourIndex, setHoveredHourIndex] = useState<number | null>(null);

  // System settings
  const systemSettings = settingsService.getSettings();
  const defaultGoalHours = systemSettings.defaultGoalHours || 50;

  // Filter scholars based on affiliation and hide status
  const activeScholars = useMemo(() => {
    return scholars.filter((s) => !s.hidden && !s.archived);
  }, [scholars]);

  const filteredScholars = useMemo(() => {
    if (affiliationFilter === 'all') return activeScholars;
    return activeScholars.filter((s) => (s.affiliationType || 'Scholar') === affiliationFilter);
  }, [activeScholars, affiliationFilter]);

  // Compute date range based on selected period
  const { startDate, endDate, dateList } = useMemo(() => {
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
    } else {
      // Semester: last 120 days
      start.setDate(end.getDate() - 119);
    }

    start.setHours(0, 0, 0, 0);
    end.setHours(23, 59, 59, 999);

    // Build day strings list using local calendar dates
    const list: string[] = [];
    const cur = new Date(start);
    while (cur <= end) {
      list.push(formatLocalDateString(cur));
      cur.setDate(cur.getDate() + 1);
    }

    return { startDate: start, endDate: end, dateList: list };
  }, [period]);

  const startStr = useMemo(() => formatLocalDateString(startDate), [startDate]);
  const endStr = useMemo(() => formatLocalDateString(endDate), [endDate]);

  // Filter logs by date range and scholar affiliation
  const filteredLogs = useMemo(() => {
    const scholarIdSet = new Set(filteredScholars.map((s) => s.id));
    return logs.filter((log) => {
      if (!scholarIdSet.has(log.scholarId)) return false;
      if (period === 'this-month') return log.date.startsWith(endStr.substring(0, 7));
      return log.date >= startStr && log.date <= endStr;
    });
  }, [logs, filteredScholars, period, startStr, endStr]);

  // 1. Compute Scholar Duty Summaries for the selected period
  const scholarSummaries: ScholarDutySummary[] = useMemo(() => {
    const periodArg =
      period === 'this-month' ? 'this-month' : 'custom';

    return attendanceService.getDutyHoursSummary(
      filteredScholars,
      periodArg,
      startStr,
      endStr
    );
  }, [filteredScholars, period, startStr, endStr]);

  // 2. High-Level KPI Aggregations
  const totalNetMinutes = useMemo(() => {
    return scholarSummaries.reduce((acc, s) => acc + s.totalMinutes, 0);
  }, [scholarSummaries]);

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

  // 3. Daily Duty Hours & Shift Volume Time-Series Data
  const dailyTimeSeries = useMemo(() => {
    // Map of date -> { netMinutes, shifts, scholarIds: Set }
    const map = new Map<
      string,
      { netMinutes: number; lunchMinutes: number; shifts: number; activeScholarIds: Set<string> }
    >();

    dateList.forEach((d) => {
      map.set(d, {
        netMinutes: 0,
        lunchMinutes: 0,
        shifts: 0,
        activeScholarIds: new Set(),
      });
    });

    // Populate from daily totals helper
    const dailyTotals = attendanceService.getDailyDutyTotals(filteredScholars, filteredLogs);

    dailyTotals.forEach((d) => {
      const entry = map.get(d.date);
      if (entry) {
        entry.netMinutes += d.netMinutes;
        entry.lunchMinutes += d.lunchDeductedMinutes;
        entry.shifts += d.shiftsCount;
        entry.activeScholarIds.add(d.scholarId);
      }
    });

    return dateList.map((date) => {
      const data = map.get(date)!;
      const hours = Number((data.netMinutes / 60).toFixed(1));
      const dObj = new Date(`${date}T00:00:00`);
      const label = dObj.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
      });
      const weekday = dObj.toLocaleDateString('en-US', { weekday: 'short' });

      return {
        date,
        label,
        weekday,
        hours,
        netMinutes: data.netMinutes,
        lunchMinutes: data.lunchMinutes,
        shifts: data.shifts,
        activeScholarsCount: data.activeScholarIds.size,
      };
    });
  }, [dateList, filteredScholars, filteredLogs]);

  const maxDailyHours = useMemo(() => {
    const max = Math.max(...dailyTimeSeries.map((d) => d.hours), 1);
    return Math.ceil(max * 1.15); // Add headroom
  }, [dailyTimeSeries]);

  // 4. Goal Accomplishment Tier Distribution (Donut & Milestones)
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

  // 6. Hourly Duty Traffic Distribution (Time of Day Heatmap 7 AM - 7 PM)
  const hourlyTraffic = useMemo(() => {
    const hours = Array.from({ length: 13 }, (_, i) => i + 7); // 7 AM to 7 PM
    const traffic = hours.map((hour) => ({
      hour,
      label: hour === 12 ? '12 PM' : hour > 12 ? `${hour - 12} PM` : `${hour} AM`,
      timeInCount: 0,
      timeOutCount: 0,
      isLunchBreak: hour === 12,
    }));

    filteredLogs.forEach((log) => {
      const d = new Date(log.timestamp);
      // Determine local or adjusted UTC+8 hour
      let h = d.getHours();
      if (h < 5 || h > 22) {
        h = (d.getUTCHours() + 8) % 24;
      }
      const match = traffic.find((t) => t.hour === h);
      if (match) {
        if (log.action === 'TIME IN') match.timeInCount++;
        else if (log.action === 'TIME OUT') match.timeOutCount++;
      }
    });

    const maxScan = Math.max(
      ...traffic.map((t) => t.timeInCount + t.timeOutCount),
      1
    );

    return traffic.map((t) => ({
      ...t,
      totalScans: t.timeInCount + t.timeOutCount,
      relativeHeightPct: Math.min(100, Math.round(((t.timeInCount + t.timeOutCount) / maxScan) * 100)),
    }));
  }, [filteredLogs]);

  // 7. Top 5 Contributors Leaderboard
  const topScholars = useMemo(() => {
    return scholarSummaries.slice(0, 5);
  }, [scholarSummaries]);

  // SVG Chart Geometry Helpers for Multi-Series Area/Bar Chart
  const svgWidth = 800;
  const svgHeight = 220;
  const paddingLeft = 45;
  const paddingRight = 20;
  const paddingTop = 25;
  const paddingBottom = 35;
  const chartWidth = svgWidth - paddingLeft - paddingRight;
  const chartHeight = svgHeight - paddingTop - paddingBottom;

  const barStep = dailyTimeSeries.length > 0 ? chartWidth / dailyTimeSeries.length : 1;
  const barWidth = Math.max(4, Math.min(barStep * 0.65, 24));

  // Print Report Handler
  const handlePrint = () => {
    window.print();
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
            High-density graphical breakdown • Daily trends, clearance cohorts, program workloads &amp; rush hours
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

          {/* Print Button */}
          <button
            type="button"
            onClick={handlePrint}
            className="px-3 py-1.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 hover:text-white transition-colors cursor-pointer flex items-center gap-1.5"
            title="Print or Save Visual Analytics as PDF"
          >
            <Printer className="w-3.5 h-3.5 text-emerald-400" />
            <span>Print View</span>
          </button>
        </div>
      </div>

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

      {/* GRAPH 1: Interactive Daily Duty Hours & Shift Volume Trend */}
      <div className="p-5 rounded-3xl bg-neutral-900 border border-neutral-800">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono font-bold uppercase text-white tracking-wider flex items-center gap-1.5">
                <Activity className="w-4 h-4 text-emerald-400" />
                Daily Duty Hours &amp; Shift Volume Chronology
              </span>
            </div>
            <p className="text-xs text-neutral-400 font-mono mt-0.5">
              Net duty hours rendered daily (excluding 12–1 PM lunch break) and shift frequency
            </p>
          </div>

          <div className="flex items-center gap-4 text-xs font-mono">
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-emerald-500" />
              <span className="text-neutral-300">Daily Net Hours</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 border border-cyan-300" />
              <span className="text-neutral-300">Duty Shifts</span>
            </div>
          </div>
        </div>

        {/* SVG Responsive Area & Bar Chart */}
        <div className="relative w-full overflow-x-auto pb-2">
          <div className="min-w-[620px]">
            <svg
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              className="w-full h-56 select-none overflow-visible"
            >
              <defs>
                <linearGradient id="barGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10b981" stopOpacity="0.9" />
                  <stop offset="100%" stopColor="#059669" stopOpacity="0.4" />
                </linearGradient>
                <linearGradient id="barHoverGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#34d399" stopOpacity="1" />
                  <stop offset="100%" stopColor="#10b981" stopOpacity="0.7" />
                </linearGradient>
              </defs>

              {/* Horizontal grid lines & Y-axis labels */}
              {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                const y = paddingTop + chartHeight * (1 - ratio);
                const val = Math.round(maxDailyHours * ratio);
                return (
                  <g key={ratio}>
                    <line
                      x1={paddingLeft}
                      y1={y}
                      x2={svgWidth - paddingRight}
                      y2={y}
                      stroke="#262626"
                      strokeDasharray={ratio === 0 ? 'none' : '3 3'}
                      strokeWidth="1"
                    />
                    <text
                      x={paddingLeft - 8}
                      y={y + 3}
                      fill="#737373"
                      fontSize="10"
                      fontFamily="monospace"
                      textAnchor="end"
                    >
                      {val}h
                    </text>
                  </g>
                );
              })}

              {/* Render Bars for Daily Net Hours */}
              {dailyTimeSeries.map((d, idx) => {
                const xCenter = paddingLeft + idx * barStep + barStep / 2;
                const barHeight = (d.hours / maxDailyHours) * chartHeight;
                const yTop = paddingTop + chartHeight - barHeight;
                const isHovered = hoveredDailyIndex === idx;

                return (
                  <g
                    key={d.date}
                    className="cursor-pointer transition-all"
                    onMouseEnter={() => setHoveredDailyIndex(idx)}
                    onMouseLeave={() => setHoveredDailyIndex(null)}
                  >
                    {/* Hover column background highlight */}
                    {isHovered && (
                      <rect
                        x={xCenter - barStep / 2}
                        y={paddingTop}
                        width={barStep}
                        height={chartHeight}
                        fill="#ffffff"
                        fillOpacity="0.04"
                      />
                    )}

                    {/* Duty Hour Bar */}
                    <rect
                      x={xCenter - barWidth / 2}
                      y={yTop}
                      width={barWidth}
                      height={Math.max(barHeight, d.hours > 0 ? 3 : 0)}
                      rx="3"
                      fill={isHovered ? 'url(#barHoverGradient)' : 'url(#barGradient)'}
                    />

                    {/* Value indicator on top of bar if active */}
                    {d.hours > 0 && isHovered && (
                      <text
                        x={xCenter}
                        y={yTop - 6}
                        fill="#6ee7b7"
                        fontSize="10"
                        fontWeight="bold"
                        fontFamily="monospace"
                        textAnchor="middle"
                      >
                        {d.hours}h
                      </text>
                    )}

                    {/* Shift Count Node (Cyan circle) */}
                    {d.shifts > 0 && (
                      <circle
                        cx={xCenter}
                        cy={yTop + 4}
                        r={isHovered ? 4.5 : 3}
                        fill="#06b6d4"
                        stroke="#083344"
                        strokeWidth="1.5"
                      />
                    )}

                    {/* X-axis date labels: selective display to prevent crowding */}
                    {(dailyTimeSeries.length <= 14 ||
                      idx % Math.ceil(dailyTimeSeries.length / 10) === 0 ||
                      idx === dailyTimeSeries.length - 1) && (
                      <text
                        x={xCenter}
                        y={svgHeight - 10}
                        fill={isHovered ? '#ffffff' : '#737373'}
                        fontSize="9.5"
                        fontFamily="monospace"
                        textAnchor="middle"
                      >
                        {d.label}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Hover Tooltip Box */}
          {hoveredDailyIndex !== null && dailyTimeSeries[hoveredDailyIndex] && (
            <div className="mt-2 p-3 rounded-xl bg-neutral-950 border border-emerald-500/30 flex items-center justify-between text-xs font-mono">
              <div className="flex items-center gap-2">
                <Calendar className="w-3.5 h-3.5 text-emerald-400" />
                <span className="font-bold text-white">
                  {dailyTimeSeries[hoveredDailyIndex].weekday},{' '}
                  {dailyTimeSeries[hoveredDailyIndex].label}
                </span>
              </div>
              <div className="flex items-center gap-4">
                <div>
                  <span className="text-neutral-400 mr-1.5">Net Duty:</span>
                  <span className="font-bold text-emerald-400">
                    {dailyTimeSeries[hoveredDailyIndex].hours} hrs
                  </span>
                </div>
                <div>
                  <span className="text-neutral-400 mr-1.5">Shifts:</span>
                  <span className="font-bold text-cyan-400">
                    {dailyTimeSeries[hoveredDailyIndex].shifts}
                  </span>
                </div>
                <div>
                  <span className="text-neutral-400 mr-1.5">Active Scholars:</span>
                  <span className="font-bold text-purple-300">
                    {dailyTimeSeries[hoveredDailyIndex].activeScholarsCount}
                  </span>
                </div>
                <div>
                  <span className="text-neutral-400 mr-1.5">Lunch Excluded:</span>
                  <span className="font-bold text-amber-300">
                    {Math.round(dailyTimeSeries[hoveredDailyIndex].lunchMinutes)} min
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 2-Column Split: Graph 2 & Graph 3 */}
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

      {/* 2-Column Split: Graph 4 (Peak Traffic) & Graph 5 (Top Scholars Leaderboard) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* GRAPH 4: Hourly Duty Traffic Distribution (Heatmap 7 AM - 7 PM) */}
        <div className="p-5 rounded-3xl bg-neutral-900 border border-neutral-800 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono font-bold uppercase text-white tracking-wider flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4 text-emerald-400" />
                Hourly Attendance Rush &amp; Station Traffic
              </span>
              <span className="text-xs font-mono text-amber-300 bg-amber-950/40 border border-amber-800/60 px-2 py-0.5 rounded-md">
                12–1 PM Lunch Policy
              </span>
            </div>
            <p className="text-xs text-neutral-400 font-mono mt-0.5">
              Check-in and check-out volume by hour of day (7:00 AM – 7:00 PM)
            </p>

            {/* Histogram bars */}
            <div className="mt-6 flex items-end justify-between gap-1.5 h-36 pt-4 border-b border-neutral-800">
              {hourlyTraffic.map((t, idx) => {
                const isHovered = hoveredHourIndex === idx;
                return (
                  <div
                    key={t.hour}
                    onMouseEnter={() => setHoveredHourIndex(idx)}
                    onMouseLeave={() => setHoveredHourIndex(null)}
                    className="flex-1 flex flex-col items-center justify-end h-full group cursor-pointer"
                  >
                    {/* Hover stat label */}
                    {isHovered && t.totalScans > 0 && (
                      <span className="text-[10px] font-mono font-bold text-emerald-300 mb-1">
                        {t.totalScans}
                      </span>
                    )}

                    {/* Bar */}
                    <div
                      className={`w-full max-w-[22px] rounded-t-md transition-all duration-200 ${
                        t.isLunchBreak
                          ? 'bg-amber-500/80 border border-amber-400/50'
                          : isHovered
                          ? 'bg-emerald-400'
                          : 'bg-emerald-600/70 hover:bg-emerald-500'
                      }`}
                      style={{
                        height: `${Math.max(t.relativeHeightPct, t.totalScans > 0 ? 8 : 2)}%`,
                      }}
                    />

                    {/* Hour label */}
                    <span
                      className={`mt-2 text-[9px] font-mono whitespace-nowrap ${
                        t.isLunchBreak
                          ? 'text-amber-400 font-bold'
                          : isHovered
                          ? 'text-white'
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
            {hoveredHourIndex !== null && (
              <div className="mt-3 p-2.5 rounded-xl bg-neutral-950 border border-neutral-800 flex items-center justify-between text-xs font-mono">
                <span className="font-semibold text-white">
                  Hour {hourlyTraffic[hoveredHourIndex].label}:
                </span>
                <div className="flex items-center gap-3">
                  <span className="text-emerald-400">
                    {hourlyTraffic[hoveredHourIndex].timeInCount} Time In
                  </span>
                  <span className="text-teal-400">
                    {hourlyTraffic[hoveredHourIndex].timeOutCount} Time Out
                  </span>
                  <span className="font-bold text-neutral-200">
                    Total: {hourlyTraffic[hoveredHourIndex].totalScans} scans
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="mt-4 pt-3 border-t border-neutral-800 flex items-center justify-between text-xs font-mono text-neutral-400">
            <span>Peak Activity: 8:00 AM &amp; 1:00 PM Transitions</span>
            <span className="text-neutral-300">Station Throughput: Nominal</span>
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
                Top 5 Contributors
              </span>
            </div>
            <p className="text-xs text-neutral-400 font-mono mt-0.5">
              Leading scholars ranked by cumulative duty hours rendered in the selected timeframe
            </p>

            <div className="mt-4 space-y-2.5 font-mono">
              {topScholars.length === 0 ? (
                <div className="py-12 text-center text-neutral-500 text-xs">
                  No attendance records logged yet for this period.
                </div>
              ) : (
                topScholars.map((s, idx) => {
                  const targetHours = s.targetDutyHours || defaultGoalHours;
                  const pct = Math.min(100, Math.round((s.totalMinutes / (targetHours * 60)) * 100));
                  const isConf = !!s.confidential;
                  const isCleared = s.totalMinutes >= targetHours * 60;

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

                      {/* Hours & Progress */}
                      <div className="text-right shrink-0">
                        <div className="text-xs font-bold text-emerald-400 tabular-nums">
                          {s.totalHoursDisplay}
                        </div>
                        <div className="text-[10px] text-neutral-400 mt-0.5">
                          {isCleared ? (
                            <span className="text-emerald-400 font-semibold">100% Cleared</span>
                          ) : (
                            `${pct}% of ${targetHours}h`
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-neutral-800 flex items-center justify-between text-xs font-mono text-neutral-400">
            <span>Evaluation Base: {scholarSummaries.length} Scholars</span>
            <span className="text-amber-400 font-semibold">
              Office Honor Roll
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import JSZip from 'jszip';
import { AffiliationType, AttendanceLog, DailyScholarDutyTotal, ExportMetadata, Scholar, ScholarDutySummary } from '../types';
import { attendanceService, calculateDutyDuration, formatLocalDateString, formatTimeDisplay, OFFICIAL_DUTY_START_MINUTES, parseTimeToDate, parseTimeToMinutes } from './attendanceService';
import { rosterService } from './rosterService';
import { settingsService } from './settingsService';
import { maskEmail, maskPhone, maskStudentId } from '../utils/privacyHelper';

const PU_LOGO_PATH = '/assets/aistudio/PU-Logo_SVG__49fd4bde.png';

interface LoadedLogoAsset {
  dataUrl: string;
  width: number;
  height: number;
  aspectRatio: number;
}

let cachedPuLogoPromise: Promise<LoadedLogoAsset | null> | null = null;

function loadOriginalPuLogo(): Promise<LoadedLogoAsset | null> {
  if (cachedPuLogoPromise) return cachedPuLogoPromise;
  cachedPuLogoPromise = new Promise((resolve) => {
    if (typeof window === 'undefined' || typeof Image === 'undefined') {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const natW = img.naturalWidth || 7016;
        const natH = img.naturalHeight || 4961;
        const aspectRatio = natW / natH;
        const targetW = Math.min(natW, 1400);
        const targetH = Math.round(targetW / aspectRatio);
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.clearRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const dataUrl = canvas.toDataURL('image/png');
        resolve({ dataUrl, width: targetW, height: targetH, aspectRatio });
      } catch (err) {
        console.warn('Failed to process PU logo image:', err);
        resolve(null);
      }
    };
    img.onerror = () => {
      cachedPuLogoPromise = null;
      resolve(null);
    };
    img.src = PU_LOGO_PATH;
  });
  return cachedPuLogoPromise;
}

export interface VisualAnalyticsPDFPayload {
  periodLabel: string;
  affiliationLabel: string;
  includeArchivedHours: boolean;
  defaultGoalHours: number;
  privacyShield?: boolean;
  kpis: {
    totalNetHoursDisplay: string;
    totalNetDecimalHours: number;
    archivedHoursDisplay?: string;
    totalCompletedShifts: number;
    clearedScholarsCount: number;
    totalCohortCount: number;
    completionRatePct: number;
    avgHoursPerScholar: number;
    lunchExcludedHours: number;
  };
  goalTiers: {
    key: string;
    label: string;
    count: number;
    percentage: number;
    colorHex: string;
  }[];
  programData: {
    program: string;
    scholarCount: number;
    hours: number;
    avgHours: number;
    shareOfTotalPct: number;
    relativeWidthPct: number;
  }[];
  hourlyTimeOutReport: {
    rangeLabel: string;
    totalTimeOuts: number;
    totalTimeIns: number;
    maxTimeOuts: number;
    peakHoursLabel: string;
    buckets: {
      hour: number;
      label: string;
      timeOutCount: number;
      timeInCount: number;
      isPeak: boolean;
      sharePct: number;
      relativeHeightPct: number;
    }[];
  };
  topScholars: ScholarDutySummary[];
  allTimeEvaluationBaseCount: number;
  scholarSummaries: ScholarDutySummary[];
}

export interface ScholarRosterPDFOptions {
  scholars: Scholar[];
  scopeDescription: string;
  privacyShield?: boolean;
}

export type DTRTemplateMode = 'sample' | 'blank' | 'scholar_logs';

export interface DTRTemplateOptions {
  mode: DTRTemplateMode;
  yearMonth: string; // YYYY-MM format e.g. '2026-11'
  scholar?: Scholar | null;
  placeholderName?: string;
  placeholderStudentId?: string;
  placeholderProgram?: string;
  placeholderAffiliation?: AffiliationType;
  placeholderUnit?: string;
  placeholderShift?: string;
  placeholderGoalHours?: number;
  includeTestWatermark?: boolean;
  includeLunchColumn?: boolean;
  onlyRecordedDays?: boolean;
}

export interface DTRDayRow {
  day: number;
  dateStr: string;
  dateLabel?: string;
  weekday: string;
  isWeekend: boolean;
  amIn: string;
  amOut: string;
  pmIn: string;
  pmOut: string;
  lunchDeductedMins: number;
  netMinutes: number;
  netDisplay: string;
  remarks: string;
}

export interface DTRTemplateData {
  monthLabel: string;
  periodPrefix?: 'Month:' | 'Period:';
  yearMonth: string;
  daysInMonth: number;
  compactRecordedOnly?: boolean;
  spansMultipleYears?: boolean;
  scholarName: string;
  studentId: string;
  affiliation: string;
  program: string;
  unit: string;
  assignedShift: string;
  targetGoalHours: number;
  rows: DTRDayRow[];
  totalRenderedDays: number;
  totalLunchMinutes: number;
  totalNetMinutes: number;
  totalNetHoursDisplay: string;
  mode: DTRTemplateMode;
}

function formatDurationCompact(mins: number): string {
  if (!mins || mins <= 0) return '';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function formatShortTime(timeStr: string): string {
  if (!timeStr || timeStr === '—') return '';
  // Convert "08:00:00 AM" -> "08:00 AM" for clean compact DTR cells
  return timeStr.replace(/:(\d{2})\s*(AM|PM)/i, ' $2').trim();
}

function formatCompactDateLabel(year: number, monthIndex: number, day: number, _includeYear = false): string {
  const d = new Date(year, monthIndex, day);
  const mon = d.toLocaleDateString('en-US', { month: 'long' });
  const dayPad = String(day).padStart(2, '0');
  return `${mon} ${dayPad}, ${year}`;
}

function formatMonthPeriodLabel(sortedMonths: string[]): { label: string; prefix: 'Month:' | 'Period:'; spansMultipleYears: boolean } {
  if (sortedMonths.length === 0) {
    const now = new Date();
    return {
      label: now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
      prefix: 'Month:',
      spansMultipleYears: false,
    };
  }
  if (sortedMonths.length === 1) {
    const [yrStr, moStr] = sortedMonths[0].split('-');
    const year = parseInt(yrStr, 10);
    const monthIndex = parseInt(moStr, 10) - 1;
    return {
      label: new Date(year, monthIndex, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
      prefix: 'Month:',
      spansMultipleYears: false,
    };
  }
  const first = sortedMonths[0];
  const last = sortedMonths[sortedMonths.length - 1];
  const [y1Str, m1Str] = first.split('-');
  const [y2Str, m2Str] = last.split('-');
  const y1 = parseInt(y1Str, 10);
  const m1 = parseInt(m1Str, 10) - 1;
  const y2 = parseInt(y2Str, 10);
  const m2 = parseInt(m2Str, 10) - 1;

  const spansMultipleYears = y1 !== y2;
  if (!spansMultipleYears) {
    const m1Name = new Date(y1, m1, 1).toLocaleDateString('en-US', { month: sortedMonths.length === 2 ? 'long' : 'short' });
    const m2Name = new Date(y2, m2, 1).toLocaleDateString('en-US', { month: sortedMonths.length === 2 ? 'long' : 'short' });
    return {
      label: `${m1Name} – ${m2Name} ${y1}`,
      prefix: 'Period:',
      spansMultipleYears: false,
    };
  }
  const startText = new Date(y1, m1, 1).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  const endText = new Date(y2, m2, 1).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  return {
    label: `${startText} – ${endText}`,
    prefix: 'Period:',
    spansMultipleYears: true,
  };
}

export function buildDTRTemplateData(options: DTRTemplateOptions): DTRTemplateData {
  const [yrStr, moStr] = (options.yearMonth || '').split('-');
  const now = new Date();
  const year = parseInt(yrStr, 10) || now.getFullYear();
  const monthIndex = (parseInt(moStr, 10) || (now.getMonth() + 1)) - 1;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const monthLabel = new Date(year, monthIndex, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });
  const normalizedYM = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;

  const settings = settingsService.getSettings();
  const scholar = options.scholar || null;

  const scholarName = scholar
    ? scholar.name
    : (options.placeholderName?.trim() || '[Sample Duty Scholar Name]');
  const studentId = scholar
    ? (scholar.confidential ? maskStudentId(scholar.studentId, true) : scholar.studentId)
    : (options.placeholderStudentId?.trim() || '2026-00001');
  const rawAffiliation: AffiliationType = scholar
    ? (scholar.affiliationType || 'Scholar')
    : (options.placeholderAffiliation || 'Scholar');
  const affiliation = rawAffiliation === 'Both' ? 'Scholar & Volunteer' : rawAffiliation;
  const program = scholar
    ? (scholar.program || 'OSC Duty Scholar')
    : (options.placeholderProgram?.trim() || 'BS Development Communication');
  const unit = scholar
    ? (scholar.unit || 'Media Production & Operations')
    : (options.placeholderUnit?.trim() || 'Office of Strategic Communications');
  const assignedShift = scholar
    ? (scholar.assignedShift || 'Morning / Afternoon Flexible')
    : (options.placeholderShift?.trim() || '08:00 AM - 05:00 PM');
  const targetGoalHours = scholar
    ? (scholar.targetDutyHours || settings.defaultGoalHours || 50)
    : (options.placeholderGoalHours || settings.defaultGoalHours || 50);

  // If scholar_logs mode, index active scholar logs by YYYY-MM-DD
  const logsByDate = new Map<string, AttendanceLog[]>();
  if (options.mode === 'scholar_logs' && scholar) {
    const allLogs = attendanceService.getLogs().filter(
      (l) => !l.isArchived && l.scholarId === scholar.id && l.date.startsWith(normalizedYM)
    );
    allLogs.forEach((log) => {
      const list = logsByDate.get(log.date) || [];
      list.push(log);
      logsByDate.set(log.date, list);
    });
  }

  // Deterministic realistic test patterns for 'sample' mode
  const samplePatterns = [
    { amIn: '08:00 AM', amOut: '12:00 PM', pmIn: '01:00 PM', pmOut: '05:00 PM', lunch: 60, net: 480, remarks: 'Full Day Duty (Test)' },
    { amIn: '08:15 AM', amOut: '12:00 PM', pmIn: '', pmOut: '', lunch: 0, net: 225, remarks: 'Morning Shift (Test)' },
    { amIn: '', amOut: '', pmIn: '01:00 PM', pmOut: '05:00 PM', lunch: 0, net: 240, remarks: 'Afternoon Shift (Test)' },
    { amIn: '09:00 AM', amOut: '12:00 PM', pmIn: '01:00 PM', pmOut: '04:30 PM', lunch: 60, net: 390, remarks: 'Verified Duty (Test)' },
    { amIn: '08:30 AM', amOut: '12:00 PM', pmIn: '01:00 PM', pmOut: '03:00 PM', lunch: 60, net: 330, remarks: 'Office Desk (Test)' },
  ];

  const rows: DTRDayRow[] = [];
  let totalRenderedDays = 0;
  let totalLunchMinutes = 0;
  let totalNetMinutes = 0;

  for (let day = 1; day <= daysInMonth; day++) {
    const dateObj = new Date(year, monthIndex, day);
    const dayOfWeek = dateObj.getDay(); // 0=Sun, 6=Sat
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
    const weekday = dateObj.toLocaleDateString('en-US', { weekday: 'long' });
    const dateStr = `${normalizedYM}-${String(day).padStart(2, '0')}`;

    let amIn = '';
    let amOut = '';
    let pmIn = '';
    let pmOut = '';
    let lunchDeductedMins = 0;
    let netMinutes = 0;
    let netDisplay = '';
    let remarks = '';

    if (options.mode === 'blank') {
      remarks = isWeekend ? weekday : '';
    } else if (options.mode === 'sample') {
      if (isWeekend) {
        remarks = weekday;
      } else if (day <= 14) {
        // Populate first two weeks with rich sample shifts and keep later days blank/sample mix
        const pat = samplePatterns[(day - 1) % samplePatterns.length];
        amIn = pat.amIn;
        amOut = pat.amOut;
        pmIn = pat.pmIn;
        pmOut = pat.pmOut;
        lunchDeductedMins = pat.lunch;
        netMinutes = pat.net;
        netDisplay = formatDurationCompact(pat.net);
        remarks = pat.remarks;
      } else if (day === 15) {
        amIn = '08:00 AM';
        amOut = '12:00 PM';
        netMinutes = 240;
        netDisplay = '4h 0m';
        remarks = 'Mid-Month Cut-off (Test)';
      }
    } else if (options.mode === 'scholar_logs') {
      const dayLogs = [...(logsByDate.get(dateStr) || [])].sort(
        (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
      );
      if (dayLogs.length === 0) {
        remarks = isWeekend ? weekday : '';
      } else {
        const amIns: string[] = [];
        const amOuts: string[] = [];
        const pmIns: string[] = [];
        const pmOuts: string[] = [];
        const notesSet = new Set<string>();
        let hasEarlyIn = false;
        let pendingIn: AttendanceLog | null = null;
        let completedShiftCount = 0;

        const recordShiftSpan = (inTime: string, outTime: string | undefined, durMins: number, lunchMins: number, note?: string) => {
          const inMins = parseTimeToMinutes(inTime);
          const outMins = parseTimeToMinutes(outTime);
          if (inMins !== null && inMins < OFFICIAL_DUTY_START_MINUTES) {
            hasEarlyIn = true;
          }

          if (inTime && inTime !== '—') {
            if (inMins !== null && inMins < 750) {
              amIns.push(formatShortTime(inTime));
              if (outMins !== null && outMins <= 780 && outTime && outTime !== '—') {
                amOuts.push(formatShortTime(outTime));
              } else if (outMins !== null && outMins > 780 && outTime && outTime !== '—') {
                amOuts.push('12:00 PM');
                pmIns.push('01:00 PM');
                pmOuts.push(formatShortTime(outTime));
              }
            } else {
              pmIns.push(formatShortTime(inTime));
              if (outTime && outTime !== '—') {
                pmOuts.push(formatShortTime(outTime));
              }
            }
          }

          lunchDeductedMins += lunchMins;
          netMinutes += durMins;
          if (note) notesSet.add(note);
        };

        for (const log of dayLogs) {
          const hasExplicitPair =
            log.action === 'TIME IN' &&
            Boolean(log.timeIn && log.timeOut && log.timeIn !== '—' && log.timeOut !== '—' && log.timeIn !== log.timeOut);

          if (log.action === 'TIME IN' && !hasExplicitPair) {
            pendingIn = log;
            if (log.notes) notesSet.add(log.notes);
          } else if (log.action === 'TIME OUT' || hasExplicitPair) {
            completedShiftCount++;
            if (pendingIn && log.action === 'TIME OUT') {
              let inDisp = pendingIn.timeIn || pendingIn.timeDisplay;
              const outDisp = log.timeOut || log.timeDisplay;
              if (inDisp && outDisp && inDisp === outDisp) {
                const outD = parseTimeToDate(dateStr, outDisp);
                if (outD) {
                  inDisp = formatTimeDisplay(new Date(outD.getFullYear(), outD.getMonth(), outD.getDate(), 8, 0, 0));
                }
              }
              const calc = calculateDutyDuration(inDisp, outDisp, inDisp, outDisp);
              recordShiftSpan(inDisp, outDisp, calc.minutes, calc.lunchDeductedMinutes, log.notes || pendingIn.notes);
            } else {
              const details = attendanceService.getLogTimeDetails(log);
              recordShiftSpan(details.timeIn, details.timeOut, details.durationMinutes || 0, details.lunchDeductedMinutes || 0, log.notes);
            }
            pendingIn = null;
          }
        }

        if (pendingIn) {
          recordShiftSpan(pendingIn.timeIn || pendingIn.timeDisplay, undefined, 0, 0, pendingIn.notes);
        }

        amIn = amIns[0] || '';
        amOut = amOuts[amOuts.length - 1] || '';
        pmIn = pmIns[0] || '';
        pmOut = pmOuts[pmOuts.length - 1] || '';
        netDisplay = netMinutes > 0
          ? formatDurationCompact(netMinutes)
          : pendingIn
          ? 'On Duty'
          : '0m';
        const baseRemark =
          notesSet.size > 0
            ? Array.from(notesSet).join('; ')
            : `${Math.max(1, completedShiftCount)} shift(s)`;
        remarks =
          hasEarlyIn && !/8:00/i.test(baseRemark)
            ? `${baseRemark} (Counted from 8:00 AM)`
            : baseRemark;
      }
    }

    if (netMinutes > 0) {
      totalRenderedDays++;
      totalLunchMinutes += lunchDeductedMins;
      totalNetMinutes += netMinutes;
    }

    rows.push({
      day,
      dateStr,
      dateLabel: formatCompactDateLabel(year, monthIndex, day, false),
      weekday,
      isWeekend,
      amIn,
      amOut,
      pmIn,
      pmOut,
      lunchDeductedMins,
      netMinutes,
      netDisplay,
      remarks,
    });
  }

  const compactRecordedOnly =
    options.mode !== 'blank' &&
    (options.onlyRecordedDays !== undefined ? options.onlyRecordedDays : options.mode === 'scholar_logs');

  const finalRows = compactRecordedOnly
    ? rows.filter((r) => Boolean(r.amIn || r.amOut || r.pmIn || r.pmOut || r.netMinutes > 0 || r.netDisplay))
    : rows;

  const totalH = Math.floor(totalNetMinutes / 60);
  const totalM = totalNetMinutes % 60;
  const totalNetHoursDisplay = options.mode === 'blank'
    ? '_____ hrs _____ mins'
    : `${totalH}h ${totalM}m`;

  return {
    monthLabel,
    periodPrefix: 'Month:',
    yearMonth: normalizedYM,
    daysInMonth,
    compactRecordedOnly,
    spansMultipleYears: false,
    scholarName,
    studentId,
    affiliation,
    program,
    unit,
    assignedShift,
    targetGoalHours,
    rows: finalRows,
    totalRenderedDays,
    totalLunchMinutes,
    totalNetMinutes,
    totalNetHoursDisplay,
    mode: options.mode,
  };
}

/**
 * Converts a ScholarDutySummary's recorded sessions (across one or more months)
 * into a consolidated DTRTemplateData sheet showing ONLY days with recorded duty shifts
 * so multi-month exports stay compact and avoid empty calendar pages.
 */
function buildDTRTemplateDatasetsFromSummary(
  summary: ScholarDutySummary,
  systemTargetGoalHours = 50
): { datasets: DTRTemplateData[]; semesterTitle?: string } {
  const settings = settingsService.getSettings();
  const rosterScholar = rosterService.getScholars().find((s) => s.id === summary.scholarId) || null;
  const allLogs = attendanceService.getLogs();

  const scholarName = summary.name + (summary.confidential ? '  [CONFIDENTIAL]' : '');
  const studentId = summary.confidential
    ? maskStudentId(summary.studentId, true)
    : summary.studentId;
  const affiliation =
    summary.affiliationType === 'Both'
      ? 'Scholar & Volunteer'
      : summary.affiliationType || 'Scholar';
  const program = summary.program || 'OSC Duty Scholar';
  const unit = rosterScholar?.unit || 'Media Production & Operations';
  const assignedShift = rosterScholar?.assignedShift || 'Morning / Afternoon Flexible';
  const targetGoalHours = summary.targetDutyHours || settings.defaultGoalHours || systemTargetGoalHours;

  const sessions = summary.sessions || [];
  const monthSet = new Set<string>();
  const semesterCounts = new Map<string, number>();
  const sessionsByDate = new Map<string, typeof sessions>();

  sessions.forEach((s) => {
    if (s.date && /^\d{4}-\d{2}/.test(s.date)) {
      monthSet.add(s.date.slice(0, 7));
      const list = sessionsByDate.get(s.date) || [];
      list.push(s);
      sessionsByDate.set(s.date, list);
    }
    if (s.semester) {
      semesterCounts.set(s.semester, (semesterCounts.get(s.semester) || 0) + 1);
    }
  });

  if (monthSet.size === 0) {
    const now = new Date();
    const fallbackYM = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    monthSet.add(fallbackYM);
  }

  let derivedSemester = rosterScholar?.dutySemester || settings.semesterTitle || 'Current Academic Term';
  if (semesterCounts.size > 0) {
    derivedSemester = Array.from(semesterCounts.entries()).sort((a, b) => b[1] - a[1])[0][0];
  }

  const sortedMonths = Array.from(monthSet).sort((a, b) => a.localeCompare(b));
  const { label: periodLabel, prefix: periodPrefix, spansMultipleYears } = formatMonthPeriodLabel(sortedMonths);
  const sortedDates = Array.from(sessionsByDate.keys()).sort((a, b) => a.localeCompare(b));

  const rows: DTRDayRow[] = [];
  let totalRenderedDays = 0;
  let totalLunchMinutes = 0;
  let totalNetMinutes = 0;

  sortedDates.forEach((dateStr) => {
    const [yrStr, moStr, dyStr] = dateStr.split('-');
    const year = parseInt(yrStr, 10);
    const monthIndex = parseInt(moStr, 10) - 1;
    const day = parseInt(dyStr, 10);
    if (!year || monthIndex < 0 || !day) return;

    const dateObj = new Date(year, monthIndex, day);
    const dayOfWeek = dateObj.getDay();
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
    const weekday = dateObj.toLocaleDateString('en-US', { weekday: 'long' });
    const daySessions = sessionsByDate.get(dateStr) || [];
    if (daySessions.length === 0) return;

    const amIns: string[] = [];
    const amOuts: string[] = [];
    const pmIns: string[] = [];
    const pmOuts: string[] = [];
    const notesSet = new Set<string>();
    let lunchDeductedMins = 0;
    let netMinutes = 0;
    let hasActiveDuty = false;
    let hasEarlyIn = false;

    daySessions.forEach((s) => {
      let resolvedIn = s.timeIn;
      let resolvedOut = s.timeOut;
      let durationMins = s.durationMinutes || 0;
      let lunchMins = s.lunchDeductedMinutes || 0;

      if (s.logId) {
        const matchedLog = allLogs.find((l) => l.id === s.logId);
        if (matchedLog) {
          const details = attendanceService.getLogTimeDetails(matchedLog);
          if (details.timeIn && details.timeIn !== '—') resolvedIn = details.timeIn;
          if (details.timeOut && details.timeOut !== '—') resolvedOut = details.timeOut;
          durationMins = details.durationMinutes;
          lunchMins = details.lunchDeductedMinutes;
        }
      }

      // Official duty start is 8:00 AM if missing or identical to Time Out
      if (!resolvedIn || resolvedIn === '—') {
        const outD = parseTimeToDate(s.date, resolvedOut || '');
        if (outD && durationMins > 0) {
          const startMs = new Date(outD.getTime() - (durationMins + lunchMins) * 60 * 1000);
          resolvedIn = formatTimeDisplay(startMs);
        } else if (outD) {
          const inD = new Date(outD.getFullYear(), outD.getMonth(), outD.getDate(), 8, 0, 0);
          resolvedIn = formatTimeDisplay(inD);
        } else {
          resolvedIn = '08:00:00 AM';
        }
      }

      if (resolvedIn && resolvedOut && resolvedIn === resolvedOut) {
        const outD = parseTimeToDate(s.date, resolvedOut);
        if (outD) {
          const inD = new Date(outD.getFullYear(), outD.getMonth(), outD.getDate(), 8, 0, 0);
          resolvedIn = formatTimeDisplay(inD);
        }
      }

      if (resolvedIn && resolvedOut && resolvedIn !== '—' && resolvedOut !== '—' && resolvedIn !== resolvedOut) {
        const calc = calculateDutyDuration(resolvedIn, resolvedOut, resolvedIn, resolvedOut);
        durationMins = calc.minutes;
        lunchMins = calc.lunchDeductedMinutes;
      } else if (!resolvedOut || resolvedOut === '—') {
        hasActiveDuty = true;
      }

      const inMins = parseTimeToMinutes(resolvedIn);
      const outMins = parseTimeToMinutes(resolvedOut || '');
      if (inMins !== null && inMins < OFFICIAL_DUTY_START_MINUTES) {
        hasEarlyIn = true;
      }

      if (resolvedIn && resolvedIn !== '—') {
        if (inMins !== null && inMins < 750) {
          amIns.push(formatShortTime(resolvedIn));
          if (outMins !== null && outMins <= 780 && resolvedOut && resolvedOut !== '—') {
            amOuts.push(formatShortTime(resolvedOut));
          } else if (outMins !== null && outMins > 780 && resolvedOut && resolvedOut !== '—') {
            amOuts.push('12:00 PM');
            pmIns.push('01:00 PM');
            pmOuts.push(formatShortTime(resolvedOut));
          }
        } else {
          pmIns.push(formatShortTime(resolvedIn));
          if (resolvedOut && resolvedOut !== '—') {
            pmOuts.push(formatShortTime(resolvedOut));
          }
        }
      }

      lunchDeductedMins += lunchMins;
      netMinutes += durationMins;
      if (s.notes) notesSet.add(s.notes);
    });

    const amIn = amIns[0] || '';
    const amOut = amOuts[amOuts.length - 1] || '';
    const pmIn = pmIns[0] || '';
    const pmOut = pmOuts[pmOuts.length - 1] || '';
    const netDisplay =
      netMinutes > 0
        ? formatDurationCompact(netMinutes)
        : hasActiveDuty
        ? 'On Duty'
        : '0m';
    const baseRemark =
      notesSet.size > 0
        ? Array.from(notesSet).join('; ')
        : `${daySessions.length} shift(s)`;
    const remarks =
      hasEarlyIn && !/8:00/i.test(baseRemark)
        ? `${baseRemark} (Counted from 8:00 AM)`
        : baseRemark;

    if (netMinutes > 0) {
      totalRenderedDays++;
      totalLunchMinutes += lunchDeductedMins;
      totalNetMinutes += netMinutes;
    }

    rows.push({
      day,
      dateStr,
      dateLabel: formatCompactDateLabel(year, monthIndex, day, spansMultipleYears),
      weekday,
      isWeekend,
      amIn,
      amOut,
      pmIn,
      pmOut,
      lunchDeductedMins,
      netMinutes,
      netDisplay,
      remarks,
    });
  });

  const totalH = Math.floor(totalNetMinutes / 60);
  const totalM = totalNetMinutes % 60;

  const consolidatedDataset: DTRTemplateData = {
    monthLabel: periodLabel,
    periodPrefix,
    yearMonth: sortedMonths.join('_'),
    daysInMonth: rows.length,
    compactRecordedOnly: true,
    spansMultipleYears,
    scholarName,
    studentId,
    affiliation,
    program,
    unit,
    assignedShift,
    targetGoalHours,
    rows,
    totalRenderedDays,
    totalLunchMinutes,
    totalNetMinutes,
    totalNetHoursDisplay: `${totalH}h ${totalM}m`,
    mode: 'scholar_logs',
  };

  return { datasets: [consolidatedDataset], semesterTitle: derivedSemester };
}

/**
 * Shared Portrait A4 Daily Time Record (DTR) PDF Renderer used for both
 * Test DTR Templates and Official Student Exported DTRs for complete consistency.
 */
async function renderUnifiedDTRDocument(
  datasets: DTRTemplateData[],
  opts: {
    includeWatermark: boolean;
    includeLunch: boolean;
    semesterTitle?: string;
    cumulativeSummaryDisplay?: string;
    exportMeta?: ExportMetadata;
  }
): Promise<jsPDF> {
  const { includeWatermark, includeLunch, semesterTitle, cumulativeSummaryDisplay, exportMeta } = opts;
  const signatories = settingsService.getSignatories();
  const orgConfig = settingsService.getOrgConfig();
  const settings = settingsService.getSettings();
  const logoAsset = await loadOriginalPuLogo();

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const activeTermText = semesterTitle || settings.semesterTitle || 'Current Academic Term';
  const issuingOffice = exportMeta?.office?.trim() || orgConfig.officeName || 'Office of Strategic Communications';

  datasets.forEach((data, idx) => {
    if (idx > 0) {
      doc.addPage();
    }

    // -------------------------------------------------------------
    // 1. TOP INSTITUTIONAL BANNER & FORM HEADER
    // -------------------------------------------------------------
    doc.setFillColor(16, 120, 85);
    doc.rect(0, 0, pageWidth, 4.5, 'F');

    doc.setFillColor(246, 250, 249);
    doc.setDrawColor(205, 220, 215);
    doc.rect(12, 8, pageWidth - 24, 21, 'FD');

    let headerTextX = 15;
    if (logoAsset) {
      const logoH = 16.5;
      const logoW = logoH * logoAsset.aspectRatio;
      doc.addImage(logoAsset.dataUrl, 'PNG', 14.5, 10.25, logoW, logoH, 'PU_HEADER_LOGO', 'FAST');
      headerTextX = 14.5 + logoW + 3.5;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(16, 120, 85);
    doc.text(
      `${issuingOffice.toUpperCase()}${orgConfig.officeCode ? ` (${orgConfig.officeCode})` : ''}`,
      headerTextX,
      13.5
    );

    const roleLabel = (data.affiliation || 'Scholar').trim().toUpperCase();
    const dtrHeaderTitle = `DAILY TIME RECORD (DTR) - ${roleLabel}`;
    doc.setFontSize(dtrHeaderTitle.length > 38 ? 10 : 12);
    doc.setTextColor(22, 32, 38);
    doc.text(dtrHeaderTitle, headerTextX, 19.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(90, 105, 115);
    doc.text(
      `${activeTermText}  |  Duty Start: 8:00 AM (Early In)  |  12:00 PM – 1:00 PM Lunch Excluded`,
      headerTextX,
      25
    );

    // Top-right badge (only shown for Test Template watermark mode)
    if (includeWatermark) {
      doc.setFillColor(217, 119, 6); // Amber badge
      doc.roundedRect(pageWidth - 52, 11, 37, 6.5, 1.5, 1.5, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(255, 255, 255);
      doc.text('TEST TEMPLATE', pageWidth - 46.5, 15.5);
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(55, 70, 80);
    doc.text(
      `${data.periodPrefix || 'Month:'} ${data.monthLabel.toUpperCase()}`,
      pageWidth - 15,
      includeWatermark ? 23.5 : 19.5,
      { align: 'right' }
    );

    // -------------------------------------------------------------
    // 2. SCHOLAR / PERSONNEL DETAILS GRID
    // -------------------------------------------------------------
    const infoY = 31.5;
    doc.setFillColor(250, 252, 252);
    doc.setDrawColor(215, 224, 224);
    doc.roundedRect(12, infoY, pageWidth - 24, 17, 1.5, 1.5, 'FD');

    doc.setFontSize(7.5);
    // Left Column
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(95, 110, 120);
    doc.text('NAME:', 15, infoY + 5.2);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(20, 30, 38);
    doc.text(data.scholarName, 31, infoY + 5.2);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(95, 110, 120);
    doc.text('ID NO.:', 15, infoY + 10.2);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(35, 45, 55);
    doc.text(data.studentId, 31, infoY + 10.2);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(95, 110, 120);
    doc.text('PROGRAM:', 15, infoY + 15);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(35, 45, 55);
    doc.text(data.program, 33, infoY + 15);

    // Right Column
    const rightColX = 112;
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(95, 110, 120);
    doc.text('ROLE / TYPE:', rightColX, infoY + 5.2);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(16, 110, 80);
    doc.text(data.affiliation, rightColX + 23, infoY + 5.2);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(95, 110, 120);
    doc.text('TARGET GOAL:', rightColX, infoY + 10.2);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(35, 45, 55);
    doc.text(`${data.targetGoalHours} Hours / Cycle`, rightColX + 25, infoY + 10.2);

    // -------------------------------------------------------------
    // 3. DTR SCHEDULE TABLE (COMPACT RECORDED DAYS OR 31-DAY FORM)
    // -------------------------------------------------------------
    const useDateLabel = Boolean(data.compactRecordedOnly);
    const firstColHeader = useDateLabel ? 'Date' : 'Day';
    const firstColWidth = useDateLabel
      ? 28
      : includeLunch
      ? 10
      : 11;

    const columns = includeLunch
      ? [
          { header: firstColHeader, dataKey: 'day' },
          { header: 'Weekday', dataKey: 'weekday' },
          { header: 'A.M. Arrival', dataKey: 'amIn' },
          { header: 'A.M. Departure', dataKey: 'amOut' },
          { header: 'P.M. Arrival', dataKey: 'pmIn' },
          { header: 'P.M. Departure', dataKey: 'pmOut' },
          { header: 'Lunch', dataKey: 'lunch' },
          { header: 'Net Hours', dataKey: 'net' },
          { header: 'Remarks / Initials', dataKey: 'remarks' },
        ]
      : [
          { header: firstColHeader, dataKey: 'day' },
          { header: 'Weekday', dataKey: 'weekday' },
          { header: 'A.M. Arrival', dataKey: 'amIn' },
          { header: 'A.M. Departure', dataKey: 'amOut' },
          { header: 'P.M. Arrival', dataKey: 'pmIn' },
          { header: 'P.M. Departure', dataKey: 'pmOut' },
          { header: 'Net Hours', dataKey: 'net' },
          { header: 'Remarks / Initials', dataKey: 'remarks' },
        ];

    const bodyRows =
      data.rows.length > 0
        ? data.rows.map((r) => ({
            day: useDateLabel ? r.dateLabel || r.dateStr : String(r.day).padStart(2, '0'),
            weekday: r.weekday,
            amIn: r.amIn,
            amOut: r.amOut,
            pmIn: r.pmIn,
            pmOut: r.pmOut,
            lunch: r.lunchDeductedMins > 0 ? `${r.lunchDeductedMins}m` : '',
            net: r.netDisplay,
            remarks: r.remarks,
          }))
        : [
            {
              day: '—',
              weekday: '—',
              amIn: '',
              amOut: '',
              pmIn: '',
              pmOut: '',
              lunch: '',
              net: '0h 0m',
              remarks: 'No recorded duty shifts for this period',
            },
          ];

    const colStyles: Record<string, any> = includeLunch
      ? useDateLabel
        ? {
            day: { halign: 'center', cellWidth: firstColWidth, fontStyle: 'bold' },
            weekday: { halign: 'center', cellWidth: 18 },
            amIn: { halign: 'center', cellWidth: 17.5 },
            amOut: { halign: 'center', cellWidth: 18.5 },
            pmIn: { halign: 'center', cellWidth: 17.5 },
            pmOut: { halign: 'center', cellWidth: 18.5 },
            lunch: { halign: 'center', cellWidth: 12, textColor: [180, 95, 20] },
            net: { halign: 'center', cellWidth: 17, fontStyle: 'bold', textColor: [16, 110, 80] },
            remarks: { cellWidth: 39 },
          }
        : {
            day: { halign: 'center', cellWidth: 10, fontStyle: 'bold' },
            weekday: { halign: 'center', cellWidth: 18 },
            amIn: { halign: 'center', cellWidth: 21 },
            amOut: { halign: 'center', cellWidth: 22 },
            pmIn: { halign: 'center', cellWidth: 21 },
            pmOut: { halign: 'center', cellWidth: 22 },
            lunch: { halign: 'center', cellWidth: 13, textColor: [180, 95, 20] },
            net: { halign: 'center', cellWidth: 20, fontStyle: 'bold', textColor: [16, 110, 80] },
            remarks: { cellWidth: 39 },
          }
      : useDateLabel
      ? {
          day: { halign: 'center', cellWidth: 28, fontStyle: 'bold' },
          weekday: { halign: 'center', cellWidth: 18 },
          amIn: { halign: 'center', cellWidth: 19 },
          amOut: { halign: 'center', cellWidth: 20 },
          pmIn: { halign: 'center', cellWidth: 19 },
          pmOut: { halign: 'center', cellWidth: 20 },
          net: { halign: 'center', cellWidth: 19, fontStyle: 'bold', textColor: [16, 110, 80] },
          remarks: { cellWidth: 43 },
        }
      : {
          day: { halign: 'center', cellWidth: 11, fontStyle: 'bold' },
          weekday: { halign: 'center', cellWidth: 18 },
          amIn: { halign: 'center', cellWidth: 23 },
          amOut: { halign: 'center', cellWidth: 24 },
          pmIn: { halign: 'center', cellWidth: 23 },
          pmOut: { halign: 'center', cellWidth: 24 },
          net: { halign: 'center', cellWidth: 22, fontStyle: 'bold', textColor: [16, 110, 80] },
          remarks: { cellWidth: 41 },
        };

    autoTable(doc, {
      startY: 51,
      columns,
      body: bodyRows,
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 6.8,
        cellPadding: useDateLabel && bodyRows.length <= 24 ? 1.45 : 1.15,
        minCellHeight: useDateLabel && bodyRows.length <= 24 ? 5.6 : 4.9,
        textColor: [30, 40, 48],
        lineColor: [205, 214, 218],
        lineWidth: 0.15,
        valign: 'middle',
      },
      headStyles: {
        fillColor: [16, 85, 60],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 6.8,
        halign: 'center',
        cellPadding: 1.5,
      },
      columnStyles: colStyles,
      didParseCell: (hookData) => {
        if (hookData.section === 'body') {
          const rowInfo = data.rows[hookData.row.index];
          if (rowInfo?.isWeekend) {
            hookData.cell.styles.fillColor = [242, 245, 247];
            if (hookData.column.dataKey === 'remarks' || hookData.column.dataKey === 'weekday') {
              hookData.cell.styles.textColor = [120, 130, 140];
              hookData.cell.styles.fontStyle = 'italic';
            }
          }
        }
      },
      margin: { left: 12, right: 12, bottom: 53 },
    });

    // -------------------------------------------------------------
    // 4. TOTALS SUMMARY BAR & ATTESTATION / SIGNATURES (BOTTOM-ANCHORED)
    // -------------------------------------------------------------
    const finalY = (doc as any).lastAutoTable?.finalY || 222;
    const anchoredBottomY = pageHeight - 50;
    let footerStartY = anchoredBottomY;
    if (finalY + 3 > anchoredBottomY) {
      doc.addPage();
      footerStartY = anchoredBottomY;
    }

    // Totals summary bar
    doc.setFillColor(240, 247, 244);
    doc.setDrawColor(170, 210, 195);
    doc.roundedRect(12, footerStartY, pageWidth - 24, 9, 1.2, 1.2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(16, 90, 62);
    const totalDaysText = data.mode === 'blank' ? '___ Days' : `${data.totalRenderedDays} Days`;
    const lunchTotalText =
      data.mode === 'blank'
        ? '___ mins'
        : `${Math.floor(data.totalLunchMinutes / 60)}h ${data.totalLunchMinutes % 60}m`;

    const netHoursLabel =
      datasets.length > 1 && cumulativeSummaryDisplay
        ? `MONTH: ${data.totalNetHoursDisplay}  |  ALL: ${cumulativeSummaryDisplay}`
        : `TOTAL NET DUTY HOURS: ${data.totalNetHoursDisplay}`;

    doc.text(`TOTAL ACTIVE DUTY DAYS: ${totalDaysText}`, 16, footerStartY + 5.7);
    doc.text(`LUNCH EXCLUDED: ${lunchTotalText}`, 78, footerStartY + 5.7);
    doc.text(netHoursLabel, pageWidth - 16, footerStartY + 5.7, { align: 'right' });

    // Certification clause
    const certY = footerStartY + 14;
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(6.8);
    doc.setTextColor(85, 98, 108);
    doc.text(
      'I CERTIFY on my honor that the above is a true and correct report of the hours of duty performed, record of which was made daily at the time of arrival and departure from the office.',
      pageWidth / 2,
      certY,
      { align: 'center', maxWidth: pageWidth - 28 }
    );

    // Two signature columns: Scholar & Office Lead
    const sigLineY = certY + 14;
    const colW = 68;

    // 1. Scholar / Preparer
    doc.setDrawColor(160, 172, 180);
    doc.line(14, sigLineY, 14 + colW, sigLineY);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(35, 45, 52);
    doc.text(data.scholarName.slice(0, 34), 14, sigLineY + 4);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(100, 112, 122);
    doc.text(signatories.preparerLabel || 'PREPARED BY (STUDENT)', 14, sigLineY + 7.5);

    // 2. Office Lead
    const rightX = pageWidth - 14 - colW;
    doc.line(rightX, sigLineY, rightX + colW, sigLineY);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(35, 45, 52);
    doc.text(signatories.officeLeadName || 'Kristoffer John Panem', rightX, sigLineY + 4);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(100, 112, 122);
    doc.text(signatories.officeLeadTitle || 'OFFICE LEAD APPROVAL', rightX, sigLineY + 7.5);
  });

  // -------------------------------------------------------------
  // 5. ORIGINAL PU LOGO OVERLAY, OPTIONAL WATERMARK & PAGE FOOTER
  // -------------------------------------------------------------
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);

    if (logoAsset) {
      const overlayW = 120;
      const overlayH = overlayW / logoAsset.aspectRatio;
      const overlayX = (pageWidth - overlayW) / 2;
      const overlayY = (pageHeight - overlayH) / 2;
      doc.saveGraphicsState();
      doc.setGState(new (doc as any).GState({ opacity: 0.09 }));
      doc.addImage(logoAsset.dataUrl, 'PNG', overlayX, overlayY, overlayW, overlayH, 'PU_OVERLAY_LOGO', 'FAST');
      doc.restoreGraphicsState();
    }

    if (includeWatermark) {
      doc.saveGraphicsState();
      doc.setGState(new (doc as any).GState({ opacity: 0.07 }));
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(38);
      doc.setTextColor(217, 119, 6);
      doc.text('TEST TEMPLATE', pageWidth / 2, pageHeight * 0.74, {
        align: 'center',
        angle: 35,
      });
      doc.restoreGraphicsState();
    }

    doc.setDrawColor(220, 226, 230);
    doc.line(12, pageHeight - 9, pageWidth - 12, pageHeight - 9);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(115, 125, 135);
    if (exportMeta) {
      doc.text(
        `Exported By: ${exportMeta.exportedBy}  |  ${exportMeta.office}  |  Time Exported: ${exportMeta.exportedAt}`,
        12,
        pageHeight - 5,
        { maxWidth: pageWidth - 44 }
      );
    }
    doc.setTextColor(130, 140, 148);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - 12, pageHeight - 5, { align: 'right' });
  }

  return doc;
}


export const pdfReportService = {
  /**
   * Generates and downloads an Executive Duty Hours Summary & Clearance Accomplishment Report in PDF format
   */
  generateDutyHoursSummaryPDF(
    summaries: ScholarDutySummary[],
    period: string,
    systemTargetGoalHours = 50,
    exportMeta?: ExportMetadata
  ) {
    // Landscape A4 for ample width: 297mm x 210mm
    const doc = new jsPDF({
      orientation: 'landscape',
      unit: 'mm',
      format: 'a4',
    });

    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const generatedAt = new Date().toLocaleString('en-US', {
      dateStyle: 'full',
      timeStyle: 'medium',
    });

    // -------------------------------------------------------------
    // 1. INSTITUTIONAL HEADER & BANNER
    // -------------------------------------------------------------
    doc.setFillColor(16, 120, 85); // Emerald green
    doc.rect(0, 0, pageWidth, 5, 'F');

    // Header container
    doc.setFillColor(248, 250, 250);
    doc.rect(14, 10, pageWidth - 28, 26, 'F');
    doc.setDrawColor(210, 220, 220);
    doc.rect(14, 10, pageWidth - 28, 26, 'S');

    // Office & Report Titles
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(16, 120, 85);
    doc.text('OFFICE OF STRATEGIC COMMUNICATIONS (OSC) • OSC DUTY ATTENDANCE MONITORING', 18, 16);

    doc.setFontSize(14);
    doc.setTextColor(24, 34, 40);
    doc.text('DUTY HOURS SUMMARY & CLEARANCE ACCOMPLISHMENT REPORT', 18, 23);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(90, 105, 115);
    const periodDisplay = period === 'all' ? 'All Historic Records' : period.replace('-', ' ').toUpperCase();
    doc.text(
      `Reporting Scope: ${periodDisplay}  |  Duty Goal: ${systemTargetGoalHours}h  |  Start: 8:00 AM (Early In)  |  12:00 PM – 1:00 PM Lunch Excluded`,
      18,
      29
    );

    // Document Code Badge (Top right)
    doc.setFillColor(16, 120, 85);
    doc.roundedRect(pageWidth - 62, 14, 44, 7, 1.5, 1.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(255, 255, 255);
    doc.text('OFFICIAL RECORD', pageWidth - 57, 18.8);

    // -------------------------------------------------------------
    // 2. EXECUTIVE KPI SUMMARY METRICS (4 CARDS)
    // -------------------------------------------------------------
    const totalMinutes = summaries.reduce((acc, curr) => acc + curr.totalMinutes, 0);
    const totalHours = Math.floor(totalMinutes / 60);
    const remainingMins = totalMinutes % 60;
    const totalShifts = summaries.reduce((acc, curr) => acc + curr.completedShiftsCount, 0);
    const clearedScholars = summaries.filter(
      (s) => s.totalMinutes >= (s.targetDutyHours || systemTargetGoalHours) * 60
    ).length;
    const clearancePercentage = summaries.length > 0 ? Math.round((clearedScholars / summaries.length) * 100) : 0;
    const totalLunchDeducted = summaries.reduce((acc, curr) => acc + (curr.totalLunchDeductedMinutes || 0), 0);
    const lunchHours = Math.floor(totalLunchDeducted / 60);
    const lunchMins = totalLunchDeducted % 60;

    const kpiY = 40;
    const kpiWidth = (pageWidth - 28 - 9) / 4;
    const kpiHeight = 16;

    const kpis = [
      {
        label: 'TOTAL SCHOLARS / VOLUNTEERS',
        value: `${summaries.length} Profiles`,
        sub: 'Enrolled in active roster',
        fill: [240, 246, 244],
        border: [180, 215, 200],
        color: [16, 110, 80],
      },
      {
        label: 'NET DUTY HOURS RENDERED',
        value: `${totalHours}h ${remainingMins}m`,
        sub: 'Excl. 12:00 PM – 1:00 PM lunch',
        fill: [243, 248, 252],
        border: [190, 215, 235],
        color: [20, 95, 160],
      },
      {
        label: 'COMPLETED DUTY SHIFTS',
        value: `${totalShifts} Shifts`,
        sub: `Lunch break waived: ${lunchHours}h ${lunchMins}m`,
        fill: [246, 244, 252],
        border: [210, 200, 235],
        color: [100, 60, 160],
      },
      {
        label: 'DUTY CLEARANCE RATE',
        value: `${clearedScholars} of ${summaries.length} (${clearancePercentage}%)`,
        sub: `Target: ${systemTargetGoalHours}h baseline requirement`,
        fill: [254, 248, 240],
        border: [240, 215, 180],
        color: [180, 95, 20],
      },
    ];

    kpis.forEach((kpi, idx) => {
      const x = 14 + idx * (kpiWidth + 3);
      doc.setFillColor(kpi.fill[0], kpi.fill[1], kpi.fill[2]);
      doc.setDrawColor(kpi.border[0], kpi.border[1], kpi.border[2]);
      doc.roundedRect(x, kpiY, kpiWidth, kpiHeight, 1.5, 1.5, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(100, 110, 120);
      doc.text(kpi.label, x + 3.5, kpiY + 4.5);

      doc.setFontSize(11);
      doc.setTextColor(kpi.color[0], kpi.color[1], kpi.color[2]);
      doc.text(kpi.value, x + 3.5, kpiY + 10);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(110, 125, 135);
      doc.text(kpi.sub, x + 3.5, kpiY + 14);
    });

    // -------------------------------------------------------------
    // 2.5 VISUAL GRAPH REPORT SUMMARY: CLEARANCE COHORT DISTRIBUTION
    // -------------------------------------------------------------
    const cohortTotal = summaries.length || 1;
    let cntCleared = 0;
    let cntNear = 0;
    let cntSteady = 0;
    let cntDev = 0;
    let cntStarter = 0;

    summaries.forEach((s) => {
      const g = s.targetDutyHours || systemTargetGoalHours;
      const pct = (s.totalMinutes / (g * 60)) * 100;
      if (pct >= 100) cntCleared++;
      else if (pct >= 75) cntNear++;
      else if (pct >= 50) cntSteady++;
      else if (pct >= 25) cntDev++;
      else cntStarter++;
    });

    const barY = 58;
    const barW = pageWidth - 28;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(80, 95, 105);
    doc.text('VISUAL CLEARANCE COHORT DISTRIBUTION & TARGET GOAL PROGRESSION:', 14, barY);

    const segments = [
      { label: `Cleared (100%+) [${cntCleared}]`, count: cntCleared, color: [16, 185, 129] },
      { label: `Near (75-99%) [${cntNear}]`, count: cntNear, color: [6, 182, 212] },
      { label: `Steady (50-74%) [${cntSteady}]`, count: cntSteady, color: [59, 130, 246] },
      { label: `Developing (25-49%) [${cntDev}]`, count: cntDev, color: [245, 158, 11] },
      { label: `<25% [${cntStarter}]`, count: cntStarter, color: [148, 163, 184] },
    ];

    let curX = 14;
    const barHeight = 4.2;
    const barTop = barY + 1.8;

    // Background track
    doc.setFillColor(235, 240, 242);
    doc.roundedRect(14, barTop, barW, barHeight, 1, 1, 'F');

    segments.forEach((seg) => {
      if (seg.count > 0) {
        const segWidth = (seg.count / cohortTotal) * barW;
        doc.setFillColor(seg.color[0], seg.color[1], seg.color[2]);
        doc.rect(curX, barTop, segWidth, barHeight, 'F');
        curX += segWidth;
      }
    });

    // Legend
    let legendX = 14;
    doc.setFontSize(6);
    segments.forEach((seg) => {
      doc.setFillColor(seg.color[0], seg.color[1], seg.color[2]);
      doc.circle(legendX + 1.5, barTop + barHeight + 3, 1, 'F');
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(90, 100, 110);
      doc.text(seg.label, legendX + 4, barTop + barHeight + 4);
      legendX += 48;
    });

    // -------------------------------------------------------------
    // 3. MAIN TABLE OF SCHOLARS WITH ORGANIZED COLUMN STRUCTURE
    // -------------------------------------------------------------
    const tableColumns = [
      { header: '#', dataKey: 'index' },
      { header: 'Scholar Name', dataKey: 'name' },
      { header: 'Student ID', dataKey: 'studentId' },
      { header: 'Classification', dataKey: 'affiliation' },
      { header: 'Program / Academic Course', dataKey: 'program' },
      { header: 'Completed Shifts', dataKey: 'shifts' },
      { header: 'Total Net Hours', dataKey: 'hours' },
      { header: 'Lunch Deducted', dataKey: 'lunchDeducted' },
      { header: 'Target Goal', dataKey: 'goal' },
      { header: 'Clearance Status', dataKey: 'status' },
      { header: 'Current Desk State', dataKey: 'current' },
    ];

    const tableRows = summaries.map((s, index) => {
      const goal = s.targetDutyHours || systemTargetGoalHours;
      const isMet = s.totalMinutes >= goal * 60;
      const pct = Math.min(100, Math.round((s.totalMinutes / (goal * 60)) * 100));
      const statusText = isMet ? `[CLEARED] ${pct}%` : `In Progress: ${pct}% (${s.totalHoursDisplay} / ${goal}h)`;
      const lunchD = s.totalLunchDeductedMinutes && s.totalLunchDeductedMinutes > 0
        ? `${Math.floor(s.totalLunchDeductedMinutes / 60)}h ${s.totalLunchDeductedMinutes % 60}m`
        : '0m';

      return {
        index: (index + 1).toString(),
        name: s.name + (s.confidential ? ' [CONFIDENTIAL]' : ''),
        studentId: s.confidential ? maskStudentId(s.studentId, true) : s.studentId,
        affiliation: s.affiliationType === 'Both' ? 'Scholar & Volunteer' : s.affiliationType || 'Scholar',
        program: s.program || 'OSC Duty Scholar',
        shifts: `${s.completedShiftsCount} shifts`,
        hours: s.totalHoursDisplay,
        lunchDeducted: lunchD,
        goal: `${goal} hrs`,
        status: statusText,
        current: s.isCurrentlyOnDuty ? `On Duty (In: ${s.activeSince || 'Now'})` : 'Off Duty',
      };
    });

    autoTable(doc, {
      startY: 72,
      columns: tableColumns,
      body: tableRows,
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 7.5,
        cellPadding: 2.2,
        textColor: [35, 45, 50],
        lineColor: [225, 230, 232],
        lineWidth: 0.15,
        valign: 'middle',
      },
      headStyles: {
        fillColor: [16, 85, 60], // Institutional dark green
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 7.5,
        halign: 'left',
      },
      columnStyles: {
        index: { halign: 'center', cellWidth: 8 },
        name: { fontStyle: 'bold', cellWidth: 36 },
        studentId: { cellWidth: 24 },
        affiliation: { cellWidth: 24 },
        program: { cellWidth: 38 },
        shifts: { halign: 'center', cellWidth: 18 },
        hours: { halign: 'center', fontStyle: 'bold', cellWidth: 22, textColor: [16, 110, 80] },
        lunchDeducted: { halign: 'center', cellWidth: 20 },
        goal: { halign: 'center', cellWidth: 16 },
        status: { cellWidth: 38 },
        current: { cellWidth: 25 },
      },
      alternateRowStyles: {
        fillColor: [250, 252, 252],
      },
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.dataKey === 'status') {
          const raw = String(data.cell.raw || '');
          if (raw.startsWith('[CLEARED]')) {
            data.cell.styles.textColor = [16, 125, 65];
            data.cell.styles.fontStyle = 'bold';
          } else {
            data.cell.styles.textColor = [180, 100, 20];
          }
        }
        if (data.section === 'body' && data.column.dataKey === 'current') {
          const raw = String(data.cell.raw || '');
          if (raw.startsWith('On Duty')) {
            data.cell.styles.textColor = [16, 125, 65];
            data.cell.styles.fontStyle = 'bold';
          }
        }
      },
      margin: { left: 14, right: 14, bottom: 26 },
    });

    // -------------------------------------------------------------
    // 4. SIGNATURES & OFFICIAL ATTESTATION SECTION
    // -------------------------------------------------------------
    const finalY = (doc as any).lastAutoTable?.finalY || 160;
    const signY = finalY + 12 < pageHeight - 32 ? finalY + 12 : pageHeight - 32;

    if (finalY > pageHeight - 32) {
      doc.addPage();
    }

    const effectiveSignY = finalY > pageHeight - 32 ? 25 : signY;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(60, 75, 85);

    const signatories = settingsService.getSignatories();
    const orgConfig = settingsService.getOrgConfig();

    // Left Signature: Prepared by
    const sigColWidth = 75;
    doc.setDrawColor(180, 190, 195);
    doc.line(18, effectiveSignY + 10, 18 + sigColWidth, effectiveSignY + 10);
    doc.text(signatories.supervisorTitle || 'PREPARED & VERIFIED BY:', 18, effectiveSignY + 14);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 115, 125);
    doc.text(signatories.supervisorName || 'OSC Duty Scholar Attendance Supervisor', 18, effectiveSignY + 18);
    doc.text('Date: ________________________', 18, effectiveSignY + 22);

    // Right Signature: Approved by
    const rightX = pageWidth - 18 - sigColWidth;
    doc.line(rightX, effectiveSignY + 10, rightX + sigColWidth, effectiveSignY + 10);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(40, 50, 60);
    doc.text(signatories.officeLeadName || 'Kristoffer John Panem', rightX, effectiveSignY + 14);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(80, 95, 105);
    doc.text(signatories.officeLeadTitle || 'OFFICE LEAD CLEARANCE APPROVAL', rightX, effectiveSignY + 18);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 115, 125);
    doc.text(signatories.officeDepartmentName || orgConfig.officeName || 'Office of Strategic Communications', rightX, effectiveSignY + 22);
    doc.text('Date: ________________________', rightX, effectiveSignY + 26);

    // -------------------------------------------------------------
    // 5. FOOTER & PAGE NUMBERING ON ALL PAGES
    // -------------------------------------------------------------
    const totalPages = doc.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
      doc.setPage(i);
      doc.setDrawColor(220, 225, 228);
      doc.line(14, pageHeight - 10, pageWidth - 14, pageHeight - 10);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(130, 140, 145);
      const exportFooterSuffix = exportMeta
        ? `Exported By: ${exportMeta.exportedBy} (${exportMeta.office}) at ${exportMeta.exportedAt}`
        : 'Office of Strategic Communications (OSC) • Official Accomplishment Report (12PM–1PM Lunch Excluded)';
      doc.text(exportFooterSuffix, 14, pageHeight - 6);
      doc.text(
        `Page ${i} of ${totalPages}`,
        pageWidth - 26,
        pageHeight - 6
      );
    }

    const safePeriod = period.replace(/[^a-zA-Z0-9_-]/g, '_');
    doc.save(`OSC_Duty_Hours_Summary_Report_${safePeriod}.pdf`);
  },

  /**
   * Generates and downloads an Official Attendance Audit Report in PDF format
   * containing:
   * 1. Institutional Header & Policy Notice (12PM–1PM Lunch Break strictly excluded)
   * 2. Executive KPI Cards
   * 3. PART I: OVERALL REPORT PER STUDENT / SCHOLAR (Shift counts, net duty hours, clearance status)
   * 4. PART II: DAILY DUTY TOTALS PER STUDENT (Total per day hours with lunch break excluded)
   * 5. PART III: ITEMIZED ATTENDANCE LOG AUDIT TRAIL (Exact Time In & Time Out timestamps)
   * 6. Official Signatures and Attestation
   */
  generateAttendanceLogsPDF(
    logs: AttendanceLog[],
    filterScopeText = 'All Records',
    scholarsList?: Scholar[],
    systemTargetGoalHours = 50,
    exportMeta?: ExportMetadata
  ) {
    const doc = new jsPDF({
      orientation: 'landscape',
      unit: 'mm',
      format: 'a4',
    });

    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const generatedAt = new Date().toLocaleString('en-US', {
      dateStyle: 'full',
      timeStyle: 'medium',
    });

    const allRosterScholars = scholarsList || rosterService.getScholars();

    // -------------------------------------------------------------
    // 1. INSTITUTIONAL HEADER & BANNER
    // -------------------------------------------------------------
    doc.setFillColor(16, 120, 85); // Emerald top accent
    doc.rect(0, 0, pageWidth, 5, 'F');

    // Header container
    doc.setFillColor(248, 250, 250);
    doc.rect(14, 10, pageWidth - 28, 26, 'F');
    doc.setDrawColor(210, 220, 220);
    doc.rect(14, 10, pageWidth - 28, 26, 'S');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(16, 120, 85);
    doc.text('OFFICE OF STRATEGIC COMMUNICATIONS (OSC) • OSC DUTY ATTENDANCE MONITORING', 18, 16);

    doc.setFontSize(13.5);
    doc.setTextColor(24, 34, 40);
    doc.text('OFFICIAL DUTY ATTENDANCE LOG & STUDENT ACCOMPLISHMENT AUDIT REPORT', 18, 23);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(85, 100, 110);
    doc.text(
      `Filter Scope: ${filterScopeText}  |  Start: 8:00 AM (Early In)  |  12:00 PM – 1:00 PM Lunch Excluded  |  Generated: ${generatedAt}`,
      18,
      29
    );

    // Official Audit Badge (top right)
    doc.setFillColor(16, 120, 85);
    doc.roundedRect(pageWidth - 62, 14, 44, 7, 1.5, 1.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(255, 255, 255);
    doc.text('AUDIT RECORD (PDF)', pageWidth - 58, 18.8);

    // -------------------------------------------------------------
    // 2. EXECUTIVE KPI OVERVIEW CARDS
    // -------------------------------------------------------------
    const dailyDutyTotals = attendanceService.getDailyDutyTotals(allRosterScholars, logs, true);
    const isCompleted = (l: AttendanceLog): boolean => {
      if (l.action === 'TIME OUT') return true;
      return Boolean(l.timeIn && l.timeOut && l.timeIn !== '—' && l.timeOut !== '—' && l.timeIn !== l.timeOut);
    };
    const timeOutCount = logs.filter(isCompleted).length;
    const timeInCount = logs.length - timeOutCount;
    const totalMinutes = dailyDutyTotals.reduce((acc, curr) => acc + curr.netMinutes, 0);
    const totalHours = Math.floor(totalMinutes / 60);
    const remMins = totalMinutes % 60;

    const totalLunchDeducted = dailyDutyTotals.reduce((acc, curr) => acc + curr.lunchDeductedMinutes, 0);
    const totalLunchHours = Math.floor(totalLunchDeducted / 60);
    const totalLunchMins = totalLunchDeducted % 60;

    // Distinct students present in logs
    const studentIdsInLogs = new Set(logs.map((l) => l.scholarId));
    const activeScholarsCount = studentIdsInLogs.size;

    const kpiY = 40;
    const kpiWidth = (pageWidth - 28 - 9) / 4;
    const kpiHeight = 15;

    const metrics = [
      {
        label: 'TOTAL ATTENDANCE SCANS',
        val: `${logs.length} Records`,
        sub: `${timeInCount} Time In • ${timeOutCount} Time Out`,
        fill: [240, 246, 244],
        border: [180, 215, 200],
        color: [16, 110, 80],
      },
      {
        label: 'PARTICIPATING STUDENTS',
        val: `${activeScholarsCount} Profiles`,
        sub: 'Scholars & Volunteers logged',
        fill: [243, 248, 252],
        border: [190, 215, 235],
        color: [20, 95, 160],
      },
      {
        label: 'TOTAL NET DUTY HOURS',
        val: `${totalHours}h ${remMins}m`,
        sub: 'Shift total (excl. 12-1PM lunch)',
        fill: [246, 244, 252],
        border: [210, 200, 235],
        color: [100, 60, 160],
      },
      {
        label: 'LUNCH BREAK EXCLUDED',
        val: `${totalLunchHours}h ${totalLunchMins}m`,
        sub: '12:00 PM – 1:00 PM uncounted',
        fill: [254, 248, 240],
        border: [240, 215, 180],
        color: [180, 95, 20],
      },
    ];

    metrics.forEach((m, idx) => {
      const x = 14 + idx * (kpiWidth + 3);
      doc.setFillColor(m.fill[0], m.fill[1], m.fill[2]);
      doc.setDrawColor(m.border[0], m.border[1], m.border[2]);
      doc.roundedRect(x, kpiY, kpiWidth, kpiHeight, 1.5, 1.5, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(100, 110, 120);
      doc.text(m.label, x + 3.5, kpiY + 4.5);

      doc.setFontSize(10.5);
      doc.setTextColor(m.color[0], m.color[1], m.color[2]);
      doc.text(m.val, x + 3.5, kpiY + 9.5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(110, 125, 135);
      doc.text(m.sub, x + 3.5, kpiY + 13.5);
    });

    // -------------------------------------------------------------
    // 3. PART I: OVERALL REPORT PER STUDENT / SCHOLAR
    // -------------------------------------------------------------
    // Group logs to compute overall student metrics
    const studentMap = new Map<string, {
      scholarId: string;
      studentId: string;
      name: string;
      affiliation: string;
      program: string;
      targetDutyHours: number;
      completedShifts: number;
      netMinutes: number;
      lunchMinutes: number;
      isOnDuty: boolean;
      activeSince?: string;
    }>();

    // Seed studentMap with scholars in logs
    logs.forEach((l) => {
      if (!studentMap.has(l.scholarId)) {
        const found = allRosterScholars.find((s) => s.id === l.scholarId);
        studentMap.set(l.scholarId, {
          scholarId: l.scholarId,
          studentId: l.studentId || found?.studentId || '—',
          name: l.scholarName || found?.name || 'Scholar',
          affiliation: (l.affiliationType === 'Both' ? 'Scholar & Volunteer' : l.affiliationType) || found?.affiliationType || 'Scholar',
          program: l.program || found?.program || 'OSC Duty Scholar',
          targetDutyHours: found?.targetDutyHours || systemTargetGoalHours,
          completedShifts: 0,
          netMinutes: 0,
          lunchMinutes: 0,
          isOnDuty: false,
        });
      }
    });

    // If scholarsList is passed and filterScopeText includes All, ensure all scholars are shown
    if (studentMap.size === 0) {
      allRosterScholars.forEach((s) => {
        studentMap.set(s.id, {
          scholarId: s.id,
          studentId: s.studentId,
          name: s.name,
          affiliation: s.affiliationType === 'Both' ? 'Scholar & Volunteer' : s.affiliationType || 'Scholar',
          program: s.program || 'OSC Duty Scholar',
          targetDutyHours: s.targetDutyHours || systemTargetGoalHours,
          completedShifts: 0,
          netMinutes: 0,
          lunchMinutes: 0,
          isOnDuty: false,
        });
      });
    }

    // Accumulate shift stats per student from logs (using same per-day pairing as daily totals)
    studentMap.forEach((student, scholarId) => {
      const scholarLogs = logs
        .filter((l) => l.scholarId === scholarId)
        .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

      let pendingIn: AttendanceLog | null = null;
      for (const log of scholarLogs) {
        const hasExplicitPair =
          log.action === 'TIME IN' &&
          Boolean(log.timeIn && log.timeOut && log.timeIn !== '—' && log.timeOut !== '—' && log.timeIn !== log.timeOut);

        if (log.action === 'TIME IN' && !hasExplicitPair) {
          pendingIn = log;
        } else if (log.action === 'TIME OUT' || hasExplicitPair) {
          student.completedShifts++;
          if (pendingIn && pendingIn.date === log.date && log.action === 'TIME OUT') {
            let inDisp = pendingIn.timeIn || pendingIn.timeDisplay;
            const outDisp = log.timeOut || log.timeDisplay;
            if (inDisp && outDisp && inDisp === outDisp) {
              const outD = parseTimeToDate(log.date, outDisp);
              if (outD) {
                inDisp = formatTimeDisplay(new Date(outD.getFullYear(), outD.getMonth(), outD.getDate(), 8, 0, 0));
              }
            }
            const calc = calculateDutyDuration(inDisp, outDisp, inDisp, outDisp);
            student.netMinutes += calc.minutes;
            student.lunchMinutes += calc.lunchDeductedMinutes;
          } else {
            const times = attendanceService.getLogTimeDetails(log);
            student.netMinutes += times.durationMinutes;
            student.lunchMinutes += times.lunchDeductedMinutes;
          }
          pendingIn = null;
        }
      }

      // Check current duty status
      const todayLogs = attendanceService.getScholarLogsToday(scholarId);
      if (todayLogs.length > 0 && todayLogs[todayLogs.length - 1].action === 'TIME IN') {
        student.isOnDuty = true;
        student.activeSince = todayLogs[todayLogs.length - 1].timeDisplay;
      }
    });

    const studentSummaryRows = Array.from(studentMap.values())
      .sort((a, b) => b.netMinutes - a.netMinutes || a.name.localeCompare(b.name))
      .map((st, idx) => {
        const hours = Math.floor(st.netMinutes / 60);
        const mins = st.netMinutes % 60;
        const netHoursDisplay = hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;

        const lunchH = Math.floor(st.lunchMinutes / 60);
        const lunchM = st.lunchMinutes % 60;
        const lunchDisplay = st.lunchMinutes > 0 ? `${lunchH}h ${lunchM}m` : '0m';

        const goal = st.targetDutyHours || systemTargetGoalHours;
        const pct = Math.min(100, Math.round((st.netMinutes / (goal * 60)) * 100));
        const clearanceStatus = st.netMinutes >= goal * 60
          ? `[CLEARED] 100% (${netHoursDisplay})`
          : `In Progress: ${pct}% (${netHoursDisplay} / ${goal}h)`;

        return {
          index: (idx + 1).toString(),
          name: st.name,
          studentId: st.studentId,
          affiliation: st.affiliation,
          program: st.program,
          shifts: `${st.completedShifts} shifts`,
          netHours: netHoursDisplay,
          lunchDeducted: lunchDisplay,
          goal: `${goal} hrs`,
          clearance: clearanceStatus,
          status: st.isOnDuty ? `On Duty (${st.activeSince || 'Now'})` : 'Off Duty',
        };
      });

    const overallTableColumns = [
      { header: '#', dataKey: 'index' },
      { header: 'Student Full Name', dataKey: 'name' },
      { header: 'Student ID', dataKey: 'studentId' },
      { header: 'Classification', dataKey: 'affiliation' },
      { header: 'Program / Academic Course', dataKey: 'program' },
      { header: 'Completed Shifts', dataKey: 'shifts' },
      { header: 'Total Net Hours', dataKey: 'netHours' },
      { header: 'Lunch Deducted', dataKey: 'lunchDeducted' },
      { header: 'Target Goal', dataKey: 'goal' },
      { header: 'Clearance Accomplishment', dataKey: 'clearance' },
      { header: 'Current Status', dataKey: 'status' },
    ];

    // Section title
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(16, 85, 60);
    doc.text('PART I: OVERALL REPORT PER STUDENT / SCHOLAR (HOURS SUMMARY & CLEARANCE STATUS)', 14, 59);

    autoTable(doc, {
      startY: 61,
      columns: overallTableColumns,
      body: studentSummaryRows.length > 0 ? studentSummaryRows : [
        {
          index: '—',
          name: 'No attendance logs found in current scope',
          studentId: '—',
          affiliation: '—',
          program: '—',
          shifts: '0 shifts',
          netHours: '0m',
          lunchDeducted: '0m',
          goal: `${systemTargetGoalHours} hrs`,
          clearance: '0%',
          status: 'Off Duty',
        },
      ],
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 7.5,
        cellPadding: 2,
        textColor: [35, 45, 50],
        lineColor: [225, 230, 232],
        lineWidth: 0.15,
        valign: 'middle',
      },
      headStyles: {
        fillColor: [16, 85, 60],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 7.5,
        halign: 'left',
      },
      columnStyles: {
        index: { halign: 'center', cellWidth: 8 },
        name: { fontStyle: 'bold', cellWidth: 36 },
        studentId: { cellWidth: 24 },
        affiliation: { cellWidth: 24 },
        program: { cellWidth: 38 },
        shifts: { halign: 'center', cellWidth: 18 },
        netHours: { halign: 'center', fontStyle: 'bold', cellWidth: 22, textColor: [16, 110, 80] },
        lunchDeducted: { halign: 'center', cellWidth: 20 },
        goal: { halign: 'center', cellWidth: 16 },
        clearance: { cellWidth: 40 },
        status: { cellWidth: 23 },
      },
      alternateRowStyles: {
        fillColor: [250, 252, 252],
      },
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.dataKey === 'clearance') {
          const raw = String(data.cell.raw || '');
          if (raw.startsWith('[CLEARED]')) {
            data.cell.styles.textColor = [16, 125, 65];
            data.cell.styles.fontStyle = 'bold';
          } else {
            data.cell.styles.textColor = [180, 100, 20];
          }
        }
        if (data.section === 'body' && data.column.dataKey === 'status') {
          const raw = String(data.cell.raw || '');
          if (raw.startsWith('On Duty')) {
            data.cell.styles.textColor = [16, 125, 65];
            data.cell.styles.fontStyle = 'bold';
          }
        }
      },
      margin: { left: 14, right: 14, bottom: 20 },
    });

    // -------------------------------------------------------------
    // 4. PART II: DAILY DUTY TOTALS PER STUDENT (EXCLUDING 12-1PM LUNCH)
    // -------------------------------------------------------------
    let currentY = (doc as any).lastAutoTable?.finalY || 120;
    if (currentY > pageHeight - 50) {
      doc.addPage();
      currentY = 16;
    } else {
      currentY += 10;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(16, 85, 60);
    doc.text('PART II: DAILY DUTY TOTALS PER STUDENT (TOTAL PER DAY HOURS EXCL. 12:00 PM – 1:00 PM LUNCH)', 14, currentY);

    const dailyColumns = [
      { header: '#', dataKey: 'index' },
      { header: 'Duty Date', dataKey: 'date' },
      { header: 'Student Name', dataKey: 'name' },
      { header: 'Student ID', dataKey: 'studentId' },
      { header: 'Classification', dataKey: 'affiliation' },
      { header: 'First Clock In', dataKey: 'firstIn' },
      { header: 'Last Clock Out', dataKey: 'lastOut' },
      { header: 'Gross Time', dataKey: 'grossTime' },
      { header: 'Lunch Deducted (12–1 PM)', dataKey: 'lunchExcluded' },
      { header: 'Net Per Day Hours', dataKey: 'netPerDay' },
      { header: 'Shifts', dataKey: 'shifts' },
    ];

    const dailyRows = dailyDutyTotals.map((d, idx) => {
      const grossH = Math.floor(d.grossMinutes / 60);
      const grossM = d.grossMinutes % 60;
      const grossDisp = grossH > 0 ? `${grossH}h ${grossM}m` : `${grossM}m`;

      const lunchH = Math.floor(d.lunchDeductedMinutes / 60);
      const lunchM = d.lunchDeductedMinutes % 60;
      const lunchDisp = d.lunchDeductedMinutes > 0 ? `${lunchH}h ${lunchM}m` : '0m';

      return {
        index: (idx + 1).toString(),
        date: d.formattedDate,
        name: d.scholarName,
        studentId: d.studentId,
        affiliation: d.affiliationType === 'Both' ? 'Scholar & Volunteer' : d.affiliationType,
        firstIn: d.firstTimeIn,
        lastOut: d.lastTimeOut,
        grossTime: grossDisp,
        lunchExcluded: lunchDisp,
        netPerDay: d.netHoursDisplay,
        shifts: `${d.shiftsCount} shift${d.shiftsCount > 1 ? 's' : ''}`,
      };
    });

    autoTable(doc, {
      startY: currentY + 3,
      columns: dailyColumns,
      body: dailyRows.length > 0 ? dailyRows : [
        {
          index: '—',
          date: 'No shifts recorded',
          name: '—',
          studentId: '—',
          affiliation: '—',
          firstIn: '—',
          lastOut: '—',
          grossTime: '0m',
          lunchExcluded: '0m',
          netPerDay: '0m',
          shifts: '0',
        },
      ],
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 7.5,
        cellPadding: 2,
        textColor: [35, 45, 50],
        lineColor: [225, 230, 232],
        lineWidth: 0.15,
        valign: 'middle',
      },
      headStyles: {
        fillColor: [20, 95, 120], // Deep teal
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 7.5,
        halign: 'left',
      },
      columnStyles: {
        index: { halign: 'center', cellWidth: 8 },
        date: { cellWidth: 26 },
        name: { fontStyle: 'bold', cellWidth: 38 },
        studentId: { cellWidth: 24 },
        affiliation: { cellWidth: 26 },
        firstIn: { halign: 'center', cellWidth: 22, textColor: [16, 120, 70], fontStyle: 'bold' },
        lastOut: { halign: 'center', cellWidth: 22, textColor: [20, 105, 140], fontStyle: 'bold' },
        grossTime: { halign: 'center', cellWidth: 20 },
        lunchExcluded: { halign: 'center', cellWidth: 28 },
        netPerDay: { halign: 'center', fontStyle: 'bold', cellWidth: 28, textColor: [16, 110, 80] },
        shifts: { halign: 'center', cellWidth: 16 },
      },
      alternateRowStyles: {
        fillColor: [250, 252, 252],
      },
      margin: { left: 14, right: 14, bottom: 20 },
    });

    // -------------------------------------------------------------
    // 5. PART III: DETAILED ITEMIZED ATTENDANCE LOG AUDIT TRAIL
    // -------------------------------------------------------------
    currentY = (doc as any).lastAutoTable?.finalY || 120;
    if (currentY > pageHeight - 50) {
      doc.addPage();
      currentY = 16;
    } else {
      currentY += 10;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(16, 85, 60);
    doc.text('PART III: ITEMIZED ATTENDANCE LOG AUDIT TRAIL (TIME IN & TIME OUT SCANS)', 14, currentY);

    const logColumns = [
      { header: '#', dataKey: 'index' },
      { header: 'Date', dataKey: 'date' },
      { header: 'Scholar Name', dataKey: 'scholarName' },
      { header: 'Student ID', dataKey: 'studentId' },
      { header: 'Classification', dataKey: 'affiliation' },
      { header: 'Program', dataKey: 'program' },
      { header: 'Time In', dataKey: 'timeIn' },
      { header: 'Time Out', dataKey: 'timeOut' },
      { header: 'Net Duration', dataKey: 'duration' },
      { header: 'Lunch Deducted', dataKey: 'lunch' },
      { header: 'Method', dataKey: 'method' },
      { header: 'Remarks / Notes', dataKey: 'notes' },
    ];

    const logRows = logs.map((log, idx) => {
      const times = attendanceService.getLogTimeDetails(log);
      const effectiveLunch = log.lunchDeductedMinutes || times.lunchDeductedMinutes;
      const lunchText = effectiveLunch && effectiveLunch > 0
        ? `${effectiveLunch}m lunch excluded`
        : 'None (no overlap)';

      const isConf = !!allRosterScholars.find((sc) => sc.id === log.scholarId)?.confidential;
      const baseNotes = log.notes || '';
      const resolvedNotes =
        times.anchoredToOfficialStart && !/8:00/i.test(baseNotes)
          ? baseNotes
            ? `${baseNotes} (Counted from 8:00 AM)`
            : 'Counted from 8:00 AM'
          : baseNotes || '—';

      return {
        index: (idx + 1).toString(),
        date: log.date,
        scholarName: log.scholarName + (isConf ? ' [CONFIDENTIAL]' : ''),
        studentId: isConf ? maskStudentId(log.studentId, true) : log.studentId,
        affiliation: log.affiliationType === 'Both' ? 'Scholar & Volunteer' : log.affiliationType || 'Scholar',
        program: log.program || log.assignedShift || 'OSC Duty',
        timeIn: times.timeIn,
        timeOut: times.timeOut || (times.isOnDuty ? 'ACTIVE ON DUTY' : '—'),
        duration: times.durationDisplay || log.durationDisplay || (times.isOnDuty ? 'In Progress' : '—'),
        lunch: lunchText,
        method: log.method === 'QR_SCAN' ? 'QR Station' : 'Manual',
        notes: resolvedNotes,
      };
    });

    autoTable(doc, {
      startY: currentY + 3,
      columns: logColumns,
      body: logRows.length > 0 ? logRows : [
        {
          index: '—',
          date: '—',
          scholarName: 'No logs recorded',
          studentId: '—',
          affiliation: '—',
          program: '—',
          timeIn: '—',
          timeOut: '—',
          duration: '—',
          lunch: '—',
          method: '—',
          notes: '—',
        },
      ],
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 7.5,
        cellPadding: 2,
        textColor: [35, 45, 50],
        lineColor: [225, 230, 232],
        lineWidth: 0.15,
        valign: 'middle',
      },
      headStyles: {
        fillColor: [35, 45, 55], // Dark slate
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 7.5,
        halign: 'left',
      },
      columnStyles: {
        index: { halign: 'center', cellWidth: 8 },
        date: { cellWidth: 20 },
        scholarName: { fontStyle: 'bold', cellWidth: 34 },
        studentId: { cellWidth: 22 },
        affiliation: { cellWidth: 22 },
        program: { cellWidth: 32 },
        timeIn: { halign: 'center', cellWidth: 22, textColor: [16, 120, 70], fontStyle: 'bold' },
        timeOut: { halign: 'center', cellWidth: 24, textColor: [20, 105, 140], fontStyle: 'bold' },
        duration: { halign: 'center', fontStyle: 'bold', cellWidth: 22 },
        lunch: { halign: 'center', cellWidth: 24 },
        method: { halign: 'center', cellWidth: 16 },
        notes: { cellWidth: 23 },
      },
      alternateRowStyles: {
        fillColor: [250, 252, 252],
      },
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.dataKey === 'timeOut') {
          const raw = String(data.cell.raw || '');
          if (raw === 'ACTIVE ON DUTY') {
            data.cell.styles.textColor = [16, 125, 65];
            data.cell.styles.fontStyle = 'bold';
          }
        }
      },
      margin: { left: 14, right: 14, bottom: 26 },
    });

    // -------------------------------------------------------------
    // 6. OFFICIAL SIGNATURES & ATTESTATION
    // -------------------------------------------------------------
    currentY = (doc as any).lastAutoTable?.finalY || 140;
    if (currentY > pageHeight - 34) {
      doc.addPage();
      currentY = 22;
    } else {
      currentY = Math.max(currentY + 10, pageHeight - 34);
    }

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7);
    doc.setTextColor(100, 115, 125);
    doc.text(
      'Official Certification: The duty records above have been verified by the OSC Attendance System. Duty rendered between 12:00 PM and 1:00 PM is designated lunch break and excluded.',
      pageWidth / 2,
      currentY - 3,
      { align: 'center' }
    );

    const signatories = settingsService.getSignatories();
    const orgConfig = settingsService.getOrgConfig();

    const sigColWidth = 75;
    doc.setDrawColor(180, 190, 195);

    // Left Signature
    doc.line(18, currentY + 7, 18 + sigColWidth, currentY + 7);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(50, 65, 75);
    doc.text(signatories.supervisorTitle || 'PREPARED & VERIFIED BY:', 18, currentY + 11);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 115, 125);
    doc.text(signatories.supervisorName || 'OSC Attendance Supervisor', 18, currentY + 15);
    doc.text('Date: ________________________', 18, currentY + 19);

    // Right Signature
    const rightX = pageWidth - 18 - sigColWidth;
    doc.line(rightX, currentY + 7, rightX + sigColWidth, currentY + 7);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(40, 50, 60);
    doc.text(signatories.officeLeadName || 'Kristoffer John Panem', rightX, currentY + 11);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(80, 95, 105);
    doc.text(signatories.officeLeadTitle || 'OFFICE LEAD CLEARANCE APPROVAL', rightX, currentY + 15);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 115, 125);
    doc.text(signatories.officeDepartmentName || orgConfig.officeName || 'Office of Strategic Communications', rightX, currentY + 19);

    // -------------------------------------------------------------
    // 7. RUNNING FOOTER ON ALL PAGES
    // -------------------------------------------------------------
    const totalPages = doc.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
      doc.setPage(i);
      doc.setDrawColor(220, 225, 228);
      doc.line(14, pageHeight - 8, pageWidth - 14, pageHeight - 8);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(130, 140, 145);
      const exportFooterLine = exportMeta
        ? `Exported By: ${exportMeta.exportedBy} (${exportMeta.office}) at ${exportMeta.exportedAt}`
        : 'Office of Strategic Communications (OSC) • Duty Attendance Records & Student Accomplishment Audit (12PM–1PM Lunch Excluded)';
      doc.text(exportFooterLine, 14, pageHeight - 4.5);
      doc.text(`Page ${i} of ${totalPages}`, pageWidth - 26, pageHeight - 4.5);
    }

    const todayDate = formatLocalDateString(new Date());
    doc.save(`OSC_Attendance_Log_and_Student_Summary_${todayDate}.pdf`);
  },

  /**
   * Builds an Individual Scholar Daily Time Record (DTR Form No. 48) in PDF format,
   * using the unified DTR design shared with the Test DTR Template.
   */
  async buildScholarIndividualReportPDFDoc(
    summary: ScholarDutySummary,
    _period = 'Current Semester',
    systemTargetGoalHours = 50,
    exportMeta?: ExportMetadata
  ): Promise<jsPDF> {
    const { datasets, semesterTitle } = buildDTRTemplateDatasetsFromSummary(
      summary,
      systemTargetGoalHours
    );

    return renderUnifiedDTRDocument(datasets, {
      includeWatermark: false,
      includeLunch: true,
      semesterTitle,
      cumulativeSummaryDisplay: summary.totalHoursDisplay,
      exportMeta,
    });
  },

  /**
   * Generates and downloads an Individual Scholar Daily Time Record (DTR) in PDF format
   */
  async generateScholarIndividualReportPDF(
    summary: ScholarDutySummary,
    period = 'Current Semester',
    systemTargetGoalHours = 50,
    exportMeta?: ExportMetadata
  ): Promise<void> {
    const doc = await this.buildScholarIndividualReportPDFDoc(
      summary,
      period,
      systemTargetGoalHours,
      exportMeta
    );
    const cleanName = summary.name.replace(/[^a-zA-Z0-9_\- ]/g, '').replace(/\s+/g, '_');
    doc.save(`OSC_DTR_${summary.studentId}_${cleanName}.pdf`);
  },

  /**
   * Exports all scholar individual DTRs in one click as a single ZIP file,
   * maintaining individual per-name filenames: OSC_DTR_[StudentID]_[Name].pdf
   */
  async exportAllShiftBreakdownReportsZIP(
    summaries: ScholarDutySummary[],
    period = 'Current Semester',
    systemTargetGoalHours = 50,
    onProgress?: (current: number, total: number, name: string) => void,
    exportMeta?: ExportMetadata
  ): Promise<void> {
    if (!summaries || summaries.length === 0) return;

    const zip = new JSZip();
    const folder = zip.folder('OSC_Scholar_DTR_Reports');

    for (let i = 0; i < summaries.length; i++) {
      const summary = summaries[i];
      if (onProgress) {
        onProgress(i + 1, summaries.length, summary.name);
      }

      try {
        const doc = await this.buildScholarIndividualReportPDFDoc(
          summary,
          period,
          systemTargetGoalHours,
          exportMeta
        );
        const arrayBuffer = doc.output('arraybuffer');
        const cleanName = summary.name.replace(/[^a-zA-Z0-9_\- ]/g, '').replace(/\s+/g, '_');
        const filename = `OSC_DTR_${summary.studentId}_${cleanName}.pdf`;
        folder?.file(filename, arrayBuffer);
      } catch (err) {
        console.error(`Failed to generate individual DTR PDF for ${summary.name}:`, err);
      }
    }

    const content = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(content);
    const link = document.createElement('a');
    link.href = url;
    const todayDate = formatLocalDateString(new Date());
    link.download = `OSC_All_Scholar_DTRs_${todayDate}.zip`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  },

  /**
   * Sequentially downloads individual DTR PDF files per scholar directly to the browser Downloads folder
   */
  async downloadAllShiftBreakdownReportsSequentially(
    summaries: ScholarDutySummary[],
    period = 'Current Semester',
    systemTargetGoalHours = 50,
    onProgress?: (current: number, total: number, name: string) => void,
    exportMeta?: ExportMetadata
  ): Promise<void> {
    for (let i = 0; i < summaries.length; i++) {
      const summary = summaries[i];
      if (onProgress) {
        onProgress(i + 1, summaries.length, summary.name);
      }
      await this.generateScholarIndividualReportPDF(summary, period, systemTargetGoalHours, exportMeta);
      // Brief pause to allow the browser download manager to process without pop-up blocking
      await new Promise((r) => setTimeout(r, 350));
    }
  },

  /**
   * Generates and downloads a Daily Time Record (DTR) Test Template PDF (Portrait A4).
   * Supports Blank Printable Form, Sample Test Data, or Live Scholar Log Preview.
   */
  async generateDTRTestTemplatePDF(
    options: DTRTemplateOptions,
    exportMeta?: ExportMetadata
  ): Promise<void> {
    const data = buildDTRTemplateData(options);
    const includeWatermark = options.includeTestWatermark !== false;
    const includeLunch = options.includeLunchColumn !== false;

    const doc = await renderUnifiedDTRDocument([data], {
      includeWatermark,
      includeLunch,
      exportMeta,
    });

    const modeSlug = data.mode === 'scholar_logs' ? 'Preview' : data.mode === 'blank' ? 'Blank' : 'Sample';
    doc.save(`OSC_DTR_Test_Template_${modeSlug}_${data.yearMonth}.pdf`);
  },

  /**
   * Generates and downloads a Daily Time Record (DTR) Test Template in CSV / Spreadsheet format.
   */
  exportDTRTestTemplateCSV(options: DTRTemplateOptions, exportMeta?: ExportMetadata): void {
    const data = buildDTRTemplateData(options);
    const signatories = settingsService.getSignatories();
    const orgConfig = settingsService.getOrgConfig();
    const issuingOffice = exportMeta?.office?.trim() || orgConfig.officeName || 'Office of Strategic Communications';

    const escapeCsv = (val: string | number): string => {
      const s = String(val ?? '');
      if (s.includes(',') || s.includes('"') || s.includes('\n')) {
        return `"${s.replace(/"/g, '""')}"`;
      }
      return s;
    };

    const lines: string[] = [
      `${escapeCsv(issuingOffice.toUpperCase())} - DAILY TIME RECORD (DTR) TEST TEMPLATE`,
      ...(exportMeta
        ? [
            `Exported By,${escapeCsv(exportMeta.exportedBy)}`,
            `Office,${escapeCsv(exportMeta.office)}`,
            `Time Exported,${escapeCsv(exportMeta.exportedAt)}`,
          ]
        : []),
      `Form Type,${escapeCsv(options.includeTestWatermark !== false ? 'TEST TEMPLATE' : 'STANDARD DTR')}`,
      `Month / Period,${escapeCsv(data.monthLabel)}`,
      `Scholar / Personnel Name,${escapeCsv(data.scholarName)}`,
      `Student ID Number,${escapeCsv(data.studentId)}`,
      `Classification,${escapeCsv(data.affiliation)}`,
      `Program / Academic Course,${escapeCsv(data.program)}`,
      `Target Duty Goal,${escapeCsv(`${data.targetGoalHours} Hours`)}`,
      `Duty Schedule Policy,${escapeCsv('8:00 AM official start for early clock-ins (<8:00 AM); 12:00 PM - 1:00 PM lunch break excluded')}`,
      '',
      [
        'Day',
        'Date',
        'Weekday',
        'AM Arrival (Time In)',
        'AM Departure (Time Out)',
        'PM Arrival (Time In)',
        'PM Departure (Time Out)',
        'Lunch Deducted (Mins)',
        'Net Duty Minutes',
        'Net Duty Hours',
        'Remarks / Initials',
      ].map(escapeCsv).join(','),
    ];

    data.rows.forEach((r) => {
      lines.push(
        [
          String(r.day).padStart(2, '0'),
          r.dateStr,
          r.weekday,
          r.amIn,
          r.amOut,
          r.pmIn,
          r.pmOut,
          r.lunchDeductedMins > 0 ? String(r.lunchDeductedMins) : (data.mode === 'blank' ? '' : '0'),
          r.netMinutes > 0 ? String(r.netMinutes) : (data.mode === 'blank' ? '' : '0'),
          r.netDisplay,
          r.remarks,
        ].map(escapeCsv).join(',')
      );
    });

    lines.push('');
    lines.push(
      [
        'TOTAL',
        data.monthLabel,
        `${data.mode === 'blank' ? '___' : data.totalRenderedDays} Active Days`,
        '',
        '',
        '',
        '',
        data.mode === 'blank' ? '___' : String(data.totalLunchMinutes),
        data.mode === 'blank' ? '___' : String(data.totalNetMinutes),
        data.totalNetHoursDisplay,
        'Verified Daily Time Record Totals',
      ].map(escapeCsv).join(',')
    );

    lines.push('');
    lines.push(`Prepared By (${signatories.preparerLabel || 'STUDENT'}),${escapeCsv(data.scholarName)}`);
    lines.push(`Approved By (${signatories.officeLeadTitle || 'OFFICE LEAD'}),${escapeCsv(signatories.officeLeadName)}`);

    const csvContent = lines.join('\n');
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const modeSlug = data.mode === 'scholar_logs' ? 'Preview' : data.mode === 'blank' ? 'Blank' : 'Sample';
    link.download = `OSC_DTR_Test_Template_${modeSlug}_${data.yearMonth}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  },

  /**
   * Generates and downloads an Overall Visual Analytics & Graph Report PDF (Superadmin Executive Report)
   * with drawn vector charts, Peak Time-Out histogram, Program Workload bars, Clearance Tiers, Top 5 Leaderboard, and Cohort Table.
   */
  generateVisualAnalyticsPDF(
    payload: VisualAnalyticsPDFPayload,
    exportMeta?: ExportMetadata
  ): void {
    const doc = new jsPDF({
      orientation: 'landscape',
      unit: 'mm',
      format: 'a4',
    });

    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const orgConfig = settingsService.getOrgConfig();
    const signatories = settingsService.getSignatories();
    const officeTitle = (
      exportMeta?.office ||
      orgConfig.officeName ||
      'Office of Strategic Communications'
    ).toUpperCase();

    const hexToRgb = (hex: string): [number, number, number] => {
      const clean = hex.replace('#', '');
      if (clean.length === 6) {
        const r = parseInt(clean.slice(0, 2), 16);
        const g = parseInt(clean.slice(2, 4), 16);
        const b = parseInt(clean.slice(4, 6), 16);
        if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
          return [r, g, b];
        }
      }
      return [16, 185, 129];
    };

    // -------------------------------------------------------------
    // 1. INSTITUTIONAL HEADER & BANNER
    // -------------------------------------------------------------
    doc.setFillColor(16, 120, 85);
    doc.rect(0, 0, pageWidth, 4.5, 'F');

    doc.setFillColor(248, 250, 250);
    doc.rect(14, 9, pageWidth - 28, 24, 'F');
    doc.setDrawColor(210, 220, 220);
    doc.rect(14, 9, pageWidth - 28, 24, 'S');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(16, 120, 85);
    doc.text(`${officeTitle} • OSC DUTY ATTENDANCE MONITORING`, 18, 15);

    doc.setFontSize(13.5);
    doc.setTextColor(24, 34, 40);
    doc.text('OVERALL VISUAL ANALYTICS & DUTY REPORT', 18, 21.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(85, 100, 110);
    const archivedLabel = payload.includeArchivedHours ? 'Archived: Included' : 'Archived: Excluded';
    doc.text(
      `Period: ${payload.periodLabel}  |  Cohort: ${payload.affiliationLabel}  |  ${archivedLabel}  |  Duty Goal: ${payload.defaultGoalHours}h  |  12–1 PM Lunch Excluded`,
      18,
      27.5
    );

    // Superadmin badge
    doc.setFillColor(109, 40, 217);
    doc.roundedRect(pageWidth - 66, 13, 48, 7, 1.5, 1.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(255, 255, 255);
    doc.text('SUPERADMIN ANALYTICS', pageWidth - 62, 17.7);

    // -------------------------------------------------------------
    // 2. EXECUTIVE KPI SUMMARY STRIP (6 CARDS)
    // -------------------------------------------------------------
    const kpiY = 36;
    const kpiGap = 2.5;
    const kpiW = (pageWidth - 28 - kpiGap * 5) / 6;
    const kpiH = 17;

    const kpiCards = [
      {
        label: 'TOTAL DUTY HOURS',
        value: `${payload.kpis.totalNetDecimalHours}h`,
        sub: payload.kpis.archivedHoursDisplay
          ? `${payload.kpis.totalNetHoursDisplay} (incl. ${payload.kpis.archivedHoursDisplay} arc)`
          : `${payload.kpis.totalNetHoursDisplay} rendered`,
        color: [16, 120, 85] as [number, number, number],
      },
      {
        label: 'COMPLETED SHIFTS',
        value: `${payload.kpis.totalCompletedShifts.toLocaleString()}`,
        sub: 'Verified Time In / Out',
        color: [8, 145, 178] as [number, number, number],
      },
      {
        label: 'CLEARANCE MET',
        value: `${payload.kpis.clearedScholarsCount} / ${payload.kpis.totalCohortCount}`,
        sub: `${payload.kpis.completionRatePct}% Accomplished`,
        color: [180, 95, 20] as [number, number, number],
      },
      {
        label: 'AVG / SCHOLAR',
        value: `${payload.kpis.avgHoursPerScholar}h`,
        sub: `Target: ${payload.defaultGoalHours}h`,
        color: [124, 58, 237] as [number, number, number],
      },
      {
        label: 'LUNCH EXCLUDED',
        value: `${payload.kpis.lunchExcludedHours}h`,
        sub: '12–1 PM Policy Active',
        color: [192, 38, 211] as [number, number, number],
      },
      {
        label: 'ACTIVE COHORT',
        value: `${payload.kpis.totalCohortCount}`,
        sub: 'Evaluated Profiles',
        color: [67, 56, 202] as [number, number, number],
      },
    ];

    kpiCards.forEach((card, idx) => {
      const x = 14 + idx * (kpiW + kpiGap);
      doc.setFillColor(249, 251, 251);
      doc.setDrawColor(215, 224, 226);
      doc.roundedRect(x, kpiY, kpiW, kpiH, 1.5, 1.5, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6);
      doc.setTextColor(105, 115, 125);
      doc.text(card.label, x + 2.5, kpiY + 4.2);

      doc.setFontSize(10.5);
      doc.setTextColor(card.color[0], card.color[1], card.color[2]);
      doc.text(card.value, x + 2.5, kpiY + 10.2);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.7);
      doc.setTextColor(100, 112, 122);
      doc.text(card.sub.slice(0, 32), x + 2.5, kpiY + 14.5);
    });

    // -------------------------------------------------------------
    // 3. VISUAL ANALYTICS PANELS (2x2 GRID ON PAGE 1)
    // -------------------------------------------------------------
    const colGap = 5;
    const panelW = (pageWidth - 28 - colGap) / 2;
    const row1Y = 56.5;
    const row1H = 56;
    const row2Y = row1Y + row1H + 4;
    const row2H = 66;

    // Panel A (Top-Left): Clearance & Target Goal Cohort Distribution
    const panelAX = 14;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(215, 222, 225);
    doc.roundedRect(panelAX, row1Y, panelW, row1H, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(25, 35, 45);
    doc.text('CLEARANCE & TARGET GOAL COHORT DISTRIBUTION', panelAX + 4, row1Y + 6);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(105, 115, 125);
    doc.text(
      `Clearance Rate: ${payload.kpis.completionRatePct}% Cleared (${payload.kpis.clearedScholarsCount} of ${payload.kpis.totalCohortCount})`,
      panelAX + 4,
      row1Y + 10.5
    );

    // Stacked distribution bar
    const stackX = panelAX + 4;
    const stackY = row1Y + 13.5;
    const stackW = panelW - 8;
    const stackH = 5;
    doc.setFillColor(235, 240, 242);
    doc.roundedRect(stackX, stackY, stackW, stackH, 1, 1, 'F');

    const totalTierCount = Math.max(
      1,
      payload.goalTiers.reduce((sum, t) => sum + t.count, 0)
    );
    let tierCursorX = stackX;
    payload.goalTiers.forEach((tier) => {
      if (tier.count > 0) {
        const w = (tier.count / totalTierCount) * stackW;
        const [r, g, b] = hexToRgb(tier.colorHex);
        doc.setFillColor(r, g, b);
        doc.rect(tierCursorX, stackY, w, stackH, 'F');
        tierCursorX += w;
      }
    });

    // Individual tier progress rows
    payload.goalTiers.forEach((tier, idx) => {
      const ty = row1Y + 23.5 + idx * 6.2;
      const [r, g, b] = hexToRgb(tier.colorHex);
      doc.setFillColor(r, g, b);
      doc.circle(panelAX + 5.5, ty - 1, 1.2, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(45, 55, 65);
      doc.text(tier.label, panelAX + 8.5, ty);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(95, 105, 115);
      doc.text(`${tier.count} (${tier.percentage}%)`, panelAX + panelW - 24, ty);

      // Small mini bar
      const miniX = panelAX + 66;
      const miniW = Math.max(20, panelW - 94);
      doc.setFillColor(238, 242, 244);
      doc.rect(miniX, ty - 2.3, miniW, 2.3, 'F');
      if (tier.percentage > 0) {
        doc.setFillColor(r, g, b);
        doc.rect(miniX, ty - 2.3, (tier.percentage / 100) * miniW, 2.3, 'F');
      }
    });

    // Panel B (Top-Right): Duty Hours by Academic Program / Course
    const panelBX = 14 + panelW + colGap;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(215, 222, 225);
    doc.roundedRect(panelBX, row1Y, panelW, row1H, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(25, 35, 45);
    doc.text('DUTY HOURS BY ACADEMIC PROGRAM / COURSE', panelBX + 4, row1Y + 6);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(105, 115, 125);
    doc.text(
      `Top courses contributing to net office duty hours (${payload.programData.length} programs)`,
      panelBX + 4,
      row1Y + 10.5
    );

    const topPrograms = payload.programData.slice(0, 6);
    if (topPrograms.length === 0) {
      doc.setFontSize(7.5);
      doc.text('No academic program data recorded for the selected scope.', panelBX + 4, row1Y + 26);
    } else {
      topPrograms.forEach((prog, idx) => {
        const py = row1Y + 16.5 + idx * 6.5;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.7);
        doc.setTextColor(35, 45, 55);
        const progLabel =
          prog.program.length > 34 ? `${prog.program.slice(0, 32)}...` : prog.program;
        doc.text(progLabel, panelBX + 4, py);

        doc.setFont('helvetica', 'normal');
        doc.setTextColor(16, 115, 80);
        doc.text(
          `${prog.scholarCount} stud • ${prog.hours}h (${prog.shareOfTotalPct}%)`,
          panelBX + panelW - 4,
          py,
          { align: 'right' }
        );

        const barTrackX = panelBX + 4;
        const barTrackW = panelW - 8;
        doc.setFillColor(235, 240, 242);
        doc.roundedRect(barTrackX, py + 1.1, barTrackW, 2.2, 0.5, 0.5, 'F');
        if (prog.relativeWidthPct > 0) {
          doc.setFillColor(16, 165, 120);
          doc.roundedRect(
            barTrackX,
            py + 1.1,
            Math.max(2, (prog.relativeWidthPct / 100) * barTrackW),
            2.2,
            0.5,
            0.5,
            'F'
          );
        }
      });
    }

    // Panel C (Bottom-Left): Peak Time-Out Hours (All-Time Report)
    const panelCX = 14;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(215, 222, 225);
    doc.roundedRect(panelCX, row2Y, panelW, row2H, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(25, 35, 45);
    doc.text('PEAK TIME-OUT HOURS (ALL-TIME REPORT)', panelCX + 4, row2Y + 6);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(105, 115, 125);
    doc.text(
      `Time-Out frequency by hour from start (${payload.hourlyTimeOutReport.rangeLabel} • Time-In & Time-Out records)`,
      panelCX + 4,
      row2Y + 10.5
    );

    const histBuckets = payload.hourlyTimeOutReport.buckets;
    const chartLeft = panelCX + 5;
    const chartWidth = panelW - 10;
    const chartBottom = row2Y + row2H - 15;
    const chartMaxH = 34;

    doc.setDrawColor(220, 226, 230);
    doc.line(chartLeft, chartBottom, chartLeft + chartWidth, chartBottom);

    if (histBuckets.length > 0) {
      const slotW = chartWidth / histBuckets.length;
      const barW = Math.min(7.5, slotW * 0.68);
      histBuckets.forEach((b, idx) => {
        const bx = chartLeft + idx * slotW + (slotW - barW) / 2;
        const bh =
          b.timeOutCount > 0
            ? Math.max(2.5, (b.relativeHeightPct / 100) * chartMaxH)
            : 1.2;
        const by = chartBottom - bh;

        if (b.isPeak) {
          doc.setFillColor(6, 182, 212);
        } else if (b.timeOutCount > 0) {
          doc.setFillColor(16, 165, 120);
        } else {
          doc.setFillColor(225, 230, 234);
        }
        doc.rect(bx, by, barW, bh, 'F');

        if (b.timeOutCount > 0) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(5.5);
          doc.setTextColor(b.isPeak ? 8 : 30, b.isPeak ? 120 : 100, b.isPeak ? 150 : 75);
          doc.text(String(b.timeOutCount), bx + barW / 2, by - 1, { align: 'center' });
        }

        doc.setFont('helvetica', b.isPeak ? 'bold' : 'normal');
        doc.setFontSize(5.2);
        doc.setTextColor(b.isPeak ? 8 : 100, b.isPeak ? 120 : 110, b.isPeak ? 150 : 120);
        doc.text(b.label.replace(' ', ''), bx + barW / 2, chartBottom + 3.5, { align: 'center' });
      });
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(35, 50, 60);
    doc.text(
      `Most Time-Outs: ${payload.hourlyTimeOutReport.peakHoursLabel}`,
      panelCX + 4,
      row2Y + row2H - 4
    );
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(90, 105, 115);
    doc.text(
      `Time-Outs: ${payload.hourlyTimeOutReport.totalTimeOuts.toLocaleString()}  •  Time-Ins: ${payload.hourlyTimeOutReport.totalTimeIns.toLocaleString()}`,
      panelCX + panelW - 4,
      row2Y + row2H - 4,
      { align: 'right' }
    );

    // Panel D (Bottom-Right): Top Duty Scholars Leaderboard (Top 5 All-Time, from start)
    const panelDX = 14 + panelW + colGap;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(215, 222, 225);
    doc.roundedRect(panelDX, row2Y, panelW, row2H, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(25, 35, 45);
    doc.text('TOP DUTY SCHOLARS LEADERBOARD (ALL-TIME)', panelDX + 4, row2Y + 6);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(105, 115, 125);
    doc.text(
      `Highest cumulative duty hours from start (active + archived • ${payload.allTimeEvaluationBaseCount} scholars)`,
      panelDX + 4,
      row2Y + 10.5
    );

    if (payload.topScholars.length === 0) {
      doc.setFontSize(7.5);
      doc.text('No duty records logged yet from the start.', panelDX + 4, row2Y + 26);
    } else {
      payload.topScholars.slice(0, 5).forEach((s, idx) => {
        const ly = row2Y + 14 + idx * 9.5;
        doc.setFillColor(248, 250, 251);
        doc.setDrawColor(225, 232, 235);
        doc.roundedRect(panelDX + 4, ly, panelW - 8, 8, 1, 1, 'FD');

        // Rank Pill
        if (idx === 0) doc.setFillColor(245, 158, 11);
        else if (idx === 1) doc.setFillColor(100, 116, 139);
        else if (idx === 2) doc.setFillColor(180, 83, 9);
        else doc.setFillColor(71, 85, 105);
        doc.roundedRect(panelDX + 6, ly + 1.5, 7, 5, 1, 1, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.5);
        doc.setTextColor(255, 255, 255);
        doc.text(`#${idx + 1}`, panelDX + 9.5, ly + 5, { align: 'center' });

        // Name & ID/Program
        const displayId =
          s.confidential && payload.privacyShield
            ? maskStudentId(s.studentId, true)
            : s.confidential
            ? maskStudentId(s.studentId, true)
            : s.studentId;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7);
        doc.setTextColor(25, 35, 45);
        doc.text(s.name.slice(0, 34), panelDX + 15, ly + 3.7);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6);
        doc.setTextColor(100, 110, 120);
        doc.text(`${displayId} • ${(s.program || 'OSC Duty').slice(0, 32)}`, panelDX + 15, ly + 6.7);

        // Hours & Shifts
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(16, 115, 80);
        doc.text(s.totalHoursDisplay, panelDX + panelW - 6, ly + 3.8, { align: 'right' });

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(5.8);
        doc.setTextColor(100, 110, 120);
        doc.text(
          `${s.completedShiftsCount} ${s.completedShiftsCount === 1 ? 'shift' : 'shifts'} • From start`,
          panelDX + panelW - 6,
          ly + 6.7,
          { align: 'right' }
        );
      });
    }

    // -------------------------------------------------------------
    // 4. PAGE 2+: COMPLETE COHORT ANALYTICS BREAKDOWN TABLE
    // -------------------------------------------------------------
    doc.addPage();
    doc.setFillColor(16, 120, 85);
    doc.rect(0, 0, pageWidth, 4.5, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(24, 34, 40);
    doc.text('COHORT DUTY HOURS & CLEARANCE BREAKDOWN', 14, 14);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(95, 105, 115);
    doc.text(
      `Scope: ${payload.periodLabel} • ${payload.affiliationLabel} • ${archivedLabel} • ${payload.scholarSummaries.length} Evaluated Profiles`,
      14,
      18.8
    );

    const tableRows = payload.scholarSummaries.map((s, idx) => {
      const goal = s.targetDutyHours || payload.defaultGoalHours;
      const pct = Math.min(100, Math.round((s.totalMinutes / (goal * 60)) * 100));
      const statusText =
        s.totalMinutes >= goal * 60 ? `[CLEARED] ${pct}%` : `${pct}% (${s.totalHoursDisplay} / ${goal}h)`;
      const lunchD =
        s.totalLunchDeductedMinutes && s.totalLunchDeductedMinutes > 0
          ? `${Math.floor(s.totalLunchDeductedMinutes / 60)}h ${s.totalLunchDeductedMinutes % 60}m`
          : '0m';

      return {
        index: String(idx + 1),
        name: s.name + (s.confidential ? ' [CONFIDENTIAL]' : ''),
        studentId: s.confidential ? maskStudentId(s.studentId, true) : s.studentId,
        affiliation:
          s.affiliationType === 'Both' ? 'Scholar & Volunteer' : s.affiliationType || 'Scholar',
        program: s.program || 'OSC Duty Scholar',
        shifts: `${s.completedShiftsCount} shifts`,
        hours: s.totalHoursDisplay,
        lunchDeducted: lunchD,
        goal: `${goal} hrs`,
        status: statusText,
      };
    });

    autoTable(doc, {
      startY: 22,
      columns: [
        { header: '#', dataKey: 'index' },
        { header: 'Scholar Name', dataKey: 'name' },
        { header: 'Student ID', dataKey: 'studentId' },
        { header: 'Classification', dataKey: 'affiliation' },
        { header: 'Program / Academic Course', dataKey: 'program' },
        { header: 'Shifts', dataKey: 'shifts' },
        { header: 'Net Hours', dataKey: 'hours' },
        { header: 'Lunch Excluded', dataKey: 'lunchDeducted' },
        { header: 'Target', dataKey: 'goal' },
        { header: 'Clearance Status', dataKey: 'status' },
      ],
      body: tableRows,
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 7.5,
        cellPadding: 2.1,
        textColor: [35, 45, 50],
        lineColor: [225, 230, 232],
        lineWidth: 0.15,
        valign: 'middle',
      },
      headStyles: {
        fillColor: [16, 85, 60],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 7.5,
      },
      columnStyles: {
        index: { halign: 'center', cellWidth: 8 },
        name: { fontStyle: 'bold', cellWidth: 42 },
        studentId: { cellWidth: 26 },
        affiliation: { cellWidth: 26 },
        program: { cellWidth: 48 },
        shifts: { halign: 'center', cellWidth: 18 },
        hours: { halign: 'center', fontStyle: 'bold', cellWidth: 22, textColor: [16, 110, 80] },
        lunchDeducted: { halign: 'center', cellWidth: 22 },
        goal: { halign: 'center', cellWidth: 18 },
        status: { cellWidth: 39 },
      },
      alternateRowStyles: {
        fillColor: [250, 252, 252],
      },
      margin: { left: 14, right: 14, bottom: 32 },
    });

    // Signatures block after table
    const finalY = (doc as any).lastAutoTable?.finalY || 140;
    let signY = finalY + 12;
    if (finalY > pageHeight - 36) {
      doc.addPage();
      signY = 25;
    }

    const sigColWidth = 75;
    doc.setDrawColor(180, 190, 195);
    doc.line(18, signY + 8, 18 + sigColWidth, signY + 8);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(50, 65, 75);
    doc.text(signatories.supervisorTitle || 'PREPARED & VERIFIED BY:', 18, signY + 12.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 115, 125);
    doc.text(signatories.supervisorName || 'OSC Duty Scholar Attendance Supervisor', 18, signY + 16.5);

    const rightX = pageWidth - 18 - sigColWidth;
    doc.line(rightX, signY + 8, rightX + sigColWidth, signY + 8);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(40, 50, 60);
    doc.text(signatories.officeLeadName || 'Kristoffer John Panem', rightX, signY + 12.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(80, 95, 105);
    doc.text(signatories.officeLeadTitle || 'OFFICE LEAD CLEARANCE APPROVAL', rightX, signY + 16.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 115, 125);
    doc.text(
      signatories.officeDepartmentName || orgConfig.officeName || 'Office of Strategic Communications',
      rightX,
      signY + 20.5
    );

    // Running Footer on every page
    const totalPages = doc.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
      doc.setPage(i);
      doc.setDrawColor(220, 225, 228);
      doc.line(14, pageHeight - 10, pageWidth - 14, pageHeight - 10);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(130, 140, 145);
      const exportFooter = exportMeta
        ? `Exported By: ${exportMeta.exportedBy} (${exportMeta.office}) at ${exportMeta.exportedAt}`
        : `${orgConfig.officeName || 'Office of Strategic Communications'} • Overall Visual Analytics Report`;
      doc.text(exportFooter, 14, pageHeight - 5.5);
      doc.text(`Page ${i} of ${totalPages}`, pageWidth - 26, pageHeight - 5.5);
    }

    const todayStr = formatLocalDateString(new Date());
    const safePeriod = payload.periodLabel.replace(/[^a-zA-Z0-9_-]+/g, '_');
    doc.save(`OSC_Overall_Visual_Analytics_${safePeriod}_${todayStr}.pdf`);
  },

  /**
   * Exports Overall Visual Analytics Report as a structured multi-section CSV spreadsheet (Superadmin Only).
   */
  exportVisualAnalyticsCSV(
    payload: VisualAnalyticsPDFPayload,
    exportMeta?: ExportMetadata
  ): void {
    const esc = (val: string | number): string => {
      const s = String(val ?? '');
      if (s.includes(',') || s.includes('"') || s.includes('\n')) {
        return `"${s.replace(/"/g, '""')}"`;
      }
      return s;
    };

    const orgConfig = settingsService.getOrgConfig();
    const officeTitle = (
      exportMeta?.office ||
      orgConfig.officeName ||
      'Office of Strategic Communications'
    ).toUpperCase();

    const lines: string[] = [
      `${esc(officeTitle)} - OVERALL VISUAL ANALYTICS REPORT`,
      ...(exportMeta
        ? [
            `Exported By,${esc(exportMeta.exportedBy)}`,
            `Office,${esc(exportMeta.office)}`,
            `Time Exported,${esc(exportMeta.exportedAt)}`,
          ]
        : []),
      `Period Scope,${esc(payload.periodLabel)}`,
      `Affiliation Cohort,${esc(payload.affiliationLabel)}`,
      `Archived Hours,${esc(payload.includeArchivedHours ? 'Included (Active + Archived)' : 'Excluded (Active Only)')}`,
      `Default Duty Goal,${esc(`${payload.defaultGoalHours}h`)}`,
      '',
      'SECTION 1: EXECUTIVE KPI SUMMARY',
      'Metric,Value,Detail',
      `Total Duty Hours,${esc(`${payload.kpis.totalNetDecimalHours}h`)},${esc(payload.kpis.totalNetHoursDisplay)}`,
      `Completed Shifts,${payload.kpis.totalCompletedShifts},Verified Time In / Out`,
      `Clearance Met,${esc(`${payload.kpis.clearedScholarsCount} / ${payload.kpis.totalCohortCount}`)},${esc(`${payload.kpis.completionRatePct}% Accomplished`)}`,
      `Average Per Scholar,${esc(`${payload.kpis.avgHoursPerScholar}h`)},${esc(`Target ${payload.defaultGoalHours}h`)}`,
      `Lunch Excluded,${esc(`${payload.kpis.lunchExcludedHours}h`)},12:00 PM - 1:00 PM Policy`,
      `Active Cohort Size,${payload.kpis.totalCohortCount},Evaluated Profiles`,
      '',
      'SECTION 2: CLEARANCE & TARGET GOAL DISTRIBUTION',
      'Tier,Scholar Count,Share (%)',
      ...payload.goalTiers.map((t) => `${esc(t.label)},${t.count},${t.percentage}%`),
      '',
      'SECTION 3: DUTY HOURS BY ACADEMIC PROGRAM',
      'Program / Course,Students,Net Hours,Avg Hours / Student,Share of Total (%)',
      ...payload.programData.map(
        (p) => `${esc(p.program)},${p.scholarCount},${p.hours}h,${p.avgHours}h,${p.shareOfTotalPct}%`
      ),
      '',
      'SECTION 4: PEAK TIME-OUT HOURS (ALL-TIME REPORT)',
      `Peak Time-Out Hour(s),${esc(payload.hourlyTimeOutReport.peakHoursLabel)}`,
      `Total All-Time Time-Outs,${payload.hourlyTimeOutReport.totalTimeOuts}`,
      `Total All-Time Time-Ins,${payload.hourlyTimeOutReport.totalTimeIns}`,
      'Hour,Time-Out Count,Time-In Count,Share of Time-Outs (%),Is Peak',
      ...payload.hourlyTimeOutReport.buckets.map(
        (b) =>
          `${esc(b.label)},${b.timeOutCount},${b.timeInCount},${b.sharePct}%,${b.isPeak ? 'YES' : 'NO'}`
      ),
      '',
      'SECTION 5: TOP 5 DUTY SCHOLARS LEADERBOARD (ALL-TIME FROM START)',
      'Rank,Scholar Name,Student ID,Program,Cumulative Net Hours,Completed Shifts',
      ...payload.topScholars.map((s, idx) => {
        const displayId = s.confidential ? maskStudentId(s.studentId, true) : s.studentId;
        return `${idx + 1},${esc(s.name)},${esc(displayId)},${esc(s.program || 'OSC Duty')},${esc(s.totalHoursDisplay)},${s.completedShiftsCount}`;
      }),
      '',
      'SECTION 6: COMPLETE COHORT DUTY BREAKDOWN',
      '#,Scholar Name,Student ID,Classification,Program,Completed Shifts,Total Net Hours,Lunch Excluded (Mins),Target Goal (Hours),Clearance Status',
      ...payload.scholarSummaries.map((s, idx) => {
        const goal = s.targetDutyHours || payload.defaultGoalHours;
        const pct = Math.min(100, Math.round((s.totalMinutes / (goal * 60)) * 100));
        const status = s.totalMinutes >= goal * 60 ? `CLEARED (${pct}%)` : `In Progress (${pct}%)`;
        const displayId = s.confidential ? maskStudentId(s.studentId, true) : s.studentId;
        return `${idx + 1},${esc(s.name)},${esc(displayId)},${esc(s.affiliationType || 'Scholar')},${esc(s.program || 'OSC Duty')},${s.completedShiftsCount},${esc(s.totalHoursDisplay)},${s.totalLunchDeductedMinutes || 0},${goal},${esc(status)}`;
      }),
    ];

    const csvContent = lines.join('\n');
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const todayStr = formatLocalDateString(new Date());
    const safePeriod = payload.periodLabel.replace(/[^a-zA-Z0-9_-]+/g, '_');
    link.download = `OSC_Overall_Visual_Analytics_${safePeriod}_${todayStr}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  },

  /**
   * Generates and downloads a formatted PDF directory of Registered OSC Duty Scholars & Volunteers
   * (Accessible to both Superadmin and Admin).
   */
  generateScholarRosterPDF(
    options: ScholarRosterPDFOptions,
    exportMeta?: ExportMetadata
  ): void {
    const doc = new jsPDF({
      orientation: 'landscape',
      unit: 'mm',
      format: 'a4',
    });

    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const orgConfig = settingsService.getOrgConfig();
    const signatories = settingsService.getSignatories();
    const settings = settingsService.getSettings();
    const fallbackSemester = settings.semesterTitle || 'AY 2026-2027 1st Semester';
    const officeTitle = (
      exportMeta?.office ||
      orgConfig.officeName ||
      'Office of Strategic Communications'
    ).toUpperCase();

    const list = options.scholars || [];
    const generatedAt = new Date().toLocaleString('en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });

    // -------------------------------------------------------------
    // 1. INSTITUTIONAL HEADER & BANNER
    // -------------------------------------------------------------
    doc.setFillColor(16, 120, 85);
    doc.rect(0, 0, pageWidth, 5, 'F');

    doc.setFillColor(248, 250, 250);
    doc.rect(14, 10, pageWidth - 28, 25, 'F');
    doc.setDrawColor(210, 220, 220);
    doc.rect(14, 10, pageWidth - 28, 25, 'S');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(16, 120, 85);
    doc.text(`${officeTitle} • OFFICIAL SCHOLAR & VOLUNTEER ROSTER`, 18, 16);

    doc.setFontSize(14);
    doc.setTextColor(24, 34, 40);
    doc.text('REGISTERED OSC DUTY SCHOLARS DIRECTORY', 18, 23);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(85, 100, 110);
    doc.text(
      `Filter Scope: ${options.scopeDescription}  |  Total Listed: ${list.length}  |  Generated: ${generatedAt}`,
      18,
      29.5
    );

    doc.setFillColor(16, 120, 85);
    doc.roundedRect(pageWidth - 62, 14, 44, 7, 1.5, 1.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(255, 255, 255);
    doc.text('OFFICIAL ROSTER', pageWidth - 56.5, 18.8);

    // -------------------------------------------------------------
    // 2. EXECUTIVE ROSTER KPI CARDS
    // -------------------------------------------------------------
    const scholarCnt = list.filter((s) => (s.affiliationType || 'Scholar') === 'Scholar').length;
    const volunteerCnt = list.filter((s) => (s.affiliationType || 'Scholar') === 'Volunteer').length;
    const internCnt = list.filter((s) => (s.affiliationType || 'Scholar') === 'Intern').length;
    const bothCnt = list.filter((s) => (s.affiliationType || 'Scholar') === 'Both').length;

    const activeCnt = list.filter((s) => !s.archived && !s.hidden).length;
    const archivedCnt = list.filter((s) => !!s.archived).length;
    const confidentialCnt = list.filter((s) => !!s.confidential).length;

    const kpiY = 39;
    const kpiW = (pageWidth - 28 - 6) / 3;
    const kpiH = 16;

    const kpis = [
      {
        label: 'TOTAL LISTED PROFILES',
        value: `${list.length} ${list.length === 1 ? 'Scholar' : 'Scholars'}`,
        sub: `${activeCnt} Active • ${archivedCnt} Archived`,
        fill: [240, 246, 244],
        border: [180, 215, 200],
        color: [16, 110, 80],
      },
      {
        label: 'ROLE CLASSIFICATION MIX',
        value: `Sch: ${scholarCnt} • Vol: ${volunteerCnt}`,
        sub: `Intern: ${internCnt} • Both: ${bothCnt}`,
        fill: [243, 248, 252],
        border: [190, 215, 235],
        color: [20, 95, 160],
      },
      {
        label: 'ACCOUNT ACCESS STATUS',
        value: `${activeCnt} Active Accounts`,
        sub: `${confidentialCnt} Confidential • ${list.filter((s) => !!s.hidden).length} Hidden`,
        fill: [246, 244, 252],
        border: [210, 200, 235],
        color: [100, 60, 160],
      },
    ];

    kpis.forEach((kpi, idx) => {
      const x = 14 + idx * (kpiW + 3);
      doc.setFillColor(kpi.fill[0], kpi.fill[1], kpi.fill[2]);
      doc.setDrawColor(kpi.border[0], kpi.border[1], kpi.border[2]);
      doc.roundedRect(x, kpiY, kpiW, kpiH, 1.5, 1.5, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(100, 110, 120);
      doc.text(kpi.label, x + 3.5, kpiY + 4.5);

      doc.setFontSize(10.5);
      doc.setTextColor(kpi.color[0], kpi.color[1], kpi.color[2]);
      doc.text(kpi.value, x + 3.5, kpiY + 10);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(110, 125, 135);
      doc.text(kpi.sub, x + 3.5, kpiY + 14);
    });

    // -------------------------------------------------------------
    // 3. SCHOLAR ROSTER DIRECTORY TABLE
    // -------------------------------------------------------------
    const tableColumns = [
      { header: '#', dataKey: 'index' },
      { header: 'Scholar Name', dataKey: 'name' },
      { header: 'Student ID', dataKey: 'studentId' },
      { header: 'Role', dataKey: 'affiliation' },
      { header: 'Program / Course', dataKey: 'program' },
      { header: 'Shift Semester', dataKey: 'semester' },
      { header: 'Shift / Unit', dataKey: 'shiftUnit' },
      { header: 'Status', dataKey: 'status' },
      { header: 'Contact Info', dataKey: 'contact' },
    ];

    const tableRows = list.map((s, idx) => {
      const isConf = !!s.confidential;
      const shouldMask = isConf;
      const displayId = shouldMask ? maskStudentId(s.studentId, true) : s.studentId;
      const emailPart = s.email ? (shouldMask ? maskEmail(s.email, true) : s.email) : '';
      const phonePart = s.phone ? (shouldMask ? maskPhone(s.phone, true) : s.phone) : '';
      const contactStr = [emailPart, phonePart].filter(Boolean).join(' / ') || '—';

      const statusFlags: string[] = [];
      if (s.archived) statusFlags.push('Archived');
      else if (s.hidden) statusFlags.push('Hidden');
      else statusFlags.push('Active');
      if (isConf) statusFlags.push('Confidential');

      const affLabel =
        s.affiliationType === 'Both' ? 'Scholar & Volunteer' : s.affiliationType || 'Scholar';
      const shiftUnit = [s.assignedShift, s.unit].filter(Boolean).join(' • ') || 'Standard Duty';

      return {
        index: String(idx + 1),
        name: s.name + (isConf ? ' [CONF]' : ''),
        studentId: displayId,
        affiliation: affLabel,
        program: s.program || 'OSC Duty Scholar',
        semester: s.dutySemester || fallbackSemester,
        shiftUnit,
        status: statusFlags.join(' • '),
        contact: contactStr,
      };
    });

    autoTable(doc, {
      startY: 59,
      columns: tableColumns,
      body: tableRows,
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 7.2,
        cellPadding: 2,
        textColor: [35, 45, 50],
        lineColor: [225, 230, 232],
        lineWidth: 0.15,
        valign: 'middle',
      },
      headStyles: {
        fillColor: [16, 85, 60],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 7.3,
        halign: 'left',
      },
      columnStyles: {
        index: { halign: 'center', cellWidth: 8 },
        name: { fontStyle: 'bold', cellWidth: 42 },
        studentId: { cellWidth: 24 },
        affiliation: { cellWidth: 24 },
        program: { cellWidth: 42 },
        semester: { cellWidth: 34 },
        shiftUnit: { cellWidth: 35 },
        status: { halign: 'center', cellWidth: 22 },
        contact: { cellWidth: 38 },
      },
      alternateRowStyles: {
        fillColor: [250, 252, 252],
      },
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.dataKey === 'status') {
          const raw = String(data.cell.raw || '');
          if (raw.startsWith('Active')) {
            data.cell.styles.textColor = [16, 125, 65];
            data.cell.styles.fontStyle = 'bold';
          } else if (raw.startsWith('Archived')) {
            data.cell.styles.textColor = [180, 100, 20];
          } else {
            data.cell.styles.textColor = [100, 110, 125];
          }
        }
      },
      margin: { left: 14, right: 14, bottom: 28 },
    });

    // -------------------------------------------------------------
    // 4. OFFICIAL SIGNATURES & ATTESTATION
    // -------------------------------------------------------------
    const finalY = (doc as any).lastAutoTable?.finalY || 160;
    let signY = finalY + 12;
    if (finalY > pageHeight - 36) {
      doc.addPage();
      signY = 24;
    }

    const sigColWidth = 75;
    doc.setDrawColor(180, 190, 195);
    doc.line(18, signY + 9, 18 + sigColWidth, signY + 9);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(50, 65, 75);
    doc.text(signatories.supervisorTitle || 'PREPARED & VERIFIED BY:', 18, signY + 13.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 115, 125);
    doc.text(signatories.supervisorName || 'OSC Duty Scholar Attendance Supervisor', 18, signY + 17.5);

    const rightX = pageWidth - 18 - sigColWidth;
    doc.line(rightX, signY + 9, rightX + sigColWidth, signY + 9);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(40, 50, 60);
    doc.text(signatories.officeLeadName || 'Kristoffer John Panem', rightX, signY + 13.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(80, 95, 105);
    doc.text(signatories.officeLeadTitle || 'OFFICE LEAD CLEARANCE APPROVAL', rightX, signY + 17.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 115, 125);
    doc.text(
      signatories.officeDepartmentName || orgConfig.officeName || 'Office of Strategic Communications',
      rightX,
      signY + 21.5
    );

    // -------------------------------------------------------------
    // 5. RUNNING FOOTER ON ALL PAGES
    // -------------------------------------------------------------
    const totalPages = doc.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
      doc.setPage(i);
      doc.setDrawColor(220, 225, 228);
      doc.line(14, pageHeight - 10, pageWidth - 14, pageHeight - 10);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(130, 140, 145);
      const exportFooter = exportMeta
        ? `Exported By: ${exportMeta.exportedBy} (${exportMeta.office}) at ${exportMeta.exportedAt}`
        : `${orgConfig.officeName || 'Office of Strategic Communications'} • Official Registered Scholars Directory`;
      doc.text(exportFooter, 14, pageHeight - 5.5);
      doc.text(`Page ${i} of ${totalPages}`, pageWidth - 26, pageHeight - 5.5);
    }

    const todayStr = formatLocalDateString(new Date());
    doc.save(`OSC_Registered_Scholars_List_${todayStr}.pdf`);
  },
};

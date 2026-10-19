import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  setDoc,
} from 'firebase/firestore';
import { cleanObjectForFirestore, db } from '../firebase';
import { AttendanceFilter, AttendanceLog, DutyAction, ScanResult, Scholar, ScholarDutySession, ScholarDutySummary } from '../types';
import { rosterService } from './rosterService';

const COLLECTION_NAME = 'attendance_logs';
const LOCAL_STORAGE_KEY = 'osc_duty_attendance_logs_cache_v2';

export function getTodayDateString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatTimeDisplay(date: Date): string {
  return date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
}

export function formatDateDisplay(date: Date): string {
  return date.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

/**
 * Calculates any overlapping minutes between the shift interval [start, end]
 * and the daily lunch break window (12:00 PM to 1:00 PM).
 */
export function calculateLunchOverlapMinutes(start: Date, end: Date): number {
  const startMs = start.getTime();
  const endMs = end.getTime();
  if (endMs <= startMs) return 0;

  let totalLunchMs = 0;
  const curr = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const endDateOnly = new Date(end.getFullYear(), end.getMonth(), end.getDate());

  while (curr.getTime() <= endDateOnly.getTime()) {
    const lunchStart = new Date(curr.getFullYear(), curr.getMonth(), curr.getDate(), 12, 0, 0, 0);
    const lunchEnd = new Date(curr.getFullYear(), curr.getMonth(), curr.getDate(), 13, 0, 0, 0);

    const overlapStart = Math.max(startMs, lunchStart.getTime());
    const overlapEnd = Math.min(endMs, lunchEnd.getTime());

    if (overlapEnd > overlapStart) {
      totalLunchMs += (overlapEnd - overlapStart);
    }

    curr.setDate(curr.getDate() + 1);
  }

  return Math.round(totalLunchMs / (1000 * 60));
}

/**
 * Calculates duty duration in minutes and human-readable string.
 * Automatically excludes 12:00 PM to 1:00 PM lunch break from total duty hours:
 * Any duty time falling between 12:00 PM and 1:00 PM is served as lunch break and uncounted.
 */
export function calculateDutyDuration(
  startTimeIso: string,
  endTimeIso: string
): {
  minutes: number;
  display: string;
  grossMinutes: number;
  lunchDeductedMinutes: number;
} {
  const start = new Date(startTimeIso);
  const end = new Date(endTimeIso);

  const startMs = start.getTime();
  const endMs = end.getTime();
  const grossDiffMs = Math.max(0, endMs - startMs);
  const grossMinutes = Math.round(grossDiffMs / (1000 * 60));

  if (grossMinutes <= 0) {
    return { minutes: 0, display: '0m', grossMinutes: 0, lunchDeductedMinutes: 0 };
  }

  const lunchDeductedMinutes = calculateLunchOverlapMinutes(start, end);
  const netMinutes = Math.max(0, grossMinutes - lunchDeductedMinutes);

  const hours = Math.floor(netMinutes / 60);
  const mins = netMinutes % 60;

  const display = hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;

  return {
    minutes: netMinutes,
    display,
    grossMinutes,
    lunchDeductedMinutes,
  };
}

export function calculateDuration(startTimeIso: string, endTimeIso: string): { minutes: number; display: string } {
  const res = calculateDutyDuration(startTimeIso, endTimeIso);
  return { minutes: res.minutes, display: res.display };
}

class AttendanceService {
  private logs: AttendanceLog[] = [];
  private listeners: ((logs: AttendanceLog[]) => void)[] = [];
  private unsubscribeFirestore: (() => void) | null = null;

  constructor() {
    this.loadInitialLogs();
    this.initFirestoreListener();
  }

  private loadInitialLogs() {
    if (typeof window !== 'undefined') {
      try {
        const cached = localStorage.getItem(LOCAL_STORAGE_KEY);
        if (cached) {
          const parsed = JSON.parse(cached) as AttendanceLog[];
          if (Array.isArray(parsed)) {
            this.logs = this.standardizeLogDurations(parsed);
          }
        }
      } catch (err) {
        console.warn('Failed to parse cached attendance logs:', err);
      }
    }
  }

  /**
   * Recalculates and standardizes durations on all logs to ensure 12PM-1PM lunch break is strictly deducted
   */
  private standardizeLogDurations(logsList: AttendanceLog[]): AttendanceLog[] {
    const grouped = new Map<string, AttendanceLog[]>();
    for (const log of logsList) {
      const key = `${log.scholarId}_${log.date}`;
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key)!.push(log);
    }

    const updated: AttendanceLog[] = [];
    grouped.forEach((groupLogs) => {
      groupLogs.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

      let lastIn: AttendanceLog | null = null;
      for (const log of groupLogs) {
        if (log.action === 'TIME IN') {
          lastIn = log;
          updated.push(log);
        } else if (log.action === 'TIME OUT') {
          if (lastIn) {
            const calc = calculateDutyDuration(lastIn.timestamp, log.timestamp);
            updated.push({
              ...log,
              timeIn: log.timeIn || lastIn.timeDisplay,
              timeOut: log.timeOut || log.timeDisplay,
              durationMinutes: calc.minutes,
              durationDisplay: calc.display,
              lunchDeductedMinutes: calc.lunchDeductedMinutes,
            });
          } else {
            updated.push(log);
          }
          lastIn = null;
        } else {
          updated.push(log);
        }
      }
    });

    return updated.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }

  private persistLocal() {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(this.logs));
      } catch (err) {
        console.warn('LocalStorage save logs warning:', err);
      }
    }
  }

  private initFirestoreListener() {
    if (typeof window === 'undefined') return;

    try {
      const colRef = collection(db, COLLECTION_NAME);
      this.unsubscribeFirestore = onSnapshot(
        colRef,
        (snapshot) => {
          const cloudLogs: AttendanceLog[] = [];
          snapshot.forEach((d) => {
            cloudLogs.push(d.data() as AttendanceLog);
          });

          // Cloud Firestore is the centralized single source of truth across all devices
          // Standardize durations so 12PM-1PM lunch break is guaranteed excluded everywhere
          this.logs = this.standardizeLogDurations(cloudLogs);
          this.persistLocal();
          this.notifyListeners();
        },
        (error) => {
          console.warn('Firestore onSnapshot attendance listener warning:', error);
          this.notifyListeners();
        }
      );
    } catch (err) {
      console.warn('Real-time attendance listener fallback:', err);
    }
  }

  private notifyListeners() {
    const copy = [...this.logs];
    this.listeners.forEach((listener) => {
      try {
        listener(copy);
      } catch (err) {
        console.error('Error notifying attendance listener:', err);
      }
    });
  }

  public subscribe(listener: (logs: AttendanceLog[]) => void): () => void {
    this.listeners.push(listener);
    listener([...this.logs]);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  public getLogs(): AttendanceLog[] {
    return [...this.logs].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  }

  public getTodayLogs(): AttendanceLog[] {
    const today = getTodayDateString();
    return this.logs
      .filter((log) => log.date === today)
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }

  public getScholarLogsToday(scholarId: string): AttendanceLog[] {
    const today = getTodayDateString();
    return this.logs
      .filter((log) => log.scholarId === scholarId && log.date === today)
      .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
  }

  /**
   * Centralized QR Attendance Scan Processor
   * - Finds scholar by QR (supports JSON, ID, Student Number, or URL)
   * - Automatically decides TIME IN or TIME OUT
   * - Cleans undefined values so Firestore never errors out
   * - Immediately commits locally and writes to Cloud Firestore
   */
  public async processScan(qrString: string): Promise<ScanResult> {
    const scholar = rosterService.findScholarByQR(qrString);

    if (!scholar) {
      return {
        success: false,
        errorMessage: 'Invalid Scholar QR Code. Not registered in OSC Duty Roster.',
      };
    }

    if (!scholar.active) {
      return {
        success: false,
        errorMessage: `Scholar ${scholar.name} is currently inactive or on leave.`,
      };
    }

    const now = new Date();
    const today = getTodayDateString();
    const todayScholarLogs = this.getScholarLogsToday(scholar.id);

    let action: DutyAction = 'TIME IN';
    let durationMinutes: number | undefined;
    let durationDisplay: string | undefined;
    let lunchDeductedMinutes: number | undefined;
    let timeIn: string | undefined;
    let timeOut: string | undefined;

    const timeDisplay = formatTimeDisplay(now);
    const dateDisplay = formatDateDisplay(now);

    if (todayScholarLogs.length > 0) {
      const lastLog = todayScholarLogs[todayScholarLogs.length - 1];
      if (lastLog.action === 'TIME IN') {
        action = 'TIME OUT';
        // Excludes 12:00 PM to 1:00 PM lunch break automatically
        const calc = calculateDutyDuration(lastLog.timestamp, now.toISOString());
        durationMinutes = calc.minutes;
        durationDisplay = calc.display;
        lunchDeductedMinutes = calc.lunchDeductedMinutes;
        timeIn = lastLog.timeDisplay;
        timeOut = timeDisplay;
      } else {
        action = 'TIME IN';
        timeIn = timeDisplay;
      }
    } else {
      action = 'TIME IN';
      timeIn = timeDisplay;
    }

    const logId = `LOG-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;

    const newLog: AttendanceLog = {
      id: logId,
      scholarId: scholar.id,
      studentId: scholar.studentId,
      scholarName: scholar.name,
      affiliationType: scholar.affiliationType || 'Scholar',
      program: scholar.program || '',
      photoUrl: scholar.photoUrl || '',
      action,
      timestamp: now.toISOString(),
      date: today,
      timeDisplay,
      timeIn,
      timeOut,
      assignedShift: scholar.assignedShift || scholar.program || 'OSC Duty Scholar',
      durationMinutes: durationMinutes ?? 0,
      durationDisplay: durationDisplay ?? '',
      lunchDeductedMinutes,
      method: 'QR_SCAN',
    };

    // Immediately record in-memory and local storage so the user is instantly logged in
    this.logs.unshift(newLog);
    this.persistLocal();
    this.notifyListeners();

    // Sync to Cloud Firestore with cleanObjectForFirestore (strips undefined to avoid Firestore crashes)
    try {
      const cleaned = cleanObjectForFirestore(newLog);
      await setDoc(doc(db, COLLECTION_NAME, logId), cleaned);
    } catch (cloudErr) {
      console.warn('Firestore attendance log sync notice (saved locally):', cloudErr);
    }

    return {
      success: true,
      scholar,
      action,
      timestamp: now.toISOString(),
      timeDisplay,
      timeIn: newLog.timeIn || timeIn,
      timeOut: newLog.timeOut || timeOut,
      dateDisplay,
      durationDisplay,
      lunchDeductedMinutes,
      log: newLog,
    };
  }

  public getScholarsCurrentlyOnDuty(): {
    scholarId: string;
    scholarName: string;
    studentId: string;
    timeInDisplay: string;
    timestamp: string;
  }[] {
    const scholars = rosterService.getScholars();
    const activeOnDuty: {
      scholarId: string;
      scholarName: string;
      studentId: string;
      timeInDisplay: string;
      timestamp: string;
    }[] = [];

    scholars.forEach((scholar) => {
      const logsToday = this.getScholarLogsToday(scholar.id);
      if (logsToday.length > 0) {
        const lastLog = logsToday[logsToday.length - 1];
        if (lastLog.action === 'TIME IN') {
          activeOnDuty.push({
            scholarId: scholar.id,
            scholarName: scholar.name,
            studentId: scholar.studentId,
            timeInDisplay: lastLog.timeDisplay,
            timestamp: lastLog.timestamp,
          });
        }
      }
    });

    return activeOnDuty;
  }

  public async addManualLog(entry: {
    scholarId: string;
    action: DutyAction;
    date: string;
    time: string; // HH:mm
    notes?: string;
  }): Promise<AttendanceLog> {
    const scholar = rosterService.getScholarById(entry.scholarId);
    if (!scholar) throw new Error('Scholar not found');

    const combinedDateTime = new Date(`${entry.date}T${entry.time}:00`);
    const timeDisplay = formatTimeDisplay(combinedDateTime);

    let durationMinutes = 0;
    let durationDisplay = '';
    let lunchDeductedMinutes = 0;

    if (entry.action === 'TIME OUT') {
      const prevLogs = this.logs
        .filter((l) => l.scholarId === entry.scholarId && l.date === entry.date && l.action === 'TIME IN')
        .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

      if (prevLogs.length > 0) {
        const lastIn = prevLogs[prevLogs.length - 1];
        const calc = calculateDutyDuration(lastIn.timestamp, combinedDateTime.toISOString());
        durationMinutes = calc.minutes;
        durationDisplay = calc.display;
        lunchDeductedMinutes = calc.lunchDeductedMinutes;
      }
    }

    const logId = `LOG-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    const newLog: AttendanceLog = {
      id: logId,
      scholarId: scholar.id,
      studentId: scholar.studentId,
      scholarName: scholar.name,
      affiliationType: scholar.affiliationType || 'Scholar',
      program: scholar.program || '',
      photoUrl: scholar.photoUrl || '',
      action: entry.action,
      timestamp: combinedDateTime.toISOString(),
      date: entry.date,
      timeDisplay,
      timeIn: entry.action === 'TIME IN' ? timeDisplay : undefined,
      timeOut: entry.action === 'TIME OUT' ? timeDisplay : undefined,
      assignedShift: scholar.assignedShift || scholar.program || 'OSC Duty Scholar',
      durationMinutes,
      durationDisplay,
      lunchDeductedMinutes,
      method: 'MANUAL_ENTRY',
      notes: entry.notes || 'Admin manual entry',
    };

    this.logs.unshift(newLog);
    this.persistLocal();
    this.notifyListeners();

    try {
      const cleaned = cleanObjectForFirestore(newLog);
      await setDoc(doc(db, COLLECTION_NAME, logId), cleaned);
    } catch (error) {
      console.warn('Firestore manual log write notice:', error);
    }

    return newLog;
  }

  public async deleteLog(id: string): Promise<void> {
    this.logs = this.logs.filter((l) => l.id !== id);
    this.persistLocal();
    this.notifyListeners();

    try {
      await deleteDoc(doc(db, COLLECTION_NAME, id));
    } catch (error) {
      console.warn('Firestore delete log notice:', error);
    }
  }

  /**
   * Resolves exact Time In and Time Out for any attendance log
   */
  public getLogTimeDetails(log: AttendanceLog): { timeIn: string; timeOut?: string; isOnDuty: boolean } {
    if (log.timeIn && log.timeOut) {
      return { timeIn: log.timeIn, timeOut: log.timeOut, isOnDuty: false };
    }

    if (log.action === 'TIME OUT') {
      const timeOut = log.timeOut || log.timeDisplay;
      let timeIn = log.timeIn;

      if (!timeIn) {
        // Look up corresponding TIME IN for this scholar on the same date
        const scholarLogs = this.logs
          .filter((l) => l.scholarId === log.scholarId && l.date === log.date)
          .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

        const prevIn = scholarLogs
          .filter(
            (l) => l.action === 'TIME IN' && new Date(l.timestamp).getTime() <= new Date(log.timestamp).getTime()
          )
          .pop();

        if (prevIn) {
          timeIn = prevIn.timeDisplay;
        } else if (log.durationMinutes && log.durationMinutes > 0) {
          const endMs = new Date(log.timestamp).getTime();
          const startMs = new Date(endMs - log.durationMinutes * 60 * 1000);
          timeIn = formatTimeDisplay(startMs);
        } else {
          timeIn = log.timeDisplay;
        }
      }

      return { timeIn: timeIn || log.timeDisplay, timeOut, isOnDuty: false };
    }

    // It's a TIME IN log
    const timeIn = log.timeIn || log.timeDisplay;

    // Check if there is a later matching TIME OUT for this duty shift
    const scholarLogs = this.logs
      .filter((l) => l.scholarId === log.scholarId && l.date === log.date)
      .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

    const thisIdx = scholarLogs.findIndex((l) => l.id === log.id);
    let nextOut: AttendanceLog | undefined;
    if (thisIdx !== -1) {
      for (let i = thisIdx + 1; i < scholarLogs.length; i++) {
        if (scholarLogs[i].action === 'TIME OUT') {
          nextOut = scholarLogs[i];
          break;
        } else if (scholarLogs[i].action === 'TIME IN') {
          break;
        }
      }
    }

    if (nextOut) {
      return { timeIn, timeOut: nextOut.timeDisplay, isOnDuty: false };
    }

    // Check if scholar is currently on duty
    const todayLogs = this.getScholarLogsToday(log.scholarId);
    const lastToday = todayLogs.length > 0 ? todayLogs[todayLogs.length - 1] : null;
    const isCurrentlyOnDuty = lastToday?.action === 'TIME IN' && lastToday?.id === log.id;

    return { timeIn, timeOut: undefined, isOnDuty: isCurrentlyOnDuty };
  }

  public filterLogs(filter: AttendanceFilter): AttendanceLog[] {
    const all = this.getLogs();
    const today = getTodayDateString();

    const yesterdayObj = new Date();
    yesterdayObj.setDate(yesterdayObj.getDate() - 1);
    const yesterday = yesterdayObj.toISOString().split('T')[0];

    const weekAgoObj = new Date();
    weekAgoObj.setDate(weekAgoObj.getDate() - 7);
    const weekAgo = weekAgoObj.toISOString().split('T')[0];

    return all.filter((log) => {
      // Date filter
      if (filter.date === 'today' && log.date !== today) return false;
      if (filter.date === 'yesterday' && log.date !== yesterday) return false;
      if (filter.date === 'this-week' && log.date < weekAgo) return false;
      if (filter.date === 'custom') {
        if (filter.customStartDate && log.date < filter.customStartDate) return false;
        if (filter.customEndDate && log.date > filter.customEndDate) return false;
      } else if (
        filter.date !== 'all' &&
        filter.date !== 'today' &&
        filter.date !== 'yesterday' &&
        filter.date !== 'this-week'
      ) {
        if (log.date !== filter.date) return false;
      }

      // Scholar filter
      if (filter.scholarId !== 'all' && log.scholarId !== filter.scholarId) return false;

      // Affiliation filter (Scholar / Volunteer / Both)
      if (filter.affiliation && filter.affiliation !== 'all') {
        const logAffiliation = log.affiliationType || 'Scholar';
        if (logAffiliation !== filter.affiliation) return false;
      }

      // Action filter
      if (filter.action !== 'all' && log.action !== filter.action) return false;

      // Search query filter
      if (filter.searchQuery.trim()) {
        const q = filter.searchQuery.toLowerCase().trim();
        const matchName = log.scholarName.toLowerCase().includes(q);
        const matchStudentId = log.studentId.toLowerCase().includes(q);
        const matchNotes = (log.notes || '').toLowerCase().includes(q);
        const matchAffiliation = (log.affiliationType || '').toLowerCase().includes(q);
        if (!matchName && !matchStudentId && !matchNotes && !matchAffiliation) return false;
      }

      return true;
    });
  }

  public exportToCSV(logsToExport: AttendanceLog[]): string {
    const headers = [
      'Record ID',
      'Date',
      'Scholar Name',
      'Affiliation / Role',
      'Student ID',
      'Program',
      'Time In',
      'Time Out',
      'Action Status',
      'Duration (Minutes)',
      'Duration Display',
      'Method',
      'Notes',
      'Timestamp (ISO)',
    ];

    const rows = logsToExport.map((log) => {
      const times = this.getLogTimeDetails(log);
      return [
        `"${log.id}"`,
        `"${log.date}"`,
        `"${log.scholarName.replace(/"/g, '""')}"`,
        `"${log.affiliationType || 'Scholar'}"`,
        `"${log.studentId}"`,
        `"${(log.program || log.assignedShift || '').replace(/"/g, '""')}"`,
        `"${times.timeIn}"`,
        `"${times.timeOut || (times.isOnDuty ? 'Active On Duty' : '—')}"`,
        `"${log.action}"`,
        log.durationMinutes ?? 0,
        `"${log.durationDisplay || ''}"`,
        `"${log.method}"`,
        `"${(log.notes || '').replace(/"/g, '""')}"`,
        `"${log.timestamp}"`,
      ];
    });

    return [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
  }

  public downloadCSV(logsToExport: AttendanceLog[], filenamePrefix = 'OSC_Duty_Attendance_Logs') {
    const csvContent = this.exportToCSV(logsToExport);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const today = getTodayDateString();
    link.setAttribute('href', url);
    link.setAttribute('download', `${filenamePrefix}_${today}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  /**
   * Calculates comprehensive duty hours summary per scholar profile
   */
  public getDutyHoursSummary(
    scholars: Scholar[],
    period: 'all' | 'today' | 'this-week' | 'this-month' | 'custom' = 'all',
    customStart?: string,
    customEnd?: string
  ): ScholarDutySummary[] {
    const today = getTodayDateString();
    const currentMonth = today.substring(0, 7);

    const weekAgoObj = new Date();
    weekAgoObj.setDate(weekAgoObj.getDate() - 7);
    const weekAgoStr = weekAgoObj.toISOString().split('T')[0];

    const filteredLogs = this.logs.filter((log) => {
      if (period === 'today') return log.date === today;
      if (period === 'this-week') return log.date >= weekAgoStr;
      if (period === 'this-month') return log.date.startsWith(currentMonth);
      if (period === 'custom') {
        if (customStart && log.date < customStart) return false;
        if (customEnd && log.date > customEnd) return false;
        return true;
      }
      return true;
    });

    return scholars.map((scholar) => {
      const scholarLogs = filteredLogs
        .filter((l) => l.scholarId === scholar.id)
        .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

      const sessions: ScholarDutySession[] = [];
      let currentPendingIn: AttendanceLog | null = null;
      let totalMinutes = 0;

      for (const log of scholarLogs) {
        if (log.action === 'TIME IN') {
          currentPendingIn = log;
        } else if (log.action === 'TIME OUT') {
          let duration = log.durationMinutes || 0;
          let durationDisplay = log.durationDisplay || '';

          if (currentPendingIn) {
            const calc = calculateDutyDuration(currentPendingIn.timestamp, log.timestamp);
            duration = calc.minutes;
            durationDisplay = calc.display;
          }

          totalMinutes += duration;

          sessions.unshift({
            logId: log.id,
            date: log.date,
            timeIn: currentPendingIn ? currentPendingIn.timeDisplay : (log.timeIn || '—'),
            timeOut: log.timeDisplay,
            durationMinutes: duration,
            durationDisplay: durationDisplay || `${Math.floor(duration / 60)}h ${duration % 60}m`,
            method: log.method,
            notes: log.notes,
          });

          currentPendingIn = null;
        }
      }

      const todayLogs = this.getScholarLogsToday(scholar.id);
      const isCurrentlyOnDuty =
        todayLogs.length > 0 && todayLogs[todayLogs.length - 1].action === 'TIME IN';
      const activeSince = isCurrentlyOnDuty ? todayLogs[todayLogs.length - 1].timeDisplay : undefined;

      const hours = Math.floor(totalMinutes / 60);
      const mins = totalMinutes % 60;
      const totalHoursDisplay = hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;
      const decimalHours = Number((totalMinutes / 60).toFixed(1));

      return {
        scholarId: scholar.id,
        studentId: scholar.studentId,
        name: scholar.name,
        affiliationType: scholar.affiliationType || 'Scholar',
        targetDutyHours: scholar.targetDutyHours,
        program: scholar.program,
        photoUrl: scholar.photoUrl,
        totalMinutes,
        totalHoursDisplay,
        decimalHours,
        completedShiftsCount: sessions.length,
        isCurrentlyOnDuty,
        activeSince,
        sessions,
      };
    }).sort((a, b) => b.totalMinutes - a.totalMinutes);
  }

  public downloadDutyHoursSummaryCSV(
    summaries: ScholarDutySummary[],
    periodLabel = 'All-Time',
    systemGoalHours = 50
  ) {
    const headers = [
      'Scholar ID',
      'Student ID Number',
      'Scholar Full Name',
      'Affiliation / Role',
      'Academic Program',
      'Target Duty Goal (Hours)',
      'Completed Shifts',
      'Total Duty Hours',
      'Decimal Hours',
      'Total Minutes',
      'Goal Progress (%)',
      'Goal Status',
      'Current Duty Status',
    ];

    const rows = summaries.map((s) => {
      const goal = s.targetDutyHours || systemGoalHours;
      const progressPct = Math.min(100, Math.round((s.totalMinutes / (goal * 60)) * 100));
      const metStatus = s.totalMinutes >= goal * 60 ? 'CLEARED / MET GOAL' : 'IN PROGRESS';

      return [
        `"${s.scholarId}"`,
        `"${s.studentId}"`,
        `"${s.name.replace(/"/g, '""')}"`,
        `"${s.affiliationType || 'Scholar'}"`,
        `"${(s.program || '').replace(/"/g, '""')}"`,
        goal,
        s.completedShiftsCount,
        `"${s.totalHoursDisplay}"`,
        s.decimalHours,
        s.totalMinutes,
        `${progressPct}%`,
        `"${metStatus}"`,
        `"${s.isCurrentlyOnDuty ? `On Duty (since ${s.activeSince})` : 'Off Duty'}"`,
      ];
    });

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const today = getTodayDateString();
    link.setAttribute('href', url);
    link.setAttribute('download', `OSC_Duty_Hours_Report_${periodLabel}_${today}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }
}

export const attendanceService = new AttendanceService();

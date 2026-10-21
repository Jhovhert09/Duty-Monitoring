import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  setDoc,
} from 'firebase/firestore';
import { cleanObjectForFirestore, db } from '../firebase';
import { AttendanceFilter, AttendanceLog, DailyScholarDutyTotal, DutyAction, ScanResult, Scholar, ScholarDutySession, ScholarDutySummary } from '../types';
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

/**
 * Robustly parses any date string + time string into a valid Date object.
 * Supports:
 * - 12-hour clock (e.g., "03:30:00 PM", "9:32 AM", "12:00 PM")
 * - 24-hour clock (e.g., "15:30", "08:00:00")
 * - ISO strings or timestamp strings
 */
export function parseTimeToDate(dateStr: string, timeStr: string): Date | null {
  if (!dateStr || !timeStr) return null;
  const trimmed = timeStr.trim();

  // If already an ISO format string
  if (trimmed.includes('T') || (trimmed.includes('-') && trimmed.includes(':'))) {
    const d = new Date(trimmed);
    if (!isNaN(d.getTime())) return d;
  }

  // 12-hour format e.g. "03:30:00 PM" or "9:32 AM"
  const ampmMatch = trimmed.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)$/i);
  if (ampmMatch) {
    let hours = parseInt(ampmMatch[1], 10);
    const minutes = parseInt(ampmMatch[2], 10);
    const seconds = ampmMatch[3] ? parseInt(ampmMatch[3], 10) : 0;
    const isPM = ampmMatch[4].toUpperCase() === 'PM';
    if (isPM && hours < 12) hours += 12;
    if (!isPM && hours === 12) hours = 0;

    const parts = dateStr.split('-');
    if (parts.length === 3) {
      const year = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10) - 1;
      const day = parseInt(parts[2], 10);
      const d = new Date(year, month, day, hours, minutes, seconds);
      if (!isNaN(d.getTime())) return d;
    }
  }

  // 24-hour format e.g. "15:30" or "08:00:00"
  const time24Match = trimmed.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (time24Match) {
    const hours = parseInt(time24Match[1], 10);
    const minutes = parseInt(time24Match[2], 10);
    const seconds = time24Match[3] ? parseInt(time24Match[3], 10) : 0;
    const parts = dateStr.split('-');
    if (parts.length === 3) {
      const year = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10) - 1;
      const day = parseInt(parts[2], 10);
      const d = new Date(year, month, day, hours, minutes, seconds);
      if (!isNaN(d.getTime())) return d;
    }
  }

  // Generic fallback
  try {
    const d = new Date(`${dateStr} ${trimmed}`);
    if (!isNaN(d.getTime())) return d;
  } catch {}

  return null;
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
   * Recalculates and standardizes durations on all logs to ensure:
   * 1. 12PM-1PM lunch break is strictly deducted on all duty records
   * 2. Both paired TIME IN and TIME OUT logs have duration populated
   * 3. Manual entries always have duration calculated and never blank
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

      let lastInIndex = -1;
      let lastIn: AttendanceLog | null = null;

      for (const log of groupLogs) {
        if (log.action === 'TIME IN') {
          lastIn = log;
          lastInIndex = updated.length;
          updated.push(log);
        } else if (log.action === 'TIME OUT') {
          if (lastIn && lastInIndex !== -1) {
            const calc = calculateDutyDuration(lastIn.timestamp, log.timestamp);
            const inDisp = lastIn.timeIn || lastIn.timeDisplay;
            const outDisp = log.timeOut || log.timeDisplay;

            // Update the matching TIME IN log so both rows show full duration details
            updated[lastInIndex] = {
              ...updated[lastInIndex],
              timeIn: inDisp,
              timeOut: outDisp,
              durationMinutes: calc.minutes,
              durationDisplay: calc.display,
              lunchDeductedMinutes: calc.lunchDeductedMinutes,
            };

            updated.push({
              ...log,
              timeIn: inDisp,
              timeOut: outDisp,
              durationMinutes: calc.minutes,
              durationDisplay: calc.display,
              lunchDeductedMinutes: calc.lunchDeductedMinutes,
            });
          } else {
            // Standalone TIME OUT log or manual record
            const resolvedLog = { ...log };
            if (!resolvedLog.durationDisplay || resolvedLog.durationMinutes === 0) {
              if (resolvedLog.timeIn && resolvedLog.timeOut && resolvedLog.timeIn !== resolvedLog.timeOut) {
                const inD = parseTimeToDate(resolvedLog.date, resolvedLog.timeIn);
                const outD = parseTimeToDate(resolvedLog.date, resolvedLog.timeOut);
                if (inD && outD && outD.getTime() > inD.getTime()) {
                  const calc = calculateDutyDuration(inD.toISOString(), outD.toISOString());
                  resolvedLog.durationMinutes = calc.minutes;
                  resolvedLog.durationDisplay = calc.display;
                  resolvedLog.lunchDeductedMinutes = calc.lunchDeductedMinutes;
                }
              } else if (resolvedLog.method === 'MANUAL_ENTRY' || resolvedLog.notes?.toLowerCase().includes('manual')) {
                // If a manual entry has identical timeIn & timeOut or only one time (e.g. 03:30:00 PM)
                const outD = parseTimeToDate(resolvedLog.date, resolvedLog.timeOut || resolvedLog.timeDisplay);
                if (outD) {
                  const hour = outD.getHours();
                  const startHour = hour >= 13 ? 13 : 8;
                  const inD = new Date(outD.getFullYear(), outD.getMonth(), outD.getDate(), startHour, 0, 0);
                  if (outD.getTime() > inD.getTime()) {
                    const calc = calculateDutyDuration(inD.toISOString(), outD.toISOString());
                    resolvedLog.timeIn = formatTimeDisplay(inD);
                    resolvedLog.timeOut = formatTimeDisplay(outD);
                    resolvedLog.durationMinutes = calc.minutes;
                    resolvedLog.durationDisplay = calc.display;
                    resolvedLog.lunchDeductedMinutes = calc.lunchDeductedMinutes;
                  }
                }
              }
            }
            updated.push(resolvedLog);
          }
          lastIn = null;
          lastInIndex = -1;
        } else {
          updated.push(log);
        }
      }
    });

    // Final pass for any standalone manual entries
    for (let i = 0; i < updated.length; i++) {
      const log = updated[i];
      if (log.method === 'MANUAL_ENTRY' && (!log.durationDisplay || log.durationMinutes === 0)) {
        if (log.timeIn && log.timeOut && log.timeIn !== log.timeOut) {
          const inD = parseTimeToDate(log.date, log.timeIn);
          const outD = parseTimeToDate(log.date, log.timeOut);
          if (inD && outD && outD.getTime() > inD.getTime()) {
            const calc = calculateDutyDuration(inD.toISOString(), outD.toISOString());
            updated[i] = {
              ...log,
              durationMinutes: calc.minutes,
              durationDisplay: calc.display,
              lunchDeductedMinutes: calc.lunchDeductedMinutes,
            };
          }
        } else {
          const outD = parseTimeToDate(log.date, log.timeOut || log.timeDisplay);
          if (outD) {
            const hour = outD.getHours();
            const startHour = hour >= 13 ? 13 : 8;
            const inD = new Date(outD.getFullYear(), outD.getMonth(), outD.getDate(), startHour, 0, 0);
            if (outD.getTime() > inD.getTime()) {
              const calc = calculateDutyDuration(inD.toISOString(), outD.toISOString());
              updated[i] = {
                ...log,
                timeIn: formatTimeDisplay(inD),
                timeOut: formatTimeDisplay(outD),
                durationMinutes: calc.minutes,
                durationDisplay: calc.display,
                lunchDeductedMinutes: calc.lunchDeductedMinutes,
              };
            }
          }
        }
      }
    }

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
    time: string; // HH:mm or full time
    timeIn?: string; // Optional custom timeIn
    timeOut?: string; // Optional custom timeOut
    durationMinutes?: number;
    durationDisplay?: string;
    lunchDeductedMinutes?: number;
    notes?: string;
  }): Promise<AttendanceLog> {
    const scholar = rosterService.getScholarById(entry.scholarId);
    if (!scholar) throw new Error('Scholar not found');

    const combinedDateTime = parseTimeToDate(entry.date, entry.time) || new Date(`${entry.date}T${entry.time}:00`);
    const timeDisplay = formatTimeDisplay(combinedDateTime);

    let durationMinutes = entry.durationMinutes || 0;
    let durationDisplay = entry.durationDisplay || '';
    let lunchDeductedMinutes = entry.lunchDeductedMinutes || 0;
    let resolvedTimeIn: string | undefined = entry.action === 'TIME IN' ? timeDisplay : undefined;
    let resolvedTimeOut: string | undefined = entry.action === 'TIME OUT' ? timeDisplay : undefined;

    if (entry.timeIn && entry.timeOut) {
      const inDate = parseTimeToDate(entry.date, entry.timeIn);
      const outDate = parseTimeToDate(entry.date, entry.timeOut);
      if (inDate && outDate && outDate.getTime() > inDate.getTime()) {
        const calc = calculateDutyDuration(inDate.toISOString(), outDate.toISOString());
        durationMinutes = calc.minutes;
        durationDisplay = calc.display;
        lunchDeductedMinutes = calc.lunchDeductedMinutes;
        resolvedTimeIn = formatTimeDisplay(inDate);
        resolvedTimeOut = formatTimeDisplay(outDate);
      }
    } else if (entry.action === 'TIME OUT') {
      if (entry.timeIn) {
        const inDate = parseTimeToDate(entry.date, entry.timeIn);
        if (inDate && combinedDateTime.getTime() > inDate.getTime()) {
          const calc = calculateDutyDuration(inDate.toISOString(), combinedDateTime.toISOString());
          durationMinutes = calc.minutes;
          durationDisplay = calc.display;
          lunchDeductedMinutes = calc.lunchDeductedMinutes;
          resolvedTimeIn = formatTimeDisplay(inDate);
        }
      } else {
        const prevLogs = this.logs
          .filter((l) => l.scholarId === entry.scholarId && l.date === entry.date && l.action === 'TIME IN')
          .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

        if (prevLogs.length > 0) {
          const lastIn = prevLogs[prevLogs.length - 1];
          const calc = calculateDutyDuration(lastIn.timestamp, combinedDateTime.toISOString());
          durationMinutes = calc.minutes;
          durationDisplay = calc.display;
          lunchDeductedMinutes = calc.lunchDeductedMinutes;
          resolvedTimeIn = lastIn.timeDisplay;
        } else {
          // If no previous TIME IN, infer shift start from afternoon (13:00) or morning (08:00)
          const hour = combinedDateTime.getHours();
          const startHour = hour >= 13 ? 13 : 8;
          const inDate = new Date(combinedDateTime.getFullYear(), combinedDateTime.getMonth(), combinedDateTime.getDate(), startHour, 0, 0);
          if (combinedDateTime.getTime() > inDate.getTime()) {
            const calc = calculateDutyDuration(inDate.toISOString(), combinedDateTime.toISOString());
            durationMinutes = calc.minutes;
            durationDisplay = calc.display;
            lunchDeductedMinutes = calc.lunchDeductedMinutes;
            resolvedTimeIn = formatTimeDisplay(inDate);
          }
        }
      }
    } else if (entry.action === 'TIME IN') {
      if (entry.timeOut) {
        const outDate = parseTimeToDate(entry.date, entry.timeOut);
        if (outDate && outDate.getTime() > combinedDateTime.getTime()) {
          const calc = calculateDutyDuration(combinedDateTime.toISOString(), outDate.toISOString());
          durationMinutes = calc.minutes;
          durationDisplay = calc.display;
          lunchDeductedMinutes = calc.lunchDeductedMinutes;
          resolvedTimeOut = formatTimeDisplay(outDate);
        }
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
      timeIn: resolvedTimeIn,
      timeOut: resolvedTimeOut,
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

  /**
   * Automatically adds a complete duty shift (Clock In and Clock Out) with
   * auto-calculated net duration and 12:00 PM – 1:00 PM lunch break exclusion.
   * Both inLog and outLog are stored with durationMinutes and durationDisplay.
   */
  public async addManualShift(entry: {
    scholarId: string;
    date: string;
    timeIn: string; // HH:mm or formatted
    timeOut: string; // HH:mm or formatted
    notes?: string;
  }): Promise<{ inLog: AttendanceLog; outLog: AttendanceLog }> {
    const scholar = rosterService.getScholarById(entry.scholarId);
    if (!scholar) throw new Error('Scholar not found in active roster.');

    const inDate = parseTimeToDate(entry.date, entry.timeIn);
    const outDate = parseTimeToDate(entry.date, entry.timeOut);

    if (!inDate || !outDate || isNaN(inDate.getTime()) || isNaN(outDate.getTime())) {
      throw new Error('Invalid Time In or Time Out format.');
    }

    if (outDate.getTime() <= inDate.getTime()) {
      throw new Error('Clock Out time must be later than Clock In time.');
    }

    const calc = calculateDutyDuration(inDate.toISOString(), outDate.toISOString());
    const inDisplay = formatTimeDisplay(inDate);
    const outDisplay = formatTimeDisplay(outDate);

    const inLogId = `LOG-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    const outLogId = `LOG-${Date.now() + 5}-${Math.random().toString(36).substring(2, 6)}`;

    const inLog: AttendanceLog = {
      id: inLogId,
      scholarId: scholar.id,
      studentId: scholar.studentId,
      scholarName: scholar.name,
      affiliationType: scholar.affiliationType || 'Scholar',
      program: scholar.program || '',
      photoUrl: scholar.photoUrl || '',
      action: 'TIME IN',
      timestamp: inDate.toISOString(),
      date: entry.date,
      timeDisplay: inDisplay,
      timeIn: inDisplay,
      timeOut: outDisplay,
      assignedShift: scholar.assignedShift || scholar.program || 'OSC Duty Scholar',
      durationMinutes: calc.minutes,
      durationDisplay: calc.display,
      lunchDeductedMinutes: calc.lunchDeductedMinutes,
      method: 'MANUAL_ENTRY',
      notes: entry.notes || 'Manual shift entry',
    };

    const outLog: AttendanceLog = {
      id: outLogId,
      scholarId: scholar.id,
      studentId: scholar.studentId,
      scholarName: scholar.name,
      affiliationType: scholar.affiliationType || 'Scholar',
      program: scholar.program || '',
      photoUrl: scholar.photoUrl || '',
      action: 'TIME OUT',
      timestamp: outDate.toISOString(),
      date: entry.date,
      timeDisplay: outDisplay,
      timeIn: inDisplay,
      timeOut: outDisplay,
      assignedShift: scholar.assignedShift || scholar.program || 'OSC Duty Scholar',
      durationMinutes: calc.minutes,
      durationDisplay: calc.display,
      lunchDeductedMinutes: calc.lunchDeductedMinutes,
      method: 'MANUAL_ENTRY',
      notes: entry.notes || 'Manual shift entry',
    };

    this.logs.unshift(outLog);
    this.logs.unshift(inLog);
    this.persistLocal();
    this.notifyListeners();

    try {
      await setDoc(doc(db, COLLECTION_NAME, inLogId), cleanObjectForFirestore(inLog));
      await setDoc(doc(db, COLLECTION_NAME, outLogId), cleanObjectForFirestore(outLog));
    } catch (error) {
      console.warn('Firestore manual shift write notice:', error);
    }

    return { inLog, outLog };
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
   * Updates an existing attendance record and recalculates duration automatically
   */
  public async updateLog(id: string, updates: Partial<AttendanceLog>): Promise<AttendanceLog> {
    const idx = this.logs.findIndex((l) => l.id === id);
    if (idx === -1) throw new Error('Attendance log not found');

    const current = this.logs[idx];
    const updated: AttendanceLog = {
      ...current,
      ...updates,
    };

    // If timeIn and timeOut are provided/updated, ensure duration is auto recalculated
    if (updated.date && (updated.timeIn || updated.timeOut)) {
      const inDate = parseTimeToDate(updated.date, updated.timeIn || current.timeDisplay);
      const outDate = parseTimeToDate(updated.date, updated.timeOut || current.timeDisplay);
      if (inDate && outDate && outDate.getTime() > inDate.getTime()) {
        const calc = calculateDutyDuration(inDate.toISOString(), outDate.toISOString());
        updated.durationMinutes = calc.minutes;
        updated.durationDisplay = calc.display;
        updated.lunchDeductedMinutes = calc.lunchDeductedMinutes;
        updated.timeIn = formatTimeDisplay(inDate);
        updated.timeOut = formatTimeDisplay(outDate);
      }
    }

    this.logs[idx] = updated;
    this.persistLocal();
    this.notifyListeners();

    try {
      const cleaned = cleanObjectForFirestore(updated);
      await setDoc(doc(db, COLLECTION_NAME, id), cleaned);
    } catch (err) {
      console.warn('Firestore updateLog notice:', err);
    }

    return updated;
  }

  /**
   * Resolves exact Time In, Time Out, and Duration details for any attendance log.
   * Guarantees that if start and end are known, or if log method is manual,
   * durationMinutes and durationDisplay are accurately computed with 12PM-1PM lunch excluded.
   */
  public getLogTimeDetails(log: AttendanceLog): {
    timeIn: string;
    timeOut?: string;
    durationMinutes: number;
    durationDisplay: string;
    lunchDeductedMinutes: number;
    isOnDuty: boolean;
  } {
    let timeIn = log.timeIn;
    let timeOut = log.timeOut;
    let durationMinutes = log.durationMinutes || 0;
    let durationDisplay = log.durationDisplay || '';
    let lunchDeductedMinutes = log.lunchDeductedMinutes || 0;
    let isOnDuty = false;

    if (log.action === 'TIME OUT') {
      timeOut = timeOut || log.timeDisplay;

      if (!timeIn || timeIn === timeOut) {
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
        } else if (durationMinutes > 0) {
          const endMs = new Date(log.timestamp).getTime();
          const startMs = new Date(endMs - durationMinutes * 60 * 1000);
          timeIn = formatTimeDisplay(startMs);
        } else {
          // If manual or standalone TIME OUT, infer start from shift (13:00 afternoon or 08:00 morning)
          const outD = parseTimeToDate(log.date, timeOut);
          if (outD) {
            const hour = outD.getHours();
            const startHour = hour >= 13 ? 13 : 8;
            const inD = new Date(outD.getFullYear(), outD.getMonth(), outD.getDate(), startHour, 0, 0);
            timeIn = formatTimeDisplay(inD);
          } else {
            timeIn = '08:00:00 AM';
          }
        }
      }
    } else {
      // It's a TIME IN log
      timeIn = timeIn || log.timeDisplay;

      if (!timeOut) {
        const scholarLogs = this.logs
          .filter((l) => l.scholarId === log.scholarId && l.date === log.date)
          .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

        const thisIdx = scholarLogs.findIndex((l) => l.id === log.id);
        if (thisIdx !== -1) {
          for (let i = thisIdx + 1; i < scholarLogs.length; i++) {
            if (scholarLogs[i].action === 'TIME OUT') {
              timeOut = scholarLogs[i].timeOut || scholarLogs[i].timeDisplay;
              break;
            } else if (scholarLogs[i].action === 'TIME IN') {
              break;
            }
          }
        }
      }

      if (!timeOut) {
        const todayLogs = this.getScholarLogsToday(log.scholarId);
        const lastToday = todayLogs.length > 0 ? todayLogs[todayLogs.length - 1] : null;
        isOnDuty = lastToday?.action === 'TIME IN' && lastToday?.id === log.id;
      }
    }

    // Now resolve duration if missing or if durationDisplay is empty
    if ((!durationDisplay || durationMinutes === 0) && timeIn && timeOut && timeIn !== timeOut) {
      const inD = parseTimeToDate(log.date, timeIn);
      const outD = parseTimeToDate(log.date, timeOut);
      if (inD && outD && outD.getTime() > inD.getTime()) {
        const calc = calculateDutyDuration(inD.toISOString(), outD.toISOString());
        durationMinutes = calc.minutes;
        durationDisplay = calc.display;
        lunchDeductedMinutes = calc.lunchDeductedMinutes;
      }
    }

    return {
      timeIn: timeIn || log.timeDisplay,
      timeOut,
      durationMinutes,
      durationDisplay,
      lunchDeductedMinutes,
      isOnDuty,
    };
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
      let totalLunchDeductedMinutes = 0;

      for (const log of scholarLogs) {
        if (log.action === 'TIME IN') {
          currentPendingIn = log;
        } else if (log.action === 'TIME OUT') {
          let duration = log.durationMinutes || 0;
          let durationDisplay = log.durationDisplay || '';
          let lunchDeducted = log.lunchDeductedMinutes || 0;
          let timeIn = '';
          let timeOut = log.timeOut || log.timeDisplay;

          if (currentPendingIn) {
            const calc = calculateDutyDuration(currentPendingIn.timestamp, log.timestamp);
            duration = calc.minutes;
            durationDisplay = calc.display;
            lunchDeducted = calc.lunchDeductedMinutes;
            timeIn = currentPendingIn.timeDisplay;
          } else {
            // Standalone or un-paired TIME OUT: resolve using getLogTimeDetails
            const times = this.getLogTimeDetails(log);
            timeIn = times.timeIn;
            timeOut = times.timeOut || log.timeDisplay;
            duration = times.durationMinutes || log.durationMinutes || 0;
            durationDisplay = times.durationDisplay || log.durationDisplay || '';
            lunchDeducted = times.lunchDeductedMinutes || log.lunchDeductedMinutes || 0;

            // If timeIn is still empty, '—', or identical to timeOut
            if (!timeIn || timeIn === '—' || timeIn === timeOut) {
              if (log.timeIn && log.timeIn !== timeOut && log.timeIn !== '—') {
                timeIn = log.timeIn;
              } else {
                const outD = parseTimeToDate(log.date, timeOut);
                if (outD && duration > 0) {
                  const startMs = new Date(outD.getTime() - (duration + lunchDeducted) * 60 * 1000);
                  timeIn = formatTimeDisplay(startMs);
                } else if (outD) {
                  const startHour = outD.getHours() >= 13 ? 13 : 8;
                  const inD = new Date(outD.getFullYear(), outD.getMonth(), outD.getDate(), startHour, 0, 0);
                  if (outD.getTime() > inD.getTime()) {
                    const calc = calculateDutyDuration(inD.toISOString(), outD.toISOString());
                    timeIn = formatTimeDisplay(inD);
                    duration = calc.minutes;
                    durationDisplay = calc.display;
                    lunchDeducted = calc.lunchDeductedMinutes;
                  } else {
                    timeIn = formatTimeDisplay(inD);
                  }
                }
              }
            }
          }

          // If durationDisplay is empty or 0m, recalculate from timeIn & timeOut
          if ((!durationDisplay || durationDisplay === '0m' || durationDisplay === '0h 0m' || duration === 0) && timeIn && timeOut && timeIn !== timeOut && timeIn !== '—') {
            const inD = parseTimeToDate(log.date, timeIn);
            const outD = parseTimeToDate(log.date, timeOut);
            if (inD && outD && outD.getTime() > inD.getTime()) {
              const calc = calculateDutyDuration(inD.toISOString(), outD.toISOString());
              duration = calc.minutes;
              durationDisplay = calc.display;
              lunchDeducted = calc.lunchDeductedMinutes;
            }
          }

          totalMinutes += duration;
          totalLunchDeductedMinutes += lunchDeducted;

          sessions.unshift({
            logId: log.id,
            date: log.date,
            timeIn: timeIn || '08:00:00 AM',
            timeOut: timeOut || '—',
            durationMinutes: duration,
            durationDisplay: durationDisplay || `${Math.floor(duration / 60)}h ${duration % 60}m`,
            lunchDeductedMinutes: lunchDeducted,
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
        totalLunchDeductedMinutes,
        completedShiftsCount: sessions.length,
        isCurrentlyOnDuty,
        activeSince,
        sessions,
      };
    }).sort((a, b) => b.totalMinutes - a.totalMinutes);
  }

  /**
   * Calculates grouped total per day hours per student, strictly excluding 12PM to 1PM lunch break.
   */
  public getDailyDutyTotals(
    scholarsList?: Scholar[],
    logsList?: AttendanceLog[]
  ): DailyScholarDutyTotal[] {
    const scholars = scholarsList || rosterService.getScholars();
    const logs = logsList || this.getLogs();

    const scholarMap = new Map<string, Scholar>();
    scholars.forEach((s) => scholarMap.set(s.id, s));

    // Group logs by scholarId and date
    const dayGroups = new Map<string, AttendanceLog[]>();
    logs.forEach((l) => {
      const key = `${l.scholarId}___${l.date}`;
      if (!dayGroups.has(key)) dayGroups.set(key, []);
      dayGroups.get(key)!.push(l);
    });

    const results: DailyScholarDutyTotal[] = [];

    dayGroups.forEach((dayLogs, key) => {
      const [scholarId, date] = key.split('___');
      const scholar = scholarMap.get(scholarId);
      const studentId = scholar?.studentId || dayLogs[0]?.studentId || scholarId;
      const scholarName = scholar?.name || dayLogs[0]?.scholarName || 'Scholar';
      const program = scholar?.program || dayLogs[0]?.program || 'OSC Duty Scholar';
      const affiliationType = scholar?.affiliationType || dayLogs[0]?.affiliationType || 'Scholar';

      // Sort day logs chronologically
      dayLogs.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

      let grossMinutes = 0;
      let lunchDeductedMinutes = 0;
      let netMinutes = 0;
      let shiftsCount = 0;
      let firstTimeIn = '—';
      let lastTimeOut = '—';

      let pendingIn: AttendanceLog | null = null;
      for (const log of dayLogs) {
        if (log.action === 'TIME IN') {
          pendingIn = log;
          if (firstTimeIn === '—') firstTimeIn = log.timeDisplay;
        } else if (log.action === 'TIME OUT') {
          shiftsCount++;
          lastTimeOut = log.timeDisplay;
          if (pendingIn) {
            const calc = calculateDutyDuration(pendingIn.timestamp, log.timestamp);
            grossMinutes += calc.grossMinutes;
            lunchDeductedMinutes += calc.lunchDeductedMinutes;
            netMinutes += calc.minutes;
          } else {
            const net = log.durationMinutes || 0;
            const lunch = log.lunchDeductedMinutes || 0;
            netMinutes += net;
            lunchDeductedMinutes += lunch;
            grossMinutes += (net + lunch);
          }
          pendingIn = null;
        }
      }

      if (pendingIn) {
        if (firstTimeIn === '—') firstTimeIn = pendingIn.timeDisplay;
        lastTimeOut = 'On Duty (Active)';
      }

      const hours = Math.floor(netMinutes / 60);
      const mins = netMinutes % 60;
      const netHoursDisplay = hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;

      let formattedDate = date;
      try {
        const dObj = new Date(`${date}T12:00:00`);
        formattedDate = dObj.toLocaleDateString('en-US', {
          weekday: 'short',
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        });
      } catch {
        // fallback
      }

      results.push({
        scholarId,
        studentId,
        scholarName,
        program,
        affiliationType,
        date,
        formattedDate,
        shiftsCount,
        firstTimeIn,
        lastTimeOut,
        grossMinutes,
        lunchDeductedMinutes,
        netMinutes,
        netHoursDisplay,
      });
    });

    return results.sort((a, b) => {
      if (b.date !== a.date) return b.date.localeCompare(a.date);
      return a.scholarName.localeCompare(b.scholarName);
    });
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

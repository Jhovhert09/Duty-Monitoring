import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  cleanObjectForFirestore,
  db,
  isFirestoreQuotaError,
  isFirestoreQuotaExceeded,
  markFirestoreQuotaExceeded,
} from '../firebase';
import { AttendanceFilter, AttendanceLog, DailyScholarDutyTotal, DutyAction, ExportMetadata, ScanResult, Scholar, ScholarDutySession, ScholarDutySummary, ScholarArchivedDutySummary, ScholarArchivedBatch } from '../types';
import { rosterService } from './rosterService';
import { compareSemesters, settingsService } from './settingsService';

const COLLECTION_NAME = 'attendance_logs';
const LOCAL_STORAGE_KEY = 'osc_duty_attendance_logs_cache_v2';
const PENDING_MUTATIONS_KEY = 'osc_duty_pending_log_mutations_v1';
const PENDING_DELETES_KEY = 'osc_duty_pending_log_deletes_v1';

export const OFFICIAL_DUTY_START_MINUTES = 480; // 08:00 AM official duty start
export const OFFICIAL_DUTY_START_DISPLAY = '08:00:00 AM';

export function formatLocalDateString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getTodayDateString(): string {
  return formatLocalDateString(new Date());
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
 * Robustly parses any time representation into wall-clock minute-of-day [0..1439.99].
 * Handles:
 * - 12-hour AM/PM: "10:01:10 AM", "04:02:10 PM", "9:32 AM", "12:00 PM"
 * - 24-hour military: "16:02:10", "08:00", "13:30"
 * - ISO strings: extracts local wall-clock hour or UTC+8 (Philippine Standard Time)
 */
export function parseTimeToMinutes(timeStr: string | null | undefined): number | null {
  if (!timeStr) return null;
  const trimmed = timeStr.trim();
  if (!trimmed || trimmed === '—' || trimmed === '-') return null;

  // 12-hour AM/PM format (e.g., "10:01:10 AM" or "04:02:10 PM")
  const ampmMatch = trimmed.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)$/i);
  if (ampmMatch) {
    let hours = parseInt(ampmMatch[1], 10);
    const minutes = parseInt(ampmMatch[2], 10);
    const seconds = ampmMatch[3] ? parseInt(ampmMatch[3], 10) : 0;
    const isPM = ampmMatch[4].toUpperCase() === 'PM';
    if (isPM && hours < 12) hours += 12;
    if (!isPM && hours === 12) hours = 0;
    return hours * 60 + minutes + (seconds / 60);
  }

  // 24-hour format (e.g., "16:02:10" or "08:00")
  const time24Match = trimmed.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (time24Match) {
    const hours = parseInt(time24Match[1], 10);
    const minutes = parseInt(time24Match[2], 10);
    const seconds = time24Match[3] ? parseInt(time24Match[3], 10) : 0;
    return hours * 60 + minutes + (seconds / 60);
  }

  // ISO or full datetime string
  if (trimmed.includes('T') || (trimmed.includes('-') && trimmed.includes(':'))) {
    const d = new Date(trimmed);
    if (!isNaN(d.getTime())) {
      const localH = d.getHours();
      // If local hours represent a daytime or early-morning shift
      if (localH >= 5 && localH <= 22) {
        return localH * 60 + d.getMinutes() + (d.getSeconds() / 60);
      }
      // PHT (UTC+8) fallback when running in UTC container / headless server
      const phtH = (d.getUTCHours() + 8) % 24;
      return phtH * 60 + d.getUTCMinutes() + (d.getUTCSeconds() / 60);
    }
  }

  return null;
}

/**
 * Calculates overlapping minutes between the effective shift interval (clamped to 8:00 AM start)
 * and the daily lunch break window (12:00 PM to 1:00 PM / 720m to 780m).
 * Excludes 12:00 PM to 1:00 PM lunch break from total duty hours.
 */
export function calculateLunchOverlapMinutes(
  startInput: Date | string,
  endInput: Date | string,
  inDisplay?: string,
  outDisplay?: string
): number {
  const inStr = inDisplay || (typeof startInput === 'string' ? startInput : '');
  const outStr = outDisplay || (typeof endInput === 'string' ? endInput : '');

  const startMin = parseTimeToMinutes(inStr);
  const endMin = parseTimeToMinutes(outStr);

  const policy = settingsService.getLunchPolicy();
  if (policy.enabled === false) return 0;
  const policyStart = parseTimeToMinutes(policy.startTime) ?? 720;
  const policyEnd = parseTimeToMinutes(policy.endTime) ?? 780;

  if (startMin !== null && endMin !== null) {
    const effectiveStartMin = Math.max(startMin, OFFICIAL_DUTY_START_MINUTES);
    if (endMin <= effectiveStartMin) return 0;
    const overlap = Math.max(0, Math.min(endMin, policyEnd) - Math.max(effectiveStartMin, policyStart));
    return Math.round(overlap);
  }

  // Fallback using Date objects
  const start = startInput instanceof Date ? startInput : new Date(startInput);
  const end = endInput instanceof Date ? endInput : new Date(endInput);
  if (isNaN(start.getTime()) || isNaN(end.getTime()) || end.getTime() <= start.getTime()) return 0;

  // Determine wall-clock minutes using local or UTC+8
  let sMin = start.getHours() * 60 + start.getMinutes() + (start.getSeconds() / 60);
  let eMin = end.getHours() * 60 + end.getMinutes() + (end.getSeconds() / 60);
  if (!(sMin >= 360 && eMin <= 1320 && eMin > sMin)) {
    sMin = (((start.getUTCHours() + 8) % 24) * 60) + start.getUTCMinutes() + (start.getUTCSeconds() / 60);
    eMin = (((end.getUTCHours() + 8) % 24) * 60) + end.getUTCMinutes() + (end.getUTCSeconds() / 60);
  }

  if (eMin > sMin) {
    const effectiveStartMin = Math.max(sMin, OFFICIAL_DUTY_START_MINUTES);
    if (eMin <= effectiveStartMin) return 0;
    const overlap = Math.max(0, Math.min(eMin, policyEnd) - Math.max(effectiveStartMin, policyStart));
    return Math.round(overlap);
  }

  return 0;
}

/**
 * Calculates duty duration in minutes and human-readable string.
 * Official start of duty is 8:00 AM (480m): any Time In earlier than 8:00 AM counts duration
 * starting from 8:00 AM up to Time Out. Automatically excludes configured lunch break if active.
 */
export function calculateDutyDuration(
  startInput: string | Date,
  endInput: string | Date,
  inTimeDisplay?: string,
  outTimeDisplay?: string
): {
  minutes: number;
  display: string;
  grossMinutes: number;
  lunchDeductedMinutes: number;
  anchoredToOfficialStart: boolean;
} {
  const policy = settingsService.getLunchPolicy();
  const policyActive = policy.enabled !== false;
  const policyStart = parseTimeToMinutes(policy.startTime) ?? 720;
  const policyEnd = parseTimeToMinutes(policy.endTime) ?? 780;

  const inStr = inTimeDisplay || (typeof startInput === 'string' ? startInput : '');
  const outStr = outTimeDisplay || (typeof endInput === 'string' ? endInput : '');

  const startMin = parseTimeToMinutes(inStr);
  const endMin = parseTimeToMinutes(outStr);

  // If wall-clock minute-of-day can be directly parsed, compute using wall-clock time
  if (startMin !== null && endMin !== null) {
    if (endMin <= startMin) {
      return { minutes: 0, display: '0m', grossMinutes: 0, lunchDeductedMinutes: 0, anchoredToOfficialStart: false };
    }

    const anchoredToOfficialStart = startMin < OFFICIAL_DUTY_START_MINUTES;
    const effectiveStartMin = Math.max(startMin, OFFICIAL_DUTY_START_MINUTES);
    if (endMin <= effectiveStartMin) {
      return { minutes: 0, display: '0m', grossMinutes: 0, lunchDeductedMinutes: 0, anchoredToOfficialStart };
    }

    const grossMinutes = Math.round(endMin - effectiveStartMin);
    const lunchDeductedMinutes = policyActive
      ? Math.round(Math.max(0, Math.min(endMin, policyEnd) - Math.max(effectiveStartMin, policyStart)))
      : 0;
    const netMinutes = Math.max(0, grossMinutes - lunchDeductedMinutes);
    const hours = Math.floor(netMinutes / 60);
    const mins = netMinutes % 60;
    const display = hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;

    return {
      minutes: netMinutes,
      display,
      grossMinutes,
      lunchDeductedMinutes,
      anchoredToOfficialStart,
    };
  }

  // Fallback to Date/ISO timestamp parsing
  const start = startInput instanceof Date ? startInput : new Date(startInput);
  const end = endInput instanceof Date ? endInput : new Date(endInput);

  if (isNaN(start.getTime()) || isNaN(end.getTime()) || end.getTime() <= start.getTime()) {
    return { minutes: 0, display: '0m', grossMinutes: 0, lunchDeductedMinutes: 0, anchoredToOfficialStart: false };
  }

  // Enforce 8:00 AM official duty start floor on the shift start date
  const officialStart = new Date(start.getFullYear(), start.getMonth(), start.getDate(), 8, 0, 0, 0);
  const anchoredToOfficialStart = start.getTime() < officialStart.getTime();
  const effectiveStartMs = anchoredToOfficialStart ? officialStart.getTime() : start.getTime();

  if (end.getTime() <= effectiveStartMs) {
    return { minutes: 0, display: '0m', grossMinutes: 0, lunchDeductedMinutes: 0, anchoredToOfficialStart };
  }

  const grossMs = Math.max(0, end.getTime() - effectiveStartMs);
  const grossMinutes = Math.round(grossMs / (1000 * 60));

  if (grossMinutes <= 0) {
    return { minutes: 0, display: '0m', grossMinutes: 0, lunchDeductedMinutes: 0, anchoredToOfficialStart };
  }

  const lunchDeductedMinutes = calculateLunchOverlapMinutes(new Date(effectiveStartMs), end, inTimeDisplay, outTimeDisplay);
  const netMinutes = Math.max(0, grossMinutes - lunchDeductedMinutes);
  const hours = Math.floor(netMinutes / 60);
  const mins = netMinutes % 60;
  const display = hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;

  return {
    minutes: netMinutes,
    display,
    grossMinutes,
    lunchDeductedMinutes,
    anchoredToOfficialStart,
  };
}

export function calculateDuration(
  startTimeIso: string | Date,
  endTimeIso: string | Date,
  inDisplay?: string,
  outDisplay?: string
): { minutes: number; display: string } {
  const res = calculateDutyDuration(startTimeIso, endTimeIso, inDisplay, outDisplay);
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
  private pendingLocalMutations = new Map<string, AttendanceLog>();
  private pendingDeletedIds = new Set<string>();
  private isFlushingPending = false;

  constructor() {
    this.loadPendingQueues();
    this.loadInitialLogs();
    this.initFirestoreListener();
    this.initCrossTabSyncListener();
  }

  private loadPendingQueues() {
    if (typeof window === 'undefined') return;
    try {
      const mutRaw = localStorage.getItem(PENDING_MUTATIONS_KEY);
      if (mutRaw) {
        const parsed = JSON.parse(mutRaw) as Record<string, AttendanceLog>;
        if (parsed && typeof parsed === 'object') {
          Object.entries(parsed).forEach(([id, log]) => {
            if (id && log) this.pendingLocalMutations.set(id, log);
          });
        }
      }
    } catch (err) {
      console.warn('Failed to parse pending log mutations:', err);
    }
    try {
      const delRaw = localStorage.getItem(PENDING_DELETES_KEY);
      if (delRaw) {
        const parsed = JSON.parse(delRaw) as string[];
        if (Array.isArray(parsed)) {
          parsed.forEach((id) => {
            if (id) this.pendingDeletedIds.add(id);
          });
        }
      }
    } catch (err) {
      console.warn('Failed to parse pending log deletes:', err);
    }
  }

  private persistPendingQueues() {
    if (typeof window === 'undefined') return;
    try {
      const mutObj: Record<string, AttendanceLog> = {};
      this.pendingLocalMutations.forEach((log, id) => {
        mutObj[id] = log;
      });
      localStorage.setItem(PENDING_MUTATIONS_KEY, JSON.stringify(mutObj));
      localStorage.setItem(PENDING_DELETES_KEY, JSON.stringify(Array.from(this.pendingDeletedIds)));
    } catch (err) {
      console.warn('Failed to persist pending attendance queues:', err);
    }
  }

  private prepareAttendanceDocForFirestore(log: AttendanceLog): Record<string, any> {
    const safeCopy: AttendanceLog = { ...log };
    if (typeof safeCopy.photoUrl === 'string' && safeCopy.photoUrl.length > 180000) {
      safeCopy.photoUrl = '';
    }
    return cleanObjectForFirestore(safeCopy);
  }

  private trackPendingMutation(log: AttendanceLog) {
    this.pendingDeletedIds.delete(log.id);
    this.pendingLocalMutations.set(log.id, { ...log });
    this.persistPendingQueues();
  }

  private trackPendingDeletion(id: string) {
    this.pendingLocalMutations.delete(id);
    this.pendingDeletedIds.add(id);
    this.persistPendingQueues();
  }

  private async flushPendingQueues() {
    if (this.isFlushingPending || isFirestoreQuotaExceeded()) return;
    if (this.pendingLocalMutations.size === 0 && this.pendingDeletedIds.size === 0) return;
    this.isFlushingPending = true;
    try {
      for (const [id, pendingLog] of Array.from(this.pendingLocalMutations.entries())) {
        if (isFirestoreQuotaExceeded()) break;
        try {
          await setDoc(doc(db, COLLECTION_NAME, id), this.prepareAttendanceDocForFirestore(pendingLog));
        } catch (err) {
          if (isFirestoreQuotaError(err)) {
            markFirestoreQuotaExceeded();
            break;
          }
          console.warn('Retry Firestore attendance write deferred:', id, err);
        }
      }
      for (const id of Array.from(this.pendingDeletedIds.values())) {
        if (isFirestoreQuotaExceeded()) break;
        try {
          await deleteDoc(doc(db, COLLECTION_NAME, id));
          this.pendingDeletedIds.delete(id);
        } catch (err) {
          if (isFirestoreQuotaError(err)) {
            markFirestoreQuotaExceeded();
            break;
          }
          console.warn('Retry Firestore attendance delete deferred:', id, err);
        }
      }
      this.persistPendingQueues();
    } finally {
      this.isFlushingPending = false;
    }
  }

  private initCrossTabSyncListener() {
    if (typeof window === 'undefined') return;
    window.addEventListener('storage', (e) => {
      if (e.key === LOCAL_STORAGE_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue) as AttendanceLog[];
          if (Array.isArray(parsed)) {
            this.loadPendingQueues();
            this.logs = this.standardizeLogDurations(this.mergeWithPendingMutations(parsed), false);
            this.notifyListeners();
          }
        } catch (err) {
          console.warn('Cross-tab attendance log sync warning:', err);
        }
      }
    });
    window.addEventListener('online', () => {
      this.flushPendingQueues();
    });
  }

  private loadInitialLogs() {
    if (typeof window !== 'undefined') {
      try {
        const cached = localStorage.getItem(LOCAL_STORAGE_KEY);
        if (cached) {
          const parsed = JSON.parse(cached) as AttendanceLog[];
          if (Array.isArray(parsed)) {
            this.logs = this.standardizeLogDurations(this.mergeWithPendingMutations(parsed), false);
          }
        } else if (this.pendingLocalMutations.size > 0) {
          this.logs = this.standardizeLogDurations(Array.from(this.pendingLocalMutations.values()), false);
        }
      } catch (err) {
        console.warn('Failed to parse cached attendance logs:', err);
      }
    }
  }

  private mergeWithPendingMutations(baseLogs: AttendanceLog[]): AttendanceLog[] {
    const byId = new Map<string, AttendanceLog>();
    for (const log of baseLogs) {
      if (!log?.id || this.pendingDeletedIds.has(log.id)) continue;
      byId.set(log.id, log);
    }
    this.pendingLocalMutations.forEach((pendingLog, id) => {
      byId.set(id, pendingLog);
    });
    return Array.from(byId.values());
  }

  /**
   * Recalculates and standardizes durations on all logs to ensure:
   * 1. 12PM-1PM lunch break is strictly deducted on all duty records
   * 2. Both paired TIME IN and TIME OUT logs have duration populated
   * 3. Manual entries always have duration calculated and never blank
   * 4. Active and archived logs are kept strictly isolated so archived records never swallow new scans
   */
  private standardizeLogDurations(logsList: AttendanceLog[], allowCloudCleanup = false): AttendanceLog[] {
    const grouped = new Map<string, AttendanceLog[]>();
    for (const log of logsList) {
      const scopeTag = log.isArchived ? 'ARC' : 'ACT';
      const key = `${log.scholarId}_${log.date}_${scopeTag}`;
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key)!.push(log);
    }

    const updated: AttendanceLog[] = [];
    const consolidatedParentWrites: AttendanceLog[] = [];
    const redundantCloudIds: string[] = [];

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
            const inDisp = lastIn.timeIn || lastIn.timeDisplay;
            const outDisp = log.timeOut || log.timeDisplay;
            const calc = calculateDutyDuration(lastIn.timestamp, log.timestamp, inDisp, outDisp);

            // Consolidate into a SINGLE completed record instead of duplicate in/out rows
            const consolidatedLog: AttendanceLog = {
              ...updated[lastInIndex],
              action: 'TIME OUT',
              timeIn: inDisp,
              timeOut: outDisp,
              timeDisplay: outDisp || updated[lastInIndex].timeDisplay,
              durationMinutes: calc.minutes,
              durationDisplay: calc.display,
              lunchDeductedMinutes: calc.lunchDeductedMinutes,
              timestamp: log.timestamp, // Keep most recent time
              notes: log.notes || updated[lastInIndex].notes,
            };
            updated[lastInIndex] = consolidatedLog;

            // Only delete redundant duplicate doc in Firestore after persisting the consolidated parent doc
            if (
              log.id &&
              log.id !== lastIn.id &&
              !this.pendingLocalMutations.has(log.id)
            ) {
              consolidatedParentWrites.push(consolidatedLog);
              redundantCloudIds.push(log.id);
            }
          } else {
            // Standalone TIME OUT log or manual record
            const resolvedLog = { ...log };
            let inDisp = resolvedLog.timeIn || '';
            let outDisp = resolvedLog.timeOut || resolvedLog.timeDisplay;

            if (!inDisp || inDisp === outDisp || inDisp === '—') {
              const outD = parseTimeToDate(resolvedLog.date, outDisp);
              if (outD) {
                const inD = new Date(outD.getFullYear(), outD.getMonth(), outD.getDate(), 8, 0, 0);
                inDisp = formatTimeDisplay(inD);
              } else {
                inDisp = OFFICIAL_DUTY_START_DISPLAY;
              }
            }

            const calc = calculateDutyDuration(inDisp, outDisp, inDisp, outDisp);
            resolvedLog.timeIn = inDisp;
            resolvedLog.timeOut = outDisp;
            resolvedLog.durationMinutes = calc.minutes;
            resolvedLog.durationDisplay = calc.display;
            resolvedLog.lunchDeductedMinutes = calc.lunchDeductedMinutes;

            updated.push(resolvedLog);
          }
          lastIn = null;
          lastInIndex = -1;
        } else {
          updated.push(log);
        }
      }
    });

    // Deduplicate only records within the same archive scope that share identical student, date, timeIn, and timeOut
    const seenShifts = new Set<string>();
    const deduplicated: AttendanceLog[] = [];
    for (const log of updated) {
      const scopeTag = log.isArchived ? 'ARC' : 'ACT';
      const shiftKey = `${scopeTag}_${log.scholarId}_${log.date}_${log.timeIn || log.timeDisplay}_${log.timeOut || 'in_progress'}`;
      if (!seenShifts.has(shiftKey)) {
        seenShifts.add(shiftKey);
        deduplicated.push(log);
      } else if (log.id && !this.pendingLocalMutations.has(log.id)) {
        redundantCloudIds.push(log.id);
      }
    }

    // Persist consolidated shift records before cleaning up redundant duplicate Firestore documents
    if (allowCloudCleanup && redundantCloudIds.length > 0) {
      setTimeout(async () => {
        for (const parentLog of consolidatedParentWrites) {
          try {
            await setDoc(doc(db, COLLECTION_NAME, parentLog.id), this.prepareAttendanceDocForFirestore(parentLog));
          } catch {
            // Skip deleting redundant children if parent save fails
            return;
          }
        }
        for (const id of redundantCloudIds) {
          if (this.pendingLocalMutations.has(id)) continue;
          try {
            await deleteDoc(doc(db, COLLECTION_NAME, id));
          } catch {}
        }
      }, 1500);
    }

    // Final pass for any standalone manual entries or single-log records
    for (let i = 0; i < deduplicated.length; i++) {
      const log = deduplicated[i];
      if (log.method === 'MANUAL_ENTRY' || log.notes?.toLowerCase().includes('manual')) {
        let inDisp = log.timeIn || '';
        let outDisp = log.timeOut || log.timeDisplay;

        if (!inDisp || inDisp === outDisp || inDisp === '—') {
          const outD = parseTimeToDate(log.date, outDisp);
          if (outD) {
            const inD = new Date(outD.getFullYear(), outD.getMonth(), outD.getDate(), 8, 0, 0);
            inDisp = formatTimeDisplay(inD);
          } else {
            inDisp = OFFICIAL_DUTY_START_DISPLAY;
          }
        }

        const calc = calculateDutyDuration(inDisp, outDisp, inDisp, outDisp);
        deduplicated[i] = {
          ...log,
          timeIn: inDisp,
          timeOut: outDisp,
          durationMinutes: calc.minutes,
          durationDisplay: calc.display,
          lunchDeductedMinutes: calc.lunchDeductedMinutes,
        };
      } else if (log.timeIn && log.timeOut && log.timeIn !== log.timeOut) {
        // Ensure any QR scan log with timeIn & timeOut also has accurate net duration
        const calc = calculateDutyDuration(log.timeIn, log.timeOut, log.timeIn, log.timeOut);
        if (
          calc.minutes !== log.durationMinutes ||
          calc.lunchDeductedMinutes !== log.lunchDeductedMinutes ||
          calc.display !== log.durationDisplay
        ) {
          deduplicated[i] = {
            ...log,
            durationMinutes: calc.minutes,
            durationDisplay: calc.display,
            lunchDeductedMinutes: calc.lunchDeductedMinutes,
          };
        }
      }
    }

    return deduplicated.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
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
          const cloudLogsById = new Map<string, AttendanceLog>();
          snapshot.forEach((d) => {
            const data = { ...(d.data() as AttendanceLog), id: d.id };
            cloudLogsById.set(d.id, data);
          });

          // Clear pending local mutations only once confirmed on server snapshot
          if (!snapshot.metadata.hasPendingWrites) {
            this.pendingLocalMutations.forEach((pendingLog, id) => {
              const cloudMatch = cloudLogsById.get(id);
              if (
                cloudMatch &&
                cloudMatch.action === pendingLog.action &&
                cloudMatch.timestamp === pendingLog.timestamp &&
                (cloudMatch.timeOut || '') === (pendingLog.timeOut || '') &&
                Boolean(cloudMatch.isArchived) === Boolean(pendingLog.isArchived)
              ) {
                this.pendingLocalMutations.delete(id);
              }
            });
            this.pendingDeletedIds.forEach((id) => {
              if (!cloudLogsById.has(id)) {
                this.pendingDeletedIds.delete(id);
              }
            });
            this.persistPendingQueues();
          }

          const mergedLogs = this.mergeWithPendingMutations(Array.from(cloudLogsById.values()));

          // Cloud Firestore is the centralized single source of truth across all devices,
          // protected against overwriting any unconfirmed local scans/mutations.
          this.logs = this.standardizeLogDurations(mergedLogs, !snapshot.metadata.hasPendingWrites);
          this.persistLocal();
          this.notifyListeners();

          if (
            !isFirestoreQuotaExceeded() &&
            (this.pendingLocalMutations.size > 0 || this.pendingDeletedIds.size > 0)
          ) {
            this.flushPendingQueues();
          }
        },
        (error) => {
          if (isFirestoreQuotaError(error)) {
            markFirestoreQuotaExceeded();
          }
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

  public getScholarLogsToday(scholarId: string, includeArchived = false): AttendanceLog[] {
    const today = getTodayDateString();
    return this.logs
      .filter((log) => log.scholarId === scholarId && log.date === today && (includeArchived || !log.isArchived))
      .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
  }

  /**
   * Centralized QR Attendance Scan Processor
   * - Finds scholar by QR payload
   * - Automatically decides TIME IN or TIME OUT
   * - Cleans undefined values so Firestore never errors out
   * - Immediately commits locally and writes to Cloud Firestore
   */
  public async processScan(
    qrString: string,
    method: 'QR_SCAN' = 'QR_SCAN'
  ): Promise<ScanResult> {
    const scholar = rosterService.findScholarByQR(qrString);

    if (!scholar) {
      return {
        success: false,
        method,
        errorMessage: 'Invalid Scholar QR Code. Not registered in OSC Duty Roster.',
      };
    }

    if (scholar.archived) {
      return {
        success: false,
        method,
        errorMessage: `QR Code Invalid: Account for "${scholar.name}" is ARCHIVED. Duty logs cannot be recorded while archived. Please unarchive this account in the Scholar Roster to resume duty.`,
      };
    }

    if (scholar.hidden) {
      return {
        success: false,
        method,
        errorMessage: `Account for "${scholar.name}" is TEMPORARILY HIDDEN on the system. Please unhide this account in the Admin Portal to record duty attendance.`,
      };
    }

    if (!scholar.active) {
      return {
        success: false,
        method,
        errorMessage: `Scholar ${scholar.name} is currently inactive or on leave.`,
      };
    }

    const now = new Date();
    const today = getTodayDateString();
    const todayScholarLogs = this.getScholarLogsToday(scholar.id);

    const timeDisplay = formatTimeDisplay(now);
    const dateDisplay = formatDateDisplay(now);

    // 1. Double-scan debounce protection: prevent accidental duplicate scan within 5 seconds
    if (todayScholarLogs.length > 0) {
      const lastScanLog = todayScholarLogs[todayScholarLogs.length - 1];
      const timeDiffMs = now.getTime() - new Date(lastScanLog.timestamp).getTime();
      if (timeDiffMs >= 0 && timeDiffMs < 5000) {
        return {
          success: false,
          method,
          errorMessage: `Attendance already recorded just moments ago (${lastScanLog.timeDisplay}). Please wait a few moments before scanning again.`,
        };
      }
    }

    // 2. Check if scholar currently has an active / open TIME IN record for today
    const openLogIndex = this.logs.findIndex(
      (l) =>
        !l.isArchived &&
        l.scholarId === scholar.id &&
        l.date === today &&
        l.action === 'TIME IN' &&
        (!l.timeOut || l.timeOut === '—' || l.timeOut === l.timeIn)
    );

    let resultingLog: AttendanceLog;
    let action: DutyAction;
    let timeIn: string;
    let timeOut: string | undefined;

    if (openLogIndex !== -1) {
      // THIS IS A TIME OUT: Complete and update the existing duty record in place!
      // This strictly prevents duplicate rows when a person clocks in and out on the same day.
      const openLog = this.logs[openLogIndex];
      action = 'TIME OUT';
      const inDisp = openLog.timeIn || openLog.timeDisplay;
      const outDisp = timeDisplay;
      const calc = calculateDutyDuration(openLog.timestamp, now.toISOString(), inDisp, outDisp);

      timeIn = inDisp;
      timeOut = outDisp;

      resultingLog = {
        ...openLog,
        action: 'TIME OUT',
        timeIn: inDisp,
        timeOut: outDisp,
        durationMinutes: calc.minutes,
        durationDisplay: calc.display,
        lunchDeductedMinutes: calc.lunchDeductedMinutes,
        method,
        timeDisplay: outDisp,
        timestamp: now.toISOString(),
      };

      // Protect against onSnapshot overwriting before Firestore confirms, then update in memory & local storage
      this.trackPendingMutation(resultingLog);
      this.logs[openLogIndex] = resultingLog;
      this.persistLocal();
      this.notifyListeners();

      // Sync updated completed shift to Cloud Firestore
      try {
        const cleaned = this.prepareAttendanceDocForFirestore(resultingLog);
        await setDoc(doc(db, COLLECTION_NAME, openLog.id), cleaned);
      } catch (cloudErr) {
        console.warn('Firestore attendance log update notice (queued for retry):', cloudErr);
      }
    } else {
      // THIS IS A NEW TIME IN: Create a new single duty shift record
      action = 'TIME IN';
      timeIn = timeDisplay;
      timeOut = undefined;

      const logId = `LOG-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
      const activeSemester =
        scholar.dutySemester?.trim() ||
        settingsService.getSettings().semesterTitle ||
        'AY 2026-2027 1st Semester';

      resultingLog = {
        id: logId,
        scholarId: scholar.id,
        studentId: scholar.studentId,
        scholarName: scholar.name,
        affiliationType: scholar.affiliationType || 'Scholar',
        program: scholar.program || '',
        photoUrl: scholar.photoUrl || '',
        action: 'TIME IN',
        timestamp: now.toISOString(),
        date: today,
        timeDisplay,
        timeIn,
        timeOut: undefined,
        assignedShift: scholar.assignedShift || scholar.program || 'OSC Duty Scholar',
        semester: activeSemester,
        durationMinutes: 0,
        durationDisplay: '',
        lunchDeductedMinutes: 0,
        method,
      };

      // Protect against onSnapshot overwriting before Firestore confirms, then record locally
      this.trackPendingMutation(resultingLog);
      this.logs.unshift(resultingLog);
      this.persistLocal();
      this.notifyListeners();

      // Sync to Cloud Firestore
      try {
        const cleaned = this.prepareAttendanceDocForFirestore(resultingLog);
        await setDoc(doc(db, COLLECTION_NAME, logId), cleaned);
      } catch (cloudErr) {
        console.warn('Firestore attendance log sync notice (queued locally for retry):', cloudErr);
      }
    }

    return {
      success: true,
      scholar,
      action,
      method,
      timestamp: now.toISOString(),
      timeDisplay,
      timeIn: resultingLog.timeIn || timeIn,
      timeOut: resultingLog.timeOut || timeOut,
      dateDisplay,
      durationDisplay: resultingLog.durationDisplay,
      lunchDeductedMinutes: resultingLog.lunchDeductedMinutes,
      log: resultingLog,
    };
  }

  public getScholarsCurrentlyOnDuty(): {
    scholarId: string;
    scholarName: string;
    studentId: string;
    affiliationType: 'Scholar' | 'Volunteer' | 'Intern' | 'Both';
    semester: string;
    timeInDisplay: string;
    timestamp: string;
  }[] {
    const scholars = rosterService.getScholars();
    const fallbackSemester = settingsService.getSettings().semesterTitle || 'AY 2026-2027 1st Semester';
    const seenScholarIds = new Set<string>();
    const activeOnDuty: {
      scholarId: string;
      scholarName: string;
      studentId: string;
      affiliationType: 'Scholar' | 'Volunteer' | 'Intern' | 'Both';
      semester: string;
      timeInDisplay: string;
      timestamp: string;
    }[] = [];

    scholars.forEach((scholar) => {
      if (seenScholarIds.has(scholar.id)) return;
      if (scholar.archived || scholar.hidden || !scholar.active) return;

      const logsToday = this.getScholarLogsToday(scholar.id);
      if (logsToday.length > 0) {
        const lastLog = logsToday[logsToday.length - 1];
        if (
          lastLog.action === 'TIME IN' &&
          (!lastLog.timeOut || lastLog.timeOut === '—' || lastLog.timeOut === lastLog.timeIn)
        ) {
          seenScholarIds.add(scholar.id);
          activeOnDuty.push({
            scholarId: scholar.id,
            scholarName: scholar.name,
            studentId: scholar.studentId,
            affiliationType: scholar.affiliationType || lastLog.affiliationType || 'Scholar',
            semester: lastLog.semester?.trim() || scholar.dutySemester?.trim() || fallbackSemester,
            timeInDisplay: lastLog.timeIn || lastLog.timeDisplay,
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
    semester?: string;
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
        resolvedTimeIn = formatTimeDisplay(inDate);
        resolvedTimeOut = formatTimeDisplay(outDate);
        const calc = calculateDutyDuration(resolvedTimeIn, resolvedTimeOut, resolvedTimeIn, resolvedTimeOut);
        durationMinutes = calc.minutes;
        durationDisplay = calc.display;
        lunchDeductedMinutes = calc.lunchDeductedMinutes;
      }
    } else if (entry.action === 'TIME OUT') {
      if (entry.timeIn) {
        const inDate = parseTimeToDate(entry.date, entry.timeIn);
        if (inDate && combinedDateTime.getTime() > inDate.getTime()) {
          resolvedTimeIn = formatTimeDisplay(inDate);
          const calc = calculateDutyDuration(resolvedTimeIn, timeDisplay, resolvedTimeIn, timeDisplay);
          durationMinutes = calc.minutes;
          durationDisplay = calc.display;
          lunchDeductedMinutes = calc.lunchDeductedMinutes;
        }
      } else {
        const prevLogs = this.logs
          .filter((l) => !l.isArchived && l.scholarId === entry.scholarId && l.date === entry.date && l.action === 'TIME IN')
          .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

        if (prevLogs.length > 0) {
          const lastIn = prevLogs[prevLogs.length - 1];
          const inDisp = lastIn.timeIn || lastIn.timeDisplay;
          const calc = calculateDutyDuration(inDisp, timeDisplay, inDisp, timeDisplay);
          durationMinutes = calc.minutes;
          durationDisplay = calc.display;
          lunchDeductedMinutes = calc.lunchDeductedMinutes;
          resolvedTimeIn = inDisp;
        } else {
          // If no previous TIME IN, start of duty is officially 08:00 AM
          const inDate = new Date(combinedDateTime.getFullYear(), combinedDateTime.getMonth(), combinedDateTime.getDate(), 8, 0, 0);
          resolvedTimeIn = formatTimeDisplay(inDate);
          if (combinedDateTime.getTime() > inDate.getTime()) {
            const calc = calculateDutyDuration(resolvedTimeIn, timeDisplay, resolvedTimeIn, timeDisplay);
            durationMinutes = calc.minutes;
            durationDisplay = calc.display;
            lunchDeductedMinutes = calc.lunchDeductedMinutes;
          } else {
            durationMinutes = 0;
            durationDisplay = '0m';
            lunchDeductedMinutes = 0;
          }
        }
      }
    } else if (entry.action === 'TIME IN') {
      if (entry.timeOut) {
        const outDate = parseTimeToDate(entry.date, entry.timeOut);
        if (outDate && outDate.getTime() > combinedDateTime.getTime()) {
          resolvedTimeOut = formatTimeDisplay(outDate);
          const calc = calculateDutyDuration(timeDisplay, resolvedTimeOut, timeDisplay, resolvedTimeOut);
          durationMinutes = calc.minutes;
          durationDisplay = calc.display;
          lunchDeductedMinutes = calc.lunchDeductedMinutes;
        }
      }
    }

    const logId = `LOG-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    const resolvedSemester =
      entry.semester?.trim() ||
      scholar.dutySemester?.trim() ||
      settingsService.getSettings().semesterTitle ||
      'AY 2026-2027 1st Semester';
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
      semester: resolvedSemester,
      durationMinutes,
      durationDisplay,
      lunchDeductedMinutes,
      method: 'MANUAL_ENTRY',
      notes: entry.notes || 'Admin manual entry',
    };

    this.trackPendingMutation(newLog);
    this.logs.unshift(newLog);
    this.persistLocal();
    this.notifyListeners();

    try {
      const cleaned = this.prepareAttendanceDocForFirestore(newLog);
      await setDoc(doc(db, COLLECTION_NAME, logId), cleaned);
    } catch (error) {
      console.warn('Firestore manual log write notice:', error);
    }

    return newLog;
  }

  /**
   * Automatically adds or updates a complete duty shift (Clock In and Clock Out) with
   * auto-calculated net duration and 12:00 PM – 1:00 PM lunch break exclusion.
   * Stores exactly ONE unified shift record to prevent duplicate rows.
   */
  public async addManualShift(entry: {
    scholarId: string;
    date: string;
    timeIn: string; // HH:mm or formatted
    timeOut: string; // HH:mm or formatted
    semester?: string;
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

    const inDisplay = formatTimeDisplay(inDate);
    const outDisplay = formatTimeDisplay(outDate);
    const calc = calculateDutyDuration(inDisplay, outDisplay, inDisplay, outDisplay);
    const resolvedSemester =
      entry.semester?.trim() ||
      scholar.dutySemester?.trim() ||
      settingsService.getSettings().semesterTitle ||
      'AY 2026-2027 1st Semester';

    // Look for an existing open TIME IN record for this scholar on the same date to avoid creating duplicate rows
    const existingInLog = this.logs.find(
      (l) =>
        !l.isArchived &&
        l.scholarId === scholar.id &&
        l.date === entry.date &&
        l.action === 'TIME IN' &&
        (!l.timeOut || l.timeOut === '—' || l.timeOut === l.timeIn)
    );

    let shiftLog: AttendanceLog;
    let logId: string;

    if (existingInLog) {
      logId = existingInLog.id;
      shiftLog = {
        ...existingInLog,
        action: 'TIME OUT',
        timestamp: outDate.toISOString(),
        timeDisplay: outDisplay,
        timeIn: inDisplay,
        timeOut: outDisplay,
        semester: entry.semester?.trim() || existingInLog.semester || resolvedSemester,
        durationMinutes: calc.minutes,
        durationDisplay: calc.display,
        lunchDeductedMinutes: calc.lunchDeductedMinutes,
        notes: entry.notes || existingInLog.notes || 'Manual shift entry',
      };
      const idx = this.logs.findIndex((l) => l.id === logId);
      if (idx !== -1) {
        this.logs[idx] = shiftLog;
      }
    } else {
      logId = `LOG-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
      shiftLog = {
        id: logId,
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
        semester: resolvedSemester,
        durationMinutes: calc.minutes,
        durationDisplay: calc.display,
        lunchDeductedMinutes: calc.lunchDeductedMinutes,
        method: 'MANUAL_ENTRY',
        notes: entry.notes || 'Manual shift entry',
      };
      this.logs.unshift(shiftLog);
    }

    this.trackPendingMutation(shiftLog);
    this.persistLocal();
    this.notifyListeners();

    try {
      await setDoc(doc(db, COLLECTION_NAME, logId), this.prepareAttendanceDocForFirestore(shiftLog));
    } catch (error) {
      console.warn('Firestore manual shift write notice:', error);
    }

    return { inLog: shiftLog, outLog: shiftLog };
  }

  public async deleteLog(id: string): Promise<void> {
    this.trackPendingDeletion(id);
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
        const inDisplay = formatTimeDisplay(inDate);
        const outDisplay = formatTimeDisplay(outDate);
        const calc = calculateDutyDuration(inDisplay, outDisplay, inDisplay, outDisplay);
        updated.durationMinutes = calc.minutes;
        updated.durationDisplay = calc.display;
        updated.lunchDeductedMinutes = calc.lunchDeductedMinutes;
        updated.timeIn = inDisplay;
        updated.timeOut = outDisplay;
      }
    }

    this.trackPendingMutation(updated);
    this.logs[idx] = updated;
    this.persistLocal();
    this.notifyListeners();

    try {
      const cleaned = this.prepareAttendanceDocForFirestore(updated);
      await setDoc(doc(db, COLLECTION_NAME, id), cleaned);
    } catch (err) {
      console.warn('Firestore updateLog notice:', err);
    }

    return updated;
  }

  /**
   * Archives duty hours for all scholars or an individual scholar.
   * Marks matched logs as isArchived: true, removing them from active duty calculations
   * while keeping full historical audit trail and transcripts intact.
   */
  public async archiveDutyHours(options: {
    scholarId?: string; // If provided, archives only this scholar's duty hours; otherwise all scholars
    reason?: string;
    batchTitle?: string;
    completedSemester?: string;
  }): Promise<{ archivedCount: number; batchId: string }> {
    const batchId = `ARCHIVE_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const nowIso = new Date().toISOString();
    const reason = options.reason || 'Term/Semester Rollover - Restart on New Duty Hours';
    const fallbackGlobalSemester = settingsService.getSettings().semesterTitle || 'AY 2026-2027 1st Semester';

    let count = 0;
    const targetIds: string[] = [];

    this.logs = this.logs.map((log) => {
      const matchesScholar = !options.scholarId || log.scholarId === options.scholarId;
      if (matchesScholar && !log.isArchived) {
        count++;
        targetIds.push(log.id);
        const scholar = rosterService.getScholarById(log.scholarId);
        const resolvedSem =
          log.semester ||
          options.completedSemester?.trim() ||
          scholar?.dutySemester?.trim() ||
          fallbackGlobalSemester;
        const updatedArchivedLog: AttendanceLog = {
          ...log,
          semester: resolvedSem,
          isArchived: true,
          archivedAt: nowIso,
          archivedReason: reason,
          archiveBatchId: batchId,
        };
        this.trackPendingMutation(updatedArchivedLog);
        return updatedArchivedLog;
      }
      return log;
    });

    this.persistLocal();
    this.notifyListeners();

    // Batch update to Firestore
    try {
      if (targetIds.length > 0) {
        // Chunk writes into Firestore batches of max 400
        const CHUNK_SIZE = 400;
        for (let i = 0; i < targetIds.length; i += CHUNK_SIZE) {
          const chunk = targetIds.slice(i, i + CHUNK_SIZE);
          const batch = writeBatch(db);
          chunk.forEach((id) => {
            const logDoc = this.logs.find((l) => l.id === id);
            if (logDoc) {
              const docRef = doc(db, COLLECTION_NAME, id);
              batch.set(docRef, this.prepareAttendanceDocForFirestore(logDoc));
            }
          });
          await batch.commit();
        }
      }
    } catch (err) {
      console.warn('Firestore batch archive duty hours warning:', err);
    }

    return { archivedCount: count, batchId };
  }

  /**
   * Permanently resets and clears duty attendance logs for all scholars or an individual scholar.
   */
  public async resetDutyHours(options: {
    scholarId?: string; // If provided, deletes only this scholar's logs; otherwise deletes all logs
  }): Promise<{ deletedCount: number }> {
    let deletedCount = 0;
    const idsToDelete: string[] = [];

    this.logs = this.logs.filter((log) => {
      const matchesScholar = !options.scholarId || log.scholarId === options.scholarId;
      if (matchesScholar) {
        deletedCount++;
        idsToDelete.push(log.id);
        this.trackPendingDeletion(log.id);
        return false;
      }
      return true;
    });

    this.persistLocal();
    this.notifyListeners();

    // Batch delete from Firestore
    try {
      if (idsToDelete.length > 0) {
        const CHUNK_SIZE = 400;
        for (let i = 0; i < idsToDelete.length; i += CHUNK_SIZE) {
          const chunk = idsToDelete.slice(i, i + CHUNK_SIZE);
          const batch = writeBatch(db);
          chunk.forEach((id) => {
            batch.delete(doc(db, COLLECTION_NAME, id));
          });
          await batch.commit();
        }
      }
    } catch (err) {
      console.warn('Firestore reset duty hours delete warning:', err);
    }

    return { deletedCount };
  }

  /**
   * Restores previously archived duty hours (e.g., if archived by mistake)
   */
  public async restoreArchivedDutyHours(options: {
    scholarId?: string;
    batchId?: string;
  }): Promise<{ restoredCount: number }> {
    let count = 0;
    const targetIds: string[] = [];

    this.logs = this.logs.map((log) => {
      const matchesScholar = !options.scholarId || log.scholarId === options.scholarId;
      const matchesBatch = !options.batchId || log.archiveBatchId === options.batchId;
      if (matchesScholar && matchesBatch && log.isArchived) {
        count++;
        targetIds.push(log.id);
        const { isArchived, archivedAt, archivedReason, archiveBatchId, ...rest } = log;
        const restoredLog = rest as AttendanceLog;
        this.trackPendingMutation(restoredLog);
        return restoredLog;
      }
      return log;
    });

    this.persistLocal();
    this.notifyListeners();

    try {
      if (targetIds.length > 0) {
        const CHUNK_SIZE = 400;
        for (let i = 0; i < targetIds.length; i += CHUNK_SIZE) {
          const chunk = targetIds.slice(i, i + CHUNK_SIZE);
          const batch = writeBatch(db);
          chunk.forEach((id) => {
            const logDoc = this.logs.find((l) => l.id === id);
            if (logDoc) {
              const docRef = doc(db, COLLECTION_NAME, id);
              batch.set(docRef, this.prepareAttendanceDocForFirestore(logDoc));
            }
          });
          await batch.commit();
        }
      }
    } catch (err) {
      console.warn('Firestore restore archived duty hours warning:', err);
    }

    return { restoredCount: count };
  }

  /**
   * Retrieves summary counts of archived duty hours
   */
  public getArchivedDutyStats(scholarId?: string): {
    archivedLogsCount: number;
    archivedMinutes: number;
    archivedHoursDisplay: string;
  } {
    const archivedLogs = this.logs.filter((l) => {
      if (!l.isArchived) return false;
      if (scholarId && l.scholarId !== scholarId) return false;
      return true;
    });

    const archivedMinutes = archivedLogs.reduce((acc, curr) => acc + (curr.durationMinutes || 0), 0);
    const h = Math.floor(archivedMinutes / 60);
    const m = archivedMinutes % 60;
    const archivedHoursDisplay = h > 0 ? `${h}h ${m}m` : `${m}m`;

    return {
      archivedLogsCount: archivedLogs.length,
      archivedMinutes,
      archivedHoursDisplay,
    };
  }

  /**
   * Computes archived duty summaries broken down per person, including:
   * - Earliest start date of duty
   * - Most recent / last date of duty
   * - Total archived hours and shift counts
   * - Sub-batches grouped by archive rollover with distinct start & last dates
   * - Full list of itemized archived shift sessions
   */
  public getArchivedDutySummariesPerPerson(scholarsList?: Scholar[]): ScholarArchivedDutySummary[] {
    const scholars = scholarsList || rosterService.getScholars();
    const archivedLogs = this.logs.filter((l) => !!l.isArchived);

    // Group archived logs by scholarId
    const scholarMap = new Map<string, Scholar>();
    scholars.forEach((s) => scholarMap.set(s.id, s));

    const scholarArchivedMap = new Map<string, AttendanceLog[]>();
    archivedLogs.forEach((log) => {
      if (!scholarArchivedMap.has(log.scholarId)) {
        scholarArchivedMap.set(log.scholarId, []);
      }
      scholarArchivedMap.get(log.scholarId)!.push(log);
    });

    const results: ScholarArchivedDutySummary[] = [];

    scholarArchivedMap.forEach((logs, scholarId) => {
      const scholar = scholarMap.get(scholarId);
      const studentId = scholar?.studentId || logs[0]?.studentId || scholarId;
      const name = scholar?.name || logs[0]?.scholarName || 'Scholar';
      const program = scholar?.program || logs[0]?.program || 'OSC Duty Scholar';
      const affiliationType = scholar?.affiliationType || logs[0]?.affiliationType || 'Scholar';
      const photoUrl = scholar?.photoUrl || logs[0]?.photoUrl;
      const confidential = scholar?.confidential;

      // Sort logs chronologically
      logs.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

      // Extract all unique dates to find earliest start date and latest/last date of duty
      const dates = logs.map((l) => l.date).filter(Boolean).sort();
      const startDate = dates.length > 0 ? dates[0] : '—';
      const lastDate = dates.length > 0 ? dates[dates.length - 1] : '—';

      // Group into batches
      const batchMap = new Map<string, AttendanceLog[]>();
      logs.forEach((log) => {
        const bId = log.archiveBatchId || 'LEGACY_ARCHIVE';
        if (!batchMap.has(bId)) {
          batchMap.set(bId, []);
        }
        batchMap.get(bId)!.push(log);
      });

      const batches: ScholarArchivedBatch[] = [];
      const allSessions: ScholarDutySession[] = [];
      let totalArchivedMinutes = 0;

      batchMap.forEach((bLogs, batchId) => {
        bLogs.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
        const bDates = bLogs.map((l) => l.date).filter(Boolean).sort();
        const bStart = bDates.length > 0 ? bDates[0] : '—';
        const bLast = bDates.length > 0 ? bDates[bDates.length - 1] : '—';
        const archivedAt = bLogs[0]?.archivedAt || bLogs[0]?.timestamp || new Date().toISOString();
        const archivedReason = bLogs[0]?.archivedReason || 'Semester Rollover';
        const batchSemester = bLogs.find((l) => l.semester)?.semester;

        let batchMinutes = 0;
        const batchSessions: ScholarDutySession[] = [];

        // Build sessions pairing
        let currentPendingIn: AttendanceLog | null = null;
        for (const log of bLogs) {
          if (log.action === 'TIME IN') {
            currentPendingIn = log;
          } else if (log.action === 'TIME OUT') {
            let duration = log.durationMinutes || 0;
            let durationDisplay = log.durationDisplay || '';
            let lunchDeducted = log.lunchDeductedMinutes || 0;
            let timeIn = log.timeIn || '';
            let timeOut = log.timeOut || log.timeDisplay;

            if (currentPendingIn) {
              const inDisp = currentPendingIn.timeIn || currentPendingIn.timeDisplay;
              const outDisp = log.timeOut || log.timeDisplay;
              const calc = calculateDutyDuration(currentPendingIn.timestamp, log.timestamp, inDisp, outDisp);
              duration = calc.minutes;
              durationDisplay = calc.display;
              lunchDeducted = calc.lunchDeductedMinutes;
              timeIn = inDisp;
              timeOut = outDisp;
            } else {
              const times = this.getLogTimeDetails(log);
              timeIn = times.timeIn;
              timeOut = times.timeOut || log.timeDisplay;
              duration = times.durationMinutes;
              durationDisplay = times.durationDisplay;
              lunchDeducted = times.lunchDeductedMinutes;
            }

            batchMinutes += duration;
            totalArchivedMinutes += duration;

            const sess: ScholarDutySession = {
              logId: log.id,
              date: log.date,
              timeIn: timeIn || '08:00:00 AM',
              timeOut: timeOut || '—',
              durationMinutes: duration,
              durationDisplay: durationDisplay || `${Math.floor(duration / 60)}h ${duration % 60}m`,
              lunchDeductedMinutes: lunchDeducted,
              method: log.method,
              semester: log.semester || batchSemester,
              notes: log.notes,
            };

            batchSessions.unshift(sess);
            allSessions.unshift(sess);
            currentPendingIn = null;
          }
        }

        const bH = Math.floor(batchMinutes / 60);
        const bM = batchMinutes % 60;
        const bHoursDisplay = bH > 0 ? `${bH}h ${bM}m` : `${bM}m`;

        batches.push({
          batchId,
          archivedAt,
          archivedReason,
          semester: batchSemester,
          startDate: bStart,
          lastDate: bLast,
          shiftsCount: batchSessions.length,
          totalMinutes: batchMinutes,
          totalHoursDisplay: bHoursDisplay,
          sessions: batchSessions,
        });
      });

      // Sort batches with most recently archived first
      batches.sort((a, b) => new Date(b.archivedAt).getTime() - new Date(a.archivedAt).getTime());

      const totH = Math.floor(totalArchivedMinutes / 60);
      const totM = totalArchivedMinutes % 60;
      const totalArchivedHoursDisplay = totH > 0 ? `${totH}h ${totM}m` : `${totM}m`;

      results.push({
        scholarId,
        studentId,
        name,
        program,
        affiliationType,
        photoUrl,
        confidential,
        startDate,
        lastDate,
        totalArchivedMinutes,
        totalArchivedHoursDisplay,
        totalArchivedShiftsCount: allSessions.length,
        batches,
        allSessions,
      });
    });

    // Sort scholars by name or highest archived hours
    return results.sort((a, b) => b.totalArchivedMinutes - a.totalArchivedMinutes);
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
    anchoredToOfficialStart: boolean;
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

      if (!timeIn || timeIn === timeOut || timeIn === '—') {
        // Look up corresponding TIME IN for this scholar on the same date & archive status
        const scholarLogs = this.logs
          .filter(
            (l) =>
              l.scholarId === log.scholarId &&
              l.date === log.date &&
              Boolean(l.isArchived) === Boolean(log.isArchived)
          )
          .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

        const prevIn = scholarLogs
          .filter(
            (l) => l.action === 'TIME IN' && new Date(l.timestamp).getTime() <= new Date(log.timestamp).getTime()
          )
          .pop();

        if (prevIn) {
          timeIn = prevIn.timeIn || prevIn.timeDisplay;
        } else {
          // If manual or standalone TIME OUT, official start of duty is 08:00 AM
          const outD = parseTimeToDate(log.date, timeOut);
          if (outD) {
            const inD = new Date(outD.getFullYear(), outD.getMonth(), outD.getDate(), 8, 0, 0);
            timeIn = formatTimeDisplay(inD);
          } else {
            timeIn = OFFICIAL_DUTY_START_DISPLAY;
          }
        }
      }
    } else {
      // It's a TIME IN log
      timeIn = timeIn || log.timeDisplay;

      if (!timeOut || timeOut === timeIn) {
        const scholarLogs = this.logs
          .filter((l) => l.scholarId === log.scholarId && l.date === log.date && (!!log.isArchived || !l.isArchived))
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

    // If manual entry has equal timeIn & timeOut (e.g. 03:30:00 PM), anchor start to 08:00 AM
    if (timeIn && timeOut && timeIn === timeOut && (log.method === 'MANUAL_ENTRY' || log.notes?.toLowerCase().includes('manual'))) {
      const outD = parseTimeToDate(log.date, timeOut);
      if (outD) {
        const inD = new Date(outD.getFullYear(), outD.getMonth(), outD.getDate(), 8, 0, 0);
        timeIn = formatTimeDisplay(inD);
      }
    }

    const resolvedIn = timeIn || log.timeDisplay;
    const inMinutes = parseTimeToMinutes(resolvedIn);
    let anchoredToOfficialStart = inMinutes !== null && inMinutes < OFFICIAL_DUTY_START_MINUTES;

    // Always recalculate net duration and 12PM-1PM lunch deduction if both times are known
    if (timeIn && timeOut && timeIn !== timeOut && timeIn !== '—' && timeOut !== '—') {
      const calc = calculateDutyDuration(timeIn, timeOut, timeIn, timeOut);
      durationMinutes = calc.minutes;
      durationDisplay = calc.display;
      lunchDeductedMinutes = calc.lunchDeductedMinutes;
      anchoredToOfficialStart = calc.anchoredToOfficialStart;
    }

    return {
      timeIn: resolvedIn,
      timeOut,
      durationMinutes,
      durationDisplay,
      lunchDeductedMinutes,
      anchoredToOfficialStart,
      isOnDuty,
    };
  }

  public filterLogs(filter: AttendanceFilter): AttendanceLog[] {
    const all = this.getLogs();
    const today = getTodayDateString();

    const yesterdayObj = new Date();
    yesterdayObj.setDate(yesterdayObj.getDate() - 1);
    const yesterday = formatLocalDateString(yesterdayObj);

    const weekAgoObj = new Date();
    weekAgoObj.setDate(weekAgoObj.getDate() - 7);
    const weekAgo = formatLocalDateString(weekAgoObj);

    const fallbackSemester = settingsService.getSettings().semesterTitle || 'AY 2026-2027 1st Semester';
    const scholarSemesterCache = new Map<string, string>();
    const resolveLogSemester = (log: AttendanceLog): string => {
      if (log.semester?.trim()) return log.semester.trim();
      if (!scholarSemesterCache.has(log.scholarId)) {
        const s = rosterService.getScholarById(log.scholarId);
        scholarSemesterCache.set(log.scholarId, (s?.dutySemester || fallbackSemester).trim());
      }
      return scholarSemesterCache.get(log.scholarId) || fallbackSemester;
    };

    const filtered = all.filter((log) => {
      // Exclude archived duty hours unless filter explicitly requests including them
      if (!filter.includeArchived && log.isArchived) return false;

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

      // Affiliation filter (Scholar / Volunteer / Intern / Both)
      if (filter.affiliation && filter.affiliation !== 'all') {
        const logAffiliation = log.affiliationType || 'Scholar';
        if (logAffiliation !== filter.affiliation) return false;
      }

      // Semester filter
      if (filter.semester && filter.semester !== 'all') {
        if (resolveLogSemester(log) !== filter.semester) return false;
      }

      // Method filter (QR_SCAN / MANUAL_ENTRY / ADMIN_OVERRIDE)
      if (filter.method && filter.method !== 'all') {
        if (log.method !== filter.method) return false;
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
        const matchSem = resolveLogSemester(log).toLowerCase().includes(q);
        const matchMethod = log.method.toLowerCase().includes(q);
        if (!matchName && !matchStudentId && !matchNotes && !matchAffiliation && !matchSem && !matchMethod) return false;
      }

      return true;
    });

    const sortBy = filter.sortBy || 'recent';
    if (sortBy === 'recent') return filtered;

    return [...filtered].sort((a, b) => {
      if (sortBy === 'oldest') {
        return new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime();
      }
      if (sortBy === 'semester-desc' || sortBy === 'semester-asc') {
        const dir = sortBy === 'semester-asc' ? 'asc' : 'desc';
        const cmp = compareSemesters(resolveLogSemester(a), resolveLogSemester(b), dir);
        if (cmp !== 0) return cmp;
        return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
      }
      if (sortBy === 'name') {
        const cmp = a.scholarName.localeCompare(b.scholarName);
        if (cmp !== 0) return cmp;
        return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
      }
      return 0;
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

  public downloadCSV(
    logsToExport: AttendanceLog[],
    filenamePrefix = 'OSC_Duty_Attendance_Logs',
    exportMeta?: ExportMetadata
  ) {
    let csvContent = this.exportToCSV(logsToExport);
    if (exportMeta) {
      const esc = (v: string) => `"${(v || '').replace(/"/g, '""')}"`;
      const metaHeader = [
        `Exported By,${esc(exportMeta.exportedBy)}`,
        `Office,${esc(exportMeta.office)}`,
        `Time Exported,${esc(exportMeta.exportedAt)}`,
        '',
      ].join('\r\n');
      csvContent = `${metaHeader}\r\n${csvContent}`;
    }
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
    customEnd?: string,
    includeArchived = false,
    semesterFilter?: string
  ): ScholarDutySummary[] {
    const today = getTodayDateString();
    const currentMonth = today.substring(0, 7);

    const weekAgoObj = new Date();
    weekAgoObj.setDate(weekAgoObj.getDate() - 7);
    const weekAgoStr = formatLocalDateString(weekAgoObj);

    const fallbackSemester = settingsService.getSettings().semesterTitle || 'AY 2026-2027 1st Semester';
    const scholarById = new Map<string, Scholar>(scholars.map((s) => [s.id, s]));

    const filteredLogs = this.logs.filter((log) => {
      // Exclude archived/reset duty hours unless explicitly requested
      if (!includeArchived && log.isArchived) return false;
      if (semesterFilter && semesterFilter !== 'all') {
        const logSem = (log.semester || scholarById.get(log.scholarId)?.dutySemester || fallbackSemester).trim();
        if (logSem !== semesterFilter) return false;
      }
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
            const inDisp = currentPendingIn.timeIn || currentPendingIn.timeDisplay;
            const outDisp = log.timeOut || log.timeDisplay;
            const calc = calculateDutyDuration(currentPendingIn.timestamp, log.timestamp, inDisp, outDisp);
            duration = calc.minutes;
            durationDisplay = calc.display;
            lunchDeducted = calc.lunchDeductedMinutes;
            timeIn = inDisp;
            timeOut = outDisp;
          } else {
            // Standalone or un-paired TIME OUT: resolve using getLogTimeDetails
            const times = this.getLogTimeDetails(log);
            timeIn = times.timeIn;
            timeOut = times.timeOut || log.timeDisplay;
            duration = times.durationMinutes;
            durationDisplay = times.durationDisplay;
            lunchDeducted = times.lunchDeductedMinutes;
          }

          // Always recalculate if timeIn and timeOut are known
          if (timeIn && timeOut && timeIn !== '—' && timeOut !== '—') {
            if (timeIn === timeOut) {
              const outD = parseTimeToDate(log.date, timeOut);
              if (outD) {
                const inD = new Date(outD.getFullYear(), outD.getMonth(), outD.getDate(), 8, 0, 0);
                timeIn = formatTimeDisplay(inD);
              }
            }
            if (timeIn !== timeOut) {
              const calc = calculateDutyDuration(timeIn, timeOut, timeIn, timeOut);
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
            semester: log.semester || scholar.dutySemester,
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
        confidential: scholar.confidential,
        dutySemester: scholar.dutySemester,
        sessions,
      };
    }).sort((a, b) => b.totalMinutes - a.totalMinutes);
  }

  /**
   * Calculates grouped total per day hours per student, strictly excluding 12PM to 1PM lunch break.
   */
  public getDailyDutyTotals(
    scholarsList?: Scholar[],
    logsList?: AttendanceLog[],
    includeArchived = false,
    sortBy: 'recent' | 'oldest' | 'semester-desc' | 'semester-asc' | 'name' = 'recent'
  ): DailyScholarDutyTotal[] {
    const scholars = scholarsList || rosterService.getScholars();
    const allLogs = logsList || this.getLogs();
    const logs = includeArchived ? allLogs : allLogs.filter((l) => !l.isArchived);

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
            const inDisp = pendingIn.timeIn || pendingIn.timeDisplay;
            const outDisp = log.timeOut || log.timeDisplay;
            const calc = calculateDutyDuration(pendingIn.timestamp, log.timestamp, inDisp, outDisp);
            grossMinutes += calc.grossMinutes;
            lunchDeductedMinutes += calc.lunchDeductedMinutes;
            netMinutes += calc.minutes;
          } else {
            const times = this.getLogTimeDetails(log);
            netMinutes += times.durationMinutes;
            lunchDeductedMinutes += times.lunchDeductedMinutes;
            grossMinutes += (times.durationMinutes + times.lunchDeductedMinutes);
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

      const fallbackSem = settingsService.getSettings().semesterTitle;
      const resolvedSemester =
        dayLogs.find((l) => l.semester?.trim())?.semester?.trim() ||
        scholar?.dutySemester?.trim() ||
        fallbackSem;

      results.push({
        scholarId,
        studentId,
        scholarName,
        program,
        affiliationType,
        semester: resolvedSemester,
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
      if (sortBy === 'semester-desc' || sortBy === 'semester-asc') {
        const semDiff = compareSemesters(
          a.semester,
          b.semester,
          sortBy === 'semester-desc' ? 'desc' : 'asc'
        );
        if (semDiff !== 0) return semDiff;
        if (b.date !== a.date) return b.date.localeCompare(a.date);
        return a.scholarName.localeCompare(b.scholarName);
      }
      if (sortBy === 'oldest') {
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        return a.scholarName.localeCompare(b.scholarName);
      }
      if (sortBy === 'name') {
        const nameDiff = a.scholarName.localeCompare(b.scholarName);
        if (nameDiff !== 0) return nameDiff;
        return b.date.localeCompare(a.date);
      }
      if (b.date !== a.date) return b.date.localeCompare(a.date);
      return a.scholarName.localeCompare(b.scholarName);
    });
  }

  public downloadDutyHoursSummaryCSV(
    summaries: ScholarDutySummary[],
    periodLabel = 'All-Time',
    systemGoalHours = 50,
    exportMeta?: ExportMetadata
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

    const esc = (v: string) => `"${(v || '').replace(/"/g, '""')}"`;
    const metaLines = exportMeta
      ? [
          `Exported By,${esc(exportMeta.exportedBy)}`,
          `Office,${esc(exportMeta.office)}`,
          `Time Exported,${esc(exportMeta.exportedAt)}`,
          '',
        ]
      : [];

    const csvContent = [...metaLines, headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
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

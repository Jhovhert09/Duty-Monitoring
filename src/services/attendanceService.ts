import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  setDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { AttendanceFilter, AttendanceLog, DutyAction, ScanResult } from '../types';
import { rosterService } from './rosterService';

const COLLECTION_NAME = 'attendance_logs';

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

function calculateDuration(startTimeIso: string, endTimeIso: string): { minutes: number; display: string } {
  const start = new Date(startTimeIso).getTime();
  const end = new Date(endTimeIso).getTime();
  const diffMs = Math.max(0, end - start);
  const diffMinutes = Math.round(diffMs / (1000 * 60));

  const hours = Math.floor(diffMinutes / 60);
  const mins = diffMinutes % 60;

  let display = '';
  if (hours > 0) {
    display = `${hours}h ${mins}m`;
  } else {
    display = `${mins}m`;
  }

  return { minutes: diffMinutes, display };
}

class AttendanceService {
  private logs: AttendanceLog[] = [];
  private listeners: ((logs: AttendanceLog[]) => void)[] = [];
  private unsubscribeFirestore: (() => void) | null = null;

  constructor() {
    this.initFirestoreListener();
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

          // Sort descending by timestamp
          cloudLogs.sort(
            (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
          );

          this.logs = cloudLogs;
          this.notifyListeners();
        },
        (error) => {
          handleFirestoreError(error, OperationType.GET, COLLECTION_NAME);
        }
      );
    } catch (err) {
      console.warn('Real-time attendance listener fallback:', err);
    }
  }

  private notifyListeners() {
    this.listeners.forEach((listener) => listener([...this.logs]));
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
   * Writes to Firestore so all connected devices immediately reflect the new log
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

    if (todayScholarLogs.length > 0) {
      const lastLog = todayScholarLogs[todayScholarLogs.length - 1];
      if (lastLog.action === 'TIME IN') {
        action = 'TIME OUT';
        const calc = calculateDuration(lastLog.timestamp, now.toISOString());
        durationMinutes = calc.minutes;
        durationDisplay = calc.display;
      } else {
        action = 'TIME IN';
      }
    }

    const timeDisplay = formatTimeDisplay(now);
    const dateDisplay = formatDateDisplay(now);
    const logId = `LOG-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;

    const newLog: AttendanceLog = {
      id: logId,
      scholarId: scholar.id,
      studentId: scholar.studentId,
      scholarName: scholar.name,
      action,
      timestamp: now.toISOString(),
      date: today,
      timeDisplay,
      assignedShift: scholar.assignedShift,
      durationMinutes,
      durationDisplay,
      method: 'QR_SCAN',
    };

    // Save to Cloud Firestore
    const docPath = `${COLLECTION_NAME}/${logId}`;
    try {
      await setDoc(doc(db, COLLECTION_NAME, logId), newLog);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, docPath);
    }

    return {
      success: true,
      scholar,
      action,
      timestamp: now.toISOString(),
      timeDisplay,
      dateDisplay,
      durationDisplay,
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

    let durationMinutes: number | undefined;
    let durationDisplay: string | undefined;

    if (entry.action === 'TIME OUT') {
      const prevLogs = this.logs
        .filter((l) => l.scholarId === entry.scholarId && l.date === entry.date && l.action === 'TIME IN')
        .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

      if (prevLogs.length > 0) {
        const lastIn = prevLogs[prevLogs.length - 1];
        const calc = calculateDuration(lastIn.timestamp, combinedDateTime.toISOString());
        durationMinutes = calc.minutes;
        durationDisplay = calc.display;
      }
    }

    const logId = `LOG-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    const newLog: AttendanceLog = {
      id: logId,
      scholarId: scholar.id,
      studentId: scholar.studentId,
      scholarName: scholar.name,
      action: entry.action,
      timestamp: combinedDateTime.toISOString(),
      date: entry.date,
      timeDisplay,
      assignedShift: scholar.assignedShift,
      durationMinutes,
      durationDisplay,
      method: 'MANUAL_ENTRY',
      notes: entry.notes || 'Admin manual entry',
    };

    const docPath = `${COLLECTION_NAME}/${logId}`;
    try {
      await setDoc(doc(db, COLLECTION_NAME, logId), newLog);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, docPath);
    }

    return newLog;
  }

  public async deleteLog(id: string): Promise<void> {
    const docPath = `${COLLECTION_NAME}/${id}`;
    try {
      await deleteDoc(doc(db, COLLECTION_NAME, id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, docPath);
    }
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

      // Action filter
      if (filter.action !== 'all' && log.action !== filter.action) return false;

      // Search query filter
      if (filter.searchQuery.trim()) {
        const q = filter.searchQuery.toLowerCase().trim();
        const matchName = log.scholarName.toLowerCase().includes(q);
        const matchStudentId = log.studentId.toLowerCase().includes(q);
        const matchNotes = (log.notes || '').toLowerCase().includes(q);
        if (!matchName && !matchStudentId && !matchNotes) return false;
      }

      return true;
    });
  }

  public exportToCSV(logsToExport: AttendanceLog[]): string {
    const headers = [
      'Record ID',
      'Date',
      'Time',
      'Scholar Name',
      'Student ID',
      'Action',
      'Assigned Shift',
      'Duration (Minutes)',
      'Duration Display',
      'Method',
      'Notes',
      'Timestamp (ISO)',
    ];

    const rows = logsToExport.map((log) => [
      `"${log.id}"`,
      `"${log.date}"`,
      `"${log.timeDisplay}"`,
      `"${log.scholarName.replace(/"/g, '""')}"`,
      `"${log.studentId}"`,
      `"${log.action}"`,
      `"${log.assignedShift.replace(/"/g, '""')}"`,
      log.durationMinutes ?? '',
      `"${log.durationDisplay || ''}"`,
      `"${log.method}"`,
      `"${(log.notes || '').replace(/"/g, '""')}"`,
      `"${log.timestamp}"`,
    ]);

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
}

export const attendanceService = new AttendanceService();

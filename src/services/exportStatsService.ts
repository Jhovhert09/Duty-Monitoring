import { collection, doc, onSnapshot, setDoc } from 'firebase/firestore';
import {
  cleanObjectForFirestore,
  db,
  handleFirestoreError,
  isFirestoreQuotaError,
  isFirestoreQuotaExceeded,
  markFirestoreQuotaExceeded,
  OperationType,
} from '../firebase';
import {
  ScholarArchivedBatch,
  ScholarArchivedDutySummary,
  ShiftExportCategory,
  ShiftExportRecord,
} from '../types';
import { adminAuthService } from './adminAuthService';
import { attendanceService } from './attendanceService';
import { rosterService } from './rosterService';

const COLLECTION_NAME = 'shift_export_records';
const LOCAL_STORAGE_KEY = 'osc_shift_export_records_v1';
const ARCHIVE_BASELINE_CUTOFF_MS = Date.parse('2026-12-03T06:00:00.000Z');

export interface RecordShiftExportInput {
  exportType: ShiftExportCategory;
  exportTitle: string;
  shiftsCount: number;
  recordsCount?: number;
  scholarsCount?: number;
  scopeDescription: string;
  exportedBy: string;
  office: string;
  exportedAtDisplay: string;
}

export interface ExportStatsSummary {
  totalExportedShifts: number;
  totalExportEvents: number;
  totalRecordsExported: number;
  masterAdminShifts: number;
  delegatedAccountShifts: number;
  dutySummaryShifts: number;
  individualDtrShifts: number;
  attendanceLogShifts: number;
  archivedDtrShifts: number;
  templateShifts: number;
  firstExportAt: string | null;
  latestExportAt: string | null;
}

function sanitizeSafeString(val: string | undefined, maxLen: number, fallback = ''): string {
  const cleaned = (val ?? '').trim();
  if (!cleaned) return fallback;
  return cleaned.length > maxLen ? cleaned.slice(0, maxLen) : cleaned;
}

function clampCount(val: number | undefined, max = 1000000): number {
  const n = Math.floor(Number(val) || 0);
  return Math.max(0, Math.min(max, n));
}

function stableHashPair(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i + 1) * 31;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function buildArchivedExportRecordId(scholarId: string, batchId: string): string {
  const safeScholar = scholarId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 14) || 'SCH';
  const hash = stableHashPair(`${scholarId}::${batchId}`);
  return `EXP-ARC-${safeScholar}-${hash}`.slice(0, 64);
}

function normalizeIsoTimestamp(iso: string | undefined): string {
  if (iso && iso.trim().length >= 10) {
    const parsed = Date.parse(iso);
    if (!Number.isNaN(parsed)) {
      return new Date(parsed).toISOString();
    }
  }
  return new Date().toISOString();
}

function formatArchiveDisplayDate(iso: string): string {
  try {
    return sanitizeSafeString(
      new Date(iso).toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
      64,
      iso.slice(0, 64)
    );
  } catch {
    return sanitizeSafeString(iso, 64, 'Archived Record');
  }
}

class ExportStatsService {
  private records: ShiftExportRecord[] = [];
  private listeners: ((records: ShiftExportRecord[]) => void)[] = [];
  private unsubscribeFirestore: (() => void) | null = null;
  private hasLoadedFirestoreSnapshot = false;
  private pendingArchiveSeedIds = new Set<string>();

  constructor() {
    this.loadFromCache();
    this.initFirestoreListener();
    if (typeof window !== 'undefined') {
      attendanceService.subscribe(() => {
        void this.syncHistoricalArchivedDtrs({ includeRecent: false });
      });
      rosterService.subscribe(() => {
        void this.syncHistoricalArchivedDtrs({ includeRecent: false });
      });
    }
  }

  private loadFromCache() {
    if (typeof window === 'undefined') return;
    try {
      const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          this.records = parsed;
          this.sortRecordsDescending();
        }
      }
    } catch {
      // ignore invalid cache
    }
  }

  private saveToCache() {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(this.records));
    } catch {
      // ignore quota issues
    }
  }

  private sortRecordsDescending() {
    this.records.sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
  }

  private initFirestoreListener() {
    if (typeof window === 'undefined') return;
    try {
      const colRef = collection(db, COLLECTION_NAME);
      this.unsubscribeFirestore = onSnapshot(
        colRef,
        (snapshot) => {
          const next: ShiftExportRecord[] = [];
          snapshot.forEach((docSnap) => {
            const data = docSnap.data() as ShiftExportRecord;
            next.push({
              ...data,
              id: docSnap.id,
            });
          });
          this.hasLoadedFirestoreSnapshot = true;
          next.sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
          this.records = next;
          this.saveToCache();
          this.notifyListeners();
          void this.syncHistoricalArchivedDtrs({ includeRecent: false });
        },
        (error) => {
          if (isFirestoreQuotaError(error)) {
            markFirestoreQuotaExceeded();
          }
          console.warn('ExportStatsService Firestore listener warning:', error);
          void this.syncHistoricalArchivedDtrs({ includeRecent: false });
        }
      );
    } catch (err) {
      console.warn('ExportStatsService init error:', err);
    }
  }

  private notifyListeners() {
    const copy = [...this.records];
    this.listeners.forEach((fn) => {
      try {
        fn(copy);
      } catch (err) {
        console.error('Error in ExportStatsService listener:', err);
      }
    });
  }

  public subscribe(callback: (records: ShiftExportRecord[]) => void): () => void {
    this.listeners.push(callback);
    callback([...this.records]);
    return () => {
      this.listeners = this.listeners.filter((fn) => fn !== callback);
    };
  }

  public getRecords(): ShiftExportRecord[] {
    return [...this.records];
  }

  public getUnsyncedArchivedDtrBatches(): Array<{
    id: string;
    summary: ScholarArchivedDutySummary;
    batch: ScholarArchivedBatch;
  }> {
    const existingIds = new Set(this.records.map((r) => r.id));
    const archivedSummaries = attendanceService.getArchivedDutySummariesPerPerson(
      rosterService.getScholars()
    );
    const missing: Array<{
      id: string;
      summary: ScholarArchivedDutySummary;
      batch: ScholarArchivedBatch;
    }> = [];

    for (const summary of archivedSummaries) {
      for (const batch of summary.batches) {
        if (batch.shiftsCount <= 0) continue;
        const id = buildArchivedExportRecordId(summary.scholarId, batch.batchId);
        if (!existingIds.has(id)) {
          missing.push({ id, summary, batch });
        }
      }
    }
    return missing;
  }

  public async syncHistoricalArchivedDtrs(options?: {
    includeRecent?: boolean;
  }): Promise<number> {
    const includeRecent = options?.includeRecent ?? false;
    const candidates = this.getUnsyncedArchivedDtrBatches();
    if (candidates.length === 0) return 0;

    const toAdd: ShiftExportRecord[] = [];
    for (const { id, summary, batch } of candidates) {
      const archivedMs = Date.parse(batch.archivedAt || '');
      const isHistorical = Number.isNaN(archivedMs) || archivedMs <= ARCHIVE_BASELINE_CUTOFF_MS;
      if (!includeRecent && !isHistorical) continue;

      const isoTimestamp = normalizeIsoTimestamp(batch.archivedAt);
      const semesterLabel = batch.semester ? `${batch.semester} ` : '';
      const scopeRaw = `${summary.name} • ${semesterLabel}(${batch.startDate} to ${batch.lastDate}) • ${batch.totalHoursDisplay}`;

      const record: ShiftExportRecord = {
        id,
        exportType: 'ARCHIVED_SCHOLAR_DTR_PDF',
        exportTitle: 'Previous DTR (Archived Record)',
        shiftsCount: clampCount(batch.shiftsCount, 1000000),
        recordsCount: clampCount(batch.shiftsCount, 1000000),
        scholarsCount: 1,
        scopeDescription: sanitizeSafeString(scopeRaw, 256, 'Archived DTR Record'),
        exportedBy: 'Master Admin (Archived DTR Sync)',
        office: 'Office of Strategic Communications',
        exportedAtDisplay: formatArchiveDisplayDate(isoTimestamp),
        accountUsername: 'oscadmin',
        accountRole: 'Master Admin',
        timestamp: isoTimestamp,
      };
      toAdd.push(record);
    }

    if (toAdd.length === 0) return 0;

    // Optimistic local merge so UI updates immediately
    const existingSet = new Set(this.records.map((r) => r.id));
    const newlyMerged = toAdd.filter((r) => !existingSet.has(r.id));
    if (newlyMerged.length > 0) {
      this.records = [...newlyMerged, ...this.records];
      this.sortRecordsDescending();
      this.saveToCache();
      this.notifyListeners();
    }

    // Persist to Firestore once initial snapshot is loaded (or on explicit manual sync)
    if ((this.hasLoadedFirestoreSnapshot || includeRecent) && !isFirestoreQuotaExceeded()) {
      for (const record of toAdd) {
        if (isFirestoreQuotaExceeded()) break;
        if (this.pendingArchiveSeedIds.has(record.id)) continue;
        this.pendingArchiveSeedIds.add(record.id);
        try {
          const payload = cleanObjectForFirestore(record);
          await setDoc(doc(db, COLLECTION_NAME, record.id), payload);
        } catch (err) {
          this.pendingArchiveSeedIds.delete(record.id);
          if (isFirestoreQuotaError(err)) {
            markFirestoreQuotaExceeded();
            break;
          }
          console.warn('Archived DTR baseline Firestore sync notice:', err);
        }
      }
    }

    return toAdd.length;
  }

  public async recordExport(input: RecordShiftExportInput): Promise<ShiftExportRecord> {
    const now = new Date();
    const randomSuffix = Math.random().toString(36).substring(2, 8);
    const id = `EXP-${now.getTime()}-${randomSuffix}`;

    const record: ShiftExportRecord = {
      id,
      exportType: input.exportType,
      exportTitle: sanitizeSafeString(input.exportTitle, 128, 'Shift Export'),
      shiftsCount: clampCount(input.shiftsCount, 1000000),
      recordsCount: input.recordsCount !== undefined ? clampCount(input.recordsCount, 1000000) : undefined,
      scholarsCount: input.scholarsCount !== undefined ? clampCount(input.scholarsCount, 100000) : undefined,
      scopeDescription: sanitizeSafeString(input.scopeDescription, 256, 'All Records'),
      exportedBy: sanitizeSafeString(input.exportedBy, 128, 'Administrator'),
      office: sanitizeSafeString(input.office, 128, 'Office of Strategic Communications'),
      exportedAtDisplay: sanitizeSafeString(input.exportedAtDisplay, 64, now.toLocaleString()),
      accountUsername: sanitizeSafeString(adminAuthService.getUsername(), 64, 'oscadmin'),
      accountRole: sanitizeSafeString(adminAuthService.getCurrentAccountRole(), 64, 'Master Admin'),
      timestamp: now.toISOString(),
    };

    // Optimistic update
    this.records = [record, ...this.records.filter((r) => r.id !== id)];
    this.sortRecordsDescending();
    this.saveToCache();
    this.notifyListeners();

    try {
      const payload = cleanObjectForFirestore(record);
      await setDoc(doc(db, COLLECTION_NAME, id), payload);
    } catch (err) {
      console.warn('Failed to persist shift export record to Firestore:', err);
      try {
        handleFirestoreError(err, OperationType.CREATE, `${COLLECTION_NAME}/${id}`);
      } catch {
        // Already cached locally; avoid breaking the file download UX
      }
    }

    return record;
  }

  public computeSummary(records: ShiftExportRecord[] = this.records): ExportStatsSummary {
    let totalExportedShifts = 0;
    let totalRecordsExported = 0;
    let masterAdminShifts = 0;
    let delegatedAccountShifts = 0;
    let dutySummaryShifts = 0;
    let individualDtrShifts = 0;
    let attendanceLogShifts = 0;
    let archivedDtrShifts = 0;
    let templateShifts = 0;

    let firstExportAt: string | null = null;
    let latestExportAt: string | null = null;

    for (const r of records) {
      const shifts = Number(r.shiftsCount) || 0;
      totalExportedShifts += shifts;
      totalRecordsExported += Number(r.recordsCount ?? shifts) || 0;

      if (r.accountRole === 'Master Admin') {
        masterAdminShifts += shifts;
      } else {
        delegatedAccountShifts += shifts;
      }

      if (r.exportType === 'DUTY_HOURS_SUMMARY_PDF' || r.exportType === 'DUTY_HOURS_SUMMARY_CSV') {
        dutySummaryShifts += shifts;
      } else if (r.exportType === 'SCHOLAR_DTR_PDF' || r.exportType === 'ALL_SCHOLAR_DTR_ZIP') {
        individualDtrShifts += shifts;
      } else if (r.exportType === 'ATTENDANCE_LOGS_PDF' || r.exportType === 'ATTENDANCE_LOGS_CSV') {
        attendanceLogShifts += shifts;
      } else if (r.exportType === 'ARCHIVED_SCHOLAR_DTR_PDF') {
        archivedDtrShifts += shifts;
      } else {
        templateShifts += shifts;
      }

      if (r.timestamp) {
        if (!firstExportAt || r.timestamp < firstExportAt) firstExportAt = r.timestamp;
        if (!latestExportAt || r.timestamp > latestExportAt) latestExportAt = r.timestamp;
      }
    }

    return {
      totalExportedShifts,
      totalExportEvents: records.length,
      totalRecordsExported,
      masterAdminShifts,
      delegatedAccountShifts,
      dutySummaryShifts,
      individualDtrShifts,
      attendanceLogShifts,
      archivedDtrShifts,
      templateShifts,
      firstExportAt,
      latestExportAt,
    };
  }

  public exportLedgerCSV(): void {
    if (!adminAuthService.isMasterAdmin()) return;
    if (this.records.length === 0) return;

    const esc = (v: string | number | undefined) => `"${String(v ?? '').replace(/"/g, '""')}"`;

    const headers = [
      'Export ID',
      'Timestamp (ISO)',
      'Export Format / Type',
      'Shifts Exported',
      'Rows / Records',
      'Scholars Covered',
      'Scope / Details',
      'Exported By',
      'Office',
      'Exported At Display',
      'Portal Account',
      'Portal Role',
    ];

    const rows = this.records.map((r) => [
      esc(r.id),
      esc(r.timestamp),
      esc(r.exportTitle),
      r.shiftsCount,
      r.recordsCount ?? '',
      r.scholarsCount ?? '',
      esc(r.scopeDescription),
      esc(r.exportedBy),
      esc(r.office),
      esc(r.exportedAtDisplay),
      esc(r.accountUsername),
      esc(r.accountRole),
    ]);

    const summary = this.computeSummary();
    const footer = [
      '',
      `Total Exported Shifts (From Start),${summary.totalExportedShifts}`,
      `Total Export Operations,${summary.totalExportEvents}`,
      `By Superadmin (Master Admin),${summary.masterAdminShifts}`,
      `By Delegated Access Accounts,${summary.delegatedAccountShifts}`,
    ].join('\r\n');

    const csv = [headers.join(','), ...rows.map((row) => row.join(','))].join('\r\n') + '\r\n' + footer;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `OSC_Total_Exported_Shifts_Ledger_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }
}

export const exportStatsService = new ExportStatsService();

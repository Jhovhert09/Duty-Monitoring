import { collection, deleteDoc, doc, getDoc, getDocs, setDoc } from 'firebase/firestore';
import { cleanObjectForFirestore, db, isQuotaExceededError } from '../firebase';
import {
  ScholarArchivedBatch,
  ScholarArchivedDutySummary,
  ShiftExportCategory,
  ShiftExportRecord,
} from '../types';
import { adminAuthService } from './adminAuthService';
import { adminLogService } from './adminLogService';
import { attendanceService } from './attendanceService';
import { rosterService } from './rosterService';
import { syncService } from './syncService';

const COLLECTION_NAME = 'shift_export_records';
const SETTINGS_COLLECTION = 'system_settings';
const LEDGER_CONFIG_DOC_ID = 'export_ledger_config';
const LOCAL_STORAGE_KEY = 'osc_shift_export_records_v1';
const PENDING_KEY = 'osc_shift_export_records_pending_v1';
const DISMISSED_ARCHIVED_KEY = 'osc_shift_export_dismissed_archived_v1';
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
  totalExportedDtrs: number;
  dtrExportEvents: number;
  totalExportEvents: number;
  masterAdminDtrs: number;
  delegatedAccountDtrs: number;
  individualSingleDtrs: number;
  zipBundledDtrs: number;
  archivedDtrs: number;
  otherReportEvents: number;
  firstExportAt: string | null;
  latestExportAt: string | null;
}

export function getRecordExportedDtrCount(record: ShiftExportRecord): number {
  if (record.exportType === 'SCHOLAR_DTR_PDF' || record.exportType === 'ARCHIVED_SCHOLAR_DTR_PDF') {
    return Math.max(1, Number(record.scholarsCount) || 1);
  }
  if (record.exportType === 'ALL_SCHOLAR_DTR_ZIP') {
    return Math.max(1, Number(record.scholarsCount ?? record.recordsCount) || 1);
  }
  return 0;
}

export function isDtrExportRecord(record: ShiftExportRecord): boolean {
  return getRecordExportedDtrCount(record) > 0;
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
  private pendingRecords = new Map<string, ShiftExportRecord>();
  private pendingDeletes = new Map<string, number>();
  private dismissedArchivedIds = new Set<string>();
  private hasSyncedFirestore = false;
  private isRefreshing = false;

  constructor() {
    this.loadPending();
    this.loadDismissedArchivedIds();
    this.loadFromCache();
    void this.refreshFromFirestore();

    if (typeof window !== 'undefined') {
      syncService.onAreaRefresh('export_stats', () => this.refreshFromFirestore());
      attendanceService.subscribe(() => {
        if (this.hasSyncedFirestore) {
          void this.syncHistoricalArchivedDtrs({ includeRecent: false });
        }
      });
      rosterService.subscribe(() => {
        if (this.hasSyncedFirestore) {
          void this.syncHistoricalArchivedDtrs({ includeRecent: false });
        }
      });
      window.addEventListener('storage', (e) => {
        if (e.key === DISMISSED_ARCHIVED_KEY) {
          this.loadDismissedArchivedIds();
        }
        if (e.key === LOCAL_STORAGE_KEY && e.newValue) {
          this.loadFromCache();
          this.notifyListeners();
        }
      });
    }
  }

  private loadPending() {
    if (typeof window === 'undefined') return;
    try {
      const raw = localStorage.getItem(PENDING_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, ShiftExportRecord>;
        if (parsed && typeof parsed === 'object') {
          Object.entries(parsed).forEach(([id, r]) => {
            if (id && r) this.pendingRecords.set(id, r);
          });
        }
      }
    } catch {
      // ignore
    }
  }

  private savePending() {
    if (typeof window === 'undefined') return;
    try {
      const obj: Record<string, ShiftExportRecord> = {};
      this.pendingRecords.forEach((r, id) => {
        obj[id] = r;
      });
      localStorage.setItem(PENDING_KEY, JSON.stringify(obj));
    } catch {
      // ignore
    }
  }

  private loadDismissedArchivedIds() {
    if (typeof window === 'undefined') return;
    try {
      const raw = localStorage.getItem(DISMISSED_ARCHIVED_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          this.dismissedArchivedIds = new Set(
            parsed.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
          );
        }
      }
    } catch {
      // ignore
    }
  }

  private saveDismissedArchivedIds() {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(
        DISMISSED_ARCHIVED_KEY,
        JSON.stringify(Array.from(this.dismissedArchivedIds).slice(-500))
      );
    } catch {
      // ignore
    }
  }

  private async persistDismissedArchivedIdsToFirestore(): Promise<void> {
    try {
      const configRef = doc(db, SETTINGS_COLLECTION, LEDGER_CONFIG_DOC_ID);
      await setDoc(
        configRef,
        {
          dismissedArchivedExportIds: Array.from(this.dismissedArchivedIds).slice(-500),
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
    } catch (err) {
      if (!isQuotaExceededError(err)) {
        console.warn('Could not sync dismissed archived export IDs to Firestore:', err);
      }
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

  private async persistSingleRecordToFirestore(
    record: ShiftExportRecord,
    knownExistingIds?: Set<string>
  ): Promise<boolean> {
    if (knownExistingIds?.has(record.id)) {
      this.pendingRecords.delete(record.id);
      this.savePending();
      return true;
    }

    try {
      const docRef = doc(db, COLLECTION_NAME, record.id);
      const cleaned = cleanObjectForFirestore({
        id: record.id,
        exportType: record.exportType,
        exportTitle: sanitizeSafeString(record.exportTitle, 128, 'Shift Export'),
        shiftsCount: clampCount(record.shiftsCount, 1000000),
        recordsCount:
          record.recordsCount !== undefined ? clampCount(record.recordsCount, 1000000) : undefined,
        scholarsCount:
          record.scholarsCount !== undefined ? clampCount(record.scholarsCount, 100000) : undefined,
        scopeDescription: sanitizeSafeString(record.scopeDescription, 256, 'All Records'),
        exportedBy: sanitizeSafeString(record.exportedBy, 128, 'Administrator'),
        office: sanitizeSafeString(record.office, 128, 'Office of Strategic Communications'),
        exportedAtDisplay: sanitizeSafeString(record.exportedAtDisplay, 64, 'Exported'),
        accountUsername: sanitizeSafeString(record.accountUsername, 64, 'oscadmin'),
        accountRole: sanitizeSafeString(record.accountRole, 64, 'Master Admin'),
        timestamp: normalizeIsoTimestamp(record.timestamp),
      });
      await setDoc(docRef, cleaned);
      this.pendingRecords.delete(record.id);
      this.savePending();
      return true;
    } catch (err) {
      // Collection rules forbid updates to existing immutable records.
      // Check if another device already created this exact ID.
      try {
        const existingSnap = await getDoc(doc(db, COLLECTION_NAME, record.id));
        if (existingSnap.exists()) {
          this.pendingRecords.delete(record.id);
          this.savePending();
          return true;
        }
      } catch {
        // ignore secondary check failure
      }
      if (!isQuotaExceededError(err)) {
        console.warn('Could not persist shift export record to Firestore:', record.id, err);
      }
      return false;
    }
  }

  private prunePendingDeletes() {
    const now = Date.now();
    this.pendingDeletes.forEach((expiresAt, id) => {
      if (expiresAt <= now) {
        this.pendingDeletes.delete(id);
      }
    });
  }

  public async refreshFromFirestore(): Promise<void> {
    if (typeof window === 'undefined' || this.isRefreshing) return;
    this.isRefreshing = true;

    try {
      this.prunePendingDeletes();

      const [snapshot, ledgerConfigSnap] = await Promise.all([
        getDocs(collection(db, COLLECTION_NAME)),
        getDoc(doc(db, SETTINGS_COLLECTION, LEDGER_CONFIG_DOC_ID)).catch(() => null),
      ]);

      if (ledgerConfigSnap && ledgerConfigSnap.exists()) {
        const configData = ledgerConfigSnap.data() as {
          dismissedArchivedExportIds?: unknown;
        };
        if (Array.isArray(configData?.dismissedArchivedExportIds)) {
          let changed = false;
          configData.dismissedArchivedExportIds.forEach((id) => {
            if (typeof id === 'string' && id.trim().length > 0 && !this.dismissedArchivedIds.has(id)) {
              this.dismissedArchivedIds.add(id);
              changed = true;
            }
          });
          if (changed) {
            this.saveDismissedArchivedIds();
          }
        }
      }

      const byId = new Map<string, ShiftExportRecord>();
      const existingCloudIds = new Set<string>();

      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as ShiftExportRecord;
        const resolvedId = data.id || docSnap.id;
        existingCloudIds.add(resolvedId);
        if (this.pendingDeletes.has(resolvedId)) {
          return;
        }
        byId.set(resolvedId, {
          ...data,
          id: resolvedId,
        });
      });

      this.pendingRecords.forEach((r, id) => {
        if (this.pendingDeletes.has(id)) {
          this.pendingRecords.delete(id);
          return;
        }
        if (!byId.has(id)) {
          byId.set(id, r);
        } else {
          this.pendingRecords.delete(id);
        }
      });
      this.savePending();

      this.records = Array.from(byId.values());
      this.sortRecordsDescending();
      this.saveToCache();
      this.hasSyncedFirestore = true;
      this.notifyListeners();

      if (this.pendingRecords.size > 0) {
        const pendingList = Array.from(this.pendingRecords.values());
        let wroteAny = false;
        for (const item of pendingList) {
          const ok = await this.persistSingleRecordToFirestore(item, existingCloudIds);
          if (ok) wroteAny = true;
        }
        if (wroteAny) {
          syncService.notifyRemoteChange('export_stats', 'Flushed pending shift export records');
        }
      }

      void this.syncHistoricalArchivedDtrs({ includeRecent: false, existingCloudIds });
    } catch (err) {
      if (!isQuotaExceededError(err)) {
        console.warn('ExportStatsService fetch notice (using local cache):', err);
      }
      this.hasSyncedFirestore = true;
    } finally {
      this.isRefreshing = false;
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
        if (!existingIds.has(id) && !this.dismissedArchivedIds.has(id)) {
          missing.push({ id, summary, batch });
        }
      }
    }
    return missing;
  }

  public async syncHistoricalArchivedDtrs(options?: {
    includeRecent?: boolean;
    existingCloudIds?: Set<string>;
  }): Promise<number> {
    if (!adminAuthService.isMasterAdmin()) return 0;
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

    const existingSet = new Set(this.records.map((r) => r.id));
    const newlyMerged = toAdd.filter((r) => !existingSet.has(r.id));
    if (newlyMerged.length > 0) {
      newlyMerged.forEach((r) => this.pendingRecords.set(r.id, r));
      this.savePending();
      this.records = [...newlyMerged, ...this.records];
      this.sortRecordsDescending();
      this.saveToCache();
      this.notifyListeners();
    }

    let syncedAny = false;
    for (const r of toAdd) {
      const ok = await this.persistSingleRecordToFirestore(r, options?.existingCloudIds);
      if (ok) syncedAny = true;
    }

    if (syncedAny) {
      syncService.notifyRemoteChange('export_stats', 'Synchronized archived DTR export records');
    }

    return toAdd.length;
  }

  public async recordExport(input: RecordShiftExportInput): Promise<ShiftExportRecord> {
    if (adminAuthService.isViewOnly()) {
      throw new Error('Action not permitted for View Only credentials.');
    }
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

    this.pendingRecords.set(id, record);
    this.savePending();
    this.records = [record, ...this.records.filter((r) => r.id !== id)];
    this.sortRecordsDescending();
    this.saveToCache();
    this.notifyListeners();

    const saved = await this.persistSingleRecordToFirestore(record);
    if (saved) {
      syncService.notifyRemoteChange('export_stats', `Recorded shift export (${record.shiftsCount} shifts)`);
    }

    return record;
  }

  public async deleteRecord(id: string): Promise<{ success: boolean; error?: string }> {
    if (!adminAuthService.isAuthenticated() || !adminAuthService.isMasterAdmin()) {
      return {
        success: false,
        error: 'Only the Master Admin (Superadmin) can delete export transactions.',
      };
    }

    const target = this.records.find((r) => r.id === id);
    if (!target) {
      return {
        success: false,
        error: 'Export transaction record was not found.',
      };
    }

    const prevRecords = [...this.records];
    const prevPending = this.pendingRecords.get(id);
    const wasDismissed = this.dismissedArchivedIds.has(id);
    const isArchivedRecord = id.startsWith('EXP-ARC-');

    this.pendingDeletes.set(id, Date.now() + 15_000);
    this.pendingRecords.delete(id);
    this.savePending();
    this.records = this.records.filter((r) => r.id !== id);
    this.saveToCache();

    if (isArchivedRecord) {
      this.dismissedArchivedIds.add(id);
      this.saveDismissedArchivedIds();
    }

    this.notifyListeners();

    try {
      await deleteDoc(doc(db, COLLECTION_NAME, id));
      if (isArchivedRecord) {
        await this.persistDismissedArchivedIdsToFirestore();
      }
      this.pendingDeletes.set(id, Date.now() + 2_000);
      syncService.notifyRemoteChange('export_stats', `Deleted export transaction ${id}`);

      const dtrCount = getRecordExportedDtrCount(target);
      void adminLogService.recordLog(
        'EXPORT_RECORD_DELETED',
        'Export Transaction Deleted',
        `Superadmin deleted export transaction "${target.exportTitle}" (${
          dtrCount > 0 ? `${dtrCount} DTR${dtrCount === 1 ? '' : 's'}` : 'report export'
        }, scope: ${target.scopeDescription}, exported by ${target.exportedBy}).`,
        'WARNING',
        adminAuthService.getUsername() || 'oscadmin',
        {
          deletedRecordId: id,
          exportType: target.exportType,
          exportTitle: target.exportTitle,
          dtrsCount: dtrCount,
          exportedBy: target.exportedBy,
          originalTimestamp: target.timestamp,
        }
      );

      return { success: true };
    } catch (err) {
      this.pendingDeletes.delete(id);
      this.records = prevRecords;
      if (prevPending) {
        this.pendingRecords.set(id, prevPending);
        this.savePending();
      }
      if (isArchivedRecord && !wasDismissed) {
        this.dismissedArchivedIds.delete(id);
        this.saveDismissedArchivedIds();
      }
      this.saveToCache();
      this.notifyListeners();

      if (isQuotaExceededError(err)) {
        return {
          success: false,
          error: 'Firestore daily quota exceeded. Unable to delete export transaction right now.',
        };
      }

      console.error('Failed to delete export transaction from Firestore:', id, err);
      return {
        success: false,
        error:
          err instanceof Error
            ? err.message
            : 'Unable to delete export transaction from Cloud Firestore.',
      };
    }
  }

  public computeSummary(records: ShiftExportRecord[] = this.records): ExportStatsSummary {
    let totalExportedDtrs = 0;
    let dtrExportEvents = 0;
    let masterAdminDtrs = 0;
    let delegatedAccountDtrs = 0;
    let individualSingleDtrs = 0;
    let zipBundledDtrs = 0;
    let archivedDtrs = 0;
    let otherReportEvents = 0;

    let firstExportAt: string | null = null;
    let latestExportAt: string | null = null;

    for (const r of records) {
      const dtrCount = getRecordExportedDtrCount(r);

      if (dtrCount > 0) {
        dtrExportEvents += 1;
        totalExportedDtrs += dtrCount;

        if (r.accountRole === 'Master Admin') {
          masterAdminDtrs += dtrCount;
        } else {
          delegatedAccountDtrs += dtrCount;
        }

        if (r.exportType === 'SCHOLAR_DTR_PDF') {
          individualSingleDtrs += dtrCount;
        } else if (r.exportType === 'ALL_SCHOLAR_DTR_ZIP') {
          zipBundledDtrs += dtrCount;
        } else if (r.exportType === 'ARCHIVED_SCHOLAR_DTR_PDF') {
          archivedDtrs += dtrCount;
        }

        if (r.timestamp) {
          if (!firstExportAt || r.timestamp < firstExportAt) firstExportAt = r.timestamp;
          if (!latestExportAt || r.timestamp > latestExportAt) latestExportAt = r.timestamp;
        }
      } else {
        otherReportEvents += 1;
      }
    }

    return {
      totalExportedDtrs,
      dtrExportEvents,
      totalExportEvents: records.length,
      masterAdminDtrs,
      delegatedAccountDtrs,
      individualSingleDtrs,
      zipBundledDtrs,
      archivedDtrs,
      otherReportEvents,
      firstExportAt,
      latestExportAt,
    };
  }

  public exportLedgerCSV(): void {
    if (!adminAuthService.isMasterAdmin()) return;
    const dtrRecords = this.records.filter(isDtrExportRecord);
    if (dtrRecords.length === 0) return;

    const esc = (v: string | number | undefined) => `"${String(v ?? '').replace(/"/g, '""')}"`;

    const headers = [
      'Export ID',
      'Timestamp (ISO)',
      'DTR Export Type',
      'DTRs Exported',
      'Scope / Details',
      'Exported By',
      'Office',
      'Exported At Display',
      'Portal Account',
      'Portal Role',
    ];

    const rows = dtrRecords.map((r) => [
      esc(r.id),
      esc(r.timestamp),
      esc(r.exportTitle),
      getRecordExportedDtrCount(r),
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
      `Total Exported DTRs (From Start),${summary.totalExportedDtrs}`,
      `Total DTR Export Operations,${summary.dtrExportEvents}`,
      `By Superadmin (Master Admin),${summary.masterAdminDtrs}`,
      `By Delegated Access Accounts,${summary.delegatedAccountDtrs}`,
    ].join('\r\n');

    const csv = [headers.join(','), ...rows.map((row) => row.join(','))].join('\r\n') + '\r\n' + footer;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `OSC_Total_Exported_DTR_Ledger_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }
}

export const exportStatsService = new ExportStatsService();

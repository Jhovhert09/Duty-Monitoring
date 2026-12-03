import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Layers,
  Search,
  ShieldCheck,
  FileText,
  FolderArchive,
  Users,
  Calendar,
  Download,
  Building2,
  UserCheck,
  Archive,
  RefreshCw,
} from 'lucide-react';
import { ShiftExportCategory, ShiftExportRecord } from '../types';
import {
  exportStatsService,
  getRecordExportedDtrCount,
  isDtrExportRecord,
} from '../services/exportStatsService';
import { adminAuthService } from '../services/adminAuthService';
import { attendanceService } from '../services/attendanceService';
import { rosterService } from '../services/rosterService';
import { RunningNeonCard } from './RunningNeonCard';

interface ExportedShiftsModalProps {
  onClose: () => void;
}

type CategoryFilter = 'all_dtr' | 'individual' | 'zip' | 'archived' | 'other';
type RoleFilter = 'all' | 'master' | 'delegated';

function matchesCategoryFilter(record: ShiftExportRecord, filter: CategoryFilter): boolean {
  const type = record.exportType;
  if (filter === 'all_dtr') {
    return isDtrExportRecord(record);
  }
  if (filter === 'individual') {
    return type === 'SCHOLAR_DTR_PDF';
  }
  if (filter === 'zip') {
    return type === 'ALL_SCHOLAR_DTR_ZIP';
  }
  if (filter === 'archived') {
    return type === 'ARCHIVED_SCHOLAR_DTR_PDF';
  }
  return !isDtrExportRecord(record);
}

function getCategoryBadgeStyle(type: ShiftExportCategory): string {
  switch (type) {
    case 'SCHOLAR_DTR_PDF':
      return 'bg-cyan-950/60 text-cyan-300 border-cyan-500/40';
    case 'ALL_SCHOLAR_DTR_ZIP':
      return 'bg-emerald-950/60 text-emerald-300 border-emerald-500/40';
    case 'ARCHIVED_SCHOLAR_DTR_PDF':
      return 'bg-amber-950/60 text-amber-300 border-amber-500/40';
    case 'ATTENDANCE_LOGS_PDF':
    case 'ATTENDANCE_LOGS_CSV':
    case 'DUTY_HOURS_SUMMARY_PDF':
    case 'DUTY_HOURS_SUMMARY_CSV':
      return 'bg-purple-950/60 text-purple-300 border-purple-500/40';
    default:
      return 'bg-neutral-800 text-neutral-300 border-neutral-700';
  }
}

function formatDateTime(iso: string | null): string {
  if (!iso) return 'No DTR exports recorded yet';
  try {
    return new Date(iso).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export const ExportedShiftsModal: React.FC<ExportedShiftsModalProps> = ({ onClose }) => {
  const isMaster = adminAuthService.isMasterAdmin();
  const [records, setRecords] = useState<ShiftExportRecord[]>(() =>
    exportStatsService.getRecords()
  );
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all_dtr');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [unsyncedArchivedCount, setUnsyncedArchivedCount] = useState<number>(() =>
    exportStatsService.getUnsyncedArchivedDtrBatches().length
  );
  const [isSyncingArchived, setIsSyncingArchived] = useState<boolean>(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  useEffect(() => {
    const refreshUnsynced = () => {
      setUnsyncedArchivedCount(exportStatsService.getUnsyncedArchivedDtrBatches().length);
    };
    void exportStatsService.syncHistoricalArchivedDtrs({ includeRecent: false });
    const unsubStats = exportStatsService.subscribe((updated) => {
      setRecords(updated);
      refreshUnsynced();
    });
    const unsubAttendance = attendanceService.subscribe(() => {
      refreshUnsynced();
    });
    const unsubRoster = rosterService.subscribe(() => {
      refreshUnsynced();
    });
    return () => {
      unsubStats();
      unsubAttendance();
      unsubRoster();
    };
  }, []);

  const handleSyncArchivedDtrs = async () => {
    setIsSyncingArchived(true);
    setSyncNotice(null);
    try {
      const added = await exportStatsService.syncHistoricalArchivedDtrs({ includeRecent: true });
      setUnsyncedArchivedCount(exportStatsService.getUnsyncedArchivedDtrBatches().length);
      if (added > 0) {
        setSyncNotice(`Synced ${added} archived DTR record${added === 1 ? '' : 's'} into the exported DTR ledger.`);
      } else {
        setSyncNotice('All archived DTR batches are already synced into the ledger.');
      }
      setTimeout(() => setSyncNotice(null), 5000);
    } finally {
      setIsSyncingArchived(false);
    }
  };

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [onClose]);

  const summary = useMemo(() => exportStatsService.computeSummary(records), [records]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return records.filter((r) => {
      if (!matchesCategoryFilter(r, categoryFilter)) return false;
      if (roleFilter === 'master' && r.accountRole !== 'Master Admin') return false;
      if (roleFilter === 'delegated' && r.accountRole === 'Master Admin') return false;
      if (q) {
        const hit =
          r.exportTitle.toLowerCase().includes(q) ||
          r.scopeDescription.toLowerCase().includes(q) ||
          r.exportedBy.toLowerCase().includes(q) ||
          r.office.toLowerCase().includes(q) ||
          r.accountUsername.toLowerCase().includes(q) ||
          r.accountRole.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [records, searchQuery, categoryFilter, roleFilter]);

  const filteredDtrTotal = useMemo(
    () => filteredRecords.reduce((acc, curr) => acc + getRecordExportedDtrCount(curr), 0),
    [filteredRecords]
  );

  if (!isMaster) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/85 backdrop-blur-md animate-in fade-in duration-150 font-sans"
      onClick={onClose}
    >
      <div className="w-full max-w-5xl" onClick={(e) => e.stopPropagation()}>
        <RunningNeonCard
          variant="emerald"
          roundedClassName="rounded-3xl"
          innerRoundedClassName="rounded-[22px]"
          borderThickness="2px"
          className="w-full max-h-[92dvh] shadow-2xl flex flex-col overflow-hidden"
          innerClassName="flex flex-col bg-neutral-900/95 max-h-[92dvh] overflow-hidden"
        >
          {/* Header */}
          <div className="px-5 sm:px-6 py-4 border-b border-neutral-800 bg-neutral-950/90 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
                <Layers className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm font-bold text-neutral-100 font-mono uppercase tracking-wide">
                    Total Exported DTR (From Start)
                  </h3>
                  <span className="px-2 py-0.5 rounded-full bg-purple-950/80 border border-purple-500/40 text-purple-300 text-[10px] font-mono font-bold uppercase tracking-wider flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3 text-purple-400" />
                    Superadmin Only
                  </span>
                </div>
                <p className="text-[11px] text-neutral-400 font-mono truncate">
                  Cumulative count of official Scholar DTRs exported across all sessions &amp; devices (shift totals excluded)
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
              <button
                type="button"
                onClick={handleSyncArchivedDtrs}
                disabled={isSyncingArchived}
                className={`px-3 py-1.5 rounded-xl border text-xs font-mono font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 ${
                  unsyncedArchivedCount > 0
                    ? 'bg-amber-600/20 hover:bg-amber-600 text-amber-300 hover:text-white border-amber-500/40'
                    : 'bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white border-neutral-700'
                }`}
                title="Import previous DTR export counts from Archived Duty Hours records"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncingArchived ? 'animate-spin' : ''}`} />
                <span className="sm:hidden">Sync</span>
                <span className="hidden sm:inline">Sync Archived DTRs</span>
                {unsyncedArchivedCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-950/90 border border-amber-400/50 text-amber-200 text-[10px] font-bold">
                    +{unsyncedArchivedCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => exportStatsService.exportLedgerCSV()}
                disabled={summary.dtrExportEvents === 0}
                className="px-3 py-1.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600 text-emerald-300 hover:text-white border border-emerald-500/40 text-xs font-mono font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40"
                title="Download exported DTR history as CSV"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Export DTR Ledger CSV</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-xl text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors cursor-pointer"
                aria-label="Close exported DTR modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 space-y-5">
            {syncNotice && (
              <div className="px-4 py-2.5 rounded-2xl bg-amber-950/50 border border-amber-500/40 text-amber-200 text-xs font-mono flex items-center gap-2">
                <Archive className="w-4 h-4 text-amber-400 shrink-0" />
                <span>{syncNotice}</span>
              </div>
            )}

            {/* Hero KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-950/70 via-neutral-950 to-neutral-950 border border-emerald-500/40 shadow-lg">
                <div className="flex items-center justify-between text-[11px] font-mono text-emerald-300 uppercase tracking-wider">
                  <span>Total Exported DTR</span>
                  <Layers className="w-4 h-4 text-emerald-400" />
                </div>
                <div className="mt-2 text-3xl font-extrabold font-mono text-emerald-300 tabular-nums">
                  {summary.totalExportedDtrs.toLocaleString()}
                </div>
                <div className="mt-1 text-[11px] font-mono text-neutral-400">
                  Cumulative DTRs since start
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-neutral-950 border border-cyan-500/30">
                <div className="flex items-center justify-between text-[11px] font-mono text-cyan-300 uppercase tracking-wider">
                  <span>DTR Export Runs</span>
                  <FileText className="w-4 h-4 text-cyan-400" />
                </div>
                <div className="mt-2 text-3xl font-extrabold font-mono text-cyan-300 tabular-nums">
                  {summary.dtrExportEvents.toLocaleString()}
                </div>
                <div className="mt-1 text-[11px] font-mono text-neutral-400 truncate">
                  {summary.firstExportAt ? `Since ${formatDateTime(summary.firstExportAt)}` : 'Awaiting first DTR export'}
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-neutral-950 border border-purple-500/30">
                <div className="flex items-center justify-between text-[11px] font-mono text-purple-300 uppercase tracking-wider">
                  <span>By Superadmin</span>
                  <ShieldCheck className="w-4 h-4 text-purple-400" />
                </div>
                <div className="mt-2 text-3xl font-extrabold font-mono text-purple-300 tabular-nums">
                  {summary.masterAdminDtrs.toLocaleString()}
                </div>
                <div className="mt-1 text-[11px] font-mono text-neutral-400">
                  Master Admin exported DTRs
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-neutral-950 border border-amber-500/30">
                <div className="flex items-center justify-between text-[11px] font-mono text-amber-300 uppercase tracking-wider">
                  <span>By Access Accounts</span>
                  <Users className="w-4 h-4 text-amber-400" />
                </div>
                <div className="mt-2 text-3xl font-extrabold font-mono text-amber-300 tabular-nums">
                  {summary.delegatedAccountDtrs.toLocaleString()}
                </div>
                <div className="mt-1 text-[11px] font-mono text-neutral-400">
                  Delegated credential DTRs
                </div>
              </div>
            </div>

            {/* Category Breakdown Strip */}
            <div className="p-3.5 rounded-2xl bg-neutral-950/80 border border-neutral-800 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
              <div className="p-2.5 rounded-xl bg-neutral-900/70 border border-neutral-800/80">
                <div className="text-[10px] text-neutral-400 uppercase flex items-center gap-1">
                  <FileText className="w-3 h-3 text-cyan-400" />
                  Individual Scholar DTR
                </div>
                <div className="text-base font-bold text-cyan-300 mt-0.5 tabular-nums">
                  {summary.individualSingleDtrs.toLocaleString()} DTR{summary.individualSingleDtrs === 1 ? '' : 's'}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-neutral-900/70 border border-neutral-800/80">
                <div className="text-[10px] text-neutral-400 uppercase flex items-center gap-1">
                  <FolderArchive className="w-3 h-3 text-emerald-400" />
                  Bulk DTR Bundles (ZIP)
                </div>
                <div className="text-base font-bold text-emerald-300 mt-0.5 tabular-nums">
                  {summary.zipBundledDtrs.toLocaleString()} DTR{summary.zipBundledDtrs === 1 ? '' : 's'}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-neutral-900/70 border border-neutral-800/80">
                <div className="text-[10px] text-neutral-400 uppercase flex items-center gap-1">
                  <Archive className="w-3 h-3 text-amber-400" />
                  Archived Scholar DTRs
                </div>
                <div className="text-base font-bold text-amber-300 mt-0.5 tabular-nums">
                  {summary.archivedDtrs.toLocaleString()} DTR{summary.archivedDtrs === 1 ? '' : 's'}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-neutral-900/70 border border-neutral-800/80">
                <div className="text-[10px] text-neutral-400 uppercase flex items-center gap-1">
                  <Calendar className="w-3 h-3 text-neutral-400" />
                  Other Reports (Excluded)
                </div>
                <div className="text-base font-bold text-neutral-400 mt-0.5 tabular-nums">
                  {summary.otherReportEvents.toLocaleString()} export{summary.otherReportEvents === 1 ? '' : 's'}
                </div>
              </div>
            </div>

            {/* Filter & Search Bar */}
            <div className="p-3.5 rounded-2xl bg-neutral-950/70 border border-neutral-800 space-y-3">
              <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search by scholar, exporter name, office, portal username, or scope..."
                    className="w-full bg-neutral-900 border border-neutral-800 rounded-xl pl-9 pr-4 py-2 text-xs font-mono text-neutral-100 placeholder-neutral-500 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="flex items-center gap-1 overflow-x-auto text-[11px] font-mono p-1 rounded-xl bg-neutral-900 border border-neutral-800">
                  {(
                    [
                      { id: 'all_dtr', label: 'All Exported DTRs' },
                      { id: 'individual', label: 'Scholar DTR' },
                      { id: 'zip', label: 'DTR ZIP Bundle' },
                      { id: 'archived', label: 'Archived DTR' },
                      { id: 'other', label: 'Other Reports' },
                    ] as const
                  ).map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategoryFilter(cat.id)}
                      className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                        categoryFilter === cat.id
                          ? 'bg-emerald-600 text-white font-semibold'
                          : 'text-neutral-400 hover:text-white'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-neutral-800/70 text-[11px] font-mono">
                <div className="flex items-center gap-1.5">
                  <span className="text-neutral-500">Account Tier:</span>
                  {(
                    [
                      { id: 'all', label: 'All Accounts' },
                      { id: 'master', label: 'Superadmin Only' },
                      { id: 'delegated', label: 'Delegated Access' },
                    ] as const
                  ).map((rf) => (
                    <button
                      key={rf.id}
                      type="button"
                      onClick={() => setRoleFilter(rf.id)}
                      className={`px-2 py-0.5 rounded-lg border transition-colors cursor-pointer ${
                        roleFilter === rf.id
                          ? 'bg-neutral-800 text-white border-neutral-600 font-semibold'
                          : 'text-neutral-400 border-transparent hover:text-neutral-200'
                      }`}
                    >
                      {rf.label}
                    </button>
                  ))}
                </div>

                <div className="text-neutral-400">
                  Matching:{' '}
                  <strong className="text-emerald-300">
                    {filteredDtrTotal.toLocaleString()} DTR{filteredDtrTotal === 1 ? '' : 's'}
                  </strong>{' '}
                  across <strong className="text-neutral-200">{filteredRecords.length}</strong> export(s)
                </div>
              </div>
            </div>

            {/* Chronological Ledger Table */}
            <div className="rounded-2xl border border-neutral-800 bg-neutral-950/70 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-neutral-800 bg-neutral-950 font-mono text-[11px] text-neutral-400 uppercase tracking-wider">
                      <th className="py-3 px-4">Date &amp; Time</th>
                      <th className="py-3 px-4">Export Document</th>
                      <th className="py-3 px-4">DTRs Exported</th>
                      <th className="py-3 px-4">Scope / Coverage</th>
                      <th className="py-3 px-4">Exported By &amp; Office</th>
                      <th className="py-3 px-4">Portal Session</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-800/60">
                    {filteredRecords.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-12 text-center text-neutral-500 font-mono text-xs">
                          {records.length === 0
                            ? 'No exported DTRs have been recorded yet. Individual Scholar DTRs, ZIP DTR bundles, and Archived DTRs will be counted here automatically.'
                            : 'No DTR export records match the active filter.'}
                        </td>
                      </tr>
                    ) : (
                      filteredRecords.map((rec) => {
                        const dtrCount = getRecordExportedDtrCount(rec);
                        return (
                          <tr key={rec.id} className="hover:bg-neutral-900/60 transition-colors">
                            <td className="py-3 px-4 font-mono whitespace-nowrap">
                              <div className="text-neutral-200 font-semibold">
                                {formatDateTime(rec.timestamp)}
                              </div>
                              <div className="text-[10px] text-neutral-500 mt-0.5">
                                Stamp: {rec.exportedAtDisplay}
                              </div>
                            </td>
                            <td className="py-3 px-4">
                              <span
                                className={`inline-block px-2 py-0.5 rounded-md border text-[10px] font-mono font-bold uppercase ${getCategoryBadgeStyle(
                                  rec.exportType
                                )}`}
                              >
                                {rec.exportTitle}
                              </span>
                            </td>
                            <td className="py-3 px-4 font-mono whitespace-nowrap">
                              {dtrCount > 0 ? (
                                <span className="px-2.5 py-1 rounded-lg bg-emerald-950/70 border border-emerald-500/40 text-emerald-300 font-bold tabular-nums">
                                  +{dtrCount.toLocaleString()} {dtrCount === 1 ? 'DTR' : 'DTRs'}
                                </span>
                              ) : (
                                <span className="px-2.5 py-1 rounded-lg bg-neutral-900 border border-neutral-700 text-neutral-400 text-[11px]">
                                  Excluded (Report)
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-neutral-300 text-xs max-w-[220px]">
                              <div className="truncate" title={rec.scopeDescription}>
                                {rec.scopeDescription}
                              </div>
                            </td>
                            <td className="py-3 px-4 font-mono text-[11px]">
                              <div className="text-neutral-200 font-semibold flex items-center gap-1">
                                <UserCheck className="w-3 h-3 text-emerald-400 shrink-0" />
                                <span>{rec.exportedBy}</span>
                              </div>
                              <div className="text-neutral-400 flex items-center gap-1 mt-0.5">
                                <Building2 className="w-3 h-3 text-cyan-400 shrink-0" />
                                <span className="truncate max-w-[180px]" title={rec.office}>
                                  {rec.office}
                                </span>
                              </div>
                            </td>
                            <td className="py-3 px-4 font-mono whitespace-nowrap">
                              <div className="text-neutral-200 font-bold">@{rec.accountUsername}</div>
                              <div
                                className={`text-[10px] mt-0.5 ${
                                  rec.accountRole === 'Master Admin' ? 'text-purple-300' : 'text-cyan-300'
                                }`}
                              >
                                {rec.accountRole}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="px-5 sm:px-6 py-3.5 border-t border-neutral-800 bg-neutral-950/90 flex items-center justify-between gap-3 shrink-0 font-mono text-xs">
            <span className="text-neutral-400">
              Latest DTR Export:{' '}
              <strong className="text-neutral-200">{formatDateTime(summary.latestExportAt)}</strong>
            </span>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 hover:text-white transition-colors cursor-pointer font-semibold"
            >
              Close
            </button>
          </div>
        </RunningNeonCard>
      </div>
    </div>
  );
};

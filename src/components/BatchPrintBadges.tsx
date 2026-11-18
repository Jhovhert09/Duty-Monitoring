import React, { useEffect, useState } from 'react';
import {
  X,
  Printer,
  ArrowLeft,
  Download,
  FolderArchive,
  Search,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  FileImage,
  EyeOff,
  ArrowUpDown,
  ArrowDownAZ,
  ArrowUpAZ,
  ArrowDown01,
  ArrowUp10,
  Hash,
} from 'lucide-react';
import { Scholar } from '../types';
import { generateQRDataUrl } from '../utils/qrGenerator';
import {
  downloadScholarBadgePNG,
  exportAllBadgesToZip,
  downloadAllBadgesSequentially,
} from '../utils/badgeImageGenerator';

interface BatchPrintBadgesProps {
  scholars: Scholar[];
  onClose: () => void;
}

export const BatchPrintBadges: React.FC<BatchPrintBadgesProps> = ({ scholars, onClose }) => {
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState<boolean>(true);
  const [search, setSearch] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'hidden' | 'archived'>('active');
  const [sortBy, setSortBy] = useState<'name-asc' | 'name-desc' | 'id-asc' | 'id-desc'>('name-asc');

  // Export Progress State
  const [isExportingZip, setIsExportingZip] = useState<boolean>(false);
  const [isDownloadingAll, setIsDownloadingAll] = useState<boolean>(false);
  const [exportProgress, setExportProgress] = useState<{ current: number; total: number; name: string } | null>(null);
  const [downloadingIndividualId, setDownloadingIndividualId] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const generateAll = async () => {
      setLoading(true);
      const map: Record<string, string> = {};
      for (const s of scholars) {
        try {
          map[s.id] = await generateQRDataUrl(s.qrPayload, { width: 280, margin: 1 });
        } catch (e) {
          console.error(e);
        }
      }
      if (active) {
        setQrMap(map);
        setLoading(false);
      }
    };
    generateAll();
    return () => {
      active = false;
    };
  }, [scholars]);

  const filteredScholars = scholars
    .filter((s) => {
      if (statusFilter === 'active' && (s.archived || s.hidden)) return false;
      if (statusFilter === 'hidden' && !s.hidden) return false;
      if (statusFilter === 'archived' && !s.archived) return false;
      if (search.trim()) {
        const q = search.toLowerCase().trim();
        return (
          s.name.toLowerCase().includes(q) ||
          s.studentId.toLowerCase().includes(q) ||
          (s.program || '').toLowerCase().includes(q)
        );
      }
      return true;
    })
    .sort((a, b) => {
      if (sortBy === 'name-asc') {
        return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      }
      if (sortBy === 'name-desc') {
        return b.name.localeCompare(a.name, undefined, { sensitivity: 'base' });
      }
      if (sortBy === 'id-asc') {
        return a.studentId.localeCompare(b.studentId, undefined, { numeric: true, sensitivity: 'base' });
      }
      if (sortBy === 'id-desc') {
        return b.studentId.localeCompare(a.studentId, undefined, { numeric: true, sensitivity: 'base' });
      }
      return 0;
    });

  const handlePrint = () => {
    window.print();
  };

  const handleExportZip = async () => {
    const targets = filteredScholars.length > 0 ? filteredScholars : scholars;
    try {
      setIsExportingZip(true);
      setSuccessNotice(null);
      await exportAllBadgesToZip(targets, (current, total, name) => {
        setExportProgress({ current, total, name });
      });
      setSuccessNotice(`Successfully exported ${targets.length} individual badge PNGs into a ZIP file!`);
      setTimeout(() => setSuccessNotice(null), 5000);
    } catch (err) {
      console.error('Failed to export badges ZIP:', err);
    } finally {
      setIsExportingZip(false);
      setExportProgress(null);
    }
  };

  const handleDownloadAllPNGs = async () => {
    const targets = filteredScholars.length > 0 ? filteredScholars : scholars;
    try {
      setIsDownloadingAll(true);
      setSuccessNotice(null);
      await downloadAllBadgesSequentially(targets, (current, total, name) => {
        setExportProgress({ current, total, name });
      });
      setSuccessNotice(`Downloaded ${targets.length} individual badge PNG files!`);
      setTimeout(() => setSuccessNotice(null), 5000);
    } catch (err) {
      console.error('Failed to download individual badges:', err);
    } finally {
      setIsDownloadingAll(false);
      setExportProgress(null);
    }
  };

  const handleDownloadSingle = async (scholar: Scholar) => {
    try {
      setDownloadingIndividualId(scholar.id);
      await downloadScholarBadgePNG(scholar);
    } catch (err) {
      console.error('Failed to download badge:', err);
    } finally {
      setDownloadingIndividualId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-neutral-900 overflow-y-auto flex flex-col font-sans">
      {/* Top action toolbar (hidden during print) */}
      <div className="print:hidden sticky top-0 z-20 bg-neutral-950/95 border-b border-neutral-800 backdrop-blur-md py-4">
        <div className="zoom-container space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg bg-neutral-800 text-neutral-300 hover:text-white transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h2 className="text-sm font-bold text-neutral-100 font-mono tracking-wide uppercase flex items-center gap-2">
                <span>Scholar ID Badges &amp; PNG Exporter</span>
                <span className="text-xs px-2 py-0.5 rounded bg-emerald-950/80 border border-emerald-800/80 text-emerald-300 font-mono">
                  {scholars.length} Badges
                </span>
              </h2>
              <p className="text-xs text-neutral-400 font-mono">
                Batch print lanyard cards or export individual high-resolution PNG badges
              </p>
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex items-center gap-2 flex-wrap">
            {/* Export All as ZIP of PNGs */}
            <button
              type="button"
              onClick={handleExportZip}
              disabled={loading || isExportingZip || isDownloadingAll}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-mono font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shadow-md disabled:opacity-50"
            >
              {isExportingZip ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Packaging ZIP...</span>
                </>
              ) : (
                <>
                  <FolderArchive className="w-3.5 h-3.5" />
                  <span>Export All Badges (ZIP)</span>
                </>
              )}
            </button>

            {/* Download All Individual PNGs */}
            <button
              type="button"
              onClick={handleDownloadAllPNGs}
              disabled={loading || isExportingZip || isDownloadingAll}
              className="px-3.5 py-2 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-xs font-mono font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shadow-md disabled:opacity-50"
            >
              {isDownloadingAll ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Downloading Files...</span>
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Individual PNGs</span>
                </>
              )}
            </button>

            {/* Print All */}
            <button
              type="button"
              onClick={handlePrint}
              disabled={loading}
              className="px-3.5 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-mono font-medium flex items-center gap-1.5 transition-colors cursor-pointer border border-neutral-700"
            >
              <Printer className="w-3.5 h-3.5 text-blue-400" />
              <span>Print All</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-400 hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Progress or Success notice */}
        {exportProgress && (
          <div className="p-3 rounded-xl bg-emerald-950/60 border border-emerald-500/50 text-emerald-200 text-xs font-mono space-y-1.5 animate-in fade-in">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 font-bold text-emerald-300">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                Rendering individual badge {exportProgress.current} of {exportProgress.total}
              </span>
              <span>{Math.round((exportProgress.current / exportProgress.total) * 100)}%</span>
            </div>
            <div className="w-full bg-neutral-900 rounded-full h-1.5 overflow-hidden">
              <div
                className="bg-emerald-400 h-1.5 rounded-full transition-all duration-150"
                style={{ width: `${(exportProgress.current / exportProgress.total) * 100}%` }}
              />
            </div>
            <div className="text-[11px] text-emerald-400/80 truncate">
              Currently generating: {exportProgress.name}
            </div>
          </div>
        )}

        {successNotice && (
          <div className="p-3 rounded-xl bg-emerald-950/60 border border-emerald-500/60 text-emerald-300 text-xs font-mono flex items-center gap-2 animate-in fade-in">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{successNotice}</span>
          </div>
        )}

        {/* Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-neutral-800">
          <div className="relative min-w-[200px] flex-1 max-w-md">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter scholars by name, ID number, or program..."
              className="w-full bg-neutral-900 border border-neutral-800 rounded-xl pl-9 pr-3 py-1.5 text-xs text-neutral-200 font-sans focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] font-mono text-neutral-400 mr-1">Status:</span>
            <button
              type="button"
              onClick={() => setStatusFilter('active')}
              className={`px-2.5 py-1 rounded-lg text-xs font-mono transition-colors cursor-pointer flex items-center gap-1 ${
                statusFilter === 'active'
                  ? 'bg-emerald-600 text-white font-semibold'
                  : 'bg-neutral-900 text-neutral-400 hover:text-emerald-300 border border-neutral-800'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              Active ({scholars.filter((s) => !s.archived && !s.hidden).length})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('hidden')}
              className={`px-2.5 py-1 rounded-lg text-xs font-mono transition-colors cursor-pointer flex items-center gap-1 ${
                statusFilter === 'hidden'
                  ? 'bg-purple-600 text-white font-semibold'
                  : 'bg-neutral-900 text-neutral-400 hover:text-purple-300 border border-neutral-800'
              }`}
            >
              <EyeOff className="w-3 h-3 text-purple-300" />
              Hidden ({scholars.filter((s) => !!s.hidden).length})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('archived')}
              className={`px-2.5 py-1 rounded-lg text-xs font-mono transition-colors cursor-pointer flex items-center gap-1 ${
                statusFilter === 'archived'
                  ? 'bg-amber-600 text-white font-semibold'
                  : 'bg-neutral-900 text-neutral-400 hover:text-amber-300 border border-neutral-800'
              }`}
            >
              <AlertTriangle className="w-3 h-3 text-amber-300" />
              Archived ({scholars.filter((s) => !!s.archived).length})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={`px-2.5 py-1 rounded-lg text-xs font-mono transition-colors cursor-pointer ${
                statusFilter === 'all'
                  ? 'bg-neutral-100 text-neutral-950 font-semibold'
                  : 'bg-neutral-900 text-neutral-400 hover:text-white border border-neutral-800'
              }`}
            >
              All ({scholars.length})
            </button>
          </div>

          {/* Arrangement / Sort Bar */}
          <div className="flex items-center gap-2 flex-wrap w-full pt-2 border-t border-neutral-800/80">
            <span className="text-[11px] font-mono text-neutral-400 flex items-center gap-1">
              <ArrowUpDown className="w-3 h-3 text-neutral-400" />
              Arrangement:
            </span>

            {/* Alphabetical Toggle */}
            <button
              type="button"
              onClick={() => setSortBy((prev) => (prev === 'name-asc' ? 'name-desc' : 'name-asc'))}
              className={`px-2.5 py-1 rounded-lg text-xs font-mono transition-colors cursor-pointer flex items-center gap-1.5 ${
                sortBy === 'name-asc' || sortBy === 'name-desc'
                  ? 'bg-emerald-600 text-white font-semibold'
                  : 'bg-neutral-900 text-neutral-300 hover:text-white border border-neutral-800'
              }`}
              title="Arrange alphabetically by name"
            >
              {sortBy === 'name-desc' ? (
                <ArrowUpAZ className="w-3.5 h-3.5 text-emerald-200" />
              ) : (
                <ArrowDownAZ className="w-3.5 h-3.5 text-emerald-200" />
              )}
              <span>Alphabetical</span>
              <span className="text-[10px] font-bold px-1 rounded bg-black/30">
                {sortBy === 'name-desc' ? 'Z→A' : 'A→Z'}
              </span>
            </button>

            {/* By ID Number Toggle */}
            <button
              type="button"
              onClick={() => setSortBy((prev) => (prev === 'id-asc' ? 'id-desc' : 'id-asc'))}
              className={`px-2.5 py-1 rounded-lg text-xs font-mono transition-colors cursor-pointer flex items-center gap-1.5 ${
                sortBy === 'id-asc' || sortBy === 'id-desc'
                  ? 'bg-blue-600 text-white font-semibold'
                  : 'bg-neutral-900 text-neutral-300 hover:text-white border border-neutral-800'
              }`}
              title="Arrange by student ID number"
            >
              {sortBy === 'id-desc' ? (
                <ArrowUp10 className="w-3.5 h-3.5 text-blue-200" />
              ) : (
                <ArrowDown01 className="w-3.5 h-3.5 text-blue-200" />
              )}
              <span>By ID Number</span>
              <span className="text-[10px] font-bold px-1 rounded bg-black/30">
                {sortBy === 'id-desc' ? '9→0' : '0→9'}
              </span>
            </button>

            <span className="text-[11px] font-mono text-neutral-500 ml-auto">
              Ordered: {sortBy.startsWith('name') ? 'Alphabetical' : 'Student ID'} (
              {sortBy.endsWith('asc') ? 'Ascending' : 'Descending'})
            </span>
          </div>
        </div>
        </div>
      </div>

      {/* Badges Grid View */}
      <div className="flex-1 zoom-container py-[var(--zoom-gutter-y)] flex flex-col items-center">
        {loading ? (
          <div className="py-20 text-center font-mono text-neutral-400 text-sm flex flex-col items-center gap-3">
            <Loader2 className="w-6 h-6 animate-spin text-emerald-400" />
            <span>Rendering high-resolution QR codes for all duty scholars...</span>
          </div>
        ) : filteredScholars.length === 0 ? (
          <div className="py-20 text-center font-mono text-neutral-400 text-xs">
            No scholars match the search criteria.
          </div>
        ) : (
          <div className="zoom-badges-grid w-full print:grid print:grid-cols-2 print:gap-6">
            {filteredScholars.map((scholar) => (
              <div
                key={scholar.id}
                className={`bg-white text-neutral-900 rounded-xl p-4 border shadow-md flex flex-col items-center text-center page-break-inside-avoid print:border-neutral-400 print:shadow-none transition-all ${
                  scholar.archived ? 'border-amber-400 bg-amber-50/10' : 'border-neutral-300'
                }`}
              >
                {/* Header Strip */}
                <div className="w-full pb-2 border-b border-neutral-200">
                  <div className="text-[10px] font-extrabold tracking-widest text-emerald-800 uppercase font-mono">
                    OFFICE OF STRATEGIC COMMUNICATIONS
                  </div>
                  <div className="text-xs font-bold text-neutral-800">
                    DUTY SCHOLAR ID
                  </div>
                </div>

                {/* Status indicator on badge card */}
                {scholar.archived && (
                  <div className="mt-2 w-full py-0.5 px-2 bg-amber-100 text-amber-900 font-mono text-[9px] font-bold uppercase rounded border border-amber-300 flex items-center justify-center gap-1">
                    <AlertTriangle className="w-2.5 h-2.5 text-amber-700" />
                    <span>Archived • QR Inactive</span>
                  </div>
                )}

                {/* QR Code */}
                <div className={`my-3 p-1.5 bg-neutral-50 rounded-lg border ${
                  scholar.archived ? 'border-amber-300 opacity-90' : 'border-neutral-200'
                }`}>
                  {qrMap[scholar.id] ? (
                    <img
                      src={qrMap[scholar.id]}
                      alt={`QR code for ${scholar.name}`}
                      className={`w-40 h-40 object-contain ${scholar.archived ? 'grayscale' : ''}`}
                    />
                  ) : (
                    <div className="w-40 h-40 bg-neutral-200 flex items-center justify-center text-[10px] text-neutral-500 font-mono">
                      Generating...
                    </div>
                  )}
                </div>

                {/* Scholar Details */}
                <div className="w-full flex flex-col items-center space-y-1">
                  {scholar.photoUrl ? (
                    <div className="w-24 h-24 rounded-full overflow-hidden border-2 border-emerald-600 shadow-md shrink-0 my-1 bg-neutral-100 flex items-center justify-center">
                      <img src={scholar.photoUrl} alt={scholar.name} className="w-full h-full object-cover" />
                    </div>
                  ) : (
                    <div className="w-24 h-24 rounded-full overflow-hidden border-2 border-neutral-300 shadow-md shrink-0 my-1 bg-emerald-50 text-emerald-800 flex items-center justify-center font-bold text-2xl font-mono">
                      {scholar.name.charAt(0)}
                    </div>
                  )}
                  <div className="text-sm font-bold text-neutral-900 leading-tight">
                    {scholar.name}
                  </div>
                  <div className="text-[11px] font-mono font-semibold text-neutral-700">
                    ID: {scholar.studentId}
                  </div>
                  <div className="flex items-center justify-center gap-1 flex-wrap">
                    <span className={`text-[9px] font-mono font-bold uppercase py-0.5 px-2 rounded-full border ${
                      (scholar.affiliationType || 'Scholar') === 'Volunteer'
                        ? 'bg-sky-50 text-sky-800 border-sky-300'
                        : (scholar.affiliationType || 'Scholar') === 'Intern'
                        ? 'bg-amber-50 text-amber-800 border-amber-300'
                        : (scholar.affiliationType || 'Scholar') === 'Both'
                        ? 'bg-purple-50 text-purple-800 border-purple-300'
                        : 'bg-emerald-50 text-emerald-800 border-emerald-300'
                    }`}>
                      {(scholar.affiliationType || 'Scholar') === 'Both' ? 'Scholar & Volunteer' : (scholar.affiliationType || 'Scholar')}
                    </span>
                    <span className="text-[9px] text-neutral-600 bg-neutral-100 px-1.5 py-0.5 rounded-full">
                      {scholar.program || 'Duty Scholar'}
                    </span>
                    <span className="text-[9px] font-mono font-semibold text-neutral-600 bg-neutral-100 px-1.5 py-0.5 rounded-full border border-neutral-200">
                      Goal: {scholar.targetDutyHours || 50}h
                    </span>
                  </div>
                </div>

                {/* Token ID */}
                <div className="mt-2 pt-1.5 border-t border-neutral-200 w-full text-[9px] text-neutral-400 font-mono">
                  Station Access Token • {scholar.id}
                </div>

                {/* Print-Hidden Individual Badge Download Action */}
                <div className="print:hidden mt-3 pt-2.5 border-t border-neutral-200 w-full flex items-center justify-center">
                  <button
                    type="button"
                    onClick={() => handleDownloadSingle(scholar)}
                    disabled={downloadingIndividualId === scholar.id}
                    className="w-full py-1.5 px-3 rounded-lg bg-neutral-100 hover:bg-emerald-50 text-neutral-700 hover:text-emerald-700 border border-neutral-300 hover:border-emerald-300 text-[11px] font-mono font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    {downloadingIndividualId === scholar.id ? (
                      <>
                        <Loader2 className="w-3 h-3 animate-spin text-emerald-600" />
                        <span>Rendering PNG...</span>
                      </>
                    ) : (
                      <>
                        <FileImage className="w-3 h-3 text-emerald-600" />
                        <span>Download Badge (PNG)</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <style>{`
        @media print {
          body {
            background-color: white !important;
            color: black !important;
          }
          .page-break-inside-avoid {
            break-inside: avoid;
            page-break-inside: avoid;
          }
        }
      `}</style>
    </div>
  );
};

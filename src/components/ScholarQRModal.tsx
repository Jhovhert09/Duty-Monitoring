import React, { useEffect, useState } from 'react';
import { X, Download, Printer, Check, Copy, Sparkles, AlertTriangle } from 'lucide-react';
import { Scholar } from '../types';
import { adminAuthService } from '../services/adminAuthService';
import { downloadDataUrl, generateQRDataUrl, generateQRSvgString } from '../utils/qrGenerator';
import { downloadScholarBadgePNG } from '../utils/badgeImageGenerator';

interface ScholarQRModalProps {
  scholar: Scholar;
  onClose: () => void;
  onSimulateScan?: (payload: string) => void;
  readOnly?: boolean;
}

export const ScholarQRModal: React.FC<ScholarQRModalProps> = ({
  scholar,
  onClose,
  onSimulateScan,
  readOnly,
}) => {
  const isReadOnly = Boolean(readOnly) || adminAuthService.isViewOnly();
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [isDownloadingBadge, setIsDownloadingBadge] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    const generate = async () => {
      try {
        setLoading(true);
        const url = await generateQRDataUrl(scholar.qrPayload, { width: 400 });
        if (active) {
          setQrDataUrl(url);
          setLoading(false);
        }
      } catch (err) {
        console.error('Failed to generate QR code', err);
        setLoading(false);
      }
    };
    generate();
    return () => {
      active = false;
    };
  }, [scholar]);

  const handleDownloadBadgePNG = async () => {
    try {
      setIsDownloadingBadge(true);
      await downloadScholarBadgePNG(scholar);
    } catch (err) {
      console.error('Failed to download badge PNG:', err);
    } finally {
      setIsDownloadingBadge(false);
    }
  };

  const handleDownloadQR = () => {
    if (!qrDataUrl) return;
    const cleanName = scholar.name.replace(/\s+/g, '_');
    downloadDataUrl(qrDataUrl, `OSC_QR_${scholar.studentId}_${cleanName}.png`);
  };

  const handleDownloadSVG = async () => {
    try {
      const svg = await generateQRSvgString(scholar.qrPayload);
      const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const cleanName = scholar.name.replace(/\s+/g, '_');
      const link = document.createElement('a');
      link.href = url;
      link.download = `OSC_QR_${scholar.studentId}_${cleanName}.svg`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error(err);
    }
  };

  const handlePrintBadge = () => {
    window.print();
  };

  const handleCopyPayload = () => {
    navigator.clipboard.writeText(scholar.qrPayload);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm">
      <div className="w-full max-w-md max-h-[92dvh] bg-neutral-900 neon-border-emerald rounded-2xl shadow-2xl overflow-hidden flex flex-col">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-neutral-800 bg-neutral-950/50 shrink-0">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-neutral-100 font-mono tracking-wide uppercase truncate">
              OSC Duty Scholar ID Badge
            </h3>
            <p className="text-xs text-neutral-400 font-mono truncate">
              Individual Attendance QR Credential
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body: Physical Card Preview (Print Optimized) */}
        <div className="p-5 sm:p-6 flex flex-col items-center flex-1 min-h-0 overflow-y-auto">
          {scholar.archived && (
            <div className="w-full bg-amber-950/60 border border-amber-500/50 text-amber-200 text-xs p-3 rounded-xl mb-4 flex items-center gap-2.5 font-mono">
              <AlertTriangle className="w-5 h-5 shrink-0 text-amber-400" />
              <div>
                <div className="font-bold tracking-wide text-amber-300">ACCOUNT TEMPORARILY ARCHIVED</div>
                <div className="text-[11px] text-amber-200/80 leading-relaxed mt-0.5">
                  This account is archived. The QR code is currently inactive and will be rejected by the scanner until unarchived.
                </div>
              </div>
            </div>
          )}

          <div
            id="printable-single-badge"
            className={`w-full max-w-xs bg-white text-neutral-900 rounded-xl p-5 border-2 shadow-xl flex flex-col items-center text-center font-sans relative overflow-hidden ${
              scholar.archived ? 'border-amber-400 bg-amber-50/20' : 'border-neutral-300'
            }`}
          >
            {scholar.archived && (
              <div className="w-full py-1 px-2.5 mb-2.5 bg-amber-500 text-neutral-950 font-mono text-[10px] font-extrabold uppercase tracking-widest rounded flex items-center justify-center gap-1.5 shadow-sm">
                <AlertTriangle className="w-3 h-3 text-neutral-950" />
                <span>ARCHIVED ACCOUNT • QR INACTIVE</span>
              </div>
            )}

            {/* Badge Header Strip */}
            <div className="w-full pb-3 border-b border-neutral-200">
              <div className="text-[11px] font-extrabold tracking-widest text-emerald-800 uppercase font-mono">
                OFFICE OF STRATEGIC COMMUNICATIONS
              </div>
              <div className="text-[13px] font-bold text-neutral-800 tracking-tight">
                DUTY SCHOLAR CREDENTIAL
              </div>
            </div>

            {/* QR Code Container */}
            <div className={`my-4 p-2 bg-neutral-50 rounded-lg border shadow-inner flex items-center justify-center relative ${
              scholar.archived ? 'border-amber-300 opacity-90' : 'border-neutral-200'
            }`}>
              {loading ? (
                <div className="w-48 h-48 flex items-center justify-center text-xs text-neutral-400 font-mono">
                  Generating QR...
                </div>
              ) : (
                <img
                  src={qrDataUrl}
                  alt={`QR code for ${scholar.name}`}
                  className={`w-48 h-48 object-contain ${scholar.archived ? 'grayscale contrast-125' : ''}`}
                />
              )}
              {scholar.archived && (
                <div className="absolute inset-0 bg-neutral-950/40 backdrop-blur-[1px] rounded-lg flex flex-col items-center justify-center p-2 text-center">
                  <div className="px-2.5 py-1 bg-amber-500 text-neutral-950 font-mono text-[11px] font-bold rounded shadow uppercase tracking-wide">
                    QR Inactive
                  </div>
                  <div className="text-[9px] text-white font-mono mt-1 drop-shadow">
                    Unarchive in Roster to enable
                  </div>
                </div>
              )}
            </div>

            {/* Scholar Profile Photo & Details */}
            <div className="w-full flex flex-col items-center space-y-1.5">
              {scholar.photoUrl ? (
                <div className="w-24 h-24 rounded-full overflow-hidden border-2 border-emerald-600 shadow-md shrink-0 mb-1 bg-neutral-100 flex items-center justify-center">
                  <img
                    src={scholar.photoUrl}
                    alt={scholar.name}
                    className="w-full h-full object-cover"
                  />
                </div>
              ) : (
                <div className="w-24 h-24 rounded-full overflow-hidden border-2 border-neutral-300 shadow-md shrink-0 mb-1 bg-emerald-50 text-emerald-800 flex items-center justify-center font-bold text-2xl font-mono">
                  {scholar.name.charAt(0)}
                </div>
              )}

              <div className="text-lg font-bold text-neutral-900 leading-snug">
                {scholar.name}
              </div>
              <div className="text-xs font-mono font-semibold text-neutral-700">
                ID: {scholar.studentId}
              </div>
              <div className="flex items-center justify-center gap-1.5 flex-wrap">
                <span className={`text-[10px] font-mono font-bold uppercase py-0.5 px-2.5 rounded-full border ${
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
                <span className="text-[11px] font-semibold text-neutral-700 bg-neutral-100 py-0.5 px-2 rounded-full">
                  {scholar.program || 'OSC Duty'}
                </span>
                <span className="text-[10px] font-mono font-semibold text-neutral-600 bg-neutral-100 py-0.5 px-2 rounded-full border border-neutral-200">
                  Goal: {scholar.targetDutyHours || 50}h
                </span>
              </div>
            </div>

            {/* Footer verification note */}
            <div className="mt-3 pt-2 border-t border-neutral-200 w-full text-[9px] text-neutral-400 font-mono">
              Official QR Access Token • {scholar.id}
            </div>
          </div>

          {/* Action Buttons (Hidden in View Only mode) */}
          {isReadOnly ? (
            <div className="mt-5 w-full px-3.5 py-2.5 rounded-xl bg-purple-950/40 border border-purple-500/35 text-purple-200 text-[11px] font-mono text-center">
              View Only Mode • Credential Inspection Only (Downloads, Printing &amp; Test Scans Disabled)
            </div>
          ) : (
            <>
              <div className="mt-6 w-full grid grid-cols-2 gap-2 text-xs font-mono">
                {/* Primary: Export ID Badge as PNG File */}
                <button
                  type="button"
                  onClick={handleDownloadBadgePNG}
                  disabled={loading || isDownloadingBadge}
                  className="col-span-2 px-3 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center justify-center gap-2 transition-all cursor-pointer shadow-md disabled:opacity-50"
                >
                  <Download className="w-4 h-4" />
                  <span>{isDownloadingBadge ? 'Rendering High-Res Badge...' : 'Export ID Badge as PNG File'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadQR}
                  disabled={loading}
                  className="px-3 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-emerald-400" />
                  Download QR Only
                </button>
                <button
                  type="button"
                  onClick={handleDownloadSVG}
                  disabled={loading}
                  className="px-3 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-teal-400" />
                  Download QR SVG
                </button>
                <button
                  type="button"
                  onClick={handlePrintBadge}
                  className="px-3 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5 text-blue-400" />
                  Print Badge
                </button>
                <button
                  type="button"
                  onClick={handleCopyPayload}
                  className="px-3 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-amber-400" />}
                  {copied ? 'Copied!' : 'Copy Code'}
                </button>
              </div>

              {/* Direct Simulation button */}
              {onSimulateScan && (
                <button
                  type="button"
                  onClick={() => {
                    onSimulateScan(scholar.qrPayload);
                    onClose();
                  }}
                  className={`mt-3 w-full py-2.5 px-4 rounded-xl text-xs font-mono font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                    scholar.archived
                      ? 'bg-amber-600/20 hover:bg-amber-600 text-amber-300 hover:text-white border border-amber-500/30'
                      : 'bg-emerald-600/20 hover:bg-emerald-600 text-emerald-300 hover:text-white border border-emerald-500/30'
                  }`}
                >
                  {scholar.archived ? (
                    <>
                      <AlertTriangle className="w-4 h-4 text-amber-400" />
                      Test Scan Inactive QR (Will Reject - Account Archived)
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      Simulate Instant Scan with this QR
                    </>
                  )}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import { X, Printer, ArrowLeft } from 'lucide-react';
import { Scholar } from '../types';
import { generateQRDataUrl } from '../utils/qrGenerator';

interface BatchPrintBadgesProps {
  scholars: Scholar[];
  onClose: () => void;
}

export const BatchPrintBadges: React.FC<BatchPrintBadgesProps> = ({ scholars, onClose }) => {
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState<boolean>(true);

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

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 bg-neutral-900 overflow-y-auto flex flex-col font-sans">
      {/* Top action toolbar (hidden during print) */}
      <div className="print:hidden sticky top-0 z-10 flex items-center justify-between px-6 py-4 bg-neutral-950/90 border-b border-neutral-800 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg bg-neutral-800 text-neutral-300 hover:text-white transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h2 className="text-sm font-bold text-neutral-100 font-mono tracking-wide uppercase">
              Print All Scholar ID Cards & QR Badges
            </h2>
            <p className="text-xs text-neutral-400 font-mono">
              Ready for physical duty card lanyard badge printing ({scholars.length} scholars)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handlePrint}
            disabled={loading}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-mono font-semibold flex items-center gap-2 transition-colors cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            Print All ({scholars.length} Badges)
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

      {/* Badges Grid View */}
      <div className="flex-1 p-6 flex flex-col items-center">
        {loading ? (
          <div className="py-20 text-center font-mono text-neutral-400 text-sm">
            Rendering high-resolution QR codes for all duty scholars...
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 max-w-6xl w-full">
            {scholars.map((scholar) => (
              <div
                key={scholar.id}
                className="bg-white text-neutral-900 rounded-xl p-4 border border-neutral-300 shadow-md flex flex-col items-center text-center page-break-inside-avoid print:border-neutral-400 print:shadow-none"
              >
                {/* Header */}
                <div className="w-full pb-2 border-b border-neutral-200">
                  <div className="text-[10px] font-extrabold tracking-widest text-emerald-800 uppercase font-mono">
                    OFFICE OF STRATEGIC COMMUNICATIONS
                  </div>
                  <div className="text-xs font-bold text-neutral-800">
                    DUTY SCHOLAR ID
                  </div>
                </div>

                {/* QR Code */}
                <div className="my-3 p-1.5 bg-neutral-50 rounded-lg border border-neutral-200">
                  {qrMap[scholar.id] ? (
                    <img
                      src={qrMap[scholar.id]}
                      alt={`QR code for ${scholar.name}`}
                      className="w-40 h-40 object-contain"
                    />
                  ) : (
                    <div className="w-40 h-40 bg-neutral-200" />
                  )}
                </div>

                {/* Scholar Details */}
                <div className="w-full flex flex-col items-center space-y-1">
                  {scholar.photoUrl ? (
                    <div className="w-10 h-10 rounded-full overflow-hidden border border-emerald-600 mb-0.5">
                      <img src={scholar.photoUrl} alt={scholar.name} className="w-full h-full object-cover" />
                    </div>
                  ) : null}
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

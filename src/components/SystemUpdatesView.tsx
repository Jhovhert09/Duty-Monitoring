import React, { useState, useMemo } from 'react';
import {
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  Filter,
  Layers,
  Search,
  ShieldCheck,
  Sparkles,
  Tag,
  Wrench,
  FileText,
  FileImage,
  Archive,
  RefreshCw,
  Users,
  Check,
  ChevronRight,
  Info,
} from 'lucide-react';

export type UpdateCategory = 'all' | 'feature' | 'bugfix' | 'policy' | 'export';

export interface SystemUpdateItem {
  id: string;
  title: string;
  category: 'feature' | 'bugfix' | 'policy' | 'export';
  date: string;
  version: string;
  summary: string;
  details: string[];
  affectedAreas: string[];
}

export interface SystemRelease {
  version: string;
  date: string;
  releaseTitle: string;
  status: 'current' | 'previous';
  summary: string;
  highlights: string[];
  items: SystemUpdateItem[];
}

const SYSTEM_RELEASES: SystemRelease[] = [
  {
    version: 'v2.4',
    date: 'October 22, 2026',
    releaseTitle: 'Unified Attendance Engine, Badge PNG Export, Account Archiving & Clearance Updates',
    status: 'current',
    summary:
      'Major update resolving duplicate clock in/out shifts, adding bulk and individual PNG badge export, temporary scholar account archiving with immediate QR invalidation, and updated clearance signatories.',
    highlights: [
      'Temporary Hide & Unhide Accounts for flexible roster visibility management',
      '1-Click Export All Shift Breakdowns as individual per-name PDFs (ZIP)',
      'Duplicate attendance prevention on same-day clock in/out',
      'Batch ID badge export to individual PNG files with ZIP download',
      'Temporary scholar account archiving with live QR station invalidation',
      'Clearance block update: Kristoffer John Panem set in bold above Prepared by label',
      'Automatic 12:00 PM – 1:00 PM mandatory lunch hour deduction in duty totals',
      'System Updates & Changelog transparency dashboard on Admin Portal',
    ],
    items: [
      {
        id: 'upd-hide-unhide-accounts',
        title: 'Temporary Hide & Unhide Scholar Accounts',
        category: 'feature',
        date: 'October 25, 2026',
        version: 'v2.4',
        summary:
          'Administrators can now temporarily hide accounts from standard duty views, roster lists, report tables, and print queues without permanently archiving or deleting them, with instant one-click unhiding.',
        details: [
          'Hide/Unhide toggle action (Eye/EyeOff) directly on scholar roster cards with clear confirmation.',
          'Dedicated Hidden filter tab on the Scholar Roster with live count badges.',
          'High-contrast purple [HIDDEN] status badge and alert banner for hidden accounts.',
          'Option in Duty Hours Report to exclude hidden accounts by default, with an instant toggle to reveal them when auditing.',
          'Batch badge printing & PNG export safely exclude hidden accounts from active queues by default.',
          'Camera Scanner Station informs users if a temporarily hidden account attempts to clock in with guidance to unhide in the Admin Portal.',
        ],
        affectedAreas: [
          'Scholar Data Types (/src/types/index.ts)',
          'Scholar Roster Service (/src/services/rosterService.ts)',
          'Duty Scanner Station & Attendance Service (/src/services/attendanceService.ts)',
          'Admin Scholar Roster (/src/components/AdminPortal.tsx)',
          'Duty Hours Summary Report (/src/components/DutyHoursReport.tsx)',
          'Batch ID Badge Print & PNG Export (/src/components/BatchPrintBadges.tsx)',
        ],
      },
      {
        id: 'upd-all-shift-breakdowns-zip',
        title: '1-Click Export All Shift Breakdowns (Per-Name PDFs in ZIP)',
        category: 'export',
        date: 'October 25, 2026',
        version: 'v2.4',
        summary:
          'Export all scholar shift breakdown transcripts in one click. Generates individual official PDF transcripts preserving per-name files (OSC_Duty_Transcript_[StudentID]_[Name].pdf) bundled into a single ZIP archive.',
        details: [
          'Generates individual official clearance shift breakdown PDF transcripts for each scholar in the current period.',
          'Strictly preserves individual per-name file naming format: OSC_Duty_Transcript_[StudentID]_[ScholarName].pdf.',
          'Bundles all generated transcripts into a single downloadable ZIP archive with one click.',
          'Integrated in both the Duty Hours Report top action bar and directly inside the Shift Breakdown table column header.',
          'Includes live packaging progress indicator showing scholar names and percentage completion.',
        ],
        affectedAreas: [
          'PDF Report Service (/src/services/pdfReportService.ts)',
          'Duty Hours Report & Table View (/src/components/DutyHoursReport.tsx)',
        ],
      },
      {
        id: 'upd-dupl-attendance-fix',
        title: 'Unified Attendance Recording & Duplicate Record Prevention',
        category: 'bugfix',
        date: 'October 22, 2026',
        version: 'v2.4',
        summary:
          'Resolved an issue where clocking in and out on the same date generated split duplicate records instead of updating the single shift record.',
        details: [
          'Clock-In now creates an active shift record with timeIn set and timeOut empty.',
          'Clock-Out accurately matches the ongoing open shift for the current date, sets timeOut, and calculates duration on that exact record.',
          'Added automatic deduplication and normalization in standardizeLogDurations so historical or corrupted split records are consolidated cleanly into single rows.',
          'Added a 5-second scan debounce at the camera station to prevent accidental double-tap reads.',
          'Manual Shift Creator now generates a single consolidated completed record directly.',
        ],
        affectedAreas: [
          'Duty Scanner Station (/src/components/ScannerStation.tsx)',
          'Attendance Storage Service (/src/services/attendanceService.ts)',
          'Admin Attendance Logs View (/src/components/AdminPortal.tsx)',
          'PDF Duty Transcript Generator (/src/services/pdfReportService.ts)',
        ],
      },
      {
        id: 'upd-batch-png-export',
        title: 'Batch & Individual ID Badge PNG File Export',
        category: 'export',
        date: 'October 22, 2026',
        version: 'v2.4',
        summary:
          'Export all student ID badges into standalone, high-resolution PNG image files with ZIP archive packaging or individual downloads.',
        details: [
          'High-resolution client-side rendering pipeline via HTML5 Canvas (badgeImageGenerator.ts).',
          'Export All as PNG (ZIP): Bundles every registered scholar badge into an individual PNG file named Badge_[StudentID]_[Name].png inside a single downloadable ZIP archive.',
          'Enlarged Scholar Portrait Photo: Increased photo display from small 40px icon to large, crisp 96px portrait circle (and radius 65 on exported PNGs) for clear visual student identification.',
          'Direct Individual PNG Download: Added instant single-badge PNG export buttons on each scholar row in the Scholar Roster and inside the QR preview modal.',
          'Sequential direct download fallback available when ZIP is not required.',
          'Badges feature high-contrast QR codes, student ID numbers, affiliation badges, and official styling.',
        ],
        affectedAreas: [
          'Badge Image Generator Utility (/src/utils/badgeImageGenerator.ts)',
          'Batch Badge Print & Export (/src/components/BatchPrintBadges.tsx)',
          'Scholar Roster Card View (/src/components/AdminPortal.tsx)',
          'Single Scholar QR Modal (/src/components/ScholarQRModal.tsx)',
        ],
      },
      {
        id: 'upd-archive-accounts',
        title: 'Temporary Scholar Archiving & Instant QR Invalidation',
        category: 'feature',
        date: 'October 22, 2026',
        version: 'v2.4',
        summary:
          'Admins can archive temporary or inactive accounts in the Scholar Roster. Once archived, the QR code is immediately rejected at the scanner station until unarchived.',
        details: [
          'Archive button on Scholar Roster with safe confirmation prompt.',
          'Station scanner instantly checks account active status: if archived, scan is rejected with clear warning ("ACCOUNT ARCHIVED - QR Inactive").',
          'Unarchive button restores the account to Active status immediately.',
          'Reactivated scholars can resume duty scanning immediately using their existing QR badge without reprinting or regenerating codes.',
          'Scholar Roster includes filter tabs (All, Active, Archived) with visual badge indicators.',
        ],
        affectedAreas: [
          'Scholar Roster Service (/src/services/rosterService.ts)',
          'Duty Scanner Station Validation (/src/components/ScannerStation.tsx)',
          'Admin Scholar Roster View (/src/components/AdminPortal.tsx)',
        ],
      },
      {
        id: 'upd-clearance-signatory',
        title: 'Office Lead & "Prepared by" Clearance Signatory Realignment',
        category: 'policy',
        date: 'October 22, 2026',
        version: 'v2.4',
        summary:
          'Updated the formal PDF clearance and duty transcript signatory blocks to strictly follow the Office of Scholar Care standard format.',
        details: [
          'Configured "Prepared by the Students" block with name Kristoffer John Panem rendered in bold centered above the title label.',
          'Configured "Office Lead Clearance Approval" as the primary administrative sign-off block.',
          'Removed Strategic Communications Director signature block per OSC clearance guidelines.',
          'Applied across all PDF exports, printable transcript forms, and duty summary certificates.',
        ],
        affectedAreas: [
          'PDF Duty Transcript Service (/src/services/pdfReportService.ts)',
          'Duty Hours Report Modal (/src/components/DutyHoursReport.tsx)',
        ],
      },
      {
        id: 'upd-lunch-deduction',
        title: 'Automatic 12:00 PM – 1:00 PM Lunch Break Deduction Policy',
        category: 'policy',
        date: 'October 22, 2026',
        version: 'v2.4',
        summary:
          'Integrated automated exclusion of the mandatory 1-hour lunch break (12:00 PM to 1:00 PM) for shifts spanning the noon period.',
        details: [
          'Shifts starting before or at 12:00 PM and ending after 1:00 PM automatically deduct 60 minutes of unpaid lunch duty time.',
          'Both gross duty hours and net duty hours are calculated with transparent breakdown.',
          'Itemized logs and PDF reports explicitly annotate (1h lunch break excluded) on eligible shift dates.',
        ],
        affectedAreas: [
          'Attendance Service Duration Math (/src/services/attendanceService.ts)',
          'Admin Daily Duty Totals Table (/src/components/AdminPortal.tsx)',
          'PDF Duty Transcript Generator (/src/services/pdfReportService.ts)',
        ],
      },
      {
        id: 'upd-changelog-tracker',
        title: 'System Updates & Changelog Transparency Portal',
        category: 'feature',
        date: 'October 22, 2026',
        version: 'v2.4',
        summary:
          'Dedicated updates tracking view within the Admin Portal detailing every release, feature modification, bug fix, policy change, and update date.',
        details: [
          'Chronological release timeline detailing all system enhancements from v1.0 to v2.4.',
          'Filterable by category (Feature, Bug Fix, Policy, Export) and searchable by keyword.',
          'Direct mapping to original administrator requests and system component locations.',
          'System health and build version indicators for administrative audit compliance.',
        ],
        affectedAreas: [
          'Admin Portal Tab Navigation (/src/components/AdminPortal.tsx)',
          'System Updates View Component (/src/components/SystemUpdatesView.tsx)',
        ],
      },
    ],
  },
  {
    version: 'v2.0',
    date: 'October 21, 2026',
    releaseTitle: 'Central Cloud Database Live Sync, Duty Hours Transcript & Role Goals',
    status: 'previous',
    summary:
      'Introduced real-time multi-device synchronization via cloud Firestore, comprehensive official PDF Duty Transcripts with clearance certification, and semester target duty hours.',
    highlights: [
      'Central Cloud Database real-time synchronization across all devices and tablets',
      'Duty Transcript PDF Export with Student Overall Summary and itemized time cards',
      'Configurable semester target duty hours (default 50h, custom 30h/60h)',
      'Scholar, Volunteer, and Dual Role categorization with duty hour tracking',
      'Live On-Duty Radar showing active clocked-in scholars in real time',
    ],
    items: [
      {
        id: 'upd-cloud-sync',
        title: 'Live Multi-Device Cloud Database Synchronization',
        category: 'feature',
        date: 'October 21, 2026',
        version: 'v2.0',
        summary:
          'Integrated Firestore real-time cloud data pipeline syncing attendance scans, scholar updates, and settings across all connected devices.',
        details: [
          'Central cloud synchronization ensures scanner stations and admin consoles are in sync without manual reloading.',
          'Broadcast Test Ping tool added to admin dashboard to verify real-time latency and connectivity.',
          'Device ID tracking distinguishes station tablets from admin workstations.',
        ],
        affectedAreas: [
          'Cloud Sync Service (/src/services/syncService.ts)',
          'Central Firebase Connector (/src/firebase.ts)',
          'Admin Synchronization Banner (/src/components/AdminPortal.tsx)',
        ],
      },
      {
        id: 'upd-duty-transcripts',
        title: 'Official Duty Transcript PDF & CSV Export Engine',
        category: 'export',
        date: 'October 21, 2026',
        version: 'v2.0',
        summary:
          'Generated formal, university-ready duty transcripts containing student summaries, daily logs, and signature clearance certification.',
        details: [
          'Two-tier reporting: Student Overall Duty Summary table followed by Daily Duty Breakdown.',
          'Configured CSV export for external spreadsheet ledger analysis in Excel or Google Sheets.',
          'Accrued duty progress bars showing percentage completion toward semester targets.',
        ],
        affectedAreas: [
          'PDF Report Service (/src/services/pdfReportService.ts)',
          'Duty Hours Report Modal (/src/components/DutyHoursReport.tsx)',
        ],
      },
      {
        id: 'upd-role-goals',
        title: 'Target Duty Hours Configuration & Role Classifications',
        category: 'feature',
        date: 'October 21, 2026',
        version: 'v2.0',
        summary:
          'Added Scholar, Volunteer, and Dual Role classifications with customized semester hour requirements.',
        details: [
          'Target goal hours can be configured globally (e.g. 50h) or individually per student.',
          'Visual progress indicators in both Scholar Roster and Reports views.',
          'Role-based filtering in roster management.',
        ],
        affectedAreas: [
          'Settings Service (/src/services/settingsService.ts)',
          'Duty Goal Modal (/src/components/DutyGoalModal.tsx)',
          'Scholar Form Modal (/src/components/ScholarFormModal.tsx)',
        ],
      },
      {
        id: 'upd-live-radar',
        title: 'Real-Time "Currently On Duty" Radar',
        category: 'feature',
        date: 'October 21, 2026',
        version: 'v2.0',
        summary:
          'Live radar block on the admin dashboard showing all personnel currently clocked in with elapsed duration meters.',
        details: [
          'Live elapsed time counters updating in real time.',
          'One-click admin manual Clock-Out override for forgotten shifts.',
          'Immediate status awareness for duty supervisors.',
        ],
        affectedAreas: [
          'Admin Portal Active Status (/src/components/AdminPortal.tsx)',
          'Attendance State Machine (/src/services/attendanceService.ts)',
        ],
      },
    ],
  },
  {
    version: 'v1.0',
    date: 'October 20, 2026',
    releaseTitle: 'Initial System Deployment: Autonomous QR Scanner & Roster Management',
    status: 'previous',
    summary:
      'Initial release of the Office of Scholar Care (OSC) Attendance & Duty Tracking System with QR camera station and batch badge printing.',
    highlights: [
      'Full-screen autonomous camera QR scanner with automatic rear-camera selection',
      'Dual clock in/out shift state detection with audio sound effects',
      'Offline-first local storage engine preventing data loss on connection drop',
      'Batch 8-up and 4-up printable QR badge sheets for standard letter paper',
      'Administrative authentication portal with manual log override controls',
    ],
    items: [
      {
        id: 'upd-qr-station',
        title: 'Autonomous Camera QR Attendance Scanner Station',
        category: 'feature',
        date: 'October 20, 2026',
        version: 'v1.0',
        summary:
          'High-speed camera QR scanner interface designed for standalone tablet kiosks at the OSC duty desk.',
        details: [
          'Instant QR decoding via modern browser video stream with fallback camera switching.',
          'Responsive audio tones: distinct pleasant chimes for Clock-In and Clock-Out.',
          'Modal overlay showing student photo, ID, duty role, and recorded timestamp.',
        ],
        affectedAreas: [
          'Scanner Station (/src/components/ScannerStation.tsx)',
          'Audio Feedback Chimes (/src/utils/audioChimes.ts)',
        ],
      },
      {
        id: 'upd-offline-storage',
        title: 'Offline-First Local Storage Engine',
        category: 'feature',
        date: 'October 20, 2026',
        version: 'v1.0',
        summary:
          'Local persistent storage caching ensuring zero duty data is lost during network or power drops.',
        details: [
          'All scan events and student registrations commit immediately to local browser storage.',
          'Seamless fallback operation when network drops.',
        ],
        affectedAreas: [
          'Attendance Service (/src/services/attendanceService.ts)',
          'Roster Service (/src/services/rosterService.ts)',
        ],
      },
      {
        id: 'upd-batch-print',
        title: 'Batch QR Badge Printing Engine (8-Up & 4-Up)',
        category: 'export',
        date: 'October 20, 2026',
        version: 'v1.0',
        summary:
          'Built-in batch badge layout generator formatted for standard 8.5x11 inch cardstock paper.',
        details: [
          '8-up compact ID cards or 4-up lanyard-sized passes with cutting guidelines.',
          'Includes student photo, official OSC branding, student number, and high-contrast QR code.',
        ],
        affectedAreas: [
          'Batch Print Badges (/src/components/BatchPrintBadges.tsx)',
        ],
      },
    ],
  },
];

interface SystemUpdatesViewProps {
  onNavigateToTab?: (tab: 'logs' | 'scholars' | 'reports') => void;
}

export const SystemUpdatesView: React.FC<SystemUpdatesViewProps> = ({ onNavigateToTab }) => {
  const [selectedCategory, setSelectedCategory] = useState<UpdateCategory>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [expandedItemId, setExpandedItemId] = useState<string | null>(null);

  // Flattened and filtered items
  const filteredReleases = useMemo(() => {
    return SYSTEM_RELEASES.map((release) => {
      const filteredItems = release.items.filter((item) => {
        // Category filter
        if (selectedCategory !== 'all' && item.category !== selectedCategory) {
          return false;
        }
        // Search filter
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          const matchTitle = item.title.toLowerCase().includes(q);
          const matchSummary = item.summary.toLowerCase().includes(q);
          const matchDetails = item.details.some((d) => d.toLowerCase().includes(q));
          const matchDate = item.date.toLowerCase().includes(q);
          const matchArea = item.affectedAreas.some((a) => a.toLowerCase().includes(q));
          return matchTitle || matchSummary || matchDetails || matchDate || matchArea;
        }
        return true;
      });

      return {
        ...release,
        items: filteredItems,
      };
    }).filter((release) => release.items.length > 0 || !searchQuery.trim());
  }, [selectedCategory, searchQuery]);

  // Statistics
  const totalUpdatesCount = useMemo(() => {
    return SYSTEM_RELEASES.reduce((acc, r) => acc + r.items.length, 0);
  }, []);

  const getCategoryLabel = (category: SystemUpdateItem['category']) => {
    switch (category) {
      case 'feature':
        return 'Feature';
      case 'bugfix':
        return 'Bug Fix';
      case 'policy':
        return 'Policy / Clearance';
      case 'export':
        return 'Data & Export';
      default:
        return 'Update';
    }
  };

  const getCategoryColor = (category: SystemUpdateItem['category']) => {
    switch (category) {
      case 'feature':
        return 'text-emerald-400 bg-emerald-950/40 border-emerald-800/60';
      case 'bugfix':
        return 'text-amber-400 bg-amber-950/40 border-amber-800/60';
      case 'policy':
        return 'text-purple-400 bg-purple-950/40 border-purple-800/60';
      case 'export':
        return 'text-blue-400 bg-blue-950/40 border-blue-800/60';
      default:
        return 'text-neutral-400 bg-neutral-900 border-neutral-800';
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner / System Metadata Header */}
      <div className="p-6 rounded-2xl bg-neutral-900 border border-neutral-800 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-neutral-400 font-mono">
              <span className="text-emerald-400 font-semibold">OSC Duty Scholar System</span>
              <span aria-hidden="true">·</span>
              <span>System Release Tracker</span>
              <span aria-hidden="true">·</span>
              <span className="text-neutral-300 font-medium">Production Environment</span>
            </div>
            <h2 className="text-xl md:text-2xl font-bold text-white tracking-tight mt-1">
              System Updates &amp; Applied Changelog
            </h2>
            <p className="text-sm text-neutral-400 mt-1 max-w-3xl">
              Complete historical record of updates, functional enhancements, policy revisions, and bug fixes applied to
              the OSC Duty Scholar Attendance &amp; ID Tracking System, with exact update dates.
            </p>
          </div>

          {/* Quick Version Badge Card */}
          <div className="p-3.5 rounded-xl bg-neutral-950 border border-neutral-800 shrink-0 flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="text-xs font-mono">
              <div className="text-neutral-400 text-[11px]">Current System Version</div>
              <div className="text-base font-bold text-white">v2.4 (Latest)</div>
              <div className="text-emerald-400 text-[11px]">Updated October 22, 2026</div>
            </div>
          </div>
        </div>

        {/* Filter and Search Bar */}
        <div className="pt-4 border-t border-neutral-800/80 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          {/* Category Filter Controls */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                selectedCategory === 'all'
                  ? 'bg-neutral-800 text-white shadow-sm'
                  : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800/40'
              }`}
            >
              All Updates ({totalUpdatesCount})
            </button>
            <button
              type="button"
              onClick={() => setSelectedCategory('bugfix')}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                selectedCategory === 'bugfix'
                  ? 'bg-amber-950/60 text-amber-300 border border-amber-800/60'
                  : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800/40'
              }`}
            >
              Bug Fixes
            </button>
            <button
              type="button"
              onClick={() => setSelectedCategory('feature')}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                selectedCategory === 'feature'
                  ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-800/60'
                  : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800/40'
              }`}
            >
              Features
            </button>
            <button
              type="button"
              onClick={() => setSelectedCategory('export')}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                selectedCategory === 'export'
                  ? 'bg-blue-950/60 text-blue-300 border border-blue-800/60'
                  : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800/40'
              }`}
            >
              Export &amp; Badges
            </button>
            <button
              type="button"
              onClick={() => setSelectedCategory('policy')}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                selectedCategory === 'policy'
                  ? 'bg-purple-950/60 text-purple-300 border border-purple-800/60'
                  : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800/40'
              }`}
            >
              Policy &amp; Clearance
            </button>
          </div>

          {/* Search Box */}
          <div className="relative min-w-[240px] md:w-72">
            <Search className="w-3.5 h-3.5 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search updates (e.g. duplicate, PNG, lunch)..."
              className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-neutral-950 border border-neutral-800 text-xs font-mono text-neutral-200 placeholder-neutral-500 focus:outline-none focus:border-emerald-500 transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-neutral-300 text-xs font-mono cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Releases Timeline */}
      <div className="space-y-8">
        {filteredReleases.map((release) => (
          <section key={release.version} className="space-y-4">
            {/* Release Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-neutral-800 gap-2">
              <div className="flex items-center gap-3">
                <span className="text-base font-bold font-mono text-white bg-neutral-800 px-2.5 py-1 rounded-md border border-neutral-700">
                  {release.version}
                </span>
                <div className="flex items-center gap-2 text-xs text-neutral-400 font-mono">
                  <Calendar className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-neutral-200 font-semibold">{release.date}</span>
                  {release.status === 'current' && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-emerald-400 font-medium">Current Live Build</span>
                    </>
                  )}
                </div>
              </div>

              <div className="text-xs text-neutral-500 font-mono">
                {release.items.length} {release.items.length === 1 ? 'applied item' : 'applied items'}
              </div>
            </div>

            {/* Release Overview Banner */}
            <div className="p-4 rounded-xl bg-neutral-900/60 border border-neutral-800/80">
              <h3 className="text-sm font-semibold text-neutral-200">{release.releaseTitle}</h3>
              <p className="text-xs text-neutral-400 mt-1 leading-relaxed">{release.summary}</p>
              
              {/* Release Highlights */}
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-3 border-t border-neutral-800/60">
                {release.highlights.map((highlight, idx) => (
                  <div key={idx} className="flex items-start gap-2 text-xs text-neutral-300">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                    <span>{highlight}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Individual Update Cards */}
            <div className="grid grid-cols-1 gap-3.5">
              {release.items.map((item) => {
                const isExpanded = expandedItemId === item.id;
                return (
                  <div
                    key={item.id}
                    className="p-4 rounded-xl bg-neutral-900 border border-neutral-800 hover:border-neutral-700 transition-colors"
                  >
                    <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                      <div className="space-y-1.5 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-mono font-medium border ${getCategoryColor(
                              item.category
                            )}`}
                          >
                            {getCategoryLabel(item.category)}
                          </span>

                          <h4 className="text-sm font-bold text-neutral-100">{item.title}</h4>

                          <div className="flex items-center gap-1.5 text-[11px] text-neutral-500 font-mono ml-auto md:ml-0">
                            <span>Updated on</span>
                            <span className="text-neutral-300 font-semibold">{item.date}</span>
                            <span aria-hidden="true">·</span>
                            <span>{item.version}</span>
                          </div>
                        </div>

                        <p className="text-xs text-neutral-300 leading-relaxed pt-0.5">{item.summary}</p>
                      </div>

                      {/* Expand / Details Toggle */}
                      <button
                        type="button"
                        onClick={() => setExpandedItemId(isExpanded ? null : item.id)}
                        className="px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white text-xs font-mono font-medium flex items-center gap-1.5 transition-colors cursor-pointer self-start shrink-0"
                      >
                        <span>{isExpanded ? 'Hide Details' : 'View Impact & Specs'}</span>
                        <ChevronRight
                          className={`w-3.5 h-3.5 transition-transform ${isExpanded ? 'rotate-90' : ''}`}
                        />
                      </button>
                    </div>

                    {/* Detailed Implementation Breakdown (collapsible) */}
                    {isExpanded && (
                      <div className="mt-4 pt-3.5 border-t border-neutral-800/80 space-y-3.5 text-xs">
                        <div>
                          <div className="font-semibold text-neutral-300 font-mono text-[11px] uppercase tracking-wider mb-1.5">
                            Detailed Changes Applied:
                          </div>
                          <ul className="space-y-1.5 pl-1">
                            {item.details.map((detail, idx) => (
                              <li key={idx} className="flex items-start gap-2 text-neutral-300 leading-relaxed">
                                <span className="text-emerald-400 font-bold shrink-0">›</span>
                                <span>{detail}</span>
                              </li>
                            ))}
                          </ul>
                        </div>

                        <div>
                          <div className="font-semibold text-neutral-400 font-mono text-[11px] uppercase tracking-wider mb-1.5">
                            Affected System Components:
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {item.affectedAreas.map((area, idx) => (
                              <span
                                key={idx}
                                className="px-2 py-0.5 rounded bg-neutral-950 border border-neutral-800 text-neutral-400 font-mono text-[11px]"
                              >
                                {area}
                              </span>
                            ))}
                          </div>
                        </div>

                        {/* Contextual navigation link if relevant */}
                        {onNavigateToTab && (
                          <div className="pt-2 flex items-center gap-2">
                            {item.category === 'bugfix' && (
                              <button
                                type="button"
                                onClick={() => onNavigateToTab('logs')}
                                className="text-xs text-emerald-400 hover:text-emerald-300 font-mono underline cursor-pointer"
                              >
                                Go to Attendance Logs to review records →
                              </button>
                            )}
                            {(item.category === 'export' || item.id === 'upd-archive-accounts') && (
                              <button
                                type="button"
                                onClick={() => onNavigateToTab('scholars')}
                                className="text-xs text-blue-400 hover:text-blue-300 font-mono underline cursor-pointer"
                              >
                                Go to Scholar Roster to view Badges &amp; Archiving →
                              </button>
                            )}
                            {item.category === 'policy' && (
                              <button
                                type="button"
                                onClick={() => onNavigateToTab('reports')}
                                className="text-xs text-purple-400 hover:text-purple-300 font-mono underline cursor-pointer"
                              >
                                Go to Duty Reports to review Clearance PDF →
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        ))}

        {filteredReleases.length === 0 && (
          <div className="p-8 text-center rounded-2xl bg-neutral-900 border border-neutral-800">
            <Info className="w-8 h-8 text-neutral-500 mx-auto mb-2" />
            <h3 className="text-base font-bold text-white">No updates matched your criteria</h3>
            <p className="text-xs text-neutral-400 mt-1 max-w-sm mx-auto">
              Try selecting &ldquo;All Updates&rdquo; or clearing your search term &ldquo;{searchQuery}&rdquo;.
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('all');
                setSearchQuery('');
              }}
              className="mt-3 px-3.5 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-mono cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
        )}
      </div>

      {/* System Integrity & Operational Verification Footer */}
      <div className="p-4 rounded-xl bg-neutral-950 border border-neutral-800/80 text-xs font-mono text-neutral-400 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-400" />
          <span>All updates from October 20, 2026 to October 22, 2026 are active in production.</span>
        </div>
        <div className="text-neutral-500 text-[11px]">
          OSC Duty Station &amp; Management Engine · Build ID bef53089
        </div>
      </div>
    </div>
  );
};

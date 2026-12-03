import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  setDoc,
} from 'firebase/firestore';
import {
  cleanObjectForFirestore,
  db,
  isFirestoreQuotaError,
  isFirestoreQuotaExceeded,
  markFirestoreQuotaExceeded,
} from '../firebase';
import { SystemRelease, SystemUpdateItem } from '../types';

const COLLECTION_NAME = 'system_updates';
const LOCAL_STORAGE_KEY = 'osc_system_updates_cache_v1';
const DISMISSED_BUILTINS_KEY = 'osc_dismissed_builtin_updates_v1';
const BUILTIN_REV_KEY = 'osc_system_updates_builtin_rev';
const CURRENT_BUILTIN_REV = 18;
const DEPRECATED_BUILTIN_IDS = new Set([
  'upd-direct-nfc-card-registry',
  'upd-nfc-reader-timekeeping',
]);

export const INITIAL_SYSTEM_ITEMS: SystemUpdateItem[] = [
  {
    id: 'upd-qr-scan-attendance-sync-fix',
    title: 'QR Scan Attendance Log Sync & Archive Isolation Fix',
    category: 'bugfix',
    date: 'December 2, 2026',
    version: 'v3.0',
    summary:
      'Fixed an issue where scanned QR codes could fail to appear in Attendance Logs due to Firestore snapshot race overwrites, active/archived log merging, stale scanner closures, and UTC date filter drift.',
    details: [
      'Pending Mutation Guard & Retry Queue: Freshly scanned QR Time In / Time Out records are protected against incoming Firestore onSnapshot overwrites until server-confirmed, with automatic retry and instant cross-tab synchronization.',
      'Active vs. Archived Log Isolation: Separated active and archived records during shift standardization so archived logs on the same day can never absorb or hide new QR scans, and consolidated shifts persist cleanly before duplicate cleanup.',
      'Scanner Camera Ref Synchronization: Fixed stale closures in the live QR camera callback, file upload cleanup, and error recovery timeouts.',
      'Local Timezone Date Filtering: Standardized Yesterday and Past 7 Days filter boundaries to use local calendar dates instead of UTC.',
    ],
    affectedAreas: [
      'Attendance Service (/src/services/attendanceService.ts)',
      'QR Scanner Station (/src/components/ScannerStation.tsx)',
      'Admin Portal Logs View (/src/components/AdminPortal.tsx)',
    ],
  },
  {
    id: 'upd-superadmin-exported-shifts-counter',
    title: 'Superadmin Total Exported Shifts Tracker (From Start + Archived DTR Baseline)',
    category: 'feature',
    date: 'December 2, 2026',
    version: 'v3.0',
    summary:
      'Added a persistent Cloud Firestore ledger tracking every shift exported across PDF, CSV, ZIP, DTR, Archived Repository, and Attendance Logs from the start, automatically initialized from historical Archived DTR records.',
    details: [
      'Historical Archived DTR Baseline: Automatically populates previous DTR export records from existing Archived Duty Hours batches so cumulative shift totals reflect prior archived terms from the start, with on-demand Sync Archived DTRs support.',
      'Cumulative Shift Counter From Start: Tracks exact exported shift counts across Duty Hours Summaries, Individual/Bulk DTR PDFs & ZIPs, Attendance Logs, Archived DTRs, and DTR Templates in an immutable append-only Cloud Firestore ledger.',
      'Superadmin-Only Visibility: Accessible exclusively to the Master Admin from the Cloud Sync bar, More Tools menu, Duty Hours Report header, and Admin Audit Logs, showing breakdowns between Superadmin and Delegated Access Account exports.',
      'Exportable Audit Ledger: Includes search, format/role filters, and a Superadmin-only Export Ledger CSV option for institutional reporting.',
    ],
    affectedAreas: [
      'Export Statistics Service & Schema (/src/services/exportStatsService.ts, /src/types/index.ts)',
      'Superadmin Exported Shifts Modal (/src/components/ExportedShiftsModal.tsx)',
      'Reports, Portals & Audit Views (/src/components/AdminPortal.tsx, /src/components/DutyHoursReport.tsx, /src/components/AdminLogsView.tsx, /src/components/ArchivedHoursRepositoryModal.tsx, /src/components/DTRTestTemplateModal.tsx)',
      'Firestore Blueprint & Security Rules (/firebase-blueprint.json, /firestore.rules)',
    ],
  },
  {
    id: 'upd-isolated-access-accounts',
    title: 'Scoped Account Access Credentials (Logs, Duty Hours Export & Add Scholar)',
    category: 'feature',
    date: 'December 2, 2026',
    version: 'v3.0',
    summary:
      'Master Administrators can create, manage, enable/disable, reset passwords for, and delete separate Account Access Credentials without affecting Master Admin login credentials. Delegated access accounts are scoped to Attendance Logs, Exporting Total Duty Hours, and adding new Scholar Roster entries (with deletion protected).',
    details: [
      'Strict Least-Privilege Scope: Account Access Credentials can view/filter/export Attendance Logs, view/export Total Duty Hours (PDF, ZIP, CSV, Print), and add new Scholar Roster entries + view/print QR badges, while deleting or altering existing scholars, Visual Analytics, Admin Logs, System Settings, Goal Adjustments, and Archiving/Resets remain Master Admin only.',
      'Complete Credential & Session Isolation: Access accounts are stored in an independent Cloud Firestore collection with unique 128-bit salts and salted SHA-256 hashes, leaving Master Admin credentials completely untouched.',
      'Per-Account Rate-Limit & Real-Time Revocation: Failed sign-in lockouts track per account, confidential PII stays locked to Masked for delegated sessions, and disabled accounts are signed out automatically.',
    ],
    affectedAreas: [
      'Auth & Credential Service (/src/services/adminAuthService.ts)',
      'Admin Portal & Duty Hours Report (/src/components/AdminPortal.tsx, /src/components/DutyHoursReport.tsx)',
      'Access Credentials & Security Modals (/src/components/AdminCredentialsModal.tsx, /src/components/SystemSettingsModal.tsx)',
      'Firestore Blueprint & Security Rules (/firebase-blueprint.json, /firestore.rules)',
    ],
  },
  {
    id: 'upd-early-clockin-8am-start',
    title: '8:00 AM Official Duty Start for Early Clock-Ins (< 8:00 AM)',
    category: 'policy',
    date: 'December 2, 2026',
    version: 'v3.0',
    summary:
      'Enforced and surfaced the official 8:00 AM duty start rule across all calculations, logs, reports, and PDF/DTR exports: when a scholar clocks in earlier than 8:00 AM, duty duration starts counting at 8:00 AM until Time Out; clock-ins at 8:00 AM or later count from actual Time In.',
    details: [
      'Early Clock-In Anchoring (< 8:00 AM Only): Shifts with Time In earlier than 8:00 AM automatically compute duration from 08:00 AM to Time Out (still excluding 12:00 PM – 1:00 PM lunch), while shifts starting at or after 8:00 AM count from their exact Time In.',
      'Pre-8:00 AM & DTR Recalculation Fix: Fixed edge cases in DTR PDF export and log standardization so shifts ending before 8:00 AM consistently show 0m instead of stale durations, and synced Time Out manual entries with existing Time In logs.',
      'Transparent Indicators Across Views & PDFs: Added "Counted from 8:00 AM" badges in Attendance Logs, Daily Totals, On-Duty Banner, Scanner Station Sidebar, Duty Hours Breakdown, Archived Repository, and DTR/Audit PDF remarks.',
    ],
    affectedAreas: [
      'Attendance Calculation Service (/src/services/attendanceService.ts)',
      'Admin Portal, Scanner Station, Reports & Modals (/src/components/AdminPortal.tsx, /src/components/ScannerStation.tsx, /src/components/DutyHoursReport.tsx, /src/components/ManualLogModal.tsx, /src/components/ArchivedHoursRepositoryModal.tsx)',
      'PDF & DTR Exports (/src/services/pdfReportService.ts)',
    ],
  },
  {
    id: 'upd-system-rename-osc-monitoring',
    title: 'System Rebranded to "OSC Duty Attendance Monitoring"',
    category: 'general',
    date: 'December 1, 2026',
    version: 'v3.0',
    summary:
      'Updated the official system name across the browser title, Scanner Station header, Admin Portal header & login screen, System Settings, System Updates, and exported PDF report headers to "OSC Duty Attendance Monitoring".',
    details: [
      'Unified Display Branding: Updated page title, kiosk header, admin login/dashboard headers, and System Updates banner to "OSC Duty Attendance Monitoring".',
      'Automatic Settings Migration: Seamlessly upgrades legacy default station titles in local cache and Firestore settings to "OSC Duty Attendance Monitoring".',
      'PDF Report Headers: Synchronized report headers with "OSC DUTY ATTENDANCE MONITORING".',
    ],
    affectedAreas: [
      'HTML Metadata & Settings Service (/index.html, /src/services/settingsService.ts)',
      'Kiosk & Admin Portal Headers (/src/components/ScannerStation.tsx, /src/components/AdminPortal.tsx)',
      'System Settings, Updates & PDF Reports (/src/components/SystemSettingsModal.tsx, /src/components/SystemUpdatesView.tsx, /src/services/pdfReportService.ts)',
    ],
  },
  {
    id: 'upd-scholar-delete-fix',
    title: 'Scholar Account Permanent Deletion Confirmation & Cloud Cleanup Fix',
    category: 'bugfix',
    date: 'November 30, 2026',
    version: 'v3.0',
    summary:
      'Fixed permanent scholar account deletion in the Scholar Roster so clicking Delete opens a confirmation modal, deletes matching Firestore documents reliably, records an audit entry, and prevents deleted accounts from reappearing.',
    details: [
      'Confirmation Modal Wired Up: Clicking Delete on any Scholar Card or Roster Table row now opens a dedicated confirmation modal displaying the student details before permanently removing the account.',
      'Cloud & Local Sync Cleanup: deleteScholar now removes both mapped Firestore document IDs and matching id-field records, clears stale default fallbacks, and preserves intentional empty rosters.',
      'Audit & Filter Cleanup: Records SCHOLAR_DELETED in Admin Logs, displays confirmation feedback, and resets active scholar filters if the deleted student was selected.',
    ],
    affectedAreas: [
      'Admin Portal Roster (/src/components/AdminPortal.tsx)',
      'Roster Service (/src/services/rosterService.ts)',
    ],
  },
  {
    id: 'upd-balanced-stat-cards',
    title: 'Balanced Attendance Stat Cards & Synchronized Live On-Duty Metrics',
    category: 'bugfix',
    date: 'November 22, 2026',
    version: 'v3.0',
    summary:
      'Synchronized Currently on Duty, Total Records, Active / Completed counts, and Duty Hours Rendered so all summary cards remain balanced and strictly exclude archived logs and inactive accounts.',
    details: [
      'Archived Log & Account Exclusion: getScholarLogsToday and getScholarsCurrentlyOnDuty now strictly ignore archived logs and archived, hidden, or inactive roster accounts.',
      'Filter-Synchronized On-Duty Count: The Currently on Duty card and live clocked-in banner now match active scholar, role, semester, and search filters.',
      'Mutually Exclusive Shift Counts: Active and Completed shift counts are strictly partitioned so Active + Completed always equals Total Records.',
    ],
    affectedAreas: [
      'Admin Portal Metrics (/src/components/AdminPortal.tsx)',
      'Attendance Service (/src/services/attendanceService.ts)',
    ],
  },
  {
    id: 'upd-semester-filter-sort',
    title: 'Semester Filtering & Chronological Sorting Across Reports, Logs & Roster',
    category: 'feature',
    date: 'November 18, 2026',
    version: 'v3.0',
    summary:
      'Added dedicated Semester filters and chronological Semester sorting (Newest/Oldest First) across Duty Hours Reports, Attendance Logs, Scholar Roster, and Archived Repository.',
    details: [
      'Duty Hours Report: Filter duty hours and exports by Academic Year & Semester and sort by Semester (Newest or Oldest First), with active semester pills shown per student.',
      'Attendance Logs: Filter clock-in/out logs by Semester and sort chronologically by Semester, Date, or Name.',
      'Scholar Roster: Filter by assigned shift semester and arrange students with a 1-click "By Semester" toggle alongside Alphabetical and ID Number sorting.',
      'Archived Repository: Filter and sort historical semester rollover transcripts by Academic Year & Term.',
    ],
    affectedAreas: [
      'Duty Hours Report (/src/components/DutyHoursReport.tsx)',
      'Admin Portal Logs & Roster (/src/components/AdminPortal.tsx)',
      'Archived Hours Repository (/src/components/ArchivedHoursRepositoryModal.tsx)',
      'Attendance & Settings Services (/src/services/attendanceService.ts, /src/services/settingsService.ts)',
    ],
  },
  {
    id: 'upd-compact-recorded-dtr-export',
    title: 'Compact Single-Page DTR Export (Recorded Duty Days Only Across Months)',
    category: 'export',
    date: 'November 18, 2026',
    version: 'v3.0',
    summary:
      'Exported student DTRs now include only dates that have actual recorded duty sessions and consolidate multi-month duty records onto a single compact sheet to eliminate blank calendar rows and unnecessary extra pages.',
    details: [
      'Recorded-Days-Only Filtering: Empty days without duty logs are omitted on exported student DTRs and archived transcripts so shifts are displayed cleanly back-to-back.',
      'Multi-Month Single-Page Consolidation: Shifts spanning two or more months (e.g., October and November) combine chronologically with clear Date labels ("Oct 28", "Nov 05") and a Period header onto one compact Portrait A4 page whenever space permits.',
      'Preserved Blank Printable Form: The Blank Printable Form option in DTR Test Templates keeps the full 1–31 calendar grid for manual paper sign-offs, plus an optional Compact toggle for Test Previews.',
    ],
    affectedAreas: [
      'PDF Report Service (/src/services/pdfReportService.ts)',
      'DTR Test Template Modal (/src/components/DTRTestTemplateModal.tsx)',
    ],
  },
  {
    id: 'upd-realtime-updates-today',
    title: 'Real-Time System Updates Sync & Today’s Live Changelog Feed',
    category: 'feature',
    date: 'November 17, 2026',
    version: 'v3.0',
    summary:
      'Upgraded System Updates with instant Cloud Firestore live listeners, automatic synchronization of new system features, a "Today" live filter, and automatic real-time logging when policies, duty goals, or Academic Years change.',
    details: [
      'Live "Updates Today" Filter & TODAY Badge: Highlights all system features and configuration updates applied today with exact timestamps.',
      'Real-Time Cloud Firestore Sync: Changes published or automatically triggered across any admin workstation appear instantaneously on all connected devices.',
      'Automatic Built-In Feature Sync: Newly deployed platform capabilities automatically merge into System Updates without manual cache clearing.',
      'Auto-Tracked Policy & Rollover Updates: Saving system settings, duty goals, or performing roster-wide Academic Year rollovers records live changelog entries for today.',
    ],
    affectedAreas: [
      'Updates Service (/src/services/updatesService.ts)',
      'System Updates View (/src/components/SystemUpdatesView.tsx)',
      'Update Form Modal (/src/components/UpdateFormModal.tsx)',
      'Admin Portal Navigation Badge (/src/components/AdminPortal.tsx)',
    ],
  },
  {
    id: 'upd-manual-academic-year',
    title: 'Manual Academic Year & Term Configuration for New Shifts',
    category: 'feature',
    date: 'November 17, 2026',
    version: 'v3.0',
    summary:
      'Administrators can now manually set, customize, or step the Academic Year and Term/Semester when rolling over completed shifts, registering students, or updating system defaults.',
    details: [
      'Manual Academic Year Field & Year Steppers: Directly type any Academic Year (e.g., 2026-2027, 2027-2028) or bump -1/+1 academic year cleanly.',
      'Flexible Term Selection: Quick-select 1st Semester, 2nd Semester, Summer Term, 3rd Term, or enter custom term labels.',
      'Integrated across Archive/Reset/Semester Rollover Modal, Scholar Registration/Edit Modal, Duty Goal Modal, and System Settings.',
      'Custom Academic Year + Semester combinations are automatically saved to Cloud Firestore presets for quick reuse.',
    ],
    affectedAreas: [
      'Academic Year & Semester Input (/src/components/AcademicYearSemesterInput.tsx)',
      'Archive, Reset & Rollover Modal (/src/components/ResetArchivedHoursModal.tsx)',
      'Scholar Registration Modal (/src/components/ScholarFormModal.tsx)',
      'Duty Goal & System Settings (/src/components/SystemSettingsModal.tsx)',
      'Settings Service (/src/services/settingsService.ts)',
    ],
  },
  {
    id: 'upd-dtr-role-intern-support',
    title: 'Role-Tagged DTR Header & Full Intern Classification Support',
    category: 'feature',
    date: 'November 17, 2026',
    version: 'v3.0',
    summary:
      'Appended the student classification (SCHOLAR, VOLUNTEER, INTERN, or SCHOLAR & VOLUNTEER) dynamically to the Daily Time Record (DTR) PDF heading and added full Intern role support across the entire system.',
    details: [
      'Dynamic DTR Heading: Exported student DTRs and Test DTR templates now display DAILY TIME RECORD (DTR) - SCHOLAR / VOLUNTEER / INTERN / SCHOLAR & VOLUNTEER with responsive sizing.',
      'Added Intern as an official AffiliationType alongside Scholar, Volunteer, and Both.',
      'Configurable Intern Target Goal Hours in Duty Goal Settings and System Settings.',
      'Added Intern role filters, roster counters, amber neon card styling, and role badges across Attendance Logs, Duty Reports, Archived Repository, Visual Analytics, Scanner Station, and QR Badges.',
    ],
    affectedAreas: [
      'PDF Report Service (/src/services/pdfReportService.ts)',
      'DTR Test Template Modal (/src/components/DTRTestTemplateModal.tsx)',
      'Data Types & Settings (/src/types/index.ts, /src/services/settingsService.ts)',
      'Admin Portal & Reports (/src/components/AdminPortal.tsx, /src/components/DutyHoursReport.tsx)',
    ],
  },
  {
    id: 'upd-pre-export-verification',
    title: 'Pre-Export Verification Modal, Unified DTR Layout & Clean Footer',
    category: 'export',
    date: 'November 17, 2026',
    version: 'v3.0',
    summary:
      'Unified Student Exported DTRs with the official Test DTR Portrait A4 layout and added a required Pre-Export Verification modal capturing Exporter Name, Office, and Time Exported.',
    details: [
      'Consistent Portrait A4 DTR Layout: Both Student Exported DTRs (individual, archived, and bulk ZIP) and Test DTR Templates share the identical PU logo header, watermark overlay, 31-day grid, 8:00 AM normalization, 12PM–1PM lunch exclusion, and CSC Form 48 certification.',
      'Pre-Export Verification Prompt: Requires Exported By (Name), Office/Department, and Time Exported prior to downloading any PDF or CSV report, and records attribution in Admin Audit Logs.',
      'Clean Streamlined Header & Footer: Removed the green "DTR FORM NO. 48" badge, removed bottom-left form description text, and placed borderless attribution ("Exported By | Office | Time Exported") cleanly along the bottom footer.',
    ],
    affectedAreas: [
      'Export Details Verification Modal (/src/components/ExportDetailsModal.tsx)',
      'PDF Report Service (/src/services/pdfReportService.ts)',
      'Duty Hours & Archived Repository Exports (/src/components/DutyHoursReport.tsx, /src/components/ArchivedHoursRepositoryModal.tsx)',
    ],
  },
  {
    id: 'upd-shift-semester-tracking',
    title: 'Per-Student Shift Semester Tracking & Post-Archive Rollover',
    category: 'feature',
    date: 'November 17, 2026',
    version: 'v2.9',
    summary:
      'Enabled admins to set and track which semester each student shift belongs to and immediately assign a new semester after shifts are accomplished or archived.',
    details: [
      'Added dutySemester tracking on student profiles and automatic semester tagging on QR scans and manual attendance logs.',
      'Added dedicated "Set New Semester" workflow in Archive/Reset/Rollover Modal working even when active hours are at 0h after archiving.',
      'Added "Set New Semester ->" shortcuts directly on scholar roster cards and inside the Archived Hours Repository.',
      'Preserved past semester labels inside archived duty batches for accurate historical transcripts.',
    ],
    affectedAreas: [
      'Roster & Attendance Services (/src/services/rosterService.ts, /src/services/attendanceService.ts)',
      'Rollover & Archive Repository Modals (/src/components/ResetArchivedHoursModal.tsx, /src/components/ArchivedHoursRepositoryModal.tsx)',
      'Admin Portal Roster & Logs (/src/components/AdminPortal.tsx)',
    ],
  },
  {
    id: 'upd-browser-zoom-clean-nav',
    title: 'Browser-Zoom Responsive UI & Streamlined Navigation Bar',
    category: 'general',
    date: 'November 17, 2026',
    version: 'v2.9',
    summary:
      'Enhanced system-wide responsiveness across browser zoom percentages (50%–200%+) and streamlined the top navigation bar with a clean Tools dropdown.',
    details: [
      'Fluid Zoom-Adaptive Scaling: Dynamic CSS variables and responsive utility containers adapt spacing, typography, modal heights, and table layouts smoothly at any zoom level.',
      'Clean Primary Navigation: Retained Attendance Logs, Duty Hours Report, Visual Analytics, Scholar Roster, and Admin Logs as primary tabs while organizing System Updates, Settings, Duty Goal, Rollover, Exports, and Neon toggles inside a clean More Tools dropdown.',
    ],
    affectedAreas: [
      'Global Zoom-Responsive Styling (/src/index.css)',
      'Admin Portal Navigation & Toolbars (/src/components/AdminPortal.tsx)',
      'Duty Hours Report & Modals (/src/components/DutyHoursReport.tsx)',
    ],
  },
  {
    id: 'upd-duty-hours-archive-reset',
    title: 'Archive or Reset Duty Hours for New Semester Rollovers',
    category: 'feature',
    date: 'November 8, 2026',
    version: 'v2.8',
    summary:
      'Added comprehensive capability to archive or reset existing duty hours to start a fresh duty hours cycle at 0h for all scholars or individual students, with safe semester archiving, 1-click restore, and audit logging.',
    details: [
      'Per-Person Archive Control: Archive duty hours individually per student or across all registered scholars in one click.',
      'Archived Duty Hours Repository: View all archived duty hours per person with first start date of duty, last/most recent date of duty, total archived hours, and shift counts.',
      'Itemized Shift Transcripts: Inspect all individual archived shifts and download official clearance transcript PDFs for past semesters.',
      'One-Click Restore: Easily restore previously archived duty hours back into active duty calculations if archived by mistake.',
      'Accessible across Admin Portal: Quick action in the top toolbar, dedicated action button on Duty Hours Report, inside the scholar shift breakdown modal, and on individual scholar roster cards.',
      'Active vs Archived View Toggle: Instantly toggle "Include Archived" in reports to view combined active + archived records or current semester baseline.',
      'Security Confirmation & Audit Logging: Guarded with strict typing confirmation phrase and automatically recorded to Admin Security Audit Logs with device telemetry and location.',
    ],
    affectedAreas: [
      'Attendance Service (/src/services/attendanceService.ts)',
      'Archive & Reset Duty Hours Modal (/src/components/ResetArchivedHoursModal.tsx)',
      'Duty Hours Report (/src/components/DutyHoursReport.tsx)',
      'Admin Portal Top Bar & Scholar Cards (/src/components/AdminPortal.tsx)',
      'Admin Audit Log Service (/src/services/adminLogService.ts)',
      'Firestore Security Rules & Schema (/firebase-blueprint.json)',
    ],
  },
  {
    id: 'upd-dynamic-system',
    title: 'Dynamic System Architecture & Real-Time Configurator',
    category: 'feature',
    date: 'October 26, 2026',
    version: 'v2.5',
    summary:
      'Transformed the platform into a fully dynamic management system. Admins can customize signatories, clearance titles, lunch policies, programs, shifts, and publish live changelog updates directly from the portal.',
    details: [
      'Dynamic System Updates: Real-time creation, editing, and deletion of release notes stored in Cloud Firestore.',
      'Dynamic Signatories: Customize clearance approval lead (Kristoffer John Panem), supervisor names, and titles dynamically on PDF reports.',
      'Dynamic Policy Engine: Toggleable mandatory lunch deduction with custom start/end hour windows.',
      'Dynamic Academic Catalog: Add, remove, and manage degree programs, units, and duty shifts.',
      'Live multi-device broadcast with instant Firestore listener propagation.',
    ],
    affectedAreas: [
      'System Settings Service (/src/services/settingsService.ts)',
      'Dynamic Updates Service (/src/services/updatesService.ts)',
      'Admin Portal Settings Tab (/src/components/AdminPortal.tsx)',
      'PDF Report Service (/src/services/pdfReportService.ts)',
      'Scholar Registration Modal (/src/components/ScholarFormModal.tsx)',
    ],
  },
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
      'Unarchive capability instantly restores student attendance access.',
      'Dedicated filter tabs (Active, Archived, All) with live count badges.',
    ],
    affectedAreas: [
      'Scholar Roster Service (/src/services/rosterService.ts)',
      'Duty Scanner Station (/src/components/ScannerStation.tsx)',
      'Scholar Roster Admin View (/src/components/AdminPortal.tsx)',
    ],
  },
  {
    id: 'upd-clearance-signatories',
    title: 'Official Clearance Block: Kristoffer John Panem Signatory',
    category: 'policy',
    date: 'October 22, 2026',
    version: 'v2.4',
    summary:
      'Updated the clearance signature block in official PDF duty transcripts to feature Kristoffer John Panem in bold above the Prepared by attestation line.',
    details: [
      'Left signature block: Student Name in bold above PREPARED BY (STUDENT).',
      'Right clearance block: Kristoffer John Panem in bold above OFFICE LEAD CLEARANCE APPROVAL.',
      'Added formal certification statement and official letterhead attestation.',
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
      'Chronological release timeline detailing all system enhancements from v1.0 through the latest release.',
      'Filterable by category (Feature, Bug Fix, Policy, Export) and searchable by keyword.',
      'Direct mapping to original administrator requests and system component locations.',
      'System health and build version indicators for administrative audit compliance.',
    ],
    affectedAreas: [
      'Admin Portal Tab Navigation (/src/components/AdminPortal.tsx)',
      'System Updates View Component (/src/components/SystemUpdatesView.tsx)',
    ],
  },
  {
    id: 'upd-cloud-sync',
    title: 'Central Cloud Database Live Multi-Device Synchronization',
    category: 'feature',
    date: 'October 21, 2026',
    version: 'v2.0',
    summary:
      'Migrated data layer to Google Cloud Firestore with real-time listeners across all duty stations, tablets, and supervisor portals.',
    details: [
      'Cross-device presence heartbeat and broadcast ping tool in the Admin Portal.',
      'Immediate snapshot listeners on scholars and attendance logs.',
      'Automatic offline caching fallback when Internet connection fluctuates.',
    ],
    affectedAreas: [
      'Firebase Configuration (/src/firebase.ts)',
      'Sync Service (/src/services/syncService.ts)',
      'Admin Portal Top Banner (/src/components/AdminPortal.tsx)',
    ],
  },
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
];

export function formatCurrentSystemDate(): string {
  return new Date().toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export function isUpdateDateToday(dateStr?: string): boolean {
  if (!dateStr) return false;
  const parsed = Date.parse(dateStr);
  if (Number.isNaN(parsed)) {
    return dateStr.trim().toLowerCase() === formatCurrentSystemDate().toLowerCase();
  }
  const d = new Date(parsed);
  const now = new Date();
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}

export function formatShortSystemDate(dateStr?: string): string {
  if (!dateStr) {
    return new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }
  const parsed = Date.parse(dateStr);
  if (!Number.isNaN(parsed)) {
    return new Date(parsed).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }
  return dateStr;
}

const BUILTIN_INDEX_MAP = new Map<string, number>(
  INITIAL_SYSTEM_ITEMS.map((item, idx) => [item.id, idx])
);
const BUILTIN_ITEM_MAP = new Map<string, SystemUpdateItem>(
  INITIAL_SYSTEM_ITEMS.map((item) => [item.id, item])
);

function parseVersionNumber(ver?: string): number {
  return parseFloat((ver || '0').replace(/[^0-9.]/g, '')) || 0;
}

function sortSystemUpdates(items: SystemUpdateItem[]): SystemUpdateItem[] {
  return [...items].sort((a, b) => {
    const dateA = Date.parse(a.date || '');
    const dateB = Date.parse(b.date || '');
    const validA = Number.isNaN(dateA) ? 0 : dateA;
    const validB = Number.isNaN(dateB) ? 0 : dateB;
    if (validB !== validA) return validB - validA;

    const verDiff = parseVersionNumber(b.version) - parseVersionNumber(a.version);
    if (verDiff !== 0) return verDiff;

    const tsA = Date.parse(a.updatedAt || a.createdAt || '');
    const tsB = Date.parse(b.updatedAt || b.createdAt || '');
    const validTsA = Number.isNaN(tsA) ? 0 : tsA;
    const validTsB = Number.isNaN(tsB) ? 0 : tsB;
    if (validTsB !== validTsA) return validTsB - validTsA;

    const idxA = BUILTIN_INDEX_MAP.get(a.id) ?? Number.MAX_SAFE_INTEGER;
    const idxB = BUILTIN_INDEX_MAP.get(b.id) ?? Number.MAX_SAFE_INTEGER;
    return idxA - idxB;
  });
}

class UpdatesService {
  private items: SystemUpdateItem[] = [];
  private lastSyncedAt: string = new Date().toISOString();
  private listeners: ((releases: SystemRelease[], items: SystemUpdateItem[]) => void)[] = [];
  private unsubscribeFirestore: (() => void) | null = null;

  constructor() {
    this.loadFromCache();
    this.initFirestoreListener();
  }

  private getDismissedBuiltInIds(): Set<string> {
    if (typeof window === 'undefined') return new Set();
    try {
      const raw = localStorage.getItem(DISMISSED_BUILTINS_KEY);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) return new Set(arr);
      }
    } catch {
      // ignore
    }
    return new Set();
  }

  private markBuiltInDismissed(id: string) {
    if (typeof window === 'undefined' || !BUILTIN_INDEX_MAP.has(id)) return;
    try {
      const set = this.getDismissedBuiltInIds();
      set.add(id);
      localStorage.setItem(DISMISSED_BUILTINS_KEY, JSON.stringify(Array.from(set)));
    } catch {
      // ignore
    }
  }

  private shouldUpgradeBuiltInDefinitions(): boolean {
    if (typeof window === 'undefined') return false;
    try {
      const storedRev = parseInt(localStorage.getItem(BUILTIN_REV_KEY) || '0', 10);
      return storedRev < CURRENT_BUILTIN_REV;
    } catch {
      return false;
    }
  }

  private markBuiltInRevSynced() {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(BUILTIN_REV_KEY, String(CURRENT_BUILTIN_REV));
    } catch {
      // ignore
    }
  }

  private mergeWithBuiltIns(
    existingItems: SystemUpdateItem[],
    refreshUneditedBuiltIns: boolean
  ): {
    merged: SystemUpdateItem[];
    itemsToSyncToCloud: SystemUpdateItem[];
  } {
    const dismissed = this.getDismissedBuiltInIds();
    const itemsToSyncToCloud: SystemUpdateItem[] = [];
    const seenIds = new Set<string>();

    const updatedExisting = existingItems
      .filter((item) => !DEPRECATED_BUILTIN_IDS.has(item.id))
      .map((item) => {
        seenIds.add(item.id);
      const latestBuiltIn = BUILTIN_ITEM_MAP.get(item.id);
      if (
        refreshUneditedBuiltIns &&
        latestBuiltIn &&
        !item.updatedAt &&
        (item.date !== latestBuiltIn.date ||
          item.version !== latestBuiltIn.version ||
          item.summary !== latestBuiltIn.summary)
      ) {
        itemsToSyncToCloud.push(latestBuiltIn);
        return latestBuiltIn;
      }
      return item;
    });

    const missingBuiltIns = INITIAL_SYSTEM_ITEMS.filter(
      (b) => !seenIds.has(b.id) && !dismissed.has(b.id)
    );
    itemsToSyncToCloud.push(...missingBuiltIns);

    const merged = sortSystemUpdates([...updatedExisting, ...missingBuiltIns]);
    return { merged, itemsToSyncToCloud };
  }

  private loadFromCache() {
    if (typeof window === 'undefined') return;
    try {
      const refreshBuiltIns = this.shouldUpgradeBuiltInDefinitions();
      const cached = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const { merged } = this.mergeWithBuiltIns(parsed, refreshBuiltIns);
          this.items = merged;
          this.saveToCache(this.items);
          return;
        }
      }
      this.items = sortSystemUpdates([...INITIAL_SYSTEM_ITEMS]);
    } catch (e) {
      console.warn('Failed to load system updates from local cache:', e);
      this.items = sortSystemUpdates([...INITIAL_SYSTEM_ITEMS]);
    }
  }

  private saveToCache(data: SystemUpdateItem[]) {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(data));
    } catch (e) {
      console.warn('Failed to save system updates to cache:', e);
    }
  }

  private initFirestoreListener() {
    if (typeof window === 'undefined') return;
    try {
      const colRef = collection(db, COLLECTION_NAME);
      this.unsubscribeFirestore = onSnapshot(
        colRef,
        (snapshot) => {
          this.lastSyncedAt = new Date().toISOString();
          if (!snapshot.empty) {
            const cloudItems: SystemUpdateItem[] = [];
            snapshot.forEach((docSnap) => {
              const data = docSnap.data() as SystemUpdateItem;
              cloudItems.push({
                ...data,
                id: docSnap.id,
              });
            });
            const deprecatedCloudIds = cloudItems
              .filter((item) => DEPRECATED_BUILTIN_IDS.has(item.id))
              .map((item) => item.id);
            deprecatedCloudIds.forEach((depId) => {
              deleteDoc(doc(db, COLLECTION_NAME, depId)).catch(() => {});
            });
            const refreshBuiltIns = this.shouldUpgradeBuiltInDefinitions();
            const { merged, itemsToSyncToCloud } = this.mergeWithBuiltIns(
              cloudItems,
              refreshBuiltIns
            );
            this.items = merged;
            this.saveToCache(this.items);
            this.notify();

            if (itemsToSyncToCloud.length > 0 && !isFirestoreQuotaExceeded()) {
              this.syncBuiltInItemsToFirestore(itemsToSyncToCloud)
                .then(() => {
                  if (refreshBuiltIns) this.markBuiltInRevSynced();
                })
                .catch((err) => console.warn('Auto-sync new system updates deferred:', err));
            } else if (refreshBuiltIns) {
              this.markBuiltInRevSynced();
            }
          } else if (!isFirestoreQuotaExceeded()) {
            this.syncBuiltInItemsToFirestore(INITIAL_SYSTEM_ITEMS)
              .then(() => this.markBuiltInRevSynced())
              .catch((err) => console.warn('Updates seed deferred:', err));
          }
        },
        (err) => {
          if (isFirestoreQuotaError(err)) {
            markFirestoreQuotaExceeded();
          }
          console.warn('Firestore updates listener failed, continuing with cache:', err);
        }
      );
    } catch (err) {
      console.warn('Error setting up system updates listener:', err);
    }
  }

  private async syncBuiltInItemsToFirestore(itemsToSync: SystemUpdateItem[]): Promise<void> {
    if (isFirestoreQuotaExceeded()) return;
    for (const item of itemsToSync) {
      if (isFirestoreQuotaExceeded()) break;
      try {
        const docRef = doc(db, COLLECTION_NAME, item.id);
        const clean = cleanObjectForFirestore(item);
        await setDoc(docRef, clean, { merge: true });
      } catch (e) {
        if (isFirestoreQuotaError(e)) {
          markFirestoreQuotaExceeded();
          break;
        }
        console.warn('Failed to sync update item:', item.id, e);
      }
    }
  }

  private notify() {
    const releases = this.getReleases();
    this.listeners.forEach((listener) => {
      try {
        listener(releases, [...this.items]);
      } catch (e) {
        console.error('Error in updates listener:', e);
      }
    });
  }

  public getItems(): SystemUpdateItem[] {
    return [...this.items];
  }

  public getTodayCount(): number {
    return this.items.filter((i) => isUpdateDateToday(i.date)).length;
  }

  public getLastSyncedAt(): string {
    return this.lastSyncedAt;
  }

  public getLatestVersion(): string {
    const releases = this.getReleases();
    return releases[0]?.version || 'v3.0';
  }

  public getLatestBuildBadge(): { version: string; date: string; shortDate: string; todayCount: number } {
    const releases = this.getReleases();
    const latest = releases[0];
    const version = latest?.version || 'v3.0';
    const date = latest?.date || formatCurrentSystemDate();
    return {
      version,
      date,
      shortDate: formatShortSystemDate(date),
      todayCount: this.getTodayCount(),
    };
  }

  public getReleases(): SystemRelease[] {
    const sortedItems = sortSystemUpdates(this.items);
    const versionMap: Record<string, SystemUpdateItem[]> = {};
    for (const item of sortedItems) {
      const ver = item.version || 'v3.0';
      if (!versionMap[ver]) versionMap[ver] = [];
      versionMap[ver].push(item);
    }

    const versions = Object.keys(versionMap).sort((a, b) => {
      const numDiff = parseVersionNumber(b) - parseVersionNumber(a);
      if (numDiff !== 0) return numDiff;
      const dateA = Date.parse(versionMap[a][0]?.date || '') || 0;
      const dateB = Date.parse(versionMap[b][0]?.date || '') || 0;
      return dateB - dateA;
    });

    return versions.map((ver, idx) => {
      const items = versionMap[ver];
      const latestItem = items[0];
      const isCurrent = idx === 0;

      let title = latestItem?.title || `System Update ${ver}`;
      if (ver === 'v3.0') {
        title = 'Real-Time Today Updates, Manual Academic Year Rollovers, Role-Tagged DTRs & Intern Support';
      } else if (ver === 'v2.9') {
        title = 'Shift Semester Tracking, Zoom-Responsive UI & Streamlined Portal Navigation';
      } else if (ver === 'v2.8') {
        title = 'Archive & Reset Duty Hours Repository, Semester Rollovers & 1-Click Restore';
      } else if (ver === 'v2.5') {
        title = 'Dynamic System Architecture, Custom Signatories & Real-Time Configurator';
      } else if (ver === 'v2.4') {
        title = 'Unified Attendance Engine, Badge PNG Export, Account Archiving & Clearance Updates';
      } else if (ver === 'v2.0') {
        title = 'Central Cloud Database Live Sync, Duty Hours Transcript & Role Goals';
      } else if (ver === 'v1.0') {
        title = 'Initial System Deployment: Autonomous QR Scanner & Roster Management';
      }

      return {
        version: ver,
        date: latestItem?.date || formatCurrentSystemDate(),
        releaseTitle: title,
        status: isCurrent ? 'current' : 'previous',
        summary: latestItem?.summary || `Release package ${ver}`,
        highlights: items.slice(0, 7).map((i) => i.title),
        items,
      };
    });
  }

  public async addUpdate(
    itemData: Omit<SystemUpdateItem, 'id' | 'createdAt'>
  ): Promise<SystemUpdateItem> {
    const id = `upd-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const resolvedDate = itemData.date?.trim() || formatCurrentSystemDate();
    const newItem: SystemUpdateItem = {
      ...itemData,
      date: resolvedDate,
      version: itemData.version?.trim() || this.getLatestVersion(),
      id,
      createdAt: new Date().toISOString(),
    };

    this.items = sortSystemUpdates([newItem, ...this.items]);
    this.lastSyncedAt = new Date().toISOString();
    this.saveToCache(this.items);
    this.notify();

    try {
      const docRef = doc(db, COLLECTION_NAME, id);
      const clean = cleanObjectForFirestore(newItem);
      await setDoc(docRef, clean);
    } catch (err) {
      console.warn('Failed to write update to Firestore:', err);
    }

    return newItem;
  }

  /**
   * Automatically records a live system configuration, goal, or Academic Year update dated Today
   * so System Updates stays synchronized in real time across connected stations.
   */
  public async recordLiveSystemChange(params: {
    title: string;
    category?: SystemUpdateItem['category'];
    summary: string;
    details?: string[];
    affectedAreas?: string[];
    author?: string;
  }): Promise<SystemUpdateItem> {
    return this.addUpdate({
      title: params.title,
      category: params.category || 'policy',
      date: formatCurrentSystemDate(),
      version: this.getLatestVersion(),
      summary: params.summary,
      details: params.details && params.details.length > 0 ? params.details : [params.summary],
      affectedAreas:
        params.affectedAreas && params.affectedAreas.length > 0
          ? params.affectedAreas
          : ['Live System Configuration'],
      author: params.author || 'Admin',
    });
  }

  public async updateItem(
    id: string,
    updates: Partial<SystemUpdateItem>
  ): Promise<SystemUpdateItem> {
    const idx = this.items.findIndex((i) => i.id === id);
    if (idx === -1) throw new Error('Update item not found');

    const updatedItem: SystemUpdateItem = {
      ...this.items[idx],
      ...updates,
      date: updates.date?.trim() || this.items[idx].date || formatCurrentSystemDate(),
      updatedAt: new Date().toISOString(),
    };

    const nextItems = [...this.items];
    nextItems[idx] = updatedItem;
    this.items = sortSystemUpdates(nextItems);
    this.lastSyncedAt = new Date().toISOString();
    this.saveToCache(this.items);
    this.notify();

    try {
      const docRef = doc(db, COLLECTION_NAME, id);
      const clean = cleanObjectForFirestore(updatedItem);
      await setDoc(docRef, clean, { merge: true });
    } catch (err) {
      console.warn('Failed to update item in Firestore:', err);
    }

    return updatedItem;
  }

  public async deleteItem(id: string): Promise<void> {
    this.markBuiltInDismissed(id);
    this.items = this.items.filter((i) => i.id !== id);
    this.lastSyncedAt = new Date().toISOString();
    this.saveToCache(this.items);
    this.notify();

    try {
      const docRef = doc(db, COLLECTION_NAME, id);
      await deleteDoc(docRef);
    } catch (err) {
      console.warn('Failed to delete update from Firestore:', err);
    }
  }

  public subscribe(
    listener: (releases: SystemRelease[], items: SystemUpdateItem[]) => void
  ): () => void {
    this.listeners.push(listener);
    listener(this.getReleases(), [...this.items]);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }
}

export const updatesService = new UpdatesService();

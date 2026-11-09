import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { cleanObjectForFirestore, db } from '../firebase';
import { SystemRelease, SystemUpdateItem, UpdateCategory } from '../types';

const COLLECTION_NAME = 'system_updates';
const LOCAL_STORAGE_KEY = 'osc_system_updates_cache_v1';

export const INITIAL_SYSTEM_ITEMS: SystemUpdateItem[] = [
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
      'Chronological release timeline detailing all system enhancements from v1.0 to v2.5.',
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

class UpdatesService {
  private items: SystemUpdateItem[] = [];
  private listeners: ((releases: SystemRelease[], items: SystemUpdateItem[]) => void)[] = [];
  private unsubscribeFirestore: (() => void) | null = null;

  constructor() {
    this.loadFromCache();
    this.initFirestoreListener();
  }

  private loadFromCache() {
    if (typeof window === 'undefined') return;
    try {
      const cached = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          this.items = parsed;
          return;
        }
      }
      this.items = [...INITIAL_SYSTEM_ITEMS];
    } catch (e) {
      console.warn('Failed to load system updates from local cache:', e);
      this.items = [...INITIAL_SYSTEM_ITEMS];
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
          if (!snapshot.empty) {
            const cloudItems: SystemUpdateItem[] = [];
            snapshot.forEach((docSnap) => {
              const data = docSnap.data() as SystemUpdateItem;
              cloudItems.push({
                ...data,
                id: docSnap.id,
              });
            });
            this.items = cloudItems.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
            this.saveToCache(this.items);
            this.notify();
          } else {
            // Seed initial records to Firestore
            this.seedInitialItems().catch((err) => console.warn('Updates seed deferred:', err));
          }
        },
        (err) => {
          console.warn('Firestore updates listener failed, continuing with cache:', err);
        }
      );
    } catch (err) {
      console.warn('Error setting up system updates listener:', err);
    }
  }

  private async seedInitialItems(): Promise<void> {
    for (const item of INITIAL_SYSTEM_ITEMS) {
      try {
        const docRef = doc(db, COLLECTION_NAME, item.id);
        const clean = cleanObjectForFirestore(item);
        await setDoc(docRef, clean, { merge: true });
      } catch (e) {
        console.warn('Failed to seed update item:', item.id, e);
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

  public getReleases(): SystemRelease[] {
    // Group items by version
    const versionMap: Record<string, SystemUpdateItem[]> = {};
    for (const item of this.items) {
      const ver = item.version || 'v2.5';
      if (!versionMap[ver]) versionMap[ver] = [];
      versionMap[ver].push(item);
    }

    const versions = Object.keys(versionMap).sort((a, b) => {
      // Sort desc by version number
      const numA = parseFloat(a.replace(/[^0-9.]/g, '')) || 0;
      const numB = parseFloat(b.replace(/[^0-9.]/g, '')) || 0;
      return numB - numA;
    });

    return versions.map((ver, idx) => {
      const items = versionMap[ver];
      const latestItem = items[0];
      const isCurrent = idx === 0;

      let title = `System Update ${ver}`;
      if (ver === 'v2.5') {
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
        date: latestItem?.date || 'October 26, 2026',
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
    const newItem: SystemUpdateItem = {
      ...itemData,
      id,
      createdAt: new Date().toISOString(),
    };

    this.items = [newItem, ...this.items];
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

  public async updateItem(
    id: string,
    updates: Partial<SystemUpdateItem>
  ): Promise<SystemUpdateItem> {
    const idx = this.items.findIndex((i) => i.id === id);
    if (idx === -1) throw new Error('Update item not found');

    const updatedItem: SystemUpdateItem = {
      ...this.items[idx],
      ...updates,
      updatedAt: new Date().toISOString(),
    };

    this.items[idx] = updatedItem;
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
    this.items = this.items.filter((i) => i.id !== id);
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

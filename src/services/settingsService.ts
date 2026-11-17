import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { cleanObjectForFirestore, db } from '../firebase';
import {
  AffiliationType,
  DutyGoalSettings,
  LunchBreakPolicy,
  SystemOrganizationConfig,
  SystemSignatories,
} from '../types';

const COLLECTION_NAME = 'system_settings';
const DOC_ID = 'duty_config';
const LOCAL_STORAGE_KEY = 'osc_duty_settings_cache_v2';

export const DEFAULT_SIGNATORIES: SystemSignatories = {
  preparerLabel: 'PREPARED BY (STUDENT)',
  supervisorName: 'OSC Duty Scholar Attendance Supervisor',
  supervisorTitle: 'PREPARED & VERIFIED BY:',
  officeLeadName: 'Kristoffer John Panem',
  officeLeadTitle: 'OFFICE LEAD CLEARANCE APPROVAL',
  officeDepartmentName: 'Office of Strategic Communications',
};

export const DEFAULT_LUNCH_POLICY: LunchBreakPolicy = {
  enabled: true,
  startTime: '12:00 PM',
  endTime: '01:00 PM',
  deductMinutes: 60,
};

export const DEFAULT_ORG_CONFIG: SystemOrganizationConfig = {
  institutionName: 'Office of Scholar Care (OSC)',
  officeName: 'Office of Strategic Communications',
  officeCode: 'OSC',
  dutyStationTitle: 'OSC Duty Scholar Attendance Station',
};

export const DEFAULT_PROGRAMS: string[] = [
  'BS Development Communication',
  'BA Communication Arts',
  'BA Journalism',
  'BS Computer Science',
  'BS Information Technology',
  'BFA Visual Communication',
  'BA Multimedia Arts',
  'BS Business Administration',
  'BA Public Administration',
];

export const DEFAULT_SHIFTS: string[] = [
  'Morning Shift (08:00 - 12:00)',
  'Afternoon Shift (13:00 - 17:00)',
  'Evening Shift (17:00 - 20:00)',
  'Flexible / Special Duty',
];

export const DEFAULT_UNITS: string[] = [
  'Media Production',
  'Press & Editorial',
  'Social Media & Digital Assets',
  'Public Information & Front Desk',
  'Broadcast & Livestream Tech',
  'Duty Operations Desk',
];

export const DEFAULT_SEMESTERS: string[] = [
  'AY 2026-2027 1st Semester',
  'AY 2026-2027 2nd Semester',
  'AY 2026-2027 Summer Term',
  'AY 2027-2028 1st Semester',
  'AY 2027-2028 2nd Semester',
  'AY 2027-2028 Summer Term',
];

/**
 * Intelligently suggests the next academic shift semester given the current semester string.
 * Examples:
 * - "AY 2026-2027 1st Semester" -> "AY 2026-2027 2nd Semester"
 * - "AY 2026-2027 2nd Semester" -> "AY 2026-2027 Summer Term"
 * - "AY 2026-2027 Summer Term"  -> "AY 2027-2028 1st Semester"
 */
export function suggestNextSemester(current?: string): string {
  const base = (current || 'AY 2026-2027 1st Semester').trim();
  const ayMatch = base.match(/(\d{4})\s*-\s*(\d{4})/);
  const startYear = ayMatch ? parseInt(ayMatch[1], 10) : 2026;
  const endYear = ayMatch ? parseInt(ayMatch[2], 10) : startYear + 1;

  if (/1st\s*sem/i.test(base) || /first\s*sem/i.test(base)) {
    return `AY ${startYear}-${endYear} 2nd Semester`;
  }
  if (/2nd\s*sem/i.test(base) || /second\s*sem/i.test(base)) {
    return `AY ${startYear}-${endYear} Summer Term`;
  }
  if (/summer|midyear/i.test(base)) {
    return `AY ${startYear + 1}-${endYear + 1} 1st Semester`;
  }
  if (/3rd\s*term|third\s*term/i.test(base)) {
    return `AY ${startYear + 1}-${endYear + 1} 1st Term`;
  }

  return `AY ${startYear}-${endYear} 2nd Semester`;
}

export const DEFAULT_DUTY_SETTINGS: DutyGoalSettings = {
  defaultGoalHours: 50,
  scholarGoalHours: 50,
  volunteerGoalHours: 30,
  bothGoalHours: 60,
  semesterTitle: 'AY 2026-2027 1st Semester',
  signatories: DEFAULT_SIGNATORIES,
  lunchPolicy: DEFAULT_LUNCH_POLICY,
  orgConfig: DEFAULT_ORG_CONFIG,
  availablePrograms: DEFAULT_PROGRAMS,
  availableShifts: DEFAULT_SHIFTS,
  availableUnits: DEFAULT_UNITS,
  availableSemesters: DEFAULT_SEMESTERS,
  updatedAt: new Date().toISOString(),
  updatedBy: 'System Default',
};

class SettingsService {
  private settings: DutyGoalSettings = DEFAULT_DUTY_SETTINGS;
  private listeners: ((settings: DutyGoalSettings) => void)[] = [];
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
        this.settings = { ...DEFAULT_DUTY_SETTINGS, ...parsed };
      }
    } catch (e) {
      console.warn('Failed to load duty settings from local cache:', e);
    }
  }

  private saveToCache(data: DutyGoalSettings) {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(data));
    } catch (e) {
      console.warn('Failed to save duty settings to local cache:', e);
    }
  }

  private initFirestoreListener() {
    if (typeof window === 'undefined') return;
    try {
      const docRef = doc(db, COLLECTION_NAME, DOC_ID);
      this.unsubscribeFirestore = onSnapshot(
        docRef,
        (snap) => {
          if (snap.exists()) {
            const data = snap.data() as Partial<DutyGoalSettings>;
            this.settings = {
              ...DEFAULT_DUTY_SETTINGS,
              ...data,
            };
            this.saveToCache(this.settings);
            this.notify();
          } else {
            // Seed initial duty goal settings to Firestore if not yet set
            this.saveSettingsToFirestore(DEFAULT_DUTY_SETTINGS).catch((err) =>
              console.warn('Initial settings sync deferred:', err)
            );
          }
        },
        (err) => {
          console.warn('Duty settings Firestore listener failed, using local cache:', err);
        }
      );
    } catch (err) {
      console.warn('Error setting up settings Firestore listener:', err);
    }
  }

  private notify() {
    this.listeners.forEach((listener) => {
      try {
        listener(this.settings);
      } catch (e) {
        console.error('Error notifying settings listener:', e);
      }
    });
  }

  public getSettings(): DutyGoalSettings {
    return {
      ...DEFAULT_DUTY_SETTINGS,
      ...this.settings,
      signatories: {
        ...DEFAULT_SIGNATORIES,
        ...(this.settings.signatories || {}),
      },
      lunchPolicy: {
        ...DEFAULT_LUNCH_POLICY,
        ...(this.settings.lunchPolicy || {}),
      },
      orgConfig: {
        ...DEFAULT_ORG_CONFIG,
        ...(this.settings.orgConfig || {}),
      },
      availablePrograms: this.settings.availablePrograms || DEFAULT_PROGRAMS,
      availableShifts: this.settings.availableShifts || DEFAULT_SHIFTS,
      availableUnits: this.settings.availableUnits || DEFAULT_UNITS,
      availableSemesters: this.settings.availableSemesters || DEFAULT_SEMESTERS,
    };
  }

  public getSignatories(): SystemSignatories {
    return {
      ...DEFAULT_SIGNATORIES,
      ...(this.settings.signatories || {}),
    };
  }

  public getLunchPolicy(): LunchBreakPolicy {
    return {
      ...DEFAULT_LUNCH_POLICY,
      ...(this.settings.lunchPolicy || {}),
    };
  }

  public getOrgConfig(): SystemOrganizationConfig {
    return {
      ...DEFAULT_ORG_CONFIG,
      ...(this.settings.orgConfig || {}),
    };
  }

  public getPrograms(): string[] {
    return this.settings.availablePrograms && this.settings.availablePrograms.length > 0
      ? this.settings.availablePrograms
      : DEFAULT_PROGRAMS;
  }

  public getShifts(): string[] {
    return this.settings.availableShifts && this.settings.availableShifts.length > 0
      ? this.settings.availableShifts
      : DEFAULT_SHIFTS;
  }

  public getUnits(): string[] {
    return this.settings.availableUnits && this.settings.availableUnits.length > 0
      ? this.settings.availableUnits
      : DEFAULT_UNITS;
  }

  public getSemesters(): string[] {
    const merged = new Set<string>();
    if (this.settings.semesterTitle?.trim()) {
      merged.add(this.settings.semesterTitle.trim());
    }
    (this.settings.availableSemesters || []).forEach((s) => {
      if (s?.trim()) merged.add(s.trim());
    });
    DEFAULT_SEMESTERS.forEach((s) => merged.add(s));
    return Array.from(merged);
  }

  public getGoalForAffiliation(affiliation?: AffiliationType, scholarCustomGoal?: number): number {
    if (scholarCustomGoal && scholarCustomGoal > 0) {
      return scholarCustomGoal;
    }
    const aff = affiliation || 'Scholar';
    if (aff === 'Volunteer') {
      return this.settings.volunteerGoalHours || 30;
    }
    if (aff === 'Both') {
      return this.settings.bothGoalHours || 60;
    }
    return this.settings.scholarGoalHours || this.settings.defaultGoalHours || 50;
  }

  public async updateSettings(updates: Partial<DutyGoalSettings>, updatedBy = 'Admin'): Promise<DutyGoalSettings> {
    const updated: DutyGoalSettings = {
      ...this.settings,
      ...updates,
      updatedAt: new Date().toISOString(),
      updatedBy,
    };

    this.settings = updated;
    this.saveToCache(updated);
    this.notify();

    await this.saveSettingsToFirestore(updated);
    return updated;
  }

  private async saveSettingsToFirestore(data: DutyGoalSettings): Promise<void> {
    try {
      const docRef = doc(db, COLLECTION_NAME, DOC_ID);
      const cleanData = cleanObjectForFirestore(data);
      await setDoc(docRef, cleanData, { merge: true });
    } catch (err) {
      console.warn('Could not write duty settings to Firestore:', err);
    }
  }

  public subscribe(listener: (settings: DutyGoalSettings) => void): () => void {
    this.listeners.push(listener);
    listener(this.settings);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }
}

export const settingsService = new SettingsService();

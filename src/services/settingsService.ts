import { doc, getDoc, setDoc } from 'firebase/firestore';
import { cleanObjectForFirestore, db, isQuotaExceededError } from '../firebase';
import {
  AffiliationType,
  DutyGoalSettings,
  LunchBreakPolicy,
  SystemOrganizationConfig,
  SystemSignatories,
} from '../types';
import { adminAuthService } from './adminAuthService';
import { syncService } from './syncService';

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
  dutyStationTitle: 'OSC Duty Attendance Monitoring',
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

export const DEFAULT_TERM_OPTIONS: string[] = [
  '1st Semester',
  '2nd Semester',
  'Summer Term',
  '3rd Term',
];

/**
 * Extracts Academic Year (e.g. "2026-2027") and Term (e.g. "1st Semester") from a semester string.
 */
export function parseSemesterParts(semester?: string): { academicYear: string; term: string } {
  const raw = (semester || 'AY 2026-2027 1st Semester').trim();
  const rangeMatch = raw.match(/(?:AY\s*)?(\d{4}\s*-\s*\d{4})/i);
  if (rangeMatch) {
    const academicYear = rangeMatch[1].replace(/\s+/g, '');
    const remainder = raw.replace(rangeMatch[0], '').trim();
    return {
      academicYear,
      term: remainder || '1st Semester',
    };
  }
  const singleYearMatch = raw.match(/(?:AY\s*)?(\d{4})/i);
  if (singleYearMatch) {
    const startY = parseInt(singleYearMatch[1], 10);
    const academicYear = `${startY}-${startY + 1}`;
    const remainder = raw.replace(singleYearMatch[0], '').trim();
    return {
      academicYear,
      term: remainder || '1st Semester',
    };
  }
  return {
    academicYear: '2026-2027',
    term: raw || '1st Semester',
  };
}

/**
 * Combines a manually entered Academic Year (e.g. "2027-2028") and Term (e.g. "1st Semester")
 * into the canonical shift semester label ("AY 2027-2028 1st Semester").
 */
export function composeSemesterString(academicYear: string, term: string): string {
  const cleanAY = academicYear.replace(/^AY\s*/i, '').trim();
  const cleanTerm = term.trim();
  if (cleanAY && cleanTerm) {
    return `AY ${cleanAY} ${cleanTerm}`;
  }
  if (cleanAY) {
    return `AY ${cleanAY}`;
  }
  return cleanTerm;
}

/**
 * Increments or decrements an Academic Year string (e.g. "2026-2027" + 1 -> "2027-2028").
 */
export function shiftAcademicYearRange(academicYear: string, deltaYears: number): string {
  const clean = academicYear.replace(/^AY\s*/i, '').trim();
  const rangeMatch = clean.match(/^(\d{4})\s*-\s*(\d{4})$/);
  if (rangeMatch) {
    const start = parseInt(rangeMatch[1], 10) + deltaYears;
    const end = parseInt(rangeMatch[2], 10) + deltaYears;
    return `${start}-${end}`;
  }
  const singleMatch = clean.match(/^(\d{4})$/);
  if (singleMatch) {
    const start = parseInt(singleMatch[1], 10) + deltaYears;
    return `${start}-${start + 1}`;
  }
  const baseYear = new Date().getFullYear() + deltaYears;
  return `${baseYear}-${baseYear + 1}`;
}

/**
 * Intelligently suggests the next academic shift semester given the current semester string.
 * Examples:
 * - "AY 2026-2027 1st Semester" -> "AY 2026-2027 2nd Semester"
 * - "AY 2026-2027 2nd Semester" -> "AY 2026-2027 Summer Term"
 * - "AY 2026-2027 Summer Term"  -> "AY 2027-2028 1st Semester"
 */
export function suggestNextSemester(current?: string): string {
  const { academicYear, term } = parseSemesterParts(current);

  if (/1st\s*sem/i.test(term) || /first\s*sem/i.test(term)) {
    return composeSemesterString(academicYear, '2nd Semester');
  }
  if (/2nd\s*sem/i.test(term) || /second\s*sem/i.test(term)) {
    return composeSemesterString(academicYear, 'Summer Term');
  }
  if (/summer|midyear/i.test(term)) {
    return composeSemesterString(shiftAcademicYearRange(academicYear, 1), '1st Semester');
  }
  if (/3rd\s*term|third\s*term/i.test(term)) {
    return composeSemesterString(shiftAcademicYearRange(academicYear, 1), '1st Term');
  }

  return composeSemesterString(academicYear, '2nd Semester');
}

function getSemesterSortWeight(semester?: string): number {
  const trimmed = (semester || '').trim();
  if (!trimmed) return -1;
  const { academicYear, term } = parseSemesterParts(trimmed);
  const yearMatch = academicYear.match(/^(\d{4})/);
  const startYear = yearMatch ? parseInt(yearMatch[1], 10) : 0;

  let termRank = 5;
  if (/1st\s*(?:sem|term)|first\s*(?:sem|term)/i.test(term)) termRank = 1;
  else if (/2nd\s*(?:sem|term)|second\s*(?:sem|term)/i.test(term)) termRank = 2;
  else if (/3rd\s*(?:sem|term)|third\s*(?:sem|term)/i.test(term)) termRank = 3;
  else if (/summer|midyear|short/i.test(term)) termRank = 4;

  return startYear * 10 + termRank;
}

/**
 * Chronologically compares two semester strings (e.g. "AY 2026-2027 1st Semester" vs "2nd Semester").
 * Blank/missing semesters are always placed at the end regardless of direction.
 */
export function compareSemesters(
  a?: string,
  b?: string,
  direction: 'asc' | 'desc' = 'desc'
): number {
  const cleanA = (a || '').trim();
  const cleanB = (b || '').trim();
  if (!cleanA && !cleanB) return 0;
  if (!cleanA) return 1;
  if (!cleanB) return -1;

  const weightA = getSemesterSortWeight(cleanA);
  const weightB = getSemesterSortWeight(cleanB);
  if (weightA !== weightB) {
    return direction === 'asc' ? weightA - weightB : weightB - weightA;
  }
  return direction === 'asc'
    ? cleanA.localeCompare(cleanB)
    : cleanB.localeCompare(cleanA);
}

/**
 * Merges system semester presets with any extra discovered semesters (from scholars/logs/archives),
 * returning a deduplicated list sorted chronologically (newest first).
 */
export function collectAllSemesterOptions(extras: (string | undefined)[] = []): string[] {
  const merged = new Set<string>();
  settingsService.getSemesters().forEach((s) => {
    if (s?.trim()) merged.add(s.trim());
  });
  extras.forEach((s) => {
    if (s?.trim()) merged.add(s.trim());
  });
  return Array.from(merged).sort((a, b) => compareSemesters(a, b, 'desc'));
}

export const DEFAULT_DUTY_SETTINGS: DutyGoalSettings = {
  defaultGoalHours: 50,
  scholarGoalHours: 50,
  volunteerGoalHours: 30,
  internGoalHours: 50,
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
  private isRefreshing = false;

  constructor() {
    this.loadFromCache();
    void this.refreshFromFirestore();

    if (typeof window !== 'undefined') {
      syncService.onAreaRefresh('settings', () => this.refreshFromFirestore());
      window.addEventListener('storage', (e) => {
        if (e.key === LOCAL_STORAGE_KEY && e.newValue) {
          this.loadFromCache();
          this.notify();
        }
      });
    }
  }

  private normalizeLegacyBranding(data: Partial<DutyGoalSettings>): {
    normalized: DutyGoalSettings;
    migrated: boolean;
  } {
    const merged: DutyGoalSettings = {
      ...DEFAULT_DUTY_SETTINGS,
      ...data,
      orgConfig: {
        ...DEFAULT_ORG_CONFIG,
        ...(data.orgConfig || {}),
      },
    };
    const legacyTitles = new Set([
      'OSC Duty Scholar Attendance Station',
      'OSC Duty Scholar Attendance',
    ]);
    if (merged.orgConfig && legacyTitles.has(merged.orgConfig.dutyStationTitle.trim())) {
      merged.orgConfig = {
        ...merged.orgConfig,
        dutyStationTitle: 'OSC Duty Attendance Monitoring',
      };
      return { normalized: merged, migrated: true };
    }
    return { normalized: merged, migrated: false };
  }

  private loadFromCache() {
    if (typeof window === 'undefined') return;
    try {
      const cached = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached) as Partial<DutyGoalSettings>;
        const { normalized, migrated } = this.normalizeLegacyBranding(parsed);
        this.settings = normalized;
        if (migrated) {
          this.saveToCache(normalized);
        }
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

  public async refreshFromFirestore(): Promise<void> {
    if (typeof window === 'undefined' || this.isRefreshing) return;
    this.isRefreshing = true;
    try {
      const docRef = doc(db, COLLECTION_NAME, DOC_ID);
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        const data = snap.data() as Partial<DutyGoalSettings>;
        const { normalized, migrated } = this.normalizeLegacyBranding(data);
        this.settings = normalized;
        this.saveToCache(this.settings);
        this.notify();
        if (migrated && !adminAuthService.isViewOnly()) {
          this.saveSettingsToFirestore(this.settings).catch(() => {});
        }
      } else if (!adminAuthService.isViewOnly()) {
        await this.saveSettingsToFirestore(DEFAULT_DUTY_SETTINGS).catch(() => {});
      }
    } catch (err) {
      if (!isQuotaExceededError(err)) {
        console.warn('Duty settings fetch notice (using local cache):', err);
      }
    } finally {
      this.isRefreshing = false;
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

  public async registerSemesterOption(semester: string, updatedBy = 'Admin'): Promise<void> {
    const trimmed = semester.trim();
    if (!trimmed) return;
    const currentList = this.getSemesters();
    if (currentList.includes(trimmed)) return;
    await this.updateSettings({ availableSemesters: [trimmed, ...currentList] }, updatedBy);
  }

  public getGoalForAffiliation(affiliation?: AffiliationType, scholarCustomGoal?: number): number {
    if (scholarCustomGoal && scholarCustomGoal > 0) {
      return scholarCustomGoal;
    }
    const aff = affiliation || 'Scholar';
    if (aff === 'Volunteer') {
      return this.settings.volunteerGoalHours || 30;
    }
    if (aff === 'Intern') {
      return this.settings.internGoalHours || this.settings.defaultGoalHours || 50;
    }
    if (aff === 'Both') {
      return this.settings.bothGoalHours || 60;
    }
    return this.settings.scholarGoalHours || this.settings.defaultGoalHours || 50;
  }

  public async updateSettings(updates: Partial<DutyGoalSettings>, updatedBy = 'Admin'): Promise<DutyGoalSettings> {
    if (adminAuthService.isViewOnly()) {
      throw new Error('Action not permitted for View Only credentials.');
    }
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
    syncService.notifyRemoteChange('settings', 'Updated system settings');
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

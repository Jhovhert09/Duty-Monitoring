import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { cleanObjectForFirestore, db } from '../firebase';
import { AffiliationType, DutyGoalSettings } from '../types';

const COLLECTION_NAME = 'system_settings';
const DOC_ID = 'duty_config';
const LOCAL_STORAGE_KEY = 'osc_duty_settings_cache_v1';

export const DEFAULT_DUTY_SETTINGS: DutyGoalSettings = {
  defaultGoalHours: 50,
  scholarGoalHours: 50,
  volunteerGoalHours: 30,
  bothGoalHours: 60,
  semesterTitle: 'AY 2026-2027 1st Semester',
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
    return { ...this.settings };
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

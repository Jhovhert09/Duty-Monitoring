import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { cleanObjectForFirestore, db, isQuotaExceededError } from '../firebase';
import { Scholar } from '../types';
import { adminAuthService } from './adminAuthService';
import { syncService } from './syncService';

const COLLECTION_NAME = 'scholars';
const LOCAL_STORAGE_KEY = 'osc_duty_scholars_cache_v2';

export const DEFAULT_SCHOLARS: Scholar[] = [
  {
    id: 'SCH-1001',
    studentId: '2024-10821',
    name: 'Sofia Reyes',
    program: 'BA Communication Arts',
    affiliationType: 'Scholar',
    targetDutyHours: 50,
    email: 'sofia.reyes@osc.edu',
    phone: '+63 917 123 4567',
    assignedShift: 'Morning Shift (08:00 - 12:00)',
    unit: 'Media Production',
    active: true,
    qrPayload: JSON.stringify({ type: 'OSC_SCHOLAR', id: 'SCH-1001', studentId: '2024-10821', name: 'Sofia Reyes', affiliationType: 'Scholar' }),
    createdAt: '2026-09-01T08:00:00Z',
  },
  {
    id: 'SCH-1002',
    studentId: '2023-09412',
    name: 'Mark Anthony Santos',
    program: 'BA Journalism',
    affiliationType: 'Volunteer',
    targetDutyHours: 30,
    email: 'mark.santos@osc.edu',
    phone: '+63 918 234 5678',
    assignedShift: 'Morning Shift (08:00 - 12:00)',
    unit: 'Press & Editorial',
    active: true,
    qrPayload: JSON.stringify({ type: 'OSC_SCHOLAR', id: 'SCH-1002', studentId: '2023-09412', name: 'Mark Anthony Santos', affiliationType: 'Volunteer' }),
    createdAt: '2026-09-01T08:00:00Z',
  },
  {
    id: 'SCH-1003',
    studentId: '2024-11005',
    name: 'Bea Beatrice Ramos',
    program: 'BS Development Communication',
    affiliationType: 'Both',
    targetDutyHours: 60,
    email: 'bea.ramos@osc.edu',
    phone: '+63 919 345 6789',
    assignedShift: 'Afternoon Shift (13:00 - 17:00)',
    unit: 'Social Media & Digital Assets',
    active: true,
    qrPayload: JSON.stringify({ type: 'OSC_SCHOLAR', id: 'SCH-1003', studentId: '2024-11005', name: 'Bea Beatrice Ramos', affiliationType: 'Both' }),
    createdAt: '2026-09-01T08:00:00Z',
  },
  {
    id: 'SCH-1004',
    studentId: '2023-08731',
    name: 'Lance Gabriel Lim',
    program: 'BS Information Technology',
    affiliationType: 'Scholar',
    targetDutyHours: 50,
    email: 'lance.lim@osc.edu',
    phone: '+63 920 456 7890',
    assignedShift: 'Afternoon Shift (13:00 - 17:00)',
    unit: 'Public Information & Front Desk',
    active: true,
    qrPayload: JSON.stringify({ type: 'OSC_SCHOLAR', id: 'SCH-1004', studentId: '2023-08731', name: 'Lance Gabriel Lim', affiliationType: 'Scholar' }),
    createdAt: '2026-09-01T08:00:00Z',
  },
  {
    id: 'SCH-1005',
    studentId: '2024-12340',
    name: 'Nicole Denise Tan',
    program: 'BS Computer Science',
    affiliationType: 'Volunteer',
    targetDutyHours: 30,
    email: 'nicole.tan@osc.edu',
    phone: '+63 921 567 8901',
    assignedShift: 'Evening Shift (17:00 - 20:00)',
    unit: 'Broadcast & Livestream Tech',
    active: true,
    qrPayload: JSON.stringify({ type: 'OSC_SCHOLAR', id: 'SCH-1005', studentId: '2024-12340', name: 'Nicole Denise Tan', affiliationType: 'Volunteer' }),
    createdAt: '2026-09-01T08:00:00Z',
  },
  {
    id: 'SCH-1006',
    studentId: '2024-10492',
    name: 'Kevin Christian Ocampo',
    program: 'BFA Visual Communication',
    affiliationType: 'Both',
    targetDutyHours: 60,
    email: 'kevin.ocampo@osc.edu',
    phone: '+63 922 678 9012',
    assignedShift: 'Flexible / Special Duty',
    unit: 'Photojournalism & Coverage',
    active: true,
    qrPayload: JSON.stringify({ type: 'OSC_SCHOLAR', id: 'SCH-1006', studentId: '2024-10492', name: 'Kevin Christian Ocampo', affiliationType: 'Both' }),
    createdAt: '2026-09-01T08:00:00Z',
  },
];

function normalizeId(str: string): string {
  return str.toLowerCase().replace(/[^a-z0-9]/g, '');
}

class RosterService {
  private scholars: Scholar[] = [];
  private docIdByScholarId = new Map<string, string>();
  private listeners: ((scholars: Scholar[]) => void)[] = [];
  private isInitialized = false;
  private isRefreshing = false;
  private pendingMutations = new Map<
    string,
    { type: 'upsert' | 'delete'; scholar?: Scholar; expiresAt: number }
  >();

  constructor() {
    this.loadInitialScholars();
    void this.refreshFromFirestore();

    if (typeof window !== 'undefined') {
      syncService.onAreaRefresh('scholars', () => this.refreshFromFirestore());
      window.addEventListener('storage', (e) => {
        if (e.key === LOCAL_STORAGE_KEY && e.newValue) {
          this.loadInitialScholars();
          this.notifyListeners();
        }
      });
    }
  }

  private loadInitialScholars() {
    if (typeof window !== 'undefined') {
      try {
        const cached = localStorage.getItem(LOCAL_STORAGE_KEY);
        if (cached) {
          const parsed = JSON.parse(cached) as Scholar[];
          if (Array.isArray(parsed)) {
            this.scholars = parsed;
            return;
          }
        }
      } catch (err) {
        console.warn('Failed to parse cached scholars:', err);
      }
    }
    this.scholars = [...DEFAULT_SCHOLARS];
  }

  private persistLocal() {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(this.scholars));
      } catch (err) {
        console.warn('LocalStorage save warning:', err);
      }
    }
  }

  private pruneExpiredMutations() {
    const now = Date.now();
    this.pendingMutations.forEach((entry, id) => {
      if (entry.expiresAt <= now) {
        this.pendingMutations.delete(id);
      }
    });
  }

  public async refreshFromFirestore(): Promise<void> {
    if (typeof window === 'undefined' || this.isRefreshing) return;
    this.isRefreshing = true;

    try {
      const colRef = collection(db, COLLECTION_NAME);
      const snapshot = await getDocs(colRef);
      const hasExplicitEmptyCache =
        typeof window !== 'undefined' && localStorage.getItem(LOCAL_STORAGE_KEY) === '[]';
      if (snapshot.empty && !this.isInitialized && !hasExplicitEmptyCache && !snapshot.metadata.fromCache) {
        await this.seedDefaultsToCloud();
        return;
      }

      this.pruneExpiredMutations();
      const byId = new Map<string, Scholar>();
      const nextDocMap = new Map<string, string>();

      snapshot.forEach((d) => {
        const data = d.data() as Scholar;
        const resolvedId = data.id || d.id;
        nextDocMap.set(resolvedId, d.id);
        byId.set(resolvedId, {
          ...data,
          id: resolvedId,
        });
      });

      this.pendingMutations.forEach((mut, id) => {
        if (mut.type === 'delete') {
          byId.delete(id);
          nextDocMap.delete(id);
        } else if (mut.type === 'upsert' && mut.scholar) {
          byId.set(id, mut.scholar);
        }
      });

      const cloudScholars = Array.from(byId.values());
      cloudScholars.sort((a, b) => a.name.localeCompare(b.name));
      this.docIdByScholarId = nextDocMap;
      this.scholars = cloudScholars;
      this.persistLocal();
      this.isInitialized = true;
      this.notifyListeners();
    } catch (err) {
      if (!isQuotaExceededError(err)) {
        console.warn('Roster fetch notice (using local cache):', err);
      }
      if (this.scholars.length === 0 && !this.isInitialized) {
        this.scholars = [...DEFAULT_SCHOLARS];
        this.persistLocal();
      }
      this.isInitialized = true;
      this.notifyListeners();
    } finally {
      this.isRefreshing = false;
    }
  }

  private async seedDefaultsToCloud() {
    this.isInitialized = true;
    for (const scholar of DEFAULT_SCHOLARS) {
      try {
        const cleaned = cleanObjectForFirestore(scholar);
        await setDoc(doc(db, COLLECTION_NAME, scholar.id), cleaned);
      } catch (err) {
        console.warn('Could not seed scholar:', scholar.id, err);
      }
    }
  }

  private notifyListeners() {
    const copy = [...this.scholars];
    this.listeners.forEach((listener) => {
      try {
        listener(copy);
      } catch (err) {
        console.error('Error notifying roster listener:', err);
      }
    });
  }

  public subscribe(listener: (scholars: Scholar[]) => void): () => void {
    this.listeners.push(listener);
    listener([...this.scholars]);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  public getScholars(): Scholar[] {
    return [...this.scholars];
  }

  public getScholarById(id: string): Scholar | undefined {
    const found = this.scholars.find((s) => s.id === id);
    if (found) return found;
    if (!this.isInitialized && this.scholars.length === 0) {
      return DEFAULT_SCHOLARS.find((s) => s.id === id);
    }
    return undefined;
  }

  /**
   * Comprehensive, ultra-resilient QR scholar matching:
   * Supports:
   * 1. Official JSON payloads: { type: 'OSC_SCHOLAR', id, studentId, name }
   * 2. Any JSON with id, scholarId, studentId, or student_id
   * 3. Direct Student ID string with or without dashes/spaces (e.g. "2024-10821", "202410821")
   * 4. Direct Scholar internal ID (e.g. "SCH-1001", "1001")
   * 5. URL string containing student ID or scholar ID
   * 6. Exact or normalized matching against stored qrPayload
   * 7. Full name match as fallback
   */
  public findScholarByQR(payloadString: string): Scholar | undefined {
    if (!payloadString) return undefined;
    let cleanStr = payloadString.trim();
    // Remove wrapping quotes if scanner or raw input included them
    cleanStr = cleanStr.replace(/^["']|["']$/g, '').trim();

    const allCandidates = [...this.scholars];
    if (!this.isInitialized && allCandidates.length === 0) {
      allCandidates.push(...DEFAULT_SCHOLARS);
    }

    const normalizedScan = normalizeId(cleanStr);

    // 1. Try parsing JSON format
    try {
      const parsed = JSON.parse(cleanStr);
      if (parsed && typeof parsed === 'object') {
        const candidateId = parsed.id || parsed.scholarId;
        const candidateStudentId = parsed.studentId || parsed.student_id || parsed.id_number || parsed.studentNumber;
        const candidateName = parsed.name || parsed.fullName || parsed.scholarName;

        if (candidateId) {
          const match = allCandidates.find(
            (s) => s.id.toLowerCase() === String(candidateId).toLowerCase()
          );
          if (match) return match;
        }

        if (candidateStudentId) {
          const normStudId = normalizeId(String(candidateStudentId));
          const match = allCandidates.find(
            (s) => normalizeId(s.studentId) === normStudId || s.studentId.trim().toLowerCase() === String(candidateStudentId).trim().toLowerCase()
          );
          if (match) return match;
        }

        if (candidateName) {
          const match = allCandidates.find(
            (s) => s.name.trim().toLowerCase() === String(candidateName).trim().toLowerCase()
          );
          if (match) return match;
        }
      }
    } catch {
      // Continue to string pattern matching
    }

    // 2. Exact match against stored qrPayload
    const byExactPayload = allCandidates.find((s) => s.qrPayload.trim() === cleanStr);
    if (byExactPayload) return byExactPayload;

    // 3. Match normalized student ID (handles "2024-10821" vs "202410821" vs "2024 10821")
    if (normalizedScan.length >= 4) {
      const byNormalizedStudentId = allCandidates.find(
        (s) => normalizeId(s.studentId) === normalizedScan
      );
      if (byNormalizedStudentId) return byNormalizedStudentId;
    }

    // 4. Direct match by Student ID (case-insensitive, trimmed)
    const byStudentId = allCandidates.find(
      (s) => s.studentId.trim().toLowerCase() === cleanStr.toLowerCase()
    );
    if (byStudentId) return byStudentId;

    // 5. Direct match by internal Scholar ID (e.g. "SCH-1001" or "1001")
    const byId = allCandidates.find(
      (s) => s.id.trim().toLowerCase() === cleanStr.toLowerCase() ||
             normalizeId(s.id) === normalizedScan
    );
    if (byId) return byId;

    // 6. Check if scanned string contains student ID or scholar ID (e.g. URL query params or prefixed IDs)
    for (const scholar of allCandidates) {
      const normScholarStudId = normalizeId(scholar.studentId);
      const normScholarId = normalizeId(scholar.id);

      if (
        (normScholarStudId.length >= 5 && normalizedScan.includes(normScholarStudId)) ||
        cleanStr.includes(scholar.studentId.trim()) ||
        cleanStr.includes(scholar.id.trim()) ||
        (normScholarId.length >= 5 && normalizedScan.includes(normScholarId))
      ) {
        return scholar;
      }
    }

    // 7. Match by Scholar Full Name (case-insensitive)
    const byName = allCandidates.find(
      (s) => s.name.trim().toLowerCase() === cleanStr.toLowerCase()
    );
    if (byName) return byName;

    return undefined;
  }

  public createQRPayload(scholar: { id: string; studentId: string; name: string; affiliationType?: string }): string {
    return JSON.stringify({
      type: 'OSC_SCHOLAR',
      id: scholar.id,
      studentId: scholar.studentId,
      name: scholar.name,
      affiliationType: scholar.affiliationType || 'Scholar',
    });
  }

  public async addScholar(data: Omit<Scholar, 'id' | 'qrPayload' | 'createdAt'>): Promise<Scholar> {
    if (adminAuthService.isViewOnly()) {
      throw new Error('Action not permitted for View Only credentials.');
    }
    const nextNum = Date.now().toString().slice(-4);
    const newId = `SCH-${nextNum}`;
    const affiliationType = data.affiliationType || 'Scholar';
    const qrPayload = this.createQRPayload({
      id: newId,
      studentId: data.studentId,
      name: data.name,
      affiliationType,
    });

    const newScholar: Scholar = {
      ...data,
      affiliationType,
      id: newId,
      qrPayload,
      createdAt: new Date().toISOString(),
    };

    // Update in-memory immediately & persist locally
    this.pendingMutations.set(newId, {
      type: 'upsert',
      scholar: newScholar,
      expiresAt: Date.now() + 10_000,
    });
    this.scholars.push(newScholar);
    this.persistLocal();
    this.notifyListeners();

    try {
      const cleaned = cleanObjectForFirestore(newScholar);
      await setDoc(doc(db, COLLECTION_NAME, newId), cleaned);
      this.pendingMutations.set(newId, {
        type: 'upsert',
        scholar: newScholar,
        expiresAt: Date.now() + 2_000,
      });
      syncService.notifyRemoteChange('scholars', `Added scholar ${newScholar.name}`);
    } catch (error) {
      console.warn('Firestore addScholar write notice:', error);
    }

    return newScholar;
  }

  public async updateScholar(id: string, updates: Partial<Omit<Scholar, 'id' | 'createdAt'>>): Promise<void> {
    if (adminAuthService.isViewOnly()) {
      throw new Error('Action not permitted for View Only credentials.');
    }
    const existing = this.getScholarById(id);
    if (!existing) throw new Error('Scholar not found');

    const affiliationType = updates.affiliationType || existing.affiliationType || 'Scholar';
    const qrPayload = this.createQRPayload({
      id: existing.id,
      studentId: updates.studentId || existing.studentId,
      name: updates.name || existing.name,
      affiliationType,
    });

    const updatedScholar: Scholar = {
      ...existing,
      ...updates,
      affiliationType,
      qrPayload,
      updatedAt: new Date().toISOString(),
    };

    this.pendingMutations.set(id, {
      type: 'upsert',
      scholar: updatedScholar,
      expiresAt: Date.now() + 10_000,
    });
    const idx = this.scholars.findIndex((s) => s.id === id);
    if (idx !== -1) {
      this.scholars[idx] = updatedScholar;
    } else {
      this.scholars.push(updatedScholar);
    }
    this.persistLocal();
    this.notifyListeners();

    try {
      const cleaned = cleanObjectForFirestore(updatedScholar);
      await setDoc(doc(db, COLLECTION_NAME, id), cleaned, { merge: true });
      this.pendingMutations.set(id, {
        type: 'upsert',
        scholar: updatedScholar,
        expiresAt: Date.now() + 2_000,
      });
      syncService.notifyRemoteChange('scholars', `Updated scholar ${updatedScholar.name}`);
    } catch (error) {
      console.warn('Firestore updateScholar write notice:', error);
    }
  }

  public async archiveScholar(id: string): Promise<void> {
    const existing = this.getScholarById(id);
    if (!existing) throw new Error('Scholar not found');
    await this.updateScholar(id, {
      archived: true,
      active: false,
      archivedAt: new Date().toISOString(),
    });
  }

  public async unarchiveScholar(id: string): Promise<void> {
    const existing = this.getScholarById(id);
    if (!existing) throw new Error('Scholar not found');
    await this.updateScholar(id, {
      archived: false,
      active: true,
      archivedAt: '',
    });
  }

  public async hideScholar(id: string): Promise<void> {
    const existing = this.getScholarById(id);
    if (!existing) throw new Error('Scholar not found');
    await this.updateScholar(id, {
      hidden: true,
      hiddenAt: new Date().toISOString(),
    });
  }

  public async unhideScholar(id: string): Promise<void> {
    const existing = this.getScholarById(id);
    if (!existing) throw new Error('Scholar not found');
    await this.updateScholar(id, {
      hidden: false,
      hiddenAt: '',
    });
  }

  public async setScholarConfidential(id: string, confidential: boolean, reason?: string): Promise<void> {
    const existing = this.getScholarById(id);
    if (!existing) throw new Error('Scholar not found');
    await this.updateScholar(id, {
      confidential,
      confidentialReason: confidential ? (reason || 'Marked as confidential account by administrator') : undefined,
      confidentialAt: confidential ? new Date().toISOString() : undefined,
    });
  }

  public async updateScholarSemester(id: string, dutySemester: string): Promise<void> {
    const trimmed = dutySemester.trim();
    if (!trimmed) throw new Error('Semester cannot be empty');
    await this.updateScholar(id, { dutySemester: trimmed });
  }

  public async updateAllScholarsSemester(dutySemester: string): Promise<number> {
    if (adminAuthService.isViewOnly()) {
      throw new Error('Action not permitted for View Only credentials.');
    }
    const trimmed = dutySemester.trim();
    if (!trimmed) throw new Error('Semester cannot be empty');
    const nowIso = new Date().toISOString();

    const updatedIds: string[] = [];
    this.scholars = this.scholars.map((s) => {
      updatedIds.push(s.id);
      return {
        ...s,
        dutySemester: trimmed,
        updatedAt: nowIso,
      };
    });

    this.persistLocal();
    this.notifyListeners();

    try {
      const CHUNK_SIZE = 400;
      for (let i = 0; i < updatedIds.length; i += CHUNK_SIZE) {
        const chunk = updatedIds.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        chunk.forEach((id) => {
          const sDoc = this.scholars.find((s) => s.id === id);
          if (sDoc) {
            batch.set(doc(db, COLLECTION_NAME, id), cleanObjectForFirestore(sDoc), { merge: true });
          }
        });
        await batch.commit();
      }
      syncService.notifyRemoteChange('scholars', 'Updated semester for all scholars');
    } catch (error) {
      console.warn('Firestore bulk updateAllScholarsSemester notice:', error);
    }

    return updatedIds.length;
  }

  public async deleteScholar(id: string): Promise<void> {
    if (adminAuthService.isViewOnly()) {
      throw new Error('Action not permitted for View Only credentials.');
    }
    const mappedDocId = this.docIdByScholarId.get(id);
    this.pendingMutations.set(id, {
      type: 'delete',
      expiresAt: Date.now() + 10_000,
    });
    this.isInitialized = true;
    this.scholars = this.scholars.filter((s) => s.id !== id);
    this.docIdByScholarId.delete(id);
    this.persistLocal();
    this.notifyListeners();

    const docIdsToDelete = new Set<string>([id]);
    if (mappedDocId) {
      docIdsToDelete.add(mappedDocId);
    }

    try {
      const matchingSnap = await getDocs(
        query(collection(db, COLLECTION_NAME), where('id', '==', id))
      );
      matchingSnap.forEach((d) => {
        docIdsToDelete.add(d.id);
      });
    } catch (queryErr) {
      console.warn('Firestore query for scholar doc notice:', queryErr);
    }

    for (const targetDocId of docIdsToDelete) {
      try {
        await deleteDoc(doc(db, COLLECTION_NAME, targetDocId));
      } catch (error) {
        console.warn(`Firestore deleteScholar notice (${targetDocId}):`, error);
      }
    }
    syncService.notifyRemoteChange('scholars', `Deleted scholar ${id}`);
  }
}

export const rosterService = new RosterService();

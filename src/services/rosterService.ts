import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { Scholar } from '../types';

const COLLECTION_NAME = 'scholars';

const DEFAULT_SCHOLARS: Scholar[] = [
  {
    id: 'SCH-1001',
    studentId: '2024-10821',
    name: 'Sofia Reyes',
    email: 'sofia.reyes@osc.edu',
    phone: '+63 917 123 4567',
    assignedShift: 'Morning Shift (08:00 - 12:00)',
    unit: 'Media Production',
    active: true,
    qrPayload: JSON.stringify({ type: 'OSC_SCHOLAR', id: 'SCH-1001', studentId: '2024-10821', name: 'Sofia Reyes' }),
    createdAt: '2026-09-01T08:00:00Z',
  },
  {
    id: 'SCH-1002',
    studentId: '2023-09412',
    name: 'Mark Anthony Santos',
    email: 'mark.santos@osc.edu',
    phone: '+63 918 234 5678',
    assignedShift: 'Morning Shift (08:00 - 12:00)',
    unit: 'Press & Editorial',
    active: true,
    qrPayload: JSON.stringify({ type: 'OSC_SCHOLAR', id: 'SCH-1002', studentId: '2023-09412', name: 'Mark Anthony Santos' }),
    createdAt: '2026-09-01T08:00:00Z',
  },
  {
    id: 'SCH-1003',
    studentId: '2024-11005',
    name: 'Bea Beatrice Ramos',
    email: 'bea.ramos@osc.edu',
    phone: '+63 919 345 6789',
    assignedShift: 'Afternoon Shift (13:00 - 17:00)',
    unit: 'Social Media & Digital Assets',
    active: true,
    qrPayload: JSON.stringify({ type: 'OSC_SCHOLAR', id: 'SCH-1003', studentId: '2024-11005', name: 'Bea Beatrice Ramos' }),
    createdAt: '2026-09-01T08:00:00Z',
  },
  {
    id: 'SCH-1004',
    studentId: '2023-08731',
    name: 'Lance Gabriel Lim',
    email: 'lance.lim@osc.edu',
    phone: '+63 920 456 7890',
    assignedShift: 'Afternoon Shift (13:00 - 17:00)',
    unit: 'Public Information & Front Desk',
    active: true,
    qrPayload: JSON.stringify({ type: 'OSC_SCHOLAR', id: 'SCH-1004', studentId: '2023-08731', name: 'Lance Gabriel Lim' }),
    createdAt: '2026-09-01T08:00:00Z',
  },
  {
    id: 'SCH-1005',
    studentId: '2024-12340',
    name: 'Nicole Denise Tan',
    email: 'nicole.tan@osc.edu',
    phone: '+63 921 567 8901',
    assignedShift: 'Evening Shift (17:00 - 20:00)',
    unit: 'Broadcast & Livestream Tech',
    active: true,
    qrPayload: JSON.stringify({ type: 'OSC_SCHOLAR', id: 'SCH-1005', studentId: '2024-12340', name: 'Nicole Denise Tan' }),
    createdAt: '2026-09-01T08:00:00Z',
  },
  {
    id: 'SCH-1006',
    studentId: '2024-10492',
    name: 'Kevin Christian Ocampo',
    email: 'kevin.ocampo@osc.edu',
    phone: '+63 922 678 9012',
    assignedShift: 'Flexible / Special Duty',
    unit: 'Photojournalism & Coverage',
    active: true,
    qrPayload: JSON.stringify({ type: 'OSC_SCHOLAR', id: 'SCH-1006', studentId: '2024-10492', name: 'Kevin Christian Ocampo' }),
    createdAt: '2026-09-01T08:00:00Z',
  },
];

class RosterService {
  private scholars: Scholar[] = [];
  private listeners: ((scholars: Scholar[]) => void)[] = [];
  private unsubscribeFirestore: (() => void) | null = null;
  private isInitialized = false;

  constructor() {
    this.initFirestoreListener();
  }

  private initFirestoreListener() {
    if (typeof window === 'undefined') return;

    try {
      const colRef = collection(db, COLLECTION_NAME);
      this.unsubscribeFirestore = onSnapshot(
        colRef,
        async (snapshot) => {
          if (snapshot.empty && !this.isInitialized) {
            // First time setup: seed defaults to central cloud database
            await this.seedDefaultsToCloud();
            return;
          }

          const cloudScholars: Scholar[] = [];
          snapshot.forEach((d) => {
            cloudScholars.push(d.data() as Scholar);
          });

          // Sort by name
          cloudScholars.sort((a, b) => a.name.localeCompare(b.name));
          this.scholars = cloudScholars;
          this.isInitialized = true;
          this.notifyListeners();
        },
        (error) => {
          handleFirestoreError(error, OperationType.GET, COLLECTION_NAME);
        }
      );
    } catch (err) {
      console.warn('Real-time roster listener fallback to local:', err);
      this.scholars = [...DEFAULT_SCHOLARS];
      this.notifyListeners();
    }
  }

  private async seedDefaultsToCloud() {
    this.isInitialized = true;
    for (const scholar of DEFAULT_SCHOLARS) {
      try {
        await setDoc(doc(db, COLLECTION_NAME, scholar.id), scholar);
      } catch (err) {
        console.warn('Could not seed scholar:', scholar.id, err);
      }
    }
  }

  private notifyListeners() {
    this.listeners.forEach((listener) => listener([...this.scholars]));
  }

  public subscribe(listener: (scholars: Scholar[]) => void): () => void {
    this.listeners.push(listener);
    // Immediately trigger with current cached state
    listener([...this.scholars]);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  public getScholars(): Scholar[] {
    return [...this.scholars];
  }

  public getScholarById(id: string): Scholar | undefined {
    return this.scholars.find((s) => s.id === id);
  }

  public findScholarByQR(payloadString: string): Scholar | undefined {
    if (!payloadString) return undefined;
    const cleanStr = payloadString.trim();

    // 1. Try parsing JSON format
    try {
      const parsed = JSON.parse(cleanStr);
      if (parsed && typeof parsed === 'object') {
        if (parsed.id) {
          const match = this.scholars.find((s) => s.id.toLowerCase() === String(parsed.id).toLowerCase());
          if (match) return match;
        }
        if (parsed.studentId) {
          const match = this.scholars.find((s) => s.studentId.toLowerCase() === String(parsed.studentId).toLowerCase());
          if (match) return match;
        }
      }
    } catch {
      // Continue to raw string matching
    }

    // 2. Direct match by Student ID (e.g., "2024-10821")
    const byStudentId = this.scholars.find(
      (s) => s.studentId.trim().toLowerCase() === cleanStr.toLowerCase()
    );
    if (byStudentId) return byStudentId;

    // 3. Direct match by internal Scholar ID (e.g., "SCH-1001")
    const byId = this.scholars.find(
      (s) => s.id.trim().toLowerCase() === cleanStr.toLowerCase()
    );
    if (byId) return byId;

    // 4. Match against stored qrPayload exact string
    const byPayload = this.scholars.find((s) => s.qrPayload.trim() === cleanStr);
    if (byPayload) return byPayload;

    return undefined;
  }

  public createQRPayload(scholar: { id: string; studentId: string; name: string }): string {
    return JSON.stringify({
      type: 'OSC_SCHOLAR',
      id: scholar.id,
      studentId: scholar.studentId,
      name: scholar.name,
    });
  }

  public async addScholar(data: Omit<Scholar, 'id' | 'qrPayload' | 'createdAt'>): Promise<Scholar> {
    const nextNum = Date.now().toString().slice(-4);
    const newId = `SCH-${nextNum}`;
    const qrPayload = this.createQRPayload({
      id: newId,
      studentId: data.studentId,
      name: data.name,
    });

    const newScholar: Scholar = {
      ...data,
      id: newId,
      qrPayload,
      createdAt: new Date().toISOString(),
    };

    const docPath = `${COLLECTION_NAME}/${newId}`;
    try {
      await setDoc(doc(db, COLLECTION_NAME, newId), newScholar);
      return newScholar;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, docPath);
      throw error;
    }
  }

  public async updateScholar(id: string, updates: Partial<Omit<Scholar, 'id' | 'createdAt'>>): Promise<void> {
    const existing = this.getScholarById(id);
    if (!existing) throw new Error('Scholar not found');

    const qrPayload = this.createQRPayload({
      id: existing.id,
      studentId: updates.studentId || existing.studentId,
      name: updates.name || existing.name,
    });

    const docPath = `${COLLECTION_NAME}/${id}`;
    const updatedData = {
      ...updates,
      qrPayload,
      updatedAt: new Date().toISOString(),
    };

    try {
      await updateDoc(doc(db, COLLECTION_NAME, id), updatedData);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, docPath);
    }
  }

  public async deleteScholar(id: string): Promise<void> {
    const docPath = `${COLLECTION_NAME}/${id}`;
    try {
      await deleteDoc(doc(db, COLLECTION_NAME, id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, docPath);
    }
  }
}

export const rosterService = new RosterService();

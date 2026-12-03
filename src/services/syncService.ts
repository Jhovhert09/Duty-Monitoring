import { collection, doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db, isFirestoreQuotaError, markFirestoreQuotaExceeded } from '../firebase';

export interface SyncPing {
  id: string;
  senderDeviceId: string;
  timestamp: string;
  message: string;
}

const COLLECTION_NAME = 'system_sync';

function getDeviceId(): string {
  if (typeof window === 'undefined') return 'server';
  let id = sessionStorage.getItem('osc_device_id');
  if (!id) {
    id = `DEV-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;
    sessionStorage.setItem('osc_device_id', id);
  }
  return id;
}

class SyncService {
  public readonly currentDeviceId = getDeviceId();
  private lastPing: SyncPing | null = null;
  private listeners: ((ping: SyncPing) => void)[] = [];
  private unsubscribe: (() => void) | null = null;

  constructor() {
    this.initListener();
  }

  private initListener() {
    if (typeof window === 'undefined') return;
    try {
      const colRef = collection(db, COLLECTION_NAME);
      this.unsubscribe = onSnapshot(
        colRef,
        (snapshot) => {
          snapshot.docChanges().forEach((change) => {
            if (change.type === 'added' || change.type === 'modified') {
              const data = change.doc.data() as SyncPing;
              this.lastPing = data;
              this.listeners.forEach((listener) => {
                try {
                  listener(data);
                } catch (err) {
                  console.error('Error in sync listener:', err);
                }
              });
            }
          });
        },
        (error) => {
          if (isFirestoreQuotaError(error)) {
            markFirestoreQuotaExceeded();
          }
          console.warn('SyncService Firestore listener warning:', error);
        }
      );
    } catch (err) {
      console.warn('SyncService listener fallback:', err);
    }
  }

  public subscribe(listener: (ping: SyncPing) => void): () => void {
    this.listeners.push(listener);
    if (this.lastPing) listener(this.lastPing);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  public async sendTestPing(): Promise<SyncPing> {
    const ping: SyncPing = {
      id: `PING-${Date.now()}`,
      senderDeviceId: this.currentDeviceId,
      timestamp: new Date().toISOString(),
      message: `Cross-device real-time sync verified from Device ${this.currentDeviceId}`,
    };

    await setDoc(doc(db, COLLECTION_NAME, 'latest_ping'), ping);
    return ping;
  }
}

export const syncService = new SyncService();

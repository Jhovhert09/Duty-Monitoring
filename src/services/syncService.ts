import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db, isQuotaExceededError } from '../firebase';

export type SyncArea =
  | 'scholars'
  | 'attendance'
  | 'settings'
  | 'updates'
  | 'admin_logs'
  | 'admin_auth'
  | 'export_stats'
  | 'all';

export interface SyncPing {
  id: string;
  senderDeviceId: string;
  timestamp: string;
  message: string;
  area?: SyncArea;
}

const COLLECTION_NAME = 'system_sync';
const DOC_ID = 'latest_ping';
const VISIBILITY_REFRESH_COOLDOWN_MS = 45_000;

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
  private areaHandlers = new Map<Exclude<SyncArea, 'all'>, Set<() => void | Promise<void>>>();
  private unsubscribe: (() => void) | null = null;
  private hasReceivedInitialSnapshot = false;
  private lastSeenPingId: string | null = null;
  private pendingTimers = new Map<Exclude<SyncArea, 'all'>, ReturnType<typeof setTimeout>>();
  private lastVisibilityRefreshAt = Date.now();
  private quotaPaused = false;

  constructor() {
    this.initListener();
    this.initVisibilitySync();
  }

  private initListener() {
    if (typeof window === 'undefined') return;
    if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = null;
    }

    try {
      const pingRef = doc(db, COLLECTION_NAME, DOC_ID);
      this.unsubscribe = onSnapshot(
        pingRef,
        (snapshot) => {
          this.quotaPaused = false;
          if (!snapshot.exists()) {
            this.hasReceivedInitialSnapshot = true;
            return;
          }

          const ping = snapshot.data() as SyncPing;
          if (!ping?.id) {
            this.hasReceivedInitialSnapshot = true;
            return;
          }

          const isInitialBoot = !this.hasReceivedInitialSnapshot;
          this.hasReceivedInitialSnapshot = true;

          if (ping.id === this.lastSeenPingId) {
            return;
          }
          this.lastSeenPingId = ping.id;
          this.lastPing = ping;

          // On cold boot, services already load directly from Firestore in their constructors.
          if (isInitialBoot) {
            return;
          }

          // Ignore our own echoes for data refresh, but still handle remote browser changes.
          if (ping.senderDeviceId !== this.currentDeviceId) {
            this.listeners.forEach((listener) => {
              try {
                listener(ping);
              } catch (err) {
                console.error('Error in SyncService listener:', err);
              }
            });

            const area = ping.area || 'all';
            this.triggerAreaRefresh(area);
          }
        },
        (error) => {
          if (isQuotaExceededError(error)) {
            this.quotaPaused = true;
            console.warn('Sync listener paused due to Firestore quota limit.');
          } else {
            console.warn('Sync listener error:', error);
          }
        }
      );
    } catch (err) {
      console.warn('Could not attach Firestore sync listener:', err);
    }
  }

  private initVisibilitySync() {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    const handleWakeUp = () => {
      if (document.visibilityState && document.visibilityState !== 'visible') return;
      if (this.quotaPaused) return;
      const now = Date.now();
      if (now - this.lastVisibilityRefreshAt < VISIBILITY_REFRESH_COOLDOWN_MS) return;
      this.lastVisibilityRefreshAt = now;
      this.triggerAreaRefresh('all');
    };

    document.addEventListener('visibilitychange', handleWakeUp);
    window.addEventListener('focus', handleWakeUp);
  }

  public onAreaRefresh(
    area: Exclude<SyncArea, 'all'>,
    handler: () => void | Promise<void>
  ): () => void {
    if (!this.areaHandlers.has(area)) {
      this.areaHandlers.set(area, new Set());
    }
    this.areaHandlers.get(area)!.add(handler);
    return () => {
      this.areaHandlers.get(area)?.delete(handler);
    };
  }

  public triggerAreaRefresh(area: SyncArea = 'all') {
    if (area === 'all') {
      this.areaHandlers.forEach((handlers) => {
        handlers.forEach((fn) => {
          try {
            void fn();
          } catch (err) {
            console.warn('Area refresh handler error:', err);
          }
        });
      });
      return;
    }

    const handlers = this.areaHandlers.get(area);
    if (!handlers) return;
    handlers.forEach((fn) => {
      try {
        void fn();
      } catch (err) {
        console.warn(`Area refresh (${area}) error:`, err);
      }
    });
  }

  public notifyRemoteChange(area: Exclude<SyncArea, 'all'>, message?: string): void {
    if (typeof window === 'undefined') return;

    const existing = this.pendingTimers.get(area);
    if (existing) clearTimeout(existing);

    const timer = setTimeout(async () => {
      this.pendingTimers.delete(area);
      const ping: SyncPing = {
        id: `CHG-${area.toUpperCase()}-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        senderDeviceId: this.currentDeviceId,
        timestamp: new Date().toISOString(),
        area,
        message: message || `Updated ${area} from ${this.currentDeviceId}`,
      };
      this.lastSeenPingId = ping.id;
      try {
        await setDoc(doc(db, COLLECTION_NAME, DOC_ID), ping);
      } catch (err) {
        if (!isQuotaExceededError(err)) {
          console.warn(`Could not broadcast ${area} sync ping:`, err);
        }
      }
    }, 150);

    this.pendingTimers.set(area, timer);
  }

  public subscribe(listener: (ping: SyncPing) => void): () => void {
    this.listeners.push(listener);
    if (this.lastPing) listener(this.lastPing);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  public async sendTestPing(): Promise<SyncPing> {
    if (
      typeof window !== 'undefined' &&
      sessionStorage.getItem('osc_admin_auth') === 'true' &&
      sessionStorage.getItem('osc_admin_account_type') === 'access' &&
      sessionStorage.getItem('osc_admin_role') === 'View Only'
    ) {
      throw new Error('Action not permitted for View Only credentials.');
    }
    const ping: SyncPing = {
      id: `PING-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
      senderDeviceId: this.currentDeviceId,
      timestamp: new Date().toISOString(),
      area: 'all',
      message: `Cross-device real-time sync verified from Device ${this.currentDeviceId}`,
    };

    this.lastSeenPingId = ping.id;
    this.lastPing = ping;
    await setDoc(doc(db, COLLECTION_NAME, DOC_ID), ping);
    return ping;
  }
}

export const syncService = new SyncService();

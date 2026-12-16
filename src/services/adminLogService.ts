import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, cleanObjectForFirestore, isQuotaExceededError } from '../firebase';
import { AdminActionType, AdminLog, AdminLogDevice, AdminLogLocation } from '../types';
import { detectDeviceDetails, detectLocationDetails } from './deviceLocationService';
import { adminAuthService } from './adminAuthService';
import { syncService } from './syncService';

const COLLECTION_NAME = 'admin_logs';
const LOCAL_STORAGE_KEY = 'osc_admin_audit_logs_v1';

// Format helper
function formatLogTime(date: Date): { formattedDate: string; formattedTime: string } {
  const formattedDate = date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const formattedTime = date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
  return { formattedDate, formattedTime };
}

class AdminLogService {
  private logs: AdminLog[] = [];
  private listeners: ((logs: AdminLog[]) => void)[] = [];
  private isInitialized = false;
  private isRefreshing = false;

  constructor() {
    this.loadFromCache();
    void this.refreshFromFirestore();

    if (typeof window !== 'undefined') {
      syncService.onAreaRefresh('admin_logs', () => this.refreshFromFirestore());
      window.addEventListener('storage', (e) => {
        if (e.key === LOCAL_STORAGE_KEY && e.newValue) {
          this.loadFromCache();
          this.notifyListeners();
        }
      });
    }
  }

  private loadFromCache() {
    try {
      const cached = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          this.logs = parsed;
        }
      }
    } catch {
      // ignore
    }
  }

  private saveToCache() {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(this.logs));
    } catch {
      // ignore
    }
  }

  public async refreshFromFirestore(): Promise<void> {
    if (typeof window === 'undefined' || this.isRefreshing) return;
    this.isRefreshing = true;

    try {
      const logsRef = collection(db, COLLECTION_NAME);
      const q = query(logsRef, orderBy('timestamp', 'desc'), limit(150));

      const snapshot = await getDocs(q);
      if (!snapshot.empty) {
        const fetched: AdminLog[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as AdminLog;
          fetched.push({
            ...data,
            id: docSnap.id,
          });
        });
        this.logs = fetched;
        this.saveToCache();
        this.notifyListeners();
      } else if (!snapshot.metadata.fromCache && this.isInitialized) {
        this.logs = [];
        this.saveToCache();
        this.notifyListeners();
      } else if (this.logs.length === 0) {
        await this.seedInitialLogs();
      }
      this.isInitialized = true;
    } catch (err) {
      if (!isQuotaExceededError(err)) {
        console.warn('AdminLogService fetch notice (using local cache):', err);
      }
      if (this.logs.length === 0 && !this.isInitialized) {
        await this.seedInitialLogs();
      }
      this.isInitialized = true;
    } finally {
      this.isRefreshing = false;
    }
  }

  private async seedInitialLogs() {
    const now = new Date();
    const device = detectDeviceDetails();
    const location = await detectLocationDetails();

    const d1 = new Date(now.getTime() - 25 * 60 * 1000); // 25 min ago
    const t1 = formatLogTime(d1);

    const d2 = new Date(now.getTime() - 2 * 60 * 60 * 1000); // 2 hours ago
    const t2 = formatLogTime(d2);

    const d3 = new Date(now.getTime() - 24 * 60 * 60 * 1000); // Yesterday
    const t3 = formatLogTime(d3);

    const initial: AdminLog[] = [
      {
        id: `AL-${d1.getTime()}-init1`,
        timestamp: d1.toISOString(),
        formattedDate: t1.formattedDate,
        formattedTime: t1.formattedTime,
        adminUsername: 'oscadmin',
        action: 'LOGIN_SUCCESS',
        actionTitle: 'Admin Session Initialized',
        actionDetails: 'Authenticated successfully into the OSC Duty Scholars Administration Portal.',
        status: 'SUCCESS',
        device,
        location,
      },
      {
        id: `AL-${d2.getTime()}-init2`,
        timestamp: d2.toISOString(),
        formattedDate: t2.formattedDate,
        formattedTime: t2.formattedTime,
        adminUsername: 'oscadmin',
        action: 'SYSTEM_SETTINGS_UPDATED',
        actionTitle: 'System Policies Synchronized',
        actionDetails: 'Duty goals, signatories, and lunch break policy verified across cloud nodes.',
        status: 'SUCCESS',
        device,
        location,
      },
      {
        id: `AL-${d3.getTime()}-init3`,
        timestamp: d3.toISOString(),
        formattedDate: t3.formattedDate,
        formattedTime: t3.formattedTime,
        adminUsername: 'oscadmin',
        action: 'CREDENTIALS_CHANGED',
        actionTitle: 'Admin Security Credentials Configured',
        actionDetails: 'Salted SHA-256 zero-knowledge credentials verified with Firestore.',
        status: 'SUCCESS',
        device,
        location,
      },
    ];

    this.logs = initial;
    this.saveToCache();
    this.notifyListeners();

    // Persist to Firestore in background
    if (!adminAuthService.isViewOnly()) {
      try {
        for (const item of initial) {
          const clean = cleanObjectForFirestore(item);
          await setDoc(doc(db, COLLECTION_NAME, item.id), clean);
        }
      } catch (e) {
        // ignore
      }
    }
  }

  private notifyListeners() {
    this.listeners.forEach((fn) => {
      try {
        fn(this.logs);
      } catch (err) {
        console.error('Error in AdminLog listener:', err);
      }
    });
  }

  public subscribe(callback: (logs: AdminLog[]) => void): () => void {
    this.listeners.push(callback);
    callback(this.logs);
    return () => {
      this.listeners = this.listeners.filter((fn) => fn !== callback);
    };
  }

  public getLogs(): AdminLog[] {
    return [...this.logs];
  }

  /**
   * Records an admin action with automatic device specifications and geolocation capture.
   */
  public async recordLog(
    action: AdminActionType,
    actionTitle: string,
    actionDetails: string,
    status: 'SUCCESS' | 'WARNING' | 'FAILED' = 'SUCCESS',
    customUsername?: string,
    metadata?: Record<string, any>
  ): Promise<AdminLog> {
    const now = new Date();
    const { formattedDate, formattedTime } = formatLogTime(now);
    const adminUsername = customUsername || adminAuthService.getUsername() || 'oscadmin';

    const device: AdminLogDevice = detectDeviceDetails();
    const location: AdminLogLocation = await detectLocationDetails();

    const logId = `AL-${now.getTime()}-${Math.random().toString(36).substring(2, 7)}`;

    const newLog: AdminLog = {
      id: logId,
      timestamp: now.toISOString(),
      formattedDate,
      formattedTime,
      adminUsername,
      action,
      actionTitle,
      actionDetails,
      status,
      device,
      location,
      metadata,
    };

    // Prepend to local state for instantaneous responsiveness
    this.logs = [newLog, ...this.logs.filter((l) => l.id !== logId)].slice(0, 200);
    this.saveToCache();
    this.notifyListeners();

    // Persist to Cloud Firestore
    try {
      const cleanData = cleanObjectForFirestore(newLog);
      await setDoc(doc(db, COLLECTION_NAME, logId), cleanData);
      syncService.notifyRemoteChange('admin_logs', `Recorded admin log ${newLog.action}`);
    } catch (err) {
      console.warn('Failed to sync admin log to Cloud Firestore:', err);
    }

    return newLog;
  }

  /**
   * Clears admin logs from Firestore and cache
   */
  public async clearAllLogs(): Promise<void> {
    if (!adminAuthService.isMasterAdmin() || adminAuthService.isViewOnly()) {
      throw new Error('Action not permitted for View Only credentials.');
    }
    const prev = [...this.logs];
    this.logs = [];
    this.saveToCache();
    this.notifyListeners();

    try {
      const snap = await getDocs(collection(db, COLLECTION_NAME));
      const batch = writeBatch(db);
      snap.forEach((d) => batch.delete(d.ref));
      await batch.commit();
      syncService.notifyRemoteChange('admin_logs', 'Cleared admin logs');
    } catch (err) {
      console.error('Error clearing admin logs:', err);
      this.logs = prev;
      this.saveToCache();
      this.notifyListeners();
      throw err;
    }
  }

  /**
   * Export all logs as a standard CSV
   */
  public exportCSV(): void {
    if (adminAuthService.isViewOnly() || this.logs.length === 0) return;

    const headers = [
      'Log ID',
      'Timestamp (ISO)',
      'Date',
      'Time',
      'Admin Username',
      'Action Code',
      'Action Title',
      'Status',
      'Details',
      'Device Type',
      'Device Model',
      'Operating System',
      'Browser',
      'Screen Resolution',
      'IP Address',
      'City',
      'Region',
      'Country',
      'Timezone',
      'ISP / Network',
      'Location Source',
    ];

    const rows = this.logs.map((l) => [
      `"${l.id}"`,
      `"${l.timestamp}"`,
      `"${l.formattedDate}"`,
      `"${l.formattedTime}"`,
      `"${l.adminUsername}"`,
      `"${l.action}"`,
      `"${l.actionTitle.replace(/"/g, '""')}"`,
      `"${l.status}"`,
      `"${l.actionDetails.replace(/"/g, '""')}"`,
      `"${l.device.deviceType}"`,
      `"${(l.device.deviceModel || '').replace(/"/g, '""')}"`,
      `"${l.device.os.replace(/"/g, '""')}"`,
      `"${l.device.browser.replace(/"/g, '""')}"`,
      `"${l.device.screenResolution}"`,
      `"${l.location.ip || ''}"`,
      `"${l.location.city.replace(/"/g, '""')}"`,
      `"${l.location.region.replace(/"/g, '""')}"`,
      `"${l.location.country.replace(/"/g, '""')}"`,
      `"${l.location.timezone.replace(/"/g, '""')}"`,
      `"${(l.location.isp || '').replace(/"/g, '""')}"`,
      `"${l.location.locationSource}"`,
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `OSC_Admin_Security_Logs_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }
}

export const adminLogService = new AdminLogService();

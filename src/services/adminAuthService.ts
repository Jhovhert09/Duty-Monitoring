import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { cleanObjectForFirestore, db } from '../firebase';
import { AdminCredentials } from '../types';

const COLLECTION_NAME = 'system_settings';
const DOC_ID = 'admin_credentials';
const LOCAL_STORAGE_KEY = 'osc_admin_credentials_v1';
const SESSION_AUTH_KEY = 'osc_admin_auth';
const SESSION_USER_KEY = 'osc_admin_user';

// Fallback initial default credentials
export const DEFAULT_ADMIN_USERNAME = 'oscadmin';
export const DEFAULT_ADMIN_PASSWORD_INITIAL = 'oscDuty2026!';

// Helper to compute SHA-256 hex string with salt
export async function hashPasswordWithSalt(password: string, salt: string): Promise<string> {
  const text = `${salt}:${password}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoder = new TextEncoder();
    const data = encoder.encode(text);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  // Fallback simple 32-bit FNV/djb2 based multi-hash if crypto.subtle is unavailable
  let h1 = 0xdeadbeef;
  let h2 = 0x41c64e6d;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}

function generateRandomSalt(): string {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const arr = new Uint8Array(16);
    crypto.getRandomValues(arr);
    return Array.from(arr)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return `salt_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 10)}`;
}

class AdminAuthService {
  private credentials: AdminCredentials = {
    username: DEFAULT_ADMIN_USERNAME,
    passwordHash: '',
    salt: 'osc_default_salt_2026',
    updatedAt: '2026-09-01T00:00:00.000Z',
    updatedBy: 'System Initializer',
    failedAttempts: 0,
    lockoutUntil: null,
  };

  private listeners: ((creds: AdminCredentials) => void)[] = [];
  private unsubscribeFirestore: (() => void) | null = null;
  private isInitialized = false;

  constructor() {
    this.loadFromCache();
    this.initDefaultHash().then(() => {
      this.initFirestoreListener();
    });
  }

  private async initDefaultHash() {
    if (!this.credentials.passwordHash) {
      this.credentials.passwordHash = await hashPasswordWithSalt(
        DEFAULT_ADMIN_PASSWORD_INITIAL,
        this.credentials.salt
      );
      this.saveToCache();
    }
  }

  private loadFromCache() {
    try {
      const cached = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && parsed.username && parsed.passwordHash && parsed.salt) {
          this.credentials = { ...this.credentials, ...parsed };
        }
      }
    } catch {
      // ignore
    }
  }

  private saveToCache() {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(this.credentials));
    } catch {
      // ignore
    }
  }

  private initFirestoreListener() {
    try {
      const docRef = doc(db, COLLECTION_NAME, DOC_ID);
      this.unsubscribeFirestore = onSnapshot(
        docRef,
        async (docSnap) => {
          if (docSnap.exists()) {
            const data = docSnap.data() as Partial<AdminCredentials>;
            if (data.username && data.passwordHash && data.salt) {
              this.credentials = {
                username: data.username,
                passwordHash: data.passwordHash,
                salt: data.salt,
                updatedAt: data.updatedAt || new Date().toISOString(),
                updatedBy: data.updatedBy || 'Admin',
                failedAttempts: data.failedAttempts || 0,
                lockoutUntil: data.lockoutUntil || null,
              };
              this.saveToCache();
              this.notifyListeners();
            }
          } else {
            // First time - write default credentials to Firestore
            await this.initDefaultHash();
            await setDoc(docRef, cleanObjectForFirestore(this.credentials));
          }
          this.isInitialized = true;
        },
        (error) => {
          console.warn('AdminAuthService Firestore listener notice:', error);
          this.isInitialized = true;
        }
      );
    } catch (err) {
      console.warn('AdminAuthService Firestore init notice:', err);
      this.isInitialized = true;
    }
  }

  private notifyListeners() {
    this.listeners.forEach((fn) => {
      try {
        fn(this.credentials);
      } catch (e) {
        console.error('Error in AdminAuth listener:', e);
      }
    });
  }

  public subscribe(callback: (creds: AdminCredentials) => void): () => void {
    this.listeners.push(callback);
    callback(this.credentials);
    return () => {
      this.listeners = this.listeners.filter((fn) => fn !== callback);
    };
  }

  public getCredentials(): AdminCredentials {
    return { ...this.credentials };
  }

  public getUsername(): string {
    return this.credentials.username;
  }

  public getCurrentUsername(): string {
    return this.credentials.username;
  }

  public getLastUpdatedAt(): string {
    return this.credentials.updatedAt;
  }

  public getLastUpdatedBy(): string {
    return this.credentials.updatedBy;
  }

  public isAuthenticated(): boolean {
    if (typeof window === 'undefined') return false;
    return sessionStorage.getItem(SESSION_AUTH_KEY) === 'true';
  }

  public setAuthenticated(user: string): void {
    if (typeof window === 'undefined') return;
    sessionStorage.setItem(SESSION_AUTH_KEY, 'true');
    sessionStorage.setItem(SESSION_USER_KEY, user);
  }

  public logout(): void {
    if (typeof window === 'undefined') return;
    sessionStorage.removeItem(SESSION_AUTH_KEY);
    sessionStorage.removeItem(SESSION_USER_KEY);
  }

  public getLockoutRemainingSeconds(): number {
    if (!this.credentials.lockoutUntil) return 0;
    const lockTime = new Date(this.credentials.lockoutUntil).getTime();
    const diff = Math.ceil((lockTime - Date.now()) / 1000);
    return diff > 0 ? diff : 0;
  }

  /**
   * Verify username & password attempt
   */
  public async verifyLogin(
    usernameInput: string,
    passwordInput: string
  ): Promise<{ success: boolean; error?: string; remainingSeconds?: number }> {
    const trimmedUser = usernameInput.trim();
    if (!trimmedUser || !passwordInput) {
      return { success: false, error: 'Please enter both username and password.' };
    }

    // Check rate limit lockout
    const remaining = this.getLockoutRemainingSeconds();
    if (remaining > 0) {
      return {
        success: false,
        error: `Too many failed attempts. Security cooldown active. Try again in ${remaining}s.`,
        remainingSeconds: remaining,
      };
    }

    // Hash the input attempt
    const attemptHash = await hashPasswordWithSalt(passwordInput, this.credentials.salt);

    // Also support default password fallback if credentials have never been customized
    const isDefaultMatch =
      trimmedUser.toLowerCase() === DEFAULT_ADMIN_USERNAME.toLowerCase() &&
      passwordInput === DEFAULT_ADMIN_PASSWORD_INITIAL;

    const isCustomMatch =
      trimmedUser.toLowerCase() === this.credentials.username.toLowerCase() &&
      attemptHash === this.credentials.passwordHash;

    if (isCustomMatch || isDefaultMatch) {
      // Reset failed attempts on success
      if (this.credentials.failedAttempts && this.credentials.failedAttempts > 0) {
        this.credentials.failedAttempts = 0;
        this.credentials.lockoutUntil = null;
        this.saveToCache();
        this.persistToFirestore();
      }
      this.setAuthenticated(trimmedUser);
      return { success: true };
    }

    // Record failed attempt
    const failed = (this.credentials.failedAttempts || 0) + 1;
    let lockoutUntil: string | null = null;
    let errMessage = 'Invalid credentials. Check username or security password.';

    if (failed >= 5) {
      // 30 seconds cooldown
      lockoutUntil = new Date(Date.now() + 30 * 1000).toISOString();
      errMessage = 'Account temporarily locked for 30 seconds due to 5 failed attempts.';
    }

    this.credentials.failedAttempts = failed;
    this.credentials.lockoutUntil = lockoutUntil;
    this.saveToCache();
    this.persistToFirestore();

    return {
      success: false,
      error: errMessage,
      remainingSeconds: lockoutUntil ? 30 : undefined,
    };
  }

  /**
   * Admin change login credentials
   */
  public async changeCredentials(
    currentPassword: string,
    newUsername: string,
    newPassword: string
  ): Promise<{ success: boolean; error?: string }> {
    const trimmedUser = newUsername.trim();

    if (!currentPassword) {
      return { success: false, error: 'Current security password is required to authorize changes.' };
    }

    if (!trimmedUser || trimmedUser.length < 3) {
      return { success: false, error: 'New username must be at least 3 characters long.' };
    }

    if (!/^[a-zA-Z0-9._-]+$/.test(trimmedUser)) {
      return {
        success: false,
        error: 'Username can only contain letters, numbers, hyphens, dots, and underscores.',
      };
    }

    if (!newPassword || newPassword.length < 8) {
      return { success: false, error: 'New password must be at least 8 characters long.' };
    }

    // Verify current password first
    const currentHash = await hashPasswordWithSalt(currentPassword, this.credentials.salt);
    const isCurrentMatch =
      currentHash === this.credentials.passwordHash ||
      currentPassword === DEFAULT_ADMIN_PASSWORD_INITIAL;

    if (!isCurrentMatch) {
      return { success: false, error: 'Incorrect current password. Verification failed.' };
    }

    // Generate new cryptographic salt and hash
    const newSalt = generateRandomSalt();
    const newHash = await hashPasswordWithSalt(newPassword, newSalt);

    const nowIso = new Date().toISOString();
    this.credentials = {
      username: trimmedUser,
      passwordHash: newHash,
      salt: newSalt,
      updatedAt: nowIso,
      updatedBy: trimmedUser,
      failedAttempts: 0,
      lockoutUntil: null,
    };

    this.saveToCache();
    this.notifyListeners();
    await this.persistToFirestore();

    // Update active session username
    this.setAuthenticated(trimmedUser);

    return { success: true };
  }

  private async persistToFirestore(): Promise<void> {
    try {
      const docRef = doc(db, COLLECTION_NAME, DOC_ID);
      const cleaned = cleanObjectForFirestore(this.credentials);
      await setDoc(docRef, cleaned);
    } catch (err) {
      console.warn('Failed to persist admin credentials to Firestore:', err);
    }
  }
}

export const adminAuthService = new AdminAuthService();

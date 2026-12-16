import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  setDoc,
} from 'firebase/firestore';
import { cleanObjectForFirestore, db, isQuotaExceededError } from '../firebase';
import {
  AccessAccountRole,
  AdminAccessAccount,
  AdminCredentials,
} from '../types';
import { syncService } from './syncService';

const COLLECTION_NAME = 'system_settings';
const DOC_ID = 'admin_credentials';
const ACCESS_ACCOUNTS_COLLECTION = 'admin_access_accounts';
const LOCAL_STORAGE_KEY = 'osc_admin_credentials_v1';
const ACCESS_ACCOUNTS_LOCAL_KEY = 'osc_admin_access_accounts_v1';
const SESSION_AUTH_KEY = 'osc_admin_auth';
const SESSION_USER_KEY = 'osc_admin_user';
const SESSION_TYPE_KEY = 'osc_admin_account_type'; // 'master' | 'access'
const SESSION_ACCOUNT_ID_KEY = 'osc_admin_account_id';
const SESSION_ROLE_KEY = 'osc_admin_role';

// Fallback initial default credentials for Primary Master Admin
export const DEFAULT_ADMIN_USERNAME = 'oscadmin';
export const DEFAULT_ADMIN_PASSWORD_INITIAL = 'oscDuty2026!';

export type AdminAccountSessionType = 'master' | 'access';

export interface CreateAccessAccountInput {
  username: string;
  displayName: string;
  role: AccessAccountRole;
  department?: string;
  notes?: string;
  password: string;
}

export interface UpdateAccessAccountInput {
  displayName?: string;
  role?: AccessAccountRole;
  department?: string;
  notes?: string;
  active?: boolean;
  newPassword?: string;
}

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

  private accessAccounts: AdminAccessAccount[] = [];
  private unknownAttemptMap: Record<string, { failedAttempts: number; lockoutUntil: number | null }> = {};

  private listeners: ((creds: AdminCredentials) => void)[] = [];
  private accessAccountListeners: ((accounts: AdminAccessAccount[]) => void)[] = [];
  private initialSyncPromise: Promise<void>;
  private isRefreshing = false;

  constructor() {
    this.loadFromCache();
    this.loadAccessAccountsFromCache();
    this.initialSyncPromise = this.initDefaultHash().then(() => this.refreshFromFirestore());

    if (typeof window !== 'undefined') {
      syncService.onAreaRefresh('admin_auth', () => this.refreshFromFirestore());
      window.addEventListener('storage', (e) => {
        if (e.key === LOCAL_STORAGE_KEY && e.newValue) {
          this.loadFromCache();
          this.notifyListeners();
        } else if (e.key === ACCESS_ACCOUNTS_LOCAL_KEY && e.newValue) {
          this.loadAccessAccountsFromCache();
          this.notifyAccessAccountListeners();
        }
      });
    }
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

  private loadAccessAccountsFromCache() {
    try {
      const cached = localStorage.getItem(ACCESS_ACCOUNTS_LOCAL_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) {
          this.accessAccounts = parsed.filter(
            (a) => a && typeof a.id === 'string' && typeof a.username === 'string'
          );
        }
      }
    } catch {
      // ignore
    }
  }

  private saveAccessAccountsToCache() {
    try {
      localStorage.setItem(ACCESS_ACCOUNTS_LOCAL_KEY, JSON.stringify(this.accessAccounts));
    } catch {
      // ignore
    }
  }

  public async refreshFromFirestore(): Promise<void> {
    if (typeof window === 'undefined' || this.isRefreshing) return;
    this.isRefreshing = true;
    try {
      await Promise.all([
        this.fetchMasterCredentialsFromFirestore(),
        this.fetchAccessAccountsFromFirestore(),
      ]);
    } finally {
      this.isRefreshing = false;
    }
  }

  private async fetchMasterCredentialsFromFirestore() {
    try {
      const docRef = doc(db, COLLECTION_NAME, DOC_ID);
      const docSnap = await getDoc(docRef);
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
        await this.initDefaultHash();
        await setDoc(docRef, cleanObjectForFirestore(this.credentials));
      }
    } catch (err) {
      if (!isQuotaExceededError(err)) {
        console.warn('AdminAuthService fetch notice (using local cache):', err);
      }
    }
  }

  private async fetchAccessAccountsFromFirestore() {
    try {
      const colRef = collection(db, ACCESS_ACCOUNTS_COLLECTION);
      const snapshot = await getDocs(colRef);
      if (snapshot.empty && snapshot.metadata.fromCache && this.accessAccounts.length > 0) {
        return;
      }
      const fetched: AdminAccessAccount[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as Partial<AdminAccessAccount>;
        if (data && data.username && data.passwordHash && data.salt) {
          fetched.push({
            id: docSnap.id,
            username: data.username,
            displayName: data.displayName || data.username,
            role: (data.role as AccessAccountRole) || 'Staff Monitor',
            department: data.department || '',
            notes: data.notes || '',
            passwordHash: data.passwordHash,
            salt: data.salt,
            active: data.active !== false,
            createdAt: data.createdAt || new Date().toISOString(),
            createdBy: data.createdBy || this.credentials.username,
            updatedAt: data.updatedAt || new Date().toISOString(),
            updatedBy: data.updatedBy || this.credentials.username,
            lastLoginAt: data.lastLoginAt || null,
            failedAttempts: data.failedAttempts || 0,
            lockoutUntil: data.lockoutUntil || null,
          });
        }
      });
      fetched.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      this.accessAccounts = fetched;
      this.saveAccessAccountsToCache();
      this.notifyAccessAccountListeners();
    } catch (err) {
      if (!isQuotaExceededError(err)) {
        console.warn('AdminAuthService access accounts fetch notice:', err);
      }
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

  private notifyAccessAccountListeners() {
    const snapshot = this.getAccessAccounts();
    this.accessAccountListeners.forEach((fn) => {
      try {
        fn(snapshot);
      } catch (e) {
        console.error('Error in AccessAccounts listener:', e);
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

  public subscribeAccessAccounts(callback: (accounts: AdminAccessAccount[]) => void): () => void {
    this.accessAccountListeners.push(callback);
    callback(this.getAccessAccounts());
    return () => {
      this.accessAccountListeners = this.accessAccountListeners.filter((fn) => fn !== callback);
    };
  }

  public getCredentials(): AdminCredentials {
    return { ...this.credentials };
  }

  public getMasterUsername(): string {
    return this.credentials.username;
  }

  public getAccessAccounts(): AdminAccessAccount[] {
    return this.accessAccounts.map((a) => ({ ...a }));
  }

  public getUsername(): string {
    if (typeof window !== 'undefined' && this.isAuthenticated()) {
      const sessionUser = sessionStorage.getItem(SESSION_USER_KEY);
      if (sessionUser) return sessionUser;
    }
    return this.credentials.username;
  }

  public getCurrentUsername(): string {
    return this.getUsername();
  }

  public getCurrentAccountType(): AdminAccountSessionType {
    if (typeof window === 'undefined') return 'master';
    const storedType = sessionStorage.getItem(SESSION_TYPE_KEY);
    if (storedType === 'access') return 'access';
    return 'master';
  }

  public getCurrentAccountId(): string | null {
    if (typeof window === 'undefined') return null;
    return sessionStorage.getItem(SESSION_ACCOUNT_ID_KEY);
  }

  public getCurrentAccountRole(): string {
    if (typeof window !== 'undefined' && this.getCurrentAccountType() === 'access') {
      const accId = this.getCurrentAccountId();
      const found = this.accessAccounts.find((a) => a.id === accId);
      if (found) return found.role;
      return sessionStorage.getItem(SESSION_ROLE_KEY) || 'Staff Monitor';
    }
    return 'Master Admin';
  }

  public isMasterAdmin(): boolean {
    return this.getCurrentAccountType() === 'master';
  }

  public isViewOnly(): boolean {
    return (
      this.isAuthenticated() &&
      this.getCurrentAccountType() === 'access' &&
      this.getCurrentAccountRole() === 'View Only'
    );
  }

  public getCurrentAccessAccount(): AdminAccessAccount | null {
    if (this.getCurrentAccountType() !== 'access') return null;
    const accId = this.getCurrentAccountId();
    const sessionUser = this.getUsername();
    const match = this.accessAccounts.find(
      (a) => (accId && a.id === accId) || a.username.toLowerCase() === sessionUser.toLowerCase()
    );
    return match ? { ...match } : null;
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

  public setAuthenticated(
    user: string,
    accountType: AdminAccountSessionType = 'master',
    accountId: string | null = null,
    roleLabel = 'Master Admin'
  ): void {
    if (typeof window === 'undefined') return;
    sessionStorage.setItem(SESSION_AUTH_KEY, 'true');
    sessionStorage.setItem(SESSION_USER_KEY, user);
    sessionStorage.setItem(SESSION_TYPE_KEY, accountType);
    if (accountId) {
      sessionStorage.setItem(SESSION_ACCOUNT_ID_KEY, accountId);
    } else {
      sessionStorage.removeItem(SESSION_ACCOUNT_ID_KEY);
    }
    sessionStorage.setItem(SESSION_ROLE_KEY, roleLabel);
  }

  public logout(): void {
    if (typeof window === 'undefined') return;
    sessionStorage.removeItem(SESSION_AUTH_KEY);
    sessionStorage.removeItem(SESSION_USER_KEY);
    sessionStorage.removeItem(SESSION_TYPE_KEY);
    sessionStorage.removeItem(SESSION_ACCOUNT_ID_KEY);
    sessionStorage.removeItem(SESSION_ROLE_KEY);
  }

  private getRemainingFromIso(lockoutUntil?: string | null): number {
    if (!lockoutUntil) return 0;
    const lockTime = new Date(lockoutUntil).getTime();
    const diff = Math.ceil((lockTime - Date.now()) / 1000);
    return diff > 0 ? diff : 0;
  }

  public getLockoutRemainingSeconds(usernameInput?: string): number {
    const trimmed = usernameInput?.trim().toLowerCase();
    if (trimmed) {
      const isMasterTarget =
        trimmed === this.credentials.username.toLowerCase() ||
        (this.credentials.updatedBy === 'System Initializer' &&
          trimmed === DEFAULT_ADMIN_USERNAME.toLowerCase());
      if (isMasterTarget) {
        return this.getRemainingFromIso(this.credentials.lockoutUntil);
      }
      const matchedAcc = this.accessAccounts.find((a) => a.username.toLowerCase() === trimmed);
      if (matchedAcc) {
        return this.getRemainingFromIso(matchedAcc.lockoutUntil);
      }
      const unknownRecord = this.unknownAttemptMap[trimmed];
      if (unknownRecord?.lockoutUntil) {
        const diff = Math.ceil((unknownRecord.lockoutUntil - Date.now()) / 1000);
        return diff > 0 ? diff : 0;
      }
      return 0;
    }
    return this.getRemainingFromIso(this.credentials.lockoutUntil);
  }

  private matchesMasterUsername(trimmedLower: string): boolean {
    if (trimmedLower === this.credentials.username.toLowerCase()) return true;
    if (
      this.credentials.updatedBy === 'System Initializer' &&
      trimmedLower === DEFAULT_ADMIN_USERNAME.toLowerCase()
    ) {
      return true;
    }
    return false;
  }

  /**
   * Verify username & password attempt across Master Admin and isolated Admin Access Accounts
   */
  public async verifyLogin(
    usernameInput: string,
    passwordInput: string
  ): Promise<{
    success: boolean;
    error?: string;
    remainingSeconds?: number;
    accountType?: AdminAccountSessionType;
    role?: string;
  }> {
    const trimmedUser = usernameInput.trim();
    const lowerUser = trimmedUser.toLowerCase();

    if (!trimmedUser || !passwordInput) {
      return { success: false, error: 'Please enter both username and password.' };
    }

    // Wait for initial Firestore credentials & access accounts fetch on cold browser start
    await Promise.race([
      this.initialSyncPromise,
      new Promise<void>((resolve) => setTimeout(resolve, 3000)),
    ]);

    // 1. Master Admin Login Path (completely isolated from access accounts)
    if (this.matchesMasterUsername(lowerUser)) {
      const remaining = this.getRemainingFromIso(this.credentials.lockoutUntil);
      if (remaining > 0) {
        return {
          success: false,
          error: `Too many failed attempts. Security cooldown active. Try again in ${remaining}s.`,
          remainingSeconds: remaining,
        };
      }

      const attemptHash = await hashPasswordWithSalt(passwordInput, this.credentials.salt);
      const isUncustomizedDefaultMatch =
        this.credentials.updatedBy === 'System Initializer' &&
        lowerUser === DEFAULT_ADMIN_USERNAME.toLowerCase() &&
        passwordInput === DEFAULT_ADMIN_PASSWORD_INITIAL;
      const isCustomMatch =
        lowerUser === this.credentials.username.toLowerCase() &&
        attemptHash === this.credentials.passwordHash;

      if (isCustomMatch || isUncustomizedDefaultMatch) {
        if (this.credentials.failedAttempts && this.credentials.failedAttempts > 0) {
          this.credentials.failedAttempts = 0;
          this.credentials.lockoutUntil = null;
          this.saveToCache();
          this.persistToFirestore();
        }
        this.setAuthenticated(this.credentials.username, 'master', null, 'Master Admin');
        return { success: true, accountType: 'master', role: 'Master Admin' };
      }

      const failed = (this.credentials.failedAttempts || 0) + 1;
      let lockoutUntil: string | null = null;
      let errMessage = 'Invalid credentials. Check username or security password.';

      if (failed >= 5) {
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

    // 2. Created Account Access Credentials Path (isolated per-account lockout & session)
    const matchedAccount = this.accessAccounts.find(
      (a) => a.username.toLowerCase() === lowerUser
    );

    if (matchedAccount) {
      const remaining = this.getRemainingFromIso(matchedAccount.lockoutUntil);
      if (remaining > 0) {
        return {
          success: false,
          error: `Too many failed attempts for "${matchedAccount.username}". Try again in ${remaining}s.`,
          remainingSeconds: remaining,
        };
      }

      if (!matchedAccount.active) {
        return {
          success: false,
          error: `Access account "${matchedAccount.username}" is currently disabled. Contact the Master Admin.`,
        };
      }

      const attemptHash = await hashPasswordWithSalt(passwordInput, matchedAccount.salt);
      if (attemptHash === matchedAccount.passwordHash) {
        const updated: AdminAccessAccount = {
          ...matchedAccount,
          failedAttempts: 0,
          lockoutUntil: null,
          lastLoginAt: new Date().toISOString(),
        };
        this.accessAccounts = this.accessAccounts.map((a) =>
          a.id === matchedAccount.id ? updated : a
        );
        this.saveAccessAccountsToCache();
        this.notifyAccessAccountListeners();
        this.persistAccessAccountToFirestore(updated);

        this.setAuthenticated(
          matchedAccount.username,
          'access',
          matchedAccount.id,
          matchedAccount.role
        );
        return {
          success: true,
          accountType: 'access',
          role: matchedAccount.role,
        };
      }

      const failed = (matchedAccount.failedAttempts || 0) + 1;
      let lockoutUntil: string | null = null;
      let errMessage = 'Invalid credentials. Check username or security password.';
      if (failed >= 5) {
        lockoutUntil = new Date(Date.now() + 30 * 1000).toISOString();
        errMessage = `Access account "${matchedAccount.username}" locked for 30s due to 5 failed attempts.`;
      }

      const updated: AdminAccessAccount = {
        ...matchedAccount,
        failedAttempts: failed,
        lockoutUntil,
      };
      this.accessAccounts = this.accessAccounts.map((a) =>
        a.id === matchedAccount.id ? updated : a
      );
      this.saveAccessAccountsToCache();
      this.notifyAccessAccountListeners();
      this.persistAccessAccountToFirestore(updated);

      return {
        success: false,
        error: errMessage,
        remainingSeconds: lockoutUntil ? 30 : undefined,
      };
    }

    // 3. Unrecognized username — ephemeral lockout (NEVER affects Master Admin credentials)
    const unknownState = this.unknownAttemptMap[lowerUser] || {
      failedAttempts: 0,
      lockoutUntil: null,
    };
    if (unknownState.lockoutUntil && unknownState.lockoutUntil > Date.now()) {
      const remaining = Math.ceil((unknownState.lockoutUntil - Date.now()) / 1000);
      return {
        success: false,
        error: `Too many failed attempts. Try again in ${remaining}s.`,
        remainingSeconds: remaining,
      };
    }

    const nextFailed = unknownState.failedAttempts + 1;
    const nextLockout = nextFailed >= 5 ? Date.now() + 30 * 1000 : null;
    this.unknownAttemptMap[lowerUser] = {
      failedAttempts: nextLockout ? 0 : nextFailed,
      lockoutUntil: nextLockout,
    };

    return {
      success: false,
      error: nextLockout
        ? 'Too many failed attempts. Security cooldown active for 30 seconds.'
        : 'Invalid credentials. Check username or security password.',
      remainingSeconds: nextLockout ? 30 : undefined,
    };
  }

  /**
   * Master Admin: change Master Admin login credentials (never allowed from delegated access accounts)
   */
  public async changeCredentials(
    currentPassword: string,
    newUsername: string,
    newPassword: string
  ): Promise<{ success: boolean; error?: string }> {
    if (!this.isAuthenticated() || !this.isMasterAdmin()) {
      return {
        success: false,
        error: 'Only the Master Admin can modify primary administrator login credentials.',
      };
    }

    const trimmedUser = newUsername.trim();

    if (!currentPassword) {
      return { success: false, error: 'Current security password is required to authorize changes.' };
    }

    if (!trimmedUser || trimmedUser.length < 3 || trimmedUser.length > 40) {
      return { success: false, error: 'New username must be between 3 and 40 characters long.' };
    }

    if (!/^[a-zA-Z0-9._-]+$/.test(trimmedUser)) {
      return {
        success: false,
        error: 'Username can only contain letters, numbers, hyphens, dots, and underscores.',
      };
    }

    // Prevent colliding with an existing access account username
    const conflictingAccessAccount = this.accessAccounts.find(
      (a) => a.username.toLowerCase() === trimmedUser.toLowerCase()
    );
    if (conflictingAccessAccount) {
      return {
        success: false,
        error: `Username "${trimmedUser}" is already assigned to an Access Account. Choose a distinct Master Admin username.`,
      };
    }

    if (!newPassword || newPassword.length < 8 || newPassword.length > 128) {
      return { success: false, error: 'New password must be between 8 and 128 characters long.' };
    }

    const currentHash = await hashPasswordWithSalt(currentPassword, this.credentials.salt);
    const isCurrentMatch =
      currentHash === this.credentials.passwordHash ||
      (this.credentials.updatedBy === 'System Initializer' &&
        currentPassword === DEFAULT_ADMIN_PASSWORD_INITIAL);

    if (!isCurrentMatch) {
      return { success: false, error: 'Incorrect current password. Verification failed.' };
    }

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

    this.setAuthenticated(trimmedUser, 'master', null, 'Master Admin');

    return { success: true };
  }

  /**
   * Delegated Access Account: change ONLY own password without touching Master Admin credentials
   */
  public async changeOwnAccessPassword(
    currentPassword: string,
    newPassword: string
  ): Promise<{ success: boolean; error?: string }> {
    const account = this.getCurrentAccessAccount();
    if (!this.isAuthenticated() || !account) {
      return { success: false, error: 'Active access account session not found.' };
    }

    if (account.role === 'View Only') {
      return {
        success: false,
        error: 'View Only credentials cannot modify passwords or perform actions.',
      };
    }

    if (!currentPassword) {
      return { success: false, error: 'Current password is required to verify this update.' };
    }

    if (!newPassword || newPassword.length < 8 || newPassword.length > 128) {
      return { success: false, error: 'New password must be between 8 and 128 characters long.' };
    }

    const currentHash = await hashPasswordWithSalt(currentPassword, account.salt);
    if (currentHash !== account.passwordHash) {
      return { success: false, error: 'Incorrect current password. Verification failed.' };
    }

    const newSalt = generateRandomSalt();
    const newHash = await hashPasswordWithSalt(newPassword, newSalt);
    const nowIso = new Date().toISOString();

    const updated: AdminAccessAccount = {
      ...account,
      salt: newSalt,
      passwordHash: newHash,
      updatedAt: nowIso,
      updatedBy: account.username,
      failedAttempts: 0,
      lockoutUntil: null,
    };

    this.accessAccounts = this.accessAccounts.map((a) => (a.id === updated.id ? updated : a));
    this.saveAccessAccountsToCache();
    this.notifyAccessAccountListeners();
    await this.persistAccessAccountToFirestore(updated);

    return { success: true };
  }

  /**
   * Create a new isolated Account Access Credential without affecting Master Admin login credentials
   */
  public async createAccessAccount(
    input: CreateAccessAccountInput
  ): Promise<{ success: boolean; error?: string; account?: AdminAccessAccount }> {
    if (!this.isAuthenticated() || !this.isMasterAdmin()) {
      return {
        success: false,
        error: 'Only the Master Admin can create new Account Access Credentials.',
      };
    }

    const trimmedUser = input.username.trim();
    const trimmedDisplay = input.displayName.trim();
    const trimmedDept = (input.department || '').trim().slice(0, 80);
    const trimmedNotes = (input.notes || '').trim().slice(0, 250);

    if (!trimmedUser || trimmedUser.length < 3 || trimmedUser.length > 40) {
      return { success: false, error: 'Access username must be between 3 and 40 characters.' };
    }

    if (!/^[a-zA-Z0-9._-]+$/.test(trimmedUser)) {
      return {
        success: false,
        error: 'Username can only contain letters, numbers, dots, hyphens, and underscores.',
      };
    }

    // Strict isolation check: prevent colliding with Master Admin or existing access accounts
    const lowerUser = trimmedUser.toLowerCase();
    if (
      lowerUser === this.credentials.username.toLowerCase() ||
      lowerUser === DEFAULT_ADMIN_USERNAME.toLowerCase()
    ) {
      return {
        success: false,
        error: `Username "${trimmedUser}" is reserved for the Master Admin and cannot be reused.`,
      };
    }

    if (this.accessAccounts.some((a) => a.username.toLowerCase() === lowerUser)) {
      return {
        success: false,
        error: `Access username "${trimmedUser}" already exists. Please choose another username.`,
      };
    }

    if (!trimmedDisplay || trimmedDisplay.length < 2 || trimmedDisplay.length > 80) {
      return { success: false, error: 'Display name must be between 2 and 80 characters.' };
    }

    if (!input.password || input.password.length < 8 || input.password.length > 128) {
      return { success: false, error: 'Access password must be between 8 and 128 characters.' };
    }

    const validRoles: AccessAccountRole[] = ['Co-Admin', 'Duty Officer', 'Staff Monitor', 'View Only'];
    const role: AccessAccountRole = validRoles.includes(input.role) ? input.role : 'Duty Officer';

    const salt = generateRandomSalt();
    const passwordHash = await hashPasswordWithSalt(input.password, salt);
    const nowIso = new Date().toISOString();
    const creator = this.getMasterUsername();
    const id = `ACC-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;

    const newAccount: AdminAccessAccount = {
      id,
      username: trimmedUser,
      displayName: trimmedDisplay,
      role,
      department: trimmedDept,
      notes: trimmedNotes,
      passwordHash,
      salt,
      active: true,
      createdAt: nowIso,
      createdBy: creator,
      updatedAt: nowIso,
      updatedBy: creator,
      lastLoginAt: null,
      failedAttempts: 0,
      lockoutUntil: null,
    };

    // Important: NEVER modify this.credentials or current active sessionStorage
    this.accessAccounts = [newAccount, ...this.accessAccounts];
    this.saveAccessAccountsToCache();
    this.notifyAccessAccountListeners();
    await this.persistAccessAccountToFirestore(newAccount);

    return { success: true, account: { ...newAccount } };
  }

  /**
   * Update an existing Account Access Credential (profile, role, status, or reset password)
   */
  public async updateAccessAccount(
    id: string,
    updates: UpdateAccessAccountInput
  ): Promise<{ success: boolean; error?: string; account?: AdminAccessAccount }> {
    if (!this.isAuthenticated() || !this.isMasterAdmin()) {
      return {
        success: false,
        error: 'Only the Master Admin can modify Account Access Credentials.',
      };
    }

    const existing = this.accessAccounts.find((a) => a.id === id);
    if (!existing) {
      return { success: false, error: 'Access account not found.' };
    }

    const nextDisplay =
      updates.displayName !== undefined ? updates.displayName.trim() : existing.displayName;
    if (!nextDisplay || nextDisplay.length < 2 || nextDisplay.length > 80) {
      return { success: false, error: 'Display name must be between 2 and 80 characters.' };
    }

    let nextSalt = existing.salt;
    let nextHash = existing.passwordHash;
    let nextFailedAttempts = existing.failedAttempts || 0;
    let nextLockoutUntil = existing.lockoutUntil || null;

    if (updates.newPassword && updates.newPassword.length > 0) {
      if (updates.newPassword.length < 8 || updates.newPassword.length > 128) {
        return { success: false, error: 'New password must be between 8 and 128 characters.' };
      }
      nextSalt = generateRandomSalt();
      nextHash = await hashPasswordWithSalt(updates.newPassword, nextSalt);
      nextFailedAttempts = 0;
      nextLockoutUntil = null;
    }

    const validRoles: AccessAccountRole[] = ['Co-Admin', 'Duty Officer', 'Staff Monitor', 'View Only'];
    const nextRole =
      updates.role && validRoles.includes(updates.role) ? updates.role : existing.role;

    const updatedAccount: AdminAccessAccount = {
      ...existing,
      displayName: nextDisplay,
      role: nextRole,
      department:
        updates.department !== undefined
          ? updates.department.trim().slice(0, 80)
          : existing.department || '',
      notes:
        updates.notes !== undefined ? updates.notes.trim().slice(0, 250) : existing.notes || '',
      active: updates.active !== undefined ? updates.active : existing.active,
      salt: nextSalt,
      passwordHash: nextHash,
      failedAttempts: nextFailedAttempts,
      lockoutUntil: nextLockoutUntil,
      updatedAt: new Date().toISOString(),
      updatedBy: this.getMasterUsername(),
    };

    this.accessAccounts = this.accessAccounts.map((a) => (a.id === id ? updatedAccount : a));
    this.saveAccessAccountsToCache();
    this.notifyAccessAccountListeners();
    await this.persistAccessAccountToFirestore(updatedAccount);

    return { success: true, account: { ...updatedAccount } };
  }

  public async toggleAccessAccountStatus(
    id: string,
    active: boolean
  ): Promise<{ success: boolean; error?: string; account?: AdminAccessAccount }> {
    return this.updateAccessAccount(id, { active });
  }

  public async deleteAccessAccount(id: string): Promise<{ success: boolean; error?: string }> {
    if (!this.isAuthenticated() || !this.isMasterAdmin()) {
      return {
        success: false,
        error: 'Only the Master Admin can delete Account Access Credentials.',
      };
    }

    const existing = this.accessAccounts.find((a) => a.id === id);
    if (!existing) {
      return { success: false, error: 'Access account not found.' };
    }

    this.accessAccounts = this.accessAccounts.filter((a) => a.id !== id);
    this.saveAccessAccountsToCache();
    this.notifyAccessAccountListeners();

    try {
      await deleteDoc(doc(db, ACCESS_ACCOUNTS_COLLECTION, id));
      syncService.notifyRemoteChange('admin_auth', `Deleted access account ${id}`);
    } catch (err) {
      console.warn('Failed to delete access account from Firestore:', err);
      return { success: false, error: 'Failed to delete access account from cloud database.' };
    }

    return { success: true };
  }

  private async persistToFirestore(): Promise<void> {
    try {
      const docRef = doc(db, COLLECTION_NAME, DOC_ID);
      const cleaned = cleanObjectForFirestore(this.credentials);
      await setDoc(docRef, cleaned);
      syncService.notifyRemoteChange('admin_auth', 'Updated admin credentials');
    } catch (err) {
      console.warn('Failed to persist admin credentials to Firestore:', err);
    }
  }

  private async persistAccessAccountToFirestore(account: AdminAccessAccount): Promise<void> {
    try {
      const docRef = doc(db, ACCESS_ACCOUNTS_COLLECTION, account.id);
      const cleaned = cleanObjectForFirestore(account);
      await setDoc(docRef, cleaned);
      syncService.notifyRemoteChange('admin_auth', `Updated access account ${account.username}`);
    } catch (err) {
      console.warn('Failed to persist admin access account to Firestore:', err);
    }
  }
}

export const adminAuthService = new AdminAuthService();

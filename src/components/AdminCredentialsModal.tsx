import React, { useEffect, useState } from 'react';
import {
  X,
  KeyRound,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  Lock,
  Eye,
  EyeOff,
  Sparkles,
  RefreshCw,
  Copy,
  Check,
  UserPlus,
  Users,
  Shield,
  Trash2,
  Edit3,
  Power,
  Building2,
  Clock,
} from 'lucide-react';
import { adminAuthService } from '../services/adminAuthService';
import { adminLogService } from '../services/adminLogService';
import { AccessAccountRole, AdminAccessAccount } from '../types';

interface AdminCredentialsModalProps {
  onClose: () => void;
  onSuccessNotice?: (message: string) => void;
  initialTab?: 'accounts' | 'master';
}

function generateSecureRandomPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*?';
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const arr = new Uint32Array(14);
    crypto.getRandomValues(arr);
    return Array.from(arr)
      .map((n) => chars.charAt(n % chars.length))
      .join('');
  }
  let generated = '';
  for (let i = 0; i < 14; i++) {
    generated += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return generated;
}

function computePasswordStrength(password: string) {
  const hasMinLen = password.length >= 8;
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  const hasSpecial = /[^A-Za-z0-9]/.test(password);
  const passedCount = [hasMinLen, hasUpper, hasLower, hasNumber, hasSpecial].filter(Boolean).length;
  const score = password ? Math.min(100, Math.round((passedCount / 5) * 100)) : 0;

  let label = 'Very Weak';
  let color = 'text-red-400';
  let bar = 'bg-red-500';
  if (score > 80) {
    label = 'Highly Secure';
    color = 'text-emerald-300';
    bar = 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.6)]';
  } else if (score > 60) {
    label = 'Strong';
    color = 'text-emerald-400';
    bar = 'bg-emerald-500';
  } else if (score > 40) {
    label = 'Moderate';
    color = 'text-yellow-400';
    bar = 'bg-yellow-500';
  } else if (score > 20) {
    label = 'Weak';
    color = 'text-orange-400';
    bar = 'bg-orange-500';
  }

  return { hasMinLen, hasUpper, hasLower, hasNumber, hasSpecial, score, label, color, bar };
}

export const AdminCredentialsModal: React.FC<AdminCredentialsModalProps> = ({
  onClose,
  onSuccessNotice,
  initialTab = 'accounts',
}) => {
  const isMaster = adminAuthService.isMasterAdmin();
  const isViewOnly = adminAuthService.isViewOnly();
  const masterUsername = adminAuthService.getMasterUsername();
  const currentAccessAccount = adminAuthService.getCurrentAccessAccount();

  const [activeTab, setActiveTab] = useState<'accounts' | 'master'>(initialTab);
  const [accessAccounts, setAccessAccounts] = useState<AdminAccessAccount[]>(() =>
    adminAuthService.getAccessAccounts()
  );

  // Subscribe to live access accounts updates
  useEffect(() => {
    const unsub = adminAuthService.subscribeAccessAccounts((updated) => {
      setAccessAccounts(updated);
    });
    return () => unsub();
  }, []);

  // =============================================================
  // MASTER ADMIN CREDENTIALS FORM STATE
  // =============================================================
  const currentCredentials = adminAuthService.getCredentials();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newUsername, setNewUsername] = useState(currentCredentials.username);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPass, setShowCurrentPass] = useState(false);
  const [showNewPass, setShowNewPass] = useState(false);
  const [showConfirmPass, setShowConfirmPass] = useState(false);
  const [isSubmittingMaster, setIsSubmittingMaster] = useState(false);
  const [masterError, setMasterError] = useState<string | null>(null);
  const [masterSuccess, setMasterSuccess] = useState<string | null>(null);
  const [copiedMasterKey, setCopiedMasterKey] = useState(false);

  // =============================================================
  // CREATE NEW ACCESS ACCOUNT FORM STATE
  // =============================================================
  const [showCreateForm, setShowCreateForm] = useState(true);
  const [accUsername, setAccUsername] = useState('');
  const [accDisplayName, setAccDisplayName] = useState('');
  const [accRole, setAccRole] = useState<AccessAccountRole>('Duty Officer');
  const [accDepartment, setAccDepartment] = useState('');
  const [accNotes, setAccNotes] = useState('');
  const [accPassword, setAccPassword] = useState('');
  const [accConfirmPassword, setAccConfirmPassword] = useState('');
  const [showAccPass, setShowAccPass] = useState(false);
  const [showAccConfirmPass, setShowAccConfirmPass] = useState(false);
  const [copiedAccPass, setCopiedAccPass] = useState(false);
  const [isCreatingAcc, setIsCreatingAcc] = useState(false);
  const [accError, setAccError] = useState<string | null>(null);
  const [accSuccess, setAccSuccess] = useState<string | null>(null);

  // =============================================================
  // EDIT / RESET PASSWORD / DELETE ACCESS ACCOUNT STATE
  // =============================================================
  const [editingAccountId, setEditingAccountId] = useState<string | null>(null);
  const [editDisplayName, setEditDisplayName] = useState('');
  const [editRole, setEditRole] = useState<AccessAccountRole>('Duty Officer');
  const [editDepartment, setEditDepartment] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editNewPassword, setEditNewPassword] = useState('');
  const [showEditPassword, setShowEditPassword] = useState(false);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyAccountId, setBusyAccountId] = useState<string | null>(null);

  // =============================================================
  // DELEGATED USER OWN PASSWORD UPDATE STATE
  // =============================================================
  const [ownCurrentPass, setOwnCurrentPass] = useState('');
  const [ownNewPass, setOwnNewPass] = useState('');
  const [ownConfirmPass, setOwnConfirmPass] = useState('');
  const [showOwnCurrent, setShowOwnCurrent] = useState(false);
  const [showOwnNew, setShowOwnNew] = useState(false);
  const [isUpdatingOwn, setIsUpdatingOwn] = useState(false);
  const [ownError, setOwnError] = useState<string | null>(null);
  const [ownSuccess, setOwnSuccess] = useState<string | null>(null);

  const masterStrength = computePasswordStrength(newPassword);
  const accStrength = computePasswordStrength(accPassword);
  const ownStrength = computePasswordStrength(ownNewPass);

  const handleCopyText = async (text: string, setCopied: (v: boolean) => void) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  // Master Admin Credentials Submit
  const handleMasterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMasterError(null);
    setMasterSuccess(null);

    if (!currentPassword) {
      setMasterError('Please provide your current security password to authorize this change.');
      return;
    }

    if (!newUsername.trim() || newUsername.trim().length < 3) {
      setMasterError('Master Admin username must be at least 3 characters long.');
      return;
    }

    if (!newPassword || newPassword.length < 8) {
      setMasterError('New password must be at least 8 characters long.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setMasterError('New password and confirmation password do not match.');
      return;
    }

    setIsSubmittingMaster(true);
    try {
      const res = await adminAuthService.changeCredentials(
        currentPassword,
        newUsername.trim(),
        newPassword
      );

      if (!res.success) {
        setMasterError(res.error || 'Failed to update credentials.');
        return;
      }

      setMasterSuccess('Master Admin credentials successfully updated and synchronized across all devices!');
      adminLogService.recordLog(
        'CREDENTIALS_CHANGED',
        'Master Admin Credentials Changed',
        `Master Admin username updated to "${newUsername.trim()}". Salted SHA-256 credentials synchronized.`,
        'SUCCESS',
        newUsername.trim()
      );
      onSuccessNotice?.(`Master Admin credentials updated (Username: ${newUsername.trim()}).`);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setMasterError(err instanceof Error ? err.message : 'Error changing credentials.');
    } finally {
      setIsSubmittingMaster(false);
    }
  };

  // Create Account Access Credential Submit
  const handleCreateAccessAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setAccError(null);
    setAccSuccess(null);

    const trimmedUser = accUsername.trim();
    if (!trimmedUser || trimmedUser.length < 3) {
      setAccError('Access username must be at least 3 characters long.');
      return;
    }

    if (!accDisplayName.trim() || accDisplayName.trim().length < 2) {
      setAccError('Please provide a full name or personnel label.');
      return;
    }

    if (!accPassword || accPassword.length < 8) {
      setAccError('Access password must be at least 8 characters long.');
      return;
    }

    if (accPassword !== accConfirmPassword) {
      setAccError('Access password and confirmation do not match.');
      return;
    }

    setIsCreatingAcc(true);
    try {
      const res = await adminAuthService.createAccessAccount({
        username: trimmedUser,
        displayName: accDisplayName.trim(),
        role: accRole,
        department: accDepartment.trim(),
        notes: accNotes.trim(),
        password: accPassword,
      });

      if (!res.success || !res.account) {
        setAccError(res.error || 'Unable to create access account.');
        return;
      }

      adminLogService.recordLog(
        'ACCESS_ACCOUNT_CREATED',
        'Account Access Credential Created',
        `Created ${res.account.role} access account "@${res.account.username}" (${res.account.displayName}) without modifying Master Admin login credentials.`,
        'SUCCESS',
        masterUsername
      );

      setAccSuccess(
        `Access account "@${res.account.username}" (${res.account.role}) created! Master Admin credentials remain unchanged.`
      );
      onSuccessNotice?.(
        `Access account "@${res.account.username}" created without affecting Master Admin login.`
      );

      setAccUsername('');
      setAccDisplayName('');
      setAccDepartment('');
      setAccNotes('');
      setAccPassword('');
      setAccConfirmPassword('');
    } catch (err) {
      setAccError(err instanceof Error ? err.message : 'Error creating access account.');
    } finally {
      setIsCreatingAcc(false);
    }
  };

  const openEditAccount = (acc: AdminAccessAccount) => {
    setEditingAccountId(acc.id);
    setEditDisplayName(acc.displayName);
    setEditRole(acc.role);
    setEditDepartment(acc.department || '');
    setEditNotes(acc.notes || '');
    setEditNewPassword('');
    setShowEditPassword(false);
    setConfirmDeleteId(null);
    setAccError(null);
    setAccSuccess(null);
  };

  const handleSaveAccountEdit = async (acc: AdminAccessAccount) => {
    setAccError(null);
    setAccSuccess(null);
    setIsSavingEdit(true);
    try {
      const res = await adminAuthService.updateAccessAccount(acc.id, {
        displayName: editDisplayName.trim(),
        role: editRole,
        department: editDepartment.trim(),
        notes: editNotes.trim(),
        newPassword: editNewPassword.trim() ? editNewPassword : undefined,
      });
      if (!res.success || !res.account) {
        setAccError(res.error || 'Failed to update access account.');
        return;
      }

      const pwdChangedText = editNewPassword.trim() ? ' New password assigned.' : '';
      adminLogService.recordLog(
        'ACCESS_ACCOUNT_UPDATED',
        'Access Account Updated',
        `Updated access account "@${res.account.username}" (${res.account.role}).${pwdChangedText}`,
        'SUCCESS',
        masterUsername
      );
      setAccSuccess(`Saved updates for "@${res.account.username}".`);
      onSuccessNotice?.(`Updated access account "@${res.account.username}".`);
      setEditingAccountId(null);
      setEditNewPassword('');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleToggleAccountStatus = async (acc: AdminAccessAccount) => {
    setAccError(null);
    setAccSuccess(null);
    setBusyAccountId(acc.id);
    try {
      const nextActive = !acc.active;
      const res = await adminAuthService.toggleAccessAccountStatus(acc.id, nextActive);
      if (!res.success) {
        setAccError(res.error || 'Failed to update account status.');
        return;
      }
      adminLogService.recordLog(
        'ACCESS_ACCOUNT_STATUS_TOGGLED',
        nextActive ? 'Access Account Enabled' : 'Access Account Disabled',
        `Access account "@${acc.username}" was ${nextActive ? 'enabled' : 'disabled'}.`,
        nextActive ? 'SUCCESS' : 'WARNING',
        masterUsername
      );
      setAccSuccess(
        `Account "@${acc.username}" is now ${nextActive ? 'ACTIVE' : 'DISABLED'}.`
      );
    } finally {
      setBusyAccountId(null);
    }
  };

  const handleDeleteAccount = async (acc: AdminAccessAccount) => {
    setAccError(null);
    setAccSuccess(null);
    setBusyAccountId(acc.id);
    try {
      const res = await adminAuthService.deleteAccessAccount(acc.id);
      if (!res.success) {
        setAccError(res.error || 'Failed to delete access account.');
        return;
      }
      adminLogService.recordLog(
        'ACCESS_ACCOUNT_DELETED',
        'Access Account Deleted',
        `Permanently deleted access account "@${acc.username}" (${acc.displayName}). Master Admin login unaffected.`,
        'WARNING',
        masterUsername
      );
      setAccSuccess(`Deleted access account "@${acc.username}".`);
      onSuccessNotice?.(`Access account "@${acc.username}" deleted.`);
      setConfirmDeleteId(null);
      if (editingAccountId === acc.id) setEditingAccountId(null);
    } finally {
      setBusyAccountId(null);
    }
  };

  // Delegated Access Account: update own password only
  const handleOwnPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setOwnError(null);
    setOwnSuccess(null);

    if (!ownCurrentPass) {
      setOwnError('Please enter your current password.');
      return;
    }
    if (!ownNewPass || ownNewPass.length < 8) {
      setOwnError('New password must be at least 8 characters long.');
      return;
    }
    if (ownNewPass !== ownConfirmPass) {
      setOwnError('New password and confirmation do not match.');
      return;
    }

    setIsUpdatingOwn(true);
    try {
      const res = await adminAuthService.changeOwnAccessPassword(ownCurrentPass, ownNewPass);
      if (!res.success) {
        setOwnError(res.error || 'Unable to update your password.');
        return;
      }
      const myUser = adminAuthService.getUsername();
      adminLogService.recordLog(
        'CREDENTIALS_CHANGED',
        'Access Account Password Updated',
        `Delegated account "@${myUser}" updated its own password. Master Admin credentials unaffected.`,
        'SUCCESS',
        myUser
      );
      setOwnSuccess('Your access password has been updated!');
      onSuccessNotice?.(`Password updated for "@${myUser}".`);
      setOwnCurrentPass('');
      setOwnNewPass('');
      setOwnConfirmPass('');
    } finally {
      setIsUpdatingOwn(false);
    }
  };

  const activeAccountsCount = accessAccounts.filter((a) => a.active).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm">
      <div className="w-full max-w-2xl bg-neutral-900 neon-border-purple rounded-2xl shadow-2xl overflow-hidden flex flex-col font-sans max-h-[92dvh]">
        {/* Header */}
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-neutral-800 bg-neutral-950/60 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-600/20 border border-emerald-500/30 flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5 text-emerald-400" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-neutral-100 font-mono tracking-wide truncate">
                Access Credentials &amp; Security
              </h3>
              <p className="text-xs text-neutral-400 font-mono truncate">
                {isMaster
                  ? 'Create isolated staff access accounts or update Master Admin login'
                  : `Signed in as @${adminAuthService.getUsername()} (${adminAuthService.getCurrentAccountRole()})`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher Tabs (Master Admin sees both tabs; Access Account sees My Password + Protected Master note) */}
        <div className="px-4 sm:px-5 py-2.5 bg-neutral-950/80 border-b border-neutral-800 flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('accounts')}
            className={`px-3.5 py-2 rounded-xl text-xs font-mono font-semibold flex items-center gap-2 transition-all cursor-pointer ${
              activeTab === 'accounts'
                ? 'bg-emerald-600 text-white shadow-md'
                : 'bg-neutral-900 text-neutral-400 hover:text-neutral-200 border border-neutral-800'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>
              {isMaster
                ? 'Account Access Credentials'
                : isViewOnly
                ? 'View Only Access Status'
                : 'My Access Password'}
            </span>
            {isMaster && (
              <span className="px-1.5 py-0.5 rounded bg-black/30 text-[10px] font-bold">
                {activeAccountsCount}/{accessAccounts.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('master')}
            className={`px-3.5 py-2 rounded-xl text-xs font-mono font-semibold flex items-center gap-2 transition-all cursor-pointer ${
              activeTab === 'master'
                ? 'bg-purple-600 text-white shadow-md'
                : 'bg-neutral-900 text-neutral-400 hover:text-neutral-200 border border-neutral-800'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            <span>Master Admin Login</span>
            {!isMaster && (
              <span className="px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-400 text-[10px]">
                Protected
              </span>
            )}
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-4 flex-1 min-h-0 overflow-y-auto">
          {/* =========================================================
              TAB 1: ACCOUNT ACCESS CREDENTIALS
             ========================================================= */}
          {activeTab === 'accounts' && isMaster && (
            <div className="space-y-5">
              {/* Strict Isolation Safeguard Banner */}
              <div className="p-3.5 rounded-xl bg-emerald-950/30 border border-emerald-500/30 text-xs font-mono text-emerald-200/90 flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <div className="font-bold text-emerald-300">
                    Master Admin Login Isolation &amp; Role Access Control Active
                  </div>
                  <p className="text-[11px] text-neutral-300 leading-relaxed">
                    Create isolated credentials without affecting Master Admin login (<code className="text-emerald-300 font-bold">{masterUsername}</code>).{' '}
                    <strong>Duty Officer / Staff Monitor / Co-Admin</strong> can manage Attendance Logs, Export Total Duty Hours, and add Scholar Roster entries (no delete).{' '}
                    <strong className="text-purple-300">View Only</strong> credentials can inspect <strong>every system tab, analytics, audit logs, settings &amp; updates</strong> with <strong>zero actions</strong> (no create, edit, delete, or exports).
                  </p>
                </div>
              </div>

              {accError && (
                <div className="p-3.5 rounded-xl bg-red-950/70 border border-red-800 text-xs text-red-300 font-mono flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
                  <span>{accError}</span>
                </div>
              )}

              {accSuccess && (
                <div className="p-3.5 rounded-xl bg-emerald-950/70 border border-emerald-800 text-xs text-emerald-300 font-mono flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
                  <span>{accSuccess}</span>
                </div>
              )}

              {/* Create New Access Account Form */}
              <div className="rounded-2xl bg-neutral-950/80 border border-neutral-800 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowCreateForm(!showCreateForm)}
                  className="w-full px-4 py-3 flex items-center justify-between text-left bg-neutral-950 hover:bg-neutral-900/80 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2 text-xs font-mono font-bold text-neutral-100 uppercase tracking-wider">
                    <UserPlus className="w-4 h-4 text-emerald-400" />
                    Create New Account Access Credential
                  </span>
                  <span className="text-[11px] font-mono text-emerald-400">
                    {showCreateForm ? 'Hide Form' : 'Expand Form'}
                  </span>
                </button>

                {showCreateForm && (
                  <form
                    onSubmit={handleCreateAccessAccount}
                    className="p-4 border-t border-neutral-800 space-y-3.5"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-mono font-medium text-neutral-300 mb-1">
                          Access Username <span className="text-red-400">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          value={accUsername}
                          onChange={(e) => setAccUsername(e.target.value)}
                          placeholder="e.g. desk_officer1"
                          className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-3 py-2 text-xs text-neutral-100 font-mono focus:outline-none focus:border-emerald-500"
                        />
                        <p className="text-[10px] text-neutral-500 font-mono mt-1">
                          Must be unique &amp; different from "{masterUsername}"
                        </p>
                      </div>

                      <div>
                        <label className="block text-[11px] font-mono font-medium text-neutral-300 mb-1">
                          Display Name / Personnel <span className="text-red-400">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          value={accDisplayName}
                          onChange={(e) => setAccDisplayName(e.target.value)}
                          placeholder="e.g. Maria Santos"
                          className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-3 py-2 text-xs text-neutral-100 font-mono focus:outline-none focus:border-emerald-500"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-mono font-medium text-neutral-300 mb-1">
                          Access Role <span className="text-red-400">*</span>
                        </label>
                        <select
                          value={accRole}
                          onChange={(e) => setAccRole(e.target.value as AccessAccountRole)}
                          className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-3 py-2 text-xs text-neutral-100 font-mono focus:outline-none focus:border-emerald-500 cursor-pointer"
                        >
                          <option value="Duty Officer">Duty Officer (Attendance &amp; Reports)</option>
                          <option value="Staff Monitor">Staff Monitor (Attendance &amp; Reports)</option>
                          <option value="Co-Admin">Co-Admin (Attendance &amp; Reports)</option>
                          <option value="View Only">View Only (All Views • Zero Actions)</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-mono font-medium text-neutral-300 mb-1">
                          Unit / Desk (Optional)
                        </label>
                        <input
                          type="text"
                          value={accDepartment}
                          onChange={(e) => setAccDepartment(e.target.value)}
                          placeholder="e.g. OSC Front Desk"
                          className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-3 py-2 text-xs text-neutral-100 font-mono focus:outline-none focus:border-emerald-500"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-mono font-medium text-neutral-300 mb-1">
                        Purpose / Notes (Optional)
                      </label>
                      <input
                        type="text"
                        value={accNotes}
                        onChange={(e) => setAccNotes(e.target.value)}
                        placeholder="e.g. Morning shift attendance monitoring account"
                        className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-3 py-2 text-xs text-neutral-100 font-mono focus:outline-none focus:border-emerald-500"
                      />
                    </div>

                    {/* Password + Confirm */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-[11px] font-mono font-medium text-neutral-300">
                            Access Password <span className="text-red-400">*</span>
                          </label>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                const gen = generateSecureRandomPassword();
                                setAccPassword(gen);
                                setAccConfirmPassword(gen);
                                setShowAccPass(true);
                                setShowAccConfirmPass(true);
                              }}
                              className="text-[10px] font-mono text-emerald-400 hover:text-emerald-300 flex items-center gap-1 cursor-pointer"
                            >
                              <Sparkles className="w-3 h-3" />
                              Generate
                            </button>
                            {accPassword && (
                              <button
                                type="button"
                                onClick={() => handleCopyText(accPassword, setCopiedAccPass)}
                                className="text-[10px] font-mono text-neutral-400 hover:text-neutral-200 flex items-center gap-1 cursor-pointer"
                              >
                                {copiedAccPass ? (
                                  <Check className="w-3 h-3 text-emerald-400" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                                {copiedAccPass ? 'Copied' : 'Copy'}
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="relative">
                          <input
                            type={showAccPass ? 'text' : 'password'}
                            required
                            value={accPassword}
                            onChange={(e) => setAccPassword(e.target.value)}
                            placeholder="Minimum 8 characters"
                            className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-3 py-2 text-xs text-neutral-100 font-mono focus:outline-none focus:border-emerald-500 pr-9"
                          />
                          <button
                            type="button"
                            onClick={() => setShowAccPass(!showAccPass)}
                            className="absolute right-2.5 top-2 text-neutral-400 hover:text-neutral-200 cursor-pointer"
                          >
                            {showAccPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-mono font-medium text-neutral-300 mb-1">
                          Confirm Password <span className="text-red-400">*</span>
                        </label>
                        <div className="relative">
                          <input
                            type={showAccConfirmPass ? 'text' : 'password'}
                            required
                            value={accConfirmPassword}
                            onChange={(e) => setAccConfirmPassword(e.target.value)}
                            placeholder="Re-type access password"
                            className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-3 py-2 text-xs text-neutral-100 font-mono focus:outline-none focus:border-emerald-500 pr-9"
                          />
                          <button
                            type="button"
                            onClick={() => setShowAccConfirmPass(!showAccConfirmPass)}
                            className="absolute right-2.5 top-2 text-neutral-400 hover:text-neutral-200 cursor-pointer"
                          >
                            {showAccConfirmPass ? (
                              <EyeOff className="w-3.5 h-3.5" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                        {accConfirmPassword && accPassword !== accConfirmPassword && (
                          <p className="text-[10px] text-red-400 font-mono mt-1">
                            Passwords do not match.
                          </p>
                        )}
                      </div>
                    </div>

                    {accPassword && (
                      <div className="p-2.5 rounded-xl bg-neutral-900/70 border border-neutral-800 space-y-1">
                        <div className="flex items-center justify-between text-[10px] font-mono">
                          <span className="text-neutral-400">Password Strength:</span>
                          <span className={`font-bold ${accStrength.color}`}>
                            {accStrength.label}
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-neutral-800 rounded-full overflow-hidden">
                          <div
                            className={`h-full transition-all duration-300 ${accStrength.bar}`}
                            style={{ width: `${accStrength.score}%` }}
                          />
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-end pt-1">
                      <button
                        type="submit"
                        disabled={isCreatingAcc}
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:bg-neutral-800 text-white font-mono text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer shadow-lg"
                      >
                        {isCreatingAcc ? (
                          <>
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            Creating Credential...
                          </>
                        ) : (
                          <>
                            <UserPlus className="w-3.5 h-3.5" />
                            Create Access Credential
                          </>
                        )}
                      </button>
                    </div>
                  </form>
                )}
              </div>

              {/* Issued Access Accounts Directory */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-mono font-bold text-neutral-300 uppercase tracking-wider flex items-center gap-2">
                    <Users className="w-3.5 h-3.5 text-cyan-400" />
                    Issued Account Access Credentials ({accessAccounts.length})
                  </h4>
                  <span className="text-[11px] font-mono text-neutral-500">
                    {activeAccountsCount} Active
                  </span>
                </div>

                {accessAccounts.length === 0 ? (
                  <div className="p-6 rounded-2xl bg-neutral-950/60 border border-neutral-800 text-center text-xs font-mono text-neutral-500">
                    No delegated access accounts created yet. Use the form above to issue separate login credentials without touching Master Admin credentials.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {accessAccounts.map((acc) => {
                      const isEditing = editingAccountId === acc.id;
                      const isDeleting = confirmDeleteId === acc.id;
                      const isBusy = busyAccountId === acc.id;

                      return (
                        <div
                          key={acc.id}
                          className={`p-3.5 rounded-2xl border transition-colors ${
                            acc.active
                              ? 'bg-neutral-950/80 border-neutral-800'
                              : 'bg-neutral-950/40 border-neutral-800/60 opacity-80'
                          }`}
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                            <div className="min-w-0 space-y-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-sm font-bold text-neutral-100 truncate">
                                  {acc.displayName}
                                </span>
                                <code className="px-2 py-0.5 rounded bg-neutral-900 border border-neutral-700 text-[11px] font-mono text-emerald-300">
                                  @{acc.username}
                                </code>
                                <span
                                  className={`px-2 py-0.5 rounded-md border text-[10px] font-mono font-bold ${
                                    acc.role === 'View Only'
                                      ? 'bg-purple-950/60 border-purple-500/40 text-purple-300'
                                      : 'bg-cyan-950/60 border-cyan-500/40 text-cyan-300'
                                  }`}
                                >
                                  {acc.role}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-md border text-[10px] font-mono font-bold uppercase ${
                                    acc.active
                                      ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300'
                                      : 'bg-red-950/60 border-red-500/40 text-red-300'
                                  }`}
                                >
                                  {acc.active ? 'Active' : 'Disabled'}
                                </span>
                              </div>

                              <div className="flex items-center gap-3 flex-wrap text-[10px] font-mono text-neutral-400">
                                {acc.department && (
                                  <span className="flex items-center gap-1">
                                    <Building2 className="w-3 h-3 text-neutral-500" />
                                    {acc.department}
                                  </span>
                                )}
                                <span className="flex items-center gap-1">
                                  <Clock className="w-3 h-3 text-neutral-500" />
                                  {acc.lastLoginAt
                                    ? `Last login: ${new Date(acc.lastLoginAt).toLocaleString()}`
                                    : 'Never signed in'}
                                </span>
                              </div>

                              {acc.notes && (
                                <p className="text-[11px] font-mono text-neutral-500">
                                  {acc.notes}
                                </p>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleToggleAccountStatus(acc)}
                                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-mono font-semibold flex items-center gap-1 border transition-colors cursor-pointer ${
                                  acc.active
                                    ? 'bg-amber-950/40 hover:bg-amber-950/70 text-amber-300 border-amber-500/30'
                                    : 'bg-emerald-950/40 hover:bg-emerald-950/70 text-emerald-300 border-emerald-500/30'
                                }`}
                                title={acc.active ? 'Disable access login' : 'Enable access login'}
                              >
                                <Power className="w-3 h-3" />
                                <span>{acc.active ? 'Disable' : 'Enable'}</span>
                              </button>

                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  isEditing ? setEditingAccountId(null) : openEditAccount(acc)
                                }
                                className="px-2.5 py-1.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-neutral-200 text-[11px] font-mono flex items-center gap-1 cursor-pointer"
                                title="Edit role or reset password"
                              >
                                <Edit3 className="w-3 h-3 text-cyan-400" />
                                <span>{isEditing ? 'Close' : 'Edit / Reset'}</span>
                              </button>

                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  setConfirmDeleteId(isDeleting ? null : acc.id)
                                }
                                className="p-1.5 rounded-lg bg-red-950/30 hover:bg-red-950/60 border border-red-800/40 text-red-400 cursor-pointer"
                                title="Delete access account"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* Inline Delete Confirmation */}
                          {isDeleting && (
                            <div className="mt-3 pt-3 border-t border-red-900/40 flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                              <span className="text-red-300">
                                Permanently delete access account <strong>@{acc.username}</strong>? Master Admin login will not be affected.
                              </span>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2.5 py-1 rounded-lg bg-neutral-800 text-neutral-300 cursor-pointer"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleDeleteAccount(acc)}
                                  className="px-3 py-1 rounded-lg bg-red-600 hover:bg-red-500 text-white font-bold cursor-pointer"
                                >
                                  {isBusy ? 'Deleting...' : 'Confirm Delete'}
                                </button>
                              </div>
                            </div>
                          )}

                          {/* Inline Edit / Reset Password Drawer */}
                          {isEditing && (
                            <div className="mt-3 pt-3 border-t border-neutral-800 space-y-2.5">
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                <div>
                                  <label className="block text-[10px] font-mono text-neutral-400 mb-1">
                                    Display Name
                                  </label>
                                  <input
                                    type="text"
                                    value={editDisplayName}
                                    onChange={(e) => setEditDisplayName(e.target.value)}
                                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-2.5 py-1.5 text-xs text-neutral-100 font-mono focus:outline-none focus:border-emerald-500"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-mono text-neutral-400 mb-1">
                                    Access Role
                                  </label>
                                  <select
                                    value={editRole}
                                    onChange={(e) =>
                                      setEditRole(e.target.value as AccessAccountRole)
                                    }
                                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-2.5 py-1.5 text-xs text-neutral-100 font-mono focus:outline-none focus:border-emerald-500"
                                  >
                                    <option value="Duty Officer">Duty Officer (Attendance &amp; Reports)</option>
                                    <option value="Staff Monitor">Staff Monitor (Attendance &amp; Reports)</option>
                                    <option value="Co-Admin">Co-Admin (Attendance &amp; Reports)</option>
                                    <option value="View Only">View Only (All Views • Zero Actions)</option>
                                  </select>
                                </div>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                <div>
                                  <label className="block text-[10px] font-mono text-neutral-400 mb-1">
                                    Unit / Desk
                                  </label>
                                  <input
                                    type="text"
                                    value={editDepartment}
                                    onChange={(e) => setEditDepartment(e.target.value)}
                                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-2.5 py-1.5 text-xs text-neutral-100 font-mono focus:outline-none focus:border-emerald-500"
                                  />
                                </div>
                                <div>
                                  <div className="flex items-center justify-between mb-1">
                                    <label className="text-[10px] font-mono text-neutral-400">
                                      Reset Password (Optional)
                                    </label>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditNewPassword(generateSecureRandomPassword());
                                        setShowEditPassword(true);
                                      }}
                                      className="text-[10px] font-mono text-emerald-400 hover:text-emerald-300 cursor-pointer"
                                    >
                                      Generate
                                    </button>
                                  </div>
                                  <div className="relative">
                                    <input
                                      type={showEditPassword ? 'text' : 'password'}
                                      value={editNewPassword}
                                      onChange={(e) => setEditNewPassword(e.target.value)}
                                      placeholder="Leave blank to keep existing"
                                      className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-2.5 py-1.5 text-xs text-neutral-100 font-mono focus:outline-none focus:border-emerald-500 pr-8"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => setShowEditPassword(!showEditPassword)}
                                      className="absolute right-2 top-1.5 text-neutral-400 hover:text-neutral-200 cursor-pointer"
                                    >
                                      {showEditPassword ? (
                                        <EyeOff className="w-3.5 h-3.5" />
                                      ) : (
                                        <Eye className="w-3.5 h-3.5" />
                                      )}
                                    </button>
                                  </div>
                                </div>
                              </div>

                              <div>
                                <label className="block text-[10px] font-mono text-neutral-400 mb-1">
                                  Notes
                                </label>
                                <input
                                  type="text"
                                  value={editNotes}
                                  onChange={(e) => setEditNotes(e.target.value)}
                                  className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-2.5 py-1.5 text-xs text-neutral-100 font-mono focus:outline-none focus:border-emerald-500"
                                />
                              </div>

                              <div className="flex items-center justify-end gap-2 pt-1">
                                <button
                                  type="button"
                                  onClick={() => setEditingAccountId(null)}
                                  className="px-3 py-1.5 rounded-lg bg-neutral-800 text-neutral-300 text-xs font-mono cursor-pointer"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  disabled={isSavingEdit}
                                  onClick={() => handleSaveAccountEdit(acc)}
                                  className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-mono font-semibold cursor-pointer"
                                >
                                  {isSavingEdit ? 'Saving...' : 'Save Changes'}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* =========================================================
              TAB 1 (VIEW ONLY USER): READ-ONLY ACCESS NOTICE
             ========================================================= */}
          {activeTab === 'accounts' && !isMaster && isViewOnly && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-purple-950/30 border border-purple-500/35 text-xs font-mono text-purple-200 flex items-start gap-3">
                <Eye className="w-5 h-5 text-purple-400 shrink-0 mt-0.5" />
                <div className="space-y-1.5">
                  <div className="font-bold text-purple-300 text-sm">
                    View Only Credential Active: @{adminAuthService.getUsername()}
                  </div>
                  <p className="text-[11px] text-neutral-300 leading-relaxed">
                    This credential provides <strong>complete visibility across all system modules</strong> (Attendance Logs, Duty Hours Reports, Scholar Roster, Visual Analytics, Admin Security Logs, System Settings, Archived Hours, and System Updates) strictly in <strong>read-only inspection mode</strong>.
                  </p>
                  <p className="text-[11px] text-neutral-400 leading-relaxed">
                    No actions can be performed on this account: adding, editing, deleting, archiving, exporting, printing, or changing passwords is disabled. Contact the Master Admin (<code className="text-emerald-300">{masterUsername}</code>) for password resets.
                  </p>
                </div>
              </div>
              <div className="pt-2 flex justify-end border-t border-neutral-800">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 font-mono text-xs cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          )}

          {/* =========================================================
              TAB 1 (DELEGATED USER VIEW): UPDATE OWN ACCESS PASSWORD
             ========================================================= */}
          {activeTab === 'accounts' && !isMaster && !isViewOnly && (
            <form onSubmit={handleOwnPasswordSubmit} className="space-y-4">
              <div className="p-3.5 rounded-xl bg-cyan-950/30 border border-cyan-500/30 text-xs font-mono text-cyan-200 flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold text-cyan-300">
                    Delegated Access Session: @{adminAuthService.getUsername()}
                  </div>
                  <p className="text-[11px] text-neutral-300 mt-0.5">
                    Role: <strong>{currentAccessAccount?.role || adminAuthService.getCurrentAccountRole()}</strong>. Updating your password here only affects your own access account and never alters Master Admin credentials.
                  </p>
                </div>
              </div>

              {ownError && (
                <div className="p-3 rounded-xl bg-red-950/70 border border-red-800 text-xs text-red-300 font-mono flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
                  <span>{ownError}</span>
                </div>
              )}

              {ownSuccess && (
                <div className="p-3 rounded-xl bg-emerald-950/70 border border-emerald-800 text-xs text-emerald-300 font-mono flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
                  <span>{ownSuccess}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-mono text-neutral-300 mb-1">
                  Current Access Password <span className="text-red-400">*</span>
                </label>
                <div className="relative">
                  <input
                    type={showOwnCurrent ? 'text' : 'password'}
                    required
                    value={ownCurrentPass}
                    onChange={(e) => setOwnCurrentPass(e.target.value)}
                    placeholder="Enter your current password"
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2.5 text-xs text-neutral-100 font-mono focus:outline-none focus:border-emerald-500 pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowOwnCurrent(!showOwnCurrent)}
                    className="absolute right-3 top-2.5 text-neutral-400 hover:text-neutral-200 cursor-pointer"
                  >
                    {showOwnCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-mono text-neutral-300 mb-1">
                  New Access Password <span className="text-red-400">*</span>
                </label>
                <div className="relative">
                  <input
                    type={showOwnNew ? 'text' : 'password'}
                    required
                    value={ownNewPass}
                    onChange={(e) => setOwnNewPass(e.target.value)}
                    placeholder="At least 8 characters"
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2.5 text-xs text-neutral-100 font-mono focus:outline-none focus:border-emerald-500 pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowOwnNew(!showOwnNew)}
                    className="absolute right-3 top-2.5 text-neutral-400 hover:text-neutral-200 cursor-pointer"
                  >
                    {showOwnNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {ownNewPass && (
                  <div className="mt-2 p-2.5 rounded-xl bg-neutral-950/60 border border-neutral-800 space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-mono">
                      <span className="text-neutral-400">Strength:</span>
                      <span className={`font-bold ${ownStrength.color}`}>{ownStrength.label}</span>
                    </div>
                    <div className="w-full h-1.5 bg-neutral-800 rounded-full overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${ownStrength.bar}`}
                        style={{ width: `${ownStrength.score}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-mono text-neutral-300 mb-1">
                  Confirm New Password <span className="text-red-400">*</span>
                </label>
                <input
                  type="password"
                  required
                  value={ownConfirmPass}
                  onChange={(e) => setOwnConfirmPass(e.target.value)}
                  placeholder="Re-type new password"
                  className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2.5 text-xs text-neutral-100 font-mono focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-3 border-t border-neutral-800">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl text-neutral-400 hover:text-white font-mono text-xs cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={isUpdatingOwn}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-mono text-xs font-semibold uppercase cursor-pointer flex items-center gap-2"
                >
                  <Lock className="w-3.5 h-3.5" />
                  {isUpdatingOwn ? 'Updating...' : 'Save My Password'}
                </button>
              </div>
            </form>
          )}

          {/* =========================================================
              TAB 2: MASTER ADMIN LOGIN CREDENTIALS
             ========================================================= */}
          {activeTab === 'master' && !isMaster && (
            <div className="p-5 rounded-2xl bg-neutral-950/80 border border-amber-500/30 space-y-3 font-mono">
              <div className="flex items-center gap-2.5 text-amber-300 font-bold text-sm">
                <Lock className="w-5 h-5 text-amber-400 shrink-0" />
                <span>Master Admin Credentials Protected</span>
              </div>
              <p className="text-xs text-neutral-300 leading-relaxed">
                You are currently signed in via delegated Access Account <code className="text-cyan-300 font-bold">@{adminAuthService.getUsername()}</code> ({adminAuthService.getCurrentAccountRole()}).
              </p>
              <p className="text-xs text-neutral-400 leading-relaxed">
                Primary Master Admin credentials (<code className="text-emerald-300">{masterUsername}</code>) and the ability to issue or revoke other access accounts are strictly reserved for the Master Admin session.
              </p>
              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          )}

          {activeTab === 'master' && isMaster && (
            <form onSubmit={handleMasterSubmit} className="space-y-4">
              {masterError && (
                <div className="p-3.5 rounded-xl bg-red-950/70 border border-red-800 text-xs text-red-300 font-mono flex items-start gap-2.5 animate-in fade-in duration-200">
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
                  <span>{masterError}</span>
                </div>
              )}

              {masterSuccess && (
                <div className="p-3.5 rounded-xl bg-emerald-950/70 border border-emerald-800 text-xs text-emerald-300 font-mono flex items-center gap-2.5 animate-in fade-in duration-200">
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
                  <span>{masterSuccess}</span>
                </div>
              )}

              {/* Current Password Verification */}
              <div className="p-4 rounded-xl bg-neutral-950/80 border border-neutral-800 space-y-2">
                <label className="block text-xs font-mono font-medium text-neutral-300">
                  Verify Current Master Password <span className="text-red-400">*</span>
                </label>
                <p className="text-[11px] text-neutral-500 font-mono">
                  Required before modifying the Master Admin login ({masterUsername}). Does not alter issued Access Accounts.
                </p>
                <div className="relative mt-1">
                  <input
                    type={showCurrentPass ? 'text' : 'password'}
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Enter existing Master Admin password"
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-3.5 py-2.5 text-xs text-neutral-100 font-mono focus:outline-none focus:border-emerald-500 pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrentPass(!showCurrentPass)}
                    className="absolute right-3 top-2.5 text-neutral-400 hover:text-neutral-200 cursor-pointer"
                  >
                    {showCurrentPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* New Master Username */}
              <div>
                <label className="block text-xs font-mono font-medium text-neutral-300 mb-1">
                  New Master Admin Username <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder="e.g. oscadmin"
                  className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2.5 text-xs text-neutral-100 font-mono focus:outline-none focus:border-emerald-500"
                />
              </div>

              {/* New Master Password */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-mono font-medium text-neutral-300">
                    New Master Security Password <span className="text-red-400">*</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const gen = generateSecureRandomPassword();
                        setNewPassword(gen);
                        setConfirmPassword(gen);
                        setShowNewPass(true);
                        setShowConfirmPass(true);
                      }}
                      className="text-[11px] font-mono text-emerald-400 hover:text-emerald-300 flex items-center gap-1 cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3" />
                      Generate Strong
                    </button>
                    {newPassword && (
                      <button
                        type="button"
                        onClick={() => handleCopyText(newPassword, setCopiedMasterKey)}
                        className="text-[11px] font-mono text-neutral-400 hover:text-neutral-200 flex items-center gap-1 cursor-pointer"
                      >
                        {copiedMasterKey ? (
                          <Check className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        {copiedMasterKey ? 'Copied' : 'Copy'}
                      </button>
                    )}
                  </div>
                </div>

                <div className="relative">
                  <input
                    type={showNewPass ? 'text' : 'password'}
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="At least 8 characters with letters, numbers & symbols"
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2.5 text-xs text-neutral-100 font-mono focus:outline-none focus:border-emerald-500 pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPass(!showNewPass)}
                    className="absolute right-3 top-2.5 text-neutral-400 hover:text-neutral-200 cursor-pointer"
                  >
                    {showNewPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                {newPassword && (
                  <div className="mt-2 space-y-1.5 p-3 rounded-xl bg-neutral-950/60 border border-neutral-800">
                    <div className="flex items-center justify-between text-[11px] font-mono">
                      <span className="text-neutral-400">Strength:</span>
                      <span className={`font-bold ${masterStrength.color}`}>
                        {masterStrength.label}
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-neutral-800 rounded-full overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${masterStrength.bar}`}
                        style={{ width: `${masterStrength.score}%` }}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-1 pt-1 text-[10px] font-mono">
                      <span className={masterStrength.hasMinLen ? 'text-emerald-400' : 'text-neutral-500'}>
                        {masterStrength.hasMinLen ? '✓' : '○'} 8+ characters
                      </span>
                      <span className={masterStrength.hasUpper ? 'text-emerald-400' : 'text-neutral-500'}>
                        {masterStrength.hasUpper ? '✓' : '○'} Uppercase letter
                      </span>
                      <span className={masterStrength.hasLower ? 'text-emerald-400' : 'text-neutral-500'}>
                        {masterStrength.hasLower ? '✓' : '○'} Lowercase letter
                      </span>
                      <span className={masterStrength.hasNumber ? 'text-emerald-400' : 'text-neutral-500'}>
                        {masterStrength.hasNumber ? '✓' : '○'} Number (0-9)
                      </span>
                      <span className={masterStrength.hasSpecial ? 'text-emerald-400' : 'text-neutral-500'}>
                        {masterStrength.hasSpecial ? '✓' : '○'} Symbol / Special character
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Confirm New Master Password */}
              <div>
                <label className="block text-xs font-mono font-medium text-neutral-300 mb-1">
                  Confirm New Master Password <span className="text-red-400">*</span>
                </label>
                <div className="relative">
                  <input
                    type={showConfirmPass ? 'text' : 'password'}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-type new password"
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2.5 text-xs text-neutral-100 font-mono focus:outline-none focus:border-emerald-500 pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPass(!showConfirmPass)}
                    className="absolute right-3 top-2.5 text-neutral-400 hover:text-neutral-200 cursor-pointer"
                  >
                    {showConfirmPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {confirmPassword && newPassword !== confirmPassword && (
                  <p className="text-[10px] text-red-400 font-mono mt-1">
                    Passwords do not match yet.
                  </p>
                )}
              </div>

              <div className="p-3 rounded-xl bg-neutral-950/70 border border-neutral-800 text-[11px] font-mono text-neutral-400 flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <span className="text-neutral-200 font-semibold">Zero-Knowledge Storage:</span> Passwords are hashed using unique 128-bit cryptographic salts with SHA-256 before synchronization. Plaintext passwords are never saved.
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-3 border-t border-neutral-800">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isSubmittingMaster}
                  className="px-4 py-2 rounded-xl text-neutral-400 hover:text-white font-mono text-xs transition-colors cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingMaster}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:bg-neutral-800 text-white font-mono text-xs font-semibold tracking-wide uppercase transition-colors shadow-lg cursor-pointer flex items-center gap-2"
                >
                  {isSubmittingMaster ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      Encrypting &amp; Updating...
                    </>
                  ) : (
                    <>
                      <Lock className="w-3.5 h-3.5" />
                      Save Master Credentials
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

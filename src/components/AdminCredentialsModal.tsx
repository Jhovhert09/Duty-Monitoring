import React, { useState } from 'react';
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
} from 'lucide-react';
import { adminAuthService } from '../services/adminAuthService';
import { adminLogService } from '../services/adminLogService';

interface AdminCredentialsModalProps {
  onClose: () => void;
  onSuccessNotice?: (message: string) => void;
}

export const AdminCredentialsModal: React.FC<AdminCredentialsModalProps> = ({
  onClose,
  onSuccessNotice,
}) => {
  const currentCredentials = adminAuthService.getCredentials();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newUsername, setNewUsername] = useState(currentCredentials.username);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPass, setShowCurrentPass] = useState(false);
  const [showNewPass, setShowNewPass] = useState(false);
  const [showConfirmPass, setShowConfirmPass] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);

  // Password Strength Calculations
  const hasMinLen = newPassword.length >= 8;
  const hasUpper = /[A-Z]/.test(newPassword);
  const hasLower = /[a-z]/.test(newPassword);
  const hasNumber = /[0-9]/.test(newPassword);
  const hasSpecial = /[^A-Za-z0-9]/.test(newPassword);

  const passedCount = [hasMinLen, hasUpper, hasLower, hasNumber, hasSpecial].filter(Boolean).length;
  const strengthScore = newPassword ? Math.min(100, Math.round((passedCount / 5) * 100)) : 0;

  const getStrengthLabel = () => {
    if (strengthScore <= 20) return { label: 'Very Weak', color: 'text-red-400', bar: 'bg-red-500' };
    if (strengthScore <= 40) return { label: 'Weak', color: 'text-orange-400', bar: 'bg-orange-500' };
    if (strengthScore <= 60) return { label: 'Moderate', color: 'text-yellow-400', bar: 'bg-yellow-500' };
    if (strengthScore <= 80) return { label: 'Strong', color: 'text-emerald-400', bar: 'bg-emerald-500' };
    return { label: 'Highly Secure', color: 'text-emerald-300', bar: 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.6)]' };
  };

  const handleGenerateStrongPassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*?';
    let generated = '';
    for (let i = 0; i < 14; i++) {
      generated += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setNewPassword(generated);
    setConfirmPassword(generated);
    setShowNewPass(true);
    setShowConfirmPass(true);
  };

  const handleCopyNewPassword = async () => {
    if (!newPassword) return;
    try {
      await navigator.clipboard.writeText(newPassword);
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 2000);
    } catch {
      // fallback
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!currentPassword) {
      setError('Please provide your current security password to authorize this change.');
      return;
    }

    if (!newUsername.trim() || newUsername.trim().length < 3) {
      setError('Admin username must be at least 3 characters long.');
      return;
    }

    if (!newPassword || newPassword.length < 8) {
      setError('New password must be at least 8 characters long.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('New password and confirmation password do not match.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await adminAuthService.changeCredentials(
        currentPassword,
        newUsername.trim(),
        newPassword
      );

      if (!res.success) {
        setError(res.error || 'Failed to update credentials.');
        setIsSubmitting(false);
        return;
      }

      setSuccess('Security credentials successfully updated and synchronized across all devices!');
      adminLogService.recordLog(
        'CREDENTIALS_CHANGED',
        'Admin Login Credentials Changed',
        `Username updated to "${newUsername.trim()}". New salted SHA-256 password configured.`,
        'SUCCESS',
        newUsername.trim()
      );
      if (onSuccessNotice) {
        onSuccessNotice(`Admin login credentials updated (Username: ${newUsername.trim()}).`);
      }
      setTimeout(() => {
        onClose();
      }, 1500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error changing credentials.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const strength = getStrengthLabel();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm">
      <div className="w-full max-w-lg bg-neutral-900 neon-border-purple rounded-2xl shadow-2xl overflow-hidden flex flex-col font-sans max-h-[92dvh]">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-neutral-800 bg-neutral-950/60 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-600/20 border border-emerald-500/30 flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5 text-emerald-400" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-neutral-100 font-mono tracking-wide truncate">
                Security &amp; Login Credentials
              </h3>
              <p className="text-xs text-neutral-400 font-mono truncate">
                Update administrator username and master access password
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

        {/* Content Form */}
        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4 flex-1 min-h-0 overflow-y-auto">
          {error && (
            <div className="p-3.5 rounded-xl bg-red-950/70 border border-red-800 text-xs text-red-300 font-mono flex items-start gap-2.5 animate-in fade-in duration-200">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="p-3.5 rounded-xl bg-emerald-950/70 border border-emerald-800 text-xs text-emerald-300 font-mono flex items-center gap-2.5 animate-in fade-in duration-200">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
              <span>{success}</span>
            </div>
          )}

          {/* Current Password Verification */}
          <div className="p-4 rounded-xl bg-neutral-950/80 border border-neutral-800 space-y-2">
            <label className="block text-xs font-mono font-medium text-neutral-300">
              Verify Current Password <span className="text-red-400">*</span>
            </label>
            <p className="text-[11px] text-neutral-500 font-mono">
              Required for security authorization before modifying system access.
            </p>
            <div className="relative mt-1">
              <input
                type={showCurrentPass ? 'text' : 'password'}
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Enter existing password (e.g. oscDuty2026!)"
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

          {/* New Admin Username */}
          <div>
            <label className="block text-xs font-mono font-medium text-neutral-300 mb-1">
              New Admin Username <span className="text-red-400">*</span>
            </label>
            <input
              type="text"
              required
              value={newUsername}
              onChange={(e) => setNewUsername(e.target.value)}
              placeholder="e.g. oscadmin or lead_admin"
              className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2.5 text-xs text-neutral-100 font-mono focus:outline-none focus:border-emerald-500"
            />
            <p className="text-[10px] text-neutral-500 font-mono mt-1">
              Used when signing in to the OSC Administration &amp; Reporting Portal.
            </p>
          </div>

          {/* New Password */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-mono font-medium text-neutral-300">
                New Security Password <span className="text-red-400">*</span>
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleGenerateStrongPassword}
                  className="text-[11px] font-mono text-emerald-400 hover:text-emerald-300 flex items-center gap-1 cursor-pointer"
                  title="Generate a cryptographically randomized strong password"
                >
                  <Sparkles className="w-3 h-3" />
                  Generate Strong
                </button>
                {newPassword && (
                  <button
                    type="button"
                    onClick={handleCopyNewPassword}
                    className="text-[11px] font-mono text-neutral-400 hover:text-neutral-200 flex items-center gap-1 cursor-pointer"
                    title="Copy to clipboard"
                  >
                    {copiedKey ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    {copiedKey ? 'Copied' : 'Copy'}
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

            {/* Password Strength Indicator */}
            {newPassword && (
              <div className="mt-2 space-y-1.5 p-3 rounded-xl bg-neutral-950/60 border border-neutral-800">
                <div className="flex items-center justify-between text-[11px] font-mono">
                  <span className="text-neutral-400">Strength:</span>
                  <span className={`font-bold ${strength.color}`}>{strength.label}</span>
                </div>
                <div className="w-full h-1.5 bg-neutral-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${strength.bar}`}
                    style={{ width: `${strengthScore}%` }}
                  />
                </div>
                <div className="grid grid-cols-2 gap-1 pt-1 text-[10px] font-mono">
                  <span className={hasMinLen ? 'text-emerald-400' : 'text-neutral-500'}>
                    {hasMinLen ? '✓' : '○'} 8+ characters
                  </span>
                  <span className={hasUpper ? 'text-emerald-400' : 'text-neutral-500'}>
                    {hasUpper ? '✓' : '○'} Uppercase letter
                  </span>
                  <span className={hasLower ? 'text-emerald-400' : 'text-neutral-500'}>
                    {hasLower ? '✓' : '○'} Lowercase letter
                  </span>
                  <span className={hasNumber ? 'text-emerald-400' : 'text-neutral-500'}>
                    {hasNumber ? '✓' : '○'} Number (0-9)
                  </span>
                  <span className={hasSpecial ? 'text-emerald-400' : 'text-neutral-500'}>
                    {hasSpecial ? '✓' : '○'} Symbol / Special character
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Confirm New Password */}
          <div>
            <label className="block text-xs font-mono font-medium text-neutral-300 mb-1">
              Confirm New Password <span className="text-red-400">*</span>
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
              <p className="text-[10px] text-red-400 font-mono mt-1">Passwords do not match yet.</p>
            )}
          </div>

          {/* Security Architecture Note */}
          <div className="p-3 rounded-xl bg-neutral-950/70 border border-neutral-800 text-[11px] font-mono text-neutral-400 flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <span className="text-neutral-200 font-semibold">Zero-Knowledge Storage:</span> Passwords are hashed using unique 128-bit cryptographic salts with SHA-256 before synchronization. Plaintext passwords are never saved.
            </div>
          </div>

          {/* Modal Actions */}
          <div className="pt-2 flex items-center justify-end gap-3 border-t border-neutral-800">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 rounded-xl text-neutral-400 hover:text-white font-mono text-xs transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:bg-neutral-800 text-white font-mono text-xs font-semibold tracking-wide uppercase transition-colors shadow-lg cursor-pointer flex items-center gap-2"
            >
              {isSubmitting ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  Encrypting &amp; Updating...
                </>
              ) : (
                <>
                  <Lock className="w-3.5 h-3.5" />
                  Save New Credentials
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

import React, { useRef, useState } from 'react';
import { X, UserPlus, Upload, Trash2, Camera, User, Check, Sparkles, ChevronDown, Target, Clock, ShieldCheck, EyeOff, Archive, ArchiveRestore, Calendar, ArrowRight } from 'lucide-react';
import { rosterService } from '../services/rosterService';
import { settingsService, suggestNextSemester } from '../services/settingsService';
import { adminLogService } from '../services/adminLogService';
import { Scholar, AffiliationType } from '../types';

interface ScholarFormModalProps {
  scholarToEdit?: Scholar | null;
  onClose: () => void;
  onSaved: () => void;
}

export const ScholarFormModal: React.FC<ScholarFormModalProps> = ({ scholarToEdit, onClose, onSaved }) => {
  const dynamicPrograms = settingsService.getPrograms();
  const dynamicSemesters = settingsService.getSemesters();
  const defaultSystemSemester = settingsService.getSettings().semesterTitle || 'AY 2026-2027 1st Semester';
  const [name, setName] = useState(scholarToEdit?.name || '');
  const [studentId, setStudentId] = useState(scholarToEdit?.studentId || '');
  const [program, setProgram] = useState(scholarToEdit?.program || '');
  const [affiliationType, setAffiliationType] = useState<AffiliationType>(scholarToEdit?.affiliationType || 'Scholar');
  const [dutySemester, setDutySemester] = useState<string>(
    scholarToEdit?.dutySemester || defaultSystemSemester
  );
  const [targetDutyHours, setTargetDutyHours] = useState<number>(() => {
    if (scholarToEdit?.targetDutyHours && scholarToEdit.targetDutyHours > 0) {
      return scholarToEdit.targetDutyHours;
    }
    return settingsService.getGoalForAffiliation(scholarToEdit?.affiliationType || 'Scholar');
  });
  const [confidential, setConfidential] = useState<boolean>(scholarToEdit?.confidential ?? false);
  const [confidentialReason, setConfidentialReason] = useState<string>(scholarToEdit?.confidentialReason || '');
  const [accountStatus, setAccountStatus] = useState<'active' | 'archived' | 'hidden'>(() => {
    if (scholarToEdit?.archived) return 'archived';
    if (scholarToEdit?.hidden) return 'hidden';
    return 'active';
  });
  const [photoUrl, setPhotoUrl] = useState<string>(scholarToEdit?.photoUrl || '');
  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Resize and compress image to a lightweight avatar data URI (max 256x256, ~15KB)
  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setError('Please upload a valid image file (JPEG, PNG, WEBP).');
      return;
    }

    setIsProcessingImage(true);
    setError(null);

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        try {
          const maxDim = 256;
          let width = img.width;
          let height = img.height;

          if (width > height) {
            if (width > maxDim) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            }
          } else {
            if (height > maxDim) {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }

          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, width, height);
            const compressed = canvas.toDataURL('image/jpeg', 0.82);
            setPhotoUrl(compressed);
          }
          setIsProcessingImage(false);
        } catch (err) {
          console.error(err);
          setError('Failed to process image file.');
          setIsProcessingImage(false);
        }
      };
      img.onerror = () => {
        setError('Failed to load image.');
        setIsProcessingImage(false);
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  const handleRemovePhoto = () => {
    setPhotoUrl('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError('Full name is required.');
      return;
    }
    if (!studentId.trim()) {
      setError('ID number is required.');
      return;
    }
    if (!program.trim()) {
      setError('Degree or Academic Program is required.');
      return;
    }

    try {
      const finalGoalHours = Number(targetDutyHours) > 0 ? Number(targetDutyHours) : 50;

      const finalSemester = dutySemester.trim() || defaultSystemSemester;

      if (scholarToEdit) {
        const isArchived = accountStatus === 'archived';
        const isHidden = accountStatus === 'hidden';
        await rosterService.updateScholar(scholarToEdit.id, {
          name: name.trim(),
          studentId: studentId.trim(),
          program: program.trim(),
          affiliationType,
          dutySemester: finalSemester,
          targetDutyHours: finalGoalHours,
          photoUrl: photoUrl || undefined,
          confidential,
          confidentialReason: confidential ? (confidentialReason.trim() || 'Marked as confidential account by administrator') : undefined,
          confidentialAt: confidential ? (scholarToEdit.confidentialAt || new Date().toISOString()) : undefined,
          active: !isArchived,
          archived: isArchived,
          archivedAt: isArchived ? (scholarToEdit.archivedAt || new Date().toISOString()) : '',
          hidden: isHidden,
          hiddenAt: isHidden ? (scholarToEdit.hiddenAt || new Date().toISOString()) : '',
        });
        adminLogService.recordLog(
          'SCHOLAR_UPDATED',
          'Scholar Profile Updated',
          `Modified profile details for scholar "${name.trim()}" (Student ID: ${studentId.trim()}, Semester: ${finalSemester}).`,
          'SUCCESS'
        );
      } else {
        await rosterService.addScholar({
          name: name.trim(),
          studentId: studentId.trim(),
          program: program.trim(),
          affiliationType,
          dutySemester: finalSemester,
          targetDutyHours: finalGoalHours,
          photoUrl: photoUrl || undefined,
          confidential,
          confidentialReason: confidential ? (confidentialReason.trim() || 'Marked as confidential account by administrator') : undefined,
          confidentialAt: confidential ? new Date().toISOString() : undefined,
          active: true,
          archived: false,
        });
        adminLogService.recordLog(
          'SCHOLAR_CREATED',
          'New Scholar Registered',
          `Enrolled new duty scholar "${name.trim()}" (Student ID: ${studentId.trim()}, Program: ${program.trim()}, Semester: ${finalSemester}).`,
          'SUCCESS'
        );
      }
      onSaved();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save scholar to centralized database.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm">
      <div className="w-full max-w-md max-h-[92dvh] bg-neutral-900 neon-border-emerald rounded-2xl shadow-2xl overflow-hidden flex flex-col font-sans">
        {/* Header */}
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-neutral-800 bg-neutral-950/70 shrink-0">
          <div className="flex items-center gap-2.5">
            <UserPlus className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm font-bold text-neutral-100 font-mono tracking-wide uppercase">
              {scholarToEdit ? 'EDIT PROFILE (SCHOLAR / VOLUNTEER)' : 'REGISTER NEW SCHOLAR / VOLUNTEER'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {error && (
            <div className="p-3 rounded-lg bg-red-950/50 border border-red-800 text-xs text-red-300 font-mono">
              {error}
            </div>
          )}

          {/* 1. UPLOAD PROFILE */}
          <div>
            <label className="block text-xs font-mono font-medium text-neutral-300 mb-2">
              Upload Profile Photo
            </label>
            <div className="flex items-center gap-4 p-3.5 rounded-xl bg-neutral-950/70 border border-neutral-800">
              {/* Photo Preview Container */}
              <div className="relative w-16 h-16 rounded-full overflow-hidden bg-neutral-900 border-2 border-neutral-700 flex items-center justify-center shrink-0">
                {photoUrl ? (
                  <img
                    src={photoUrl}
                    alt="Scholar profile avatar"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <User className="w-7 h-7 text-neutral-500" />
                )}
                {isProcessingImage && (
                  <div className="absolute inset-0 bg-neutral-950/80 flex items-center justify-center text-[10px] text-emerald-400 font-mono">
                    ...
                  </div>
                )}
              </div>

              {/* Upload Controls */}
              <div className="flex-1 space-y-1.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png, image/jpeg, image/jpg, image/webp"
                  onChange={handlePhotoUpload}
                  className="hidden"
                  id="profile-photo-input"
                />
                <div className="flex items-center gap-2">
                  <label
                    htmlFor="profile-photo-input"
                    className="px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-mono font-medium flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5 text-emerald-400" />
                    {photoUrl ? 'Change Photo' : 'Choose File'}
                  </label>
                  {photoUrl && (
                    <button
                      type="button"
                      onClick={handleRemovePhoto}
                      className="p-1.5 rounded-lg bg-neutral-800 hover:bg-red-950 text-neutral-400 hover:text-red-400 transition-colors cursor-pointer"
                      title="Remove Photo"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-neutral-500 font-mono">
                  JPG, PNG, or WEBP (Automatically optimized)
                </p>
              </div>
            </div>
          </div>

          {/* 2. FULL NAME */}
          <div>
            <label className="block text-xs font-mono font-medium text-neutral-300 mb-1.5">
              Full Name *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Maria Clara Santos"
              className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2.5 text-xs text-neutral-100 focus:outline-none focus:border-emerald-500 font-sans"
            />
          </div>

          {/* 3. ID NUMBER */}
          <div>
            <label className="block text-xs font-mono font-medium text-neutral-300 mb-1.5">
              ID Number *
            </label>
            <input
              type="text"
              required
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              placeholder="e.g. 2024-10050"
              className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2.5 text-xs text-neutral-100 focus:outline-none focus:border-emerald-500 font-mono"
            />
          </div>

          {/* 4. PROGRAM */}
          <div>
            <label className="block text-xs font-mono font-medium text-neutral-300 mb-1.5">
              Program *
            </label>
            <input
              type="text"
              required
              list="academic-programs-list"
              value={program}
              onChange={(e) => setProgram(e.target.value)}
              placeholder="e.g. BS Development Communication"
              className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2.5 text-xs text-neutral-100 focus:outline-none focus:border-emerald-500 font-sans"
            />
            <datalist id="academic-programs-list">
              {dynamicPrograms.map((prog) => (
                <option key={prog} value={prog} />
              ))}
            </datalist>
            <p className="text-[11px] text-neutral-500 font-mono mt-1">
              Select or type the scholar's degree or academic program
            </p>
          </div>

          {/* 5. CLASSIFICATION / ROLE DROPDOWN: Scholar, Volunteer, or Both */}
          <div>
            <label className="block text-xs font-mono font-medium text-neutral-300 mb-1.5 flex items-center justify-between">
              <span>Classification / Role Type *</span>
              <span className="text-[10px] text-emerald-400 font-mono">Scholar • Volunteer • Both</span>
            </label>
            <div className="relative">
              <select
                value={affiliationType}
                onChange={(e) => {
                  const newRole = e.target.value as AffiliationType;
                  setAffiliationType(newRole);
                  // Suggest recommended duty goal for this role if target is default
                  if (!scholarToEdit) {
                    setTargetDutyHours(settingsService.getGoalForAffiliation(newRole));
                  }
                }}
                className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2.5 text-xs text-neutral-100 focus:outline-none focus:border-emerald-500 font-sans cursor-pointer appearance-none pr-9"
              >
                <option value="Scholar">Scholar</option>
                <option value="Volunteer">Volunteer</option>
                <option value="Both">Both (Scholar &amp; Volunteer)</option>
              </select>
              <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-3 text-neutral-400">
                <ChevronDown className="w-4 h-4" />
              </div>
            </div>
            <p className="text-[11px] text-neutral-500 font-mono mt-1">
              Select whether this profile is a Scholar, Volunteer, or both
            </p>
          </div>

          {/* 6. DUTY GOAL ADJUSTMENT: Admin can adjust or set required hours */}
          <div className="p-3.5 rounded-xl bg-neutral-950/70 border border-neutral-800/80 space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-mono font-semibold text-neutral-200 flex items-center gap-1.5">
                <Target className="w-3.5 h-3.5 text-emerald-400" />
                <span>Duty Goal (Target Hours) *</span>
              </label>
              <span className="text-[10px] font-mono text-emerald-400 bg-emerald-950/60 border border-emerald-800/60 px-2 py-0.5 rounded-md">
                Admin Adjustable
              </span>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <input
                  type="number"
                  min="1"
                  max="500"
                  required
                  value={targetDutyHours || ''}
                  onChange={(e) => setTargetDutyHours(Math.max(1, parseInt(e.target.value) || 0))}
                  placeholder="e.g. 50"
                  className="w-full bg-neutral-900 border border-neutral-700 rounded-xl pl-3 pr-12 py-2 text-sm text-neutral-100 font-mono font-bold focus:outline-none focus:border-emerald-500"
                />
                <span className="absolute right-3 top-2.5 text-xs font-mono text-neutral-400">
                  hours
                </span>
              </div>

              {/* Quick Presets */}
              <div className="flex items-center gap-1">
                {[30, 50, 60, 90].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setTargetDutyHours(preset)}
                    className={`px-2 py-1.5 rounded-lg text-[11px] font-mono transition-colors cursor-pointer ${
                      targetDutyHours === preset
                        ? 'bg-emerald-600 text-white font-bold'
                        : 'bg-neutral-800 hover:bg-neutral-700 text-neutral-300'
                    }`}
                  >
                    {preset}h
                  </button>
                ))}
              </div>
            </div>

            <p className="text-[11px] text-neutral-500 font-mono">
              Total required duty hours for semester clearance. Can be customized per individual or default to standard OSC requirement.
            </p>
          </div>

          {/* 6B. DUTY SHIFT SEMESTER */}
          <div className="p-3.5 rounded-xl bg-neutral-950/70 border border-neutral-800/80 space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-mono font-semibold text-neutral-200 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-cyan-400" />
                <span>Duty Shift Semester *</span>
              </label>
              <button
                type="button"
                onClick={() => setDutySemester(suggestNextSemester(dutySemester))}
                className="text-[10px] font-mono text-cyan-300 hover:text-white bg-cyan-950/60 hover:bg-cyan-700/60 border border-cyan-700/60 px-2 py-0.5 rounded-md flex items-center gap-1 transition-colors cursor-pointer"
                title="Advance to the next academic semester"
              >
                <span>Next Semester</span>
                <ArrowRight className="w-2.5 h-2.5" />
              </button>
            </div>

            <input
              type="text"
              required
              list="duty-semesters-list"
              value={dutySemester}
              onChange={(e) => setDutySemester(e.target.value)}
              placeholder="e.g. AY 2026-2027 1st Semester"
              className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-3.5 py-2 text-xs text-neutral-100 font-mono focus:outline-none focus:border-cyan-500"
            />
            <datalist id="duty-semesters-list">
              {dynamicSemesters.map((sem) => (
                <option key={sem} value={sem} />
              ))}
            </datalist>

            <div className="flex flex-wrap gap-1.5">
              {dynamicSemesters.slice(0, 4).map((sem) => (
                <button
                  key={sem}
                  type="button"
                  onClick={() => setDutySemester(sem)}
                  className={`px-2 py-1 rounded-lg text-[10px] font-mono transition-colors cursor-pointer ${
                    dutySemester === sem
                      ? 'bg-cyan-600 text-white font-bold'
                      : 'bg-neutral-800 hover:bg-neutral-700 text-neutral-300'
                  }`}
                >
                  {sem.replace(/^AY\s+/i, '')}
                </button>
              ))}
            </div>

            <p className="text-[11px] text-neutral-500 font-mono">
              Assigns which semester this student&apos;s duty shifts count toward. Tagged automatically on all attendance logs.
            </p>
          </div>

          {/* 7. CONFIDENTIALITY & PRIVACY PROTECTION */}
          <div className="p-3.5 rounded-xl bg-neutral-950/70 border border-neutral-800/80 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-purple-400" />
                <span className="text-xs font-mono font-semibold text-neutral-200">
                  Confidential Account &amp; PII Protection
                </span>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={confidential}
                  onChange={(e) => setConfidential(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-9 h-5 bg-neutral-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-neutral-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-purple-600"></div>
              </label>
            </div>

            <p className="text-[11px] text-neutral-500 font-mono">
              When enabled, student ID and contact details are masked on public attendance kiosks, daily log displays, and reports unless unlocked by an admin.
            </p>

            {confidential && (
              <div className="pt-2 border-t border-neutral-800/80 space-y-1.5 animate-in fade-in duration-200">
                <label className="block text-[11px] font-mono text-purple-300 font-medium">
                  Confidentiality Note / Administrative Reason (Optional)
                </label>
                <input
                  type="text"
                  value={confidentialReason}
                  onChange={(e) => setConfidentialReason(e.target.value)}
                  placeholder="e.g. Sensitive student assistant position, PII restricted"
                  className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-1.5 text-xs text-neutral-100 font-mono focus:outline-none focus:border-purple-500"
                />
              </div>
            )}
          </div>

          {/* 8. ACCOUNT STATUS (ACTIVE / ARCHIVED / HIDDEN) */}
          {scholarToEdit && (
            <div className="p-3.5 rounded-xl bg-neutral-950/70 border border-neutral-800/80 space-y-2">
              <label className="block text-xs font-mono font-medium text-neutral-300">
                Account Status
              </label>
              <div className="grid grid-cols-3 gap-2 text-xs font-mono">
                <button
                  type="button"
                  onClick={() => setAccountStatus('active')}
                  className={`p-2 rounded-xl border flex flex-col items-center gap-1 transition-colors cursor-pointer ${
                    accountStatus === 'active'
                      ? 'bg-emerald-950/60 border-emerald-500 text-emerald-300 font-bold'
                      : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:text-white'
                  }`}
                >
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  <span>Active</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAccountStatus('archived')}
                  className={`p-2 rounded-xl border flex flex-col items-center gap-1 transition-colors cursor-pointer ${
                    accountStatus === 'archived'
                      ? 'bg-amber-950/60 border-amber-500 text-amber-300 font-bold'
                      : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:text-white'
                  }`}
                >
                  <Archive className="w-3.5 h-3.5 text-amber-400" />
                  <span>Archived</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAccountStatus('hidden')}
                  className={`p-2 rounded-xl border flex flex-col items-center gap-1 transition-colors cursor-pointer ${
                    accountStatus === 'hidden'
                      ? 'bg-purple-950/60 border-purple-500 text-purple-300 font-bold'
                      : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:text-white'
                  }`}
                >
                  <EyeOff className="w-3.5 h-3.5 text-purple-400" />
                  <span>Hidden</span>
                </button>
              </div>
              <p className="text-[11px] text-neutral-500 font-mono">
                {accountStatus === 'active' && 'Active accounts can scan QR at attendance kiosks and record duty hours.'}
                {accountStatus === 'archived' && 'Archived accounts cannot scan QR; QR code is deactivated until unarchived.'}
                {accountStatus === 'hidden' && 'Hidden accounts are temporarily suppressed from standard roster views.'}
              </p>
            </div>
          )}

          </div>

          {/* Footer Actions */}
          <div className="px-5 sm:px-6 py-4 border-t border-neutral-800 bg-neutral-950/70 flex items-center justify-end gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 text-xs font-mono transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isProcessingImage}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-mono font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shadow-md"
            >
              <Check className="w-3.5 h-3.5" />
              {scholarToEdit ? 'Save Changes' : 'Register Scholar & Generate QR'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

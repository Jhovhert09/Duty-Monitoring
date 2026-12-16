import React, { useState } from 'react';
import {
  X,
  Settings,
  Check,
  Target,
  Clock,
  ShieldCheck,
  Building,
  GraduationCap,
  Plus,
  Trash2,
  RefreshCw,
  AlertCircle,
  FileText,
  KeyRound,
  Lock,
  Users,
  UserPlus,
} from 'lucide-react';
import {
  settingsService,
  DEFAULT_DUTY_SETTINGS,
} from '../services/settingsService';
import { adminAuthService } from '../services/adminAuthService';
import { adminLogService } from '../services/adminLogService';
import { updatesService } from '../services/updatesService';
import { AdminCredentialsModal } from './AdminCredentialsModal';
import { AcademicYearSemesterInput } from './AcademicYearSemesterInput';
import {
  DutyGoalSettings,
  LunchBreakPolicy,
  SystemOrganizationConfig,
  SystemSignatories,
} from '../types';

interface SystemSettingsModalProps {
  onClose: () => void;
  onSaved?: () => void;
  readOnly?: boolean;
}

export const SystemSettingsModal: React.FC<SystemSettingsModalProps> = ({
  onClose,
  onSaved,
  readOnly,
}) => {
  const isReadOnly = Boolean(readOnly) || adminAuthService.isViewOnly();
  const currentSettings = settingsService.getSettings();

  // Active section tab inside settings modal
  const [activeSection, setActiveSection] = useState<
    'goals' | 'signatories' | 'lunch' | 'catalog' | 'branding' | 'security'
  >('goals');
  const [showCredentialsChildModal, setShowCredentialsChildModal] = useState(false);
  const [credentialsChildTab, setCredentialsChildTab] = useState<'accounts' | 'master'>('accounts');

  // Duty Goals & Semester
  const [semesterTitle, setSemesterTitle] = useState(
    currentSettings.semesterTitle || 'AY 2026-2027 1st Semester'
  );
  const [defaultGoalHours, setDefaultGoalHours] = useState<number>(
    currentSettings.defaultGoalHours || 50
  );
  const [scholarGoalHours, setScholarGoalHours] = useState<number>(
    currentSettings.scholarGoalHours || 50
  );
  const [volunteerGoalHours, setVolunteerGoalHours] = useState<number>(
    currentSettings.volunteerGoalHours || 30
  );
  const [internGoalHours, setInternGoalHours] = useState<number>(
    currentSettings.internGoalHours || 50
  );
  const [bothGoalHours, setBothGoalHours] = useState<number>(
    currentSettings.bothGoalHours || 60
  );

  // Signatories
  const [officeLeadName, setOfficeLeadName] = useState(
    currentSettings.signatories?.officeLeadName || 'Kristoffer John Panem'
  );
  const [officeLeadTitle, setOfficeLeadTitle] = useState(
    currentSettings.signatories?.officeLeadTitle || 'OFFICE LEAD CLEARANCE APPROVAL'
  );
  const [officeDepartmentName, setOfficeDepartmentName] = useState(
    currentSettings.signatories?.officeDepartmentName ||
      'Office of Strategic Communications'
  );
  const [supervisorName, setSupervisorName] = useState(
    currentSettings.signatories?.supervisorName ||
      'OSC Duty Scholar Attendance Supervisor'
  );
  const [supervisorTitle, setSupervisorTitle] = useState(
    currentSettings.signatories?.supervisorTitle || 'PREPARED & VERIFIED BY:'
  );
  const [preparerLabel, setPreparerLabel] = useState(
    currentSettings.signatories?.preparerLabel || 'PREPARED BY (STUDENT)'
  );

  // Lunch Break Policy
  const [lunchEnabled, setLunchEnabled] = useState(
    currentSettings.lunchPolicy?.enabled !== false
  );
  const [lunchStartTime, setLunchStartTime] = useState(
    currentSettings.lunchPolicy?.startTime || '12:00 PM'
  );
  const [lunchEndTime, setLunchEndTime] = useState(
    currentSettings.lunchPolicy?.endTime || '01:00 PM'
  );
  const [lunchDeductMinutes, setLunchDeductMinutes] = useState<number>(
    currentSettings.lunchPolicy?.deductMinutes || 60
  );

  // Organization Branding
  const [officeName, setOfficeName] = useState(
    currentSettings.orgConfig?.officeName || 'Office of Strategic Communications'
  );
  const [officeCode, setOfficeCode] = useState(
    currentSettings.orgConfig?.officeCode || 'OSC'
  );
  const [institutionName, setInstitutionName] = useState(
    currentSettings.orgConfig?.institutionName || 'Office of Scholar Care (OSC)'
  );
  const [dutyStationTitle, setDutyStationTitle] = useState(
    currentSettings.orgConfig?.dutyStationTitle ||
      'OSC Duty Attendance Monitoring'
  );

  // Catalog (Programs, Shifts, Units)
  const [programs, setPrograms] = useState<string[]>(
    currentSettings.availablePrograms || []
  );
  const [newProgram, setNewProgram] = useState('');

  const [shifts, setShifts] = useState<string[]>(
    currentSettings.availableShifts || []
  );
  const [newShift, setNewShift] = useState('');

  const [units, setUnits] = useState<string[]>(
    currentSettings.availableUnits || []
  );
  const [newUnit, setNewUnit] = useState('');

  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAddProgram = () => {
    if (newProgram.trim() && !programs.includes(newProgram.trim())) {
      setPrograms([...programs, newProgram.trim()]);
      setNewProgram('');
    }
  };

  const handleRemoveProgram = (prog: string) => {
    setPrograms(programs.filter((p) => p !== prog));
  };

  const handleAddShift = () => {
    if (newShift.trim() && !shifts.includes(newShift.trim())) {
      setShifts([...shifts, newShift.trim()]);
      setNewShift('');
    }
  };

  const handleRemoveShift = (sh: string) => {
    setShifts(shifts.filter((s) => s !== sh));
  };

  const handleAddUnit = () => {
    if (newUnit.trim() && !units.includes(newUnit.trim())) {
      setUnits([...units, newUnit.trim()]);
      setNewUnit('');
    }
  };

  const handleRemoveUnit = (u: string) => {
    setUnits(units.filter((unit) => unit !== u));
  };

  const handleSaveAll = async () => {
    if (isReadOnly) return;
    setIsSaving(true);
    setError(null);
    try {
      const trimmedSem = semesterTitle.trim();
      const currentSemList = settingsService.getSemesters();
      const updatedSemList =
        trimmedSem && !currentSemList.includes(trimmedSem)
          ? [trimmedSem, ...currentSemList]
          : currentSemList;

      const updatedConfig: Partial<DutyGoalSettings> = {
        semesterTitle: trimmedSem,
        availableSemesters: updatedSemList,
        defaultGoalHours: Number(defaultGoalHours) || 50,
        scholarGoalHours: Number(scholarGoalHours) || 50,
        volunteerGoalHours: Number(volunteerGoalHours) || 30,
        internGoalHours: Number(internGoalHours) || 50,
        bothGoalHours: Number(bothGoalHours) || 60,
        signatories: {
          officeLeadName: officeLeadName.trim() || 'Kristoffer John Panem',
          officeLeadTitle:
            officeLeadTitle.trim() || 'OFFICE LEAD CLEARANCE APPROVAL',
          officeDepartmentName:
            officeDepartmentName.trim() || 'Office of Strategic Communications',
          supervisorName:
            supervisorName.trim() || 'OSC Duty Scholar Attendance Supervisor',
          supervisorTitle: supervisorTitle.trim() || 'PREPARED & VERIFIED BY:',
          preparerLabel: preparerLabel.trim() || 'PREPARED BY (STUDENT)',
        },
        lunchPolicy: {
          enabled: lunchEnabled,
          startTime: lunchStartTime.trim() || '12:00 PM',
          endTime: lunchEndTime.trim() || '01:00 PM',
          deductMinutes: Number(lunchDeductMinutes) || 60,
        },
        orgConfig: {
          officeName: officeName.trim() || 'Office of Strategic Communications',
          officeCode: officeCode.trim() || 'OSC',
          institutionName:
            institutionName.trim() || 'Office of Scholar Care (OSC)',
          dutyStationTitle:
            dutyStationTitle.trim() || 'OSC Duty Attendance Monitoring',
        },
        availablePrograms: programs,
        availableShifts: shifts,
        availableUnits: units,
      };

      await settingsService.updateSettings(updatedConfig, 'Admin Portal');
      adminLogService.recordLog(
        'SYSTEM_SETTINGS_UPDATED',
        'System Policies & Signatories Updated',
        `Semester "${semesterTitle.trim()}", goal ${defaultGoalHours}h, and lunch policies synchronized.`,
        'SUCCESS'
      );
      updatesService.recordLiveSystemChange({
        title: `System Policies Updated (${trimmedSem || 'Default Term'})`,
        category: 'policy',
        summary: `Updated global duty goals (Default ${defaultGoalHours}h, Intern ${internGoalHours}h), Academic Term "${trimmedSem || 'Default'}", lunch policy, and signatories across all stations.`,
        affectedAreas: ['System Settings (/src/services/settingsService.ts)'],
        author: 'Admin Portal',
      }).catch((err) => console.warn('Deferred live update log:', err));
      setSaveSuccess(true);
      if (onSaved) onSaved();
      setTimeout(() => {
        setSaveSuccess(false);
        onClose();
      }, 1000);
    } catch (err) {
      console.error('Failed to update system settings:', err);
      setError('Failed to save settings. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetDefaults = () => {
    if (isReadOnly) return;
    if (
      window.confirm(
        'Reset all settings to default values? Any custom signatories and programs will be restored to defaults.'
      )
    ) {
      setSemesterTitle(DEFAULT_DUTY_SETTINGS.semesterTitle || '');
      setDefaultGoalHours(DEFAULT_DUTY_SETTINGS.defaultGoalHours);
      setScholarGoalHours(DEFAULT_DUTY_SETTINGS.scholarGoalHours);
      setVolunteerGoalHours(DEFAULT_DUTY_SETTINGS.volunteerGoalHours);
      setInternGoalHours(DEFAULT_DUTY_SETTINGS.internGoalHours || 50);
      setBothGoalHours(DEFAULT_DUTY_SETTINGS.bothGoalHours);
      setOfficeLeadName('Kristoffer John Panem');
      setOfficeLeadTitle('OFFICE LEAD CLEARANCE APPROVAL');
      setOfficeDepartmentName('Office of Strategic Communications');
      setSupervisorName('OSC Duty Scholar Attendance Supervisor');
      setSupervisorTitle('PREPARED & VERIFIED BY:');
      setPreparerLabel('PREPARED BY (STUDENT)');
      setLunchEnabled(true);
      setLunchStartTime('12:00 PM');
      setLunchEndTime('01:00 PM');
      setLunchDeductMinutes(60);
      setOfficeName('Office of Strategic Communications');
      setOfficeCode('OSC');
      setInstitutionName('Office of Scholar Care (OSC)');
      setDutyStationTitle('OSC Duty Attendance Monitoring');
      setPrograms(DEFAULT_DUTY_SETTINGS.availablePrograms || []);
      setShifts(DEFAULT_DUTY_SETTINGS.availableShifts || []);
      setUnits(DEFAULT_DUTY_SETTINGS.availableUnits || []);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150">
      <div className="bg-neutral-900 neon-border-emerald rounded-3xl w-full max-w-3xl max-h-[92dvh] overflow-hidden shadow-2xl flex flex-col">
        {/* Modal Header */}
        <div className="p-5 sm:p-6 border-b border-neutral-800 flex items-center justify-between bg-neutral-950/70 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
              <Settings className="w-5 h-5 animate-spin-slow" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-white font-mono uppercase tracking-wide truncate">
                Dynamic System Configuration &amp; Policies
              </h2>
              <p className="text-xs text-neutral-400 font-mono truncate">
                Live Firestore sync • Customize signatories, clearance goals, lunch hours &amp; programs
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-400 hover:text-white transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Section Navigation Tabs */}
        <div className="flex items-center gap-1.5 p-3 border-b border-neutral-800 bg-neutral-950/40 overflow-x-auto no-scrollbar text-xs font-mono shrink-0">
          <button
            type="button"
            onClick={() => setActiveSection('goals')}
            className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
              activeSection === 'goals'
                ? 'bg-emerald-600 text-white font-semibold'
                : 'text-neutral-400 hover:text-white hover:bg-neutral-800'
            }`}
          >
            <Target className="w-3.5 h-3.5" />
            <span>Duty Goals &amp; Semester</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('signatories')}
            className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
              activeSection === 'signatories'
                ? 'bg-emerald-600 text-white font-semibold'
                : 'text-neutral-400 hover:text-white hover:bg-neutral-800'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Clearance Signatories</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('lunch')}
            className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
              activeSection === 'lunch'
                ? 'bg-emerald-600 text-white font-semibold'
                : 'text-neutral-400 hover:text-white hover:bg-neutral-800'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>Lunch Break Policy</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('catalog')}
            className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
              activeSection === 'catalog'
                ? 'bg-emerald-600 text-white font-semibold'
                : 'text-neutral-400 hover:text-white hover:bg-neutral-800'
            }`}
          >
            <GraduationCap className="w-3.5 h-3.5" />
            <span>Programs &amp; Shifts</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('branding')}
            className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
              activeSection === 'branding'
                ? 'bg-emerald-600 text-white font-semibold'
                : 'text-neutral-400 hover:text-white hover:bg-neutral-800'
            }`}
          >
            <Building className="w-3.5 h-3.5" />
            <span>Office Branding</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('security')}
            className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
              activeSection === 'security'
                ? 'bg-emerald-600 text-white font-semibold'
                : 'text-neutral-400 hover:text-white hover:bg-neutral-800'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>Admin Credentials</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 sm:p-6 flex-1 min-h-0 overflow-y-auto space-y-5 text-xs font-mono">
          {error && (
            <div className="p-3.5 rounded-xl bg-red-950/60 border border-red-500/40 text-red-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {saveSuccess && (
            <div className="p-3.5 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-200 flex items-center gap-2 animate-in fade-in">
              <Check className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>System settings saved &amp; synchronized live to Cloud Firestore!</span>
            </div>
          )}

          {isReadOnly && (
            <div className="p-3.5 rounded-xl bg-purple-950/40 border border-purple-500/40 text-purple-200 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-purple-400 shrink-0" />
              <span>
                <strong>View Only Mode:</strong> Viewing live system policies, signatories, lunch schedule, programs, branding, and access summary in read-only mode.
              </span>
            </div>
          )}

          {/* 1. DUTY GOALS & SEMESTER SECTION */}
          {activeSection === 'goals' && (
            <fieldset disabled={isReadOnly} className="space-y-4 disabled:opacity-90">
              <div className="p-3 rounded-2xl bg-neutral-950/60 border border-neutral-800 text-neutral-300">
                <span className="font-bold text-neutral-100 flex items-center gap-1.5">
                  <Target className="w-4 h-4 text-emerald-400" />
                  Semester Target Duty Hours Configuration
                </span>
                <p className="text-[11px] text-neutral-400 mt-1">
                  Adjust standard target requirements for clearance. When scholars reach their target goal hours, reports highlight them as CLEARED.
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-neutral-950/60 border border-neutral-800 space-y-2">
                <label className="text-neutral-300 font-semibold uppercase text-[11px] block">
                  Default Academic Year &amp; Semester / Term Title
                </label>
                <AcademicYearSemesterInput
                  value={semesterTitle}
                  onChange={setSemesterTitle}
                  availableSemesters={settingsService.getSemesters()}
                  accent="emerald"
                  showNextButton={!isReadOnly}
                  showQuickPresets={!isReadOnly}
                  disabled={isReadOnly}
                  helperText="Manually configure the default Academic Year and Term used for new student registrations and duty logs."
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="p-3.5 rounded-xl bg-neutral-950/60 border border-neutral-800 space-y-1.5">
                  <label className="text-neutral-300 font-semibold uppercase text-[11px] flex items-center justify-between">
                    <span>Default Duty Goal</span>
                    <span className="text-emerald-400 font-bold">{defaultGoalHours}h</span>
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={defaultGoalHours}
                    onChange={(e) => setDefaultGoalHours(Number(e.target.value))}
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-1.5 text-neutral-100"
                  />
                  <p className="text-[10px] text-neutral-500">General system baseline target for all accounts.</p>
                </div>

                <div className="p-3.5 rounded-xl bg-neutral-950/60 border border-neutral-800 space-y-1.5">
                  <label className="text-neutral-300 font-semibold uppercase text-[11px] flex items-center justify-between">
                    <span>Scholar Goal</span>
                    <span className="text-emerald-400 font-bold">{scholarGoalHours}h</span>
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={scholarGoalHours}
                    onChange={(e) => setScholarGoalHours(Number(e.target.value))}
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-1.5 text-neutral-100"
                  />
                  <p className="text-[10px] text-neutral-500">Target hours for full duty scholars.</p>
                </div>

                <div className="p-3.5 rounded-xl bg-neutral-950/60 border border-neutral-800 space-y-1.5">
                  <label className="text-neutral-300 font-semibold uppercase text-[11px] flex items-center justify-between">
                    <span>Volunteer Goal</span>
                    <span className="text-sky-400 font-bold">{volunteerGoalHours}h</span>
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={volunteerGoalHours}
                    onChange={(e) => setVolunteerGoalHours(Number(e.target.value))}
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-1.5 text-neutral-100"
                  />
                  <p className="text-[10px] text-neutral-500">Requirement for volunteer assistants.</p>
                </div>

                <div className="p-3.5 rounded-xl bg-neutral-950/60 border border-neutral-800 space-y-1.5">
                  <label className="text-neutral-300 font-semibold uppercase text-[11px] flex items-center justify-between">
                    <span>Intern Goal</span>
                    <span className="text-amber-400 font-bold">{internGoalHours}h</span>
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={internGoalHours}
                    onChange={(e) => setInternGoalHours(Number(e.target.value))}
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-1.5 text-neutral-100"
                  />
                  <p className="text-[10px] text-neutral-500">Required internship hours for student interns.</p>
                </div>

                <div className="p-3.5 rounded-xl bg-neutral-950/60 border border-neutral-800 space-y-1.5">
                  <label className="text-neutral-300 font-semibold uppercase text-[11px] flex items-center justify-between">
                    <span>Both (Scholar &amp; Volunteer) Goal</span>
                    <span className="text-purple-400 font-bold">{bothGoalHours}h</span>
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={bothGoalHours}
                    onChange={(e) => setBothGoalHours(Number(e.target.value))}
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-1.5 text-neutral-100"
                  />
                  <p className="text-[10px] text-neutral-500">Requirement for dual-classification roles.</p>
                </div>
              </div>
            </fieldset>
          )}

          {/* 2. CLEARANCE SIGNATORIES SECTION */}
          {activeSection === 'signatories' && (
            <fieldset disabled={isReadOnly} className="space-y-4 disabled:opacity-90">
              <div className="p-3 rounded-2xl bg-neutral-950/60 border border-neutral-800 text-neutral-300">
                <span className="font-bold text-neutral-100 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  Official Clearance &amp; Report Signatories
                </span>
                <p className="text-[11px] text-neutral-400 mt-1">
                  Dynamically customize the official signatory names and designations printed on the official PDF Duty Transcripts and clearance certifications.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-neutral-300 font-semibold uppercase text-[11px]">
                    Office Lead Signatory Name
                  </label>
                  <input
                    type="text"
                    value={officeLeadName}
                    onChange={(e) => setOfficeLeadName(e.target.value)}
                    placeholder="e.g. Kristoffer John Panem"
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2 text-neutral-100 font-bold focus:outline-none focus:border-emerald-500"
                  />
                  <p className="text-[10px] text-neutral-500">Displayed in bold above the Office Lead clearance label.</p>
                </div>

                <div className="space-y-1.5">
                  <label className="text-neutral-300 font-semibold uppercase text-[11px]">
                    Office Lead Designation / Title
                  </label>
                  <input
                    type="text"
                    value={officeLeadTitle}
                    onChange={(e) => setOfficeLeadTitle(e.target.value)}
                    placeholder="e.g. OFFICE LEAD CLEARANCE APPROVAL"
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2 text-neutral-100 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-neutral-300 font-semibold uppercase text-[11px]">
                    Attendance Supervisor / Verifier Name
                  </label>
                  <input
                    type="text"
                    value={supervisorName}
                    onChange={(e) => setSupervisorName(e.target.value)}
                    placeholder="e.g. OSC Duty Scholar Attendance Supervisor"
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2 text-neutral-100 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-neutral-300 font-semibold uppercase text-[11px]">
                    Supervisor Title Header
                  </label>
                  <input
                    type="text"
                    value={supervisorTitle}
                    onChange={(e) => setSupervisorTitle(e.target.value)}
                    placeholder="e.g. PREPARED &amp; VERIFIED BY:"
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2 text-neutral-100 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-neutral-300 font-semibold uppercase text-[11px]">
                    Student Signature Label
                  </label>
                  <input
                    type="text"
                    value={preparerLabel}
                    onChange={(e) => setPreparerLabel(e.target.value)}
                    placeholder="e.g. PREPARED BY (STUDENT)"
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2 text-neutral-100 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-neutral-300 font-semibold uppercase text-[11px]">
                    Office / Department Name
                  </label>
                  <input
                    type="text"
                    value={officeDepartmentName}
                    onChange={(e) => setOfficeDepartmentName(e.target.value)}
                    placeholder="e.g. Office of Strategic Communications"
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2 text-neutral-100 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>
            </fieldset>
          )}

          {/* 3. LUNCH BREAK POLICY SECTION */}
          {activeSection === 'lunch' && (
            <fieldset disabled={isReadOnly} className="space-y-4 disabled:opacity-90">
              <div className="p-3 rounded-2xl bg-neutral-950/60 border border-neutral-800 text-neutral-300">
                <span className="font-bold text-neutral-100 flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-emerald-400" />
                  Mandatory Lunch Break Policy &amp; Auto-Deduction
                </span>
                <p className="text-[11px] text-neutral-400 mt-1">
                  Configure whether the system automatically excludes the midday lunch break from total rendered duty hours for shifts spanning noon.
                </p>
              </div>

              {/* Toggle Enable */}
              <div className="flex items-center justify-between p-4 rounded-2xl bg-neutral-950/60 border border-neutral-800">
                <div>
                  <span className="font-bold text-neutral-200">
                    Enable Automatic Lunch Deduction
                  </span>
                  <p className="text-[11px] text-neutral-400">
                    When active, shifts that cross the designated lunch window deduct the meal period.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setLunchEnabled(!lunchEnabled)}
                  className={`w-12 h-6 flex items-center rounded-full p-1 cursor-pointer transition-colors ${
                    lunchEnabled ? 'bg-emerald-600' : 'bg-neutral-800'
                  }`}
                >
                  <div
                    className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                      lunchEnabled ? 'translate-x-6' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {lunchEnabled && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div className="space-y-1.5">
                    <label className="text-neutral-300 font-semibold uppercase text-[11px]">
                      Lunch Window Start
                    </label>
                    <input
                      type="text"
                      value={lunchStartTime}
                      onChange={(e) => setLunchStartTime(e.target.value)}
                      placeholder="12:00 PM"
                      className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2 text-neutral-100 focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-neutral-300 font-semibold uppercase text-[11px]">
                      Lunch Window End
                    </label>
                    <input
                      type="text"
                      value={lunchEndTime}
                      onChange={(e) => setLunchEndTime(e.target.value)}
                      placeholder="01:00 PM"
                      className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2 text-neutral-100 focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-neutral-300 font-semibold uppercase text-[11px]">
                      Deducted Minutes
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={180}
                      value={lunchDeductMinutes}
                      onChange={(e) => setLunchDeductMinutes(Number(e.target.value))}
                      className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2 text-neutral-100 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
              )}
            </fieldset>
          )}

          {/* 4. DYNAMIC PROGRAMS & SHIFTS CATALOG */}
          {activeSection === 'catalog' && (
            <div className="space-y-5">
              <div className="p-3 rounded-2xl bg-neutral-950/60 border border-neutral-800 text-neutral-300">
                <span className="font-bold text-neutral-100 flex items-center gap-1.5">
                  <GraduationCap className="w-4 h-4 text-emerald-400" />
                  Dynamic Academic Degree Programs
                </span>
                <p className="text-[11px] text-neutral-400 mt-1">
                  Add or remove academic programs available in student registration dropdowns.
                </p>
              </div>

              {/* Add program input */}
              {!isReadOnly && (
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newProgram}
                    onChange={(e) => setNewProgram(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddProgram())}
                    placeholder="e.g. BS Electrical Engineering, BS Biology..."
                    className="flex-1 bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2 text-neutral-100 focus:outline-none focus:border-emerald-500"
                  />
                  <button
                    type="button"
                    onClick={handleAddProgram}
                    className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add Program</span>
                  </button>
                </div>
              )}

              {/* Programs Tag cloud */}
              <div className="flex flex-wrap gap-2 p-3 bg-neutral-950/40 border border-neutral-800 rounded-2xl max-h-40 overflow-y-auto">
                {programs.map((prog) => (
                  <span
                    key={prog}
                    className="px-2.5 py-1 rounded-xl bg-neutral-900 border border-neutral-800 text-neutral-200 text-[11px] flex items-center gap-1.5"
                  >
                    <span>{prog}</span>
                    {!isReadOnly && (
                      <button
                        type="button"
                        onClick={() => handleRemoveProgram(prog)}
                        className="text-neutral-500 hover:text-red-400 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </span>
                ))}
              </div>

              {/* Assigned Shifts */}
              <div className="p-3 rounded-2xl bg-neutral-950/60 border border-neutral-800 text-neutral-300 mt-4">
                <span className="font-bold text-neutral-100 flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-emerald-400" />
                  Dynamic Duty Shift Schedules
                </span>
              </div>

              {!isReadOnly && (
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newShift}
                    onChange={(e) => setNewShift(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddShift())}
                    placeholder="e.g. Weekend Shift (09:00 - 13:00)..."
                    className="flex-1 bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2 text-neutral-100 focus:outline-none focus:border-emerald-500"
                  />
                  <button
                    type="button"
                    onClick={handleAddShift}
                    className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add Shift</span>
                  </button>
                </div>
              )}

              <div className="flex flex-wrap gap-2 p-3 bg-neutral-950/40 border border-neutral-800 rounded-2xl">
                {shifts.map((sh) => (
                  <span
                    key={sh}
                    className="px-2.5 py-1 rounded-xl bg-neutral-900 border border-neutral-800 text-neutral-200 text-[11px] flex items-center gap-1.5"
                  >
                    <span>{sh}</span>
                    {!isReadOnly && (
                      <button
                        type="button"
                        onClick={() => handleRemoveShift(sh)}
                        className="text-neutral-500 hover:text-red-400 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </span>
                ))}
              </div>

              {/* Operating Units */}
              <div className="p-3 rounded-2xl bg-neutral-950/60 border border-neutral-800 text-neutral-300 mt-4">
                <span className="font-bold text-neutral-100 flex items-center gap-1.5">
                  <Building className="w-4 h-4 text-emerald-400" />
                  Operating Units / Sub-Divisions
                </span>
              </div>

              {!isReadOnly && (
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newUnit}
                    onChange={(e) => setNewUnit(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddUnit())}
                    placeholder="e.g. Graphic Design Hub, Archives..."
                    className="flex-1 bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2 text-neutral-100 focus:outline-none focus:border-emerald-500"
                  />
                  <button
                    type="button"
                    onClick={handleAddUnit}
                    className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add Unit</span>
                  </button>
                </div>
              )}

              <div className="flex flex-wrap gap-2 p-3 bg-neutral-950/40 border border-neutral-800 rounded-2xl">
                {units.map((u) => (
                  <span
                    key={u}
                    className="px-2.5 py-1 rounded-xl bg-neutral-900 border border-neutral-800 text-neutral-200 text-[11px] flex items-center gap-1.5"
                  >
                    <span>{u}</span>
                    {!isReadOnly && (
                      <button
                        type="button"
                        onClick={() => handleRemoveUnit(u)}
                        className="text-neutral-500 hover:text-red-400 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* 5. OFFICE BRANDING SECTION */}
          {activeSection === 'branding' && (
            <fieldset disabled={isReadOnly} className="space-y-4 disabled:opacity-90">
              <div className="p-3 rounded-2xl bg-neutral-950/60 border border-neutral-800 text-neutral-300">
                <span className="font-bold text-neutral-100 flex items-center gap-1.5">
                  <Building className="w-4 h-4 text-emerald-400" />
                  Office Identity &amp; Kiosk Display Titles
                </span>
                <p className="text-[11px] text-neutral-400 mt-1">
                  Customize the office brand name, acronym, and station display headers shown on kiosk scanners and reports.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-neutral-300 font-semibold uppercase text-[11px]">
                    Office Name
                  </label>
                  <input
                    type="text"
                    value={officeName}
                    onChange={(e) => setOfficeName(e.target.value)}
                    placeholder="e.g. Office of Strategic Communications"
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2 text-neutral-100 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-neutral-300 font-semibold uppercase text-[11px]">
                    Office Code / Acronym
                  </label>
                  <input
                    type="text"
                    value={officeCode}
                    onChange={(e) => setOfficeCode(e.target.value)}
                    placeholder="e.g. OSC"
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2 text-neutral-100 font-bold focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-neutral-300 font-semibold uppercase text-[11px]">
                    Institution / University Name
                  </label>
                  <input
                    type="text"
                    value={institutionName}
                    onChange={(e) => setInstitutionName(e.target.value)}
                    placeholder="e.g. Office of Scholar Care (OSC)"
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2 text-neutral-100 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-neutral-300 font-semibold uppercase text-[11px]">
                    System / Station Display Title
                  </label>
                  <input
                    type="text"
                    value={dutyStationTitle}
                    onChange={(e) => setDutyStationTitle(e.target.value)}
                    placeholder="e.g. OSC Duty Attendance Monitoring"
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2 text-neutral-100 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>
            </fieldset>
          )}

          {/* Tab 6: Security & Credentials */}
          {activeSection === 'security' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-2xl bg-neutral-950/60 border border-neutral-800 text-neutral-300">
                <span className="font-bold text-neutral-100 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  Administrative Access &amp; Credential Security
                </span>
                <p className="text-[11px] text-neutral-400 mt-1">
                  Manage login credentials for the Admin Portal. Passwords are saved using client-side salted SHA-256 zero-knowledge cryptographic hashes synchronized with Firestore.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 rounded-2xl bg-neutral-950 border border-neutral-800 flex flex-col justify-between">
                  <div>
                    <div className="text-[11px] font-semibold text-neutral-400 uppercase tracking-wider">
                      Active Session Account
                    </div>
                    <div className="mt-1 text-lg font-bold text-white font-mono flex items-center gap-2 flex-wrap">
                      <KeyRound className="w-4 h-4 text-emerald-400" />
                      <span>{adminAuthService.getCurrentUsername()}</span>
                      <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 font-bold">
                        {adminAuthService.getCurrentAccountRole()}
                      </span>
                    </div>
                    <p className="text-[11px] text-neutral-400 mt-2">
                      Master Admin Login: <code className="text-neutral-200 font-bold">{adminAuthService.getMasterUsername()}</code> (strictly isolated from delegated access accounts).
                    </p>
                  </div>

                  <div className="mt-4 pt-3 border-t border-neutral-850 flex items-center justify-between text-xs">
                    <span className="text-neutral-400">Issued Access Accounts:</span>
                    <span className="text-cyan-400 font-bold">
                      {adminAuthService.getAccessAccounts().filter((a) => a.active).length} Active / {adminAuthService.getAccessAccounts().length} Total
                    </span>
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-neutral-950 border border-neutral-800 flex flex-col justify-between">
                  <div>
                    <div className="text-[11px] font-semibold text-neutral-400 uppercase tracking-wider">
                      Cryptographic Storage
                    </div>
                    <div className="mt-1 text-sm font-bold text-neutral-200 font-mono flex items-center gap-2">
                      <Lock className="w-4 h-4 text-cyan-400" />
                      <span>Salted SHA-256 + 128-bit Salt</span>
                    </div>
                    <p className="text-[11px] text-neutral-400 mt-2">
                      Passwords are never transmitted or stored in plaintext. Creating or editing delegated access accounts never modifies Master Admin credentials.
                    </p>
                  </div>

                  <div className="mt-4 pt-3 border-t border-neutral-850 flex items-center justify-between text-xs">
                    <span className="text-neutral-400">Lockout Protection:</span>
                    <span className="text-emerald-400 font-bold">5 Attempts / Account</span>
                  </div>
                </div>
              </div>

              {/* Create & Manage Account Access Credentials */}
              <div className="p-4 rounded-2xl bg-gradient-to-r from-cyan-950/30 to-neutral-950 border border-cyan-500/25 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div>
                  <h4 className="text-sm font-bold text-white font-mono flex items-center gap-2">
                    <Users className="w-4 h-4 text-cyan-400" />
                    Account Access Credentials (Multi-Account)
                  </h4>
                  <p className="text-xs text-neutral-400 mt-0.5">
                    Create, enable/disable, or reset separate portal credentials (restricted to Attendance Logs, Exporting Total Duty Hours, and adding Scholar Roster entries without delete permissions) without affecting Master Admin login.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCredentialsChildTab('accounts');
                    setShowCredentialsChildModal(true);
                  }}
                  className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-semibold text-xs font-mono flex items-center gap-2 transition-all cursor-pointer shadow-lg whitespace-nowrap"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>
                    {adminAuthService.isMasterAdmin()
                      ? 'Manage Access Accounts'
                      : isReadOnly
                      ? 'View Access Status'
                      : 'My Access Password'}
                  </span>
                </button>
              </div>

              <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-950/30 to-neutral-950 border border-emerald-500/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div>
                  <h4 className="text-sm font-bold text-white font-mono flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-emerald-400" />
                    Change Master Admin Username &amp; Password
                  </h4>
                  <p className="text-xs text-neutral-400 mt-0.5">
                    Update primary Master Admin credentials independently from delegated access accounts.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCredentialsChildTab('master');
                    setShowCredentialsChildModal(true);
                  }}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs font-mono flex items-center gap-2 transition-all cursor-pointer shadow-lg whitespace-nowrap"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Master Admin Login</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-4 border-t border-neutral-800 bg-neutral-950/70 flex flex-wrap items-center justify-between gap-3 text-xs font-mono shrink-0">
          {!isReadOnly ? (
            <button
              type="button"
              onClick={handleResetDefaults}
              className="px-3.5 py-1.5 rounded-xl text-neutral-400 hover:text-amber-400 hover:bg-neutral-800 transition-colors cursor-pointer flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Restore Defaults</span>
            </button>
          ) : (
            <span className="text-purple-300 text-[11px]">Read-Only Inspection</span>
          )}

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-4 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white transition-colors cursor-pointer"
            >
              {isReadOnly ? 'Close' : 'Cancel'}
            </button>
            {!isReadOnly && (
              <button
                type="button"
                onClick={handleSaveAll}
                disabled={isSaving}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center gap-2 transition-colors cursor-pointer shadow-lg disabled:opacity-50"
              >
                <Check className="w-4 h-4" />
                <span>{isSaving ? 'Syncing to Cloud...' : 'Save & Sync Live'}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {showCredentialsChildModal && (
        <AdminCredentialsModal
          initialTab={credentialsChildTab}
          onClose={() => setShowCredentialsChildModal(false)}
        />
      )}
    </div>
  );
};

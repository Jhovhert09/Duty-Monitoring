import React, { useEffect, useRef, useState } from 'react';
import {
  Users,
  User,
  CalendarCheck,
  Download,
  Plus,
  Search,
  Filter,
  Trash2,
  Edit2,
  QrCode,
  LogOut,
  ArrowLeft,
  Lock,
  Eye,
  EyeOff,
  Clock,
  Printer,
  ShieldCheck,
  CheckCircle,
  FileSpreadsheet,
  AlertCircle,
  RefreshCw,
  Database,
  Radio,
  Wifi,
  Check,
  Target,
  FileText,
  Archive,
  ArchiveRestore,
  AlertTriangle,
  Loader2,
  FileImage,
  FolderArchive,
  History,
  Sparkles,
  Settings,
  KeyRound,
  Shield,
  ShieldAlert,
  BarChart3,
  ArrowUpDown,
  ArrowDownAZ,
  ArrowUpAZ,
  ArrowDown01,
  ArrowUp10,
  Hash,
  LayoutGrid,
  List,
  RotateCw,
  RotateCcw,
  FlipHorizontal,
  Zap,
  ClipboardList,
  Calendar,
  ChevronDown,
  Layers,
} from 'lucide-react';
import { RunningNeonCard } from './RunningNeonCard';
import { generateQRDataUrl } from '../utils/qrGenerator';
import { downloadScholarBadgePNG } from '../utils/badgeImageGenerator';
import {
  attendanceService,
  getTodayDateString,
  OFFICIAL_DUTY_START_MINUTES,
  parseTimeToMinutes,
} from '../services/attendanceService';
import { pdfReportService } from '../services/pdfReportService';
import { rosterService } from '../services/rosterService';
import { collectAllSemesterOptions, compareSemesters, settingsService } from '../services/settingsService';
import { adminAuthService } from '../services/adminAuthService';
import { adminLogService } from '../services/adminLogService';
import { syncService, SyncPing } from '../services/syncService';
import { updatesService } from '../services/updatesService';
import { maskEmail, maskPhone, maskStudentId } from '../utils/privacyHelper';
import { AttendanceFilter, AttendanceLog, ExportMetadata, Scholar, AffiliationType, ScholarDutySummary } from '../types';
import { AdminCredentialsModal } from './AdminCredentialsModal';
import { AdminLogsView } from './AdminLogsView';
import { BatchPrintBadges } from './BatchPrintBadges';
import { DutyGoalModal } from './DutyGoalModal';
import { DutyHoursReport } from './DutyHoursReport';
import { EditLogModal } from './EditLogModal';
import { ManualLogModal } from './ManualLogModal';
import { ScholarFormModal } from './ScholarFormModal';
import { ScholarQRModal } from './ScholarQRModal';
import { SystemSettingsModal } from './SystemSettingsModal';
import { SystemUpdatesView } from './SystemUpdatesView';
import { VisualAnalyticsReport } from './VisualAnalyticsReport';
import { ResetArchivedHoursModal, ResetArchiveModalAction } from './ResetArchivedHoursModal';
import { ArchivedHoursRepositoryModal } from './ArchivedHoursRepositoryModal';
import { DTRTestTemplateModal } from './DTRTestTemplateModal';
import { ExportDetailsModal } from './ExportDetailsModal';
import { exportStatsService } from '../services/exportStatsService';
import { ExportedShiftsModal } from './ExportedShiftsModal';

interface AdminPortalProps {
  onBackToScanner: () => void;
  onSimulateScanFromAdmin: (payload: string) => void;
}

export const AdminPortal: React.FC<AdminPortalProps> = ({
  onBackToScanner,
  onSimulateScanFromAdmin,
}) => {
  // Authentication State
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    return adminAuthService.isAuthenticated();
  });
  const [currentAdminUser, setCurrentAdminUser] = useState<string>(() => {
    return adminAuthService.getUsername();
  });
  const [currentAdminRole, setCurrentAdminRole] = useState<string>(() => {
    return adminAuthService.getCurrentAccountRole();
  });
  const [usernameInput, setUsernameInput] = useState<string>('');
  const [passwordInput, setPasswordInput] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState<boolean>(false);
  const [lockoutRemaining, setLockoutRemaining] = useState<number>(() => {
    return adminAuthService.getLockoutRemainingSeconds();
  });
  const [showCredentialsModal, setShowCredentialsModal] = useState<boolean>(false);
  const [credentialsModalInitialTab, setCredentialsModalInitialTab] = useState<'accounts' | 'master'>('accounts');
  const isMaster = isAuthenticated && currentAdminRole === 'Master Admin' && adminAuthService.isMasterAdmin();
  const isViewOnly = isAuthenticated && currentAdminRole === 'View Only' && adminAuthService.isViewOnly();
  const isScopedDelegated = isAuthenticated && !isMaster && !isViewOnly;

  // Confidentiality & Privacy Shield State
  const [privacyShield, setPrivacyShield] = useState<boolean>(true); // default true: confidential accounts have masked PII
  const [confirmConfidentialId, setConfirmConfidentialId] = useState<string | null>(null);
  const [confirmUnconfidentialId, setConfirmUnconfidentialId] = useState<string | null>(null);

  // Active Tab: 'logs' | 'scholars' | 'reports' | 'analytics' | 'adminlogs' | 'updates'
  const [activeTab, setActiveTab] = useState<'logs' | 'scholars' | 'reports' | 'analytics' | 'adminlogs' | 'updates'>('logs');
  const [toolsDropdownOpen, setToolsDropdownOpen] = useState<boolean>(false);
  const toolsDropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!toolsDropdownOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (toolsDropdownRef.current && !toolsDropdownRef.current.contains(e.target as Node)) {
        setToolsDropdownOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setToolsDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [toolsDropdownOpen]);

  // Data State
  const [scholars, setScholars] = useState<Scholar[]>([]);
  const [logs, setLogs] = useState<AttendanceLog[]>([]);
  const [onDutyScholars, setOnDutyScholars] = useState<
    {
      scholarId: string;
      scholarName: string;
      studentId: string;
      affiliationType: AffiliationType;
      semester: string;
      timeInDisplay: string;
      timestamp: string;
    }[]
  >([]);

  // Filter State
  const [filter, setFilter] = useState<AttendanceFilter>({
    date: 'today',
    scholarId: 'all',
    semester: 'all',
    method: 'all',
    action: 'all',
    searchQuery: '',
    sortBy: 'recent',
  });

  // Modals
  const [showScholarForm, setShowScholarForm] = useState<boolean>(false);
  const [scholarToEdit, setScholarToEdit] = useState<Scholar | null>(null);
  const [showQRModal, setShowQRModal] = useState<boolean>(false);
  const [selectedScholarForQR, setSelectedScholarForQR] = useState<Scholar | null>(null);
  const [showManualLog, setShowManualLog] = useState<boolean>(false);
  const [showBatchPrint, setShowBatchPrint] = useState<boolean>(false);
  const [showDutyGoalModal, setShowDutyGoalModal] = useState<boolean>(false);
  const [showSystemSettingsModal, setShowSystemSettingsModal] = useState<boolean>(false);
  const [showArchiveResetModal, setShowArchiveResetModal] = useState<boolean>(false);
  const [showArchivedRepositoryModal, setShowArchivedRepositoryModal] = useState<boolean>(false);
  const [showDTRTemplateModal, setShowDTRTemplateModal] = useState<boolean>(false);
  const [showExportedShiftsModal, setShowExportedShiftsModal] = useState<boolean>(false);
  const [exportedShiftsTotal, setExportedShiftsTotal] = useState<number>(0);
  const [targetScholarForReset, setTargetScholarForReset] = useState<string | null>(null);
  const [resetModalInitialAction, setResetModalInitialAction] = useState<ResetArchiveModalAction>('archive');
  const [currentDutyGoal, setCurrentDutyGoal] = useState<number>(() => {
    return settingsService.getSettings().defaultGoalHours || 50;
  });
  const [confirmDeleteLogId, setConfirmDeleteLogId] = useState<string | null>(null);
  const [confirmDeleteScholarId, setConfirmDeleteScholarId] = useState<string | null>(null);
  const [isDeletingScholar, setIsDeletingScholar] = useState<boolean>(false);
  const [logsViewMode, setLogsViewMode] = useState<'itemized' | 'dailyTotals'>('itemized');
  const [editingLog, setEditingLog] = useState<AttendanceLog | null>(null);

  // Roster Tab Filtering & Search
  const [rosterAffiliationFilter, setRosterAffiliationFilter] = useState<'all' | AffiliationType>('all');
  const [rosterStatusFilter, setRosterStatusFilter] = useState<'all' | 'active' | 'confidential' | 'hidden' | 'archived'>('all');
  const [rosterSemesterFilter, setRosterSemesterFilter] = useState<string>('all');
  const [rosterSearch, setRosterSearch] = useState<string>('');
  const [rosterSortBy, setRosterSortBy] = useState<
    'name-asc' | 'name-desc' | 'id-asc' | 'id-desc' | 'semester-desc' | 'semester-asc' | 'hours-desc' | 'recent'
  >('name-asc');
  const [rosterViewMode, setRosterViewMode] = useState<'grid' | 'table'>('grid');
  const [cardFlipEnabled, setCardFlipEnabled] = useState<boolean>(true);
  const [hoveredCardId, setHoveredCardId] = useState<string | null>(null);
  const [pinnedFlippedCardId, setPinnedFlippedCardId] = useState<string | null>(null);
  const [cardQrMap, setCardQrMap] = useState<Record<string, string>>({});
  const [neonGlowEnabled, setNeonGlowEnabled] = useState<boolean>(true);
  const [neonRunningEnabled, setNeonRunningEnabled] = useState<boolean>(true);
  const [confirmArchiveId, setConfirmArchiveId] = useState<string | null>(null);
  const [confirmUnarchiveId, setConfirmUnarchiveId] = useState<string | null>(null);
  const [scholarToArchiveModal, setScholarToArchiveModal] = useState<Scholar | null>(null);
  const [scholarToUnarchiveModal, setScholarToUnarchiveModal] = useState<Scholar | null>(null);
  const [confirmHideId, setConfirmHideId] = useState<string | null>(null);
  const [confirmUnhideId, setConfirmUnhideId] = useState<string | null>(null);
  const [rosterActionNotice, setRosterActionNotice] = useState<string | null>(null);
  const [exportingBadgeId, setExportingBadgeId] = useState<string | null>(null);

  // Pre-generate QR data URLs for 3D flip card reverse side
  useEffect(() => {
    let isMounted = true;
    const generateQRs = async () => {
      const map: Record<string, string> = {};
      for (const s of scholars) {
        try {
          map[s.id] = await generateQRDataUrl(s.qrPayload, { width: 180, margin: 1 });
        } catch (e) {
          console.error('Failed to pre-generate card QR:', e);
        }
      }
      if (isMounted) {
        setCardQrMap(map);
      }
    };
    if (scholars.length > 0) {
      generateQRs();
    }
    return () => {
      isMounted = false;
    };
  }, [scholars]);

  // Cross-device sync state
  const [lastSyncPing, setLastSyncPing] = useState<SyncPing | null>(null);
  const [isPinging, setIsPinging] = useState<boolean>(false);
  const [syncSuccessMessage, setSyncSuccessMessage] = useState<string | null>(null);
  const [latestBuildBadge, setLatestBuildBadge] = useState(() => updatesService.getLatestBuildBadge());

  // Keep Admin Portal build version & date pill synced with System Updates in real time
  useEffect(() => {
    const unsubUpdates = updatesService.subscribe(() => {
      setLatestBuildBadge(updatesService.getLatestBuildBadge());
    });
    return () => unsubUpdates();
  }, []);

  // Live admin credentials & access accounts synchronization across devices
  useEffect(() => {
    const unsubAuth = adminAuthService.subscribe(() => {
      setCurrentAdminUser(adminAuthService.getUsername());
      setCurrentAdminRole(adminAuthService.getCurrentAccountRole());
      if (!isAuthenticated) {
        const remaining = adminAuthService.getLockoutRemainingSeconds(usernameInput);
        setLockoutRemaining(remaining);
      }
    });

    const unsubAccounts = adminAuthService.subscribeAccessAccounts((accounts) => {
      setCurrentAdminUser(adminAuthService.getUsername());
      setCurrentAdminRole(adminAuthService.getCurrentAccountRole());
      if (adminAuthService.isAuthenticated() && !adminAuthService.isMasterAdmin()) {
        const activeId = adminAuthService.getCurrentAccountId();
        const match = accounts.find((a) => a.id === activeId);
        if (match && !match.active) {
          adminAuthService.logout();
          setIsAuthenticated(false);
          setAuthError('Your access account has been disabled by the Master Admin.');
        }
      }
    });

    return () => {
      unsubAuth();
      unsubAccounts();
    };
  }, [isAuthenticated, usernameInput]);

  // Live cumulative exported shifts counter (Master Admin & View Only)
  useEffect(() => {
    if (!isAuthenticated || (!isMaster && !isViewOnly)) {
      setExportedShiftsTotal(0);
      setShowExportedShiftsModal(false);
      return;
    }
    const unsub = exportStatsService.subscribe((records) => {
      setExportedShiftsTotal(exportStatsService.computeSummary(records).totalExportedDtrs);
    });
    return () => unsub();
  }, [isAuthenticated, isMaster, isViewOnly]);

  // Enforce scoped access for delegated Account Access Credentials and strict read-only for View Only:
  // - Scoped delegated: Logs, Export Total Duty Hours, Scholar Roster (view & add only).
  // - View Only: All 6 views & read-only tools visible, zero actions/mutations/exports allowed.
  useEffect(() => {
    if (isScopedDelegated) {
      if (activeTab !== 'logs' && activeTab !== 'reports' && activeTab !== 'scholars') {
        setActiveTab('logs');
      }
      if (scholarToEdit) {
        setShowScholarForm(false);
        setScholarToEdit(null);
      }
      setConfirmDeleteScholarId(null);
      setScholarToArchiveModal(null);
      setScholarToUnarchiveModal(null);
      setConfirmConfidentialId(null);
      setConfirmUnconfidentialId(null);
      setConfirmHideId(null);
      setConfirmUnhideId(null);
      setShowManualLog(false);
      setEditingLog(null);
      setConfirmDeleteLogId(null);
      setShowDutyGoalModal(false);
      setShowSystemSettingsModal(false);
      setShowArchiveResetModal(false);
      setShowArchivedRepositoryModal(false);
      setShowDTRTemplateModal(false);
      setShowExportedShiftsModal(false);
      setPrivacyShield(true);
    } else if (isViewOnly) {
      setShowScholarForm(false);
      setScholarToEdit(null);
      setConfirmDeleteScholarId(null);
      setScholarToArchiveModal(null);
      setScholarToUnarchiveModal(null);
      setConfirmConfidentialId(null);
      setConfirmUnconfidentialId(null);
      setConfirmHideId(null);
      setConfirmUnhideId(null);
      setShowManualLog(false);
      setEditingLog(null);
      setConfirmDeleteLogId(null);
      setShowArchiveResetModal(false);
      setShowDTRTemplateModal(false);
      setShowBatchPrint(false);
      setPendingAttendanceExport(null);
      setPendingRosterExport(null);
      setPrivacyShield(true);
    }
  }, [isScopedDelegated, isViewOnly, activeTab, scholarToEdit]);

  // Lockout countdown timer
  useEffect(() => {
    if (lockoutRemaining <= 0) return;
    const interval = setInterval(() => {
      setLockoutRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          setAuthError(null);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [lockoutRemaining]);

  // Real-time Firestore synchronization
  useEffect(() => {
    if (!isAuthenticated) return;

    const unsubRoster = rosterService.subscribe((updatedScholars) => {
      setScholars(updatedScholars);
      setOnDutyScholars(attendanceService.getScholarsCurrentlyOnDuty());
    });

    const unsubAttendance = attendanceService.subscribe((updatedLogs) => {
      setLogs(attendanceService.filterLogs(filter));
      setOnDutyScholars(attendanceService.getScholarsCurrentlyOnDuty());
    });

    const unsubSync = syncService.subscribe((ping) => {
      setLastSyncPing(ping);
      if (ping.senderDeviceId !== syncService.currentDeviceId) {
        setSyncSuccessMessage(`Live ping received from ${ping.senderDeviceId}!`);
        setTimeout(() => setSyncSuccessMessage(null), 4000);
      }
    });

    const unsubSettings = settingsService.subscribe((settings) => {
      if (settings.defaultGoalHours) {
        setCurrentDutyGoal(settings.defaultGoalHours);
      }
    });

    return () => {
      unsubRoster();
      unsubAttendance();
      unsubSync();
      unsubSettings();
    };
  }, [isAuthenticated, filter]);

  useEffect(() => {
    if (isAuthenticated && activeTab === 'logs') {
      setLogs(attendanceService.filterLogs(filter));
      setOnDutyScholars(attendanceService.getScholarsCurrentlyOnDuty());
    }
  }, [isAuthenticated, activeTab, filter]);

  const handleTestSyncPing = async () => {
    if (!isMaster) return;
    setIsPinging(true);
    try {
      await syncService.sendTestPing();
      setSyncSuccessMessage('Broadcasted sync ping to all connected devices!');
      setTimeout(() => setSyncSuccessMessage(null), 3500);
    } catch (err) {
      console.error('Failed to send test ping:', err);
    } finally {
      setIsPinging(false);
    }
  };

  const refreshData = () => {
    setScholars(rosterService.getScholars());
    setLogs(attendanceService.filterLogs(filter));
    setOnDutyScholars(attendanceService.getScholarsCurrentlyOnDuty());
  };

  // Handle Login
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setIsLoggingIn(true);

    try {
      const res = await adminAuthService.verifyLogin(usernameInput, passwordInput);
      if (res.success) {
        setIsAuthenticated(true);
        const loggedUser = adminAuthService.getUsername();
        const loggedRole = adminAuthService.getCurrentAccountRole();
        setCurrentAdminUser(loggedUser);
        setCurrentAdminRole(loggedRole);
        setUsernameInput('');
        setPasswordInput('');
        setLockoutRemaining(0);
        adminLogService.recordLog(
          'LOGIN_SUCCESS',
          loggedRole === 'Master Admin'
            ? 'Master Admin Login Succeeded'
            : `${loggedRole} Access Login Succeeded`,
          `Session authenticated for "${loggedUser}" (${loggedRole}).`,
          'SUCCESS',
          loggedUser
        );
      } else {
        setAuthError(res.error || 'Invalid credentials. Check username or security password.');
        if (res.remainingSeconds) {
          setLockoutRemaining(res.remainingSeconds);
          adminLogService.recordLog(
            'SECURITY_LOCKOUT_TRIGGERED',
            'Security Lockout Triggered',
            `Failed login attempts exceeded limit for user "${usernameInput || 'unknown'}". ${res.remainingSeconds}s cooldown active.`,
            'FAILED',
            usernameInput || 'unknown'
          );
        } else {
          adminLogService.recordLog(
            'LOGIN_FAILED',
            'Failed Admin Login Attempt',
            `Authentication failed for user "${usernameInput || 'unknown'}". Incorrect password entered.`,
            'WARNING',
            usernameInput || 'unknown'
          );
        }
      }
    } catch (err) {
      setAuthError('Authentication failed. Please check credentials.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = () => {
    adminLogService.recordLog(
      'LOGOUT',
      'Administrator Signed Out',
      `Active administration session for "${currentAdminUser}" was safely terminated.`,
      'SUCCESS',
      currentAdminUser
    );
    adminAuthService.logout();
    setIsAuthenticated(false);
  };

  const handleToggleConfidential = async (id: string, name: string, makeConfidential: boolean) => {
    if (!adminAuthService.isMasterAdmin()) return;
    try {
      await rosterService.setScholarConfidential(id, makeConfidential);
      setConfirmConfidentialId(null);
      setConfirmUnconfidentialId(null);
      if (makeConfidential) {
        setRosterActionNotice(`Account for "${name}" is now marked as CONFIDENTIAL with masked PII.`);
      } else {
        setRosterActionNotice(`Confidentiality removed for "${name}". Restored to standard account visibility.`);
      }
      adminLogService.recordLog(
        'SCHOLAR_CONFIDENTIAL_TOGGLED',
        makeConfidential ? 'Scholar Marked Confidential' : 'Confidentiality Removed',
        `Scholar "${name}" (${id}) status changed: ${makeConfidential ? 'Confidential (PII masked)' : 'Standard public account'}.`,
        'SUCCESS',
        currentAdminUser
      );
      setTimeout(() => setRosterActionNotice(null), 4500);
    } catch (err) {
      console.error('Failed to update scholar confidentiality:', err);
    }
  };

  const handleDeleteLog = async (id: string) => {
    if (!adminAuthService.isMasterAdmin()) return;
    try {
      await attendanceService.deleteLog(id);
      setConfirmDeleteLogId(null);
    } catch (err) {
      console.error('Failed to delete log:', err);
    }
  };

  const handleDeleteScholar = async (id: string) => {
    if (!adminAuthService.isMasterAdmin()) return;
    const targetScholar = scholars.find((s) => s.id === id);
    setIsDeletingScholar(true);
    try {
      await rosterService.deleteScholar(id);
      setConfirmDeleteScholarId(null);
      if (pinnedFlippedCardId === id) setPinnedFlippedCardId(null);
      if (hoveredCardId === id) setHoveredCardId(null);
      if (filter.scholarId === id) {
        setFilter((prev) => ({ ...prev, scholarId: 'all' }));
      }
      await adminLogService.recordLog(
        'SCHOLAR_DELETED',
        `Deleted Scholar Account: ${targetScholar?.name || id}`,
        `Permanently deleted scholar account "${targetScholar?.name || id}" (Student ID: ${targetScholar?.studentId || 'Unknown'}, Internal ID: ${id}) from the OSC Duty Roster.`,
        'WARNING'
      );
      setRosterActionNotice(
        `Scholar account "${targetScholar?.name || id}" has been permanently deleted from the roster.`
      );
      setTimeout(() => setRosterActionNotice(null), 4500);
    } catch (err) {
      console.error('Failed to delete scholar:', err);
      setRosterActionNotice('Failed to delete scholar account. Please try again.');
      setTimeout(() => setRosterActionNotice(null), 4500);
    } finally {
      setIsDeletingScholar(false);
    }
  };

  const handleArchiveScholar = async (id: string, name: string) => {
    if (!adminAuthService.isMasterAdmin()) return;
    try {
      await rosterService.archiveScholar(id);
      setConfirmArchiveId(null);
      setScholarToArchiveModal(null);
      await adminLogService.recordLog(
        'SCHOLAR_ARCHIVED',
        `Archived Account: ${name}`,
        `Scholar account for "${name}" (ID: ${id}) was ARCHIVED. Attendance QR scanning privileges are now deactivated while historical logs remain preserved.`,
        'WARNING'
      );
      setRosterActionNotice(`Account for "${name}" has been ARCHIVED. QR attendance access is now deactivated.`);
      setTimeout(() => setRosterActionNotice(null), 4500);
    } catch (err) {
      console.error('Failed to archive scholar:', err);
    }
  };

  const handleUnarchiveScholar = async (id: string, name: string) => {
    if (!adminAuthService.isMasterAdmin()) return;
    try {
      await rosterService.unarchiveScholar(id);
      setConfirmUnarchiveId(null);
      setScholarToUnarchiveModal(null);
      await adminLogService.recordLog(
        'SCHOLAR_UNARCHIVED',
        `Unarchived Account: ${name}`,
        `Scholar account for "${name}" (ID: ${id}) was UNARCHIVED. Attendance QR scanning privileges and active duty status are restored.`,
        'SUCCESS'
      );
      setRosterActionNotice(`Account for "${name}" is UNARCHIVED. QR attendance access is restored.`);
      setTimeout(() => setRosterActionNotice(null), 4500);
    } catch (err) {
      console.error('Failed to unarchive scholar:', err);
    }
  };

  const handleHideScholar = async (id: string, name: string) => {
    if (!adminAuthService.isMasterAdmin()) return;
    try {
      await rosterService.hideScholar(id);
      setConfirmHideId(null);
      setRosterActionNotice(`Account for "${name}" is now TEMPORARILY HIDDEN from standard duty views and printing.`);
      setTimeout(() => setRosterActionNotice(null), 4500);
    } catch (err) {
      console.error('Failed to hide scholar:', err);
    }
  };

  const handleUnhideScholar = async (id: string, name: string) => {
    if (!adminAuthService.isMasterAdmin()) return;
    try {
      await rosterService.unhideScholar(id);
      setConfirmUnhideId(null);
      setRosterActionNotice(`Account for "${name}" is UNHIDDEN and restored to standard duty views.`);
      setTimeout(() => setRosterActionNotice(null), 4500);
    } catch (err) {
      console.error('Failed to unhide scholar:', err);
    }
  };

  const handleDownloadSingleBadge = async (scholar: Scholar) => {
    if (isViewOnly) return;
    try {
      setExportingBadgeId(scholar.id);
      await downloadScholarBadgePNG(scholar);
      setRosterActionNotice(`Downloaded individual PNG badge for "${scholar.name}".`);
      setTimeout(() => setRosterActionNotice(null), 3500);
    } catch (err) {
      console.error('Failed to export single badge:', err);
    } finally {
      setExportingBadgeId(null);
    }
  };

  const [pendingAttendanceExport, setPendingAttendanceExport] = useState<'pdf' | 'csv' | null>(null);
  const [isExportingAttendanceFile, setIsExportingAttendanceFile] = useState<boolean>(false);
  const [pendingRosterExport, setPendingRosterExport] = useState<{
    scholars: Scholar[];
    scopeDescription: string;
  } | null>(null);
  const [isExportingRosterPdf, setIsExportingRosterPdf] = useState<boolean>(false);

  const handleConfirmRosterPDFExport = async (exportMeta: ExportMetadata) => {
    if (!pendingRosterExport || isViewOnly) return;
    setIsExportingRosterPdf(true);
    try {
      const { scholars: exportList, scopeDescription } = pendingRosterExport;
      pdfReportService.generateScholarRosterPDF(
        {
          scholars: exportList,
          scopeDescription,
          privacyShield,
        },
        exportMeta
      );
      await exportStatsService.recordExport({
        exportType: 'SCHOLAR_ROSTER_PDF',
        exportTitle: 'Registered Scholars List (PDF)',
        shiftsCount: 0,
        recordsCount: exportList.length,
        scholarsCount: exportList.length,
        scopeDescription,
        exportedBy: exportMeta.exportedBy,
        office: exportMeta.office,
        exportedAtDisplay: exportMeta.exportedAt,
      });
      adminLogService.recordLog(
        'REPORT_EXPORTED',
        'Exported Scholars Roster List (PDF)',
        `Scope: ${scopeDescription} (${exportList.length} profiles) • Exported by ${exportMeta.exportedBy} (${exportMeta.office}) at ${exportMeta.exportedAt}.`,
        'SUCCESS'
      );
      setRosterActionNotice(
        `Exported Scholars List PDF (${exportList.length} ${exportList.length === 1 ? 'profile' : 'profiles'}) — By ${exportMeta.exportedBy} (${exportMeta.office})`
      );
      setTimeout(() => setRosterActionNotice(null), 4500);
      setPendingRosterExport(null);
    } finally {
      setIsExportingRosterPdf(false);
    }
  };

  const buildAttendanceExportScopeDesc = () => {
    let scopeDesc = 'All Records';
    if (filter.date === 'today') scopeDesc = 'Today';
    else if (filter.date === 'yesterday') scopeDesc = 'Yesterday';
    else if (filter.date === 'this-week') scopeDesc = 'Past 7 Days';
    else if (filter.date !== 'all') scopeDesc = `Date: ${filter.date}`;

    if (filter.affiliation && filter.affiliation !== 'all') {
      scopeDesc += ` • ${filter.affiliation}s`;
    }
    if (filter.semester && filter.semester !== 'all') {
      scopeDesc += ` • ${filter.semester}`;
    }
    if (filter.method && filter.method !== 'all') {
      scopeDesc += ` • ${filter.method === 'QR_SCAN' ? 'QR Scan' : filter.method === 'MANUAL_ENTRY' ? 'Manual Entry' : 'Admin Override'}`;
    }
    if (filter.action && filter.action !== 'all') {
      scopeDesc += ` • ${filter.action}`;
    }
    return scopeDesc;
  };

  const handleConfirmAttendanceExport = async (exportMeta: ExportMetadata) => {
    if (!pendingAttendanceExport || isViewOnly) return;
    setIsExportingAttendanceFile(true);
    try {
      const scopeDesc = buildAttendanceExportScopeDesc();
      const shiftsCount = logs.filter((l) => l.action === 'TIME OUT').length;
      const scholarsCount = new Set(logs.map((l) => l.scholarId)).size;
      if (pendingAttendanceExport === 'pdf') {
        pdfReportService.generateAttendanceLogsPDF(
          logs,
          scopeDesc,
          scholars,
          currentDutyGoal,
          exportMeta
        );
        await exportStatsService.recordExport({
          exportType: 'ATTENDANCE_LOGS_PDF',
          exportTitle: 'Attendance & Student Report (PDF)',
          shiftsCount,
          recordsCount: logs.length,
          scholarsCount,
          scopeDescription: scopeDesc,
          exportedBy: exportMeta.exportedBy,
          office: exportMeta.office,
          exportedAtDisplay: exportMeta.exportedAt,
        });
        adminLogService.recordLog(
          'REPORT_EXPORTED',
          'Exported Attendance & Student Report (PDF)',
          `Scope: ${scopeDesc} • Exported by ${exportMeta.exportedBy} (${exportMeta.office}) at ${exportMeta.exportedAt}.`,
          'SUCCESS'
        );
      } else {
        attendanceService.downloadCSV(logs, 'OSC_Duty_Attendance_Logs', exportMeta);
        await exportStatsService.recordExport({
          exportType: 'ATTENDANCE_LOGS_CSV',
          exportTitle: 'Attendance Logs (CSV)',
          shiftsCount,
          recordsCount: logs.length,
          scholarsCount,
          scopeDescription: scopeDesc,
          exportedBy: exportMeta.exportedBy,
          office: exportMeta.office,
          exportedAtDisplay: exportMeta.exportedAt,
        });
        adminLogService.recordLog(
          'REPORT_EXPORTED',
          'Exported Attendance Logs (CSV)',
          `Scope: ${scopeDesc} • Exported by ${exportMeta.exportedBy} (${exportMeta.office}) at ${exportMeta.exportedAt}.`,
          'SUCCESS'
        );
      }
      setRosterActionNotice(
        `Exported ${pendingAttendanceExport.toUpperCase()} — By ${exportMeta.exportedBy} (${exportMeta.office})`
      );
      setTimeout(() => setRosterActionNotice(null), 4000);
      setPendingAttendanceExport(null);
    } finally {
      setIsExportingAttendanceFile(false);
    }
  };

  const handleExportPDF = () => {
    if (isViewOnly) return;
    setPendingAttendanceExport('pdf');
  };

  const dailyTotals = React.useMemo(() => {
    return attendanceService.getDailyDutyTotals(scholars, logs, filter.includeArchived, filter.sortBy);
  }, [scholars, logs, filter.includeArchived, filter.sortBy]);

  const handleExportCSV = () => {
    if (isViewOnly) return;
    setPendingAttendanceExport('csv');
  };

  // Total duty summary & hours map per scholar (strictly active non-archived duty hours)
  const scholarSummaryMap = React.useMemo(() => {
    const map: Record<string, ScholarDutySummary> = {};
    const summaries = attendanceService.getDutyHoursSummary(scholars, 'all');
    summaries.forEach((summary) => {
      map[summary.scholarId] = summary;
    });
    return map;
  }, [scholars, logs]);

  const scholarHoursMap = React.useMemo(() => {
    const map: Record<string, string> = {};
    Object.values(scholarSummaryMap).forEach((summary) => {
      map[summary.scholarId] = summary.totalHoursDisplay;
    });
    return map;
  }, [scholarSummaryMap]);

  // Available semesters across settings, scholars, and logs
  const availableSemesterFilters = React.useMemo(() => {
    const allLogs = attendanceService.getLogs();
    return collectAllSemesterOptions([
      ...scholars.map((s) => s.dutySemester),
      ...allLogs.map((l) => l.semester),
      ...logs.map((l) => l.semester),
    ]);
  }, [scholars, logs]);

  // Metrics (mutually exclusive & filter-balanced)
  const totalLogsCount = logs.length;
  const isCompletedLog = (l: AttendanceLog): boolean => {
    if (l.action === 'TIME OUT') return true;
    return Boolean(l.timeOut && l.timeOut.trim() !== '' && l.timeOut !== '—' && l.timeOut !== l.timeIn);
  };
  const timeOutCount = logs.filter(isCompletedLog).length;
  const timeInCount = totalLogsCount - timeOutCount;
  const totalDurationMinutes = dailyTotals.reduce((acc, curr) => acc + curr.netMinutes, 0);
  const totalHours = Math.floor(totalDurationMinutes / 60);
  const remainingMins = totalDurationMinutes % 60;

  const hasNonDateScopeFilter =
    filter.scholarId !== 'all' ||
    (!!filter.affiliation && filter.affiliation !== 'all') ||
    (!!filter.semester && filter.semester !== 'all') ||
    filter.searchQuery.trim().length > 0;

  const filteredOnDutyScholars = React.useMemo(() => {
    return onDutyScholars.filter((s) => {
      if (filter.scholarId !== 'all' && s.scholarId !== filter.scholarId) return false;
      if (filter.affiliation && filter.affiliation !== 'all' && s.affiliationType !== filter.affiliation) {
        return false;
      }
      if (filter.semester && filter.semester !== 'all' && s.semester !== filter.semester) return false;
      if (filter.searchQuery.trim()) {
        const q = filter.searchQuery.toLowerCase().trim();
        const matchName = s.scholarName.toLowerCase().includes(q);
        const matchId = s.studentId.toLowerCase().includes(q);
        const matchRole = s.affiliationType.toLowerCase().includes(q);
        const matchSem = s.semester.toLowerCase().includes(q);
        if (!matchName && !matchId && !matchRole && !matchSem) return false;
      }
      return true;
    });
  }, [onDutyScholars, filter]);

  // -------------------------------------------------------------
  // LOGIN SCREEN (If not authenticated)
  // -------------------------------------------------------------
  if (!isAuthenticated) {
    return (
      <div className="w-full min-h-[100dvh] bg-neutral-950 flex flex-col items-center justify-center p-4 overflow-y-auto font-sans select-none text-neutral-100">
        <RunningNeonCard
          variant="purple"
          roundedClassName="rounded-3xl"
          innerRoundedClassName="rounded-[22px]"
          borderThickness="2px"
          className="w-full max-w-md shadow-2xl my-auto"
          innerClassName="p-6 sm:p-8 flex flex-col bg-neutral-900/95 max-h-[94dvh] overflow-y-auto"
        >
          {/* Header */}
          <div className="flex items-center justify-between pb-6 border-b border-neutral-800">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-600/20 border border-emerald-500/30 flex items-center justify-center">
                <Lock className="w-5 h-5 text-emerald-400" />
              </div>
              <div>
                <h2 className="text-base font-bold text-neutral-100 font-mono tracking-wide uppercase">
                  OSC Admin Access
                </h2>
                <p className="text-xs text-neutral-400 font-mono">
                  OSC Duty Attendance Monitoring
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onBackToScanner}
              title="Return to Front Desk Scanner"
              className="p-2 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-400 hover:text-white transition-colors cursor-pointer text-xs font-mono flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Scanner
            </button>
          </div>

          {/* Form */}
          <form onSubmit={handleLogin} className="mt-6 space-y-4">
            {lockoutRemaining > 0 && (
              <div className="p-3.5 rounded-xl bg-amber-950/70 border border-amber-600/70 text-xs text-amber-200 font-mono flex items-center gap-2.5 animate-pulse">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400" />
                <div>
                  <div className="font-bold">Security Cooldown Active</div>
                  <div className="text-[11px] text-amber-300/80">
                    5 incorrect attempts detected. Try again in {lockoutRemaining} seconds.
                  </div>
                </div>
              </div>
            )}

            {authError && lockoutRemaining === 0 && (
              <div className="p-3 rounded-xl bg-red-950/60 border border-red-800 text-xs text-red-300 font-mono flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
                <span>{authError}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-mono font-medium text-neutral-300 mb-1.5">
                Admin Username
              </label>
              <input
                type="text"
                required
                disabled={isLoggingIn}
                value={usernameInput}
                onChange={(e) => {
                  const nextUser = e.target.value;
                  setUsernameInput(nextUser);
                  setLockoutRemaining(adminAuthService.getLockoutRemainingSeconds(nextUser));
                }}
                placeholder="e.g. oscadmin"
                className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2.5 text-xs text-neutral-100 font-mono focus:outline-none focus:border-emerald-500 disabled:opacity-50"
              />
            </div>

            <div>
              <label className="block text-xs font-mono font-medium text-neutral-300 mb-1.5">
                Security Password
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  disabled={lockoutRemaining > 0 || isLoggingIn}
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Enter administrator password"
                  className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2.5 text-xs text-neutral-100 font-mono focus:outline-none focus:border-emerald-500 pr-10 disabled:opacity-50"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-2.5 text-neutral-400 hover:text-neutral-200 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Security Architecture Badge */}
            <div className="p-3 rounded-xl bg-neutral-950/80 border border-neutral-800 text-[11px] font-mono text-neutral-400 space-y-1">
              <div className="flex items-center gap-1.5 text-emerald-400 font-semibold">
                <Shield className="w-3.5 h-3.5" />
                <span>Master Admin &amp; Isolated Access Accounts</span>
              </div>
              <p className="text-[10px] text-neutral-500">
                Sign in with Master Admin credentials (default: <code className="text-neutral-300 font-bold">oscadmin</code>) or any Admin-issued Account Access Credential.
              </p>
            </div>

            <button
              type="submit"
              disabled={lockoutRemaining > 0 || isLoggingIn}
              className="w-full mt-2 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:bg-neutral-800 disabled:text-neutral-500 text-white font-mono text-xs font-semibold tracking-wider uppercase transition-colors shadow-lg cursor-pointer flex items-center justify-center gap-2"
            >
              {isLoggingIn ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Verifying Credentials...
                </>
              ) : lockoutRemaining > 0 ? (
                <>
                  <Lock className="w-3.5 h-3.5" />
                  Locked Out ({lockoutRemaining}s)
                </>
              ) : (
                'Authenticate & Enter'
              )}
            </button>
          </form>
        </RunningNeonCard>
      </div>
    );
  }

  // -------------------------------------------------------------
  // ADMIN DASHBOARD
  // -------------------------------------------------------------
  return (
    <div className="min-h-[100dvh] bg-neutral-950 text-neutral-100 font-sans flex flex-col overflow-x-hidden">
      {/* Top Header Bar */}
      <header className="sticky top-0 z-30 bg-neutral-950/95 border-b border-neutral-800 backdrop-blur-md">
        <div className="zoom-container py-3 sm:py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 sm:gap-4 min-w-0 flex-wrap">
            <button
              type="button"
              onClick={onBackToScanner}
              className="px-3 py-1.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-mono font-medium flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Return to Scanner Station
            </button>

            <div className="hidden sm:block h-4 w-px bg-neutral-800 shrink-0" />

            <div className="min-w-0">
              <h1 className="text-xs sm:text-sm font-bold text-neutral-100 font-mono uppercase tracking-wide truncate">
                OSC Duty Attendance Monitoring
              </h1>
              <p className="text-[11px] sm:text-xs text-neutral-400 font-mono truncate">
                Administration &amp; Reporting Portal • Office of Strategic Communications
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap">
            <div className="hidden lg:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-950/40 border border-emerald-800/60 text-xs font-mono text-emerald-300 whitespace-nowrap shrink-0">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>Cloud Database: Synced (Live)</span>
            </div>

            {/* Privacy Shield & PII Confidentiality Toggle (Locked to MASKED for delegated access accounts) */}
            {isMaster ? (
              <button
                type="button"
                onClick={() => setPrivacyShield(!privacyShield)}
                className={`px-3 py-1.5 rounded-xl border text-xs font-mono font-semibold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                  privacyShield
                    ? 'bg-purple-950/70 text-purple-200 border-purple-500/60 shadow-sm'
                    : 'bg-neutral-900 text-neutral-400 border-neutral-700 hover:text-white'
                }`}
                title={
                  privacyShield
                    ? 'Privacy Shield Active: Confidential student IDs and contact details are masked. Click to reveal.'
                    : 'Privacy Shield Inactive: All confidential student PII is currently revealed.'
                }
              >
                <ShieldCheck className={`w-3.5 h-3.5 ${privacyShield ? 'text-purple-400' : 'text-neutral-500'}`} />
                <span>Privacy Shield: {privacyShield ? 'MASKED' : 'REVEALED'}</span>
              </button>
            ) : (
              <div
                className="px-3 py-1.5 rounded-xl border bg-purple-950/50 text-purple-200 border-purple-500/40 text-xs font-mono font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
                title="Privacy Shield is locked to Masked for delegated access accounts"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-purple-400" />
                <span>Privacy Shield: MASKED</span>
              </div>
            )}

            {/* Admin Credentials & Access Accounts Button */}
            <button
              type="button"
              onClick={() => {
                setCredentialsModalInitialTab('accounts');
                setShowCredentialsModal(true);
              }}
              className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-xs font-mono text-neutral-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title={
                isMaster
                  ? 'Create isolated account access credentials or manage Master Admin login'
                  : isViewOnly
                  ? 'View your read-only account status'
                  : 'Update your own access password'
              }
            >
              <KeyRound className={`w-3.5 h-3.5 ${isViewOnly ? 'text-purple-400' : 'text-emerald-400'}`} />
              <span>
                {isMaster
                  ? `Admin: ${currentAdminUser}`
                  : `${currentAdminRole}: ${currentAdminUser}`}
              </span>
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded border font-bold ${
                  isViewOnly
                    ? 'bg-purple-500/20 text-purple-300 border-purple-500/40'
                    : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                }`}
              >
                {isMaster ? 'Access' : isViewOnly ? 'View Only' : 'Password'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleLogout}
              title="Sign out of Admin Portal"
              className="p-2 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-neutral-400 hover:text-red-400 border border-neutral-800 transition-colors cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Navigation Sub-header */}
      <div className="relative z-20 border-b border-neutral-800 bg-neutral-900/40">
        <div className="zoom-container py-3 flex items-center justify-between gap-3">
          {/* Retained Core 5 Navigation Tabs */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setActiveTab('logs')}
              className={`px-3.5 sm:px-4 py-2 rounded-xl text-xs font-mono font-semibold flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'logs'
                  ? 'bg-emerald-600 text-white shadow-md'
                  : 'bg-neutral-900 text-neutral-400 hover:text-neutral-200 border border-neutral-800'
              }`}
            >
              <CalendarCheck className="w-3.5 h-3.5" />
              <span>Attendance Logs ({logs.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('reports')}
              className={`px-3.5 sm:px-4 py-2 rounded-xl text-xs font-mono font-semibold flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'reports'
                  ? 'bg-emerald-600 text-white shadow-md'
                  : 'bg-neutral-900 text-neutral-400 hover:text-neutral-200 border border-neutral-800'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>{isScopedDelegated ? 'Export Total Duty Hours' : 'Duty Reports'}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('scholars')}
              className={`px-3.5 sm:px-4 py-2 rounded-xl text-xs font-mono font-semibold flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'scholars'
                  ? 'bg-emerald-600 text-white shadow-md'
                  : 'bg-neutral-900 text-neutral-400 hover:text-neutral-200 border border-neutral-800'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Scholar Roster ({scholars.length})</span>
            </button>

            {(isMaster || isViewOnly) && (
              <>
                <button
                  type="button"
                  onClick={() => setActiveTab('analytics')}
                  className={`px-3.5 sm:px-4 py-2 rounded-xl text-xs font-mono font-semibold flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    activeTab === 'analytics'
                      ? 'bg-emerald-600 text-white shadow-md'
                      : 'bg-neutral-900 text-neutral-400 hover:text-neutral-200 border border-neutral-800'
                  }`}
                >
                  <BarChart3 className="w-3.5 h-3.5" />
                  <span>Visual Analytics</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('adminlogs')}
                  className={`px-3.5 sm:px-4 py-2 rounded-xl text-xs font-mono font-semibold flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    activeTab === 'adminlogs'
                      ? 'bg-emerald-600 text-white shadow-md'
                      : 'bg-neutral-900 text-neutral-400 hover:text-neutral-200 border border-neutral-800'
                  }`}
                >
                  <ShieldAlert className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Admin Logs</span>
                </button>
              </>
            )}
          </div>

          {/* Consolidated Tools, Actions & System Dropdown */}
          <div ref={toolsDropdownRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setToolsDropdownOpen((prev) => !prev)}
              aria-expanded={toolsDropdownOpen}
              aria-haspopup="menu"
              className={`px-3.5 sm:px-4 py-2 rounded-xl text-xs font-mono font-semibold flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap border ${
                toolsDropdownOpen || ((isMaster || isViewOnly) && activeTab === 'updates')
                  ? 'bg-neutral-800 text-white border-emerald-500/60 shadow-md'
                  : 'bg-neutral-900 hover:bg-neutral-800 text-neutral-200 border-neutral-700'
              }`}
            >
              <Settings className="w-3.5 h-3.5 text-emerald-400" />
              <span>{(isMaster || isViewOnly) && activeTab === 'updates' ? 'System Updates' : 'More Tools'}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-neutral-400 transition-transform duration-150 ${
                  toolsDropdownOpen ? 'rotate-180 text-emerald-400' : ''
                }`}
              />
            </button>

            {toolsDropdownOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-2 w-72 sm:w-80 max-w-[calc(100vw-2rem)] max-h-[75dvh] overflow-y-auto rounded-2xl bg-neutral-950/95 backdrop-blur-xl border border-neutral-700/80 shadow-2xl p-2 space-y-1 z-50 font-mono text-xs"
              >
                {/* Contextual Quick Actions for Active Tab (Hidden in View Only mode) */}
                {activeTab === 'logs' && !isViewOnly && (
                  <div className="pb-1.5 mb-1.5 border-b border-neutral-800 space-y-1">
                    <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-neutral-500">
                      Attendance Actions
                    </div>
                    {isMaster && (
                      <button
                        type="button"
                        onClick={() => {
                          setToolsDropdownOpen(false);
                          setShowManualLog(true);
                        }}
                        className="w-full px-2.5 py-2 rounded-xl hover:bg-neutral-800/90 text-neutral-200 hover:text-white flex items-center gap-2.5 transition-colors cursor-pointer text-left"
                      >
                        <Plus className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span>Add Manual Record</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setToolsDropdownOpen(false);
                        handleExportPDF();
                      }}
                      className="w-full px-2.5 py-2 rounded-xl hover:bg-emerald-950/70 text-emerald-300 hover:text-emerald-200 flex items-center gap-2.5 transition-colors cursor-pointer text-left font-semibold"
                    >
                      <FileText className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span>Export Attendance &amp; Student Report (PDF)</span>
                    </button>
                    {isMaster && (
                      <button
                        type="button"
                        onClick={() => {
                          setToolsDropdownOpen(false);
                          setShowDTRTemplateModal(true);
                        }}
                        className="w-full px-2.5 py-2 rounded-xl hover:bg-cyan-950/60 text-cyan-300 hover:text-cyan-200 flex items-center gap-2.5 transition-colors cursor-pointer text-left"
                      >
                        <ClipboardList className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                        <span>DTR Test Template</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setToolsDropdownOpen(false);
                        handleExportCSV();
                      }}
                      className="w-full px-2.5 py-2 rounded-xl hover:bg-neutral-800/90 text-neutral-300 hover:text-white flex items-center gap-2.5 transition-colors cursor-pointer text-left"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                      <span>Export Logs (CSV)</span>
                    </button>
                  </div>
                )}

                {activeTab === 'scholars' && !isViewOnly && (
                  <div className="pb-1.5 mb-1.5 border-b border-neutral-800 space-y-1">
                    <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-neutral-500">
                      Roster Actions
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setToolsDropdownOpen(false);
                        setShowBatchPrint(true);
                      }}
                      className="w-full px-2.5 py-2 rounded-xl hover:bg-neutral-800/90 text-neutral-200 hover:text-white flex items-center gap-2.5 transition-colors cursor-pointer text-left"
                    >
                      <Printer className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                      <span>Print All QR Badges</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setToolsDropdownOpen(false);
                        setScholarToEdit(null);
                        setShowScholarForm(true);
                      }}
                      className="w-full px-2.5 py-2 rounded-xl hover:bg-emerald-950/70 text-emerald-300 hover:text-emerald-200 flex items-center gap-2.5 transition-colors cursor-pointer text-left font-semibold"
                    >
                      <Plus className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span>Register New Scholar</span>
                    </button>
                  </div>
                )}

                {/* System & Configuration Tools (Master Admin Only) */}
                {isMaster ? (
                  <>
                    <div className="space-y-1">
                      <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-neutral-500">
                        System &amp; Semester Tools
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setToolsDropdownOpen(false);
                          setShowSystemSettingsModal(true);
                        }}
                        className="w-full px-2.5 py-2 rounded-xl hover:bg-neutral-800/90 text-neutral-200 hover:text-white flex items-center gap-2.5 transition-colors cursor-pointer text-left"
                      >
                        <Settings className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span>System Settings</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setToolsDropdownOpen(false);
                          setCredentialsModalInitialTab('accounts');
                          setShowCredentialsModal(true);
                        }}
                        className="w-full px-2.5 py-2 rounded-xl hover:bg-cyan-950/60 text-cyan-300 hover:text-cyan-200 flex items-center gap-2.5 transition-colors cursor-pointer text-left"
                      >
                        <KeyRound className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                        <span>Account Access Credentials</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setToolsDropdownOpen(false);
                          setShowDutyGoalModal(true);
                        }}
                        className="w-full px-2.5 py-2 rounded-xl hover:bg-blue-950/60 text-blue-300 hover:text-blue-200 flex items-center justify-between gap-2 transition-colors cursor-pointer text-left"
                      >
                        <span className="flex items-center gap-2.5">
                          <Target className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                          <span>Duty Goal Target</span>
                        </span>
                        <span className="text-[11px] font-bold text-blue-300">{currentDutyGoal}h</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setToolsDropdownOpen(false);
                          setTargetScholarForReset(null);
                          setResetModalInitialAction('archive');
                          setShowArchiveResetModal(true);
                        }}
                        className="w-full px-2.5 py-2 rounded-xl hover:bg-amber-950/50 text-amber-300 hover:text-amber-200 flex items-center gap-2.5 transition-colors cursor-pointer text-left"
                      >
                        <Archive className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span>Archive / Reset / Semester</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setToolsDropdownOpen(false);
                          setShowArchivedRepositoryModal(true);
                        }}
                        className="w-full px-2.5 py-2 rounded-xl hover:bg-amber-950/50 text-amber-300 hover:text-amber-200 flex items-center gap-2.5 transition-colors cursor-pointer text-left"
                      >
                        <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span>View Archived Hours</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setToolsDropdownOpen(false);
                          setShowExportedShiftsModal(true);
                        }}
                        className="w-full px-2.5 py-2 rounded-xl hover:bg-purple-950/50 text-purple-300 hover:text-purple-200 flex items-center justify-between gap-2 transition-colors cursor-pointer text-left"
                      >
                        <span className="flex items-center gap-2.5">
                          <Layers className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                          <span>Total Exported DTR</span>
                        </span>
                        <span className="text-[11px] font-bold px-1.5 py-0.5 rounded bg-purple-950/70 border border-purple-500/40 text-purple-200 tabular-nums">
                          {exportedShiftsTotal.toLocaleString()}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setNeonRunningEnabled(!neonRunningEnabled)}
                        className="w-full px-2.5 py-2 rounded-xl hover:bg-neutral-800/90 text-neutral-200 hover:text-white flex items-center justify-between gap-2 transition-colors cursor-pointer text-left"
                      >
                        <span className="flex items-center gap-2.5">
                          <Zap className={`w-3.5 h-3.5 shrink-0 ${neonRunningEnabled ? 'text-emerald-400' : 'text-neutral-500'}`} />
                          <span>Running Neon</span>
                        </span>
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                            neonRunningEnabled
                              ? 'bg-emerald-950 text-emerald-300 border-emerald-500/50'
                              : 'bg-neutral-900 text-neutral-400 border-neutral-700'
                          }`}
                        >
                          {neonRunningEnabled ? 'ON' : 'OFF'}
                        </span>
                      </button>
                    </div>

                    {/* System Updates & Build Info */}
                    <div className="pt-1.5 mt-1.5 border-t border-neutral-800 space-y-1">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('updates');
                          setToolsDropdownOpen(false);
                        }}
                        className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 transition-colors cursor-pointer text-left ${
                          activeTab === 'updates'
                            ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/40 font-semibold'
                            : 'hover:bg-neutral-800/90 text-neutral-300 hover:text-white'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <History className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          <span>System Updates</span>
                          {latestBuildBadge.todayCount > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[9px] font-bold">
                              +{latestBuildBadge.todayCount} Today
                            </span>
                          )}
                        </span>
                        <span className="text-[10px] text-emerald-300 font-semibold">
                          {latestBuildBadge.version} · {latestBuildBadge.shortDate}
                        </span>
                      </button>
                    </div>
                  </>
                ) : isViewOnly ? (
                  <>
                    <div className="space-y-1">
                      <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-purple-400">
                        View-Only System Inspection
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setToolsDropdownOpen(false);
                          setShowSystemSettingsModal(true);
                        }}
                        className="w-full px-2.5 py-2 rounded-xl hover:bg-neutral-800/90 text-neutral-200 hover:text-white flex items-center gap-2.5 transition-colors cursor-pointer text-left"
                      >
                        <Settings className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span>System Settings (Read-Only)</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setToolsDropdownOpen(false);
                          setShowDutyGoalModal(true);
                        }}
                        className="w-full px-2.5 py-2 rounded-xl hover:bg-blue-950/60 text-blue-300 hover:text-blue-200 flex items-center justify-between gap-2 transition-colors cursor-pointer text-left"
                      >
                        <span className="flex items-center gap-2.5">
                          <Target className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                          <span>Duty Goal Target</span>
                        </span>
                        <span className="text-[11px] font-bold text-blue-300">{currentDutyGoal}h</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setToolsDropdownOpen(false);
                          setShowArchivedRepositoryModal(true);
                        }}
                        className="w-full px-2.5 py-2 rounded-xl hover:bg-amber-950/50 text-amber-300 hover:text-amber-200 flex items-center gap-2.5 transition-colors cursor-pointer text-left"
                      >
                        <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span>View Archived Hours</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setToolsDropdownOpen(false);
                          setShowExportedShiftsModal(true);
                        }}
                        className="w-full px-2.5 py-2 rounded-xl hover:bg-purple-950/50 text-purple-300 hover:text-purple-200 flex items-center justify-between gap-2 transition-colors cursor-pointer text-left"
                      >
                        <span className="flex items-center gap-2.5">
                          <Layers className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                          <span>Total Exported DTR</span>
                        </span>
                        <span className="text-[11px] font-bold px-1.5 py-0.5 rounded bg-purple-950/70 border border-purple-500/40 text-purple-200 tabular-nums">
                          {exportedShiftsTotal.toLocaleString()}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setToolsDropdownOpen(false);
                          setCredentialsModalInitialTab('accounts');
                          setShowCredentialsModal(true);
                        }}
                        className="w-full px-2.5 py-2 rounded-xl hover:bg-purple-950/50 text-purple-300 hover:text-purple-200 flex items-center gap-2.5 transition-colors cursor-pointer text-left"
                      >
                        <KeyRound className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                        <span>Account Status (View Only)</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setNeonRunningEnabled(!neonRunningEnabled)}
                        className="w-full px-2.5 py-2 rounded-xl hover:bg-neutral-800/90 text-neutral-200 hover:text-white flex items-center justify-between gap-2 transition-colors cursor-pointer text-left"
                      >
                        <span className="flex items-center gap-2.5">
                          <Zap className={`w-3.5 h-3.5 shrink-0 ${neonRunningEnabled ? 'text-emerald-400' : 'text-neutral-500'}`} />
                          <span>Running Neon</span>
                        </span>
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                            neonRunningEnabled
                              ? 'bg-emerald-950 text-emerald-300 border-emerald-500/50'
                              : 'bg-neutral-900 text-neutral-400 border-neutral-700'
                          }`}
                        >
                          {neonRunningEnabled ? 'ON' : 'OFF'}
                        </span>
                      </button>
                    </div>

                    <div className="pt-1.5 mt-1.5 border-t border-neutral-800 space-y-1">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('updates');
                          setToolsDropdownOpen(false);
                        }}
                        className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 transition-colors cursor-pointer text-left ${
                          activeTab === 'updates'
                            ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/40 font-semibold'
                            : 'hover:bg-neutral-800/90 text-neutral-300 hover:text-white'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <History className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          <span>System Updates</span>
                          {latestBuildBadge.todayCount > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[9px] font-bold">
                              +{latestBuildBadge.todayCount} Today
                            </span>
                          )}
                        </span>
                        <span className="text-[10px] text-emerald-300 font-semibold">
                          {latestBuildBadge.version} · {latestBuildBadge.shortDate}
                        </span>
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="space-y-1">
                    <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-neutral-500">
                      Scoped Access Tools
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('reports');
                        setToolsDropdownOpen(false);
                      }}
                      className="w-full px-2.5 py-2 rounded-xl hover:bg-emerald-950/60 text-emerald-300 hover:text-emerald-200 flex items-center gap-2.5 transition-colors cursor-pointer text-left"
                    >
                      <Clock className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span>Export Total Duty Hours</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setToolsDropdownOpen(false);
                        setActiveTab('scholars');
                        setScholarToEdit(null);
                        setShowScholarForm(true);
                      }}
                      className="w-full px-2.5 py-2 rounded-xl hover:bg-emerald-950/60 text-emerald-300 hover:text-emerald-200 flex items-center gap-2.5 transition-colors cursor-pointer text-left"
                    >
                      <Plus className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span>Add Scholar / Volunteer</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setToolsDropdownOpen(false);
                        setCredentialsModalInitialTab('accounts');
                        setShowCredentialsModal(true);
                      }}
                      className="w-full px-2.5 py-2 rounded-xl hover:bg-cyan-950/60 text-cyan-300 hover:text-cyan-200 flex items-center gap-2.5 transition-colors cursor-pointer text-left"
                    >
                      <KeyRound className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                      <span>My Access Password</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setNeonRunningEnabled(!neonRunningEnabled)}
                      className="w-full px-2.5 py-2 rounded-xl hover:bg-neutral-800/90 text-neutral-200 hover:text-white flex items-center justify-between gap-2 transition-colors cursor-pointer text-left"
                    >
                      <span className="flex items-center gap-2.5">
                        <Zap className={`w-3.5 h-3.5 shrink-0 ${neonRunningEnabled ? 'text-emerald-400' : 'text-neutral-500'}`} />
                        <span>Running Neon</span>
                      </span>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                          neonRunningEnabled
                            ? 'bg-emerald-950 text-emerald-300 border-emerald-500/50'
                            : 'bg-neutral-900 text-neutral-400 border-neutral-700'
                        }`}
                      >
                        {neonRunningEnabled ? 'ON' : 'OFF'}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <main className="flex-1 zoom-container py-[var(--zoom-gutter-y)] space-y-[var(--zoom-section-gap)]">
        {/* Central Cloud Database Real-Time Synchronization Card */}
        <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-950/40 via-neutral-900 to-neutral-900 border border-emerald-500/30 flex flex-wrap items-center justify-between gap-4 shadow-xl">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
              <Database className="w-5 h-5 animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold font-mono uppercase tracking-wider text-emerald-300">
                  Central Cloud Database Connected (Live Multi-Device Sync)
                </span>
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                {isViewOnly ? (
                  <span className="px-2 py-0.5 rounded-md bg-purple-950/70 border border-purple-500/40 text-purple-300 text-[10px] font-bold uppercase tracking-wider">
                    View Only • All Functions Visible (No Actions Allowed)
                  </span>
                ) : isScopedDelegated ? (
                  <span className="px-2 py-0.5 rounded-md bg-cyan-950/70 border border-cyan-500/40 text-cyan-300 text-[10px] font-bold uppercase tracking-wider">
                    Scoped Access: Logs, Duty Exports &amp; Add Scholar
                  </span>
                ) : null}
              </div>
              <p className="text-xs text-neutral-400 font-mono mt-0.5">
                Database: <span className="text-neutral-200">ai-studio-oscdutyscholarat-bef53089-5c76-43df-adf8-9a99491a3a03</span> • Device: <span className="text-emerald-400">{syncService.currentDeviceId}</span>
              </p>
              <p className="text-[11px] text-neutral-500 font-mono mt-0.5">
                {isMaster
                  ? 'Any information added, edited, deleted, or scanned is instantly reflected across all browsers & devices.'
                  : isViewOnly
                  ? 'View-only access: inspect all logs, duty reports, visual analytics, scholar roster, admin logs, and settings with all write and export actions disabled.'
                  : 'Delegated access credential: view & filter attendance logs, export total duty hours, and add new scholar roster entries (deletion protected).'}
              </p>
              {lastSyncPing && (
                <p className="text-[10px] text-emerald-400/80 font-mono mt-1">
                  Latest Cloud Activity: {lastSyncPing.message} ({new Date(lastSyncPing.timestamp).toLocaleTimeString()})
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {syncSuccessMessage && (
              <span className="text-xs font-mono text-emerald-400 bg-emerald-950/60 px-3 py-1.5 rounded-xl border border-emerald-500/40 flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5" />
                {syncSuccessMessage}
              </span>
            )}
            {(isMaster || isViewOnly) && (
              <button
                type="button"
                onClick={() => setShowExportedShiftsModal(true)}
                className="px-3.5 py-2 rounded-xl bg-purple-950/60 hover:bg-purple-900/70 text-purple-200 hover:text-white border border-purple-500/40 text-xs font-mono flex items-center gap-2 transition-colors cursor-pointer shadow-sm"
                title="View total exported DTRs cumulative from the start and full DTR export ledger"
              >
                <Layers className="w-3.5 h-3.5 text-purple-400" />
                <span>Total Exported DTR:</span>
                <span className="px-1.5 py-0.5 rounded-md bg-purple-900/80 border border-purple-400/40 font-bold text-white tabular-nums">
                  {exportedShiftsTotal.toLocaleString()}
                </span>
              </button>
            )}
            {isMaster && (
              <button
                type="button"
                onClick={handleTestSyncPing}
                disabled={isPinging}
                className="px-3.5 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 hover:text-white border border-neutral-700 text-xs font-mono flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Radio className="w-3.5 h-3.5 text-emerald-400" />
                {isPinging ? 'Broadcasting...' : 'Broadcast Test Sync Ping'}
              </button>
            )}
          </div>
        </div>

        {/* ======================================================== */}
        {/* ATTENDANCE LOGS TAB                                     */}
        {/* ======================================================== */}
        {activeTab === 'logs' && (
          <div className="space-y-[var(--zoom-section-gap)]">
            {/* Stat Cards with Running Neon Light Beam */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-[var(--zoom-section-gap)]">
              <RunningNeonCard
                variant="cyan"
                enabled={neonRunningEnabled}
                innerClassName="p-4 flex flex-col justify-between"
              >
                <span className="text-xs font-mono text-neutral-400 uppercase tracking-wider">
                  Total Records
                </span>
                <span className="text-2xl font-bold font-mono text-cyan-300 mt-1">
                  {totalLogsCount}
                </span>
                <span className="text-[11px] text-neutral-500 font-mono mt-1">
                  Matching current filters
                </span>
              </RunningNeonCard>

              <RunningNeonCard
                variant="emerald"
                enabled={neonRunningEnabled}
                innerClassName="p-4 flex flex-col justify-between"
              >
                <span className="text-xs font-mono text-neutral-400 uppercase tracking-wider">
                  Currently on Duty
                </span>
                <span className="text-2xl font-bold font-mono text-emerald-400 mt-1">
                  {filteredOnDutyScholars.length}
                </span>
                <span className="text-[11px] text-neutral-500 font-mono mt-1">
                  {hasNonDateScopeFilter ? 'Active today (matching filters)' : 'Active scholars at desk'}
                </span>
              </RunningNeonCard>

              <RunningNeonCard
                variant="purple"
                enabled={neonRunningEnabled}
                innerClassName="p-4 flex flex-col justify-between"
              >
                <span className="text-xs font-mono text-neutral-400 uppercase tracking-wider">
                  Active / Completed
                </span>
                <span className="text-2xl font-bold font-mono text-purple-300 mt-1">
                  {timeInCount} / {timeOutCount}
                </span>
                <span className="text-[11px] text-neutral-500 font-mono mt-1">
                  On duty / Completed shifts
                </span>
              </RunningNeonCard>

              <RunningNeonCard
                variant="amber"
                enabled={neonRunningEnabled}
                innerClassName="p-4 flex flex-col justify-between"
              >
                <span className="text-xs font-mono text-neutral-400 uppercase tracking-wider">
                  Duty Hours Rendered
                </span>
                <span className="text-2xl font-bold font-mono text-amber-300 mt-1">
                  {totalHours}h {remainingMins}m
                </span>
                <span className="text-[11px] text-neutral-500 font-mono mt-1">
                  Completed shifts (excl. 12PM–1PM lunch)
                </span>
              </RunningNeonCard>
            </div>

            {/* Currently on Duty Live Banner with Running Neon Light Beam */}
            {filteredOnDutyScholars.length > 0 && (
              <RunningNeonCard
                variant="emerald"
                enabled={neonRunningEnabled}
                className="w-full"
                innerClassName="p-4 bg-emerald-950/40"
              >
                <div className="flex items-center gap-2 mb-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  <span className="text-xs font-bold font-mono text-emerald-300 uppercase tracking-wide">
                    Scholars Currently On Duty (Clocked In)
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {filteredOnDutyScholars.map((s) => {
                    const inMin = parseTimeToMinutes(s.timeInDisplay);
                    const isEarly = inMin !== null && inMin < OFFICIAL_DUTY_START_MINUTES;
                    return (
                      <div
                        key={s.scholarId}
                        className="px-3 py-1.5 rounded-xl bg-neutral-900 border border-neutral-800 text-xs font-mono flex items-center gap-2 flex-wrap"
                      >
                        <span className="font-semibold text-neutral-200">{s.scholarName}</span>
                        <span className="text-neutral-500">({s.studentId})</span>
                        <span className="text-emerald-400">In at {s.timeInDisplay}</span>
                        {isEarly && (
                          <span className="px-1.5 py-0.5 rounded bg-cyan-950/70 border border-cyan-500/40 text-cyan-300 text-[10px] font-semibold">
                            Starts 8:00 AM
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </RunningNeonCard>
            )}

            {/* Filter Bar */}
            <div className="p-4 rounded-2xl bg-neutral-900 border border-neutral-800 flex flex-wrap gap-2.5 items-center">
              {/* Search */}
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={filter.searchQuery}
                  onChange={(e) => setFilter({ ...filter, searchQuery: e.target.value })}
                  placeholder="Search scholar name, ID, or semester..."
                  className="w-full bg-neutral-950 border border-neutral-800 rounded-xl pl-9 pr-3 py-2 text-xs text-neutral-200 font-sans focus:outline-none focus:border-emerald-500"
                />
              </div>

              {/* Date Filter */}
              <select
                value={filter.date}
                onChange={(e) => setFilter({ ...filter, date: e.target.value })}
                className="min-w-[140px] bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2 text-xs text-neutral-200 font-mono focus:outline-none focus:border-emerald-500"
              >
                <option value="today">Date: Today</option>
                <option value="yesterday">Date: Yesterday</option>
                <option value="this-week">Date: Past 7 Days</option>
                <option value="all">Date: All Records</option>
              </select>

              {/* Scholar Filter */}
              <select
                value={filter.scholarId}
                onChange={(e) => setFilter({ ...filter, scholarId: e.target.value })}
                className="min-w-[150px] max-w-[200px] bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2 text-xs text-neutral-200 font-sans focus:outline-none focus:border-emerald-500"
              >
                <option value="all">All Duty Scholars</option>
                {scholars.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>

              {/* Affiliation / Role Filter */}
              <select
                value={filter.affiliation || 'all'}
                onChange={(e) => setFilter({ ...filter, affiliation: e.target.value as 'all' | AffiliationType })}
                className="min-w-[130px] bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2 text-xs text-neutral-200 font-mono focus:outline-none focus:border-emerald-500"
              >
                <option value="all">Role: All Roles</option>
                <option value="Scholar">Scholars Only</option>
                <option value="Volunteer">Volunteers Only</option>
                <option value="Intern">Interns Only</option>
                <option value="Both">Both (Scholar &amp; Volunteer)</option>
              </select>

              {/* Semester Filter */}
              <select
                value={filter.semester || 'all'}
                onChange={(e) => setFilter({ ...filter, semester: e.target.value })}
                className="min-w-[160px] max-w-[215px] bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2 text-xs text-neutral-200 font-mono focus:outline-none focus:border-cyan-500"
              >
                <option value="all">Semester: All</option>
                {availableSemesterFilters.map((sem) => (
                  <option key={sem} value={sem}>
                    {sem}
                  </option>
                ))}
              </select>

              {/* Log Method Filter (QR / Manual) */}
              <select
                value={filter.method || 'all'}
                onChange={(e) =>
                  setFilter({
                    ...filter,
                    method: e.target.value as AttendanceFilter['method'],
                  })
                }
                className="min-w-[140px] bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2 text-xs text-neutral-200 font-mono focus:outline-none focus:border-emerald-500"
              >
                <option value="all">Method: All</option>
                <option value="QR_SCAN">QR Scan Only</option>
                <option value="MANUAL_ENTRY">Manual Entry Only</option>
                <option value="ADMIN_OVERRIDE">Admin Override</option>
              </select>

              {/* Time In / Time Out Filter */}
              <select
                value={filter.action}
                onChange={(e) => setFilter({ ...filter, action: e.target.value as 'all' | 'TIME IN' | 'TIME OUT' })}
                className="min-w-[140px] bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2 text-xs text-neutral-200 font-mono focus:outline-none focus:border-emerald-500"
              >
                <option value="all">Time In &amp; Out: All</option>
                <option value="TIME IN">Time In Only</option>
                <option value="TIME OUT">Time Out Only</option>
              </select>

              {/* Sort Order Selector */}
              <select
                value={filter.sortBy || 'recent'}
                onChange={(e) =>
                  setFilter({
                    ...filter,
                    sortBy: e.target.value as AttendanceFilter['sortBy'],
                  })
                }
                className="min-w-[165px] bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2 text-xs text-neutral-200 font-mono focus:outline-none focus:border-cyan-500"
                title="Sort attendance records"
              >
                <option value="recent">Sort: Newest First</option>
                <option value="oldest">Sort: Oldest First</option>
                <option value="semester-desc">Sort: Semester (Newest)</option>
                <option value="semester-asc">Sort: Semester (Oldest)</option>
                <option value="name">Sort: Scholar Name (A→Z)</option>
              </select>

              <button
                type="button"
                onClick={() =>
                  setFilter({
                    date: 'all',
                    scholarId: 'all',
                    affiliation: 'all',
                    semester: 'all',
                    method: 'all',
                    action: 'all',
                    searchQuery: '',
                    sortBy: 'recent',
                  })
                }
                className="px-2.5 py-2 text-xs font-mono text-neutral-400 hover:text-neutral-200 cursor-pointer whitespace-nowrap"
              >
                Reset
              </button>
            </div>

            {/* View Mode Toggle: Itemized Logs vs Daily Duty Totals per Student */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setLogsViewMode('itemized')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-mono font-semibold transition-all cursor-pointer ${
                    logsViewMode === 'itemized'
                      ? 'bg-neutral-800 text-white border border-neutral-700 shadow-sm'
                      : 'bg-neutral-950 text-neutral-400 hover:text-neutral-200 border border-neutral-900'
                  }`}
                >
                  Itemized Clock In &amp; Out Logs ({logs.length})
                </button>
                <button
                  type="button"
                  onClick={() => setLogsViewMode('dailyTotals')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-mono font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
                    logsViewMode === 'dailyTotals'
                      ? 'bg-emerald-950/70 text-emerald-300 border border-emerald-600/60 shadow-sm'
                      : 'bg-neutral-950 text-neutral-400 hover:text-neutral-200 border border-neutral-900'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Daily Totals per Student ({dailyTotals.length} entries • 12PM–1PM Lunch Excluded)</span>
                </button>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {isScopedDelegated && (
                  <>
                    <button
                      type="button"
                      onClick={() => setActiveTab('reports')}
                      className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-mono font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow-sm"
                    >
                      <Clock className="w-3.5 h-3.5" />
                      <span>Export Total Duty Hours</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportPDF}
                      className="px-3 py-1.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-emerald-300 border border-neutral-700 text-xs font-mono font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Logs PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportCSV}
                      className="px-3 py-1.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700 text-xs font-mono flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>Logs CSV</span>
                    </button>
                  </>
                )}
                <div className="text-[11px] font-mono text-neutral-500">
                  {logsViewMode === 'dailyTotals'
                    ? 'Early clock-ins (<8:00 AM) start at 8:00 AM • 12:00 PM – 1:00 PM lunch excluded'
                    : 'Early clock-ins (<8:00 AM) count from 8:00 AM to Time Out'}
                </div>
              </div>
            </div>

            {/* Attendance Logs Table */}
            <div className="rounded-2xl border border-neutral-800 bg-neutral-900 overflow-hidden shadow-xl">
              <div className="overflow-x-auto">
                {logsViewMode === 'dailyTotals' ? (
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-neutral-800 bg-neutral-950/80 font-mono text-neutral-400 uppercase tracking-wider">
                        <th className="py-3 px-4">Duty Date</th>
                        <th className="py-3 px-4">Scholar Name</th>
                        <th className="py-3 px-4">Student ID</th>
                        <th className="py-3 px-4">Role / Program</th>
                        <th className="py-3 px-4 text-emerald-400">First In</th>
                        <th className="py-3 px-4 text-teal-400">Last Out</th>
                        <th className="py-3 px-4 text-center">Gross Time</th>
                        <th className="py-3 px-4 text-center">Lunch Excluded (12–1PM)</th>
                        <th className="py-3 px-4 text-center text-emerald-400">Net Total Per Day</th>
                        <th className="py-3 px-4 text-center">Shifts</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-800/60 font-sans">
                      {dailyTotals.length === 0 ? (
                        <tr>
                          <td colSpan={10} className="py-12 text-center text-neutral-500 font-mono text-xs">
                            No daily duty records found matching current criteria.
                          </td>
                        </tr>
                      ) : (
                        dailyTotals.map((d, idx) => {
                          const scholarObj = scholars.find((s) => s.id === d.scholarId);
                          const isConf = !!scholarObj?.confidential;
                          return (
                            <tr key={`${d.scholarId}-${d.date}-${idx}`} className="hover:bg-neutral-800/40 transition-colors">
                              <td className="py-3 px-4 font-mono whitespace-nowrap text-neutral-200">
                                {d.formattedDate}
                              </td>
                              <td className="py-3 px-4 font-semibold text-neutral-100 whitespace-nowrap">
                                <div className="flex items-center gap-1.5">
                                  {isConf && (
                                    <span title="Confidential Scholar Account">
                                      <ShieldCheck className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                                    </span>
                                  )}
                                  <span>{d.scholarName}</span>
                                </div>
                              </td>
                              <td className="py-3 px-4 font-mono text-neutral-400 whitespace-nowrap">
                                {isConf && privacyShield ? (
                                  <span className="text-purple-300 font-bold">{maskStudentId(d.studentId, true)}</span>
                                ) : (
                                  d.studentId
                                )}
                              </td>
                            <td className="py-3 px-4 font-sans text-neutral-300">
                              <span className="px-2 py-0.5 rounded text-[10px] font-mono mr-1.5 bg-neutral-800 text-neutral-300">
                                {d.affiliationType}
                              </span>
                              <span className="text-neutral-400">{d.program}</span>
                            </td>
                            <td className="py-3 px-4 font-mono font-bold text-emerald-400 whitespace-nowrap">
                              <div>{d.firstTimeIn}</div>
                              {(() => {
                                const firstMin = parseTimeToMinutes(d.firstTimeIn);
                                if (firstMin !== null && firstMin < OFFICIAL_DUTY_START_MINUTES) {
                                  return (
                                    <div className="text-[10px] font-normal text-cyan-300/90 mt-0.5">
                                      ✓ Counted from 8:00 AM
                                    </div>
                                  );
                                }
                                return null;
                              })()}
                            </td>
                            <td className="py-3 px-4 font-mono font-bold text-teal-400 whitespace-nowrap">
                              {d.lastTimeOut}
                            </td>
                            <td className="py-3 px-4 text-center font-mono text-neutral-400">
                              {Math.floor(d.grossMinutes / 60)}h {d.grossMinutes % 60}m
                            </td>
                            <td className="py-3 px-4 text-center font-mono">
                              {d.lunchDeductedMinutes > 0 ? (
                                <span className="px-2 py-0.5 rounded-md bg-amber-950/40 border border-amber-800/50 text-amber-300 text-[11px]">
                                  {Math.floor(d.lunchDeductedMinutes / 60)}h {d.lunchDeductedMinutes % 60}m excluded
                                </span>
                              ) : (
                                <span className="text-neutral-600">—</span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-center font-mono font-bold text-emerald-400 text-sm">
                              {d.netHoursDisplay}
                            </td>
                            <td className="py-3 px-4 text-center font-mono text-neutral-300">
                              {d.shiftsCount}
                            </td>
                          </tr>
                        );
                      })
                    )}
                    </tbody>
                  </table>
                ) : (
                  <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-neutral-800 bg-neutral-950/80 font-mono text-neutral-400 uppercase tracking-wider">
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4">Name</th>
                      <th className="py-3 px-4">ID Number</th>
                      <th className="py-3 px-4">Role / Program</th>
                      <th className="py-3 px-4 text-emerald-400">Time In</th>
                      <th className="py-3 px-4 text-teal-400">Time Out</th>
                      <th className="py-3 px-4">Duration</th>
                      <th className="py-3 px-4">Log Method</th>
                      <th className="py-3 px-4">Notes</th>
                      {isMaster && <th className="py-3 px-4 text-right">Actions</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-800/60 font-sans">
                    {logs.length === 0 ? (
                      <tr>
                        <td colSpan={isMaster ? 10 : 9} className="py-12 text-center text-neutral-500 font-mono text-xs">
                          No attendance records found matching current criteria.
                        </td>
                      </tr>
                    ) : (
                      logs.map((log) => {
                        const timeDetails = attendanceService.getLogTimeDetails(log);
                        const scholarObj = scholars.find((s) => s.id === log.scholarId);
                        const isConf = !!scholarObj?.confidential;
                        return (
                          <tr key={log.id} className="hover:bg-neutral-800/40 transition-colors">
                            <td className="py-3 px-4 font-mono whitespace-nowrap text-neutral-300">
                              <div>{log.date}</div>
                            </td>
                            <td className="py-3 px-4 font-semibold text-neutral-100 whitespace-nowrap">
                              <div className="flex items-center gap-2.5">
                                {(log.photoUrl || scholarObj?.photoUrl) ? (
                                  <img
                                    src={log.photoUrl || scholarObj?.photoUrl}
                                    alt={log.scholarName}
                                    className="w-7 h-7 rounded-full object-cover shrink-0 border border-neutral-700"
                                  />
                                ) : (
                                  <div className="w-7 h-7 rounded-full bg-neutral-800 text-emerald-400 font-bold text-xs flex items-center justify-center shrink-0 border border-neutral-700">
                                    {log.scholarName.charAt(0)}
                                  </div>
                                )}
                                <div className="flex items-center gap-1.5">
                                  {isConf && (
                                    <span title="Confidential Scholar Account">
                                      <ShieldCheck className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                                    </span>
                                  )}
                                  <span>{log.scholarName}</span>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-4 font-mono text-neutral-400 whitespace-nowrap">
                              {isConf && privacyShield ? (
                                <span className="text-purple-300 font-bold">{maskStudentId(log.studentId, true)}</span>
                              ) : (
                                log.studentId
                              )}
                            </td>
                            <td className="py-3 px-4 text-neutral-300 text-[11px] whitespace-nowrap">
                              <div className="flex flex-col gap-1 items-start">
                                <span
                                  className={`px-2 py-0.5 rounded-full font-mono text-[10px] font-semibold border ${
                                    (log.affiliationType || 'Scholar') === 'Volunteer'
                                      ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                                      : (log.affiliationType || 'Scholar') === 'Intern'
                                      ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                      : (log.affiliationType || 'Scholar') === 'Both'
                                      ? 'bg-purple-500/15 text-purple-300 border-purple-500/30'
                                      : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                  }`}
                                >
                                  {(log.affiliationType || 'Scholar') === 'Both' ? 'Scholar & Volunteer' : (log.affiliationType || 'Scholar')}
                                </span>
                                <span className="text-neutral-400 font-mono text-[10px] truncate max-w-[150px]">
                                  {log.program || log.assignedShift || 'OSC Duty'}
                                </span>
                                {log.semester && (
                                  <span className="px-1.5 py-0.2 rounded bg-cyan-950/60 border border-cyan-500/30 text-cyan-300 font-mono text-[9px] truncate max-w-[175px]">
                                    {log.semester}
                                  </span>
                                )}
                              </div>
                            </td>

                            {/* TIME IN COLUMN: Shows exact time in with badge */}
                            <td className="py-3 px-4 whitespace-nowrap">
                              <div className="flex items-center gap-1.5 font-mono text-xs">
                                <span className="px-2 py-0.5 rounded text-[10px] font-bold tracking-wider bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 shrink-0">
                                  TIME IN
                                </span>
                                <span className="font-bold text-neutral-100">
                                  {timeDetails.timeIn}
                                </span>
                              </div>
                            </td>

                            {/* TIME OUT COLUMN: Shows exact time out with badge or active status */}
                            <td className="py-3 px-4 whitespace-nowrap">
                              {timeDetails.timeOut ? (
                                <div className="flex items-center gap-1.5 font-mono text-xs">
                                  <span className="px-2 py-0.5 rounded text-[10px] font-bold tracking-wider bg-teal-500/15 text-teal-300 border border-teal-500/30 shrink-0">
                                    TIME OUT
                                  </span>
                                  <span className="font-bold text-teal-300">
                                    {timeDetails.timeOut}
                                  </span>
                                </div>
                              ) : (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-mono font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 animate-pulse">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                                  Active On Duty
                                </span>
                              )}
                            </td>

                            <td className="py-3 px-4 font-mono text-neutral-300 whitespace-nowrap">
                              {(timeDetails.durationDisplay || log.durationDisplay) ? (
                                <div className="flex flex-col gap-0.5">
                                  <span className="text-teal-400 font-semibold">
                                    {timeDetails.durationDisplay || log.durationDisplay}
                                  </span>
                                  {timeDetails.anchoredToOfficialStart && (
                                    <span className="text-[10px] text-cyan-300/90 font-mono">
                                      ✓ Counted from 8:00 AM
                                    </span>
                                  )}
                                  {(timeDetails.lunchDeductedMinutes || log.lunchDeductedMinutes) ? (
                                    <span className="text-[10px] text-amber-400/80 font-mono">
                                      {(timeDetails.lunchDeductedMinutes || log.lunchDeductedMinutes)}m lunch excluded
                                    </span>
                                  ) : null}
                                </div>
                              ) : timeDetails.anchoredToOfficialStart ? (
                                <span className="text-[10px] text-cyan-300/90 font-mono">
                                  Starts 8:00 AM
                                </span>
                              ) : (
                                <span className="text-neutral-600">—</span>
                              )}
                            </td>
                          <td className="py-3 px-4 font-mono text-[11px] text-neutral-400 whitespace-nowrap">
                            {log.method === 'QR_SCAN' ? (
                              <span className="text-emerald-400">QR Scan</span>
                            ) : log.method === 'ADMIN_OVERRIDE' ? (
                              <span className="text-sky-400 font-semibold">Override</span>
                            ) : (
                              <span className="text-amber-400 font-semibold">Manual</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-neutral-400 text-[11px] max-w-xs truncate">
                            {log.notes || '—'}
                          </td>
                          {isMaster && (
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              {confirmDeleteLogId === log.id ? (
                                <div className="flex items-center justify-end gap-1 font-mono text-[11px]">
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteLog(log.id)}
                                    className="px-2 py-0.5 rounded bg-red-600 hover:bg-red-500 text-white cursor-pointer"
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteLogId(null)}
                                    className="px-2 py-0.5 rounded bg-neutral-800 text-neutral-400 hover:text-white cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <div className="flex items-center justify-end gap-1">
                                  <button
                                    type="button"
                                    onClick={() => setEditingLog(log)}
                                    title="Edit record & duration"
                                    className="p-1 rounded text-neutral-400 hover:text-emerald-400 hover:bg-neutral-800 transition-colors cursor-pointer"
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteLogId(log.id)}
                                    title="Delete record"
                                    className="p-1 rounded text-neutral-500 hover:text-red-400 hover:bg-neutral-800 transition-colors cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })
                    )}
                  </tbody>
                </table>
              )}
            </div>
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* DUTY HOURS SUMMARY REPORT TAB                           */}
        {/* ======================================================== */}
        {activeTab === 'reports' && (
          <DutyHoursReport
            scholars={scholars}
            logs={logs}
            privacyShield={privacyShield}
            restrictedExportOnly={isScopedDelegated}
          />
        )}

        {/* ======================================================== */}
        {/* VISUAL ANALYTICS & GRAPH REPORTS TAB                     */}
        {/* ======================================================== */}
        {(isMaster || isViewOnly) && activeTab === 'analytics' && (
          <VisualAnalyticsReport
            scholars={scholars}
            logs={logs}
            privacyShield={privacyShield}
            readOnly={isViewOnly}
          />
        )}

        {/* ======================================================== */}
        {/* SCHOLAR ROSTER TAB (Add-Only for Delegated Access)       */}
        {/* ======================================================== */}
        {activeTab === 'scholars' && (() => {
          const scholarCount = scholars.filter((s) => (s.affiliationType || 'Scholar') === 'Scholar').length;
          const volunteerCount = scholars.filter((s) => (s.affiliationType || 'Scholar') === 'Volunteer').length;
          const internCount = scholars.filter((s) => (s.affiliationType || 'Scholar') === 'Intern').length;
          const bothCount = scholars.filter((s) => (s.affiliationType || 'Scholar') === 'Both').length;
          const activeCount = scholars.filter((s) => !s.archived && !s.hidden).length;
          const confidentialCount = scholars.filter((s) => !!s.confidential).length;
          const hiddenCount = scholars.filter((s) => !!s.hidden).length;
          const archivedCount = scholars.filter((s) => !!s.archived).length;

          const filteredRoster = scholars
            .filter((s) => {
              if (rosterStatusFilter === 'active' && (s.archived || s.hidden)) return false;
              if (rosterStatusFilter === 'confidential' && !s.confidential) return false;
              if (rosterStatusFilter === 'hidden' && !s.hidden) return false;
              if (rosterStatusFilter === 'archived' && !s.archived) return false;
              if (rosterAffiliationFilter !== 'all') {
                const aff = s.affiliationType || 'Scholar';
                if (aff !== rosterAffiliationFilter) return false;
              }
              if (rosterSemesterFilter !== 'all') {
                if ((s.dutySemester || '').trim() !== rosterSemesterFilter) return false;
              }
              if (rosterSearch.trim()) {
                const q = rosterSearch.toLowerCase().trim();
                return (
                  s.name.toLowerCase().includes(q) ||
                  s.studentId.toLowerCase().includes(q) ||
                  (s.program || '').toLowerCase().includes(q) ||
                  (s.dutySemester || '').toLowerCase().includes(q)
                );
              }
              return true;
            })
            .sort((a, b) => {
              if (rosterSortBy === 'name-asc') {
                return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
              }
              if (rosterSortBy === 'name-desc') {
                return b.name.localeCompare(a.name, undefined, { sensitivity: 'base' });
              }
              if (rosterSortBy === 'id-asc') {
                return a.studentId.localeCompare(b.studentId, undefined, { numeric: true, sensitivity: 'base' });
              }
              if (rosterSortBy === 'id-desc') {
                return b.studentId.localeCompare(a.studentId, undefined, { numeric: true, sensitivity: 'base' });
              }
              if (rosterSortBy === 'semester-desc' || rosterSortBy === 'semester-asc') {
                const dir = rosterSortBy === 'semester-asc' ? 'asc' : 'desc';
                const cmp = compareSemesters(a.dutySemester, b.dutySemester, dir);
                if (cmp !== 0) return cmp;
                return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
              }
              if (rosterSortBy === 'hours-desc') {
                const aMins = scholarSummaryMap[a.id]?.totalMinutes || 0;
                const bMins = scholarSummaryMap[b.id]?.totalMinutes || 0;
                return bMins - aMins;
              }
              if (rosterSortBy === 'recent') {
                const aTime = a.createdAt ? new Date(a.createdAt).getTime() : 0;
                const bTime = b.createdAt ? new Date(b.createdAt).getTime() : 0;
                return bTime - aTime;
              }
              return 0;
            });

          const getScholarNeonStyles = (scholar: Scholar) => {
            if (!neonGlowEnabled) {
              return {
                frontBorder: scholar.archived
                  ? 'border-amber-700/60 bg-neutral-900/95'
                  : scholar.confidential
                  ? 'border-purple-800/60 hover:border-purple-600'
                  : 'border-neutral-800 hover:border-neutral-700',
                backBorder: scholar.archived
                  ? 'border-amber-700/80 ring-1 ring-amber-500/30'
                  : scholar.confidential
                  ? 'border-purple-700/80 ring-1 ring-purple-500/30'
                  : 'border-emerald-600/70 ring-1 ring-emerald-500/20',
                topGlow: 'hidden',
                badgeRing: scholar.archived ? 'border-amber-500/40' : 'border-emerald-500/40',
                conicGradient: 'none',
                cardOuterShadow: 'shadow-lg',
                accentColor: '#10b981',
              };
            }

            if (scholar.archived) {
              return {
                frontBorder:
                  'border-2 border-amber-400 shadow-[0_0_18px_rgba(245,158,11,0.55),0_0_35px_rgba(245,158,11,0.25)] hover:shadow-[0_0_28px_rgba(245,158,11,0.8),0_0_55px_rgba(245,158,11,0.4)] bg-neutral-900/95 transition-all duration-300',
                backBorder:
                  'border-2 border-amber-400 shadow-[0_0_22px_rgba(245,158,11,0.65),0_0_45px_rgba(245,158,11,0.3)] ring-1 ring-amber-300 transition-all duration-300',
                topGlow: 'bg-gradient-to-r from-transparent via-amber-400 to-transparent shadow-[0_0_12px_rgba(245,158,11,0.9)]',
                badgeRing: 'ring-2 ring-amber-400 shadow-[0_0_10px_rgba(245,158,11,0.6)]',
                conicGradient:
                  'conic-gradient(from 0deg, transparent 0 240deg, rgba(217,119,6,0.2) 265deg, rgba(245,158,11,0.7) 295deg, rgba(251,191,36,1) 330deg, #fef08a 350deg, #fffbeb 358deg, transparent 360deg)',
                cardOuterShadow:
                  'shadow-[0_0_24px_rgba(245,158,11,0.45),0_0_50px_rgba(245,158,11,0.2)]',
                accentColor: '#f59e0b',
              };
            }

            if (scholar.confidential) {
              return {
                frontBorder:
                  'border-2 border-purple-400 shadow-[0_0_20px_rgba(168,85,247,0.55),0_0_40px_rgba(168,85,247,0.25)] hover:shadow-[0_0_30px_rgba(168,85,247,0.85),0_0_60px_rgba(168,85,247,0.4)] bg-neutral-900 transition-all duration-300',
                backBorder:
                  'border-2 border-purple-400 shadow-[0_0_24px_rgba(168,85,247,0.7),0_0_50px_rgba(168,85,247,0.35)] ring-1 ring-purple-300 transition-all duration-300',
                topGlow: 'bg-gradient-to-r from-transparent via-purple-400 to-transparent shadow-[0_0_12px_rgba(168,85,247,0.9)]',
                badgeRing: 'ring-2 ring-purple-400 shadow-[0_0_10px_rgba(168,85,247,0.6)]',
                conicGradient:
                  'conic-gradient(from 0deg, transparent 0 240deg, rgba(124,58,237,0.2) 265deg, rgba(168,85,247,0.7) 295deg, rgba(192,132,252,1) 330deg, #f3e8ff 350deg, #faf5ff 358deg, transparent 360deg)',
                cardOuterShadow:
                  'shadow-[0_0_24px_rgba(168,85,247,0.45),0_0_50px_rgba(168,85,247,0.2)]',
                accentColor: '#a855f7',
              };
            }

            if (scholar.hidden) {
              return {
                frontBorder:
                  'border-2 border-indigo-400/80 shadow-[0_0_16px_rgba(99,102,241,0.45),0_0_30px_rgba(99,102,241,0.2)] hover:shadow-[0_0_25px_rgba(99,102,241,0.75)] bg-neutral-900 transition-all duration-300',
                backBorder:
                  'border-2 border-indigo-400 shadow-[0_0_20px_rgba(99,102,241,0.55)] ring-1 ring-indigo-300 transition-all duration-300',
                topGlow: 'bg-gradient-to-r from-transparent via-indigo-400 to-transparent shadow-[0_0_10px_rgba(99,102,241,0.8)]',
                badgeRing: 'ring-2 ring-indigo-400 shadow-[0_0_8px_rgba(99,102,241,0.5)]',
                conicGradient:
                  'conic-gradient(from 0deg, transparent 0 240deg, rgba(79,70,229,0.2) 265deg, rgba(99,102,241,0.7) 295deg, rgba(129,140,248,1) 330deg, #e0e7ff 350deg, #eef2ff 358deg, transparent 360deg)',
                cardOuterShadow:
                  'shadow-[0_0_22px_rgba(99,102,241,0.4),0_0_45px_rgba(99,102,241,0.18)]',
                accentColor: '#6366f1',
              };
            }

            const aff = scholar.affiliationType || 'Scholar';
            if (aff === 'Volunteer') {
              return {
                frontBorder:
                  'border-2 border-sky-400 shadow-[0_0_20px_rgba(56,189,248,0.55),0_0_40px_rgba(14,165,233,0.25)] hover:shadow-[0_0_30px_rgba(56,189,248,0.85),0_0_60px_rgba(14,165,233,0.4)] bg-neutral-900 transition-all duration-300',
                backBorder:
                  'border-2 border-sky-400 shadow-[0_0_24px_rgba(56,189,248,0.7),0_0_50px_rgba(14,165,233,0.35)] ring-1 ring-sky-300 transition-all duration-300',
                topGlow: 'bg-gradient-to-r from-transparent via-sky-400 to-transparent shadow-[0_0_12px_rgba(56,189,248,0.9)]',
                badgeRing: 'ring-2 ring-sky-400 shadow-[0_0_10px_rgba(56,189,248,0.6)]',
                conicGradient:
                  'conic-gradient(from 0deg, transparent 0 240deg, rgba(2,132,199,0.2) 265deg, rgba(14,165,233,0.7) 295deg, rgba(56,189,248,1) 330deg, #bae6fd 350deg, #f0f9ff 358deg, transparent 360deg)',
                cardOuterShadow:
                  'shadow-[0_0_25px_rgba(14,165,233,0.45),0_0_50px_rgba(14,165,233,0.2)]',
                accentColor: '#0ea5e9',
              };
            }

            if (aff === 'Intern') {
              return {
                frontBorder:
                  'border-2 border-amber-400 shadow-[0_0_20px_rgba(245,158,11,0.55),0_0_40px_rgba(245,158,11,0.25)] hover:shadow-[0_0_30px_rgba(245,158,11,0.85),0_0_60px_rgba(245,158,11,0.4)] bg-neutral-900 transition-all duration-300',
                backBorder:
                  'border-2 border-amber-400 shadow-[0_0_24px_rgba(245,158,11,0.7),0_0_50px_rgba(245,158,11,0.35)] ring-1 ring-amber-300 transition-all duration-300',
                topGlow: 'bg-gradient-to-r from-transparent via-amber-400 to-transparent shadow-[0_0_12px_rgba(245,158,11,0.9)]',
                badgeRing: 'ring-2 ring-amber-400 shadow-[0_0_10px_rgba(245,158,11,0.6)]',
                conicGradient:
                  'conic-gradient(from 0deg, transparent 0 240deg, rgba(217,119,6,0.2) 265deg, rgba(245,158,11,0.7) 295deg, rgba(251,191,36,1) 330deg, #fef08a 350deg, #fffbeb 358deg, transparent 360deg)',
                cardOuterShadow:
                  'shadow-[0_0_25px_rgba(245,158,11,0.45),0_0_50px_rgba(245,158,11,0.2)]',
                accentColor: '#f59e0b',
              };
            }

            if (aff === 'Both') {
              return {
                frontBorder:
                  'border-2 border-fuchsia-400 shadow-[0_0_20px_rgba(232,121,249,0.55),0_0_40px_rgba(217,70,239,0.25)] hover:shadow-[0_0_30px_rgba(232,121,249,0.85),0_0_60px_rgba(217,70,239,0.4)] bg-neutral-900 transition-all duration-300',
                backBorder:
                  'border-2 border-fuchsia-400 shadow-[0_0_24px_rgba(232,121,249,0.7),0_0_50px_rgba(217,70,239,0.35)] ring-1 ring-fuchsia-300 transition-all duration-300',
                topGlow: 'bg-gradient-to-r from-transparent via-fuchsia-400 to-transparent shadow-[0_0_12px_rgba(232,121,249,0.9)]',
                badgeRing: 'ring-2 ring-fuchsia-400 shadow-[0_0_10px_rgba(232,121,249,0.6)]',
                conicGradient:
                  'conic-gradient(from 0deg, transparent 0 240deg, rgba(192,38,211,0.2) 265deg, rgba(217,70,239,0.7) 295deg, rgba(232,121,249,1) 330deg, #f5d0fe 350deg, #fdf4ff 358deg, transparent 360deg)',
                cardOuterShadow:
                  'shadow-[0_0_25px_rgba(217,70,239,0.45),0_0_50px_rgba(217,70,239,0.2)]',
                accentColor: '#d946ef',
              };
            }

            // Default: Vivid Electric Neon Emerald
            return {
              frontBorder:
                'border-2 border-emerald-400 shadow-[0_0_20px_rgba(16,185,129,0.55),0_0_40px_rgba(16,185,129,0.25)] hover:shadow-[0_0_30px_rgba(16,185,129,0.85),0_0_60px_rgba(16,185,129,0.4)] bg-neutral-900 transition-all duration-300',
              backBorder:
                'border-2 border-emerald-400 shadow-[0_0_24px_rgba(16,185,129,0.7),0_0_50px_rgba(16,185,129,0.35)] ring-1 ring-emerald-300 transition-all duration-300',
              topGlow: 'bg-gradient-to-r from-transparent via-emerald-400 to-transparent shadow-[0_0_12px_rgba(16,185,129,0.9)]',
              badgeRing: 'ring-2 ring-emerald-400 shadow-[0_0_10px_rgba(16,185,129,0.6)]',
              conicGradient:
                'conic-gradient(from 0deg, transparent 0 240deg, rgba(5,150,105,0.2) 265deg, rgba(16,185,129,0.7) 295deg, rgba(52,211,153,1) 330deg, #a7f3d0 350deg, #ecfdf5 358deg, transparent 360deg)',
              cardOuterShadow:
                'shadow-[0_0_25px_rgba(16,185,129,0.45),0_0_50px_rgba(16,185,129,0.2)]',
              accentColor: '#10b981',
            };
          };

          return (
            <div className="space-y-6">
              {/* Action Notification Banner */}
              {rosterActionNotice && (
                <div className="p-3.5 rounded-2xl bg-amber-950/60 border border-amber-500/60 text-amber-200 text-xs font-mono flex items-center justify-between shadow-lg animate-in fade-in duration-200">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>{rosterActionNotice}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRosterActionNotice(null)}
                    className="text-amber-400 hover:text-white text-xs px-2 py-0.5 rounded cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {/* Header & Actions */}
              <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-2xl bg-neutral-900 border border-neutral-800">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm font-bold text-neutral-100 font-mono uppercase tracking-wide">
                      Registered OSC Duty Scholars &amp; Volunteers
                    </h3>
                    {isViewOnly ? (
                      <span className="px-2 py-0.5 rounded-md bg-purple-950/70 border border-purple-500/40 text-purple-300 text-[10px] font-mono font-bold uppercase tracking-wider">
                        View Only • All Actions Disabled
                      </span>
                    ) : isScopedDelegated ? (
                      <span className="px-2 py-0.5 rounded-md bg-cyan-950/70 border border-cyan-500/40 text-cyan-300 text-[10px] font-mono font-bold uppercase tracking-wider">
                        Add &amp; View Only • Deletion Protected
                      </span>
                    ) : null}
                  </div>
                  <p className="text-xs text-neutral-400 font-mono">
                    Official roster with downloadable QR credentials ({activeCount} active, {confidentialCount} confidential, {hiddenCount} hidden, {archivedCount} archived)
                  </p>
                </div>

                {!isViewOnly && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={filteredRoster.length === 0}
                      onClick={() => {
                        const statusLabel =
                          rosterStatusFilter === 'all'
                            ? 'All Statuses'
                            : rosterStatusFilter.charAt(0).toUpperCase() + rosterStatusFilter.slice(1);
                        const roleLabel =
                          rosterAffiliationFilter === 'all'
                            ? 'All Roles'
                            : rosterAffiliationFilter === 'Both'
                            ? 'Scholar & Volunteer'
                            : `${rosterAffiliationFilter}s`;
                        const semLabel =
                          rosterSemesterFilter === 'all' ? 'All Semesters' : rosterSemesterFilter;
                        const parts = [statusLabel, roleLabel, semLabel];
                        if (rosterSearch.trim()) {
                          parts.push(`Search: "${rosterSearch.trim()}"`);
                        }
                        setPendingRosterExport({
                          scholars: filteredRoster,
                          scopeDescription: parts.join(' • '),
                        });
                      }}
                      className="px-3.5 py-2 rounded-xl bg-blue-600/20 hover:bg-blue-600 text-blue-300 hover:text-white border border-blue-500/40 text-xs font-mono font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                      title="Export the filtered list of scholars & volunteers as an official PDF directory"
                    >
                      <FileText className="w-3.5 h-3.5 text-blue-400" />
                      Export List (PDF)
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowBatchPrint(true)}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600 text-emerald-300 hover:text-white border border-emerald-500/30 text-xs font-mono font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <FolderArchive className="w-3.5 h-3.5 text-emerald-400" />
                      Export All Badges (PNG)
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowBatchPrint(true)}
                      className="px-3.5 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-mono font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Printer className="w-3.5 h-3.5 text-blue-400" />
                      Print All Badges
                    </button>

                    {isMaster && (
                      <button
                        type="button"
                        onClick={() => {
                          setTargetScholarForReset(null);
                          setResetModalInitialAction('semester');
                          setShowArchiveResetModal(true);
                        }}
                        className="px-3.5 py-2 rounded-xl bg-cyan-600/20 hover:bg-cyan-600 text-cyan-300 hover:text-white border border-cyan-500/40 text-xs font-mono font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                        title="Assign shift semester for all scholars or an individual student"
                      >
                        <Calendar className="w-3.5 h-3.5 text-cyan-400" />
                        Set Shift Semester
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setScholarToEdit(null);
                        setShowScholarForm(true);
                      }}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-mono font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Scholar / Volunteer
                    </button>
                  </div>
                )}
              </div>

              {/* Roster Filter Bar */}
              <div className="p-4 rounded-2xl bg-neutral-900 border border-neutral-800 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  {/* Search */}
                  <div className="relative min-w-[240px] flex-1">
                    <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-3" />
                    <input
                      type="text"
                      value={rosterSearch}
                      onChange={(e) => setRosterSearch(e.target.value)}
                      placeholder="Search by name, ID number, or program..."
                      className="w-full bg-neutral-950 border border-neutral-800 rounded-xl pl-9 pr-3 py-2 text-xs text-neutral-200 font-sans focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  {/* Status Filter (Active / Confidential / Hidden / Archived / All) */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[11px] font-mono text-neutral-400 mr-1">Status:</span>
                    <button
                      type="button"
                      onClick={() => setRosterStatusFilter('active')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-mono font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
                        rosterStatusFilter === 'active'
                          ? 'bg-emerald-600 text-white font-semibold'
                          : 'bg-neutral-950 text-neutral-400 hover:text-emerald-300 border border-neutral-800'
                      }`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                      Active ({activeCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setRosterStatusFilter('confidential')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-mono font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
                        rosterStatusFilter === 'confidential'
                          ? 'bg-purple-600 text-white font-semibold'
                          : 'bg-neutral-950 text-neutral-400 hover:text-purple-300 border border-neutral-800'
                      }`}
                    >
                      <ShieldCheck className="w-3 h-3 text-purple-300" />
                      Confidential ({confidentialCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setRosterStatusFilter('hidden')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-mono font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
                        rosterStatusFilter === 'hidden'
                          ? 'bg-neutral-700 text-white font-semibold'
                          : 'bg-neutral-950 text-neutral-400 hover:text-neutral-300 border border-neutral-800'
                      }`}
                    >
                      <EyeOff className="w-3 h-3 text-neutral-300" />
                      Hidden ({hiddenCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setRosterStatusFilter('archived')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-mono font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
                        rosterStatusFilter === 'archived'
                          ? 'bg-amber-600 text-white font-semibold'
                          : 'bg-neutral-950 text-neutral-400 hover:text-amber-300 border border-neutral-800'
                      }`}
                    >
                      <Archive className="w-3 h-3 text-amber-300" />
                      Archived ({archivedCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setRosterStatusFilter('all')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-mono font-medium transition-colors cursor-pointer ${
                        rosterStatusFilter === 'all'
                          ? 'bg-neutral-100 text-neutral-950 font-semibold'
                          : 'bg-neutral-950 text-neutral-400 hover:text-white border border-neutral-800'
                      }`}
                    >
                      All ({scholars.length})
                    </button>
                  </div>
                </div>

                {/* Role Filter Pills */}
                <div className="flex items-center justify-between gap-3 pt-2 border-t border-neutral-800/80 flex-wrap">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[11px] font-mono text-neutral-400 mr-1">Role:</span>
                    <button
                      type="button"
                      onClick={() => setRosterAffiliationFilter('all')}
                      className={`px-2.5 py-1 rounded-lg text-xs font-mono transition-colors cursor-pointer ${
                        rosterAffiliationFilter === 'all'
                          ? 'bg-neutral-700 text-white font-semibold'
                          : 'bg-neutral-950 text-neutral-400 hover:text-white border border-neutral-800'
                      }`}
                    >
                      All Roles
                    </button>
                    <button
                      type="button"
                      onClick={() => setRosterAffiliationFilter('Scholar')}
                      className={`px-2.5 py-1 rounded-lg text-xs font-mono transition-colors cursor-pointer flex items-center gap-1.5 ${
                        rosterAffiliationFilter === 'Scholar'
                          ? 'bg-emerald-700 text-white font-semibold'
                          : 'bg-neutral-950 text-neutral-400 hover:text-emerald-300 border border-neutral-800'
                      }`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                      Scholars ({scholarCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setRosterAffiliationFilter('Volunteer')}
                      className={`px-2.5 py-1 rounded-lg text-xs font-mono transition-colors cursor-pointer flex items-center gap-1.5 ${
                        rosterAffiliationFilter === 'Volunteer'
                          ? 'bg-sky-700 text-white font-semibold'
                          : 'bg-neutral-950 text-neutral-400 hover:text-sky-300 border border-neutral-800'
                      }`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-sky-400" />
                      Volunteers ({volunteerCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setRosterAffiliationFilter('Intern')}
                      className={`px-2.5 py-1 rounded-lg text-xs font-mono transition-colors cursor-pointer flex items-center gap-1.5 ${
                        rosterAffiliationFilter === 'Intern'
                          ? 'bg-amber-700 text-white font-semibold'
                          : 'bg-neutral-950 text-neutral-400 hover:text-amber-300 border border-neutral-800'
                      }`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                      Interns ({internCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setRosterAffiliationFilter('Both')}
                      className={`px-2.5 py-1 rounded-lg text-xs font-mono transition-colors cursor-pointer flex items-center gap-1.5 ${
                        rosterAffiliationFilter === 'Both'
                          ? 'bg-purple-700 text-white font-semibold'
                          : 'bg-neutral-950 text-neutral-400 hover:text-purple-300 border border-neutral-800'
                      }`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-purple-400" />
                      Both ({bothCount})
                    </button>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 text-xs font-mono">
                      <span className="text-[11px] text-neutral-400">Semester:</span>
                      <select
                        value={rosterSemesterFilter}
                        onChange={(e) => setRosterSemesterFilter(e.target.value)}
                        className="bg-neutral-950 border border-neutral-800 text-neutral-200 rounded-lg px-2.5 py-1 text-xs font-mono focus:outline-none focus:border-cyan-500 max-w-[210px] cursor-pointer"
                      >
                        <option value="all">All Semesters</option>
                        {availableSemesterFilters.map((sem) => (
                          <option key={sem} value={sem}>
                            {sem}
                          </option>
                        ))}
                      </select>
                    </div>

                    {(rosterSearch ||
                      rosterAffiliationFilter !== 'all' ||
                      rosterStatusFilter !== 'all' ||
                      rosterSemesterFilter !== 'all') && (
                      <button
                        type="button"
                        onClick={() => {
                          setRosterSearch('');
                          setRosterAffiliationFilter('all');
                          setRosterStatusFilter('all');
                          setRosterSemesterFilter('all');
                        }}
                        className="text-xs font-mono text-neutral-400 hover:text-neutral-200 cursor-pointer"
                      >
                        Reset Filter
                      </button>
                    )}
                  </div>
                </div>

                {/* Arrangement / Sort Controls & View Mode */}
                <div className="flex items-center justify-between gap-3 pt-2.5 border-t border-neutral-800/80 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[11px] font-mono text-neutral-400 flex items-center gap-1">
                      <ArrowUpDown className="w-3 h-3 text-neutral-400" />
                      Arrangement:
                    </span>

                    {/* Alphabetical Order Toggle Button */}
                    <button
                      type="button"
                      onClick={() => {
                        setRosterSortBy((prev) => (prev === 'name-asc' ? 'name-desc' : 'name-asc'));
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-mono font-medium transition-all cursor-pointer flex items-center gap-1.5 ${
                        rosterSortBy === 'name-asc' || rosterSortBy === 'name-desc'
                          ? 'bg-emerald-600 text-white font-semibold shadow-sm'
                          : 'bg-neutral-950 text-neutral-300 hover:text-white border border-neutral-800'
                      }`}
                      title="Arrange roster in Alphabetical order by scholar name (Click to toggle A→Z or Z→A)"
                    >
                      {rosterSortBy === 'name-desc' ? (
                        <ArrowUpAZ className="w-3.5 h-3.5 text-emerald-200" />
                      ) : (
                        <ArrowDownAZ className="w-3.5 h-3.5 text-emerald-200" />
                      )}
                      <span>Alphabetical</span>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                          rosterSortBy === 'name-asc' || rosterSortBy === 'name-desc'
                            ? 'bg-emerald-800 text-emerald-100'
                            : 'bg-neutral-800 text-neutral-400'
                        }`}
                      >
                        {rosterSortBy === 'name-desc' ? 'Z → A' : 'A → Z'}
                      </span>
                    </button>

                    {/* ID Number Arrangement Toggle Button */}
                    <button
                      type="button"
                      onClick={() => {
                        setRosterSortBy((prev) => (prev === 'id-asc' ? 'id-desc' : 'id-asc'));
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-mono font-medium transition-all cursor-pointer flex items-center gap-1.5 ${
                        rosterSortBy === 'id-asc' || rosterSortBy === 'id-desc'
                          ? 'bg-blue-600 text-white font-semibold shadow-sm'
                          : 'bg-neutral-950 text-neutral-300 hover:text-white border border-neutral-800'
                      }`}
                      title="Arrange roster by Student ID Number (Click to toggle Ascending 0→9 or Descending 9→0)"
                    >
                      {rosterSortBy === 'id-desc' ? (
                        <ArrowUp10 className="w-3.5 h-3.5 text-blue-200" />
                      ) : (
                        <ArrowDown01 className="w-3.5 h-3.5 text-blue-200" />
                      )}
                      <span>By ID Number</span>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                          rosterSortBy === 'id-asc' || rosterSortBy === 'id-desc'
                            ? 'bg-blue-800 text-blue-100'
                            : 'bg-neutral-800 text-neutral-400'
                        }`}
                      >
                        {rosterSortBy === 'id-desc' ? 'Desc (9→0)' : 'Asc (0→9)'}
                      </span>
                    </button>

                    {/* By Semester Toggle Button */}
                    <button
                      type="button"
                      onClick={() => {
                        setRosterSortBy((prev) => (prev === 'semester-desc' ? 'semester-asc' : 'semester-desc'));
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-mono font-medium transition-all cursor-pointer flex items-center gap-1.5 ${
                        rosterSortBy === 'semester-desc' || rosterSortBy === 'semester-asc'
                          ? 'bg-cyan-600 text-white font-semibold shadow-sm'
                          : 'bg-neutral-950 text-neutral-300 hover:text-white border border-neutral-800'
                      }`}
                      title="Arrange roster by Assigned Shift Semester (Click to toggle Newest or Oldest first)"
                    >
                      <Calendar className="w-3.5 h-3.5 text-cyan-200" />
                      <span>By Semester</span>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                          rosterSortBy === 'semester-desc' || rosterSortBy === 'semester-asc'
                            ? 'bg-cyan-800 text-cyan-100'
                            : 'bg-neutral-800 text-neutral-400'
                        }`}
                      >
                        {rosterSortBy === 'semester-asc' ? 'Oldest' : 'Newest'}
                      </span>
                    </button>

                    {/* Quick selector dropdown */}
                    <select
                      value={rosterSortBy}
                      onChange={(e) =>
                        setRosterSortBy(
                          e.target.value as
                            | 'name-asc'
                            | 'name-desc'
                            | 'id-asc'
                            | 'id-desc'
                            | 'semester-desc'
                            | 'semester-asc'
                            | 'hours-desc'
                            | 'recent'
                        )
                      }
                      className="bg-neutral-950 border border-neutral-800 text-neutral-300 text-xs font-mono rounded-xl px-2.5 py-1.5 focus:outline-none focus:border-emerald-500 cursor-pointer"
                      title="Select arrangement order"
                    >
                      <option value="name-asc">Alphabetical (A → Z)</option>
                      <option value="name-desc">Alphabetical (Z → A)</option>
                      <option value="id-asc">ID Number (Ascending: 0 → 9)</option>
                      <option value="id-desc">ID Number (Descending: 9 → 0)</option>
                      <option value="semester-desc">Semester (Newest First)</option>
                      <option value="semester-asc">Semester (Oldest First)</option>
                      <option value="hours-desc">Duty Hours (Highest First)</option>
                      <option value="recent">Recently Registered First</option>
                    </select>
                  </div>

                  {/* View Mode Toggle: Grid Cards vs Compact Table */}
                  <div className="flex items-center flex-wrap gap-2">
                    <span className="text-[11px] font-mono text-neutral-500">View:</span>
                    <div className="flex items-center p-0.5 rounded-xl bg-neutral-950 border border-neutral-800">
                      <button
                        type="button"
                        onClick={() => setRosterViewMode('grid')}
                        className={`px-2.5 py-1 rounded-lg text-xs font-mono font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
                          rosterViewMode === 'grid'
                            ? 'bg-neutral-800 text-white shadow-sm'
                            : 'text-neutral-400 hover:text-white'
                        }`}
                        title="Card Grid View"
                      >
                        <LayoutGrid className="w-3.5 h-3.5" />
                        <span>Cards</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setRosterViewMode('table')}
                        className={`px-2.5 py-1 rounded-lg text-xs font-mono font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
                          rosterViewMode === 'table'
                            ? 'bg-neutral-800 text-white shadow-sm'
                            : 'text-neutral-400 hover:text-white'
                        }`}
                        title="Compact Table View with sortable column headers"
                      >
                        <List className="w-3.5 h-3.5" />
                        <span>Table</span>
                      </button>
                    </div>

                    {/* 3D Flip Card on Hover/Touch Toggle Button */}
                    {rosterViewMode === 'grid' && (
                      <button
                        type="button"
                        onClick={() => setCardFlipEnabled(!cardFlipEnabled)}
                        className={`px-2.5 py-1 rounded-xl text-xs font-mono font-medium flex items-center gap-1.5 transition-all cursor-pointer ${
                          cardFlipEnabled
                            ? 'bg-emerald-950/70 border border-emerald-500/50 text-emerald-300 shadow-sm'
                            : 'bg-neutral-950 text-neutral-400 border border-neutral-800 hover:text-white'
                        }`}
                        title="Toggle interactive 3D flip card effect on mouse hover / touch"
                      >
                        <FlipHorizontal className={`w-3.5 h-3.5 ${cardFlipEnabled ? 'text-emerald-400' : 'text-neutral-500'}`} />
                        <span>Flip on Touch: {cardFlipEnabled ? 'ON' : 'OFF'}</span>
                      </button>
                    )}

                    {/* Glowing Neon Border Toggle Button */}
                    {rosterViewMode === 'grid' && (
                      <button
                        type="button"
                        onClick={() => setNeonGlowEnabled(!neonGlowEnabled)}
                        className={`px-2.5 py-1 rounded-xl text-xs font-mono font-medium flex items-center gap-1.5 transition-all cursor-pointer ${
                          neonGlowEnabled
                            ? 'bg-emerald-950/80 border border-emerald-400 text-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.4)]'
                            : 'bg-neutral-950 text-neutral-400 border border-neutral-800 hover:text-white'
                        }`}
                        title="Toggle glowing neon borders on scholar cards"
                      >
                        <Sparkles className={`w-3.5 h-3.5 ${neonGlowEnabled ? 'text-emerald-400 animate-pulse' : 'text-neutral-500'}`} />
                        <span>Neon Glow: {neonGlowEnabled ? 'ON' : 'OFF'}</span>
                      </button>
                    )}

                    {/* Running Neon Light Beam Toggle Button */}
                    {rosterViewMode === 'grid' && neonGlowEnabled && (
                      <button
                        type="button"
                        onClick={() => setNeonRunningEnabled(!neonRunningEnabled)}
                        className={`px-2.5 py-1 rounded-xl text-xs font-mono font-medium flex items-center gap-1.5 transition-all cursor-pointer ${
                          neonRunningEnabled
                            ? 'bg-emerald-950/90 border border-emerald-400 text-emerald-200 shadow-[0_0_15px_rgba(16,185,129,0.5)]'
                            : 'bg-neutral-950 text-neutral-400 border border-neutral-800 hover:text-white'
                        }`}
                        title="Toggle continuous 360° running neon light beam around card borders (hover/touch accelerates speed)"
                      >
                        <Zap className={`w-3.5 h-3.5 ${neonRunningEnabled ? 'text-emerald-300 animate-pulse' : 'text-neutral-500'}`} />
                        <span>Running Light: {neonRunningEnabled ? 'ON' : 'OFF'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Arrangement Summary & Count Banner */}
              <div className="flex items-center justify-between text-xs font-mono text-neutral-400 px-1 flex-wrap gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span>
                    Showing <strong className="text-neutral-200">{filteredRoster.length}</strong> of{' '}
                    <strong className="text-neutral-200">{scholars.length}</strong> scholars &amp; volunteers
                  </span>
                  <span className="text-neutral-600">•</span>
                  <span className="flex items-center gap-1.5 text-neutral-300">
                    <span className="text-neutral-500">Arranged:</span>
                    <span className="px-2 py-0.5 rounded-md bg-neutral-900 border border-neutral-800 text-emerald-400 font-semibold flex items-center gap-1">
                      {rosterSortBy === 'name-asc' && <ArrowDownAZ className="w-3.5 h-3.5" />}
                      {rosterSortBy === 'name-desc' && <ArrowUpAZ className="w-3.5 h-3.5" />}
                      {rosterSortBy === 'id-asc' && <ArrowDown01 className="w-3.5 h-3.5" />}
                      {rosterSortBy === 'id-desc' && <ArrowUp10 className="w-3.5 h-3.5" />}
                      {(rosterSortBy === 'semester-desc' || rosterSortBy === 'semester-asc') && (
                        <Calendar className="w-3.5 h-3.5 text-cyan-400" />
                      )}
                      {rosterSortBy === 'name-asc' && 'Alphabetical (A → Z)'}
                      {rosterSortBy === 'name-desc' && 'Alphabetical (Z → A)'}
                      {rosterSortBy === 'id-asc' && 'ID Number (Ascending: 0 → 9)'}
                      {rosterSortBy === 'id-desc' && 'ID Number (Descending: 9 → 0)'}
                      {rosterSortBy === 'semester-desc' && 'Shift Semester (Newest First)'}
                      {rosterSortBy === 'semester-asc' && 'Shift Semester (Oldest First)'}
                      {rosterSortBy === 'hours-desc' && 'Accrued Duty Hours (Highest First)'}
                      {rosterSortBy === 'recent' && 'Recently Registered First'}
                    </span>
                  </span>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {neonGlowEnabled && neonRunningEnabled && rosterViewMode === 'grid' && (
                    <span className="text-[10px] text-emerald-200 bg-emerald-950/80 border border-emerald-400 shadow-[0_0_12px_rgba(16,185,129,0.45)] px-2.5 py-0.5 rounded-full flex items-center gap-1.5 font-mono font-medium">
                      <Zap className="w-3 h-3 text-emerald-300 animate-pulse" />
                      Running Neon Light: 360° Perimeter Loop
                    </span>
                  )}
                  {neonGlowEnabled && !neonRunningEnabled && rosterViewMode === 'grid' && (
                    <span className="text-[10px] text-emerald-300 bg-emerald-950/70 border border-emerald-400/60 shadow-[0_0_12px_rgba(16,185,129,0.35)] px-2.5 py-0.5 rounded-full flex items-center gap-1 font-mono font-medium">
                      <Sparkles className="w-3 h-3 text-emerald-400" />
                      Static Neon Border Glow
                    </span>
                  )}
                  {cardFlipEnabled && rosterViewMode === 'grid' && (
                    <span className="text-[10px] text-emerald-400/90 bg-emerald-950/40 border border-emerald-500/30 px-2.5 py-0.5 rounded-full flex items-center gap-1 font-mono">
                      <FlipHorizontal className="w-3 h-3 text-emerald-400 animate-pulse" />
                      Hover / touch cards to 3D flip
                    </span>
                  )}
                  <span className="text-[11px] text-neutral-500">
                    Layout: {rosterViewMode === 'grid' ? (cardFlipEnabled ? '3D Flip Cards' : 'Static Cards') : 'Interactive Table'}
                  </span>
                </div>
              </div>

              {/* Scholars Display (Grid Cards or Interactive Table) */}
              {filteredRoster.length === 0 ? (
                <div className="p-12 text-center rounded-2xl bg-neutral-900 border border-neutral-800 text-neutral-400 font-mono text-xs">
                  No scholars or volunteers found matching the selected filter ({rosterStatusFilter} accounts).
                </div>
              ) : rosterViewMode === 'grid' ? (
                <div className="zoom-roster-grid">
                  {filteredRoster.map((scholar) => {
                    const isFlipped =
                      (cardFlipEnabled && hoveredCardId === scholar.id) ||
                      pinnedFlippedCardId === scholar.id;
                    const targetHours = scholar.targetDutyHours || currentDutyGoal;
                    const scholarAllLogs = attendanceService
                      .getLogs()
                      .filter((l) => l.scholarId === scholar.id);
                    const hasArchivedLogs = scholarAllLogs.some((l) => !!l.isArchived);
                    const scholarSemester =
                      scholar.dutySemester ||
                      settingsService.getSettings().semesterTitle ||
                      'AY 2026-2027 1st Semester';
                    const totalMins = scholarSummaryMap[scholar.id]?.totalMinutes || 0;
                    const percent = Math.min(
                      100,
                      Math.round((totalMins / (targetHours * 60)) * 100)
                    );
                    const neonStyles = getScholarNeonStyles(scholar);

                    return (
                      <div
                        key={scholar.id}
                        className="[perspective:1200px] h-[455px] w-full"
                        onMouseEnter={() => {
                          if (cardFlipEnabled) setHoveredCardId(scholar.id);
                        }}
                        onMouseLeave={() => {
                          if (hoveredCardId === scholar.id) setHoveredCardId(null);
                        }}
                      >
                        <div
                          className={`relative w-full h-full transition-transform duration-700 [transform-style:preserve-3d] ${
                            isFlipped ? '[transform:rotateY(180deg)]' : ''
                          }`}
                        >
                          {/* ======================================================== */}
                          {/* FRONT FACE (Official Scholar Duty Badge)                 */}
                          {/* ======================================================== */}
                          <div
                            className={`absolute inset-0 [backface-visibility:hidden] rounded-2xl overflow-hidden transition-all duration-300 ${
                              neonGlowEnabled && neonRunningEnabled
                                ? `p-[2px] ${neonStyles.cardOuterShadow}`
                                : `p-5 ${neonStyles.frontBorder}`
                            }`}
                          >
                            {/* Running Neon Light Beam Layers (360° clockwise perimeter sweep) */}
                            {neonGlowEnabled && neonRunningEnabled && (
                              <>
                                <div
                                  className={`absolute w-[300%] h-[300%] -left-[100%] -top-[100%] pointer-events-none ${
                                    hoveredCardId === scholar.id ? 'animate-neon-running-fast' : 'animate-neon-running'
                                  }`}
                                  style={{ background: neonStyles.conicGradient }}
                                />
                                <div
                                  className={`absolute w-[300%] h-[300%] -left-[100%] -top-[100%] pointer-events-none blur-lg ${
                                    hoveredCardId === scholar.id ? 'animate-neon-running-fast opacity-95' : 'animate-neon-running opacity-70'
                                  }`}
                                  style={{ background: neonStyles.conicGradient }}
                                />
                              </>
                            )}

                            {/* Card Content Surface */}
                            <div
                              className={`relative z-10 w-full h-full rounded-[14px] flex flex-col justify-between overflow-hidden transition-all duration-300 ${
                                neonGlowEnabled && neonRunningEnabled
                                  ? 'p-5 bg-neutral-900/95 backdrop-blur-md'
                                  : 'p-0 bg-transparent'
                              }`}
                            >
                              {/* Glowing Neon Top Edge Lightbar */}
                              <div className={`absolute top-0 left-4 right-4 h-[2px] rounded-full pointer-events-none ${neonStyles.topGlow}`} />

                              <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar pr-0.5">
                              {/* Header with Profile Photo, Name, ID, Affiliation, and Program */}
                              <div className="flex items-start justify-between gap-3">
                                <div className="flex items-center gap-3">
                                  <div className={`w-12 h-12 rounded-full overflow-hidden bg-neutral-800 border-2 flex items-center justify-center shrink-0 shadow-md ${neonStyles.badgeRing}`}>
                                    {scholar.photoUrl ? (
                                      <img
                                        src={scholar.photoUrl}
                                        alt={scholar.name}
                                        className={`w-full h-full object-cover ${scholar.archived ? 'grayscale' : ''}`}
                                      />
                                    ) : (
                                      <span
                                        className={`text-sm font-bold font-mono ${
                                          scholar.archived ? 'text-amber-400' : 'text-emerald-400'
                                        }`}
                                      >
                                        {scholar.name.charAt(0)}
                                      </span>
                                    )}
                                  </div>
                                  <div>
                                    <h4 className="text-base font-bold text-neutral-100 flex items-center gap-1.5 font-sans">
                                      <span>{scholar.name}</span>
                                    </h4>
                                    <div className="text-xs font-mono text-neutral-400 tabular-nums">
                                      ID:{' '}
                                      <span
                                        className={
                                          scholar.confidential && privacyShield
                                            ? 'text-purple-300 font-bold'
                                            : 'text-neutral-200'
                                        }
                                      >
                                        {scholar.confidential && privacyShield
                                          ? maskStudentId(scholar.studentId, true)
                                          : scholar.studentId}
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                                      <span
                                        className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold border ${
                                          (scholar.affiliationType || 'Scholar') === 'Volunteer'
                                            ? 'bg-sky-500/20 text-sky-300 border-sky-500/30'
                                            : (scholar.affiliationType || 'Scholar') === 'Intern'
                                            ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                                            : (scholar.affiliationType || 'Scholar') === 'Both'
                                            ? 'bg-purple-500/20 text-purple-300 border-purple-500/30'
                                            : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                                        }`}
                                      >
                                        {(scholar.affiliationType || 'Scholar') === 'Both'
                                          ? 'Scholar & Volunteer'
                                          : (scholar.affiliationType || 'Scholar')}
                                      </span>
                                      <span className="text-[11px] font-medium text-neutral-400 font-sans truncate max-w-[130px]">
                                        {scholar.program || 'OSC Duty'}
                                      </span>
                                    </div>
                                  </div>
                                </div>

                                <div className="flex items-center gap-1.5 flex-wrap justify-end">
                                  {scholar.confidential && (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold shrink-0 bg-purple-500/20 text-purple-300 border border-purple-500/40 flex items-center gap-1 shadow-sm">
                                      <ShieldCheck className="w-3 h-3 text-purple-400" />
                                      CONFIDENTIAL
                                    </span>
                                  )}
                                  {scholar.archived ? (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold shrink-0 bg-amber-500/20 text-amber-300 border border-amber-500/40 flex items-center gap-1">
                                      <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                                      ARCHIVED
                                    </span>
                                  ) : scholar.hidden ? (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold shrink-0 bg-neutral-800 text-neutral-400 border border-neutral-700 flex items-center gap-1">
                                      <EyeOff className="w-3 h-3 text-neutral-400" />
                                      HIDDEN
                                    </span>
                                  ) : (
                                    <span
                                      className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold shrink-0 ${
                                        scholar.active
                                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                          : 'bg-neutral-800 text-neutral-500 border border-neutral-700'
                                      }`}
                                    >
                                      {scholar.active ? 'ACTIVE' : 'INACTIVE'}
                                    </span>
                                  )}

                                  {/* Touch/Click Pin Flip Button */}
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setPinnedFlippedCardId((prev) =>
                                        prev === scholar.id ? null : scholar.id
                                      );
                                    }}
                                    className="p-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-400 hover:text-emerald-400 transition-colors cursor-pointer"
                                    title="Click or touch to flip card"
                                  >
                                    <RotateCw className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>

                              {/* Confidential Notice Pill */}
                              {scholar.confidential && (
                                <div className="mt-3 px-2.5 py-1.5 rounded-xl bg-purple-950/40 border border-purple-800/60 text-purple-300 text-[11px] font-mono flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-1.5 truncate">
                                    <ShieldCheck className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                                    <span className="truncate">
                                      {scholar.confidentialReason || 'Confidential: PII protected under security policy.'}
                                    </span>
                                  </div>
                                  <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-purple-900/60 text-purple-200 border border-purple-700/50 shrink-0">
                                    {privacyShield ? 'PII MASKED' : 'PII REVEALED'}
                                  </span>
                                </div>
                              )}

                              {/* Archived Notice Pill */}
                              {scholar.archived && (
                                <div className="mt-3 px-2.5 py-1.5 rounded-xl bg-amber-950/40 border border-amber-800/60 text-amber-300 text-[11px] font-mono flex items-center gap-2">
                                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                  <span>QR disabled while archived. Unarchive to duty.</span>
                                </div>
                              )}

                              {/* Hidden Notice Pill */}
                              {scholar.hidden && (
                                <div className="mt-3 px-2.5 py-1.5 rounded-xl bg-purple-950/40 border border-purple-800/60 text-purple-300 text-[11px] font-mono flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-1.5">
                                    <EyeOff className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                                    <span>Temporarily hidden from standard duty views.</span>
                                  </div>
                                  {isMaster && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleUnhideScholar(scholar.id, scholar.name);
                                      }}
                                      className="text-purple-300 hover:text-white underline cursor-pointer font-medium text-[11px] shrink-0"
                                    >
                                      Unhide
                                    </button>
                                  )}
                                </div>
                              )}

                              {/* Total Duty Hours per Profile Badge with Goal & Progress Bar */}
                              <div className="mt-3.5 p-2.5 rounded-xl bg-neutral-950/70 border border-neutral-800/80 text-[11px] font-mono">
                                <div className="flex items-center justify-between">
                                  <span className="text-neutral-400 flex items-center gap-1.5">
                                    <Clock className="w-3.5 h-3.5 text-emerald-400" />
                                    Accrued Duty Hours:
                                  </span>
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-bold text-emerald-400">
                                      {scholarHoursMap[scholar.id] || '0m'}
                                    </span>
                                    <span className="text-neutral-500 text-[10px]">
                                      / {targetHours}h ({percent}%)
                                    </span>
                                  </div>
                                </div>
                                <div className="w-full bg-neutral-800 rounded-full h-1.5 overflow-hidden mt-2">
                                  <div
                                    className={`h-full rounded-full transition-all duration-500 ${
                                      percent >= 100
                                        ? 'bg-emerald-400'
                                        : 'bg-gradient-to-r from-emerald-500 to-teal-400'
                                    }`}
                                    style={{ width: `${percent}%` }}
                                  />
                                </div>
                                <div className="mt-2 pt-1.5 border-t border-neutral-800/70 flex items-center justify-between gap-2">
                                  <span className="text-[10px] text-neutral-400 flex items-center gap-1 truncate">
                                    <Calendar className="w-3 h-3 text-cyan-400 shrink-0" />
                                    <span className="text-cyan-300 font-semibold truncate">{scholarSemester}</span>
                                  </span>
                                  {isMaster && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setTargetScholarForReset(scholar.id);
                                        setResetModalInitialAction('semester');
                                        setShowArchiveResetModal(true);
                                      }}
                                      className="text-[10px] text-cyan-400 hover:text-white underline font-semibold shrink-0 cursor-pointer"
                                      title="Change or assign a new shift semester for this student"
                                    >
                                      Set Sem
                                    </button>
                                  )}
                                </div>
                              </div>

                              {/* Accomplished / Archived Semester Rollover Banner OR Touch Flip Cue */}
                              {isMaster && percent >= 100 ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setTargetScholarForReset(scholar.id);
                                    setResetModalInitialAction('archive');
                                    setShowArchiveResetModal(true);
                                  }}
                                  className="mt-3 w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-emerald-950/60 hover:bg-emerald-900/70 border border-emerald-500/50 text-[11px] font-mono text-emerald-200 transition-colors cursor-pointer"
                                  title="Goal accomplished! Archive hours and set another new semester for the next shift."
                                >
                                  <span className="flex items-center gap-1.5 font-semibold">
                                    <CheckCircle className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                    <span>Shift Accomplished</span>
                                  </span>
                                  <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold">
                                    Archive &amp; New Sem →
                                  </span>
                                </button>
                              ) : isMaster && totalMins === 0 && hasArchivedLogs ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setTargetScholarForReset(scholar.id);
                                    setResetModalInitialAction('semester');
                                    setShowArchiveResetModal(true);
                                  }}
                                  className="mt-3 w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-cyan-950/50 hover:bg-cyan-900/60 border border-cyan-500/50 text-[11px] font-mono text-cyan-200 transition-colors cursor-pointer"
                                  title="Previous shift was archived. Click to assign a new shift semester."
                                >
                                  <span className="flex items-center gap-1.5 font-semibold">
                                    <Archive className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                                    <span>Shift Archived</span>
                                  </span>
                                  <span className="text-[10px] px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 font-bold">
                                    Set New Semester →
                                  </span>
                                </button>
                              ) : (
                                <div className="mt-3 flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-neutral-950/50 border border-neutral-800/60 text-[11px] font-mono">
                                  <span className="flex items-center gap-1.5 text-emerald-400/90 font-medium">
                                    <FlipHorizontal className="w-3.5 h-3.5 animate-pulse text-emerald-400" />
                                    Mouse touch to 3D flip
                                  </span>
                                  <span className="text-[10px] text-neutral-500">
                                    Dossier &amp; QR on reverse
                                  </span>
                                </div>
                              )}
                            </div>

                            {/* Actions Bar on Front */}
                            <div className="mt-3 pt-3 border-t border-neutral-800 flex items-center justify-between gap-2 text-xs font-mono shrink-0">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedScholarForQR(scholar);
                                  setShowQRModal(true);
                                }}
                                className={`px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                                  scholar.archived
                                    ? 'bg-neutral-800 hover:bg-neutral-700 text-amber-400'
                                    : 'bg-neutral-800 hover:bg-neutral-700 text-emerald-400'
                                }`}
                              >
                                <QrCode className="w-3.5 h-3.5" />
                                <span>{scholar.archived ? 'View QR (Inactive)' : 'View QR Badge'}</span>
                              </button>

                              <div className="flex items-center gap-1">
                                {!isViewOnly && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleDownloadSingleBadge(scholar);
                                    }}
                                    disabled={exportingBadgeId === scholar.id}
                                    title="Export Individual ID Badge as PNG File"
                                    className="p-1.5 rounded-lg text-neutral-400 hover:text-emerald-400 hover:bg-neutral-800 transition-colors cursor-pointer"
                                  >
                                    {exportingBadgeId === scholar.id ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                                    ) : (
                                      <FileImage className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                )}

                                {isMaster && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setScholarToEdit(scholar);
                                        setShowScholarForm(true);
                                      }}
                                      title="Edit Scholar"
                                      className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors cursor-pointer"
                                    >
                                      <Edit2 className="w-3.5 h-3.5" />
                                    </button>

                                    {/* Quick Archive / Unarchive Account */}
                                    {scholar.archived ? (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setScholarToUnarchiveModal(scholar);
                                        }}
                                        title="Unarchive Scholar Account"
                                        className="p-1.5 rounded-lg text-amber-400 hover:text-amber-300 hover:bg-neutral-800 transition-colors cursor-pointer"
                                      >
                                        <ArchiveRestore className="w-3.5 h-3.5" />
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setScholarToArchiveModal(scholar);
                                        }}
                                        title="Archive Scholar Account"
                                        className="p-1.5 rounded-lg text-neutral-400 hover:text-amber-400 hover:bg-neutral-800 transition-colors cursor-pointer"
                                      >
                                        <Archive className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </>
                                )}

                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setPinnedFlippedCardId((prev) =>
                                      prev === scholar.id ? null : scholar.id
                                    );
                                  }}
                                  title="Flip card to reverse dossier and full controls"
                                  className="px-2 py-1 rounded-lg bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 hover:text-white text-[11px] font-semibold transition-colors cursor-pointer flex items-center gap-1"
                                >
                                  <RotateCw className="w-3 h-3" />
                                  <span>Details</span>
                                </button>
                              </div>
                            </div>
                            </div>
                          </div>

                          {/* ======================================================== */}
                          {/* BACK FACE (Reverse Credential Dossier & QR Preview)      */}
                          {/* ======================================================== */}
                          <div
                            className={`absolute inset-0 [backface-visibility:hidden] [transform:rotateY(180deg)] rounded-2xl overflow-hidden shadow-2xl transition-all duration-300 ${
                              neonGlowEnabled && neonRunningEnabled
                                ? `p-[2px] ${neonStyles.cardOuterShadow}`
                                : `p-5 bg-gradient-to-b from-neutral-900 via-neutral-900 to-neutral-950 ${neonStyles.backBorder}`
                            }`}
                          >
                            {/* Running Neon Light Beam Layers (360° clockwise perimeter sweep) */}
                            {neonGlowEnabled && neonRunningEnabled && (
                              <>
                                <div
                                  className={`absolute w-[300%] h-[300%] -left-[100%] -top-[100%] pointer-events-none ${
                                    hoveredCardId === scholar.id ? 'animate-neon-running-fast' : 'animate-neon-running'
                                  }`}
                                  style={{ background: neonStyles.conicGradient }}
                                />
                                <div
                                  className={`absolute w-[300%] h-[300%] -left-[100%] -top-[100%] pointer-events-none blur-lg ${
                                    hoveredCardId === scholar.id ? 'animate-neon-running-fast opacity-95' : 'animate-neon-running opacity-70'
                                  }`}
                                  style={{ background: neonStyles.conicGradient }}
                                />
                              </>
                            )}

                            {/* Card Content Surface */}
                            <div
                              className={`relative z-10 w-full h-full rounded-[14px] flex flex-col justify-between overflow-hidden transition-all duration-300 ${
                                neonGlowEnabled && neonRunningEnabled
                                  ? 'p-5 bg-neutral-900/95 backdrop-blur-md'
                                  : 'p-0 bg-transparent'
                              }`}
                            >
                              {/* Glowing Neon Top Edge Lightbar */}
                              <div className={`absolute top-0 left-4 right-4 h-[2px] rounded-full pointer-events-none ${neonStyles.topGlow}`} />

                              <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar pr-0.5">
                              {/* Reverse Dossier Header */}
                              <div className="flex items-center justify-between pb-2 border-b border-neutral-800">
                                <div className="flex items-center gap-1.5">
                                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                                  <span className="text-[11px] font-bold font-mono uppercase tracking-wider text-neutral-200">
                                    Official Credential Dossier
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-500/40 font-bold">
                                    REVERSE
                                  </span>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setPinnedFlippedCardId(null);
                                      setHoveredCardId(null);
                                    }}
                                    className="p-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white transition-colors cursor-pointer"
                                    title="Flip back to front face"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5 text-emerald-400" />
                                  </button>
                                </div>
                              </div>

                              {/* Prominent Big Photo Profile & Scannable QR Badge on Reverse Face */}
                              <div className="flex items-center gap-3 p-3 rounded-2xl bg-neutral-950/85 border border-neutral-800/90 mt-2.5 shadow-inner">
                                {/* Bigger Profile Photo to prominently show the student's face */}
                                <div className="relative shrink-0">
                                  <div
                                    className={`w-20 h-20 sm:w-24 sm:h-24 rounded-2xl overflow-hidden bg-neutral-900 border-2 flex items-center justify-center shrink-0 shadow-xl ${neonStyles.badgeRing}`}
                                  >
                                    {scholar.photoUrl ? (
                                      <img
                                        src={scholar.photoUrl}
                                        alt={scholar.name}
                                        className={`w-full h-full object-cover object-center ${
                                          scholar.archived ? 'grayscale' : ''
                                        }`}
                                      />
                                    ) : (
                                      <div className="flex flex-col items-center justify-center text-center p-2">
                                        <User className={`w-8 h-8 sm:w-10 sm:h-10 ${
                                          scholar.archived ? 'text-amber-400' : 'text-emerald-400'
                                        }`} />
                                        <span className="text-[10px] font-mono text-neutral-400 mt-1">No Photo</span>
                                      </div>
                                    )}
                                  </div>
                                  <span className="absolute -bottom-1.5 -right-1 px-1.5 py-0.5 rounded-md bg-neutral-900 border border-neutral-700 text-[9px] font-mono font-bold text-neutral-300 shadow">
                                    PHOTO
                                  </span>
                                </div>

                                {/* Scannable QR Code and Quick Scholar Dossier Info */}
                                <div className="flex-1 min-w-0 flex flex-col justify-between h-20 sm:h-24 py-0.5">
                                  <div className="flex items-start justify-between gap-1.5">
                                    <div className="min-w-0">
                                      <div className="text-neutral-100 font-bold truncate text-xs sm:text-sm font-sans">
                                        {scholar.name}
                                      </div>
                                      <div className="text-neutral-400 text-[11px] font-mono tabular-nums">
                                        ID:{' '}
                                        <span className="text-neutral-200 font-semibold">
                                          {scholar.confidential && privacyShield
                                            ? maskStudentId(scholar.studentId, true)
                                            : scholar.studentId}
                                        </span>
                                      </div>
                                    </div>

                                    {/* QR Code thumbnail */}
                                    <div
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setSelectedScholarForQR(scholar);
                                        setShowQRModal(true);
                                      }}
                                      title="Click to view full QR Badge"
                                      className="p-1 rounded-lg bg-white shrink-0 shadow-md cursor-pointer hover:scale-105 transition-transform"
                                    >
                                      {cardQrMap[scholar.id] ? (
                                        <img
                                          src={cardQrMap[scholar.id]}
                                          alt={`QR for ${scholar.name}`}
                                          className="w-11 h-11 sm:w-12 sm:h-12 object-contain"
                                        />
                                      ) : (
                                        <div className="w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center text-neutral-900">
                                          <QrCode className="w-8 h-8" />
                                        </div>
                                      )}
                                    </div>
                                  </div>

                                  <div className="flex items-center justify-between text-[10px] font-mono pt-1 border-t border-neutral-800/80">
                                    <span className="text-neutral-400 truncate">
                                      Role: <strong className="text-neutral-200">{scholar.affiliationType || 'Scholar'}</strong>
                                    </span>
                                    <span className="text-emerald-400 font-bold shrink-0">
                                      {percent >= 100
                                        ? '✓ Goal Cleared'
                                        : `${Math.max(0, targetHours - Math.floor(totalMins / 60))}h left`}
                                    </span>
                                  </div>
                                </div>
                              </div>

                              {/* Metadata & Clearance strip */}
                              <div className="mt-2.5 p-2 rounded-xl bg-neutral-950/60 border border-neutral-800/60 text-[10px] font-mono space-y-1">
                                <div className="flex items-center justify-between text-neutral-400">
                                  <span>Program / Office:</span>
                                  <span className="text-neutral-200 font-semibold truncate max-w-[150px]">
                                    {scholar.program || 'OSC Duty'}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between text-neutral-400">
                                  <span>Shift Semester:</span>
                                  <span className="text-cyan-300 font-semibold truncate max-w-[165px]">
                                    {scholarSemester}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between text-neutral-400">
                                  <span>Email:</span>
                                  <span className="text-neutral-300 truncate max-w-[150px]">
                                    {scholar.email
                                      ? privacyShield && scholar.confidential
                                        ? maskEmail(scholar.email)
                                        : scholar.email
                                      : 'No email listed'}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between text-neutral-400">
                                  <span>Attendance Status:</span>
                                  <span
                                    className={
                                      scholar.archived
                                        ? 'text-amber-400'
                                        : scholar.hidden
                                        ? 'text-purple-400'
                                        : scholar.active
                                        ? 'text-emerald-400 font-semibold'
                                        : 'text-neutral-500'
                                    }
                                  >
                                    {scholar.archived
                                      ? 'Archived (Scan Disabled)'
                                      : scholar.hidden
                                      ? 'Temporarily Hidden'
                                      : scholar.active
                                      ? 'Active & Eligible'
                                      : 'Inactive'}
                                  </span>
                                </div>
                              </div>
                            </div>

                            {/* Full Management Toolbar on Back Face */}
                            <div className="mt-3 pt-2.5 border-t border-neutral-800 flex items-center justify-between gap-2 text-xs font-mono shrink-0">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedScholarForQR(scholar);
                                  setShowQRModal(true);
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-emerald-400 font-semibold flex items-center gap-1.5 cursor-pointer text-xs"
                              >
                                <QrCode className="w-3.5 h-3.5" />
                                <span>Full QR</span>
                              </button>

                              {isMaster ? (
                                <div className="flex items-center gap-1">
                                  {/* Archive / Unarchive */}
                                  {scholar.archived ? (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setScholarToUnarchiveModal(scholar);
                                      }}
                                      title="Unarchive Scholar Account"
                                      className="p-1.5 rounded-lg text-amber-400 hover:text-amber-300 hover:bg-neutral-800 cursor-pointer flex items-center gap-1 text-[11px]"
                                    >
                                      <ArchiveRestore className="w-3.5 h-3.5" />
                                      <span>Unarchive</span>
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setScholarToArchiveModal(scholar);
                                      }}
                                      title="Archive Scholar Account"
                                      className="p-1.5 rounded-lg text-neutral-400 hover:text-amber-400 hover:bg-neutral-800 cursor-pointer flex items-center gap-1 text-[11px]"
                                    >
                                      <Archive className="w-3.5 h-3.5" />
                                      <span>Archive</span>
                                    </button>
                                  )}

                                  {/* Hide / Unhide */}
                                  {scholar.hidden ? (
                                    confirmUnhideId === scholar.id ? (
                                      <div className="flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleUnhideScholar(scholar.id, scholar.name);
                                          }}
                                          className="px-2 py-1 rounded bg-purple-600 text-white text-[10px] font-semibold cursor-pointer"
                                        >
                                          Unhide
                                        </button>
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setConfirmUnhideId(null);
                                          }}
                                          className="px-1.5 py-1 rounded bg-neutral-800 text-neutral-400 text-[10px]"
                                        >
                                          X
                                        </button>
                                      </div>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setConfirmUnhideId(scholar.id);
                                        }}
                                        title="Unhide Scholar"
                                        className="p-1.5 rounded-lg text-purple-400 hover:bg-neutral-800 cursor-pointer"
                                      >
                                        <Eye className="w-3.5 h-3.5" />
                                      </button>
                                    )
                                  ) : confirmHideId === scholar.id ? (
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleHideScholar(scholar.id, scholar.name);
                                        }}
                                        className="px-2 py-1 rounded bg-purple-600 text-white text-[10px] font-semibold cursor-pointer"
                                      >
                                        Hide
                                      </button>
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setConfirmHideId(null);
                                        }}
                                        className="px-1.5 py-1 rounded bg-neutral-800 text-neutral-400 text-[10px]"
                                      >
                                        X
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setConfirmHideId(scholar.id);
                                      }}
                                      title="Hide Scholar"
                                      className="p-1.5 rounded-lg text-neutral-400 hover:text-purple-400 hover:bg-neutral-800 cursor-pointer"
                                    >
                                      <EyeOff className="w-3.5 h-3.5" />
                                    </button>
                                  )}

                                  {/* Confidential Toggle */}
                                  {scholar.confidential ? (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setConfirmUnconfidentialId(scholar.id);
                                      }}
                                      title="Confidential Account (Click to change)"
                                      className="p-1.5 rounded-lg text-purple-400 hover:bg-neutral-800 cursor-pointer"
                                    >
                                      <ShieldCheck className="w-3.5 h-3.5" />
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setConfirmConfidentialId(scholar.id);
                                      }}
                                      title="Make Confidential"
                                      className="p-1.5 rounded-lg text-neutral-400 hover:text-purple-400 hover:bg-neutral-800 cursor-pointer"
                                    >
                                      <Shield className="w-3.5 h-3.5" />
                                    </button>
                                  )}

                                  {/* Set New Shift Semester */}
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setTargetScholarForReset(scholar.id);
                                      setResetModalInitialAction('semester');
                                      setShowArchiveResetModal(true);
                                    }}
                                    title={`Assign or rollover shift semester for ${scholar.name}`}
                                    className="p-1.5 rounded-lg text-neutral-400 hover:text-cyan-400 hover:bg-neutral-800 cursor-pointer"
                                  >
                                    <Calendar className="w-3.5 h-3.5" />
                                  </button>

                                  {/* Archive or Reset Scholar Duty Hours */}
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setTargetScholarForReset(scholar.id);
                                      setResetModalInitialAction('archive');
                                      setShowArchiveResetModal(true);
                                    }}
                                    title={`Archive or reset duty hours for ${scholar.name} to restart on a new duty hours cycle`}
                                    className="p-1.5 rounded-lg text-neutral-400 hover:text-amber-400 hover:bg-neutral-800 cursor-pointer"
                                  >
                                    <Archive className="w-3.5 h-3.5" />
                                  </button>

                                  {/* Edit */}
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setScholarToEdit(scholar);
                                      setShowScholarForm(true);
                                    }}
                                    title="Edit Scholar Profile"
                                    className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 cursor-pointer"
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>

                                  {/* Delete */}
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setConfirmDeleteScholarId(scholar.id);
                                    }}
                                    title="Delete Scholar"
                                    className="p-1.5 rounded-lg text-neutral-400 hover:text-red-400 hover:bg-neutral-800 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ) : isViewOnly ? (
                                <span className="px-2 py-1 rounded-md bg-purple-950/60 border border-purple-500/30 text-[10px] font-mono text-purple-300">
                                  Read-Only View
                                </span>
                              ) : (
                                <span className="px-2 py-1 rounded-md bg-neutral-900 border border-neutral-800 text-[10px] font-mono text-neutral-400">
                                  Deletion Disabled
                                </span>
                              )}
                            </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="overflow-x-auto rounded-2xl border border-neutral-800 bg-neutral-900/60 shadow-xl">
                  <table className="w-full text-left border-collapse text-xs font-mono">
                    <thead>
                      <tr className="border-b border-neutral-800 bg-neutral-950/80 text-neutral-400">
                        <th className="py-3.5 px-4 font-semibold uppercase tracking-wider">
                          <button
                            type="button"
                            onClick={() =>
                              setRosterSortBy((prev) => (prev === 'name-asc' ? 'name-desc' : 'name-asc'))
                            }
                            className="flex items-center gap-1.5 hover:text-white transition-colors cursor-pointer"
                            title="Click to sort Alphabetically by Scholar Name (A ⇄ Z)"
                          >
                            <span>Scholar / Volunteer</span>
                            {rosterSortBy === 'name-asc' ? (
                              <ArrowDownAZ className="w-3.5 h-3.5 text-emerald-400" />
                            ) : rosterSortBy === 'name-desc' ? (
                              <ArrowUpAZ className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <ArrowUpDown className="w-3 h-3 text-neutral-500" />
                            )}
                          </button>
                        </th>
                        <th className="py-3.5 px-4 font-semibold uppercase tracking-wider">
                          <button
                            type="button"
                            onClick={() =>
                              setRosterSortBy((prev) => (prev === 'id-asc' ? 'id-desc' : 'id-asc'))
                            }
                            className="flex items-center gap-1.5 hover:text-white transition-colors cursor-pointer"
                            title="Click to sort by Student ID Number (0 ⇄ 9)"
                          >
                            <span>Student ID</span>
                            {rosterSortBy === 'id-asc' ? (
                              <ArrowDown01 className="w-3.5 h-3.5 text-blue-400" />
                            ) : rosterSortBy === 'id-desc' ? (
                              <ArrowUp10 className="w-3.5 h-3.5 text-blue-400" />
                            ) : (
                              <ArrowUpDown className="w-3 h-3 text-neutral-500" />
                            )}
                          </button>
                        </th>
                        <th className="py-3.5 px-4 font-semibold uppercase tracking-wider">Role &amp; Affiliation</th>
                        <th className="py-3.5 px-4 font-semibold uppercase tracking-wider">Program / Office</th>
                        <th className="py-3.5 px-4 font-semibold uppercase tracking-wider">
                          <button
                            type="button"
                            onClick={() =>
                              setRosterSortBy((prev) => (prev === 'hours-desc' ? 'name-asc' : 'hours-desc'))
                            }
                            className="flex items-center gap-1.5 hover:text-white transition-colors cursor-pointer"
                            title="Click to sort by Accrued Duty Hours"
                          >
                            <span>Duty Hours</span>
                            {rosterSortBy === 'hours-desc' ? (
                              <Clock className="w-3.5 h-3.5 text-teal-400" />
                            ) : (
                              <ArrowUpDown className="w-3 h-3 text-neutral-500" />
                            )}
                          </button>
                        </th>
                        <th className="py-3.5 px-4 font-semibold uppercase tracking-wider">Status</th>
                        <th className="py-3.5 px-4 font-semibold uppercase tracking-wider text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-800/60">
                      {filteredRoster.map((scholar, idx) => (
                        <tr
                          key={scholar.id}
                          className={`hover:bg-neutral-800/30 transition-colors ${
                            scholar.archived
                              ? 'bg-amber-950/10 text-neutral-400'
                              : idx % 2 === 0
                              ? 'bg-neutral-900/30'
                              : 'bg-neutral-900/10'
                          }`}
                        >
                          {/* Scholar Profile & Name */}
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 rounded-full overflow-hidden bg-neutral-800 border border-neutral-700 flex items-center justify-center shrink-0">
                                {scholar.photoUrl ? (
                                  <img
                                    src={scholar.photoUrl}
                                    alt={scholar.name}
                                    className={`w-full h-full object-cover ${scholar.archived ? 'grayscale' : ''}`}
                                  />
                                ) : (
                                  <span
                                    className={`text-xs font-bold font-mono ${
                                      scholar.archived ? 'text-amber-400' : 'text-emerald-400'
                                    }`}
                                  >
                                    {scholar.name.charAt(0)}
                                  </span>
                                )}
                              </div>
                              <div>
                                <div className="font-bold text-neutral-100 flex items-center gap-1.5 font-sans text-sm">
                                  <span>{scholar.name}</span>
                                  {scholar.confidential && (
                                    <span className="px-1.5 py-0.2 rounded-full text-[9px] font-mono font-bold bg-purple-500/20 text-purple-300 border border-purple-500/40">
                                      CONFIDENTIAL
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-neutral-500 font-mono">
                                  {scholar.email ? (privacyShield && scholar.confidential ? maskEmail(scholar.email) : scholar.email) : 'No email listed'}
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* Student ID */}
                          <td className="py-3 px-4 font-mono tabular-nums text-xs">
                            <span
                              className={
                                scholar.confidential && privacyShield
                                  ? 'text-purple-300 font-bold'
                                  : 'text-neutral-200'
                              }
                            >
                              {scholar.confidential && privacyShield
                                ? maskStudentId(scholar.studentId, true)
                                : scholar.studentId}
                            </span>
                          </td>

                          {/* Role */}
                          <td className="py-3 px-4">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold border ${
                                (scholar.affiliationType || 'Scholar') === 'Volunteer'
                                  ? 'bg-sky-500/20 text-sky-300 border-sky-500/30'
                                  : (scholar.affiliationType || 'Scholar') === 'Intern'
                                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                                  : (scholar.affiliationType || 'Scholar') === 'Both'
                                  ? 'bg-purple-500/20 text-purple-300 border-purple-500/30'
                                  : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                              }`}
                            >
                              {(scholar.affiliationType || 'Scholar') === 'Both'
                                ? 'Scholar & Volunteer'
                                : (scholar.affiliationType || 'Scholar')}
                            </span>
                          </td>

                          {/* Program & Active Shift Semester */}
                          <td className="py-3 px-4 text-neutral-300 text-xs">
                            <div>{scholar.program || 'OSC Duty'}</div>
                            <div className="text-[10px] font-mono text-cyan-300 mt-0.5 flex items-center gap-1">
                              <Calendar className="w-3 h-3 text-cyan-400 shrink-0" />
                              <span>
                                {scholar.dutySemester ||
                                  settingsService.getSettings().semesterTitle ||
                                  'AY 2026-2027 1st Semester'}
                              </span>
                            </div>
                          </td>

                          {/* Accrued Duty Hours */}
                          <td className="py-3 px-4 font-mono tabular-nums text-xs">
                            <span className="font-bold text-emerald-400">
                              {scholarHoursMap[scholar.id] || '0m'}
                            </span>
                            <span className="text-neutral-500 text-[10px] ml-1">
                              / {scholar.targetDutyHours || currentDutyGoal}h
                            </span>
                          </td>

                          {/* Status */}
                          <td className="py-3 px-4">
                            {scholar.archived ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                                ARCHIVED
                              </span>
                            ) : scholar.hidden ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-neutral-800 text-neutral-400 border border-neutral-700">
                                HIDDEN
                              </span>
                            ) : (
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold ${
                                  scholar.active
                                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                    : 'bg-neutral-800 text-neutral-500 border border-neutral-700'
                                }`}
                              >
                                {scholar.active ? 'ACTIVE' : 'INACTIVE'}
                              </span>
                            )}
                          </td>

                          {/* Actions */}
                          <td className="py-3 px-4 text-right">
                            <div className="flex items-center justify-end gap-1">
                              {/* View QR Badge */}
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedScholarForQR(scholar);
                                  setShowQRModal(true);
                                }}
                                title="View QR Badge"
                                className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-emerald-400 cursor-pointer"
                              >
                                <QrCode className="w-3.5 h-3.5" />
                              </button>

                              {/* Download PNG Badge */}
                              {!isViewOnly && (
                                <button
                                  type="button"
                                  onClick={() => handleDownloadSingleBadge(scholar)}
                                  disabled={exportingBadgeId === scholar.id}
                                  title="Download PNG Badge"
                                  className="p-1.5 rounded-lg text-neutral-400 hover:text-emerald-400 hover:bg-neutral-800 cursor-pointer"
                                >
                                  {exportingBadgeId === scholar.id ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                                  ) : (
                                    <FileImage className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              )}

                              {isMaster && (
                                <>
                                  {/* Hide / Unhide */}
                                  {scholar.hidden ? (
                                    <button
                                      type="button"
                                      onClick={() => handleUnhideScholar(scholar.id, scholar.name)}
                                      title="Unhide Scholar"
                                      className="p-1.5 rounded-lg text-purple-400 hover:text-purple-300 hover:bg-neutral-800 cursor-pointer"
                                    >
                                      <Eye className="w-3.5 h-3.5" />
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => handleHideScholar(scholar.id, scholar.name)}
                                      title="Temporarily Hide Scholar"
                                      className="p-1.5 rounded-lg text-neutral-400 hover:text-purple-400 hover:bg-neutral-800 cursor-pointer"
                                    >
                                      <EyeOff className="w-3.5 h-3.5" />
                                    </button>
                                  )}

                                  {/* Archive / Unarchive Account */}
                                  {scholar.archived ? (
                                    <button
                                      type="button"
                                      onClick={() => setScholarToUnarchiveModal(scholar)}
                                      title="Unarchive Scholar Account"
                                      className="p-1.5 rounded-lg text-amber-400 hover:text-amber-300 hover:bg-neutral-800 cursor-pointer"
                                    >
                                      <ArchiveRestore className="w-3.5 h-3.5" />
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setScholarToArchiveModal(scholar)}
                                      title="Archive Scholar Account (Deactivate QR scanning)"
                                      className="p-1.5 rounded-lg text-neutral-400 hover:text-amber-400 hover:bg-neutral-800 cursor-pointer"
                                    >
                                      <Archive className="w-3.5 h-3.5" />
                                    </button>
                                  )}

                                  {/* Set New Shift Semester */}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setTargetScholarForReset(scholar.id);
                                      setResetModalInitialAction('semester');
                                      setShowArchiveResetModal(true);
                                    }}
                                    title={`Set or rollover shift semester for ${scholar.name}`}
                                    className="p-1.5 rounded-lg text-neutral-400 hover:text-cyan-400 hover:bg-neutral-800 cursor-pointer"
                                  >
                                    <Calendar className="w-3.5 h-3.5" />
                                  </button>

                                  {/* Archive or Reset Scholar Duty Hours */}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setTargetScholarForReset(scholar.id);
                                      setResetModalInitialAction('archive');
                                      setShowArchiveResetModal(true);
                                    }}
                                    title={`Archive or reset duty hours for ${scholar.name} to restart on a new duty hours cycle`}
                                    className="p-1.5 rounded-lg text-neutral-400 hover:text-emerald-400 hover:bg-neutral-800 cursor-pointer"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                  </button>

                                  {/* Edit */}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setScholarToEdit(scholar);
                                      setShowScholarForm(true);
                                    }}
                                    title="Edit Scholar"
                                    className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 cursor-pointer"
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>

                                  {/* Delete */}
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteScholarId(scholar.id)}
                                    title="Delete Scholar"
                                    className="p-1.5 rounded-lg text-neutral-400 hover:text-red-400 hover:bg-neutral-800 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })()}

        {/* ======================================================== */}
        {/* ADMIN SECURITY & ACCESS AUDIT LOGS TAB                  */}
        {/* ======================================================== */}
        {(isMaster || isViewOnly) && activeTab === 'adminlogs' && (
          <AdminLogsView currentAdminUsername={currentAdminUser} />
        )}

        {/* ======================================================== */}
        {/* SYSTEM UPDATES & CHANGELOG TAB                          */}
        {/* ======================================================== */}
        {(isMaster || isViewOnly) && activeTab === 'updates' && (
          <SystemUpdatesView onNavigateToTab={(tab) => setActiveTab(tab)} />
        )}
      </main>

      {/* ======================================================== */}
      {/* MODALS                                                   */}
      {/* ======================================================== */}
      {!isViewOnly && showScholarForm && (isMaster || !scholarToEdit) && (
        <ScholarFormModal
          scholarToEdit={isMaster ? scholarToEdit : null}
          onClose={() => {
            setShowScholarForm(false);
            setScholarToEdit(null);
          }}
          onSaved={refreshData}
        />
      )}

      {showQRModal && selectedScholarForQR && (
        <ScholarQRModal
          scholar={selectedScholarForQR}
          readOnly={isViewOnly}
          onClose={() => {
            setShowQRModal(false);
            setSelectedScholarForQR(null);
          }}
          onSimulateScan={
            isMaster
              ? (payload) => {
                  onSimulateScanFromAdmin(payload);
                }
              : undefined
          }
        />
      )}

      {isMaster && showManualLog && (
        <ManualLogModal
          scholars={scholars}
          onClose={() => setShowManualLog(false)}
          onAdded={refreshData}
        />
      )}

      {isMaster && editingLog && (
        <EditLogModal
          log={editingLog}
          onClose={() => setEditingLog(null)}
          onUpdated={refreshData}
        />
      )}

      {!isViewOnly && showBatchPrint && (
        <BatchPrintBadges
          scholars={scholars}
          onClose={() => setShowBatchPrint(false)}
        />
      )}

      {(isMaster || isViewOnly) && showDutyGoalModal && (
        <DutyGoalModal
          readOnly={isViewOnly}
          onClose={() => setShowDutyGoalModal(false)}
          onGoalUpdated={(newGoal) => setCurrentDutyGoal(newGoal)}
        />
      )}

      {(isMaster || isViewOnly) && showSystemSettingsModal && (
        <SystemSettingsModal
          readOnly={isViewOnly}
          onClose={() => setShowSystemSettingsModal(false)}
          onSaved={() => {
            setCurrentDutyGoal(settingsService.getSettings().defaultGoalHours || 50);
          }}
        />
      )}

      {showCredentialsModal && (
        <AdminCredentialsModal
          initialTab={credentialsModalInitialTab}
          onClose={() => setShowCredentialsModal(false)}
          onSuccessNotice={(msg) => {
            setRosterActionNotice(msg);
            setTimeout(() => setRosterActionNotice(null), 4500);
          }}
        />
      )}

      {/* Account Archive Confirmation Modal */}
      {isMaster && scholarToArchiveModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-sm animate-in fade-in duration-200">
          <RunningNeonCard
            variant="purple"
            roundedClassName="rounded-3xl"
            innerRoundedClassName="rounded-[22px]"
            borderThickness="2px"
            className="w-full max-w-md max-h-[92dvh] shadow-2xl"
            innerClassName="p-5 sm:p-6 flex flex-col bg-neutral-900/95 max-h-[92dvh] overflow-y-auto"
          >
            <div className="flex items-center gap-3 pb-3 border-b border-neutral-800">
              <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400 shrink-0">
                <Archive className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-neutral-100 font-sans">
                  Archive Scholar Account
                </h3>
                <p className="text-xs text-neutral-400 font-mono">
                  Deactivate duty QR attendance access
                </p>
              </div>
            </div>

            <div className="mt-4 p-3.5 rounded-xl bg-neutral-950/80 border border-neutral-800 space-y-2 text-xs font-mono">
              <div className="flex items-center justify-between text-neutral-300">
                <span className="text-neutral-500">Scholar Name:</span>
                <span className="font-bold text-neutral-100 font-sans text-sm">
                  {scholarToArchiveModal.name}
                </span>
              </div>
              <div className="flex items-center justify-between text-neutral-300">
                <span className="text-neutral-500">Student ID:</span>
                <span className="text-neutral-200">{scholarToArchiveModal.studentId}</span>
              </div>
              <div className="flex items-center justify-between text-neutral-300">
                <span className="text-neutral-500">Role / Program:</span>
                <span className="text-emerald-400 font-semibold">
                  {scholarToArchiveModal.affiliationType || 'Scholar'} • {scholarToArchiveModal.program || 'OSC Duty'}
                </span>
              </div>
            </div>

            <div className="mt-3.5 p-3 rounded-xl bg-amber-950/30 border border-amber-800/50 text-[11px] font-mono text-amber-300/90 space-y-1.5">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-semibold text-amber-300">Effects of Account Archiving:</p>
                  <p>• Duty kiosk QR scanning will be <strong>rejected immediately</strong>.</p>
                  <p>• All past shift logs and duty records remain <strong>safely preserved</strong>.</p>
                  <p>• You can unarchive this account at any time to resume duty.</p>
                </div>
              </div>
            </div>

            <div className="mt-5 pt-3 border-t border-neutral-800 flex items-center justify-end gap-2.5 font-mono text-xs">
              <button
                type="button"
                onClick={() => setScholarToArchiveModal(null)}
                className="px-4 py-2.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleArchiveScholar(scholarToArchiveModal.id, scholarToArchiveModal.name)}
                className="px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-neutral-950 font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow-lg shadow-amber-900/30"
              >
                <Archive className="w-4 h-4" />
                <span>Confirm Archive Account</span>
              </button>
            </div>
          </RunningNeonCard>
        </div>
      )}

      {/* Account Unarchive Confirmation Modal */}
      {isMaster && scholarToUnarchiveModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-sm animate-in fade-in duration-200">
          <RunningNeonCard
            variant="purple"
            roundedClassName="rounded-3xl"
            innerRoundedClassName="rounded-[22px]"
            borderThickness="2px"
            className="w-full max-w-md max-h-[92dvh] shadow-2xl"
            innerClassName="p-5 sm:p-6 flex flex-col bg-neutral-900/95 max-h-[92dvh] overflow-y-auto"
          >
            <div className="flex items-center gap-3 pb-3 border-b border-neutral-800">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
                <ArchiveRestore className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-neutral-100 font-sans">
                  Unarchive Scholar Account
                </h3>
                <p className="text-xs text-neutral-400 font-mono">
                  Restore active duty kiosk attendance privileges
                </p>
              </div>
            </div>

            <div className="mt-4 p-3.5 rounded-xl bg-neutral-950/80 border border-neutral-800 space-y-2 text-xs font-mono">
              <div className="flex items-center justify-between text-neutral-300">
                <span className="text-neutral-500">Scholar Name:</span>
                <span className="font-bold text-neutral-100 font-sans text-sm">
                  {scholarToUnarchiveModal.name}
                </span>
              </div>
              <div className="flex items-center justify-between text-neutral-300">
                <span className="text-neutral-500">Student ID:</span>
                <span className="text-neutral-200">{scholarToUnarchiveModal.studentId}</span>
              </div>
              <div className="flex items-center justify-between text-neutral-300">
                <span className="text-neutral-500">Role / Program:</span>
                <span className="text-emerald-400 font-semibold">
                  {scholarToUnarchiveModal.affiliationType || 'Scholar'} • {scholarToUnarchiveModal.program || 'OSC Duty'}
                </span>
              </div>
            </div>

            <div className="mt-3.5 p-3 rounded-xl bg-emerald-950/30 border border-emerald-800/50 text-[11px] font-mono text-emerald-300/90 space-y-1">
              <p className="font-semibold text-emerald-300">Restoration Notice:</p>
              <p>• QR Code scanning at attendance kiosks will be <strong>reactivated immediately</strong>.</p>
              <p>• Account status will be marked as <strong>ACTIVE</strong> in all duty roster views.</p>
            </div>

            <div className="mt-5 pt-3 border-t border-neutral-800 flex items-center justify-end gap-2.5 font-mono text-xs">
              <button
                type="button"
                onClick={() => setScholarToUnarchiveModal(null)}
                className="px-4 py-2.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleUnarchiveScholar(scholarToUnarchiveModal.id, scholarToUnarchiveModal.name)}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow-lg shadow-emerald-900/30"
              >
                <Check className="w-4 h-4" />
                <span>Restore & Unarchive</span>
              </button>
            </div>
          </RunningNeonCard>
        </div>
      )}

      {/* Account Permanent Deletion Confirmation Modal */}
      {isMaster && confirmDeleteScholarId && (() => {
        const scholarToDelete = scholars.find((s) => s.id === confirmDeleteScholarId);
        if (!scholarToDelete) return null;
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-sm animate-in fade-in duration-200">
            <RunningNeonCard
              variant="purple"
              roundedClassName="rounded-3xl"
              innerRoundedClassName="rounded-[22px]"
              borderThickness="2px"
              className="w-full max-w-md max-h-[92dvh] shadow-2xl"
              innerClassName="p-5 sm:p-6 flex flex-col bg-neutral-900/95 max-h-[92dvh] overflow-y-auto"
            >
              <div className="flex items-center gap-3 pb-3 border-b border-neutral-800">
                <div className="w-10 h-10 rounded-xl bg-red-500/20 border border-red-500/40 flex items-center justify-center text-red-400 shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-neutral-100 font-sans">
                    Delete Scholar Account
                  </h3>
                  <p className="text-xs text-red-400 font-mono">
                    Permanent roster removal
                  </p>
                </div>
              </div>

              <div className="mt-4 p-3.5 rounded-xl bg-neutral-950/80 border border-neutral-800 space-y-2 text-xs font-mono">
                <div className="flex items-center justify-between text-neutral-300">
                  <span className="text-neutral-500">Scholar Name:</span>
                  <span className="font-bold text-neutral-100 font-sans text-sm">
                    {scholarToDelete.name}
                  </span>
                </div>
                <div className="flex items-center justify-between text-neutral-300">
                  <span className="text-neutral-500">Student ID:</span>
                  <span className="text-neutral-200">{scholarToDelete.studentId}</span>
                </div>
                <div className="flex items-center justify-between text-neutral-300">
                  <span className="text-neutral-500">Role / Program:</span>
                  <span className="text-emerald-400 font-semibold">
                    {scholarToDelete.affiliationType || 'Scholar'} • {scholarToDelete.program || 'OSC Duty'}
                  </span>
                </div>
              </div>

              <div className="mt-3.5 p-3 rounded-xl bg-red-950/35 border border-red-800/50 text-[11px] font-mono text-red-200/90 space-y-1.5">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-semibold text-red-300">Permanent Action Warning:</p>
                    <p>• This account will be <strong>permanently deleted</strong> from the Scholar Roster across all devices.</p>
                    <p>• Duty kiosk QR scanning for this account will stop immediately.</p>
                    <p>• If you only want to deactivate access while keeping the profile, use <strong>Archive</strong> instead.</p>
                  </div>
                </div>
              </div>

              <div className="mt-5 pt-3 border-t border-neutral-800 flex items-center justify-end gap-2.5 font-mono text-xs">
                <button
                  type="button"
                  disabled={isDeletingScholar}
                  onClick={() => setConfirmDeleteScholarId(null)}
                  className="px-4 py-2.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 transition-colors cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isDeletingScholar}
                  onClick={() => handleDeleteScholar(scholarToDelete.id)}
                  className="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow-lg shadow-red-950/40 disabled:opacity-50"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>{isDeletingScholar ? 'Deleting...' : 'Confirm Delete Account'}</span>
                </button>
              </div>
            </RunningNeonCard>
          </div>
        );
      })()}

      {/* Archive or Reset Duty Hours & Semester Modal (Master Admin Only) */}
      {isMaster && showArchiveResetModal && (
        <ResetArchivedHoursModal
          scholars={scholars}
          initialScholarId={targetScholarForReset}
          initialAction={resetModalInitialAction}
          onClose={() => {
            setShowArchiveResetModal(false);
            setTargetScholarForReset(null);
            setResetModalInitialAction('archive');
          }}
          onSuccess={() => {
            setLogs(attendanceService.filterLogs(filter));
            setRosterActionNotice('Duty hours and shift semester settings updated!');
            setTimeout(() => setRosterActionNotice(null), 4000);
          }}
          onViewArchivedRepository={() => {
            setShowArchiveResetModal(false);
            setShowArchivedRepositoryModal(true);
          }}
        />
      )}

      {/* Archived Duty Hours Repository Modal */}
      {(isMaster || isViewOnly) && showArchivedRepositoryModal && (
        <ArchivedHoursRepositoryModal
          scholars={scholars}
          readOnly={isViewOnly}
          onClose={() => setShowArchivedRepositoryModal(false)}
          onRestoreSuccess={() => {
            setLogs(attendanceService.filterLogs(filter));
            setRosterActionNotice('Archived duty hours restored back to active duty calculation!');
            setTimeout(() => setRosterActionNotice(null), 4000);
          }}
          onOpenArchiveModal={
            isMaster
              ? (scholarId) => {
                  setTargetScholarForReset(scholarId || null);
                  setResetModalInitialAction('archive');
                  setShowArchiveResetModal(true);
                }
              : undefined
          }
          onSetNewSemester={
            isMaster
              ? (scholarId) => {
                  setTargetScholarForReset(scholarId || null);
                  setResetModalInitialAction('semester');
                  setShowArchiveResetModal(true);
                }
              : undefined
          }
        />
      )}

      {/* Daily Time Record (DTR) Test Template Export Modal (Master Admin Only) */}
      {isMaster && showDTRTemplateModal && (
        <DTRTestTemplateModal
          scholars={scholars}
          onClose={() => setShowDTRTemplateModal(false)}
          onExportSuccess={(msg) => {
            setRosterActionNotice(msg);
            setTimeout(() => setRosterActionNotice(null), 4000);
          }}
        />
      )}

      {/* Pre-Export Verification Details Modal (Attendance Logs) */}
      {!isViewOnly && (
        <ExportDetailsModal
          isOpen={pendingAttendanceExport !== null}
          fileLabel={
            pendingAttendanceExport === 'csv'
              ? `Attendance Logs Spreadsheet (CSV • ${logs.length} records)`
              : `Attendance & Student Summary Audit Report (PDF • ${logs.length} records)`
          }
          isExporting={isExportingAttendanceFile}
          onConfirm={handleConfirmAttendanceExport}
          onClose={() => setPendingAttendanceExport(null)}
        />
      )}

      {/* Pre-Export Verification Details Modal (Scholar Roster List PDF — Superadmin & Admin) */}
      {!isViewOnly && (
        <ExportDetailsModal
          isOpen={pendingRosterExport !== null}
          fileLabel={
            pendingRosterExport
              ? `Registered Scholars & Volunteers Directory (PDF • ${pendingRosterExport.scholars.length} profiles)`
              : ''
          }
          isExporting={isExportingRosterPdf}
          onConfirm={handleConfirmRosterPDFExport}
          onClose={() => setPendingRosterExport(null)}
        />
      )}

      {/* Cumulative Exported Shifts Ledger Modal */}
      {(isMaster || isViewOnly) && showExportedShiftsModal && (
        <ExportedShiftsModal onClose={() => setShowExportedShiftsModal(false)} />
      )}
    </div>
  );
};

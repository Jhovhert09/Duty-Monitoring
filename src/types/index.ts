export type DutyAction = 'TIME IN' | 'TIME OUT';

export type ShiftType = 
  | 'Morning Shift (08:00 - 12:00)'
  | 'Afternoon Shift (13:00 - 17:00)'
  | 'Evening Shift (17:00 - 20:00)'
  | 'Flexible / Special Duty'
  | string;

export type AffiliationType = 'Scholar' | 'Volunteer' | 'Intern' | 'Both';

export interface Scholar {
  id: string; // e.g., "SCH-1001"
  studentId: string; // e.g., "2024-10023"
  name: string;
  program: string; // e.g., "BS Development Communication"
  affiliationType?: AffiliationType; // 'Scholar' | 'Volunteer' | 'Intern' | 'Both'
  targetDutyHours?: number; // e.g. 50 or 60 hours requirement
  photoUrl?: string; // base64 / URL for profile picture
  email?: string;
  phone?: string;
  assignedShift?: string;
  unit?: string;
  dutySemester?: string; // Current assigned shift semester (e.g. "AY 2026-2027 1st Semester")
  active: boolean;
  archived?: boolean;
  archivedAt?: string;
  hidden?: boolean;
  hiddenAt?: string;
  confidential?: boolean;
  confidentialReason?: string;
  confidentialAt?: string;
  qrPayload: string;
  createdAt: string;
  updatedAt?: string;
}

export interface AttendanceLog {
  id: string;
  scholarId: string;
  studentId: string;
  scholarName: string;
  affiliationType?: AffiliationType;
  program?: string;
  photoUrl?: string;
  action: DutyAction;
  timestamp: string; // ISO string
  date: string; // YYYY-MM-DD
  timeDisplay: string; // e.g., "08:14:22 AM"
  timeIn?: string; // Time they timed in (e.g., "08:14:22 AM")
  timeOut?: string; // Time they timed out (e.g., "12:00:15 PM")
  assignedShift?: string;
  semester?: string; // Shift semester associated with this attendance record
  durationMinutes?: number; // duration if action is TIME OUT (excludes 12PM-1PM lunch break)
  durationDisplay?: string; // e.g., "3h 45m"
  lunchDeductedMinutes?: number; // minutes deducted for 12PM-1PM lunch break
  method: 'QR_SCAN' | 'MANUAL_ENTRY' | 'ADMIN_OVERRIDE';
  notes?: string;
  isArchived?: boolean; // When true, shift hours are archived to allow fresh duty hours accumulation
  archivedAt?: string; // ISO timestamp of archiving/reset
  archivedReason?: string; // Administrative reason (e.g., "Term/Semester Reset", "Academic Year Rollover")
  archiveBatchId?: string; // Batch identifier for multi-record or system-wide duty hours archiving
}

export interface ScanResult {
  success: boolean;
  scholar?: Scholar;
  action?: DutyAction;
  timestamp?: string;
  timeDisplay?: string;
  timeIn?: string;
  timeOut?: string;
  dateDisplay?: string;
  durationDisplay?: string;
  lunchDeductedMinutes?: number;
  method?: 'QR_SCAN' | 'MANUAL_ENTRY' | 'ADMIN_OVERRIDE';
  log?: AttendanceLog;
  errorMessage?: string;
}

export interface AttendanceFilter {
  date: string; // 'all', 'today', 'yesterday', 'this-week', or 'YYYY-MM-DD'
  customStartDate?: string;
  customEndDate?: string;
  scholarId: string; // 'all' or specific ID
  affiliation?: 'all' | AffiliationType;
  semester?: string; // 'all' or specific semester string
  method?: 'all' | 'QR_SCAN' | 'MANUAL_ENTRY' | 'ADMIN_OVERRIDE';
  action: 'all' | 'TIME IN' | 'TIME OUT';
  searchQuery: string;
  sortBy?: 'recent' | 'oldest' | 'semester-desc' | 'semester-asc' | 'name';
  includeArchived?: boolean; // When true, includes archived/reset duty hours in filtered results
}

export interface ScholarDutySession {
  logId: string;
  date: string;
  timeIn: string;
  timeOut?: string;
  durationMinutes: number;
  durationDisplay: string;
  lunchDeductedMinutes?: number;
  method: string;
  semester?: string;
  notes?: string;
}

export interface ScholarDutySummary {
  scholarId: string;
  studentId: string;
  name: string;
  affiliationType?: AffiliationType;
  targetDutyHours?: number;
  program: string;
  photoUrl?: string;
  totalMinutes: number;
  totalHoursDisplay: string;
  decimalHours: number;
  totalLunchDeductedMinutes?: number;
  completedShiftsCount: number;
  isCurrentlyOnDuty: boolean;
  activeSince?: string;
  confidential?: boolean;
  dutySemester?: string;
  sessions: ScholarDutySession[];
}

export interface ScholarArchivedBatch {
  batchId: string;
  archivedAt: string;
  archivedReason: string;
  semester?: string;
  startDate: string; // First duty date in this archived batch
  lastDate: string;  // Most recent duty date in this archived batch
  shiftsCount: number;
  totalMinutes: number;
  totalHoursDisplay: string;
  sessions: ScholarDutySession[];
}

export interface ScholarArchivedDutySummary {
  scholarId: string;
  studentId: string;
  name: string;
  program: string;
  affiliationType?: AffiliationType;
  photoUrl?: string;
  confidential?: boolean;
  startDate: string; // Earliest duty date among all archived records
  lastDate: string;  // Most recent duty date among all archived records
  totalArchivedMinutes: number;
  totalArchivedHoursDisplay: string;
  totalArchivedShiftsCount: number;
  batches: ScholarArchivedBatch[];
  allSessions: ScholarDutySession[];
}

export interface DailyScholarDutyTotal {
  scholarId: string;
  studentId: string;
  scholarName: string;
  program: string;
  affiliationType: AffiliationType;
  semester?: string;
  date: string;
  formattedDate: string;
  shiftsCount: number;
  firstTimeIn: string;
  lastTimeOut: string;
  grossMinutes: number;
  lunchDeductedMinutes: number;
  netMinutes: number;
  netHoursDisplay: string;
}

export interface SystemSignatories {
  preparerLabel: string; // e.g. "PREPARED BY (STUDENT)"
  supervisorName: string; // e.g. "OSC Duty Scholar Attendance Supervisor"
  supervisorTitle: string; // e.g. "PREPARED & VERIFIED BY:"
  officeLeadName: string; // e.g. "Kristoffer John Panem"
  officeLeadTitle: string; // e.g. "OFFICE LEAD CLEARANCE APPROVAL"
  officeDepartmentName: string; // e.g. "Office of Strategic Communications"
}

export interface LunchBreakPolicy {
  enabled: boolean; // default true
  startTime: string; // default "12:00 PM"
  endTime: string; // default "01:00 PM"
  deductMinutes: number; // default 60
}

export interface SystemOrganizationConfig {
  institutionName: string; // e.g. "Central University / College"
  officeName: string; // e.g. "Office of Strategic Communications"
  officeCode: string; // e.g. "OSC"
  dutyStationTitle: string; // e.g. "OSC Duty Attendance Monitoring"
}

export interface DutyGoalSettings {
  defaultGoalHours: number; // e.g. 50
  scholarGoalHours: number; // e.g. 50
  volunteerGoalHours: number; // e.g. 30
  internGoalHours?: number; // e.g. 50
  bothGoalHours: number; // e.g. 60
  semesterTitle?: string; // e.g. "AY 2026-2027 1st Semester"
  signatories?: SystemSignatories;
  lunchPolicy?: LunchBreakPolicy;
  orgConfig?: SystemOrganizationConfig;
  availablePrograms?: string[];
  availableShifts?: string[];
  availableUnits?: string[];
  availableSemesters?: string[];
  updatedAt: string;
  updatedBy: string;
}

export type UpdateCategory = 'all' | 'feature' | 'bugfix' | 'policy' | 'export' | 'general';

export interface SystemUpdateItem {
  id: string;
  title: string;
  category: 'feature' | 'bugfix' | 'policy' | 'export' | 'general';
  date: string;
  version: string;
  summary: string;
  details: string[];
  affectedAreas: string[];
  author?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface SystemRelease {
  version: string;
  date: string;
  releaseTitle: string;
  status: 'current' | 'previous';
  summary: string;
  highlights: string[];
  items: SystemUpdateItem[];
}

export interface AdminCredentials {
  username: string;
  passwordHash: string;
  salt: string;
  updatedAt: string;
  updatedBy: string;
  failedAttempts?: number;
  lockoutUntil?: string | null;
}

export type AccessAccountRole = 'Co-Admin' | 'Duty Officer' | 'Staff Monitor' | 'View Only';

export interface AdminAccessAccount {
  id: string;
  username: string;
  displayName: string;
  role: AccessAccountRole;
  department?: string;
  notes?: string;
  passwordHash: string;
  salt: string;
  active: boolean;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
  lastLoginAt?: string | null;
  failedAttempts?: number;
  lockoutUntil?: string | null;
}

export type AdminActionType =
  | 'LOGIN_SUCCESS'
  | 'LOGIN_FAILED'
  | 'LOGOUT'
  | 'CREDENTIALS_CHANGED'
  | 'ACCESS_ACCOUNT_CREATED'
  | 'ACCESS_ACCOUNT_UPDATED'
  | 'ACCESS_ACCOUNT_STATUS_TOGGLED'
  | 'ACCESS_ACCOUNT_DELETED'
  | 'SCHOLAR_CREATED'
  | 'SCHOLAR_UPDATED'
  | 'SCHOLAR_DELETED'
  | 'SCHOLAR_ARCHIVED'
  | 'SCHOLAR_UNARCHIVED'
  | 'SCHOLAR_CONFIDENTIAL_TOGGLED'
  | 'SCHOLAR_VISIBILITY_TOGGLED'
  | 'ATTENDANCE_LOG_MANUAL_ENTRY'
  | 'ATTENDANCE_LOG_EDITED'
  | 'ATTENDANCE_LOG_DELETED'
  | 'SYSTEM_SETTINGS_UPDATED'
  | 'REPORT_EXPORTED'
  | 'EXPORT_RECORD_DELETED'
  | 'SECURITY_LOCKOUT_TRIGGERED'
  | 'DUTY_HOURS_ARCHIVED'
  | 'DUTY_HOURS_RESET'
  | 'DUTY_HOURS_RESTORED'
  | 'SCHOLAR_SEMESTER_UPDATED';

export interface AdminLogDevice {
  deviceType: 'Desktop' | 'Laptop' | 'Tablet' | 'Mobile';
  deviceModel?: string;
  os: string;
  browser: string;
  screenResolution: string;
  userAgent: string;
  isTouchDevice: boolean;
  platform: string;
}

export interface AdminLogLocation {
  city: string;
  region: string;
  country: string;
  countryCode: string;
  timezone: string;
  ip?: string;
  isp?: string;
  latitude?: number;
  longitude?: number;
  locationSource: 'IP Geolocation' | 'Browser GPS' | 'Network Timezone' | 'Campus Network';
}

export interface AdminLog {
  id: string;
  timestamp: string;
  formattedDate: string;
  formattedTime: string;
  adminUsername: string;
  action: AdminActionType;
  actionTitle: string;
  actionDetails: string;
  status: 'SUCCESS' | 'WARNING' | 'FAILED';
  device: AdminLogDevice;
  location: AdminLogLocation;
  metadata?: Record<string, any>;
}

export interface ExportMetadata {
  exportedBy: string;
  office: string;
  exportedAt: string;
}

export type ShiftExportCategory =
  | 'ATTENDANCE_LOGS_PDF'
  | 'ATTENDANCE_LOGS_CSV'
  | 'DUTY_HOURS_SUMMARY_PDF'
  | 'DUTY_HOURS_SUMMARY_CSV'
  | 'VISUAL_ANALYTICS_PDF'
  | 'VISUAL_ANALYTICS_CSV'
  | 'SCHOLAR_ROSTER_PDF'
  | 'SCHOLAR_DTR_PDF'
  | 'ALL_SCHOLAR_DTR_ZIP'
  | 'ARCHIVED_SCHOLAR_DTR_PDF'
  | 'DTR_TEMPLATE_PDF'
  | 'DTR_TEMPLATE_CSV';

export interface ShiftExportRecord {
  id: string;
  exportType: ShiftExportCategory;
  exportTitle: string;
  shiftsCount: number;
  recordsCount?: number;
  scholarsCount?: number;
  scopeDescription: string;
  exportedBy: string;
  office: string;
  exportedAtDisplay: string;
  accountUsername: string;
  accountRole: string;
  timestamp: string;
}



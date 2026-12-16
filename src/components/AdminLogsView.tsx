import React, { useState, useEffect, useMemo } from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  Laptop,
  Smartphone,
  Monitor,
  Tablet,
  MapPin,
  Clock,
  Search,
  Filter,
  Download,
  Printer,
  RefreshCw,
  Globe,
  KeyRound,
  UserCheck,
  UserX,
  AlertTriangle,
  Info,
  CheckCircle2,
  ChevronRight,
  X,
  Cpu,
  Wifi,
  Navigation,
  Eye,
  Trash2,
  SlidersHorizontal,
  Zap,
  Layers,
} from 'lucide-react';
import { RunningNeonCard } from './RunningNeonCard';
import { AdminLog, AdminActionType } from '../types';
import { adminLogService } from '../services/adminLogService';
import { adminAuthService } from '../services/adminAuthService';
import { exportStatsService } from '../services/exportStatsService';
import { detectDeviceDetails, detectLocationDetails, requestPreciseGpsLocation } from '../services/deviceLocationService';
import { ExportedShiftsModal } from './ExportedShiftsModal';

interface AdminLogsViewProps {
  currentAdminUsername: string;
}

export const AdminLogsView: React.FC<AdminLogsViewProps> = ({ currentAdminUsername }) => {
  const [logs, setLogs] = useState<AdminLog[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [actionCategory, setActionCategory] = useState<'all' | 'auth' | 'credentials' | 'scholar' | 'settings'>('all');
  const [deviceFilter, setDeviceFilter] = useState<'all' | 'Desktop' | 'Laptop' | 'Mobile' | 'Tablet'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'SUCCESS' | 'WARNING' | 'FAILED'>('all');
  const [selectedLog, setSelectedLog] = useState<AdminLog | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [currentDevice, setCurrentDevice] = useState(detectDeviceDetails());
  const [currentLocation, setCurrentLocation] = useState<any>(null);
  const [isRequestingGps, setIsRequestingGps] = useState(false);
  const [gpsNotice, setGpsNotice] = useState<string | null>(null);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const isMasterAdmin = adminAuthService.isMasterAdmin();
  const isViewOnly = adminAuthService.isViewOnly();
  const [totalExportedShifts, setTotalExportedShifts] = useState<number>(0);
  const [showExportedShiftsModal, setShowExportedShiftsModal] = useState<boolean>(false);

  // Subscribe to live admin logs
  useEffect(() => {
    const unsub = adminLogService.subscribe((updated) => {
      setLogs(updated);
    });
    return () => unsub();
  }, []);

  // Subscribe to cumulative exported shifts from the start (Master Admin & View Only)
  useEffect(() => {
    if (!isMasterAdmin && !isViewOnly) {
      setTotalExportedShifts(0);
      setShowExportedShiftsModal(false);
      return;
    }
    const unsub = exportStatsService.subscribe((records) => {
      setTotalExportedShifts(exportStatsService.computeSummary(records).totalExportedDtrs);
    });
    return () => unsub();
  }, [isMasterAdmin, isViewOnly]);

  // Fetch current session device and location
  useEffect(() => {
    detectLocationDetails().then((loc) => {
      setCurrentLocation(loc);
    });
  }, []);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    const loc = await detectLocationDetails();
    setCurrentLocation(loc);
    setCurrentDevice(detectDeviceDetails());
    setTimeout(() => {
      setIsRefreshing(false);
    }, 600);
  };

  const handleRequestGps = async () => {
    if (isViewOnly) return;
    setIsRequestingGps(true);
    setGpsNotice(null);
    try {
      const gps = await requestPreciseGpsLocation();
      if (gps && gps.latitude && gps.longitude) {
        setCurrentLocation((prev: any) => ({
          ...prev,
          latitude: gps.latitude,
          longitude: gps.longitude,
          locationSource: 'Browser GPS',
        }));
        setGpsNotice(`GPS Verified: ${gps.latitude.toFixed(4)}°, ${gps.longitude.toFixed(4)}°`);
      } else {
        setGpsNotice('GPS access unavailable or permission dismissed; continuing with Network Location.');
      }
    } catch {
      setGpsNotice('Unable to query browser GPS; using Network Location.');
    } finally {
      setIsRequestingGps(false);
    }
  };

  // Filter logs
  const filteredLogs = useMemo(() => {
    return logs.filter((log) => {
      // Search query filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const match =
          log.adminUsername.toLowerCase().includes(q) ||
          log.actionTitle.toLowerCase().includes(q) ||
          log.actionDetails.toLowerCase().includes(q) ||
          log.device.os.toLowerCase().includes(q) ||
          log.device.browser.toLowerCase().includes(q) ||
          (log.location.city || '').toLowerCase().includes(q) ||
          (log.location.region || '').toLowerCase().includes(q) ||
          (log.location.country || '').toLowerCase().includes(q) ||
          (log.location.ip || '').toLowerCase().includes(q);
        if (!match) return false;
      }

      // Action Category filter
      if (actionCategory !== 'all') {
        if (actionCategory === 'auth') {
          if (!log.action.includes('LOGIN') && log.action !== 'LOGOUT') return false;
        } else if (actionCategory === 'credentials') {
          if (
            log.action !== 'CREDENTIALS_CHANGED' &&
            log.action !== 'SECURITY_LOCKOUT_TRIGGERED' &&
            !log.action.startsWith('ACCESS_ACCOUNT_')
          ) {
            return false;
          }
        } else if (actionCategory === 'scholar') {
          if (!log.action.startsWith('SCHOLAR_') && !log.action.startsWith('ATTENDANCE_LOG_')) return false;
        } else if (actionCategory === 'settings') {
          if (log.action !== 'SYSTEM_SETTINGS_UPDATED') return false;
        }
      }

      // Device filter
      if (deviceFilter !== 'all' && log.device.deviceType !== deviceFilter) {
        return false;
      }

      // Status filter
      if (statusFilter !== 'all' && log.status !== statusFilter) {
        return false;
      }

      return true;
    });
  }, [logs, searchQuery, actionCategory, deviceFilter, statusFilter]);

  // Aggregate Metrics
  const totalLogCount = logs.length;
  const uniqueDevices = useMemo(() => {
    const set = new Set(logs.map((l) => `${l.device.deviceType}-${l.device.os}`));
    return set.size;
  }, [logs]);

  const uniqueLocations = useMemo(() => {
    const set = new Set(logs.map((l) => `${l.location.city}, ${l.location.country}`));
    return set.size;
  }, [logs]);

  const securityAlertsCount = useMemo(() => {
    return logs.filter((l) => l.status === 'WARNING' || l.status === 'FAILED').length;
  }, [logs]);

  // Icon helper for device type
  const renderDeviceIcon = (type: string, className = 'w-4 h-4') => {
    switch (type) {
      case 'Mobile':
        return <Smartphone className={className} />;
      case 'Tablet':
        return <Tablet className={className} />;
      case 'Laptop':
        return <Laptop className={className} />;
      default:
        return <Monitor className={className} />;
    }
  };

  // Helper for action badges
  const renderActionBadge = (action: AdminActionType, status: string) => {
    let color = 'bg-emerald-950/60 text-emerald-300 border-emerald-500/40';
    if (status === 'FAILED') color = 'bg-red-950/60 text-red-300 border-red-500/40';
    else if (status === 'WARNING') color = 'bg-amber-950/60 text-amber-300 border-amber-500/40';
    else if (action === 'CREDENTIALS_CHANGED' || action.startsWith('ACCESS_ACCOUNT_')) {
      color = 'bg-purple-950/60 text-purple-300 border-purple-500/40';
    } else if (action.startsWith('SCHOLAR_')) color = 'bg-cyan-950/60 text-cyan-300 border-cyan-500/40';

    return (
      <span className={`px-2 py-0.5 rounded-md border text-[10px] font-mono font-bold uppercase tracking-wider ${color}`}>
        {action.replace(/_/g, ' ')}
      </span>
    );
  };

  // Relative time helper
  const getRelativeTime = (isoString: string) => {
    try {
      const diffMs = Date.now() - new Date(isoString).getTime();
      const sec = Math.floor(diffMs / 1000);
      if (sec < 60) return 'Just now';
      const min = Math.floor(sec / 60);
      if (min < 60) return `${min}m ago`;
      const hrs = Math.floor(min / 60);
      if (hrs < 24) return `${hrs}h ago`;
      const days = Math.floor(hrs / 24);
      return `${days}d ago`;
    } catch {
      return '';
    }
  };

  return (
    <div className="space-y-6 font-sans">
      {/* Header Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 p-4 rounded-3xl bg-neutral-900 border border-neutral-800">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white font-mono uppercase tracking-wide flex items-center gap-2">
                Administrator Audit Logs &amp; Access Details
              </h2>
              <p className="text-xs text-neutral-400 font-mono">
                Immutable security logs with exact timestamps, client device signatures &amp; geolocation tracking
              </p>
            </div>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2 flex-wrap">
          {(isMasterAdmin || isViewOnly) && (
            <button
              type="button"
              onClick={() => setShowExportedShiftsModal(true)}
              className="px-3.5 py-1.5 rounded-xl bg-purple-600/20 hover:bg-purple-600 text-purple-200 hover:text-white border border-purple-500/40 text-xs font-mono font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow-sm"
              title="View cumulative total of exported DTRs from the start and full DTR export ledger"
            >
              <Layers className="w-3.5 h-3.5 text-purple-400" />
              <span>Total Exported DTR:</span>
              <span className="px-1.5 py-0.5 rounded bg-purple-950/80 border border-purple-400/40 text-white tabular-nums">
                {totalExportedShifts.toLocaleString()}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="px-3 py-1.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-mono font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
            title="Reload live admin logs from Cloud Firestore"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-emerald-400' : 'text-neutral-400'}`} />
            <span>Refresh</span>
          </button>

          {!isViewOnly && (
            <>
              <button
                type="button"
                onClick={() => adminLogService.exportCSV()}
                disabled={logs.length === 0}
                className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-mono font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow-sm disabled:opacity-50"
                title="Download full admin audit trail as CSV spreadsheet"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>

              <button
                type="button"
                onClick={() => window.print()}
                className="px-3 py-1.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-mono font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                title="Print audit trail"
              >
                <Printer className="w-3.5 h-3.5 text-neutral-400" />
                <span>Print View</span>
              </button>

              <button
                type="button"
                onClick={() => setShowClearConfirm(true)}
                className="p-1.5 rounded-xl bg-neutral-800 hover:bg-red-950/60 hover:text-red-400 text-neutral-400 transition-colors cursor-pointer"
                title="Clear audit log history"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* KPI Metrics Strip with Running Neon Light Beam */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-[var(--zoom-section-gap)]">
        <RunningNeonCard
          variant="emerald"
          innerClassName="p-4 flex flex-col justify-between"
        >
          <div className="flex items-center justify-between text-neutral-400 text-xs font-mono">
            <span>Total Admin Events</span>
            <Clock className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="mt-2">
            <span className="text-2xl font-bold font-mono text-emerald-300 tabular-nums">
              {totalLogCount}
            </span>
            <div className="text-[11px] font-mono text-neutral-400 mt-0.5">
              Synced across cloud nodes
            </div>
          </div>
        </RunningNeonCard>

        <RunningNeonCard
          variant="cyan"
          innerClassName="p-4 flex flex-col justify-between"
        >
          <div className="flex items-center justify-between text-neutral-400 text-xs font-mono">
            <span>Client Devices Identified</span>
            <Laptop className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="mt-2">
            <span className="text-2xl font-bold font-mono text-cyan-300 tabular-nums">
              {uniqueDevices} Devices
            </span>
            <div className="text-[11px] font-mono text-neutral-400 mt-0.5">
              Hardware &amp; OS signatures
            </div>
          </div>
        </RunningNeonCard>

        <RunningNeonCard
          variant="purple"
          innerClassName="p-4 flex flex-col justify-between"
        >
          <div className="flex items-center justify-between text-neutral-400 text-xs font-mono">
            <span>Access Geolocations</span>
            <MapPin className="w-4 h-4 text-purple-400" />
          </div>
          <div className="mt-2">
            <span className="text-2xl font-bold font-mono text-purple-300 tabular-nums">
              {uniqueLocations} Regions
            </span>
            <div className="text-[11px] font-mono text-neutral-400 mt-0.5">
              IP &amp; timezone verified
            </div>
          </div>
        </RunningNeonCard>

        <RunningNeonCard
          variant="amber"
          innerClassName="p-4 flex flex-col justify-between"
        >
          <div className="flex items-center justify-between text-neutral-400 text-xs font-mono">
            <span>Security Alerts / Warnings</span>
            <ShieldAlert className="w-4 h-4 text-amber-400" />
          </div>
          <div className="mt-2">
            <span className="text-2xl font-bold font-mono text-amber-300 tabular-nums">
              {securityAlertsCount}
            </span>
            <div className="text-[11px] font-mono text-neutral-400 mt-0.5">
              {securityAlertsCount === 0 ? 'Zero security alerts' : 'Requires review'}
            </div>
          </div>
        </RunningNeonCard>
      </div>

      {/* "My Current Device & Location" Live Inspector Card with Running Neon Light Beam */}
      <RunningNeonCard
        variant="indigo"
        roundedClassName="rounded-3xl"
        innerRoundedClassName="rounded-[22px]"
        innerClassName="p-4 bg-neutral-900/95"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2">
            <span className="p-1 rounded-lg bg-indigo-500/10 text-indigo-400">
              <Cpu className="w-4 h-4" />
            </span>
            <span className="text-xs font-mono font-bold uppercase tracking-wider text-white">
              Active Station Environment &amp; Geolocation Telemetry
            </span>
          </div>

          {!isViewOnly && (
            <button
              type="button"
              onClick={handleRequestGps}
              disabled={isRequestingGps}
              className="px-3 py-1 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 text-xs font-mono flex items-center gap-1.5 transition-colors cursor-pointer self-start md:self-auto"
            >
              <Navigation className={`w-3.5 h-3.5 ${isRequestingGps ? 'animate-spin text-emerald-400' : 'text-emerald-400'}`} />
              <span>{isRequestingGps ? 'Locating...' : 'Verify GPS Coordinates'}</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs font-mono">
          {/* Device Hardware & OS */}
          <div className="p-3 rounded-2xl bg-neutral-950 border border-neutral-850 flex items-start gap-2.5">
            <div className="p-2 rounded-xl bg-neutral-900 text-cyan-400 shrink-0">
              {renderDeviceIcon(currentDevice.deviceType, 'w-4 h-4')}
            </div>
            <div className="min-w-0">
              <span className="text-[10px] text-neutral-500 uppercase block">Device &amp; OS</span>
              <span className="text-white font-bold block truncate">{currentDevice.deviceModel}</span>
              <span className="text-neutral-400 text-[11px] block truncate">{currentDevice.os}</span>
            </div>
          </div>

          {/* Browser & Screen */}
          <div className="p-3 rounded-2xl bg-neutral-950 border border-neutral-850 flex items-start gap-2.5">
            <div className="p-2 rounded-xl bg-neutral-900 text-emerald-400 shrink-0">
              <Globe className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <span className="text-[10px] text-neutral-500 uppercase block">Client Browser</span>
              <span className="text-white font-bold block truncate">{currentDevice.browser}</span>
              <span className="text-neutral-400 text-[11px] block truncate">Res: {currentDevice.screenResolution}</span>
            </div>
          </div>

          {/* Location & Region */}
          <div className="p-3 rounded-2xl bg-neutral-950 border border-neutral-850 flex items-start gap-2.5">
            <div className="p-2 rounded-xl bg-neutral-900 text-purple-400 shrink-0">
              <MapPin className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <span className="text-[10px] text-neutral-500 uppercase block">Station Location</span>
              <span className="text-white font-bold block truncate">
                {currentLocation ? `${currentLocation.city}, ${currentLocation.countryCode}` : 'Resolving City...'}
              </span>
              <span className="text-neutral-400 text-[11px] block truncate">
                {currentLocation ? currentLocation.region : 'Metro Manila'}
              </span>
            </div>
          </div>

          {/* Network & Timezone */}
          <div className="p-3 rounded-2xl bg-neutral-950 border border-neutral-850 flex items-start gap-2.5">
            <div className="p-2 rounded-xl bg-neutral-900 text-amber-400 shrink-0">
              <Wifi className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <span className="text-[10px] text-neutral-500 uppercase block">Network &amp; Timezone</span>
              <span className="text-white font-bold block truncate">
                {currentLocation?.ip ? currentLocation.ip : 'Local Campus Subnet'}
              </span>
              <span className="text-neutral-400 text-[11px] block truncate">
                {currentLocation ? currentLocation.timezone : 'Asia/Manila (UTC+8)'}
              </span>
            </div>
          </div>
        </div>

        {gpsNotice && (
          <div className="mt-2.5 p-2 rounded-xl bg-emerald-950/40 border border-emerald-500/30 text-emerald-300 text-xs font-mono flex items-center gap-2">
            <Navigation className="w-3.5 h-3.5 shrink-0" />
            <span>{gpsNotice}</span>
          </div>
        )}
      </RunningNeonCard>

      {/* Filter and Search Bar */}
      <div className="p-4 rounded-3xl bg-neutral-900 border border-neutral-800 space-y-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          {/* Search box */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search logs by admin user, IP, action, device, or location..."
              className="w-full bg-neutral-950 border border-neutral-800 rounded-xl pl-9 pr-4 py-2 text-xs font-mono text-neutral-100 placeholder-neutral-500 focus:outline-none focus:border-emerald-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Action category pills */}
          <div className="flex items-center gap-1 overflow-x-auto text-xs font-mono p-1 rounded-xl bg-neutral-950 border border-neutral-800">
            {(
              [
                { id: 'all', label: 'All Actions' },
                { id: 'auth', label: 'Logins' },
                { id: 'credentials', label: 'Credentials' },
                { id: 'scholar', label: 'Scholars' },
                { id: 'settings', label: 'Settings' },
              ] as const
            ).map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActionCategory(cat.id)}
                className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                  actionCategory === cat.id
                    ? 'bg-emerald-600 text-white font-semibold'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>

        {/* Secondary filters: Device Type & Status */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-neutral-800/60 text-xs font-mono">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-neutral-500 flex items-center gap-1 text-[11px]">
              <SlidersHorizontal className="w-3 h-3" />
              Device:
            </span>
            {(['all', 'Desktop', 'Laptop', 'Mobile', 'Tablet'] as const).map((dev) => (
              <button
                key={dev}
                type="button"
                onClick={() => setDeviceFilter(dev)}
                className={`px-2 py-0.5 rounded-lg border text-[11px] transition-colors cursor-pointer ${
                  deviceFilter === dev
                    ? 'bg-neutral-800 text-white border-neutral-700 font-semibold'
                    : 'text-neutral-400 border-transparent hover:text-neutral-200'
                }`}
              >
                {dev === 'all' ? 'All Devices' : dev}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <span className="text-neutral-500 text-[11px]">Status:</span>
            {(['all', 'SUCCESS', 'WARNING', 'FAILED'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2 py-0.5 rounded-lg border text-[11px] transition-colors cursor-pointer ${
                  statusFilter === st
                    ? 'bg-neutral-800 text-white border-neutral-700 font-semibold'
                    : 'text-neutral-400 border-transparent hover:text-neutral-200'
                }`}
              >
                {st === 'all' ? 'All' : st}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Itemized Audit Trail Table */}
      <div className="rounded-3xl bg-neutral-900 border border-neutral-800 overflow-hidden shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-neutral-800 bg-neutral-950/80 font-mono text-neutral-400 uppercase tracking-wider">
                <th className="py-3 px-4">Timestamp</th>
                <th className="py-3 px-4">Admin Account</th>
                <th className="py-3 px-4">Action / Event</th>
                <th className="py-3 px-4">Device Specifications</th>
                <th className="py-3 px-4">Geographic Location</th>
                <th className="py-3 px-4">IP &amp; Timezone</th>
                <th className="py-3 px-4 text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-800/60 font-sans">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-14 text-center text-neutral-500 font-mono text-xs">
                    No admin audit logs matching current filter parameters.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => {
                  const relTime = getRelativeTime(log.timestamp);
                  return (
                    <tr
                      key={log.id}
                      onClick={() => setSelectedLog(log)}
                      className="hover:bg-neutral-800/40 transition-colors cursor-pointer group"
                    >
                      {/* Timestamp */}
                      <td className="py-3 px-4 font-mono whitespace-nowrap">
                        <div className="text-neutral-200 font-bold">{log.formattedDate}</div>
                        <div className="text-neutral-400 text-[11px] flex items-center gap-1.5 mt-0.5">
                          <span>{log.formattedTime}</span>
                          {relTime && <span className="text-neutral-500">({relTime})</span>}
                        </div>
                      </td>

                      {/* Admin Account */}
                      <td className="py-3 px-4 font-mono whitespace-nowrap">
                        <div className="flex items-center gap-1.5 font-bold text-white">
                          <KeyRound className="w-3.5 h-3.5 text-emerald-400" />
                          <span>{log.adminUsername}</span>
                        </div>
                        <div className="text-[10px] text-neutral-500 mt-0.5">
                          {log.adminUsername === currentAdminUsername ? 'Active Session' : 'Admin Authority'}
                        </div>
                      </td>

                      {/* Action */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2 flex-wrap">
                          {renderActionBadge(log.action, log.status)}
                        </div>
                        <div className="font-semibold text-neutral-200 mt-1 max-w-[280px] truncate" title={log.actionTitle}>
                          {log.actionTitle}
                        </div>
                      </td>

                      {/* Device */}
                      <td className="py-3 px-4 font-mono whitespace-nowrap">
                        <div className="flex items-center gap-1.5 text-neutral-200 font-bold">
                          {renderDeviceIcon(log.device.deviceType, 'w-3.5 h-3.5 text-cyan-400 shrink-0')}
                          <span>{log.device.deviceModel || log.device.deviceType}</span>
                        </div>
                        <div className="text-neutral-400 text-[11px] mt-0.5">
                          {log.device.os} • {log.device.browser}
                        </div>
                      </td>

                      {/* Location */}
                      <td className="py-3 px-4 font-mono whitespace-nowrap">
                        <div className="flex items-center gap-1.5 text-neutral-200 font-semibold">
                          <MapPin className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                          <span>{log.location.city}, {log.location.countryCode}</span>
                        </div>
                        <div className="text-neutral-400 text-[11px] mt-0.5 truncate max-w-[180px]">
                          {log.location.region || log.location.country}
                        </div>
                      </td>

                      {/* IP & Timezone */}
                      <td className="py-3 px-4 font-mono whitespace-nowrap">
                        <div className="text-neutral-300 font-bold">{log.location.ip || 'Local Network'}</div>
                        <div className="text-neutral-500 text-[10px] mt-0.5 truncate max-w-[170px]" title={log.location.timezone}>
                          {log.location.timezone}
                        </div>
                      </td>

                      {/* Inspect Action */}
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedLog(log);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white font-mono text-[11px] inline-flex items-center gap-1 transition-colors cursor-pointer"
                        >
                          <Eye className="w-3 h-3 text-emerald-400" />
                          <span>Inspect</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Footer info */}
        <div className="p-4 border-t border-neutral-800 bg-neutral-950/70 flex items-center justify-between text-xs font-mono text-neutral-400">
          <span>Showing {filteredLogs.length} of {logs.length} logged events</span>
          <span className="text-emerald-400 font-semibold">Audit Integrity: Synced with Cloud</span>
        </div>
      </div>

      {/* Log Inspection Drawer / Modal */}
      {selectedLog && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150">
          <div className="bg-neutral-900 neon-border-purple rounded-3xl w-full max-w-2xl max-h-[92dvh] overflow-hidden shadow-2xl flex flex-col font-mono text-xs">
            {/* Header */}
            <div className="p-5 sm:p-6 border-b border-neutral-800 flex items-center justify-between bg-neutral-950/70 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider truncate">
                    Administrative Log Inspection
                  </h3>
                  <span className="text-neutral-400 text-[11px] truncate block">ID: {selectedLog.id}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="p-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-400 hover:text-white transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 sm:p-6 space-y-5 flex-1 min-h-0 overflow-y-auto">
              {/* Event Overview Banner */}
              <div className="p-4 rounded-2xl bg-neutral-950 border border-neutral-800 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-neutral-400 uppercase">Action Summary</span>
                  {renderActionBadge(selectedLog.action, selectedLog.status)}
                </div>
                <div className="text-sm font-bold text-white">{selectedLog.actionTitle}</div>
                <p className="text-neutral-300 font-sans text-xs leading-relaxed">{selectedLog.actionDetails}</p>
              </div>

              {/* Timestamp & Account */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-2xl bg-neutral-950 border border-neutral-850">
                  <span className="text-[10px] text-neutral-500 uppercase block mb-1">Time of Execution</span>
                  <div className="text-neutral-200 font-bold">{selectedLog.formattedDate}</div>
                  <div className="text-emerald-400">{selectedLog.formattedTime}</div>
                  <div className="text-neutral-500 text-[10px] mt-1">ISO: {selectedLog.timestamp}</div>
                </div>

                <div className="p-3.5 rounded-2xl bg-neutral-950 border border-neutral-850">
                  <span className="text-[10px] text-neutral-500 uppercase block mb-1">Authenticated Admin</span>
                  <div className="text-white font-bold text-sm flex items-center gap-1.5">
                    <KeyRound className="w-4 h-4 text-emerald-400" />
                    <span>{selectedLog.adminUsername}</span>
                  </div>
                  <div className="text-neutral-400 text-[11px] mt-1">Status: {selectedLog.status}</div>
                </div>
              </div>

              {/* Hardware & Device Specifications */}
              <div className="p-4 rounded-2xl bg-neutral-950 border border-neutral-800 space-y-3">
                <div className="flex items-center gap-2 text-cyan-400 font-bold text-xs uppercase">
                  {renderDeviceIcon(selectedLog.device.deviceType, 'w-4 h-4')}
                  <span>Hardware &amp; Client Device Signature</span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-[11px]">
                  <div>
                    <span className="text-neutral-500 block">Form Factor:</span>
                    <span className="text-neutral-200 font-semibold">{selectedLog.device.deviceType}</span>
                  </div>
                  <div>
                    <span className="text-neutral-500 block">Operating System:</span>
                    <span className="text-neutral-200 font-semibold">{selectedLog.device.os}</span>
                  </div>
                  <div>
                    <span className="text-neutral-500 block">Browser Client:</span>
                    <span className="text-neutral-200 font-semibold">{selectedLog.device.browser}</span>
                  </div>
                  <div>
                    <span className="text-neutral-500 block">Screen Resolution:</span>
                    <span className="text-neutral-200 font-semibold">{selectedLog.device.screenResolution}</span>
                  </div>
                  <div>
                    <span className="text-neutral-500 block">Touch Device:</span>
                    <span className="text-neutral-200 font-semibold">{selectedLog.device.isTouchDevice ? 'Yes' : 'No'}</span>
                  </div>
                  <div>
                    <span className="text-neutral-500 block">Platform Architecture:</span>
                    <span className="text-neutral-200 font-semibold">{selectedLog.device.platform || 'Standard'}</span>
                  </div>
                </div>

                <div className="pt-2 border-t border-neutral-850">
                  <span className="text-[10px] text-neutral-500 block mb-1">Raw User Agent:</span>
                  <div className="p-2 rounded-xl bg-neutral-900 border border-neutral-850 text-neutral-400 text-[10px] break-all select-all">
                    {selectedLog.device.userAgent}
                  </div>
                </div>
              </div>

              {/* Geolocation & Network Fingerprint */}
              <div className="p-4 rounded-2xl bg-neutral-950 border border-neutral-800 space-y-3">
                <div className="flex items-center gap-2 text-purple-400 font-bold text-xs uppercase">
                  <MapPin className="w-4 h-4" />
                  <span>Geolocation &amp; Network Provider</span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-[11px]">
                  <div>
                    <span className="text-neutral-500 block">City / Municipality:</span>
                    <span className="text-neutral-200 font-semibold">{selectedLog.location.city}</span>
                  </div>
                  <div>
                    <span className="text-neutral-500 block">Region / State:</span>
                    <span className="text-neutral-200 font-semibold">{selectedLog.location.region}</span>
                  </div>
                  <div>
                    <span className="text-neutral-500 block">Country:</span>
                    <span className="text-neutral-200 font-semibold">{selectedLog.location.country} ({selectedLog.location.countryCode})</span>
                  </div>
                  <div>
                    <span className="text-neutral-500 block">IP Address:</span>
                    <span className="text-neutral-200 font-semibold">{selectedLog.location.ip || 'Local Network'}</span>
                  </div>
                  <div>
                    <span className="text-neutral-500 block">Network ISP:</span>
                    <span className="text-neutral-200 font-semibold truncate block" title={selectedLog.location.isp}>
                      {selectedLog.location.isp || 'Institutional Campus LAN'}
                    </span>
                  </div>
                  <div>
                    <span className="text-neutral-500 block">Location Source:</span>
                    <span className="text-neutral-200 font-semibold">{selectedLog.location.locationSource}</span>
                  </div>
                </div>

                <div className="pt-2 border-t border-neutral-850 flex items-center justify-between text-[11px]">
                  <span className="text-neutral-500">Configured Timezone:</span>
                  <span className="text-neutral-200 font-bold">{selectedLog.location.timezone}</span>
                </div>

                {selectedLog.location.latitude && selectedLog.location.longitude && (
                  <div className="p-2.5 rounded-xl bg-purple-950/30 border border-purple-500/20 text-purple-300 text-[11px] flex items-center justify-between">
                    <span>GPS Coordinates:</span>
                    <span className="font-bold">
                      {selectedLog.location.latitude}°, {selectedLog.location.longitude}°
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Footer */}
            <div className="p-4 border-t border-neutral-800 bg-neutral-950/70 flex items-center justify-end shrink-0">
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="px-4 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-white font-semibold transition-colors cursor-pointer"
              >
                Close Inspector
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clear Logs Confirmation Modal */}
      {!isViewOnly && showClearConfirm && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="bg-neutral-900 neon-border-amber rounded-3xl p-5 sm:p-6 max-w-md w-full max-h-[92dvh] overflow-y-auto shadow-2xl font-mono text-xs space-y-4">
            <div className="w-10 h-10 rounded-2xl bg-red-500/10 border border-red-500/30 text-red-400 flex items-center justify-center">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                Clear Admin Audit Logs?
              </h3>
              <p className="text-neutral-400 font-sans text-xs mt-1">
                This will remove the current administrative audit logs from Cloud Firestore and local storage. New logs will continue to be recorded automatically.
              </p>
            </div>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowClearConfirm(false)}
                className="px-4 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  await adminLogService.clearAllLogs();
                  setShowClearConfirm(false);
                }}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white font-semibold transition-colors cursor-pointer"
              >
                Confirm Clear
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cumulative Exported Shifts Ledger Modal */}
      {(isMasterAdmin || isViewOnly) && showExportedShiftsModal && (
        <ExportedShiftsModal onClose={() => setShowExportedShiftsModal(false)} />
      )}
    </div>
  );
};

import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeCameraScanConfig } from 'html5-qrcode';
import {
  Camera,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Upload,
  Keyboard,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Volume2,
  VolumeX,
  FlipHorizontal,
  User,
  Database,
  Activity,
  Clock,
  Zap,
  Check,
} from 'lucide-react';
import { RunningNeonCard } from './RunningNeonCard';
import { audioService } from '../services/audioService';
import {
  attendanceService,
  formatDateDisplay,
  formatTimeDisplay,
  OFFICIAL_DUTY_START_MINUTES,
  parseTimeToMinutes,
} from '../services/attendanceService';
import { rosterService } from '../services/rosterService';
import { settingsService } from '../services/settingsService';
import { maskStudentId } from '../utils/privacyHelper';
import { AttendanceLog, ScanResult, Scholar } from '../types';

interface ScannerStationProps {
  onOpenAdmin: () => void;
}

export const ScannerStation: React.FC<ScannerStationProps> = ({ onOpenAdmin }) => {
  // Live Clock
  const [currentTime, setCurrentTime] = useState(new Date());

  // Dynamic Station & Organization Branding
  const [orgConfig, setOrgConfig] = useState(() => settingsService.getOrgConfig());

  useEffect(() => {
    const unsub = settingsService.subscribe((settings) => {
      if (settings.orgConfig) {
        setOrgConfig(settings.orgConfig);
      }
    });
    return () => unsub();
  }, []);

  // Camera state
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [availableCameras, setAvailableCameras] = useState<{ id: string; label: string }[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [isInitializing, setIsInitializing] = useState<boolean>(true);

  // Audio state
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [runningNeonEnabled, setRunningNeonEnabled] = useState<boolean>(true);

  // Scan Alert State
  const [activeAlert, setActiveAlert] = useState<ScanResult | null>(null);
  const [alertError, setAlertError] = useState<string | null>(null);
  const [countdown, setCountdown] = useState<number>(3);

  // Test Simulator Drawer
  const [showTestDrawer, setShowTestDrawer] = useState<boolean>(false);
  const [drawerTab, setDrawerTab] = useState<'simulator' | 'live-feed'>('simulator');
  const [manualCodeInput, setManualCodeInput] = useState<string>('');
  const [activeScholarsList, setActiveScholarsList] = useState<Scholar[]>([]);
  const [recentLogs, setRecentLogs] = useState<AttendanceLog[]>([]);
  const [activeOnDutyList, setActiveOnDutyList] = useState<{
    scholarId: string;
    scholarName: string;
    studentId: string;
    timeInDisplay: string;
    timestamp: string;
  }[]>([]);

  const html5QrCodeRef = useRef<Html5Qrcode | null>(null);
  const lastScannedCodeRef = useRef<string>('');
  const lastScanTimestampRef = useRef<number>(0);
  const isProcessingRef = useRef<boolean>(false);
  const handleDecodedCodeRef = useRef<(decodedText: string) => void>(() => {});
  const alertTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const countdownIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Live Clock updater
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Subscribe to real-time roster updates across all devices
  useEffect(() => {
    const unsubscribe = rosterService.subscribe((list) => {
      setActiveScholarsList(list);
    });
    return () => {
      unsubscribe();
    };
  }, []);

  // Subscribe to real-time attendance logs across all devices
  useEffect(() => {
    const unsubscribe = attendanceService.subscribe((logs) => {
      setRecentLogs(logs.slice(0, 15));
      setActiveOnDutyList(attendanceService.getScholarsCurrentlyOnDuty());
    });
    return () => {
      unsubscribe();
    };
  }, []);

  // Listen for hidden keyboard shortcut (Ctrl + Shift + A or Cmd + Shift + A)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'A' || e.key === 'a')) {
        e.preventDefault();
        onOpenAdmin();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onOpenAdmin]);

  // Listen for custom scan simulation event from Admin Portal or external triggers
  useEffect(() => {
    const handleCustomScan = (e: Event) => {
      const customEvent = e as CustomEvent<string>;
      if (customEvent.detail) {
        handleDecodedCodeRef.current(customEvent.detail);
      }
    };
    window.addEventListener('osc-scan-trigger', handleCustomScan);
    return () => window.removeEventListener('osc-scan-trigger', handleCustomScan);
  }, []);

  const dismissAlert = () => {
    setActiveAlert(null);
    setAlertError(null);
    isProcessingRef.current = false;
    lastScanTimestampRef.current = 0;
    if (alertTimeoutRef.current) {
      clearTimeout(alertTimeoutRef.current);
      alertTimeoutRef.current = null;
    }
    if (countdownIntervalRef.current) {
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
  };

  // Central Scan Processing Logic
  const handleDecodedCode = async (decodedText: string) => {
    if (!decodedText || !decodedText.trim()) return;
    const now = Date.now();
    const trimmedCode = decodedText.trim();

    // Debounce: prevent same code multiple rapid triggers within 2.8 seconds
    if (
      isProcessingRef.current ||
      (trimmedCode === lastScannedCodeRef.current && now - lastScanTimestampRef.current < 2800) ||
      now - lastScanTimestampRef.current < 1200
    ) {
      return;
    }

    lastScannedCodeRef.current = trimmedCode;
    lastScanTimestampRef.current = now;
    isProcessingRef.current = true;

    try {
      const result = await attendanceService.processScan(trimmedCode, 'QR_SCAN');

      if (result.success && result.scholar) {
        if (soundEnabled) {
          if (result.action === 'TIME IN') {
            audioService.playTimeInChime();
          } else {
            audioService.playTimeOutChime();
          }
        }

        setAlertError(null);
        setActiveAlert(result);
        setCountdown(3);

        if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
        countdownIntervalRef.current = setInterval(() => {
          setCountdown((prev) => {
            if (prev <= 1) {
              if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
              return 0;
            }
            return prev - 1;
          });
        }, 1000);

        if (alertTimeoutRef.current) clearTimeout(alertTimeoutRef.current);
        alertTimeoutRef.current = setTimeout(() => {
          dismissAlert();
        }, 2800);
      } else {
        if (soundEnabled) {
          audioService.playErrorTone();
        }

        setActiveAlert(null);
        setAlertError(result.errorMessage || 'Invalid Scholar QR Code');
        setCountdown(3);

        if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
        countdownIntervalRef.current = setInterval(() => {
          setCountdown((prev) => {
            if (prev <= 1) {
              if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
              return 0;
            }
            return prev - 1;
          });
        }, 1000);

        if (alertTimeoutRef.current) clearTimeout(alertTimeoutRef.current);
        alertTimeoutRef.current = setTimeout(() => {
          dismissAlert();
        }, 3000);
      }
    } catch (err) {
      console.error('Error during duty scan:', err);
      if (soundEnabled) audioService.playErrorTone();
      isProcessingRef.current = false;
      setActiveAlert(null);
      setAlertError('System notice: Unable to process QR scan. Please try scanning again.');
      setCountdown(3);
      if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = setInterval(() => {
        setCountdown((prev) => {
          if (prev <= 1) {
            if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
      if (alertTimeoutRef.current) clearTimeout(alertTimeoutRef.current);
      alertTimeoutRef.current = setTimeout(() => {
        dismissAlert();
      }, 3000);
    }
  };

  handleDecodedCodeRef.current = handleDecodedCode;

  // Start Camera
  const startCamera = async (cameraIdToUse?: string, newFacingMode?: 'environment' | 'user') => {
    try {
      setIsInitializing(true);
      setCameraError(null);

      // Clean up existing instance if scanning
      if (html5QrCodeRef.current) {
        try {
          if (html5QrCodeRef.current.isScanning) {
            await html5QrCodeRef.current.stop();
          }
          await html5QrCodeRef.current.clear();
        } catch {
          // ignore cleanup issues
        }
      }

      const qrCode = new Html5Qrcode('qr-reader-kiosk');
      html5QrCodeRef.current = qrCode;

      const config: Html5QrcodeCameraScanConfig = {
        fps: 15,
        qrbox: (viewfinderWidth: number, viewfinderHeight: number) => {
          const minEdge = Math.min(viewfinderWidth, viewfinderHeight);
          const size = Math.floor(minEdge * 0.72);
          return {
            width: Math.max(160, Math.min(300, size)),
            height: Math.max(160, Math.min(300, size)),
          };
        },
        aspectRatio: 1.0,
      };

      const mode = newFacingMode || facingMode;

      // Determine camera target: specific device ID or facing mode
      let cameraConfig: string | MediaTrackConstraints = cameraIdToUse || selectedCameraId;
      if (!cameraConfig) {
        cameraConfig = { facingMode: mode };
      }

      await qrCode.start(
        cameraConfig,
        config,
        (decodedText) => {
          handleDecodedCodeRef.current(decodedText);
        },
        () => {
          // Scan frame without QR - normal
        }
      );

      setCameraActive(true);
      setIsInitializing(false);

      // After camera successfully started, safely enumerate cameras
      try {
        const devices = await Html5Qrcode.getCameras();
        if (devices && devices.length > 0) {
          setAvailableCameras(
            devices.map((d, index) => ({
              id: d.id,
              label: d.label || `Camera ${index + 1}`,
            }))
          );
        }
      } catch {
        // Enumerate fallback
      }
    } catch (err: unknown) {
      console.warn('Camera initialization notice:', err);
      const errMsg = err instanceof Error ? err.message : 'Unable to access camera on this station.';
      setCameraError(errMsg);
      setCameraActive(false);
      setIsInitializing(false);
    }
  };

  // Stop Camera
  const stopCamera = async () => {
    if (html5QrCodeRef.current && html5QrCodeRef.current.isScanning) {
      try {
        await html5QrCodeRef.current.stop();
      } catch (e) {
        console.error('Error stopping camera', e);
      }
    }
    setCameraActive(false);
  };

  useEffect(() => {
    startCamera();
    return () => {
      stopCamera();
      if (alertTimeoutRef.current) clearTimeout(alertTimeoutRef.current);
      if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
    };
  }, []);

  const handleCameraChange = async (e: React.ChangeEvent<HTMLSelectElement>) => {
    const newId = e.target.value;
    setSelectedCameraId(newId);
    await startCamera(newId);
  };

  const handleToggleFacingMode = async () => {
    const nextMode = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextMode);
    setSelectedCameraId('');
    await startCamera(undefined, nextMode);
  };

  // File Upload Scan (Alternative)
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const html5QrCode = new Html5Qrcode('qr-file-reader-temp');
    try {
      const decoded = await html5QrCode.scanFile(file, true);
      handleDecodedCodeRef.current(decoded);
    } catch {
      if (soundEnabled) audioService.playErrorTone();
      setAlertError('No readable QR code found in uploaded image. Please ensure code is clear and in focus.');
      setCountdown(3);
      if (alertTimeoutRef.current) clearTimeout(alertTimeoutRef.current);
      alertTimeoutRef.current = setTimeout(() => dismissAlert(), 3200);
    } finally {
      try {
        await html5QrCode.clear();
      } catch {
        // ignore clear notice
      }
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // Manual code submission
  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCodeInput.trim()) return;
    handleDecodedCode(manualCodeInput.trim());
    setManualCodeInput('');
  };

  return (
    <div className="relative w-full min-h-[100dvh] overflow-x-hidden overflow-y-auto bg-neutral-950 text-neutral-100 flex flex-col select-none font-sans">
      {/* Hidden file input for file scan */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileUpload}
        className="hidden"
      />
      <div id="qr-file-reader-temp" className="hidden" />

      {/* TOP HEADER: Aligned zoom-container metadata */}
      <header className="z-10 w-full border-b border-neutral-800/80 bg-neutral-950/90 backdrop-blur-md">
        <div className="zoom-container py-3 sm:py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
            <div className="min-w-0">
              <h1 className="text-xs sm:text-sm font-semibold tracking-wider text-neutral-200 uppercase font-mono truncate">
                {orgConfig.dutyStationTitle || `${orgConfig.officeCode} Duty Attendance Monitoring`}
              </h1>
              <p className="text-[11px] sm:text-xs text-neutral-500 font-mono truncate">
                Station 01 • {orgConfig.officeName}
              </p>
            </div>
          </div>

          {/* Central Cloud Database Shared System Indicator */}
          <div className="hidden md:flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-neutral-900 border border-neutral-800 text-xs font-mono text-neutral-300 shrink-0">
            <Database className="w-3.5 h-3.5 text-emerald-400" />
            <span className="text-emerald-400 font-semibold">Central Database:</span>
            <span>Live Synced</span>
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-[10px] text-neutral-400 bg-neutral-950 px-2 py-0.5 rounded-full border border-neutral-800 tabular-nums">
              {activeOnDutyList.length} Active on Duty
            </span>
          </div>

          {/* Live Clock */}
          <div className="text-right shrink-0 ml-auto md:ml-0">
            <div className="text-lg sm:text-2xl font-bold font-mono tracking-tight text-neutral-100 tabular-nums">
              {formatTimeDisplay(currentTime)}
            </div>
            <div className="text-[11px] sm:text-xs text-neutral-400 font-mono tracking-wide">
              {formatDateDisplay(currentTime)}
            </div>
          </div>
        </div>
      </header>

      {/* MAIN VIEWPORT: Zoom-Adaptive Viewfinder */}
      <main className="relative flex-1 flex flex-col items-center justify-center px-[var(--zoom-gutter-x)] py-[var(--zoom-gutter-y)]">
        {/* Camera Video Container with Running Neon Light Beam */}
        <div
          className="relative max-w-full aspect-square shrink-0"
          style={{
            width: 'var(--scanner-frame-size)',
            height: 'var(--scanner-frame-size)',
          }}
        >
          <RunningNeonCard
            variant="emerald"
            enabled={runningNeonEnabled}
            roundedClassName="rounded-3xl"
            innerRoundedClassName="rounded-[22px]"
            borderThickness="2px"
            className="w-full h-full shadow-2xl"
            innerClassName="w-full h-full flex items-center justify-center bg-neutral-900/60"
          >
            {/* HTML5 QR Code Mount Target */}
            <div
              id="qr-reader-kiosk"
              className="w-full h-full [&_video]:w-full [&_video]:h-full [&_video]:object-cover"
            />

            {/* Scanner Overlay Graphics: Proportionally Scaling Targeting Brackets & Laser */}
            <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center p-4 sm:p-8">
              <div className="relative w-[68%] h-[68%] border-2 border-dashed border-emerald-500/30 rounded-2xl flex items-center justify-center transition-all duration-300">
                {/* Corner brackets */}
                <div className="absolute -top-1 -left-1 w-6 h-6 sm:w-8 sm:h-8 border-t-4 border-l-4 border-emerald-400 rounded-tl-lg" />
                <div className="absolute -top-1 -right-1 w-6 h-6 sm:w-8 sm:h-8 border-t-4 border-r-4 border-emerald-400 rounded-tr-lg" />
                <div className="absolute -bottom-1 -left-1 w-6 h-6 sm:w-8 sm:h-8 border-b-4 border-l-4 border-emerald-400 rounded-bl-lg" />
                <div className="absolute -bottom-1 -right-1 w-6 h-6 sm:w-8 sm:h-8 border-b-4 border-r-4 border-emerald-400 rounded-br-lg" />

                {/* Animated Laser Bar */}
                <div
                  className="absolute left-3 right-3 h-0.5 bg-gradient-to-r from-transparent via-emerald-400 to-transparent shadow-[0_0_12px_rgba(52,211,153,0.8)] animate-pulse"
                  style={{
                    animation: 'scannerLaser 2.2s ease-in-out infinite alternate',
                  }}
                />

                <div className="text-center px-3 py-1.5 sm:px-4 sm:py-2 rounded-lg bg-neutral-950/80 border border-neutral-800 text-[11px] sm:text-xs font-mono text-neutral-300 tracking-wider max-w-[90%]">
                  Position Duty QR Code within Frame
                </div>
              </div>
            </div>

          {/* Camera Error / Fallback State */}
          {(!cameraActive || cameraError) && !isInitializing && (
            <div className="absolute inset-0 bg-neutral-950/90 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center z-10">
              <Camera className="w-12 h-12 text-neutral-500 mb-3" />
              <h3 className="text-base font-semibold text-neutral-200 mb-1">
                Camera Feed Unavailable
              </h3>
              <p className="text-xs text-neutral-400 max-w-sm mb-4">
                {cameraError || 'Camera permissions are restricted or no video capture device was detected.'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => startCamera()}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold tracking-wide transition-colors flex items-center gap-2 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Retry Camera
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-4 py-2 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-semibold tracking-wide transition-colors flex items-center gap-2 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Scan QR from Image
                </button>
                <button
                  type="button"
                  onClick={() => setShowTestDrawer(true)}
                  className="px-4 py-2 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-emerald-400 text-xs font-semibold tracking-wide transition-colors flex items-center gap-2 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Quick Duty Logger
                </button>
              </div>
            </div>
          )}

          {isInitializing && (
            <div className="absolute inset-0 bg-neutral-950/80 flex items-center justify-center z-10">
              <div className="flex items-center gap-3 text-neutral-300 text-sm font-mono">
                <RefreshCw className="w-4 h-4 animate-spin text-emerald-400" />
                Initializing Station Scanner...
              </div>
            </div>
          )}
        </RunningNeonCard>
        </div>

        {/* Viewfinder Bottom Controls */}
        <div className="mt-4 flex items-center gap-2.5 sm:gap-3 z-10 flex-wrap justify-center max-w-full">
          {availableCameras.length > 1 && (
            <select
              value={selectedCameraId}
              onChange={handleCameraChange}
              className="bg-neutral-900 border border-neutral-800 text-neutral-300 text-xs rounded-lg px-3 py-1.5 focus:outline-none focus:border-emerald-500 font-mono max-w-[220px]"
            >
              <option value="">Default Camera</option>
              {availableCameras.map((cam) => (
                <option key={cam.id} value={cam.id}>
                  {cam.label}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={handleToggleFacingMode}
            title="Flip Front / Rear Camera"
            className="p-2 rounded-lg bg-neutral-900/90 border border-neutral-800 hover:border-neutral-700 text-neutral-400 hover:text-neutral-200 transition-colors cursor-pointer shrink-0"
          >
            <FlipHorizontal className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setSoundEnabled(!soundEnabled)}
            title={soundEnabled ? 'Mute audio chime' : 'Enable audio chime'}
            className="p-2 rounded-lg bg-neutral-900/90 border border-neutral-800 hover:border-neutral-700 text-neutral-400 hover:text-neutral-200 transition-colors cursor-pointer shrink-0"
          >
            {soundEnabled ? <Volume2 className="w-4 h-4 text-emerald-400" /> : <VolumeX className="w-4 h-4 text-neutral-500" />}
          </button>

          {/* Running Neon Light Beam Toggle */}
          <button
            type="button"
            onClick={() => setRunningNeonEnabled(!runningNeonEnabled)}
            title={runningNeonEnabled ? 'Disable perimeter running neon light beam' : 'Enable perimeter running neon light beam'}
            className={`px-2.5 py-1.5 rounded-lg border text-xs font-mono transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              runningNeonEnabled
                ? 'bg-emerald-950/80 border-emerald-400 text-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.4)]'
                : 'bg-neutral-900/90 border-neutral-800 text-neutral-400 hover:text-neutral-200'
            }`}
          >
            <Zap className={`w-3.5 h-3.5 ${runningNeonEnabled ? 'text-emerald-400 animate-pulse' : 'text-neutral-500'}`} />
            <span>Running Neon: {runningNeonEnabled ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Scan QR Code from saved badge image"
            className="p-2 rounded-lg bg-neutral-900/90 border border-neutral-800 hover:border-neutral-700 text-neutral-400 hover:text-neutral-200 transition-colors cursor-pointer shrink-0"
          >
            <Upload className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setShowTestDrawer(!showTestDrawer)}
            title="Open Instant Duty Logger & ID Entry"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-neutral-900/90 border border-neutral-800 hover:border-neutral-700 text-neutral-400 hover:text-neutral-200 text-xs font-mono transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            <span>Instant Scan / ID</span>
          </button>
        </div>
      </main>

      {/* FOOTER BAR: Aligned zoom-container kiosk status with hidden hotspot */}
      <footer className="z-10 w-full border-t border-neutral-800/80 bg-neutral-950/90 text-xs font-mono text-neutral-500">
        <div className="zoom-container py-2.5 sm:py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <span>OSC Front Desk Kiosk</span>
            <span className="hidden sm:inline">•</span>
            <span className="hidden sm:inline">Hold QR steady in front of camera to record attendance</span>
          </div>

          {/* HIDDEN HOTSPOT ACCESS: Clicking the bottom-right status dot/indicator opens admin portal */}
          <button
            type="button"
            onClick={() => onOpenAdmin()}
            title="System Status Indicator"
            aria-label="Admin Portal Hotspot"
            className="group flex items-center gap-2 text-neutral-500 hover:text-neutral-400 transition-colors cursor-pointer focus:outline-none ml-auto sm:ml-0"
          >
            <span className="w-2 h-2 rounded-full bg-emerald-500/80 group-hover:bg-emerald-400 group-hover:ring-2 group-hover:ring-emerald-500/30 transition-all" />
            <span className="text-[11px] tracking-wide text-neutral-600 group-hover:text-neutral-400">
              Station Online
            </span>
          </button>
        </div>
      </footer>

      {/* ======================================================== */}
      {/* INSTANT FULL-SCREEN VISUAL ALERT (GREEN FOR SUCCESS)       */}
      {/* Displays: Scholar Name, Action (TIME IN/OUT), Timestamp  */}
      {/* Auto-dismisses in 2-3 seconds                            */}
      {/* ======================================================== */}
      {activeAlert && activeAlert.scholar && (
        <div
          onClick={dismissAlert}
          className={`fixed inset-0 z-50 flex flex-col items-center justify-center p-4 sm:p-6 overflow-y-auto transition-all duration-300 cursor-pointer ${
            activeAlert.action === 'TIME IN'
              ? 'bg-emerald-950/95 text-emerald-100 border-4 sm:border-8 border-emerald-500'
              : 'bg-teal-950/95 text-teal-100 border-4 sm:border-8 border-teal-500'
          }`}
          style={{ animation: 'fadeInScale 0.25s cubic-bezier(0.16, 1, 0.3, 1)' }}
        >
          {/* Top Progress countdown */}
          <div className="fixed top-4 right-4 sm:top-6 sm:right-6 flex items-center gap-2 text-xs font-mono opacity-80">
            <span>Resetting in {countdown}s</span>
            <div className="w-6 h-6 rounded-full border-2 border-white/40 border-t-white animate-spin" />
          </div>

          <div className="max-w-2xl w-full flex flex-col items-center text-center space-y-4 sm:space-y-6 my-auto py-4">
            {/* Scholar Profile Photo / Visual Icon */}
            {activeAlert.scholar.photoUrl ? (
              <div className="w-28 h-28 rounded-full overflow-hidden border-4 border-white/80 shadow-2xl shrink-0 bg-neutral-900">
                <img
                  src={activeAlert.scholar.photoUrl}
                  alt={activeAlert.scholar.name}
                  className="w-full h-full object-cover"
                />
              </div>
            ) : (
              <div className="w-24 h-24 rounded-full bg-white/10 backdrop-blur-md border border-white/20 flex items-center justify-center shadow-2xl">
                <CheckCircle2 className="w-14 h-14 text-white" />
              </div>
            )}

            {/* RECORDED STATUS & EXACT TIMINGS: TIME IN & TIME OUT */}
            <div className="space-y-3 w-full max-w-lg">
              <div className="flex items-center justify-center gap-2 flex-wrap">
                <span className="inline-block px-5 py-1.5 rounded-full text-xs md:text-sm font-bold tracking-widest font-mono uppercase bg-white/20 text-white backdrop-blur-sm border border-white/30">
                  {activeAlert.action === 'TIME IN' ? 'TIME IN RECORDED' : 'TIME OUT RECORDED'}
                </span>
              </div>
              <h2 className="text-5xl md:text-6xl font-extrabold tracking-tight text-white font-mono drop-shadow-md">
                {activeAlert.action}
              </h2>

              {/* Exact Time In & Time Out Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-4 text-left">
                {/* Time In Card */}
                <div
                  className={`p-3.5 rounded-xl border font-mono ${
                    activeAlert.action === 'TIME IN'
                      ? 'bg-emerald-900/70 border-emerald-400/70 shadow-lg ring-2 ring-emerald-400/40'
                      : 'bg-white/10 border-white/20'
                  }`}
                >
                  <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-300 flex items-center justify-between">
                    <span>TIME IN</span>
                    {activeAlert.action === 'TIME IN' && (
                      <span className="px-1.5 py-0.5 rounded text-[9px] bg-emerald-500 text-white font-bold">
                        JUST LOGGED
                      </span>
                    )}
                  </div>
                  <div className="text-xl md:text-2xl font-black text-white mt-1 tabular-nums">
                    {activeAlert.timeIn || activeAlert.timeDisplay}
                  </div>
                  <div className="text-[10px] text-white/70 mt-0.5">
                    {activeAlert.action === 'TIME IN' ? 'Clocked in at station' : 'Duty shift start time'}
                  </div>
                </div>

                {/* Time Out Card */}
                <div
                  className={`p-3.5 rounded-xl border font-mono ${
                    activeAlert.action === 'TIME OUT'
                      ? 'bg-teal-900/70 border-teal-400/70 shadow-lg ring-2 ring-teal-400/40'
                      : 'bg-white/5 border-white/10 opacity-75'
                  }`}
                >
                  <div className="text-[11px] font-bold uppercase tracking-wider text-teal-300 flex items-center justify-between">
                    <span>TIME OUT</span>
                    {activeAlert.action === 'TIME OUT' ? (
                      <span className="px-1.5 py-0.5 rounded text-[9px] bg-teal-500 text-white font-bold">
                        JUST LOGGED
                      </span>
                    ) : (
                      <span className="text-[9px] text-emerald-300 animate-pulse font-semibold">
                        ACTIVE ON DUTY
                      </span>
                    )}
                  </div>
                  <div className="text-xl md:text-2xl font-black text-white mt-1 tabular-nums">
                    {activeAlert.action === 'TIME OUT' ? (activeAlert.timeOut || activeAlert.timeDisplay) : '—'}
                  </div>
                  <div className="text-[10px] text-white/70 mt-0.5">
                    {activeAlert.action === 'TIME OUT' ? 'Clocked out at station' : 'In-progress duty session'}
                  </div>
                </div>
              </div>
            </div>

            {/* SCHOLAR NAME, ID NUMBER & PROGRAM */}
            <div className="space-y-2 pt-2 border-t border-white/20 w-full max-w-md flex flex-col items-center">
              {activeAlert.scholar.confidential && (
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-purple-500/30 border border-purple-400/50 text-purple-100 text-xs font-mono font-bold tracking-wide shadow-md">
                  <ShieldCheck className="w-3.5 h-3.5 text-purple-300" />
                  <span>CONFIDENTIAL ACCOUNT • PII MASKED</span>
                </div>
              )}
              <div className="text-3xl md:text-4xl font-bold text-white tracking-wide">
                {activeAlert.scholar.name}
              </div>
              <div className="text-sm md:text-base font-mono text-white/90">
                ID Number:{' '}
                <span className="font-bold text-white">
                  {activeAlert.scholar.confidential
                    ? maskStudentId(activeAlert.scholar.studentId)
                    : activeAlert.scholar.studentId}
                </span>
              </div>
              <div className="flex items-center justify-center gap-2 flex-wrap">
                <span className="text-xs md:text-sm font-bold font-mono uppercase bg-white/25 text-white py-1 px-3.5 rounded-full border border-white/40 shadow-sm">
                  {(activeAlert.scholar.affiliationType || 'Scholar') === 'Both'
                    ? 'Scholar & Volunteer'
                    : (activeAlert.scholar.affiliationType || 'Scholar')}
                </span>
                <span className="text-xs md:text-sm font-semibold font-mono text-emerald-200 bg-white/15 py-1 px-3.5 rounded-full inline-block">
                  {activeAlert.scholar.program || 'OSC Duty'}
                </span>
              </div>
            </div>

            {/* OFFICIAL 8:00 AM DUTY START NOTICE FOR EARLY TIME IN */}
            {(() => {
              const inMin = parseTimeToMinutes(activeAlert.timeIn || activeAlert.timeDisplay);
              if (activeAlert.action === 'TIME IN' && inMin !== null && inMin < OFFICIAL_DUTY_START_MINUTES) {
                return (
                  <div className="text-[11px] font-mono text-cyan-200 bg-cyan-950/60 px-3.5 py-1.5 rounded-lg border border-cyan-400/40 shadow-sm">
                    ✓ Early Clock-In Recorded • Duty hours start counting at 8:00 AM
                  </div>
                );
              }
              return null;
            })()}

            {/* DURATION IF TIME OUT */}
            {activeAlert.action === 'TIME OUT' && activeAlert.durationDisplay && (
              <div className="space-y-1.5 flex flex-col items-center">
                <div className="px-6 py-2.5 rounded-xl bg-white/20 border border-white/30 text-white font-mono text-base md:text-lg">
                  Rendered Duty Duration: <span className="font-bold text-teal-200">{activeAlert.durationDisplay}</span>
                </div>
                {(() => {
                  const inMin = parseTimeToMinutes(activeAlert.timeIn);
                  if (inMin !== null && inMin < OFFICIAL_DUTY_START_MINUTES) {
                    return (
                      <div className="text-[11px] font-mono text-cyan-200 bg-cyan-950/60 px-3 py-1 rounded-lg border border-cyan-400/30 shadow-sm">
                        ✓ Official 8:00 AM duty start applied (counted from 8:00 AM to Time Out)
                      </div>
                    );
                  }
                  return null;
                })()}
                {activeAlert.lunchDeductedMinutes && activeAlert.lunchDeductedMinutes > 0 ? (
                  <div className="text-[11px] font-mono text-emerald-200 bg-emerald-950/60 px-3 py-1 rounded-lg border border-emerald-500/30 shadow-sm">
                    ✓ 12:00 PM – 1:00 PM lunch break ({activeAlert.lunchDeductedMinutes}m) excluded from duty hours
                  </div>
                ) : null}
              </div>
            )}

            {/* EXACT DATE */}
            <div className="pt-1 text-center font-mono text-sm text-white/80">
              {activeAlert.dateDisplay}
            </div>

            <p className="text-xs font-mono text-white/60 pt-2">
              Tap anywhere to dismiss immediately
            </p>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* RED WARNING BANNER FOR UNRECOGNIZED / INVALID QR CODE     */}
      {/* ======================================================== */}
      {alertError && (
        <div
          onClick={dismissAlert}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center p-4 sm:p-6 overflow-y-auto bg-red-950/95 text-red-100 border-4 sm:border-8 border-red-600 transition-all duration-300 cursor-pointer"
          style={{ animation: 'fadeInScale 0.25s cubic-bezier(0.16, 1, 0.3, 1)' }}
        >
          <div className="max-w-lg w-full flex flex-col items-center text-center space-y-4 sm:space-y-5 my-auto py-4">
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-red-900/60 border border-red-500/40 flex items-center justify-center shadow-xl">
              <AlertTriangle className="w-9 h-9 sm:w-12 sm:h-12 text-red-400" />
            </div>

            <div className="space-y-1">
              <span className="inline-block px-4 py-1 rounded-full text-xs font-bold tracking-widest font-mono uppercase bg-red-900/80 text-red-200 border border-red-700">
                SCAN VERIFICATION FAILED
              </span>
              <h2 className="text-2xl sm:text-3xl md:text-4xl font-extrabold font-mono tracking-tight text-white">
                Invalid Scholar QR Code
              </h2>
            </div>

            <p className="text-xs sm:text-sm md:text-base text-red-200/90 font-mono bg-red-900/40 px-4 sm:px-5 py-3 rounded-xl border border-red-800/80">
              {alertError}
            </p>

            <div className="text-xs font-mono text-red-300/70 pt-2">
              Please present your official {orgConfig.officeCode} Duty Scholar QR Card or contact the desk supervisor.
            </div>

            <div className="text-[11px] font-mono text-red-400/50 pt-3">
              Resetting scanner in {countdown}s (Tap to dismiss)
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* TEST / INSTANT SCANNER & LIVE ACTIVITY DRAWER (Collapsible) */}
      {/* ======================================================== */}
      {showTestDrawer && (
        <div className="fixed inset-y-0 right-0 z-40 w-[min(100vw,28rem)] max-h-[100dvh] bg-neutral-900/95 border-l border-neutral-800 shadow-2xl p-4 sm:p-6 flex flex-col backdrop-blur-xl animate-in slide-in-from-right duration-200">
          <div className="flex items-center justify-between pb-4 border-b border-neutral-800">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-emerald-400" />
              <h3 className="text-sm font-semibold text-neutral-100 font-mono">
                Centralized Station Hub
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setShowTestDrawer(false)}
              className="text-neutral-400 hover:text-neutral-200 text-xs px-2 py-1 rounded bg-neutral-800 cursor-pointer font-mono"
            >
              Close
            </button>
          </div>

          {/* Drawer Tabs */}
          <div className="flex gap-1.5 my-3">
            <button
              type="button"
              onClick={() => setDrawerTab('simulator')}
              className={`flex-1 py-1.5 px-2.5 rounded-xl text-xs font-mono font-medium transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
                drawerTab === 'simulator'
                  ? 'bg-emerald-600 text-white shadow'
                  : 'bg-neutral-950 text-neutral-400 hover:text-neutral-200 border border-neutral-800'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              QR Logger
            </button>
            <button
              type="button"
              onClick={() => setDrawerTab('live-feed')}
              className={`flex-1 py-1.5 px-2.5 rounded-xl text-xs font-mono font-medium transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
                drawerTab === 'live-feed'
                  ? 'bg-emerald-600 text-white shadow'
                  : 'bg-neutral-950 text-neutral-400 hover:text-neutral-200 border border-neutral-800'
              }`}
            >
              <Activity className="w-3.5 h-3.5" />
              Live ({recentLogs.length})
            </button>
          </div>

          {drawerTab === 'simulator' ? (
            <>
              <p className="text-xs text-neutral-400 mb-3 font-mono">
                Record attendance immediately by clicking any registered scholar or typing their Student ID:
              </p>

              {/* Quick 1-Click Scholar Scan Simulator */}
              <div className="flex-1 overflow-y-auto space-y-2 pr-1">
                <label className="text-[11px] font-semibold tracking-wider text-neutral-400 uppercase font-mono">
                  Registered Duty Scholars ({activeScholarsList.length})
                </label>
                {activeScholarsList.map((scholar) => {
                  const variant = scholar.archived
                    ? 'amber'
                    : scholar.confidential
                    ? 'purple'
                    : (scholar.affiliationType || 'Scholar') === 'Volunteer'
                    ? 'cyan'
                    : (scholar.affiliationType || 'Scholar') === 'Intern'
                    ? 'amber'
                    : (scholar.affiliationType || 'Scholar') === 'Both'
                    ? 'fuchsia'
                    : 'emerald';

                  return (
                    <RunningNeonCard
                      key={scholar.id}
                      variant={variant}
                      enabled={runningNeonEnabled}
                      borderThickness="1px"
                      roundedClassName="rounded-xl"
                      innerRoundedClassName="rounded-[11px]"
                      innerClassName="p-3 bg-neutral-950/90 flex items-center justify-between group"
                    >
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-full overflow-hidden bg-neutral-900 border border-neutral-700 flex items-center justify-center shrink-0">
                          {scholar.photoUrl ? (
                            <img src={scholar.photoUrl} alt={scholar.name} className="w-full h-full object-cover" />
                          ) : (
                            <span className="text-xs font-bold text-emerald-400 font-mono">{scholar.name.charAt(0)}</span>
                          )}
                        </div>
                        <div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-semibold text-neutral-200 group-hover:text-emerald-400 transition-colors">
                              {scholar.name}
                            </span>
                            <span className={`text-[9px] font-mono font-semibold px-1.5 py-0.2 rounded border ${
                              (scholar.affiliationType || 'Scholar') === 'Volunteer'
                                ? 'bg-sky-500/20 text-sky-300 border-sky-500/30'
                                : (scholar.affiliationType || 'Scholar') === 'Intern'
                                ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                                : (scholar.affiliationType || 'Scholar') === 'Both'
                                ? 'bg-purple-500/20 text-purple-300 border-purple-500/30'
                                : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                            }`}>
                              {(scholar.affiliationType || 'Scholar') === 'Both' ? 'Both' : (scholar.affiliationType || 'Scholar')}
                            </span>
                          </div>
                          <div className="text-[11px] text-neutral-500 font-mono">
                            ID: {scholar.studentId} • {scholar.program || 'Scholar'}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          handleDecodedCode(scholar.qrPayload);
                        }}
                        className="px-2.5 py-1.5 rounded-md bg-emerald-600/20 hover:bg-emerald-600 text-emerald-300 hover:text-white text-xs font-mono font-medium transition-colors cursor-pointer"
                      >
                        Log Duty
                      </button>
                    </RunningNeonCard>
                  );
                })}

                {/* Test Invalid QR */}
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => handleDecodedCode('SOME_RANDOM_UNAUTHORIZED_QR_CONTENT_999')}
                    className="w-full py-2 px-3 rounded-xl bg-red-950/40 border border-red-900/60 hover:bg-red-900/40 text-red-300 text-xs font-mono flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" />
                    Simulate Invalid / Unknown QR Scan
                  </button>
                </div>
              </div>

              {/* Manual String Payload / Student ID Input */}
              <form onSubmit={handleManualSubmit} className="pt-4 border-t border-neutral-800">
                <label className="block text-[11px] text-neutral-400 font-mono mb-1.5">
                  Or type/paste Student ID or QR Code payload:
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={manualCodeInput}
                    onChange={(e) => setManualCodeInput(e.target.value)}
                    placeholder="e.g. 2024-10821"
                    className="flex-1 bg-neutral-950 border border-neutral-800 rounded-lg px-3 py-1.5 text-xs text-neutral-200 font-mono focus:outline-none focus:border-emerald-500"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-mono font-semibold rounded-lg transition-colors cursor-pointer"
                  >
                    Submit
                  </button>
                </div>
              </form>
            </>
          ) : (
            /* Real-Time Live Activity Feed synced from Cloud */
            <div className="flex-1 flex flex-col overflow-hidden">
              <div className="flex items-center justify-between text-xs font-mono text-neutral-400 mb-2">
                <span>Recent Cloud Attendance Logs</span>
                <span className="flex items-center gap-1.5 text-emerald-400 text-[11px]">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  Live Sync
                </span>
              </div>

              <div className="flex-1 overflow-y-auto space-y-2 pr-1">
                {recentLogs.length === 0 ? (
                  <div className="p-8 text-center text-xs font-mono text-neutral-500">
                    No attendance logs recorded yet in cloud database.
                  </div>
                ) : (
                  recentLogs.map((log) => {
                    const timeDetails = attendanceService.getLogTimeDetails(log);
                    return (
                      <div
                        key={log.id}
                        className="p-3 rounded-xl bg-neutral-950/80 border border-neutral-800 flex items-center justify-between text-xs font-mono"
                      >
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full overflow-hidden bg-neutral-900 border border-neutral-700 flex items-center justify-center shrink-0">
                            {log.photoUrl ? (
                              <img src={log.photoUrl} alt={log.scholarName} className="w-full h-full object-cover" />
                            ) : (
                              <span className="text-xs font-bold text-emerald-400">{log.scholarName.charAt(0)}</span>
                            )}
                          </div>
                          <div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-semibold text-neutral-200">{log.scholarName}</span>
                              <span
                                className={`text-[9px] font-mono font-semibold px-1.5 py-0.2 rounded border ${
                                  (log.affiliationType || 'Scholar') === 'Volunteer'
                                    ? 'bg-sky-500/20 text-sky-300 border-sky-500/30'
                                    : (log.affiliationType || 'Scholar') === 'Intern'
                                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                                    : (log.affiliationType || 'Scholar') === 'Both'
                                    ? 'bg-purple-500/20 text-purple-300 border-purple-500/30'
                                    : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                                }`}
                              >
                                {(log.affiliationType || 'Scholar') === 'Both' ? 'Both' : (log.affiliationType || 'Scholar')}
                              </span>
                            </div>
                            <div className="text-[11px] text-neutral-500 mt-0.5 flex items-center gap-1.5">
                              {activeScholarsList.find((s) => s.id === log.scholarId)?.confidential ? (
                                <>
                                  <span className="text-purple-400 font-bold flex items-center gap-0.5">
                                    <ShieldCheck className="w-3 h-3 text-purple-400" />
                                    [Confidential]
                                  </span>
                                  <span>ID: {maskStudentId(log.studentId)} • {log.date}</span>
                                </>
                              ) : (
                                <span>ID: {log.studentId} • {log.date}</span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Exact Time In & Time Out Timestamps */}
                        <div className="text-right flex flex-col items-end gap-1">
                          <div className="flex items-center gap-1.5 font-mono text-[11px]">
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-bold tracking-wider bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                              TIME IN
                            </span>
                            <span className="text-neutral-200 font-semibold">{timeDetails.timeIn}</span>
                          </div>

                          <div className="flex items-center gap-1.5 font-mono text-[11px]">
                            {timeDetails.timeOut ? (
                              <>
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-bold tracking-wider bg-teal-500/20 text-teal-300 border border-teal-500/30">
                                  TIME OUT
                                </span>
                                <span className="text-teal-300 font-semibold">{timeDetails.timeOut}</span>
                              </>
                            ) : (
                              <span className="text-[10px] text-emerald-400 font-semibold flex items-center gap-1 bg-emerald-950/50 px-2 py-0.5 rounded border border-emerald-800/50">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                                Active On Duty
                              </span>
                            )}
                          </div>

                          {(timeDetails.durationDisplay || log.durationDisplay) && (
                            <div className="text-[10px] text-teal-400 font-mono font-bold mt-0.5">
                              {timeDetails.durationDisplay || log.durationDisplay}
                            </div>
                          )}
                          {timeDetails.anchoredToOfficialStart && (
                            <span className="text-[9px] font-mono text-cyan-300 bg-cyan-950/60 px-1.5 py-0.2 rounded border border-cyan-500/30">
                              Counted from 8:00 AM
                            </span>
                          )}
                          <span
                            className={`text-[9px] font-mono px-1.5 py-0.2 rounded border ${
                              log.method === 'QR_SCAN'
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                            }`}
                          >
                            {log.method === 'QR_SCAN' ? 'QR Scan' : 'Manual'}
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="mt-3 p-3 rounded-xl bg-neutral-950/90 border border-neutral-800 text-[11px] font-mono text-neutral-400">
                <span className="text-emerald-400 font-semibold">Shared Central Database:</span> Synchronized across all connected browsers, tablets, and mobile stations in real-time.
              </div>
            </div>
          )}
        </div>
      )}

      {/* Laser beam animation styles */}
      <style>{`
        @keyframes scannerLaser {
          0% { top: 12px; }
          100% { top: calc(100% - 14px); }
        }
        @keyframes fadeInScale {
          0% { opacity: 0; transform: scale(0.96); }
          100% { opacity: 1; transform: scale(1); }
        }
      `}</style>
    </div>
  );
};

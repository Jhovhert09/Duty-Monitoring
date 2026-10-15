# OSC Duty Scholar Attendance Station
### Office of Strategic Communications (OSC) Attendance & Duty Management System

This web application provides a distraction-free, kiosk-optimized QR code attendance station for OSC Duty Scholars at the front desk, backed by a **centralized Cloud Firestore database** shared across all browsers, tablets, and supervisor devices in real time.

---

## ☁️ Centralized Cloud Database & Real-Time Sync
- **Single Source of Truth**: All attendance logs and scholar roster records are stored in a centralized Google Cloud Firestore database (`ai-studio-oscdutyscholarat-bef53089-5c76-43df-adf8-9a99491a3a03`).
- **Instant Cross-Device Sync**: Any scholar registered, edited, or deleted on one device (such as an admin's laptop) is instantly reflected across all stationary kiosk tablets and supervisor screens without refreshing.
- **Instant Scan Broadcasting**: When a duty scholar scans their QR code at any front desk station, their `TIME IN` or `TIME OUT` log is written directly to the centralized cloud database, instantly notifying all open admin portals and supervisors in real time via live `onSnapshot` subscriptions.
- **Robust Security Rules**: Enforces strict schema validations and authorization checks via deployed `firestore.rules`.

---

## 📁 System Architecture & Folder Structure

```
├── /index.html                    # Application entry point with metadata & camera permissions
├── /metadata.json                 # Studio manifest & hardware permissions
├── /package.json                  # Runtime dependencies (html5-qrcode, qrcode, express, lucide, motion)
├── /server.ts                     # Full-stack Express backend server & REST API endpoints
├── /src
│   ├── /components
│   │   ├── ScannerStation.tsx     # Full-screen kiosk QR scanner, live viewfinder, audio chimes, visual alerts
│   │   ├── AdminPortal.tsx        # Hidden supervisor dashboard with attendance filters & roster CRUD
│   │   ├── ScholarQRModal.tsx     # High-res QR credential badge preview, PNG/SVG export & print
│   │   ├── ScholarFormModal.tsx   # Scholar registration and shift assignment modal
│   │   ├── ManualLogModal.tsx     # Supervisor manual attendance adjustment tool
│   │   └── BatchPrintBadges.tsx   # Print-ready multi-badge layout for physical lanyards
│   ├── /services
│   │   ├── attendanceService.ts   # Automatic TIME IN/TIME OUT duty engine, duration calculation & CSV export
│   │   ├── rosterService.ts       # Scholar database, QR payload formatting & active status enforcement
│   │   └── audioService.ts        # Synthesized Web Audio API sound chimes & error alert buzzers
│   ├── /utils
│   │   └── qrGenerator.ts         # High-resolution canvas/SVG QR encoding utilities
│   ├── /types
│   │   └── index.ts               # Complete TypeScript types (Scholar, AttendanceLog, DutyAction, etc.)
│   ├── App.tsx                    # Root routing controller (handles public kiosk view vs hidden admin portal)
│   ├── main.tsx                   # React 19 mount point
│   └── index.css                  # Global Tailwind CSS styling & animations
└── SETUP.md                       # This technical setup and operational guide
```

---

## ⚡ Operational Workflows

### 1. Front Desk Kiosk Scanner (`/`)
- **Distraction-Free Interface**: Zero logos, branding images, or unnecessary header graphics. Displays only the camera viewfinder, laser scanning target, live clock, and station operational status.
- **Smart Automatic Duty Logging**:
  - Automatically inspects the scholar's attendance history for the current date.
  - If the scholar has no logs today, or if their last recorded action today was **TIME OUT**, the system automatically records **TIME IN**.
  - If their last recorded action today was **TIME IN**, the system automatically records **TIME OUT** and calculates exact duty hours and minutes rendered.
- **Instant Full-Screen Visual Alert**:
  - Vibrant Emerald/Teal full-screen overlay for success displaying:
    - Scholar Name
    - Action recorded (`TIME IN` / `TIME OUT`) in bold high-contrast display
    - Exact Timestamp & Date (`10:45:12 AM • Wednesday, October 15, 2026`)
    - Duty Duration Rendered (when timing out)
  - Red warning overlay for unrecognized or inactive QR codes (`Invalid Scholar QR Code`).
  - Auto-dismisses in 2.5–3 seconds to reset the scanner for the next scholar in line.
- **Synthesized Audio Chimes**:
  - Uses the Web Audio API with zero external file dependencies.
  - Ascending harmonious chord for **TIME IN**.
  - Descending resolution chord for **TIME OUT**.
  - Dual low-pitch alert tone for unrecognized QR codes.

### 2. Hidden Admin Portal Access
The supervisor interface is strictly hidden from the public station view:
1. **Keyboard Shortcut**: Press `Ctrl + Shift + A` (or `Cmd + Shift + A` on macOS).
2. **Subtle Hotspot**: Click the "Station Online" status indicator at the bottom-right corner of the kiosk.
3. **Direct Unlinked URL**: Navigate directly to `/osc-admin-access` or `#osc-admin-access`.

#### Default Admin Credentials:
- **Username**: `oscadmin`
- **Password**: `oscDuty2026!`

### 3. Admin Features
- **Attendance Logs Management**: Filter by date (Today, Yesterday, Last 7 Days, Custom range), scholar, and action. Live view of scholars currently on duty.
- **Total Duty Hours Summary & Clearance Report**:
  - Displays total accrued duty hours per scholar profile with hours, minutes, and decimal representation.
  - Interactive period filters (All-Time, This Month, Past 7 Days, Today, Custom Date Range).
  - Configurable semester duty hours goal (e.g. 50 hrs) with visual progress bar per scholar.
  - Scholar shift history modal detailing every completed duty session with In/Out timestamps and durations.
  - One-click **Export Duty Hours (CSV)** and **Print Official Clearance Report** formatted with official OSC supervisor sign-off lines.
- **Scholar Roster Management**: Add new scholars with Full Name, ID Number, Program, and Profile Photo upload; auto-generate downloadable QR badges.
- **ID Badge Production**: Download individual QR badges in PNG/SVG, or launch the "Batch Print All Badges" sheet for printing student ID lanyards.
- **Test Simulator Drawer**: In the scanner view, click "Simulate / Test" to test duty logging without a physical camera or printed badge.

---

## 🚀 Running & Deploying

### Development
```bash
npm run dev
# Accessible at http://localhost:3000
```

### Production Build
```bash
npm run build
```

### Kiosk Station Deployment (Stationary Tablet / Laptop)
1. Launch Chromium or Safari in Full-Screen / Kiosk Mode:
   ```bash
   google-chrome --kiosk --incognito https://your-kiosk-url.com
   ```
2. Grant camera permissions when prompted.
3. The kiosk stays active 24/7 with auto-resetting attendance feedback.

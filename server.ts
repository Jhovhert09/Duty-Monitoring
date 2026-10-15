import express, { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

// In-memory / file-backed fallback store for full-stack deployment
interface DutyScholarRecord {
  id: string;
  studentId: string;
  name: string;
  program: string;
  photoUrl?: string;
  assignedShift?: string;
  unit?: string;
  active: boolean;
  qrPayload: string;
}

interface DutyAttendanceLog {
  id: string;
  scholarId: string;
  studentId: string;
  scholarName: string;
  program?: string;
  photoUrl?: string;
  action: 'TIME IN' | 'TIME OUT';
  timestamp: string;
  date: string;
  timeDisplay: string;
  assignedShift?: string;
  durationMinutes?: number;
  durationDisplay?: string;
  method: string;
  notes?: string;
}

const memoryScholars: DutyScholarRecord[] = [
  {
    id: 'SCH-1001',
    studentId: '2024-10821',
    name: 'Sofia Reyes',
    program: 'BA Communication Arts',
    assignedShift: 'Morning Shift (08:00 - 12:00)',
    unit: 'Media Production',
    active: true,
    qrPayload: JSON.stringify({ type: 'OSC_SCHOLAR', id: 'SCH-1001', studentId: '2024-10821', name: 'Sofia Reyes' }),
  },
  {
    id: 'SCH-1002',
    studentId: '2023-09412',
    name: 'Mark Anthony Santos',
    program: 'BA Journalism',
    assignedShift: 'Morning Shift (08:00 - 12:00)',
    unit: 'Press & Editorial',
    active: true,
    qrPayload: JSON.stringify({ type: 'OSC_SCHOLAR', id: 'SCH-1002', studentId: '2023-09412', name: 'Mark Anthony Santos' }),
  },
  {
    id: 'SCH-1003',
    studentId: '2024-11005',
    name: 'Bea Beatrice Ramos',
    program: 'BS Development Communication',
    assignedShift: 'Afternoon Shift (13:00 - 17:00)',
    unit: 'Social Media & Digital Assets',
    active: true,
    qrPayload: JSON.stringify({ type: 'OSC_SCHOLAR', id: 'SCH-1003', studentId: '2024-11005', name: 'Bea Beatrice Ramos' }),
  },
];

const memoryLogs: DutyAttendanceLog[] = [];

// ==========================================
// REST API ROUTES
// ==========================================

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', station: 'OSC Front Desk Kiosk', timestamp: new Date().toISOString() });
});

// Scholars Roster API
app.get('/api/scholars', (_req: Request, res: Response) => {
  res.json(memoryScholars);
});

app.post('/api/scholars', (req: Request, res: Response) => {
  const { name, studentId, program, photoUrl, active } = req.body;
  if (!name || !studentId) {
    return res.status(400).json({ error: 'Name and studentId are required' });
  }

  const nextId = `SCH-${memoryScholars.length + 1001}`;
  const qrPayload = JSON.stringify({
    type: 'OSC_SCHOLAR',
    id: nextId,
    studentId,
    name,
  });

  const newScholar: DutyScholarRecord = {
    id: nextId,
    studentId,
    name,
    program: program || 'OSC Duty Scholar',
    photoUrl,
    active: active ?? true,
    qrPayload,
  };

  memoryScholars.push(newScholar);
  res.status(201).json(newScholar);
});

// Attendance API
app.get('/api/attendance', (_req: Request, res: Response) => {
  res.json(memoryLogs);
});

// Duty QR Scan Processor
app.post('/api/attendance/scan', (req: Request, res: Response) => {
  const { qrPayload } = req.body;
  if (!qrPayload) {
    return res.status(400).json({ success: false, error: 'QR Payload required' });
  }

  // Find scholar
  const scholar = memoryScholars.find(
    (s) => s.qrPayload === qrPayload || s.studentId === qrPayload || s.id === qrPayload
  );

  if (!scholar) {
    return res.status(404).json({ success: false, error: 'Invalid Scholar QR Code' });
  }

  if (!scholar.active) {
    return res.status(403).json({ success: false, error: 'Scholar is currently inactive' });
  }

  const now = new Date();
  const dateStr = now.toISOString().split('T')[0];
  const timeStr = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });

  // Today's logs for scholar
  const todayLogs = memoryLogs.filter((l) => l.scholarId === scholar.id && l.date === dateStr);
  let action: 'TIME IN' | 'TIME OUT' = 'TIME IN';
  let durationMinutes: number | undefined;
  let durationDisplay: string | undefined;

  if (todayLogs.length > 0) {
    const lastLog = todayLogs[todayLogs.length - 1];
    if (lastLog.action === 'TIME IN') {
      action = 'TIME OUT';
      const startMs = new Date(lastLog.timestamp).getTime();
      const diffMs = Math.max(0, now.getTime() - startMs);
      durationMinutes = Math.round(diffMs / 60000);
      const hrs = Math.floor(durationMinutes / 60);
      const mins = durationMinutes % 60;
      durationDisplay = hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
    }
  }

  const log: DutyAttendanceLog = {
    id: `LOG-${Date.now()}`,
    scholarId: scholar.id,
    studentId: scholar.studentId,
    scholarName: scholar.name,
    action,
    timestamp: now.toISOString(),
    date: dateStr,
    timeDisplay: timeStr,
    assignedShift: scholar.assignedShift,
    durationMinutes,
    durationDisplay,
    method: 'QR_SCAN',
  };

  memoryLogs.unshift(log);

  res.json({
    success: true,
    scholar,
    action,
    timeDisplay: timeStr,
    dateDisplay: now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }),
    durationDisplay,
    log,
  });
});

// Static / Production file serving
const distPath = path.resolve(__dirname, 'dist');
app.use(express.static(distPath));

app.get('*', (_req: Request, res: Response) => {
  res.sendFile(path.join(distPath, 'index.html'));
});

// Export app for serverless or start directly
if (process.env.NODE_ENV === 'production') {
  app.listen(PORT, () => {
    console.log(`OSC Duty Attendance Server running on port ${PORT}`);
  });
}

export default app;

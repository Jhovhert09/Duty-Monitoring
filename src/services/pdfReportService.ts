import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import JSZip from 'jszip';
import { AttendanceLog, DailyScholarDutyTotal, Scholar, ScholarDutySummary } from '../types';
import { attendanceService, calculateDutyDuration, formatTimeDisplay, parseTimeToDate } from './attendanceService';
import { rosterService } from './rosterService';
import { settingsService } from './settingsService';
import { maskStudentId } from '../utils/privacyHelper';

export const pdfReportService = {
  /**
   * Generates and downloads an Executive Duty Hours Summary & Clearance Accomplishment Report in PDF format
   */
  generateDutyHoursSummaryPDF(
    summaries: ScholarDutySummary[],
    period: string,
    systemTargetGoalHours = 50
  ) {
    // Landscape A4 for ample width: 297mm x 210mm
    const doc = new jsPDF({
      orientation: 'landscape',
      unit: 'mm',
      format: 'a4',
    });

    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const generatedAt = new Date().toLocaleString('en-US', {
      dateStyle: 'full',
      timeStyle: 'medium',
    });

    // -------------------------------------------------------------
    // 1. INSTITUTIONAL HEADER & BANNER
    // -------------------------------------------------------------
    doc.setFillColor(16, 120, 85); // Emerald green
    doc.rect(0, 0, pageWidth, 5, 'F');

    // Header container
    doc.setFillColor(248, 250, 250);
    doc.rect(14, 10, pageWidth - 28, 26, 'F');
    doc.setDrawColor(210, 220, 220);
    doc.rect(14, 10, pageWidth - 28, 26, 'S');

    // Office & Report Titles
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(16, 120, 85);
    doc.text('OFFICE OF STRATEGIC COMMUNICATIONS (OSC) • DUTY SCHOLARS MANAGEMENT SYSTEM', 18, 16);

    doc.setFontSize(14);
    doc.setTextColor(24, 34, 40);
    doc.text('DUTY HOURS SUMMARY & CLEARANCE ACCOMPLISHMENT REPORT', 18, 23);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(90, 105, 115);
    const periodDisplay = period === 'all' ? 'All Historic Records' : period.replace('-', ' ').toUpperCase();
    doc.text(
      `Reporting Scope: ${periodDisplay}  |  Duty Goal: ${systemTargetGoalHours}h  |  Policy: 12:00 PM – 1:00 PM Lunch Break strictly deducted from duty totals`,
      18,
      29
    );

    // Document Code Badge (Top right)
    doc.setFillColor(16, 120, 85);
    doc.roundedRect(pageWidth - 62, 14, 44, 7, 1.5, 1.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(255, 255, 255);
    doc.text('OFFICIAL RECORD', pageWidth - 57, 18.8);

    // -------------------------------------------------------------
    // 2. EXECUTIVE KPI SUMMARY METRICS (4 CARDS)
    // -------------------------------------------------------------
    const totalMinutes = summaries.reduce((acc, curr) => acc + curr.totalMinutes, 0);
    const totalHours = Math.floor(totalMinutes / 60);
    const remainingMins = totalMinutes % 60;
    const totalShifts = summaries.reduce((acc, curr) => acc + curr.completedShiftsCount, 0);
    const clearedScholars = summaries.filter(
      (s) => s.totalMinutes >= (s.targetDutyHours || systemTargetGoalHours) * 60
    ).length;
    const clearancePercentage = summaries.length > 0 ? Math.round((clearedScholars / summaries.length) * 100) : 0;
    const totalLunchDeducted = summaries.reduce((acc, curr) => acc + (curr.totalLunchDeductedMinutes || 0), 0);
    const lunchHours = Math.floor(totalLunchDeducted / 60);
    const lunchMins = totalLunchDeducted % 60;

    const kpiY = 40;
    const kpiWidth = (pageWidth - 28 - 9) / 4;
    const kpiHeight = 16;

    const kpis = [
      {
        label: 'TOTAL SCHOLARS / VOLUNTEERS',
        value: `${summaries.length} Profiles`,
        sub: 'Enrolled in active roster',
        fill: [240, 246, 244],
        border: [180, 215, 200],
        color: [16, 110, 80],
      },
      {
        label: 'NET DUTY HOURS RENDERED',
        value: `${totalHours}h ${remainingMins}m`,
        sub: 'Excl. 12:00 PM – 1:00 PM lunch',
        fill: [243, 248, 252],
        border: [190, 215, 235],
        color: [20, 95, 160],
      },
      {
        label: 'COMPLETED DUTY SHIFTS',
        value: `${totalShifts} Shifts`,
        sub: `Lunch break waived: ${lunchHours}h ${lunchMins}m`,
        fill: [246, 244, 252],
        border: [210, 200, 235],
        color: [100, 60, 160],
      },
      {
        label: 'DUTY CLEARANCE RATE',
        value: `${clearedScholars} of ${summaries.length} (${clearancePercentage}%)`,
        sub: `Target: ${systemTargetGoalHours}h baseline requirement`,
        fill: [254, 248, 240],
        border: [240, 215, 180],
        color: [180, 95, 20],
      },
    ];

    kpis.forEach((kpi, idx) => {
      const x = 14 + idx * (kpiWidth + 3);
      doc.setFillColor(kpi.fill[0], kpi.fill[1], kpi.fill[2]);
      doc.setDrawColor(kpi.border[0], kpi.border[1], kpi.border[2]);
      doc.roundedRect(x, kpiY, kpiWidth, kpiHeight, 1.5, 1.5, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(100, 110, 120);
      doc.text(kpi.label, x + 3.5, kpiY + 4.5);

      doc.setFontSize(11);
      doc.setTextColor(kpi.color[0], kpi.color[1], kpi.color[2]);
      doc.text(kpi.value, x + 3.5, kpiY + 10);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(110, 125, 135);
      doc.text(kpi.sub, x + 3.5, kpiY + 14);
    });

    // -------------------------------------------------------------
    // 2.5 VISUAL GRAPH REPORT SUMMARY: CLEARANCE COHORT DISTRIBUTION
    // -------------------------------------------------------------
    const cohortTotal = summaries.length || 1;
    let cntCleared = 0;
    let cntNear = 0;
    let cntSteady = 0;
    let cntDev = 0;
    let cntStarter = 0;

    summaries.forEach((s) => {
      const g = s.targetDutyHours || systemTargetGoalHours;
      const pct = (s.totalMinutes / (g * 60)) * 100;
      if (pct >= 100) cntCleared++;
      else if (pct >= 75) cntNear++;
      else if (pct >= 50) cntSteady++;
      else if (pct >= 25) cntDev++;
      else cntStarter++;
    });

    const barY = 58;
    const barW = pageWidth - 28;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(80, 95, 105);
    doc.text('VISUAL CLEARANCE COHORT DISTRIBUTION & TARGET GOAL PROGRESSION:', 14, barY);

    const segments = [
      { label: `Cleared (100%+) [${cntCleared}]`, count: cntCleared, color: [16, 185, 129] },
      { label: `Near (75-99%) [${cntNear}]`, count: cntNear, color: [6, 182, 212] },
      { label: `Steady (50-74%) [${cntSteady}]`, count: cntSteady, color: [59, 130, 246] },
      { label: `Developing (25-49%) [${cntDev}]`, count: cntDev, color: [245, 158, 11] },
      { label: `<25% [${cntStarter}]`, count: cntStarter, color: [148, 163, 184] },
    ];

    let curX = 14;
    const barHeight = 4.2;
    const barTop = barY + 1.8;

    // Background track
    doc.setFillColor(235, 240, 242);
    doc.roundedRect(14, barTop, barW, barHeight, 1, 1, 'F');

    segments.forEach((seg) => {
      if (seg.count > 0) {
        const segWidth = (seg.count / cohortTotal) * barW;
        doc.setFillColor(seg.color[0], seg.color[1], seg.color[2]);
        doc.rect(curX, barTop, segWidth, barHeight, 'F');
        curX += segWidth;
      }
    });

    // Legend
    let legendX = 14;
    doc.setFontSize(6);
    segments.forEach((seg) => {
      doc.setFillColor(seg.color[0], seg.color[1], seg.color[2]);
      doc.circle(legendX + 1.5, barTop + barHeight + 3, 1, 'F');
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(90, 100, 110);
      doc.text(seg.label, legendX + 4, barTop + barHeight + 4);
      legendX += 48;
    });

    // -------------------------------------------------------------
    // 3. MAIN TABLE OF SCHOLARS WITH ORGANIZED COLUMN STRUCTURE
    // -------------------------------------------------------------
    const tableColumns = [
      { header: '#', dataKey: 'index' },
      { header: 'Scholar Name', dataKey: 'name' },
      { header: 'Student ID', dataKey: 'studentId' },
      { header: 'Classification', dataKey: 'affiliation' },
      { header: 'Program / Academic Course', dataKey: 'program' },
      { header: 'Completed Shifts', dataKey: 'shifts' },
      { header: 'Total Net Hours', dataKey: 'hours' },
      { header: 'Lunch Deducted', dataKey: 'lunchDeducted' },
      { header: 'Target Goal', dataKey: 'goal' },
      { header: 'Clearance Status', dataKey: 'status' },
      { header: 'Current Desk State', dataKey: 'current' },
    ];

    const tableRows = summaries.map((s, index) => {
      const goal = s.targetDutyHours || systemTargetGoalHours;
      const isMet = s.totalMinutes >= goal * 60;
      const pct = Math.min(100, Math.round((s.totalMinutes / (goal * 60)) * 100));
      const statusText = isMet ? `[CLEARED] ${pct}%` : `In Progress: ${pct}% (${s.totalHoursDisplay} / ${goal}h)`;
      const lunchD = s.totalLunchDeductedMinutes && s.totalLunchDeductedMinutes > 0
        ? `${Math.floor(s.totalLunchDeductedMinutes / 60)}h ${s.totalLunchDeductedMinutes % 60}m`
        : '0m';

      return {
        index: (index + 1).toString(),
        name: s.name + (s.confidential ? ' [CONFIDENTIAL]' : ''),
        studentId: s.confidential ? maskStudentId(s.studentId, true) : s.studentId,
        affiliation: s.affiliationType === 'Both' ? 'Scholar & Volunteer' : s.affiliationType || 'Scholar',
        program: s.program || 'OSC Duty Scholar',
        shifts: `${s.completedShiftsCount} shifts`,
        hours: s.totalHoursDisplay,
        lunchDeducted: lunchD,
        goal: `${goal} hrs`,
        status: statusText,
        current: s.isCurrentlyOnDuty ? `On Duty (In: ${s.activeSince || 'Now'})` : 'Off Duty',
      };
    });

    autoTable(doc, {
      startY: 72,
      columns: tableColumns,
      body: tableRows,
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 7.5,
        cellPadding: 2.2,
        textColor: [35, 45, 50],
        lineColor: [225, 230, 232],
        lineWidth: 0.15,
        valign: 'middle',
      },
      headStyles: {
        fillColor: [16, 85, 60], // Institutional dark green
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 7.5,
        halign: 'left',
      },
      columnStyles: {
        index: { halign: 'center', cellWidth: 8 },
        name: { fontStyle: 'bold', cellWidth: 36 },
        studentId: { cellWidth: 24 },
        affiliation: { cellWidth: 24 },
        program: { cellWidth: 38 },
        shifts: { halign: 'center', cellWidth: 18 },
        hours: { halign: 'center', fontStyle: 'bold', cellWidth: 22, textColor: [16, 110, 80] },
        lunchDeducted: { halign: 'center', cellWidth: 20 },
        goal: { halign: 'center', cellWidth: 16 },
        status: { cellWidth: 38 },
        current: { cellWidth: 25 },
      },
      alternateRowStyles: {
        fillColor: [250, 252, 252],
      },
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.dataKey === 'status') {
          const raw = String(data.cell.raw || '');
          if (raw.startsWith('[CLEARED]')) {
            data.cell.styles.textColor = [16, 125, 65];
            data.cell.styles.fontStyle = 'bold';
          } else {
            data.cell.styles.textColor = [180, 100, 20];
          }
        }
        if (data.section === 'body' && data.column.dataKey === 'current') {
          const raw = String(data.cell.raw || '');
          if (raw.startsWith('On Duty')) {
            data.cell.styles.textColor = [16, 125, 65];
            data.cell.styles.fontStyle = 'bold';
          }
        }
      },
      margin: { left: 14, right: 14, bottom: 26 },
    });

    // -------------------------------------------------------------
    // 4. SIGNATURES & OFFICIAL ATTESTATION SECTION
    // -------------------------------------------------------------
    const finalY = (doc as any).lastAutoTable?.finalY || 160;
    const signY = finalY + 12 < pageHeight - 32 ? finalY + 12 : pageHeight - 32;

    if (finalY > pageHeight - 32) {
      doc.addPage();
    }

    const effectiveSignY = finalY > pageHeight - 32 ? 25 : signY;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(60, 75, 85);

    const signatories = settingsService.getSignatories();
    const orgConfig = settingsService.getOrgConfig();

    // Left Signature: Prepared by
    const sigColWidth = 75;
    doc.setDrawColor(180, 190, 195);
    doc.line(18, effectiveSignY + 10, 18 + sigColWidth, effectiveSignY + 10);
    doc.text(signatories.supervisorTitle || 'PREPARED & VERIFIED BY:', 18, effectiveSignY + 14);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 115, 125);
    doc.text(signatories.supervisorName || 'OSC Duty Scholar Attendance Supervisor', 18, effectiveSignY + 18);
    doc.text('Date: ________________________', 18, effectiveSignY + 22);

    // Right Signature: Approved by
    const rightX = pageWidth - 18 - sigColWidth;
    doc.line(rightX, effectiveSignY + 10, rightX + sigColWidth, effectiveSignY + 10);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(40, 50, 60);
    doc.text(signatories.officeLeadName || 'Kristoffer John Panem', rightX, effectiveSignY + 14);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(80, 95, 105);
    doc.text(signatories.officeLeadTitle || 'OFFICE LEAD CLEARANCE APPROVAL', rightX, effectiveSignY + 18);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 115, 125);
    doc.text(signatories.officeDepartmentName || orgConfig.officeName || 'Office of Strategic Communications', rightX, effectiveSignY + 22);
    doc.text('Date: ________________________', rightX, effectiveSignY + 26);

    // -------------------------------------------------------------
    // 5. FOOTER & PAGE NUMBERING ON ALL PAGES
    // -------------------------------------------------------------
    const totalPages = doc.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
      doc.setPage(i);
      doc.setDrawColor(220, 225, 228);
      doc.line(14, pageHeight - 10, pageWidth - 14, pageHeight - 10);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(130, 140, 145);
      doc.text(
        'Office of Strategic Communications (OSC) • Duty Scholars Management System • Official Accomplishment Report (12PM–1PM Lunch Excluded)',
        14,
        pageHeight - 6
      );
      doc.text(
        `Page ${i} of ${totalPages}`,
        pageWidth - 26,
        pageHeight - 6
      );
    }

    const safePeriod = period.replace(/[^a-zA-Z0-9_-]/g, '_');
    doc.save(`OSC_Duty_Hours_Summary_Report_${safePeriod}.pdf`);
  },

  /**
   * Generates and downloads an Official Attendance Audit Report in PDF format
   * containing:
   * 1. Institutional Header & Policy Notice (12PM–1PM Lunch Break strictly excluded)
   * 2. Executive KPI Cards
   * 3. PART I: OVERALL REPORT PER STUDENT / SCHOLAR (Shift counts, net duty hours, clearance status)
   * 4. PART II: DAILY DUTY TOTALS PER STUDENT (Total per day hours with lunch break excluded)
   * 5. PART III: ITEMIZED ATTENDANCE LOG AUDIT TRAIL (Exact Time In & Time Out timestamps)
   * 6. Official Signatures and Attestation
   */
  generateAttendanceLogsPDF(
    logs: AttendanceLog[],
    filterScopeText = 'All Records',
    scholarsList?: Scholar[],
    systemTargetGoalHours = 50
  ) {
    const doc = new jsPDF({
      orientation: 'landscape',
      unit: 'mm',
      format: 'a4',
    });

    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const generatedAt = new Date().toLocaleString('en-US', {
      dateStyle: 'full',
      timeStyle: 'medium',
    });

    const allRosterScholars = scholarsList || rosterService.getScholars();

    // -------------------------------------------------------------
    // 1. INSTITUTIONAL HEADER & BANNER
    // -------------------------------------------------------------
    doc.setFillColor(16, 120, 85); // Emerald top accent
    doc.rect(0, 0, pageWidth, 5, 'F');

    // Header container
    doc.setFillColor(248, 250, 250);
    doc.rect(14, 10, pageWidth - 28, 26, 'F');
    doc.setDrawColor(210, 220, 220);
    doc.rect(14, 10, pageWidth - 28, 26, 'S');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(16, 120, 85);
    doc.text('OFFICE OF STRATEGIC COMMUNICATIONS (OSC) • ATTENDANCE STATION & CLEARANCE SYSTEM', 18, 16);

    doc.setFontSize(13.5);
    doc.setTextColor(24, 34, 40);
    doc.text('OFFICIAL DUTY ATTENDANCE LOG & STUDENT ACCOMPLISHMENT AUDIT REPORT', 18, 23);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(85, 100, 110);
    doc.text(
      `Filter Scope: ${filterScopeText}  |  Policy: 12:00 PM – 1:00 PM Lunch Break strictly excluded from duty totals  |  Generated: ${generatedAt}`,
      18,
      29
    );

    // Official Audit Badge (top right)
    doc.setFillColor(16, 120, 85);
    doc.roundedRect(pageWidth - 62, 14, 44, 7, 1.5, 1.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(255, 255, 255);
    doc.text('AUDIT RECORD (PDF)', pageWidth - 58, 18.8);

    // -------------------------------------------------------------
    // 2. EXECUTIVE KPI OVERVIEW CARDS
    // -------------------------------------------------------------
    const timeInCount = logs.filter((l) => l.action === 'TIME IN').length;
    const timeOutCount = logs.filter((l) => l.action === 'TIME OUT').length;
    const totalMinutes = logs.reduce((acc, curr) => acc + (curr.durationMinutes || 0), 0);
    const totalHours = Math.floor(totalMinutes / 60);
    const remMins = totalMinutes % 60;

    const totalLunchDeducted = logs.reduce((acc, curr) => acc + (curr.lunchDeductedMinutes || 0), 0);
    const totalLunchHours = Math.floor(totalLunchDeducted / 60);
    const totalLunchMins = totalLunchDeducted % 60;

    // Distinct students present in logs
    const studentIdsInLogs = new Set(logs.map((l) => l.scholarId));
    const activeScholarsCount = studentIdsInLogs.size;

    const kpiY = 40;
    const kpiWidth = (pageWidth - 28 - 9) / 4;
    const kpiHeight = 15;

    const metrics = [
      {
        label: 'TOTAL ATTENDANCE SCANS',
        val: `${logs.length} Records`,
        sub: `${timeInCount} Time In • ${timeOutCount} Time Out`,
        fill: [240, 246, 244],
        border: [180, 215, 200],
        color: [16, 110, 80],
      },
      {
        label: 'PARTICIPATING STUDENTS',
        val: `${activeScholarsCount} Profiles`,
        sub: 'Scholars & Volunteers logged',
        fill: [243, 248, 252],
        border: [190, 215, 235],
        color: [20, 95, 160],
      },
      {
        label: 'TOTAL NET DUTY HOURS',
        val: `${totalHours}h ${remMins}m`,
        sub: 'Shift total (excl. 12-1PM lunch)',
        fill: [246, 244, 252],
        border: [210, 200, 235],
        color: [100, 60, 160],
      },
      {
        label: 'LUNCH BREAK EXCLUDED',
        val: `${totalLunchHours}h ${totalLunchMins}m`,
        sub: '12:00 PM – 1:00 PM uncounted',
        fill: [254, 248, 240],
        border: [240, 215, 180],
        color: [180, 95, 20],
      },
    ];

    metrics.forEach((m, idx) => {
      const x = 14 + idx * (kpiWidth + 3);
      doc.setFillColor(m.fill[0], m.fill[1], m.fill[2]);
      doc.setDrawColor(m.border[0], m.border[1], m.border[2]);
      doc.roundedRect(x, kpiY, kpiWidth, kpiHeight, 1.5, 1.5, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(100, 110, 120);
      doc.text(m.label, x + 3.5, kpiY + 4.5);

      doc.setFontSize(10.5);
      doc.setTextColor(m.color[0], m.color[1], m.color[2]);
      doc.text(m.val, x + 3.5, kpiY + 9.5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(110, 125, 135);
      doc.text(m.sub, x + 3.5, kpiY + 13.5);
    });

    // -------------------------------------------------------------
    // 3. PART I: OVERALL REPORT PER STUDENT / SCHOLAR
    // -------------------------------------------------------------
    // Group logs to compute overall student metrics
    const studentMap = new Map<string, {
      scholarId: string;
      studentId: string;
      name: string;
      affiliation: string;
      program: string;
      targetDutyHours: number;
      completedShifts: number;
      netMinutes: number;
      lunchMinutes: number;
      isOnDuty: boolean;
      activeSince?: string;
    }>();

    // Seed studentMap with scholars in logs
    logs.forEach((l) => {
      if (!studentMap.has(l.scholarId)) {
        const found = allRosterScholars.find((s) => s.id === l.scholarId);
        studentMap.set(l.scholarId, {
          scholarId: l.scholarId,
          studentId: l.studentId || found?.studentId || '—',
          name: l.scholarName || found?.name || 'Scholar',
          affiliation: (l.affiliationType === 'Both' ? 'Scholar & Volunteer' : l.affiliationType) || found?.affiliationType || 'Scholar',
          program: l.program || found?.program || 'OSC Duty Scholar',
          targetDutyHours: found?.targetDutyHours || systemTargetGoalHours,
          completedShifts: 0,
          netMinutes: 0,
          lunchMinutes: 0,
          isOnDuty: false,
        });
      }
    });

    // If scholarsList is passed and filterScopeText includes All, ensure all scholars are shown
    if (studentMap.size === 0) {
      allRosterScholars.forEach((s) => {
        studentMap.set(s.id, {
          scholarId: s.id,
          studentId: s.studentId,
          name: s.name,
          affiliation: s.affiliationType === 'Both' ? 'Scholar & Volunteer' : s.affiliationType || 'Scholar',
          program: s.program || 'OSC Duty Scholar',
          targetDutyHours: s.targetDutyHours || systemTargetGoalHours,
          completedShifts: 0,
          netMinutes: 0,
          lunchMinutes: 0,
          isOnDuty: false,
        });
      });
    }

    // Accumulate shift stats per student from logs
    studentMap.forEach((student, scholarId) => {
      const scholarLogs = logs
        .filter((l) => l.scholarId === scholarId)
        .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

      let pendingIn: AttendanceLog | null = null;
      for (const log of scholarLogs) {
        if (log.action === 'TIME IN') {
          pendingIn = log;
        } else if (log.action === 'TIME OUT') {
          student.completedShifts++;
          if (pendingIn) {
            const inDisp = pendingIn.timeIn || pendingIn.timeDisplay;
            const outDisp = log.timeOut || log.timeDisplay;
            const calc = calculateDutyDuration(pendingIn.timestamp, log.timestamp, inDisp, outDisp);
            student.netMinutes += calc.minutes;
            student.lunchMinutes += calc.lunchDeductedMinutes;
          } else {
            const times = attendanceService.getLogTimeDetails(log);
            student.netMinutes += times.durationMinutes;
            student.lunchMinutes += times.lunchDeductedMinutes;
          }
          pendingIn = null;
        }
      }

      // Check current duty status
      const todayLogs = attendanceService.getScholarLogsToday(scholarId);
      if (todayLogs.length > 0 && todayLogs[todayLogs.length - 1].action === 'TIME IN') {
        student.isOnDuty = true;
        student.activeSince = todayLogs[todayLogs.length - 1].timeDisplay;
      }
    });

    const studentSummaryRows = Array.from(studentMap.values())
      .sort((a, b) => b.netMinutes - a.netMinutes || a.name.localeCompare(b.name))
      .map((st, idx) => {
        const hours = Math.floor(st.netMinutes / 60);
        const mins = st.netMinutes % 60;
        const netHoursDisplay = hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;

        const lunchH = Math.floor(st.lunchMinutes / 60);
        const lunchM = st.lunchMinutes % 60;
        const lunchDisplay = st.lunchMinutes > 0 ? `${lunchH}h ${lunchM}m` : '0m';

        const goal = st.targetDutyHours || systemTargetGoalHours;
        const pct = Math.min(100, Math.round((st.netMinutes / (goal * 60)) * 100));
        const clearanceStatus = st.netMinutes >= goal * 60
          ? `[CLEARED] 100% (${netHoursDisplay})`
          : `In Progress: ${pct}% (${netHoursDisplay} / ${goal}h)`;

        return {
          index: (idx + 1).toString(),
          name: st.name,
          studentId: st.studentId,
          affiliation: st.affiliation,
          program: st.program,
          shifts: `${st.completedShifts} shifts`,
          netHours: netHoursDisplay,
          lunchDeducted: lunchDisplay,
          goal: `${goal} hrs`,
          clearance: clearanceStatus,
          status: st.isOnDuty ? `On Duty (${st.activeSince || 'Now'})` : 'Off Duty',
        };
      });

    const overallTableColumns = [
      { header: '#', dataKey: 'index' },
      { header: 'Student Full Name', dataKey: 'name' },
      { header: 'Student ID', dataKey: 'studentId' },
      { header: 'Classification', dataKey: 'affiliation' },
      { header: 'Program / Academic Course', dataKey: 'program' },
      { header: 'Completed Shifts', dataKey: 'shifts' },
      { header: 'Total Net Hours', dataKey: 'netHours' },
      { header: 'Lunch Deducted', dataKey: 'lunchDeducted' },
      { header: 'Target Goal', dataKey: 'goal' },
      { header: 'Clearance Accomplishment', dataKey: 'clearance' },
      { header: 'Current Status', dataKey: 'status' },
    ];

    // Section title
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(16, 85, 60);
    doc.text('PART I: OVERALL REPORT PER STUDENT / SCHOLAR (HOURS SUMMARY & CLEARANCE STATUS)', 14, 59);

    autoTable(doc, {
      startY: 61,
      columns: overallTableColumns,
      body: studentSummaryRows.length > 0 ? studentSummaryRows : [
        {
          index: '—',
          name: 'No attendance logs found in current scope',
          studentId: '—',
          affiliation: '—',
          program: '—',
          shifts: '0 shifts',
          netHours: '0m',
          lunchDeducted: '0m',
          goal: `${systemTargetGoalHours} hrs`,
          clearance: '0%',
          status: 'Off Duty',
        },
      ],
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 7.5,
        cellPadding: 2,
        textColor: [35, 45, 50],
        lineColor: [225, 230, 232],
        lineWidth: 0.15,
        valign: 'middle',
      },
      headStyles: {
        fillColor: [16, 85, 60],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 7.5,
        halign: 'left',
      },
      columnStyles: {
        index: { halign: 'center', cellWidth: 8 },
        name: { fontStyle: 'bold', cellWidth: 36 },
        studentId: { cellWidth: 24 },
        affiliation: { cellWidth: 24 },
        program: { cellWidth: 38 },
        shifts: { halign: 'center', cellWidth: 18 },
        netHours: { halign: 'center', fontStyle: 'bold', cellWidth: 22, textColor: [16, 110, 80] },
        lunchDeducted: { halign: 'center', cellWidth: 20 },
        goal: { halign: 'center', cellWidth: 16 },
        clearance: { cellWidth: 40 },
        status: { cellWidth: 23 },
      },
      alternateRowStyles: {
        fillColor: [250, 252, 252],
      },
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.dataKey === 'clearance') {
          const raw = String(data.cell.raw || '');
          if (raw.startsWith('[CLEARED]')) {
            data.cell.styles.textColor = [16, 125, 65];
            data.cell.styles.fontStyle = 'bold';
          } else {
            data.cell.styles.textColor = [180, 100, 20];
          }
        }
        if (data.section === 'body' && data.column.dataKey === 'status') {
          const raw = String(data.cell.raw || '');
          if (raw.startsWith('On Duty')) {
            data.cell.styles.textColor = [16, 125, 65];
            data.cell.styles.fontStyle = 'bold';
          }
        }
      },
      margin: { left: 14, right: 14, bottom: 20 },
    });

    // -------------------------------------------------------------
    // 4. PART II: DAILY DUTY TOTALS PER STUDENT (EXCLUDING 12-1PM LUNCH)
    // -------------------------------------------------------------
    let currentY = (doc as any).lastAutoTable?.finalY || 120;
    if (currentY > pageHeight - 50) {
      doc.addPage();
      currentY = 16;
    } else {
      currentY += 10;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(16, 85, 60);
    doc.text('PART II: DAILY DUTY TOTALS PER STUDENT (TOTAL PER DAY HOURS EXCL. 12:00 PM – 1:00 PM LUNCH)', 14, currentY);

    const dailyDutyTotals = attendanceService.getDailyDutyTotals(allRosterScholars, logs);

    const dailyColumns = [
      { header: '#', dataKey: 'index' },
      { header: 'Duty Date', dataKey: 'date' },
      { header: 'Student Name', dataKey: 'name' },
      { header: 'Student ID', dataKey: 'studentId' },
      { header: 'Classification', dataKey: 'affiliation' },
      { header: 'First Clock In', dataKey: 'firstIn' },
      { header: 'Last Clock Out', dataKey: 'lastOut' },
      { header: 'Gross Time', dataKey: 'grossTime' },
      { header: 'Lunch Deducted (12–1 PM)', dataKey: 'lunchExcluded' },
      { header: 'Net Per Day Hours', dataKey: 'netPerDay' },
      { header: 'Shifts', dataKey: 'shifts' },
    ];

    const dailyRows = dailyDutyTotals.map((d, idx) => {
      const grossH = Math.floor(d.grossMinutes / 60);
      const grossM = d.grossMinutes % 60;
      const grossDisp = grossH > 0 ? `${grossH}h ${grossM}m` : `${grossM}m`;

      const lunchH = Math.floor(d.lunchDeductedMinutes / 60);
      const lunchM = d.lunchDeductedMinutes % 60;
      const lunchDisp = d.lunchDeductedMinutes > 0 ? `${lunchH}h ${lunchM}m` : '0m';

      return {
        index: (idx + 1).toString(),
        date: d.formattedDate,
        name: d.scholarName,
        studentId: d.studentId,
        affiliation: d.affiliationType === 'Both' ? 'Scholar & Volunteer' : d.affiliationType,
        firstIn: d.firstTimeIn,
        lastOut: d.lastTimeOut,
        grossTime: grossDisp,
        lunchExcluded: lunchDisp,
        netPerDay: d.netHoursDisplay,
        shifts: `${d.shiftsCount} shift${d.shiftsCount > 1 ? 's' : ''}`,
      };
    });

    autoTable(doc, {
      startY: currentY + 3,
      columns: dailyColumns,
      body: dailyRows.length > 0 ? dailyRows : [
        {
          index: '—',
          date: 'No shifts recorded',
          name: '—',
          studentId: '—',
          affiliation: '—',
          firstIn: '—',
          lastOut: '—',
          grossTime: '0m',
          lunchExcluded: '0m',
          netPerDay: '0m',
          shifts: '0',
        },
      ],
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 7.5,
        cellPadding: 2,
        textColor: [35, 45, 50],
        lineColor: [225, 230, 232],
        lineWidth: 0.15,
        valign: 'middle',
      },
      headStyles: {
        fillColor: [20, 95, 120], // Deep teal
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 7.5,
        halign: 'left',
      },
      columnStyles: {
        index: { halign: 'center', cellWidth: 8 },
        date: { cellWidth: 26 },
        name: { fontStyle: 'bold', cellWidth: 38 },
        studentId: { cellWidth: 24 },
        affiliation: { cellWidth: 26 },
        firstIn: { halign: 'center', cellWidth: 22, textColor: [16, 120, 70], fontStyle: 'bold' },
        lastOut: { halign: 'center', cellWidth: 22, textColor: [20, 105, 140], fontStyle: 'bold' },
        grossTime: { halign: 'center', cellWidth: 20 },
        lunchExcluded: { halign: 'center', cellWidth: 28 },
        netPerDay: { halign: 'center', fontStyle: 'bold', cellWidth: 28, textColor: [16, 110, 80] },
        shifts: { halign: 'center', cellWidth: 16 },
      },
      alternateRowStyles: {
        fillColor: [250, 252, 252],
      },
      margin: { left: 14, right: 14, bottom: 20 },
    });

    // -------------------------------------------------------------
    // 5. PART III: DETAILED ITEMIZED ATTENDANCE LOG AUDIT TRAIL
    // -------------------------------------------------------------
    currentY = (doc as any).lastAutoTable?.finalY || 120;
    if (currentY > pageHeight - 50) {
      doc.addPage();
      currentY = 16;
    } else {
      currentY += 10;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(16, 85, 60);
    doc.text('PART III: ITEMIZED ATTENDANCE LOG AUDIT TRAIL (TIME IN & TIME OUT SCANS)', 14, currentY);

    const logColumns = [
      { header: '#', dataKey: 'index' },
      { header: 'Date', dataKey: 'date' },
      { header: 'Scholar Name', dataKey: 'scholarName' },
      { header: 'Student ID', dataKey: 'studentId' },
      { header: 'Classification', dataKey: 'affiliation' },
      { header: 'Program', dataKey: 'program' },
      { header: 'Time In', dataKey: 'timeIn' },
      { header: 'Time Out', dataKey: 'timeOut' },
      { header: 'Net Duration', dataKey: 'duration' },
      { header: 'Lunch Deducted', dataKey: 'lunch' },
      { header: 'Method', dataKey: 'method' },
      { header: 'Remarks / Notes', dataKey: 'notes' },
    ];

    const logRows = logs.map((log, idx) => {
      const times = attendanceService.getLogTimeDetails(log);
      const effectiveLunch = log.lunchDeductedMinutes || times.lunchDeductedMinutes;
      const lunchText = effectiveLunch && effectiveLunch > 0
        ? `${effectiveLunch}m lunch excluded`
        : 'None (no overlap)';

      const isConf = !!allRosterScholars.find((sc) => sc.id === log.scholarId)?.confidential;
      return {
        index: (idx + 1).toString(),
        date: log.date,
        scholarName: log.scholarName + (isConf ? ' [CONFIDENTIAL]' : ''),
        studentId: isConf ? maskStudentId(log.studentId, true) : log.studentId,
        affiliation: log.affiliationType === 'Both' ? 'Scholar & Volunteer' : log.affiliationType || 'Scholar',
        program: log.program || log.assignedShift || 'OSC Duty',
        timeIn: times.timeIn,
        timeOut: times.timeOut || (times.isOnDuty ? 'ACTIVE ON DUTY' : '—'),
        duration: log.durationDisplay || times.durationDisplay || (times.isOnDuty ? 'In Progress' : '—'),
        lunch: lunchText,
        method: log.method === 'QR_SCAN' ? 'QR Station' : 'Manual',
        notes: log.notes || '—',
      };
    });

    autoTable(doc, {
      startY: currentY + 3,
      columns: logColumns,
      body: logRows.length > 0 ? logRows : [
        {
          index: '—',
          date: '—',
          scholarName: 'No logs recorded',
          studentId: '—',
          affiliation: '—',
          program: '—',
          timeIn: '—',
          timeOut: '—',
          duration: '—',
          lunch: '—',
          method: '—',
          notes: '—',
        },
      ],
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 7.5,
        cellPadding: 2,
        textColor: [35, 45, 50],
        lineColor: [225, 230, 232],
        lineWidth: 0.15,
        valign: 'middle',
      },
      headStyles: {
        fillColor: [35, 45, 55], // Dark slate
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 7.5,
        halign: 'left',
      },
      columnStyles: {
        index: { halign: 'center', cellWidth: 8 },
        date: { cellWidth: 20 },
        scholarName: { fontStyle: 'bold', cellWidth: 34 },
        studentId: { cellWidth: 22 },
        affiliation: { cellWidth: 22 },
        program: { cellWidth: 32 },
        timeIn: { halign: 'center', cellWidth: 22, textColor: [16, 120, 70], fontStyle: 'bold' },
        timeOut: { halign: 'center', cellWidth: 24, textColor: [20, 105, 140], fontStyle: 'bold' },
        duration: { halign: 'center', fontStyle: 'bold', cellWidth: 22 },
        lunch: { halign: 'center', cellWidth: 24 },
        method: { halign: 'center', cellWidth: 16 },
        notes: { cellWidth: 23 },
      },
      alternateRowStyles: {
        fillColor: [250, 252, 252],
      },
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.dataKey === 'timeOut') {
          const raw = String(data.cell.raw || '');
          if (raw === 'ACTIVE ON DUTY') {
            data.cell.styles.textColor = [16, 125, 65];
            data.cell.styles.fontStyle = 'bold';
          }
        }
      },
      margin: { left: 14, right: 14, bottom: 26 },
    });

    // -------------------------------------------------------------
    // 6. OFFICIAL SIGNATURES & ATTESTATION
    // -------------------------------------------------------------
    currentY = (doc as any).lastAutoTable?.finalY || 140;
    if (currentY > pageHeight - 34) {
      doc.addPage();
      currentY = 22;
    } else {
      currentY = Math.max(currentY + 10, pageHeight - 34);
    }

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7);
    doc.setTextColor(100, 115, 125);
    doc.text(
      'Official Certification: The duty records above have been verified by the OSC Attendance System. Duty rendered between 12:00 PM and 1:00 PM is designated lunch break and excluded.',
      pageWidth / 2,
      currentY - 3,
      { align: 'center' }
    );

    const signatories = settingsService.getSignatories();
    const orgConfig = settingsService.getOrgConfig();

    const sigColWidth = 75;
    doc.setDrawColor(180, 190, 195);

    // Left Signature
    doc.line(18, currentY + 7, 18 + sigColWidth, currentY + 7);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(50, 65, 75);
    doc.text(signatories.supervisorTitle || 'PREPARED & VERIFIED BY:', 18, currentY + 11);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 115, 125);
    doc.text(signatories.supervisorName || 'OSC Attendance Supervisor', 18, currentY + 15);
    doc.text('Date: ________________________', 18, currentY + 19);

    // Right Signature
    const rightX = pageWidth - 18 - sigColWidth;
    doc.line(rightX, currentY + 7, rightX + sigColWidth, currentY + 7);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(40, 50, 60);
    doc.text(signatories.officeLeadName || 'Kristoffer John Panem', rightX, currentY + 11);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(80, 95, 105);
    doc.text(signatories.officeLeadTitle || 'OFFICE LEAD CLEARANCE APPROVAL', rightX, currentY + 15);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 115, 125);
    doc.text(signatories.officeDepartmentName || orgConfig.officeName || 'Office of Strategic Communications', rightX, currentY + 19);

    // -------------------------------------------------------------
    // 7. RUNNING FOOTER ON ALL PAGES
    // -------------------------------------------------------------
    const totalPages = doc.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
      doc.setPage(i);
      doc.setDrawColor(220, 225, 228);
      doc.line(14, pageHeight - 8, pageWidth - 14, pageHeight - 8);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(130, 140, 145);
      doc.text(
        'Office of Strategic Communications (OSC) • Duty Attendance Records & Student Accomplishment Audit (12PM–1PM Lunch Excluded)',
        14,
        pageHeight - 4.5
      );
      doc.text(`Page ${i} of ${totalPages}`, pageWidth - 26, pageHeight - 4.5);
    }

    const todayDate = new Date().toISOString().split('T')[0];
    doc.save(`OSC_Attendance_Log_and_Student_Summary_${todayDate}.pdf`);
  },

  /**
   * Builds an Individual Scholar Duty Certificate & Hours Transcript in PDF format
   */
  buildScholarIndividualReportPDFDoc(
    summary: ScholarDutySummary,
    period = 'Current Semester',
    systemTargetGoalHours = 50
  ): jsPDF {
    // Portrait A4 for individual scholar accomplishment transcript
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
    });

    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const generatedAt = new Date().toLocaleString('en-US', {
      dateStyle: 'full',
      timeStyle: 'medium',
    });

    const goal = summary.targetDutyHours || systemTargetGoalHours;
    const isMet = summary.totalMinutes >= goal * 60;
    const pct = Math.min(100, Math.round((summary.totalMinutes / (goal * 60)) * 100));

    // Top banner
    doc.setFillColor(16, 120, 85);
    doc.rect(0, 0, pageWidth, 6, 'F');

    // Header box
    doc.setFillColor(248, 250, 250);
    doc.rect(14, 12, pageWidth - 28, 28, 'F');
    doc.setDrawColor(210, 220, 220);
    doc.rect(14, 12, pageWidth - 28, 28, 'S');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(16, 120, 85);
    doc.text('OFFICE OF STRATEGIC COMMUNICATIONS (OSC)', 18, 18);

    doc.setFontSize(13);
    doc.setTextColor(24, 34, 40);
    doc.text('DUTY SCHOLAR ACCOMPLISHMENT & CLEARANCE TRANSCRIPT', 18, 25);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(95, 110, 120);
    doc.text(
      `Evaluation Period: ${period.replace('-', ' ').toUpperCase()}  |  Document ID: OSC-TR-${summary.studentId}-${Date.now().toString().slice(-4)}`,
      18,
      31
    );
    doc.text(`Official Policy Verification: 12:00 PM – 1:00 PM Lunch Break strictly deducted • Generated: ${generatedAt}`, 18, 36);

    // Profile Card Box
    const profY = 44;
    doc.setFillColor(245, 248, 248);
    doc.setDrawColor(200, 215, 215);
    doc.roundedRect(14, profY, pageWidth - 28, 34, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(20, 35, 45);
    const displayName = summary.name + (summary.confidential ? '  [CONFIDENTIAL]' : '');
    doc.text(displayName, 20, profY + 8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(70, 85, 95);
    const displayStudentId = summary.confidential ? maskStudentId(summary.studentId, true) : summary.studentId;
    doc.text(`Student ID Number: ${displayStudentId}`, 20, profY + 15);
    doc.text(`Academic Program: ${summary.program || 'OSC Duty Scholar'}`, 20, profY + 21);
    doc.text(
      `Classification: ${summary.affiliationType === 'Both' ? 'Scholar & Volunteer' : summary.affiliationType || 'Scholar'}`,
      20,
      profY + 27
    );

    // Clearance Status Badge on the right of profile card
    const badgeX = pageWidth - 66;
    const badgeColor = isMet ? [16, 125, 75] : [200, 110, 20];
    doc.setFillColor(badgeColor[0], badgeColor[1], badgeColor[2]);
    doc.roundedRect(badgeX, profY + 6, 46, 22, 2, 2, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(255, 255, 255);
    doc.text(isMet ? 'DUTY GOAL CLEARED' : 'DUTY IN PROGRESS', badgeX + 4, profY + 12);

    doc.setFontSize(12);
    doc.text(`${summary.totalHoursDisplay} / ${goal}h`, badgeX + 4, profY + 19);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.text(`${pct}% Requirement Fulfilled`, badgeX + 4, profY + 25);

    // 4 Metric cards
    const cardY = 82;
    const cardW = (pageWidth - 28 - 9) / 4;
    const cardH = 15;

    const lunchH = Math.floor((summary.totalLunchDeductedMinutes || 0) / 60);
    const lunchM = (summary.totalLunchDeductedMinutes || 0) % 60;
    const lunchDisp = (summary.totalLunchDeductedMinutes || 0) > 0 ? `${lunchH}h ${lunchM}m` : '0m';

    const cards = [
      { label: 'NET RENDERED HOURS', val: summary.totalHoursDisplay },
      { label: 'REQUIRED GOAL', val: `${goal} Hours` },
      { label: 'COMPLETED SHIFTS', val: `${summary.completedShiftsCount} Sessions` },
      { label: 'LUNCH EXCLUDED (12-1PM)', val: lunchDisp },
    ];

    cards.forEach((c, i) => {
      const cx = 14 + i * (cardW + 3);
      doc.setFillColor(250, 252, 252);
      doc.setDrawColor(220, 228, 230);
      doc.roundedRect(cx, cardY, cardW, cardH, 1.5, 1.5, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(110, 120, 130);
      doc.text(c.label, cx + 3, cardY + 5);

      doc.setFontSize(10);
      doc.setTextColor(16, 110, 80);
      doc.text(c.val, cx + 3, cardY + 11.5);
    });

    // Session History Table
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(24, 34, 40);
    doc.text('RECORDED DUTY SESSIONS BREAKDOWN (EXCL. 12:00 PM – 1:00 PM LUNCH BREAK)', 14, 104);

    const sessionColumns = [
      { header: '#', dataKey: 'index' },
      { header: 'Duty Date', dataKey: 'date' },
      { header: 'Time In', dataKey: 'timeIn' },
      { header: 'Time Out', dataKey: 'timeOut' },
      { header: 'Net Duration', dataKey: 'duration' },
      { header: 'Lunch Deducted', dataKey: 'lunch' },
      { header: 'Verification', dataKey: 'method' },
      { header: 'Notes / Station', dataKey: 'notes' },
    ];

    const sessionRows = (summary.sessions || []).map((s, idx) => {
      let resolvedIn = s.timeIn;
      let resolvedOut = s.timeOut;
      let resolvedDuration = s.durationDisplay;
      let lunchMinutes = s.lunchDeductedMinutes || 0;

      // Always retrieve best known details from the log itself
      if (s.logId) {
        const log = attendanceService.getLogs().find((l) => l.id === s.logId);
        if (log) {
          const times = attendanceService.getLogTimeDetails(log);
          if (times.timeIn && times.timeIn !== '—') resolvedIn = times.timeIn;
          if (times.timeOut && times.timeOut !== '—') resolvedOut = times.timeOut;
          if (times.durationDisplay) resolvedDuration = times.durationDisplay;
          lunchMinutes = times.lunchDeductedMinutes;
        }
      }

      // Ensure timeIn is never empty or '—'
      if (!resolvedIn || resolvedIn === '—') {
        const outD = parseTimeToDate(s.date, resolvedOut || '');
        if (outD && s.durationMinutes && s.durationMinutes > 0) {
          const startMs = new Date(outD.getTime() - (s.durationMinutes + lunchMinutes) * 60 * 1000);
          resolvedIn = formatTimeDisplay(startMs);
        } else if (outD) {
          const startHour = outD.getHours() >= 13 ? 13 : 8;
          const inD = new Date(outD.getFullYear(), outD.getMonth(), outD.getDate(), startHour, 0, 0);
          resolvedIn = formatTimeDisplay(inD);
        } else {
          resolvedIn = '08:00:00 AM';
        }
      }

      // If resolvedIn and resolvedOut are identical (e.g. 03:30:00 PM), infer start hour
      if (resolvedIn && resolvedOut && resolvedIn === resolvedOut) {
        const outD = parseTimeToDate(s.date, resolvedOut);
        if (outD) {
          const startHour = outD.getHours() >= 13 ? 13 : 8;
          const inD = new Date(outD.getFullYear(), outD.getMonth(), outD.getDate(), startHour, 0, 0);
          resolvedIn = formatTimeDisplay(inD);
        }
      }

      // Strictly calculate net duration and lunch exclusion from resolvedIn and resolvedOut
      if (resolvedIn && resolvedOut && resolvedIn !== '—' && resolvedOut !== '—' && resolvedIn !== resolvedOut) {
        const calc = calculateDutyDuration(resolvedIn, resolvedOut, resolvedIn, resolvedOut);
        if (calc.minutes > 0) {
          resolvedDuration = calc.display;
          lunchMinutes = calc.lunchDeductedMinutes;
        }
      }

      return {
        index: (idx + 1).toString(),
        date: s.date,
        timeIn: resolvedIn || '08:00:00 AM',
        timeOut: resolvedOut || '—',
        duration: resolvedDuration || '—',
        lunch: lunchMinutes > 0 ? `${lunchMinutes}m excluded` : '0m (no overlap)',
        method: s.method === 'QR_SCAN' ? 'QR Station Scan' : 'Manual Entry',
        notes: s.notes || 'Normal front desk shift',
      };
    });

    autoTable(doc, {
      startY: 108,
      columns: sessionColumns,
      body: sessionRows.length > 0 ? sessionRows : [
        { index: '—', date: 'No shift records found', timeIn: '—', timeOut: '—', duration: '0m', lunch: '0m', method: '—', notes: 'No attendance logs recorded in selected period.' }
      ],
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 8,
        cellPadding: 2.2,
        textColor: [35, 45, 50],
        lineColor: [225, 230, 232],
        lineWidth: 0.15,
        valign: 'middle',
      },
      headStyles: {
        fillColor: [16, 85, 60],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 8,
        halign: 'left',
      },
      columnStyles: {
        index: { halign: 'center', cellWidth: 8 },
        date: { cellWidth: 24 },
        timeIn: { halign: 'center', cellWidth: 24, fontStyle: 'bold', textColor: [16, 120, 70] },
        timeOut: { halign: 'center', cellWidth: 24, fontStyle: 'bold', textColor: [20, 105, 140] },
        duration: { halign: 'center', fontStyle: 'bold', cellWidth: 26, textColor: [16, 110, 80] },
        lunch: { halign: 'center', cellWidth: 24 },
        method: { cellWidth: 24 },
        notes: { cellWidth: 32 },
      },
      alternateRowStyles: {
        fillColor: [250, 252, 252],
      },
      margin: { left: 14, right: 14, bottom: 35 },
    });

    // Formal Certification and Signatures at Bottom
    const finalY = (doc as any).lastAutoTable?.finalY || 180;
    if (finalY > pageHeight - 45) {
      doc.addPage();
    }
    const sigY = finalY > pageHeight - 45 ? 30 : Math.max(finalY + 12, pageHeight - 42);

    // Attestation Text
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(90, 105, 115);
    doc.text(
      'This official document certifies that the duty hours and session logs recorded above have been validated by the Office of Strategic Communications attendance station.',
      pageWidth / 2,
      sigY,
      { align: 'center' }
    );

    const signatories = settingsService.getSignatories();
    const orgConfig = settingsService.getOrgConfig();

    // Signature lines
    const sigColW = 68;
    doc.setDrawColor(180, 190, 195);
    doc.line(16, sigY + 16, 16 + sigColW, sigY + 16);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(40, 50, 60);
    doc.text(summary.name, 16, sigY + 20);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 115, 125);
    doc.text(signatories.preparerLabel || 'PREPARED BY (STUDENT)', 16, sigY + 24);

    const rightSigX = pageWidth - 16 - sigColW;
    doc.line(rightSigX, sigY + 16, rightSigX + sigColW, sigY + 16);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(40, 50, 60);
    doc.text(signatories.officeLeadName || 'Kristoffer John Panem', rightSigX, sigY + 20);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(80, 95, 105);
    doc.text(signatories.officeLeadTitle || 'OFFICE LEAD CLEARANCE APPROVAL', rightSigX, sigY + 24);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 115, 125);
    doc.text(signatories.officeDepartmentName || orgConfig.officeName || 'Office of Strategic Communications', rightSigX, sigY + 28);

    // Footers
    const totalPages = doc.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
      doc.setPage(i);
      doc.setDrawColor(220, 225, 228);
      doc.line(14, pageHeight - 10, pageWidth - 14, pageHeight - 10);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(130, 140, 145);
      doc.text('Office of Strategic Communications (OSC) • Official Duty Accomplishment Record (12PM–1PM Lunch Excluded)', 14, pageHeight - 6);
      doc.text(`Page ${i} of ${totalPages}`, pageWidth - 26, pageHeight - 6);
    }

    return doc;
  },

  /**
   * Generates and downloads an Individual Scholar Duty Certificate & Hours Transcript in PDF format
   */
  generateScholarIndividualReportPDF(
    summary: ScholarDutySummary,
    period = 'Current Semester',
    systemTargetGoalHours = 50
  ) {
    const doc = this.buildScholarIndividualReportPDFDoc(summary, period, systemTargetGoalHours);
    const cleanName = summary.name.replace(/[^a-zA-Z0-9_\- ]/g, '').replace(/\s+/g, '_');
    doc.save(`OSC_Duty_Transcript_${summary.studentId}_${cleanName}.pdf`);
  },

  /**
   * Exports all scholar individual shift breakdown transcripts in one click as a single ZIP file,
   * maintaining individual per-name filenames: OSC_Duty_Transcript_[StudentID]_[Name].pdf
   */
  async exportAllShiftBreakdownReportsZIP(
    summaries: ScholarDutySummary[],
    period = 'Current Semester',
    systemTargetGoalHours = 50,
    onProgress?: (current: number, total: number, name: string) => void
  ): Promise<void> {
    if (!summaries || summaries.length === 0) return;

    const zip = new JSZip();
    const folder = zip.folder('OSC_Scholar_Shift_Breakdowns');

    for (let i = 0; i < summaries.length; i++) {
      const summary = summaries[i];
      if (onProgress) {
        onProgress(i + 1, summaries.length, summary.name);
      }

      try {
        const doc = this.buildScholarIndividualReportPDFDoc(summary, period, systemTargetGoalHours);
        const arrayBuffer = doc.output('arraybuffer');
        const cleanName = summary.name.replace(/[^a-zA-Z0-9_\- ]/g, '').replace(/\s+/g, '_');
        const filename = `OSC_Duty_Transcript_${summary.studentId}_${cleanName}.pdf`;
        folder?.file(filename, arrayBuffer);
      } catch (err) {
        console.error(`Failed to generate individual shift breakdown PDF for ${summary.name}:`, err);
      }
    }

    const content = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(content);
    const link = document.createElement('a');
    link.href = url;
    const todayDate = new Date().toISOString().split('T')[0];
    link.download = `OSC_All_Shift_Breakdown_Reports_${todayDate}.zip`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  },

  /**
   * Sequentially downloads individual PDF files per scholar directly to the browser Downloads folder
   */
  async downloadAllShiftBreakdownReportsSequentially(
    summaries: ScholarDutySummary[],
    period = 'Current Semester',
    systemTargetGoalHours = 50,
    onProgress?: (current: number, total: number, name: string) => void
  ): Promise<void> {
    for (let i = 0; i < summaries.length; i++) {
      const summary = summaries[i];
      if (onProgress) {
        onProgress(i + 1, summaries.length, summary.name);
      }
      this.generateScholarIndividualReportPDF(summary, period, systemTargetGoalHours);
      // Brief pause to allow the browser download manager to process without pop-up blocking
      await new Promise((r) => setTimeout(r, 350));
    }
  },
};

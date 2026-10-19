import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { AttendanceLog, ScholarDutySummary } from '../types';
import { attendanceService } from './attendanceService';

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
    // Top banner line
    doc.setFillColor(16, 120, 85); // Emerald green
    doc.rect(0, 0, pageWidth, 5, 'F');

    // Header container
    doc.setFillColor(248, 250, 250);
    doc.rect(14, 10, pageWidth - 28, 26, 'F');
    doc.setDrawColor(210, 220, 220);
    doc.rect(14, 10, pageWidth - 28, 26, 'S');

    // Office & Report Titles
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(16, 120, 85);
    doc.text('OFFICE OF STRATEGIC COMMUNICATIONS (OSC) • DUTY SCHOLARS MANAGEMENT SYSTEM', 18, 16);

    doc.setFontSize(14);
    doc.setTextColor(24, 34, 40);
    doc.text('DUTY HOURS SUMMARY & CLEARANCE ACCOMPLISHMENT REPORT', 18, 23);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(90, 105, 115);
    const periodDisplay = period === 'all' ? 'All Historic Records' : period.replace('-', ' ').toUpperCase();
    doc.text(
      `Reporting Scope: ${periodDisplay}  |  Duty Goal: ${systemTargetGoalHours}h  |  Lunch Break Policy: 12:00 PM – 1:00 PM excluded from duty hours`,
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
        label: 'TOTAL DUTY HOURS RENDERED',
        value: `${totalHours}h ${remainingMins}m`,
        sub: `${(totalMinutes / 60).toFixed(1)} decimal hours total`,
        fill: [243, 248, 252],
        border: [190, 215, 235],
        color: [20, 95, 160],
      },
      {
        label: 'COMPLETED DUTY SHIFTS',
        value: `${totalShifts} Shifts`,
        sub: 'Clocked In & Out successfully',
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
    // 3. MAIN TABLE OF SCHOLARS WITH ORGANIZED COLUMN STRUCTURE
    // -------------------------------------------------------------
    const tableColumns = [
      { header: '#', dataKey: 'index' },
      { header: 'Scholar Name', dataKey: 'name' },
      { header: 'Student ID', dataKey: 'studentId' },
      { header: 'Classification', dataKey: 'affiliation' },
      { header: 'Program / Academic Course', dataKey: 'program' },
      { header: 'Completed Shifts', dataKey: 'shifts' },
      { header: 'Total Duty Hours', dataKey: 'hours' },
      { header: 'Target Goal', dataKey: 'goal' },
      { header: 'Clearance Status', dataKey: 'status' },
      { header: 'Current Desk State', dataKey: 'current' },
    ];

    const tableRows = summaries.map((s, index) => {
      const goal = s.targetDutyHours || systemTargetGoalHours;
      const isMet = s.totalMinutes >= goal * 60;
      const pct = Math.min(100, Math.round((s.totalMinutes / (goal * 60)) * 100));
      const statusText = isMet ? `[CLEARED] ${pct}% (${s.totalHoursDisplay})` : `In Progress: ${pct}% (${s.totalHoursDisplay} / ${goal}h)`;

      return {
        index: (index + 1).toString(),
        name: s.name,
        studentId: s.studentId,
        affiliation: s.affiliationType === 'Both' ? 'Scholar & Volunteer' : s.affiliationType || 'Scholar',
        program: s.program || 'OSC Duty Scholar',
        shifts: `${s.completedShiftsCount} shifts`,
        hours: s.totalHoursDisplay,
        goal: `${goal} hrs`,
        status: statusText,
        current: s.isCurrentlyOnDuty ? `On Duty (In: ${s.activeSince || 'Now'})` : 'Off Duty',
      };
    });

    autoTable(doc, {
      startY: 60,
      columns: tableColumns,
      body: tableRows,
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 8,
        cellPadding: 2.5,
        textColor: [35, 45, 50],
        lineColor: [225, 230, 232],
        lineWidth: 0.15,
        valign: 'middle',
      },
      headStyles: {
        fillColor: [16, 85, 60], // Institutional dark green
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 8,
        halign: 'left',
      },
      columnStyles: {
        index: { halign: 'center', cellWidth: 9 },
        name: { fontStyle: 'bold', cellWidth: 38 },
        studentId: { cellWidth: 26 },
        affiliation: { cellWidth: 26 },
        program: { cellWidth: 42 },
        shifts: { halign: 'center', cellWidth: 20 },
        hours: { halign: 'center', fontStyle: 'bold', cellWidth: 22 },
        goal: { halign: 'center', cellWidth: 16 },
        status: { cellWidth: 44 },
        current: { cellWidth: 26 },
      },
      alternateRowStyles: {
        fillColor: [250, 252, 252],
      },
      didParseCell: (data) => {
        // Highlight status cell based on Cleared vs In Progress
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
    // Find final Y position after table
    const finalY = (doc as any).lastAutoTable?.finalY || 160;
    const signY = finalY + 12 < pageHeight - 32 ? finalY + 12 : pageHeight - 32;

    // Check if we need a new page for signatures
    if (finalY > pageHeight - 32) {
      doc.addPage();
    }

    const effectiveSignY = finalY > pageHeight - 32 ? 25 : signY;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(60, 75, 85);

    // Left Signature: Prepared by
    const sigColWidth = 75;
    doc.setDrawColor(180, 190, 195);
    doc.line(18, effectiveSignY + 10, 18 + sigColWidth, effectiveSignY + 10);
    doc.text('PREPARED & VERIFIED BY:', 18, effectiveSignY + 14);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 115, 125);
    doc.text('OSC Duty Scholar Attendance Supervisor', 18, effectiveSignY + 18);
    doc.text('Date: ________________________', 18, effectiveSignY + 22);

    // Right Signature: Approved by
    const rightX = pageWidth - 18 - sigColWidth;
    doc.line(rightX, effectiveSignY + 10, rightX + sigColWidth, effectiveSignY + 10);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(60, 75, 85);
    doc.text('CERTIFIED & APPROVED BY:', rightX, effectiveSignY + 14);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 115, 125);
    doc.text('Director, Office of Strategic Communications', rightX, effectiveSignY + 18);
    doc.text('Date: ________________________', rightX, effectiveSignY + 22);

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
        'Office of Strategic Communications (OSC) • Duty Scholars Management System • Official Accomplishment Report',
        14,
        pageHeight - 6
      );
      doc.text(
        `Page ${i} of ${totalPages}`,
        pageWidth - 26,
        pageHeight - 6
      );
    }

    // Download the PDF file directly to client
    const safePeriod = period.replace(/[^a-zA-Z0-9_-]/g, '_');
    doc.save(`OSC_Duty_Hours_Summary_Report_${safePeriod}.pdf`);
  },

  /**
   * Generates and downloads an Official Daily / Filtered Attendance Log Sheet in PDF format
   */
  generateAttendanceLogsPDF(
    logs: AttendanceLog[],
    filterScopeText = 'All Records'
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

    // Top banner
    doc.setFillColor(16, 120, 85);
    doc.rect(0, 0, pageWidth, 5, 'F');

    // Header container
    doc.setFillColor(248, 250, 250);
    doc.rect(14, 10, pageWidth - 28, 25, 'F');
    doc.setDrawColor(210, 220, 220);
    doc.rect(14, 10, pageWidth - 28, 25, 'S');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(16, 120, 85);
    doc.text('OFFICE OF STRATEGIC COMMUNICATIONS (OSC) • DUTY ATTENDANCE SYSTEM', 18, 16);

    doc.setFontSize(14);
    doc.setTextColor(24, 34, 40);
    doc.text('OFFICIAL DUTY ATTENDANCE LOG SHEET (TIME IN & TIME OUT)', 18, 23);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(90, 105, 115);
    doc.text(`Scope: ${filterScopeText}  |  Total Records: ${logs.length}  |  12PM–1PM Lunch Excluded  |  Exported: ${generatedAt}`, 18, 29);

    // Document Badge
    doc.setFillColor(24, 34, 40);
    doc.roundedRect(pageWidth - 56, 14, 38, 7, 1.5, 1.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(255, 255, 255);
    doc.text('LOG ARCHIVE', pageWidth - 50, 18.8);

    // KPI Summary
    const timeInCount = logs.filter((l) => l.action === 'TIME IN').length;
    const timeOutCount = logs.filter((l) => l.action === 'TIME OUT').length;
    const totalMinutes = logs.reduce((acc, curr) => acc + (curr.durationMinutes || 0), 0);
    const totalHours = Math.floor(totalMinutes / 60);
    const remMins = totalMinutes % 60;

    const kpiY = 38;
    const kpiWidth = (pageWidth - 28 - 9) / 4;
    const kpiHeight = 14;

    const metrics = [
      { label: 'ATTENDANCE ENTRIES', val: `${logs.length} Logs`, sub: 'Matching selected filter' },
      { label: 'TIME IN SCANS', val: `${timeInCount} Clock-ins`, sub: 'Entry records logged' },
      { label: 'TIME OUT SCANS', val: `${timeOutCount} Clock-outs`, sub: 'Exit records logged' },
      { label: 'DUTY TIME RENDERED', val: `${totalHours}h ${remMins}m`, sub: `${totalMinutes} total shift mins` },
    ];

    metrics.forEach((m, idx) => {
      const x = 14 + idx * (kpiWidth + 3);
      doc.setFillColor(245, 248, 248);
      doc.setDrawColor(215, 225, 228);
      doc.roundedRect(x, kpiY, kpiWidth, kpiHeight, 1.5, 1.5, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(110, 120, 130);
      doc.text(m.label, x + 3.5, kpiY + 4.5);

      doc.setFontSize(10.5);
      doc.setTextColor(16, 110, 80);
      doc.text(m.val, x + 3.5, kpiY + 9.5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(120, 130, 140);
      doc.text(m.sub, x + 3.5, kpiY + 13);
    });

    // Table
    const columns = [
      { header: '#', dataKey: 'index' },
      { header: 'Date', dataKey: 'date' },
      { header: 'Scholar Name', dataKey: 'scholarName' },
      { header: 'Student ID', dataKey: 'studentId' },
      { header: 'Classification', dataKey: 'affiliation' },
      { header: 'Program', dataKey: 'program' },
      { header: 'Time In', dataKey: 'timeIn' },
      { header: 'Time Out', dataKey: 'timeOut' },
      { header: 'Duration', dataKey: 'duration' },
      { header: 'Method', dataKey: 'method' },
      { header: 'Admin Remarks', dataKey: 'notes' },
    ];

    const rows = logs.map((log, idx) => {
      const times = attendanceService.getLogTimeDetails(log);
      return {
        index: (idx + 1).toString(),
        date: log.date,
        scholarName: log.scholarName,
        studentId: log.studentId,
        affiliation: log.affiliationType === 'Both' ? 'Scholar & Volunteer' : log.affiliationType || 'Scholar',
        program: log.program || log.assignedShift || 'OSC Duty',
        timeIn: times.timeIn,
        timeOut: times.timeOut || (times.isOnDuty ? 'ACTIVE ON DUTY' : '—'),
        duration: log.durationDisplay || (times.isOnDuty ? 'In Progress' : '—'),
        method: log.method === 'QR_SCAN' ? 'QR Station' : 'Manual',
        notes: log.notes || '—',
      };
    });

    autoTable(doc, {
      startY: 56,
      columns,
      body: rows,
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
        fillColor: [20, 75, 55],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 8,
        halign: 'left',
      },
      columnStyles: {
        index: { halign: 'center', cellWidth: 8 },
        date: { cellWidth: 20 },
        scholarName: { fontStyle: 'bold', cellWidth: 36 },
        studentId: { cellWidth: 24 },
        affiliation: { cellWidth: 24 },
        program: { cellWidth: 36 },
        timeIn: { halign: 'center', cellWidth: 22 },
        timeOut: { halign: 'center', cellWidth: 24 },
        duration: { halign: 'center', fontStyle: 'bold', cellWidth: 20 },
        method: { halign: 'center', cellWidth: 18 },
        notes: { cellWidth: 36 },
      },
      alternateRowStyles: {
        fillColor: [250, 252, 252],
      },
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.dataKey === 'timeIn') {
          data.cell.styles.textColor = [16, 120, 70];
          data.cell.styles.fontStyle = 'bold';
        }
        if (data.section === 'body' && data.column.dataKey === 'timeOut') {
          const raw = String(data.cell.raw || '');
          if (raw === 'ACTIVE ON DUTY') {
            data.cell.styles.textColor = [16, 125, 65];
            data.cell.styles.fontStyle = 'bold';
          } else if (raw !== '—') {
            data.cell.styles.textColor = [20, 105, 140];
            data.cell.styles.fontStyle = 'bold';
          }
        }
      },
      margin: { left: 14, right: 14, bottom: 20 },
    });

    // Page numbering and footer
    const totalPages = doc.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
      doc.setPage(i);
      doc.setDrawColor(220, 225, 228);
      doc.line(14, pageHeight - 8, pageWidth - 14, pageHeight - 8);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(130, 140, 145);
      doc.text(
        'Office of Strategic Communications (OSC) • Duty Attendance Records • Official Audit Log',
        14,
        pageHeight - 4.5
      );
      doc.text(`Page ${i} of ${totalPages}`, pageWidth - 26, pageHeight - 4.5);
    }

    doc.save(`OSC_Attendance_Log_Sheet_${new Date().toISOString().split('T')[0]}.pdf`);
  },

  /**
   * Generates and downloads an Individual Scholar Duty Certificate & Hours Transcript in PDF format
   */
  generateScholarIndividualReportPDF(
    summary: ScholarDutySummary,
    period = 'Current Semester',
    systemTargetGoalHours = 50
  ) {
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
    doc.text(`Official System Verification (12PM–1PM Lunch Break Excluded) • Generated on ${generatedAt}`, 18, 36);

    // Profile Card Box
    const profY = 44;
    doc.setFillColor(245, 248, 248);
    doc.setDrawColor(200, 215, 215);
    doc.roundedRect(14, profY, pageWidth - 28, 34, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(20, 35, 45);
    doc.text(summary.name, 20, profY + 8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(70, 85, 95);
    doc.text(`Student ID Number: ${summary.studentId}`, 20, profY + 15);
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

    const cards = [
      { label: 'RENDERED HOURS', val: summary.totalHoursDisplay },
      { label: 'REQUIRED GOAL', val: `${goal} Hours` },
      { label: 'COMPLETED SHIFTS', val: `${summary.completedShiftsCount} Sessions` },
      { label: 'CURRENT STATUS', val: summary.isCurrentlyOnDuty ? 'ON DUTY' : 'OFF DUTY' },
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
    doc.text('RECORDED DUTY SESSIONS BREAKDOWN', 14, 104);

    const sessionColumns = [
      { header: '#', dataKey: 'index' },
      { header: 'Duty Date', dataKey: 'date' },
      { header: 'Time In', dataKey: 'timeIn' },
      { header: 'Time Out', dataKey: 'timeOut' },
      { header: 'Duration Rendered', dataKey: 'duration' },
      { header: 'Verification', dataKey: 'method' },
      { header: 'Notes / Station', dataKey: 'notes' },
    ];

    const sessionRows = (summary.sessions || []).map((s, idx) => ({
      index: (idx + 1).toString(),
      date: s.date,
      timeIn: s.timeIn,
      timeOut: s.timeOut || '—',
      duration: s.durationDisplay || '—',
      method: s.method === 'QR_SCAN' ? 'QR Station Scan' : 'Manual Entry',
      notes: s.notes || 'Normal front desk shift',
    }));

    autoTable(doc, {
      startY: 108,
      columns: sessionColumns,
      body: sessionRows.length > 0 ? sessionRows : [
        { index: '—', date: 'No shift records found', timeIn: '—', timeOut: '—', duration: '0m', method: '—', notes: 'No attendance logs recorded in selected period.' }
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
        date: { cellWidth: 26 },
        timeIn: { halign: 'center', cellWidth: 26, fontStyle: 'bold', textColor: [16, 120, 70] },
        timeOut: { halign: 'center', cellWidth: 26, fontStyle: 'bold', textColor: [20, 105, 140] },
        duration: { halign: 'center', fontStyle: 'bold', cellWidth: 28 },
        method: { cellWidth: 28 },
        notes: { cellWidth: 40 },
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
      14,
      sigY
    );

    // Signature lines
    const sigColW = 68;
    doc.setDrawColor(180, 190, 195);
    doc.line(16, sigY + 16, 16 + sigColW, sigY + 16);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(50, 65, 75);
    doc.text('CERTIFIED BY ATTENDANCE SUPERVISOR:', 16, sigY + 20);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 115, 125);
    doc.text('Signature over Printed Name', 16, sigY + 24);

    const rightSigX = pageWidth - 16 - sigColW;
    doc.line(rightSigX, sigY + 16, rightSigX + sigColW, sigY + 16);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(50, 65, 75);
    doc.text('OFFICE HEAD CLEARANCE APPROVAL:', rightSigX, sigY + 20);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 115, 125);
    doc.text('Director, Strategic Communications', rightSigX, sigY + 24);

    // Footers
    const totalPages = doc.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
      doc.setPage(i);
      doc.setDrawColor(220, 225, 228);
      doc.line(14, pageHeight - 10, pageWidth - 14, pageHeight - 10);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(130, 140, 145);
      doc.text('Office of Strategic Communications (OSC) • Official Duty Accomplishment Record', 14, pageHeight - 6);
      doc.text(`Page ${i} of ${totalPages}`, pageWidth - 26, pageHeight - 6);
    }

    doc.save(`OSC_Duty_Transcript_${summary.studentId}_${summary.name.replace(/\s+/g, '_')}.pdf`);
  },
};

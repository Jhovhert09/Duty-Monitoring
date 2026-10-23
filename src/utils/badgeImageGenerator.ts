import JSZip from 'jszip';
import { Scholar } from '../types';
import { generateQRDataUrl } from './qrGenerator';

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (e) => reject(e);
    img.src = src;
  });
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/**
 * Renders an official, high-resolution individual ID Badge for a scholar onto a Canvas
 * Dimensions: 640 x 960 px (crisp 300 DPI 2:3 vertical ID card aspect ratio)
 */
export async function renderScholarBadgeToCanvas(scholar: Scholar): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  const width = 640;
  const height = 960;
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not get 2D canvas context');

  // Smooth rendering
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // 1. Background (White Card with slight rounded aesthetic)
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  // Outer border & frame
  ctx.strokeStyle = scholar.archived ? '#f59e0b' : '#10b981';
  ctx.lineWidth = 14;
  roundRect(ctx, 7, 7, width - 14, height - 14, 28);
  ctx.stroke();

  // Thin inner border
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 2;
  roundRect(ctx, 18, 18, width - 36, height - 36, 20);
  ctx.stroke();

  // 2. Top Header Accent Banner
  const headerGradient = ctx.createLinearGradient(20, 20, width - 20, 110);
  if (scholar.archived) {
    headerGradient.addColorStop(0, '#78350f');
    headerGradient.addColorStop(1, '#92400e');
  } else {
    headerGradient.addColorStop(0, '#064e3b');
    headerGradient.addColorStop(1, '#065f46');
  }
  ctx.fillStyle = headerGradient;
  ctx.beginPath();
  ctx.moveTo(20, 20);
  ctx.lineTo(width - 20, 20);
  ctx.lineTo(width - 20, 100);
  ctx.lineTo(20, 100);
  ctx.closePath();
  ctx.fill();

  // Header Typography
  ctx.textAlign = 'center';
  ctx.fillStyle = '#a7f3d0';
  ctx.font = 'bold 13px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  ctx.letterSpacing = '2px';
  ctx.fillText('OFFICE OF STRATEGIC COMMUNICATIONS', width / 2, 48);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
  ctx.letterSpacing = '1px';
  ctx.fillText('DUTY SCHOLAR CREDENTIAL', width / 2, 80);

  let currentY = 118;

  // 3. Archived Warning Banner if applicable
  if (scholar.archived) {
    ctx.fillStyle = '#fef3c7';
    roundRect(ctx, 40, currentY, width - 80, 34, 8);
    ctx.fill();
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.5;
    roundRect(ctx, 40, currentY, width - 80, 34, 8);
    ctx.stroke();

    ctx.fillStyle = '#92400e';
    ctx.font = 'bold 12px ui-monospace, SFMono-Regular, Menlo, Monaco, monospace';
    ctx.letterSpacing = '1px';
    ctx.fillText('ARCHIVED ACCOUNT • QR INACTIVE', width / 2, currentY + 22);

    currentY += 46;
  } else {
    currentY += 12;
  }

  // 4. Generate & Draw QR Code
  const qrSize = 320;
  const qrX = (width - qrSize) / 2;
  const qrY = currentY;

  // QR Container Background Box
  ctx.fillStyle = '#f8fafc';
  roundRect(ctx, qrX - 12, qrY - 12, qrSize + 24, qrSize + 24, 16);
  ctx.fill();
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 2;
  roundRect(ctx, qrX - 12, qrY - 12, qrSize + 24, qrSize + 24, 16);
  ctx.stroke();

  try {
    const qrDataUrl = await generateQRDataUrl(scholar.qrPayload, {
      width: qrSize,
      margin: 1,
      errorCorrectionLevel: 'H',
    });
    const qrImg = await loadImage(qrDataUrl);
    ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);

    // If archived, overlay a subtle watermark badge over the QR
    if (scholar.archived) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
      roundRect(ctx, qrX, qrY, qrSize, qrSize, 8);
      ctx.fill();

      ctx.fillStyle = '#f59e0b';
      roundRect(ctx, qrX + 40, qrY + qrSize / 2 - 20, qrSize - 80, 40, 8);
      ctx.fill();

      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 14px ui-monospace, monospace';
      ctx.letterSpacing = '1px';
      ctx.fillText('QR INACTIVE', width / 2, qrY + qrSize / 2 + 5);
    }
  } catch (err) {
    console.error('Failed to draw QR image on badge canvas:', err);
  }

  currentY = qrY + qrSize + 26;

  // 5. Scholar Avatar Photo (Enlarged for clear portrait visibility)
  const avatarRadius = 65;
  const avatarY = currentY + avatarRadius;

  if (scholar.photoUrl) {
    try {
      const avatarImg = await loadImage(scholar.photoUrl);
      ctx.save();
      ctx.beginPath();
      ctx.arc(width / 2, avatarY, avatarRadius, 0, Math.PI * 2, true);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(
        avatarImg,
        width / 2 - avatarRadius,
        avatarY - avatarRadius,
        avatarRadius * 2,
        avatarRadius * 2
      );
      ctx.restore();

      // Avatar Ring
      ctx.beginPath();
      ctx.arc(width / 2, avatarY, avatarRadius, 0, Math.PI * 2, true);
      ctx.strokeStyle = scholar.archived ? '#f59e0b' : '#059669';
      ctx.lineWidth = 5;
      ctx.stroke();
    } catch {
      // Draw initial fallback if image fails
      drawInitialAvatar(ctx, scholar, width / 2, avatarY, avatarRadius);
    }
  } else {
    drawInitialAvatar(ctx, scholar, width / 2, avatarY, avatarRadius);
  }

  currentY = avatarY + avatarRadius + 26;

  // 6. Scholar Full Name
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 26px system-ui, -apple-system, sans-serif';
  ctx.letterSpacing = '0px';
  ctx.fillText(scholar.name, width / 2, currentY);

  currentY += 28;

  // 7. Student ID Number
  ctx.fillStyle = '#475569';
  ctx.font = '600 16px ui-monospace, SFMono-Regular, Menlo, Monaco, monospace';
  ctx.fillText(`ID: ${scholar.studentId}`, width / 2, currentY);

  currentY += 32;

  // 8. Affiliation / Role Pill & Program Tag
  const affiliation = scholar.affiliationType || 'Scholar';
  const roleLabel = affiliation === 'Both' ? 'Scholar & Volunteer' : affiliation;

  ctx.font = 'bold 12px ui-monospace, SFMono-Regular, Menlo, Monaco, monospace';
  const roleWidth = ctx.measureText(roleLabel.toUpperCase()).width + 24;

  let roleBg = '#ecfdf5';
  let roleBorder = '#6ee7b7';
  let roleText = '#065f46';

  if (affiliation === 'Volunteer') {
    roleBg = '#f0f9ff';
    roleBorder = '#7dd3fc';
    roleText = '#0369a1';
  } else if (affiliation === 'Both') {
    roleBg = '#faf5ff';
    roleBorder = '#d8b4fe';
    roleText = '#6b21a8';
  }

  // Draw Role Pill
  const pillHeight = 26;
  const pillY = currentY - 18;
  const pillX = width / 2 - roleWidth / 2;

  ctx.fillStyle = roleBg;
  roundRect(ctx, pillX, pillY, roleWidth, pillHeight, 13);
  ctx.fill();
  ctx.strokeStyle = roleBorder;
  ctx.lineWidth = 1.5;
  roundRect(ctx, pillX, pillY, roleWidth, pillHeight, 13);
  ctx.stroke();

  ctx.fillStyle = roleText;
  ctx.fillText(roleLabel.toUpperCase(), width / 2, currentY - 1);

  currentY += 22;

  // Degree Program & Duty Goal
  ctx.fillStyle = '#334155';
  ctx.font = '500 14px system-ui, -apple-system, sans-serif';
  ctx.fillText(scholar.program || 'OSC Duty Scholar', width / 2, currentY);

  currentY += 22;

  ctx.fillStyle = '#64748b';
  ctx.font = '600 13px ui-monospace, monospace';
  ctx.fillText(`Semester Goal: ${scholar.targetDutyHours || 50} Duty Hours`, width / 2, currentY);

  // 9. Footer Security Strip
  const footerY = height - 45;
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(40, footerY - 15);
  ctx.lineTo(width - 40, footerY - 15);
  ctx.stroke();

  ctx.fillStyle = '#94a3b8';
  ctx.font = '500 11px ui-monospace, monospace';
  ctx.letterSpacing = '1px';
  ctx.fillText(`TOKEN: ${scholar.id} • OFFICIAL OSC ATTENDANCE CREDENTIAL`, width / 2, footerY + 5);

  return canvas;
}

function drawInitialAvatar(
  ctx: CanvasRenderingContext2D,
  scholar: Scholar,
  x: number,
  y: number,
  radius: number
) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2, true);
  ctx.fillStyle = scholar.archived ? '#d97706' : '#059669';
  ctx.fill();
  ctx.strokeStyle = scholar.archived ? '#f59e0b' : '#34d399';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 48px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(scholar.name.charAt(0).toUpperCase(), x, y);
  ctx.textBaseline = 'alphabetic'; // reset
}

/**
 * Downloads a single scholar's badge as an individual PNG file
 */
export async function downloadScholarBadgePNG(scholar: Scholar): Promise<void> {
  const canvas = await renderScholarBadgeToCanvas(scholar);
  const dataUrl = canvas.toDataURL('image/png');
  const cleanName = scholar.name.replace(/\s+/g, '_');
  const filename = `OSC_Badge_${scholar.studentId}_${cleanName}.png`;

  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

/**
 * Exports all given scholars' ID badges into individual PNG files inside a ZIP archive.
 * Also provides a callback for progress tracking (current, total, currentScholarName).
 */
export async function exportAllBadgesToZip(
  scholars: Scholar[],
  onProgress?: (current: number, total: number, name: string) => void
): Promise<void> {
  if (!scholars || scholars.length === 0) return;

  const zip = new JSZip();
  const folder = zip.folder('OSC_ID_Badges_PNG');

  for (let i = 0; i < scholars.length; i++) {
    const scholar = scholars[i];
    if (onProgress) {
      onProgress(i + 1, scholars.length, scholar.name);
    }

    try {
      const canvas = await renderScholarBadgeToCanvas(scholar);
      const dataUrl = canvas.toDataURL('image/png');
      const base64Data = dataUrl.replace(/^data:image\/png;base64,/, '');

      const cleanName = scholar.name.replace(/[^a-zA-Z0-9_\- ]/g, '').replace(/\s+/g, '_');
      const filename = `Badge_${scholar.studentId}_${cleanName}.png`;

      folder?.file(filename, base64Data, { base64: true });
    } catch (err) {
      console.error(`Failed to generate badge PNG for ${scholar.name}:`, err);
    }
  }

  const content = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(content);

  const link = document.createElement('a');
  link.href = url;
  link.download = `OSC_Duty_ID_Badges_PNG_${new Date().toISOString().split('T')[0]}.zip`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Downloads all individual badges as direct PNG files sequentially into the browser downloads
 */
export async function downloadAllBadgesSequentially(
  scholars: Scholar[],
  onProgress?: (current: number, total: number, name: string) => void
): Promise<void> {
  for (let i = 0; i < scholars.length; i++) {
    const scholar = scholars[i];
    if (onProgress) {
      onProgress(i + 1, scholars.length, scholar.name);
    }
    await downloadScholarBadgePNG(scholar);
    // 300ms pause to prevent browser popup blockers from suppressing multiple downloads
    await new Promise((r) => setTimeout(r, 350));
  }
}

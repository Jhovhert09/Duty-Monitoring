import { Scholar } from '../types';

/**
 * Utility functions for Confidential Scholar Account handling and PII protection
 */

export function isScholarConfidential(scholar?: Scholar | null): boolean {
  return !!(scholar && scholar.confidential);
}

/**
 * Masks a Student ID (e.g. "2024-10821" -> "2024-•••••" or "••••-10821")
 */
export function maskStudentId(studentId: string, shouldMask: boolean = true): string {
  if (!shouldMask || !studentId) return studentId;
  const parts = studentId.split('-');
  if (parts.length >= 2) {
    return `${parts[0]}-•••••`;
  }
  if (studentId.length > 4) {
    return `${studentId.slice(0, 4)}••••••`;
  }
  return '••••••••';
}

/**
 * Masks an Email address (e.g. "sofia.reyes@osc.edu" -> "s••••••@osc.edu")
 */
export function maskEmail(email?: string, shouldMask: boolean = true): string {
  if (!shouldMask || !email) return email || '—';
  const parts = email.split('@');
  if (parts.length === 2) {
    const user = parts[0];
    const domain = parts[1];
    const maskedUser = user.length > 2 ? `${user[0]}••••${user[user.length - 1]}` : `${user[0]}•••`;
    return `${maskedUser}@${domain}`;
  }
  return '••••••••@••••.edu';
}

/**
 * Masks a Phone number (e.g. "+63 917 123 4567" -> "+63 917 ••• ••67")
 */
export function maskPhone(phone?: string, shouldMask: boolean = true): string {
  if (!shouldMask || !phone) return phone || '—';
  const clean = phone.trim();
  if (clean.length > 6) {
    const start = clean.slice(0, 7);
    const end = clean.slice(-2);
    return `${start} ••• ••${end}`;
  }
  return '••••••••••••';
}

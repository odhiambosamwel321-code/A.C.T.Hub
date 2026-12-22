import type { Timestamp } from 'firebase/firestore';
import { COHORT_TIMEZONE, type AttendanceRecord, type StandingLevel } from '../types/hub';

export const EAT_DAYS = [
  { key: 'mon', label: 'Monday', short: 'Mon' },
  { key: 'tue', label: 'Tuesday', short: 'Tue' },
  { key: 'wed', label: 'Wednesday', short: 'Wed' },
  { key: 'thu', label: 'Thursday', short: 'Thu' },
  { key: 'fri', label: 'Friday', short: 'Fri' },
  { key: 'sat', label: 'Saturday', short: 'Sat' },
  { key: 'sun', label: 'Sunday', short: 'Sun' },
] as const;

export const EAT_PERIODS = [
  { key: 'morning', label: 'Morning', range: '08:00–12:00' },
  { key: 'afternoon', label: 'Afternoon', range: '12:00–17:00' },
  { key: 'evening', label: 'Evening', range: '17:00–21:00' },
] as const;

export const TRACKS = [
  'Full-Stack Web',
  'Mobile & Android',
  'Cloud & DevOps',
  'Data & Systems',
  'UI/UX Engineering',
  'Security & QA',
] as const;

export function slotKey(dayKey: string, periodKey: string): string {
  return `${dayKey}_${periodKey}`;
}

export function tsToMs(ts?: Timestamp | Date | number | null): number {
  if (!ts) return 0;
  if (typeof ts === 'number') return ts;
  if (ts instanceof Date) return ts.getTime();
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  return 0;
}

export function formatEatDate(ts?: Timestamp | Date | number | null): string {
  const ms = tsToMs(ts);
  if (!ms) return '—';
  return new Intl.DateTimeFormat('en-KE', {
    timeZone: COHORT_TIMEZONE,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(ms));
}

export function formatEatDateTime(ts?: Timestamp | Date | number | null): string {
  const ms = tsToMs(ts);
  if (!ms) return '—';
  const formatted = new Intl.DateTimeFormat('en-KE', {
    timeZone: COHORT_TIMEZONE,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(ms));
  return `${formatted} EAT`;
}

export function formatEatTime(ts?: Timestamp | Date | number | null): string {
  const ms = tsToMs(ts);
  if (!ms) return '—';
  const formatted = new Intl.DateTimeFormat('en-KE', {
    timeZone: COHORT_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(ms));
  return `${formatted} EAT`;
}

export function formatCountdown(targetMs: number, nowMs: number): string {
  const diff = targetMs - nowMs;
  if (diff <= 0) return 'Closed';
  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (days > 0) return `${days}d ${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h ${minutes}m ${seconds}s`;
  return `${minutes}m ${String(seconds).padStart(2, '0')}s`;
}

export function isSafeHttpUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (trimmed.length > 500 || /\s/.test(trimmed)) return false;
  try {
    const url = new URL(trimmed);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

export function safeHref(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!isSafeHttpUrl(trimmed)) return null;
  return trimmed;
}

export function slugId(prefix: string): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${Date.now().toString(36)}_${hex}`;
}

export function generateInviteToken(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let token = 'inv_';
  for (const byte of bytes) {
    token += chars[byte % chars.length];
  }
  return token;
}

/**
 * Warns if someone accidentally pastes an env-var value or secret instead of a NAME.
 */
export function detectSecretLeak(rawEnvNames: string[]): string | null {
  for (const item of rawEnvNames) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    if (trimmed.includes('=') || trimmed.includes(':')) {
      return `"${trimmed}" looks like a key=value pair. Enter variable NAMES only (e.g. VITE_API_BASE_URL).`;
    }
    if (/^(AIza|sk-|ghp_|xoxb-|eyJ|AKIA)/i.test(trimmed)) {
      return `"${trimmed.slice(0, 10)}..." looks like a secret token. Never paste credentials into the hub.`;
    }
    if (!/^[A-Z][A-Z0-9_]{1,63}$/.test(trimmed)) {
      return `"${trimmed}" should be UPPER_SNAKE_CASE containing only variable names (e.g. FIREBASE_PROJECT_ID).`;
    }
  }
  return null;
}

export function parseCsvList(input: string, maxItems: number): string[] {
  return Array.from(
    new Set(
      input
        .split(/[,\n]/)
        .map((item) => item.trim())
        .filter(Boolean),
    ),
  ).slice(0, maxItems);
}

export interface AttendanceSummary {
  present: number;
  late: number;
  excused: number;
  absent: number;
  weightedAbsences: number;
  lateTowardNext: number;
  standing: StandingLevel;
  attendanceRate: number;
}

export function computeAttendanceStanding(records: AttendanceRecord[]): AttendanceSummary {
  let present = 0;
  let late = 0;
  let excused = 0;
  let absent = 0;
  for (const r of records) {
    if (r.status === 'present') present += 1;
    else if (r.status === 'late') late += 1;
    else if (r.status === 'excused') excused += 1;
    else if (r.status === 'absent') absent += 1;
  }
  const weightedAbsences = absent + Math.floor(late / 3);
  const lateTowardNext = late % 3;
  let standing: StandingLevel = 'Good Standing';
  if (weightedAbsences === 1) standing = 'Check-In Warning';
  else if (weightedAbsences === 2) standing = 'Action Plan';
  else if (weightedAbsences >= 3) standing = 'Escalated';

  const counted = present + late + absent;
  const attendanceRate = counted === 0 ? 100 : Math.round(((present + late) / counted) * 100);

  return {
    present,
    late,
    excused,
    absent,
    weightedAbsences,
    lateTowardNext,
    standing,
    attendanceRate,
  };
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CT';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

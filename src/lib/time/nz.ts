// NZ time helpers for reminders, using the built-in Intl time zone data only.
// NZ is UTC+13 in daylight saving (NZDT, late Sep to early Apr) and UTC+12 otherwise (NZST).
// Dates are "YYYY-MM-DD" and times "HH:MM" (24-hour), as date and time inputs give them.

import type { QaStatus } from "../types";

const ZONE = "Pacific/Auckland";
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const HOUR = 60 * 60 * 1000;

const formatter = new Intl.DateTimeFormat("en-NZ", {
  timeZone: ZONE,
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "numeric",
  hourCycle: "h23",
});

type Parts = { year: number; month: number; day: number; hour: number; minute: number };

// The NZ wall-clock year, month (1–12), day, hour (0–23) and minute of a moment.
export function nzParts(moment: Date): Parts {
  const parts: Record<string, number> = {};
  for (const part of formatter.formatToParts(moment)) {
    if (part.type !== "literal") parts[part.type] = Number(part.value);
  }
  return { year: parts.year, month: parts.month, day: parts.day, hour: parts.hour % 24, minute: parts.minute };
}

const pad = (n: number) => String(n).padStart(2, "0");

// Today's date in NZ, e.g. "2026-12-04".
export function nzDate(moment: Date): string {
  const p = nzParts(moment);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

// "2026-12-04" plus some days (calendar days, so daylight saving can't shift it).
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + days));
  return `${next.getUTCFullYear()}-${pad(next.getUTCMonth() + 1)}-${pad(next.getUTCDate())}`;
}

// 0 = Sunday … 6 = Saturday.
export function weekday(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

// How far NZ is ahead of UTC at a moment, in milliseconds.
function offsetAt(ms: number): number {
  const p = nzParts(new Date(ms));
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  return asUtc - Math.floor(ms / 60000) * 60000;
}

export type NzTime = {
  at: Date;
  // True when the time didn't exist (the hour skipped when daylight saving starts)
  // and was moved an hour later.
  adjusted: boolean;
};

// The moment an NZ date and time happens. On the day daylight saving starts,
// 2:00–2:59am doesn't exist, so it moves to 3:00–3:59am. On the day it ends,
// 2:00–2:59am happens twice, and this picks the first (still NZDT).
export function nzToUtc(date: string, time: string): NzTime {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const wall = Date.UTC(y, m - 1, d, hh, mm);
  const offsets = [...new Set([offsetAt(wall - 14 * HOUR), offsetAt(wall + 14 * HOUR)])];

  const matches = offsets
    .map((offset) => wall - offset)
    .filter((ms) => {
      const p = nzParts(new Date(ms));
      return p.year === y && p.month === m && p.day === d && p.hour === hh && p.minute === mm;
    })
    .sort((a, b) => a - b);

  if (matches.length > 0) return { at: new Date(matches[0]), adjusted: false };
  // In the skipped hour: use the offset from before the change, which lands an hour later.
  return { at: new Date(wall - offsets[0]), adjusted: true };
}

export type QuickPick = { label: string; at: Date };

// The reminder quick picks, worked out from now.
export function quickPicks(now: Date): QuickPick[] {
  const today = nzDate(now);
  const daysToMonday = (1 - weekday(today) + 7) % 7 || 7;
  return [
    { label: "Tomorrow 7am", at: nzToUtc(addDays(today, 1), "07:00").at },
    { label: "In 2 days", at: nzToUtc(addDays(today, 2), "07:00").at },
    { label: "Next Monday 7am", at: nzToUtc(addDays(today, daysToMonday), "07:00").at },
  ];
}

// "Tue 5 Dec, 7:00am" (with the year when it isn't this year).
export function formatReminderTime(value: string | Date, now: Date = new Date()): string {
  const moment = typeof value === "string" ? new Date(value) : value;
  const p = nzParts(moment);
  const date = `${p.year}-${pad(p.month)}-${pad(p.day)}`;
  const year = p.year === nzParts(now).year ? "" : ` ${p.year}`;
  const time = `${p.hour % 12 || 12}:${pad(p.minute)}${p.hour < 12 ? "am" : "pm"}`;
  return `${DAYS[weekday(date)]} ${p.day} ${MONTHS[p.month - 1]}${year}, ${time}`;
}

type Reminded = { status: QaStatus; reminder_due_at: string | null };

// Overdue: the reminder time has passed and the item is still Fail or In progress.
export function isOverdue(item: Reminded, now: Date): boolean {
  if (!item.reminder_due_at) return false;
  return new Date(item.reminder_due_at) <= now && (item.status === "fail" || item.status === "in_progress");
}

// Due today: the reminder is later today (NZ time) and the item isn't done.
export function isDueToday(item: Reminded, now: Date): boolean {
  if (!item.reminder_due_at) return false;
  const due = new Date(item.reminder_due_at);
  return due > now && nzDate(due) === nzDate(now) && item.status !== "pass" && item.status !== "na";
}

// "5 Dec 8:00am", for history lines.
export function formatShortDateTime(value: string | Date): string {
  const moment = typeof value === "string" ? new Date(value) : value;
  const p = nzParts(moment);
  return `${p.day} ${MONTHS[p.month - 1]} ${p.hour % 12 || 12}:${pad(p.minute)}${p.hour < 12 ? "am" : "pm"}`;
}

export const SEND_TO_LABELS = {
  me: "Me",
  assignee: "Assignee",
  both: "Both",
} as const;

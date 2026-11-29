import type { CompanyRole, ProjectRole } from "./types";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// Formats a date in NZ style, e.g. "4 Dec 2026".
// Accepts a database date ("2026-12-04") or a Date. Returns "" for empty values.
export function formatNzDate(value: string | Date | null | undefined): string {
  if (!value) return "";

  let year: number;
  let month: number;
  let day: number;

  if (typeof value === "string") {
    // Read "YYYY-MM-DD" directly so time zones can't shift the day.
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
    if (!match) return "";
    year = Number(match[1]);
    month = Number(match[2]) - 1;
    day = Number(match[3]);
  } else {
    if (Number.isNaN(value.getTime())) return "";
    // Moments in time (e.g. when something happened) show in NZ time.
    const parts = nzParts(value);
    year = parts.year;
    month = parts.month - 1;
    day = parts.day;
  }

  return `${day} ${MONTHS[month]} ${year}`;
}

export const PROJECT_ROLE_LABELS: Record<ProjectRole, string> = {
  construction_manager: "Construction manager",
  site_manager: "Site manager",
  hs_manager: "H&S manager",
  subcontractor: "Subcontractor",
  viewer: "Viewer",
};

export const COMPANY_ROLE_LABELS: Record<CompanyRole, string> = {
  admin: "Company admin",
  moderator: "QA moderator",
  member: "Member",
};

export const NZ_REGIONS = [
  "Northland",
  "Auckland",
  "Waikato",
  "Bay of Plenty",
  "Gisborne",
  "Hawke's Bay",
  "Taranaki",
  "Manawatū-Whanganui",
  "Wellington",
  "Tasman",
  "Nelson",
  "Marlborough",
  "West Coast",
  "Canterbury",
  "Otago",
  "Southland",
];

// Suggestions for the trade field. People can still type any trade.
export const COMMON_TRADES = [
  "Builder",
  "Plumber",
  "Drainlayer",
  "Electrician",
  "Reo / Steelfix",
  "Concrete",
  "Formwork",
  "Structural steel",
  "Carpenter",
  "GIB fixer",
  "Plasterer",
  "Painter",
  "Roofer",
  "Cladding",
  "Glazier",
  "HVAC",
  "Fire protection",
  "Waterproofing",
  "Flooring",
  "Tiler",
  "Scaffolder",
  "Landscaper",
];

// "Electrician – Sparkline Electrical (Levels 1–3)"
export function tradeLabel(trade: string, companyName: string, scopeNote?: string | null): string {
  return `${trade} – ${companyName}${scopeNote ? ` (${scopeNote})` : ""}`;
}

const nzFormatter = new Intl.DateTimeFormat("en-NZ", {
  timeZone: "Pacific/Auckland",
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "numeric",
  hourCycle: "h23",
});

// The year, month (1–12), day, hour (0–23) and minute of a moment, in NZ time.
function nzParts(date: Date) {
  const parts: Record<string, number> = {};
  for (const part of nzFormatter.formatToParts(date)) {
    if (part.type !== "literal") parts[part.type] = Number(part.value);
  }
  return { year: parts.year, month: parts.month, day: parts.day, hour: parts.hour % 24, minute: parts.minute };
}

// 12-hour NZ time, e.g. "8:05am".
export function formatNzTime(value: string | Date): string {
  const { hour, minute } = nzParts(typeof value === "string" ? new Date(value) : value);
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")}${hour < 12 ? "am" : "pm"}`;
}

// "4 Dec 2026, 8:05am"
export function formatNzDateTime(value: string | Date): string {
  const date = typeof value === "string" ? new Date(value) : value;
  return `${formatNzDate(date)}, ${formatNzTime(date)}`;
}

// "4 Dec" (no year), for due dates in lists. Accepts "YYYY-MM-DD".
export function formatShortDate(value: string | null | undefined): string {
  const full = formatNzDate(value);
  return full ? full.split(" ").slice(0, 2).join(" ") : "";
}

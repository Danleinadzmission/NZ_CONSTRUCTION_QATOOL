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
    year = value.getFullYear();
    month = value.getMonth();
    day = value.getDate();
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

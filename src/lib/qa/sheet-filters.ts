// The QA sheets list: status groups, "My sheets", free-text search and the
// new-sheet checks. Plain functions, so they're easy to test.
import type { Progress } from "./progress";

// Active: not started, in progress or has a Fail (anything not complete).
// Any status: everything except archived. Archived: only archived sheets.
export type SheetStatusFilter = "active" | "any" | "complete" | "archived";

export const SHEET_STATUS_FILTERS: { value: SheetStatusFilter; label: string }[] = [
  { value: "active", label: "Active" },
  { value: "any", label: "Any status" },
  { value: "complete", label: "Complete" },
  { value: "archived", label: "Archived" },
];

export function parseSheetStatus(value: unknown): SheetStatusFilter {
  return SHEET_STATUS_FILTERS.some((f) => f.value === value) ? (value as SheetStatusFilter) : "active";
}

export type SheetForList = {
  name: string;
  level_zone: string | null;
  project_trade_id: string | null;
  assigned_to: string | null;
  created_by: string | null;
  archived_at: string | null;
  progress: Progress;
  tradeLabel?: string | null; // "Plumber – Kiwi Plumbing Ltd"
  personName?: string | null; // who it's assigned to
  creatorName?: string | null;
};

export type SheetFilters = {
  status: SheetStatusFilter;
  trade: string | null;
  level: string | null;
  person: string | null; // assigned to
  mine: boolean;
  q: string;
};

export const isComplete = (p: Progress) => p.total > 0 && p.done === p.total;

export function matchesStatus(sheet: Pick<SheetForList, "archived_at" | "progress">, status: SheetStatusFilter): boolean {
  if (status === "archived") return sheet.archived_at !== null;
  if (sheet.archived_at !== null) return false;
  if (status === "active") return !isComplete(sheet.progress);
  if (status === "complete") return isComplete(sheet.progress);
  return true;
}

// Assigned to me or created by me.
export function isMySheet(sheet: Pick<SheetForList, "assigned_to" | "created_by">, me: string): boolean {
  return sheet.assigned_to === me || sheet.created_by === me;
}

// Every word must appear in the name, level/zone, trade or company, or the
// assigned person's or creator's name. Ignores case.
export function matchesSearch(sheet: SheetForList, q: string): boolean {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = [sheet.name, sheet.level_zone, sheet.tradeLabel, sheet.personName, sheet.creatorName]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return words.every((w) => haystack.includes(w));
}

export function filterSheets<T extends SheetForList>(sheets: T[], f: SheetFilters, me: string): T[] {
  return sheets.filter(
    (s) =>
      matchesStatus(s, f.status) &&
      (!f.trade || s.project_trade_id === f.trade) &&
      (!f.level || s.level_zone === f.level) &&
      (!f.person || s.assigned_to === f.person) &&
      (!f.mine || isMySheet(s, me)) &&
      matchesSearch(s, f.q),
  );
}

// "Sarah Mitchell" -> "Sarah M."; "sam@x.nz" -> "sam".
export function shortName(full: string | null | undefined): string {
  const value = (full ?? "").trim();
  if (!value) return "someone";
  if (value.includes("@") && !value.includes(" ")) return value.split("@")[0];
  const [first, ...rest] = value.split(/\s+/);
  const last = rest.at(-1);
  return last ? `${first} ${last[0].toUpperCase()}.` : first;
}

export type NewSheetErrors = Partial<Record<"name" | "level_zone" | "project_trade_id", string>>;

// Name, level/zone and trade are required.
export function validateNewSheet(fields: { name: string | null; level_zone: string | null; project_trade_id: string | null }): NewSheetErrors | null {
  const errors: NewSheetErrors = {};
  if (!fields.name?.trim()) errors.name = "Give the sheet a name, e.g. Ground floor slab.";
  if (!fields.level_zone?.trim()) errors.level_zone = "Add a level or zone, e.g. Level 3.";
  if (!fields.project_trade_id) errors.project_trade_id = "Pick the trade this sheet is for.";
  return Object.keys(errors).length ? errors : null;
}
